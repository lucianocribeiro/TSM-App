import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { hoyEnArgentina } from "../src/lib/legajo/fechas";
import { mesDe, mesVecino, tituloMes } from "../src/lib/ausencias/mes";
import { copyAusencias } from "../src/lib/copy/ausencias";
import { copy } from "../src/lib/copy/es-AR";
import { copyLicencias } from "../src/lib/copy/licencias";
import type { LicenciaTipo } from "../src/lib/licencias/tipos";
import { adminNuevo, empleadoCompleto, registro } from "./datos";
import { loginAs, mainNav } from "./helpers";
import { fillLaboral, itemIdE2E, localServiceClient } from "./service";

// F3-06: the Admin's calendar of approved leaves. Leaves cannot be deleted
// by any role: these accounts stay in the local database, so each test looks
// at its own people only. The Legajos card, a global count, is in
// ausencias.serial.spec.ts.

const t = copyAusencias;
const cuentas = registro();
test.afterAll(cuentas.limpiar);

async function aprobada(empleadoId: string, tipo: LicenciaTipo, desde: string, hasta: string): Promise<string> {
  const { data, error } = await localServiceClient()
    .from("licencias")
    .insert({ empleado_id: empleadoId, tipo, desde, hasta, estado: "aprobada" })
    .select("id")
    .single();
  expect(error).toBeNull();
  return data!.id;
}

const titulo = (page: Page, mes: string) => page.getByRole("heading", { level: 2, name: tituloMes(mes), exact: true });
const filaDe = (page: Page, nombre: string) => page.getByTestId("ausencia-fila").filter({ hasText: nombre });
const ir = (page: Page, name: string) => page.getByRole("navigation", { name: t.navegacion.label }).getByRole("link", { name, exact: true }).click();
const filtro = (page: Page, label: string) => page.getByRole("search", { name: t.filtros.label }).getByLabel(label, { exact: true });

