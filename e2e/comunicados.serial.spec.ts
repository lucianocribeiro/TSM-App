import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { copyComunicados } from "../src/lib/copy/comunicados";
import { copyComunicadosAdmin } from "../src/lib/copy/comunicados-admin";
import { formatCopy } from "../src/lib/copy/format";
import { copyNotificaciones } from "../src/lib/copy/notificaciones";
import type { Database } from "../src/lib/supabase/database.types";
import { THEME_COOKIE } from "../src/lib/theme/theme";
import { adminNuevo, empleadoCompleto, pdf, registro } from "./datos";
import { loginAs, mainNav } from "./helpers";
import { itemIdE2E, localServiceClient, seedAdminClient } from "./service";

// F3-08: what reaches or lists everyone. Publishing to "Todas" tells every
// active account, and the management page lists every announcement, so this
// file runs in the "serial" project, one file at a time. Its announcements
// are deleted when each test ends.

const t = copyComunicados;
const a = copyComunicadosAdmin;
const f = a.formulario;
const cuentas = registro();
const ids: string[] = [];

async function borrarComunicados() {
  const service = localServiceClient();
  const admin = await seedAdminClient();
  for (const id of ids.splice(0)) {
    const { data: paths } = await admin.rpc("comunicado_borrar", { p_id: id });
    if (paths?.length) await service.storage.from("comunicados").remove(paths);
  }
}
test.afterEach(borrarComunicados);
test.afterAll(cuentas.limpiar);

type Fila = Database["public"]["Tables"]["comunicados"]["Insert"];
const recibido = (page: Page, titulo: string) => page.getByTestId("comunicado").filter({ hasText: titulo });

test("for everyone, with 2 attachments: the notification leads to it, opening it marks it read, and the files open", async ({ page, browser }) => {
  const ana = await empleadoCompleto("com-todas", cuentas.add);
  await loginAs(page, await adminNuevo("com-todas-admin", cuentas.add));
  await page.goto("/comunicados/nuevo");
  const titulo = `Cierre por feriado ${randomUUID().slice(0, 8)}`;
  await page.getByLabel(f.titulo, { exact: true }).fill(titulo);
  await page.getByLabel(f.cuerpo, { exact: true }).fill("El lunes no abrimos.");
  await page.getByLabel(f.adjuntosLabel).setInputFiles([pdf("horarios"), pdf("guardias")]);
  await page.getByRole("button", { name: f.publicar, exact: true }).click();
  await expect(page.getByTestId("aviso-comunicados")).toContainText(a.exito.publicado);
  const { data } = await localServiceClient().from("comunicados").select("id").eq("titulo", titulo).single();
  ids.push(data!.id);
  await expect(page.getByTestId("comunicado-gestion").filter({ hasText: titulo })).toContainText(a.audiencia.todas);
  // The Admin is one of "todas", but gets no notification of their own.
  await page.goto("/comunicados");
  await expect(recibido(page, titulo)).toHaveAttribute("data-leido", "false");

  const deAna = await (await browser.newContext({ baseURL: test.info().project.use.baseURL })).newPage();
  await loginAs(deAna, ana);
  await expect(mainNav(deAna).getByRole("link", { name: "Comunicados, 1 sin leer" })).toBeVisible();
  await deAna.goto("/comunicados");
  await expect(deAna.getByTestId("comunicados-sin-leer")).toHaveText("1 sin leer");
  await expect(recibido(deAna, titulo)).toContainText("2 adjuntos");
  await expect(recibido(deAna, titulo)).toContainText(t.sinLeer);

  await deAna.getByTestId("campana").click();
  await deAna.getByTestId("notificacion").filter({ hasText: copyNotificaciones.tipos.comunicado_nuevo }).click();
  await expect(deAna).toHaveURL(new RegExp(`/comunicados/${data!.id}\\?`));
  await expect(deAna.getByRole("heading", { level: 2, name: titulo })).toBeVisible();
  await expect(deAna.getByTestId("adjunto")).toHaveText([/^guardias\.pdf/, /^horarios\.pdf/]);
  const nueva = deAna.context().waitForEvent("page");
  const firmada = deAna.context().waitForEvent("request", (request) => request.url().includes("/storage/v1/object/sign/comunicados/"));
  await deAna.getByRole("button", { name: formatCopy(t.detalle.verLabel, { nombre: "horarios.pdf" }) }).click();
  await nueva;
  expect((await deAna.request.get((await firmada).url())).status()).toBe(200);

  // Read, once the menu says so.
  await expect(mainNav(deAna).getByRole("link", { name: t.title, exact: true })).toBeVisible();
  await deAna.goto("/comunicados");
  await expect(recibido(deAna, titulo)).toHaveAttribute("data-leido", "true");
});

