import { randomInt, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { copy } from "../src/lib/copy/es-AR";
import { formatCopy } from "../src/lib/copy/format";
import { copyRecibos } from "../src/lib/copy/recibos";
import { copyTiposRecibo } from "../src/lib/copy/tipos-recibo";
import { pdfConTexto } from "../tests/pdf-minimo";
import { adminNuevo, registro } from "./datos";
import { loginAs, mainNav } from "./helpers";
import { mesPasadoLibre } from "./recibos-datos";
import { createE2EUser, fillLegajo, localServiceClient } from "./service";

// F2-04: Carga de recibos, the Admin's flow end to end (create a period,
// upload with the DNI found, a mismatch accepted, a replacement, Rechazar,
// publish, close, re-open), and the Empleado refused like on other Admin
// routes. Invented names and DNIs only. The screen lists every active
// Empleado, so rows are found by the test employee's unique name. Accounts
// that end up with receipts cannot be removed (receipt rows restrict them):
// they stay in the local e2e database, as in the integration fixtures.

const t = copyRecibos;
const BUCKET = "recibos";
const cuentas = registro();
test.afterAll(cuentas.limpiar);

async function empleadoConDni(etiqueta: string) {
  const user = await createE2EUser(`recibos-${etiqueta}`);
  cuentas.add(user.id);
  const sufijo = randomUUID().slice(0, 6);
  const dni = String(randomInt(20_000_000, 45_000_000));
  const nombres = `Prueba ${sufijo}`;
  const apellido = `Recibos ${etiqueta}`;
  await fillLegajo(user.id, { nombres, apellido, dni });
  return { ...user, dni, nombre: `${nombres} ${apellido}` };
}


// With the printed "Firma Empleado" spot (CR-6) unless asked otherwise.
const LUGAR_FIRMA = ["..............................", "Firma Empleado"];
const recibo = (dni: string, conLugar = true) => ({
  name: "recibo.pdf",
  mimeType: "application/pdf",
  buffer: pdfConTexto(["RECIBO DE HABERES - EMPRESA DE PRUEBA", `DNI ${dni}`, ...(conLugar ? LUGAR_FIRMA : [])]),
});

const fila = (page: Page, nombre: string) => page.getByRole("list", { name: t.tabla.label }).getByRole("listitem", { name: nombre });
const SUELDO = { tipo: copyTiposRecibo.corto.sueldo };
// A replacement answers on its own line ("Agregar recibo" keeps its own message).
const lineaSueldo = (page: Page, nombre: string) => fila(page, nombre).locator('[data-testid="linea-recibo"][data-tipo="sueldo"]');

// CR-8: a new receipt goes through "Agregar recibo" (Sueldo preselected); a
// second file of the same type through the line's Reemplazar.
async function subirEn(page: Page, nombre: string, dni: string, conLugar = true) {
  // Rendered first, so a missing line really means "no Sueldo yet".
  await expect(fila(page, nombre)).toBeVisible();
  const linea = lineaSueldo(page, nombre);
  const destino = (await linea.count()) > 0 ? linea : fila(page, nombre).getByTestId("agregar-recibo");
  await destino.locator('input[type="file"]').setInputFiles(recibo(dni, conLugar));
}

// CR-8 (D5): a past month with no period (the dialog offers no later month).
async function crearPeriodo(page: Page) {
  const { anio, mes } = await mesPasadoLibre();
  await page.getByTestId("fila-vistas").getByRole("button", { name: t.periodos.nuevo }).click();
  const dialogo = page.getByRole("dialog", { name: t.nuevoPeriodo.title });
  await dialogo.getByLabel(t.nuevoPeriodo.anio).fill(String(anio));
  await dialogo.getByLabel(t.nuevoPeriodo.mes).selectOption(String(mes));
  await dialogo.getByRole("button", { name: t.nuevoPeriodo.crear }).click();
  await expect(page).toHaveURL(/\/recibos\?periodo=[0-9a-f-]{36}$/);
  const periodoId = new URL(page.url()).searchParams.get("periodo")!;
  return { periodoId, etiqueta: `${String(mes).padStart(2, "0")}/${anio}` };
}

async function reciboDe(periodoId: string, empleadoId: string) {
  const { data } = await localServiceClient()
    .from("recibos")
    .select("id, archivo_path, estado")
    .eq("periodo_id", periodoId)
    .eq("empleado_id", empleadoId)
    .eq("tipo", "sueldo")
    .maybeSingle();
  return data;
}

test("Admin: create a period, upload, accept a DNI mismatch, replace, reject, publish, close and re-open", async ({ page }) => {
  test.setTimeout(120_000);
  const ana = await empleadoConDni("ana");
  const beto = await empleadoConDni("beto");
  await loginAs(page, await adminNuevo("recibos-admin", cuentas.add));
  await mainNav(page).getByRole("link", { name: copy.nav.recibos, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: t.title })).toBeVisible();

  const { periodoId, etiqueta } = await crearPeriodo(page);
  await expect(page.getByTestId("banner-borrador")).toBeVisible();

  // DNI found: registered with no question.
  await subirEn(page, ana.nombre, ana.dni);
  await expect(fila(page, ana.nombre).getByText(t.fila.cargado)).toBeVisible();
  await expect(fila(page, ana.nombre).getByText(t.estadosFila.cargado, { exact: true })).toBeVisible();
  await expect(fila(page, ana.nombre).getByTestId("linea-recibo")).toHaveCount(1);
  const primero = await reciboDe(periodoId, ana.id);
  expect(primero).toMatchObject({ estado: "pendiente" });

  // A mismatch (another labelled DNI, CR-8): the DNI question naming the
  // page, Aceptar, then the replacement question, Reemplazar.
  await subirEn(page, ana.nombre, "11222333");
  const dni = page.getByRole("dialog", { name: t.dialogos.dniDistinto.title });
  await expect(
    dni.getByText(formatCopy(t.dialogos.dniDistinto.body, { nombre: ana.nombre, paginas: formatCopy(t.dialogos.paginasUna, { n: "1" }) })),
  ).toBeVisible();
  await dni.getByRole("button", { name: t.dialogos.aceptar }).click();
  const reemplazo = page.getByRole("dialog", { name: t.dialogos.reemplazo.title });
  await expect(reemplazo.getByText(formatCopy(t.dialogos.reemplazo.body, { nombre: ana.nombre, periodo: etiqueta, ...SUELDO }))).toBeVisible();
  await reemplazo.getByRole("button", { name: t.dialogos.reemplazo.confirmar }).click();
  await expect(lineaSueldo(page, ana.nombre).getByText(t.fila.cargado)).toBeVisible();
  const segundo = await reciboDe(periodoId, ana.id);
  expect(segundo?.archivo_path).not.toBe(primero?.archivo_path);
  const service = localServiceClient();
  expect((await service.from("recibo_overrides").select("motivo, archivo_path").eq("recibo_id", segundo!.id)).data).toEqual([
    { motivo: "dni_no_encontrado", archivo_path: segundo!.archivo_path },
  ]);
  expect((await service.from("recibo_historial").select("archivo_path").eq("recibo_id", segundo!.id)).data).toEqual([
    { archivo_path: primero!.archivo_path },
  ]);
  // The replaced file stays in storage (decision 4).
  expect((await service.storage.from(BUCKET).download(primero!.archivo_path)).data).not.toBeNull();

  // Rechazar: no receipt, the file is gone.
  await subirEn(page, beto.nombre, "11222333");
  await page.getByRole("dialog", { name: t.dialogos.dniDistinto.title }).getByRole("button", { name: t.dialogos.rechazar }).click();
  await expect(fila(page, beto.nombre).getByText(t.fila.descartado)).toBeVisible();
  expect(await reciboDe(periodoId, beto.id)).toBeNull();
  const { data: objetos } = await service.storage.from(BUCKET).list(`${beto.id}/${periodoId}`);
  expect(objetos ?? []).toEqual([]);

  // Publish, close (rows read-only), re-open.
  const cambiar = async (accion: string, confirmar: string, titulo: string) => {
    await page.getByRole("button", { name: accion, exact: true }).click();
    await page.getByRole("dialog", { name: formatCopy(titulo, { periodo: etiqueta }) }).getByRole("button", { name: confirmar }).click();
  };
  await cambiar(t.acciones.publicar, t.confirmaciones.publicar.confirmar, t.confirmaciones.publicar.title);
  await expect(page.getByText(formatCopy(t.avisos.publicado, { periodo: etiqueta }))).toBeVisible();
  await expect(page.getByTestId("banner-borrador")).toHaveCount(0);

  await cambiar(t.acciones.cerrar, t.confirmaciones.cerrar.confirmar, t.confirmaciones.cerrar.title);
  await expect(page.getByTestId("banner-cerrado")).toBeVisible();
  await expect(fila(page, ana.nombre).getByRole("button", { name: t.fila.reemplazar })).toHaveCount(0);
  await expect(fila(page, beto.nombre).getByRole("button", { name: t.fila.elegir })).toHaveCount(0);
  await expect(fila(page, ana.nombre).getByRole("button", { name: t.fila.ver })).toBeVisible();

  await cambiar(t.acciones.reabrir, t.confirmaciones.reabrir.confirmar, t.confirmaciones.reabrir.title);
  await expect(page.getByTestId("banner-cerrado")).toHaveCount(0);
  await expect(fila(page, beto.nombre).getByRole("button", { name: t.fila.elegir })).toBeVisible();

  const { data: periodo } = await service.from("recibo_periodos").select("estado").eq("id", periodoId).single();
  expect(periodo).toEqual({ estado: "publicado" });
  const { data: historial } = await service.from("recibo_periodo_historial").select("accion").eq("periodo_id", periodoId).order("created_at");
  expect(historial?.map((h) => h.accion)).toEqual(["creado", "publicado", "cerrado", "reabierto"]);
});