test("a month with several types, one across the month's end; moving between months and Hoy; a bar opens the detail", async ({ page }) => {
  const ana = await empleadoCompleto("ausencias-mes", cuentas.add);
  const baja = await empleadoCompleto("ausencias-baja", cuentas.add);
  await aprobada(ana.id, "examen", "2031-01-07", "2031-01-07");
  await aprobada(ana.id, "vacaciones", "2031-01-13", "2031-01-24");
  const cruza = await aprobada(ana.id, "salud", "2031-01-30", "2031-02-04");
  await aprobada(baja.id, "matrimonio", "2031-01-06", "2031-01-10");
  const service = localServiceClient();
  expect((await service.from("licencias").insert({ empleado_id: ana.id, tipo: "salud", desde: "2031-01-09", hasta: "2031-01-09" })).error).toBeNull();
  expect((await service.from("profiles").update({ estado_cuenta: "inactiva" }).eq("id", baja.id)).error).toBeNull();
  await loginAs(page, await adminNuevo("ausencias-mes-admin", cuentas.add));

  await mainNav(page).getByRole("link", { name: copy.nav.ausencias, exact: true }).click();
  await expect(page).toHaveURL(/\/ausencias$/);
  const actual = mesDe(hoyEnArgentina());
  await expect(titulo(page, actual)).toBeVisible();

  await page.goto("/ausencias?mes=2031-01");
  await expect(titulo(page, "2031-01")).toBeVisible();
  const barras = filaDe(page, ana.nombre).getByTestId("barra");
  // Only the approved ones, by date.
  await expect(barras).toHaveCount(3);
  await expect(barras.nth(0)).toHaveAccessibleName(`${ana.nombre}, Examen, el 07/01/2031`);
  await expect(barras.nth(1)).toHaveAccessibleName(`${ana.nombre}, Vacaciones, del 13/01/2031 al 24/01/2031`);
  await expect(barras.nth(1)).toHaveText(copyLicencias.tipos.vacaciones);
  await expect(barras.nth(2)).toHaveAccessibleName(`${ana.nombre}, Salud, del 30/01/2031 al 04/02/2031`);
  await expect(filaDe(page, ana.nombre)).toContainText("Ventas · Casa Central");
  await expect(filaDe(page, ana.nombre)).not.toContainText(t.desactivada);
  await expect(filaDe(page, baja.nombre)).toContainText(t.desactivada);
  await expect(page.getByTestId("leyenda").getByRole("listitem")).toHaveCount(8);

  // A bar is as wide as its days: 12 of the month's 31 columns.
  const columna = (await page.getByRole("columnheader", { name: "lunes 13" }).boundingBox())!;
  const caja = (await barras.nth(1).boundingBox())!;
  expect(Math.abs(caja.x - columna.x)).toBeLessThanOrEqual(3);
  expect(Math.abs(caja.width - 12 * columna.width)).toBeLessThanOrEqual(5);

  await ir(page, t.navegacion.siguiente);
  await expect(titulo(page, "2031-02")).toBeVisible();
  await expect(page).toHaveURL(/\?mes=2031-02$/);
  await expect(barras).toHaveCount(1);
  await expect(barras).toHaveAttribute("href", `/aprobaciones/licencias/${cruza}`);
  await expect(filaDe(page, baja.nombre)).toHaveCount(0);
  await ir(page, t.navegacion.anterior);
  await expect(titulo(page, "2031-01")).toBeVisible();
  await expect(barras).toHaveCount(3);
  await ir(page, t.navegacion.hoy);
  await expect(titulo(page, actual)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`\\?mes=${actual}$`));
  await ir(page, t.navegacion.anterior);
  await expect(titulo(page, mesVecino(actual, -1)!)).toBeVisible();

  // By keyboard.
  await page.goto("/ausencias?mes=2031-02");
  await barras.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/aprobaciones/licencias/${cruza}$`));
  await expect(page.getByRole("heading", { level: 1, name: ana.nombre })).toBeVisible();
});

test("today and the weekends are marked", async ({ page }) => {
  const ana = await empleadoCompleto("ausencias-hoy", cuentas.add);
  // The 20th of the current month, whatever today is.
  const dia = `${mesDe(hoyEnArgentina())}-20`;
  await aprobada(ana.id, "examen", dia, dia);
  await loginAs(page, await adminNuevo("ausencias-hoy-admin", cuentas.add));
  await page.goto("/ausencias");
  await expect(filaDe(page, ana.nombre)).toHaveCount(1);
  await expect(page.getByTestId("dia-hoy")).toHaveCount(1);
  await expect(page.getByTestId("dia-hoy")).toHaveAttribute("aria-current", "date");
});

test("each filter, the combination, the URL and Limpiar filtros", async ({ page }) => {
  const ventas = await empleadoCompleto("ausencias-ventas", cuentas.add);
  const gerencia = await empleadoCompleto("ausencias-gerencia", cuentas.add);
  await fillLaboral(gerencia.id, { numero_legajo: `AU-${randomUUID().slice(0, 8)}`, area: "Administración", puesto: "Otros", sucursal: "San Justo" });
  await aprobada(ventas.id, "vacaciones", "2031-05-05", "2031-05-09");
  await aprobada(ventas.id, "examen", "2031-05-20", "2031-05-20");
  await aprobada(gerencia.id, "examen", "2031-05-12", "2031-05-13");
  const area = await itemIdE2E("area", "Administración");
  await loginAs(page, await adminNuevo("ausencias-filtros-admin", cuentas.add));
  const deVentas = filaDe(page, ventas.nombre);
  const deGerencia = filaDe(page, gerencia.nombre);

  // Values that do not exist are ignored.
  await page.goto("/ausencias?mes=2031-05&area=x&sucursal=y&tipo=z");
  await expect(deVentas).toHaveCount(1);
  await expect(deGerencia).toHaveCount(1);
  await expect(page.getByRole("button", { name: t.filtros.limpiar })).toHaveCount(0);

  await filtro(page, t.filtros.area).selectOption(area);
  await expect(page).toHaveURL(new RegExp(`\\?mes=2031-05&area=${area}$`));
  await expect(deVentas).toHaveCount(0);
  await expect(deGerencia).toHaveCount(1);
  await page.getByRole("button", { name: t.filtros.limpiar }).click();
  await expect(page).toHaveURL(/\?mes=2031-05$/);
  await expect(deVentas).toHaveCount(1);
  await expect(filtro(page, t.filtros.area)).toHaveValue("");

  await filtro(page, t.filtros.sucursal).selectOption({ label: "Casa Central" });
  await expect(deGerencia).toHaveCount(0);
  await expect(deVentas.getByTestId("barra")).toHaveCount(2);
  await filtro(page, t.filtros.tipo).selectOption("examen");
  await expect(deVentas.getByTestId("barra")).toHaveCount(1);
  await expect(page).toHaveURL(/&sucursal=[^&]+&tipo=examen$/);

  // The filters stay when the month changes and after a reload.
  await ir(page, t.navegacion.siguiente);
  await expect(titulo(page, "2031-06")).toBeVisible();
  await expect(filtro(page, t.filtros.tipo)).toHaveValue("examen");
  await ir(page, t.navegacion.anterior);
  // A reload before the navigation ends would load June again.
  await expect(titulo(page, "2031-05")).toBeVisible();
  await page.reload();
  await expect(filtro(page, t.filtros.tipo)).toHaveValue("examen");
  await expect(deVentas.getByTestId("barra")).toHaveCount(1);

  await filtro(page, t.filtros.tipo).selectOption("fallecimiento_familiar");
  await expect(page.getByTestId("ausencias-vacio")).toHaveText(t.vacioConFiltros);
});

test("an empty month, and a malformed one is the current one", async ({ page }) => {
  await loginAs(page, await adminNuevo("ausencias-vacio-admin", cuentas.add));
  await page.goto("/ausencias?mes=2099-07");
  await expect(titulo(page, "2099-07")).toBeVisible();
  await expect(page.getByTestId("ausencias-vacio")).toHaveText("No hay ausencias aprobadas en este mes.");
  await expect(page.getByTestId("calendario")).toHaveCount(0);
  for (const mes of ["2031-13", "ayer", "0000-01"]) {
    await page.goto(`/ausencias?mes=${mes}`);
    await expect(titulo(page, mesDe(hoyEnArgentina()))).toBeVisible();
  }
});

test("at 390px: a list per person, nothing to scroll sideways; a leave opens its detail", async ({ page }) => {
  const ana = await empleadoCompleto("ausencias-lista", cuentas.add);
  const id = await aprobada(ana.id, "maternidad_paternidad", "2031-08-28", "2031-09-02");
  await loginAs(page, await adminNuevo("ausencias-lista-admin", cuentas.add));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ausencias?mes=2031-08");
  await expect(page.getByTestId("calendario")).toBeHidden();
  const tarjeta = page.getByTestId("ausencia-tarjeta").filter({ hasText: ana.nombre });
  await expect(tarjeta).toBeVisible();
  const enlace = tarjeta.getByRole("link", { name: "Maternidad/Paternidad · 28/08/2031 – 02/09/2031 (6 días)", exact: true });
  await expect(enlace).toBeVisible();
  const ancho = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(ancho[0]).toBeLessThanOrEqual(ancho[1]);
  await enlace.click();
  await expect(page).toHaveURL(new RegExp(`/aprobaciones/licencias/${id}$`));
});

test("an Empleado has no menu entry and does not reach the page", async ({ page }) => {
  await loginAs(page, await empleadoCompleto("ausencias-frontera", cuentas.add));
  await expect(mainNav(page).getByRole("link", { name: copy.nav.misLicencias, exact: true })).toBeVisible();
  await expect(mainNav(page).getByRole("link", { name: copy.nav.ausencias })).toHaveCount(0);
  for (const ruta of ["/ausencias", "/ausencias?mes=2031-01", "/ausencias/x"]) {
    await page.goto(ruta);
    await expect(page).toHaveURL(/\/mi-legajo$/);
  }
});
