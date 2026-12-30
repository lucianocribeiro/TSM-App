import { expect, test } from "@playwright/test";
import { contarEnLicencia } from "../src/lib/ausencias/calendario";
import { mesDe, tituloMes } from "../src/lib/ausencias/mes";
import { copy } from "../src/lib/copy/es-AR";
import { hoyEnArgentina } from "../src/lib/legajo/fechas";
import { adminNuevo, empleadoCompleto, registro } from "./datos";
import { loginAs } from "./helpers";
import { localServiceClient } from "./service";

// F3-06: the "En licencia" card of Legajos. The number is global, so this
// file runs in the "serial" project, after every other test.

const cuentas = registro();
test.afterAll(cuentas.limpiar);

const DIA_MS = 24 * 60 * 60 * 1000;
const dia = (distancia: number) => hoyEnArgentina(new Date(Date.now() + distancia * DIA_MS));

// The expected number, read from the database.
async function contar(): Promise<number> {
  const { data, error } = await localServiceClient()
    .from("licencias")
    .select("empleado_id, desde, hasta, estado, empleado:profiles!licencias_empleado_id_fkey!inner(estado_cuenta)")
    .eq("estado", "aprobada");
  expect(error).toBeNull();
  return contarEnLicencia(
    data!.map((fila) => ({ ...fila, empleadoId: fila.empleado_id, estadoCuenta: fila.empleado.estado_cuenta })),
    hoyEnArgentina(),
  );
}

test("the card counts who is on leave today and opens the current month", async ({ page }) => {
  const [enLicencia, rechazada, baja] = await Promise.all(["si", "rechazada", "baja"].map((label) => empleadoCompleto(`kpi-licencia-${label}`, cuentas.add)));
  const antes = await contar();
  const service = localServiceClient();
  const fechas = { tipo: "salud" as const, desde: dia(-2), hasta: dia(2) };
  const { error } = await service.from("licencias").insert([
    { empleado_id: enLicencia.id, estado: "aprobada", ...fechas },
    // Not a pending one: the serial files run side by side, and the bell's
    // (campana.serial.spec.ts) needs none. The integration tests cover it.
    { empleado_id: rechazada.id, estado: "rechazada", ...fechas },
    { empleado_id: baja.id, estado: "aprobada", ...fechas },
  ]);
  expect(error).toBeNull();
  expect((await service.from("profiles").update({ estado_cuenta: "inactiva" }).eq("id", baja.id)).error).toBeNull();

  await loginAs(page, await adminNuevo("kpi-licencia-admin", cuentas.add));
  await page.goto("/legajos");
  const tarjeta = page.locator('[data-kpi="en-licencia"]');
  await expect(tarjeta).toContainText("En licencia");
  await expect(tarjeta.locator("dd").first()).toHaveText(String(antes + 1));
  await expect(tarjeta.getByRole("link", { name: copy.legajos.kpiLicencia.ver })).toHaveAttribute("href", "/ausencias");

  // The whole card opens it, not only the link's text.
  await tarjeta.click({ position: { x: 12, y: 12 } });
  await expect(page).toHaveURL(/\/ausencias$/);
  await expect(page.getByRole("heading", { level: 2, name: tituloMes(mesDe(hoyEnArgentina())), exact: true })).toBeVisible();
  await expect(page.getByTestId("ausencia-fila").filter({ hasText: enLicencia.nombre })).toHaveCount(1);
});
