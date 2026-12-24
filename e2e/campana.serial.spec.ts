import { expect, test, type Page } from "@playwright/test";
import { copy } from "../src/lib/copy/es-AR";
import { formatCopy } from "../src/lib/copy/format";
import { copyNotificaciones } from "../src/lib/copy/notificaciones";
import { adminNuevo, documentoPendiente, empleadoCompleto, registro, solicitudPendiente } from "./datos";
import { loginAs } from "./helpers";
import { THEME_COOKIE } from "../src/lib/theme/theme";
import { screenshotBoth } from "./screens";
import { fillLegajo, localServiceClient, seedAdminClient } from "./service";

// F1-11B, GAP-06 (bell): no badge at zero, the exact count, and 9+ above nine,
// with the exact count in the accessible name. The count is global, so this
// file runs in the "serial" project, after every other test has finished
// (playwright.config.ts). Pending items left by the seed are set aside for
// the test (not pending) and restored afterwards, exactly as they were.

const cuentas = registro();
test.afterAll(cuentas.limpiar);

const campana = (page: Page) => page.getByTestId("campana").filter({ visible: true });

// The accessible name: the approvals count, then the Admin's own unread
// notifications (none here) (F3-02).
const nombre = (aprobaciones: string) => `${aprobaciones}. ${formatCopy(copyNotificaciones.sinLeer, { n: "0" })}`;

type Apartados = { solicitudes: string[]; documentos: string[] };

// Records each set of ids in apartados before changing it, so that a failure
// halfway still restores what was set aside (AUD11B-01).
async function apartarPendientes(revisor: string, apartados: Apartados) {
  const service = localServiceClient();
  const solicitudes = ((await service.from("solicitudes_cambio").select("id").eq("estado", "pendiente")).data ?? []).map((s) => s.id);
  const documentos = ((await service.from("legajo_documentos").select("id").eq("estado", "pendiente")).data ?? []).map((d) => d.id);
  if (solicitudes.length) {
    apartados.solicitudes = solicitudes;
    expect((await service.from("solicitudes_cambio").update({ estado: "cancelada" }).in("id", solicitudes)).error).toBeNull();
  }
  if (documentos.length) {
    apartados.documentos = documentos;
    const apartado = await service
      .from("legajo_documentos")
      .update({ estado: "rechazado", motivo_rechazo: "Apartado por la prueba de la campana", revisado_por: revisor, revisado_en: new Date().toISOString() })
      .in("id", documentos);
    expect(apartado.error).toBeNull();
  }
}

// F3-05: open leaves show in the inbox, and other accounts' pending ones are
// in the count. No role can set a leave's state back or delete it, so the
// ones other tests left open are closed for good, as an Admin would.
async function cerrarLicencias() {
  const { data } = await localServiceClient().from("licencias").select("id").in("estado", ["pendiente", "comprobante_pedido"]);
  const admin = await seedAdminClient();
  for (const { id } of data ?? []) {
    const { error } = await admin.rpc("licencia_rechazar", { p_licencia: id, p_motivo: "Cerrada por la prueba de la campana" });
    expect(error).toBeNull();
  }
}

async function restaurar({ solicitudes, documentos }: Apartados) {
  const service = localServiceClient();
  if (solicitudes.length) await service.from("solicitudes_cambio").update({ estado: "pendiente" }).in("id", solicitudes);
  if (documentos.length) {
    await service
      .from("legajo_documentos")
      .update({ estado: "pendiente", motivo_rechazo: null, revisado_por: null, revisado_en: null })
      .in("id", documentos);
  }
}