test("CR-6: a file without the Firma Empleado spot is registered and the Admin is told, after the replacement question; with it, nothing", async ({ page }) => {
  test.setTimeout(90_000);
  const caro = await empleadoConDni("caro");
  await loginAs(page, await adminNuevo("recibos-lugar", cuentas.add));
  await page.goto("/recibos");
  const { periodoId } = await crearPeriodo(page);
  const aviso = page.getByRole("dialog", { name: t.dialogos.sinLugarFirma.title });

  // No spot: registered, then the notice; Entendido closes it.
  await subirEn(page, caro.nombre, caro.dni, false);
  await expect(aviso.getByTestId("aviso-lugar-firma")).toHaveText(formatCopy(t.dialogos.sinLugarFirma.body, { nombre: caro.nombre }));
  await expect(fila(page, caro.nombre).getByText(t.fila.cargado)).toBeVisible();
  const primero = await reciboDe(periodoId, caro.id);
  expect(primero).toMatchObject({ estado: "pendiente" });
  await aviso.getByRole("button", { name: t.dialogos.sinLugarFirma.entendido }).click();
  await expect(aviso).toHaveCount(0);
  // The refreshed list, with the receipt's line: until then the next file
  // would go through "Agregar recibo", which is not a replacement.
  await expect(lineaSueldo(page, caro.nombre)).toBeVisible();

  // With the spot, as a replacement: the question, then no notice.
  await subirEn(page, caro.nombre, caro.dni);
  await page.getByRole("dialog", { name: t.dialogos.reemplazo.title }).getByRole("button", { name: t.dialogos.reemplazo.confirmar }).click();
  await expect(lineaSueldo(page, caro.nombre).getByText(t.fila.cargado)).toBeVisible();
  await expect.poll(async () => (await reciboDe(periodoId, caro.id))?.archivo_path).not.toBe(primero!.archivo_path);
  await expect(aviso).toHaveCount(0);
  await expect(fila(page, caro.nombre).getByRole("button", { name: t.fila.reemplazar })).toBeEnabled();

  // Without the spot again, as a replacement: the notice comes after the question, never instead.
  await subirEn(page, caro.nombre, caro.dni, false);
  const reemplazo = page.getByRole("dialog", { name: t.dialogos.reemplazo.title });
  await expect(reemplazo).toBeVisible();
  await expect(aviso).toHaveCount(0);
  await reemplazo.getByRole("button", { name: t.dialogos.reemplazo.confirmar }).click();
  await expect(aviso).toBeVisible();
  await aviso.getByRole("button", { name: t.dialogos.sinLugarFirma.entendido }).click();
  await expect(aviso).toHaveCount(0);
});

test("an Empleado is refused on /recibos like on other Admin routes, and has no Recibos menu item", async ({ page }) => {
  const empleado = await createE2EUser("recibos-empleado");
  cuentas.add(empleado.id);
  await loginAs(page, empleado);
  await expect(mainNav(page).getByRole("link", { name: copy.nav.recibos, exact: true })).toHaveCount(0);
  await page.goto("/recibos");
  await expect(page).toHaveURL(/\/mi-legajo$/);
  await expect(page.getByRole("heading", { level: 1, name: t.title })).toHaveCount(0);
});