test("the management page, with every kind of audience", async ({ page }) => {
  const admin = await adminNuevo("com-gestion-admin", cuentas.add);
  const personas = await Promise.all(["uno", "dos", "tres"].map((n) => empleadoCompleto(`com-gestion-${n}`, cuentas.add)));
  const service = localServiceClient();
  const base = { cuerpo: "Texto de prueba", publicado_por: admin.id };
  const filas: Fila[] = [
    { ...base, id: randomUUID(), titulo: "Nuevo horario de atención en verano", audiencia: "todas", publicado_en: "2026-12-28T13:05:00Z" },
    { ...base, id: randomUUID(), titulo: "Inventario general del depósito: turnos y responsables de cada sector", audiencia: "area", area_id: await itemIdE2E("area", "Ventas"), publicado_en: "2026-12-22T18:40:00Z", version: 2, editado_por: admin.id, editado_en: "2026-12-23T12:10:00Z" },
    { ...base, id: randomUUID(), titulo: "Corte de luz programado", audiencia: "sucursal", sucursal_id: await itemIdE2E("sucursal", "Casa Central"), publicado_en: "2026-12-15T11:30:00Z" },
    { ...base, id: randomUUID(), titulo: "Capacitación en seguridad", audiencia: "personas", publicado_en: "2026-12-10T14:00:00Z" },
  ];
  for (const fila of filas) {
    ids.push(fila.id);
    expect((await service.from("comunicados").insert(fila)).error).toBeNull();
  }
  const deCapacitacion = filas[3].id;
  expect((await service.from("comunicado_destinatarios").insert(personas.map(({ id }) => ({ comunicado_id: deCapacitacion, profile_id: id })))).error).toBeNull();
  const lecturas = filas.flatMap(({ id, version = 1 }, i) =>
    personas.slice(0, 3 - (i % 3)).map((persona) => ({ comunicado_id: id, profile_id: persona.id, version })),
  );
  expect((await service.from("comunicado_lecturas").insert(lecturas)).error).toBeNull();

  await loginAs(page, admin);
  await page.goto("/comunicados/gestion");
  const lista = page.getByTestId("comunicado-gestion");
  await expect(lista).toHaveText([/Todas las cuentas/, /Área: Ventas/, /Sucursal: Casa Central/, /3 personas.*Leído por 3 de 3/]);
  for (const [width, height] of [[1280, 800], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    for (const tema of ["light", "dark"] as const) {
      await page.context().addCookies([{ name: THEME_COOKIE, value: tema, url: page.url() }]);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", tema);
      await expect(lista).toHaveCount(4);
      const { ancho, cliente } = await page.evaluate(() => ({ ancho: document.documentElement.scrollWidth, cliente: document.documentElement.clientWidth }));
      expect(ancho, `${width}px ${tema}`).toBeLessThanOrEqual(cliente);
      await page.screenshot({ path: `test-results/visual-matrix/comunicados-gestion-${width}-${tema}.png`, fullPage: true });
    }
  }
});