// The setup runs inside try, so the items set aside are restored even when
// the setup or an assertion fails; the accounts the test creates are removed
// by afterAll above, which runs on failure too (AUD11B-01).
test("the bell: no badge at zero, the exact count, and 9+ above nine", async ({ page }) => {
  const apartados: Apartados = { solicitudes: [], documentos: [] };
  try {
    const admin = await adminNuevo("campana-admin", cuentas.add);
    await apartarPendientes(admin.id, apartados);
    await cerrarLicencias();
    const service = localServiceClient();
    for (const tabla of ["solicitudes_cambio", "legajo_documentos"] as const) {
      const { count } = await service.from(tabla).select("id", { count: "exact", head: true }).eq("estado", "pendiente");
      expect(count, tabla).toBe(0);
    }

    // Zero: a neutral bell, no badge.
    await loginAs(page, admin);
    await expect(campana(page)).toHaveAccessibleName(nombre(copy.campana.sinPendientes));
    await expect(campana(page).getByTestId("campana-conteo")).toHaveCount(0);
    await page.goto("/aprobaciones");
    await expect(page.getByTestId("bandeja-vacia")).toHaveText(copy.aprobaciones.bandeja.vacio);

    // CR-11: listed, but none for this Admin to decide: their own leave and
    // one waiting for a proof. Captured here, where nothing else is open.
    await fillLegajo(admin.id, { nombres: "Marta", apellido: "Visual Admin" });
    const uno = await empleadoCompleto("campana-uno", cuentas.add);
    const sinSumar = await service.from("licencias").insert([
      { empleado_id: uno.id, tipo: "salud", desde: "2027-08-05", hasta: "2027-08-06", estado: "comprobante_pedido" },
      { empleado_id: admin.id, tipo: "salud", desde: "2027-08-02", hasta: "2027-08-03", estado: "pendiente" },
    ]);
    expect(sinSumar.error).toBeNull();
    await page.goto("/aprobaciones?tipo=licencias");
    for (const [width, height] of [[390, 844], [1280, 800]] as const) {
      await page.setViewportSize({ width, height });
      for (const tema of ["light", "dark"] as const) {
        await page.context().addCookies([{ name: THEME_COOKIE, value: tema, url: page.url() }]);
        await page.reload();
        await expect(page.locator("html")).toHaveAttribute("data-theme", tema);
        await expect(page.getByTestId(width === 390 ? "bandeja-tarjeta" : "bandeja-item").filter({ visible: true })).toHaveCount(2);
        await expect(page.getByTestId("bandeja-total")).toHaveText("No hay nada para resolver.");
        await expect(campana(page)).toHaveAccessibleName(nombre("Aprobaciones: no hay nada para resolver"));
        await page.screenshot({ path: `test-results/visual-matrix/aprobaciones-sin-resolver-${width}-${tema}.png`, fullPage: true });
      }
    }
    await campana(page).click();
    await expect(page.getByTestId("campana-aprobaciones")).toHaveText("Aprobaciones: no hay nada para resolver");
    await page.context().addCookies([{ name: THEME_COOKIE, value: "light", url: page.url() }]);
    await page.goto("/aprobaciones");

    // One.
    await solicitudPendiente(uno, [{ campo: "alergias", valor_propuesto: "Polen" }]);
    await page.reload();
    await expect(campana(page).getByTestId("campana-conteo")).toHaveText("1");
    await expect(campana(page)).toHaveAccessibleName(nombre(formatCopy(copy.campana.pendientes, { n: "1" })));
    await expect(page.getByTestId("bandeja-total")).toHaveText("1 para resolver");

    // Eleven: the badge says 9+, the name the exact count.
    for (const tipo of ["dni_frente", "dni_dorso", "licencia_conducir"] as const) await documentoPendiente(uno, tipo, `campana-uno-${tipo}`);
    for (const label of ["campana-dos", "campana-tres"]) {
      const emp = await empleadoCompleto(label, cuentas.add);
      await solicitudPendiente(emp, [{ campo: "alergias", valor_propuesto: "Ácaros" }]);
      for (const tipo of ["dni_frente", "dni_dorso", "licencia_conducir"] as const) {
        if (label === "campana-tres" && tipo === "licencia_conducir") continue;
        await documentoPendiente(emp, tipo, `${label}-${tipo}`);
      }
    }
    await page.reload();
    await expect(campana(page).getByTestId("campana-conteo")).toHaveText(copy.campana.tope);
    await expect(campana(page)).toHaveAccessibleName(nombre(formatCopy(copy.campana.pendientes, { n: "11" })));
    await expect(page.getByText(formatCopy(copy.aprobaciones.bandeja.total, { n: "11" }), { exact: true })).toBeVisible();
    await screenshotBoth(page, "campana-9-mas");

    // F3-05: of three open leaves, only the pending one of another account
    // adds to the bell and to the inbox's total.
    const licencias = await service.from("licencias").insert([
      { empleado_id: uno.id, tipo: "salud", desde: "2027-08-02", hasta: "2027-08-03", estado: "pendiente" },
    ]);
    expect(licencias.error).toBeNull();
    await page.reload();
    await expect(campana(page)).toHaveAccessibleName(nombre(formatCopy(copy.campana.pendientes, { n: "12" })));
    await expect(page.getByText(formatCopy(copy.aprobaciones.bandeja.total, { n: "12" }), { exact: true })).toBeVisible();
    await expect(page.getByTestId("bandeja-item")).toHaveCount(14);
  } finally {
    await restaurar(apartados);
  }
});
