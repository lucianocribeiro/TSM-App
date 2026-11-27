import { randomInt, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { copy } from "../src/lib/copy/es-AR";
import { formatCopy } from "../src/lib/copy/format";
import { copyMisRecibos } from "../src/lib/copy/mis-recibos";
import { copyRecibos } from "../src/lib/copy/recibos";
import { copyTiposRecibo } from "../src/lib/copy/tipos-recibo";
import { pdfConTexto } from "../tests/pdf-minimo";
import { adminNuevo, registro } from "./datos";
import { loginAs } from "./helpers";
import { leerPdfCrudo } from "./pdf-crudo";
import { contarSinFirmar, FIRMAS_BUCKET, mesPasadoLibre } from "./recibos-datos";
import { createE2EUser, fillLegajo, localServiceClient } from "./service";

// F2-08: the receipts journey as one continuous story, through the real
// screens, with one Admin and two employees (Ana and Beto), in the order of
// the TSM-F2-08 plan:
// 1. the Admin creates a draft period, uploads both receipts (DNI found) and
//    publishes;
// 2. Ana sees only her receipt and the counter, "Ver" works, no download;
// 3. Ana draws, signs: the stamped PDF has the stamp line and a transparent
//    signature; the counter goes down; the download works;
// 4. Estado de firmas shows Ana Firmado (with the time) and Beto Pendiente;
//    the Legajos card counts Beto;
// 5. the Admin replaces Ana's signed receipt: Ana must sign again; the
//    Detalle keeps the replaced file with its signature;
// 6. the Admin closes the period (no uploads), Beto still signs, the Admin
//    re-opens;
// 7. an upload with the DNI not found, Aceptar: the override is recorded and
//    shown in the Detalle.
// Every step is checked on the screen and, where the screen cannot show it,
// in the local database. Invented names, DNIs and drawings only.
//
// It runs in the "chromium" project: the "serial" project's files may run
// at the same time as one another, and recibos-sin-firmar.serial.spec.ts
// asserts the exact global "Recibos sin firmar" number, which this journey
// changes. The card check here compares the card with the same definition
// read from the database at that moment, retried, since other tests in this
// project change it too. Accounts with receipts stay in the local e2e
// database (receipt rows restrict deletion), as in the other receipt specs.

const tc = copyRecibos;
const te = copyRecibos.estado;
const tm = copyMisRecibos;
const cuentas = registro();
test.afterAll(cuentas.limpiar);

type Persona = { id: string; email: string; password: string; dni: string; nombre: string };

async function empleado(etiqueta: string): Promise<Persona> {
  const user = await createE2EUser(`recorrido-${etiqueta}`);
  cuentas.add(user.id);
  const nombres = `${etiqueta} ${randomUUID().slice(0, 6)}`;
  const apellido = "Recorrido";
  const dni = String(randomInt(20_000_000, 45_000_000));
  await fillLegajo(user.id, { nombres, apellido, dni });
  return { ...user, dni, nombre: `${nombres} ${apellido}` };
}

async function sesion(browser: Browser, user: { email: string; password: string }): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await loginAs(page, user);
  return page;
}

// pdfConTexto writes line i at x 50, baseline 780 - 18 i (12 pt Helvetica):
// the dotted line at 726 and "Firma Empleado" (88.02 pt wide) at 708 (CR-6).
const archivo = (dni: string, linea: string) => ({
  name: "recibo.pdf",
  mimeType: "application/pdf",
  buffer: pdfConTexto(["RECIBO DE HABERES - EMPRESA DE PRUEBA", `DNI ${dni}`, linea, "..............................", "Firma Empleado"]),
});
const CENTRO_ETIQUETA_X = 50 + 88.02 / 2;
const LINEA_PUNTEADA_Y = 726;

// Carga de recibos.
const filaCarga = (page: Page, nombre: string) => page.getByRole("list", { name: tc.tabla.label }).getByRole("listitem", { name: nombre });
// CR-8: the first Sueldo through "Agregar recibo", later ones through the line's Reemplazar.
async function subir(page: Page, nombre: string, dni: string, linea: string) {
  // The row must be rendered before counting its lines: otherwise a missing
  // line reads as "no Sueldo yet" and the file goes through Agregar.
  await expect(filaCarga(page, nombre)).toBeVisible();
  const existente = filaCarga(page, nombre).locator('[data-testid="linea-recibo"][data-tipo="sueldo"]');
  const destino = (await existente.count()) > 0 ? existente : filaCarga(page, nombre).getByTestId("agregar-recibo");
  await destino.locator('input[type="file"]').setInputFiles(archivo(dni, linea));
}
const SUELDO = copyTiposRecibo.completo.sueldo;

// Estado de firmas.
const filaEstado = (page: Page, nombre: string) =>
  page.getByRole("list", { name: te.tabla.label }).getByRole("listitem", { name: nombre, exact: true });

// Mis Recibos.
const filaMia = (page: Page, etiqueta: string) =>
  page.getByRole("list", { name: tm.lista.label }).getByRole("listitem", { name: formatCopy(tm.lista.item, { tipo: SUELDO, periodo: etiqueta }) });
const navMisRecibos = (page: Page, pendientes: 0 | 1) =>
  page
    .getByRole("navigation", { name: copy.nav.label })
    .getByRole("link", pendientes === 1 ? { name: formatCopy(copy.nav.misRecibosPendiente, { label: copy.nav.misRecibos }) } : { name: copy.nav.misRecibos, exact: true });

// A signature drawn with the mouse: a few strokes across the pad.
async function dibujarYGuardar(page: Page) {
  const dialogo = page.getByRole("dialog", { name: tm.dibujo.title });
  const guardar = dialogo.getByRole("button", { name: tm.dibujo.guardar });
  await expect(guardar).toBeDisabled();
  const caja = (await page.getByTestId("signature-pad").boundingBox())!;
  for (const alto of [0.35, 0.6]) {
    await page.mouse.move(caja.x + caja.width * 0.1, caja.y + caja.height * alto);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) {
      await page.mouse.move(caja.x + caja.width * (0.1 + i * 0.065), caja.y + caja.height * (alto + (i % 2 ? 0.12 : -0.12)), { steps: 3 });
    }
    await page.mouse.up();
  }
  await expect(guardar).toBeEnabled();
  await guardar.click();
  await expect(dialogo).toHaveCount(0);
}

// Firmar from Mis Recibos: the drawing first when there is no signature yet.
async function firmar(page: Page, etiqueta: string, primeraVez: boolean) {
  const fila = filaMia(page, etiqueta);
  await fila.getByRole("button", { name: tm.acciones.firmar }).click();
  if (primeraVez) await dibujarYGuardar(page);
  const confirmar = page.getByRole("dialog", { name: formatCopy(tm.firmar.title, { tipo: SUELDO, periodo: etiqueta }) });
  await expect(confirmar.getByTestId("declaracion-firma")).toHaveText(tm.firmar.declaracion);
  await confirmar.getByRole("button", { name: tm.firmar.confirmar }).click();
  await expect(page.getByText(formatCopy(tm.firmar.exito, { tipo: SUELDO, periodo: etiqueta }))).toBeVisible();
  await expect(fila.getByText(tm.estados.firmado, { exact: true })).toBeVisible();
}

async function reciboDe(periodoId: string, empleadoId: string) {
  const { data } = await localServiceClient()
    .from("recibos")
    .select("id, archivo_path, estado, firmado_at")
    .eq("periodo_id", periodoId)
    .eq("empleado_id", empleadoId)
    .eq("tipo", "sueldo")
    .single();
  return data!;
}

async function abrirDetalle(page: Page, persona: Persona, etiqueta: string) {
  await filaEstado(page, persona.nombre).getByRole("link", { name: formatCopy(te.detalleDe, { tipo: SUELDO, nombre: persona.nombre }) }).click();
  const detalle = page.getByRole("dialog", { name: formatCopy(te.dialogo.title, { tipo: SUELDO, nombre: persona.nombre, periodo: etiqueta }) });
  await expect(detalle).toBeVisible();
  return detalle;
}

test("receipts journey: upload, publish, view, sign, status, replace, close, re-open, DNI override", async ({ browser }) => {
  test.setTimeout(300_000);
  const service = localServiceClient();
  const adminUser = await adminNuevo("recorrido-admin", cuentas.add);
  const ana = await empleado("Ana");
  const beto = await empleado("Beto");
  const admin = await sesion(browser, adminUser);

  let periodoId = "";
  let etiqueta = "";
  const cambiarPeriodo = async (accion: string, confirmar: string, titulo: string) => {
    await admin.getByRole("button", { name: accion, exact: true }).click();
    await admin.getByRole("dialog", { name: formatCopy(titulo, { periodo: etiqueta }) }).getByRole("button", { name: confirmar }).click();
  };
  const carga = () => admin.goto(`/recibos?periodo=${periodoId}`);
  const estado = () => admin.goto(`/recibos/estado?periodo=${periodoId}`);

  await test.step("1. the Admin creates a draft period, uploads both receipts and publishes", async () => {
    await admin.goto("/recibos");
    const { anio, mes } = await mesPasadoLibre();
    etiqueta = `${String(mes).padStart(2, "0")}/${anio}`;
    await admin.getByTestId("fila-vistas").getByRole("button", { name: tc.periodos.nuevo }).click();
    const nuevo = admin.getByRole("dialog", { name: tc.nuevoPeriodo.title });
    await nuevo.getByLabel(tc.nuevoPeriodo.anio).fill(String(anio));
    await nuevo.getByLabel(tc.nuevoPeriodo.mes).selectOption(String(mes));
    await nuevo.getByRole("button", { name: tc.nuevoPeriodo.crear }).click();
    await expect(admin).toHaveURL(/\/recibos\?periodo=[0-9a-f-]{36}$/);
    periodoId = new URL(admin.url()).searchParams.get("periodo")!;
    await expect(admin.getByTestId("banner-borrador")).toBeVisible();

    for (const persona of [ana, beto]) {
      await subir(admin, persona.nombre, persona.dni, "Primera carga");
      await expect(filaCarga(admin, persona.nombre).getByText(tc.fila.cargado)).toBeVisible();
    }
    expect((await service.from("recibo_overrides").select("id").in("recibo_id", [(await reciboDe(periodoId, ana.id)).id, (await reciboDe(periodoId, beto.id)).id])).data).toEqual([]);

    // Still a draft: neither employee sees it yet.
    expect((await service.from("recibo_periodos").select("estado").eq("id", periodoId).single()).data).toEqual({ estado: "borrador" });
    const borrador = await sesion(browser, ana);
    await borrador.goto("/mis-recibos");
    await expect(borrador.getByTestId("mis-recibos-vacio")).toBeVisible();
    await expect(navMisRecibos(borrador, 0)).toBeVisible();
    await borrador.context().close();

    await cambiarPeriodo(tc.acciones.publicar, tc.confirmaciones.publicar.confirmar, tc.confirmaciones.publicar.title);
    await expect(admin.getByText(formatCopy(tc.avisos.publicado, { periodo: etiqueta }))).toBeVisible();
    await expect(admin.getByTestId("banner-borrador")).toHaveCount(0);
  });

  const anaPage = await sesion(browser, ana);

  await test.step("2. Ana sees only her receipt and the counter; Ver works; no download before signing", async () => {
    await expect(navMisRecibos(anaPage, 1).getByTestId("nav-badge")).toHaveText("1");
    await navMisRecibos(anaPage, 1).click();
    await expect(anaPage.getByRole("heading", { level: 1, name: tm.title })).toBeVisible();
    await expect(anaPage.getByRole("list", { name: tm.lista.label }).getByRole("listitem")).toHaveCount(1);
    const fila = filaMia(anaPage, etiqueta);
    await expect(fila.getByText(tm.estados.pendiente)).toBeVisible();
    await expect(fila.getByRole("button", { name: tm.acciones.descargar })).toHaveCount(0);

    // Headless Chromium has no PDF viewer: the new tab asks for the inline
    // signed URL of her own file (no download parameter), which serves it.
    const propio = await reciboDe(periodoId, ana.id);
    const pedido = anaPage.context().waitForEvent("request", (r) => r.url().includes("/object/sign/recibos/"));
    const [pestana] = await Promise.all([anaPage.waitForEvent("popup"), fila.getByRole("button", { name: tm.acciones.ver }).click()]);
    const url = (await pedido).url();
    expect(decodeURIComponent(url)).toContain(propio.archivo_path);
    expect(url).not.toContain("download=");
    const respuesta = await anaPage.request.get(url);
    expect(respuesta.status()).toBe(200);
    expect((await respuesta.body()).subarray(0, 4).toString("latin1")).toBe("%PDF");
    await pestana.close();
  });

  await test.step("3. Ana draws and signs: stamp line, transparent signature, counter down, download", async () => {
    await firmar(anaPage, etiqueta, true);
    await expect(navMisRecibos(anaPage, 0)).toBeVisible();

    // The registered signature is stored with an alpha channel (PNG colour
    // type 6 or 4).
    const { data: firma } = await service.from("firmas_empleado").select("imagen_path").eq("empleado_id", ana.id).eq("activa", true).single();
    const png = Buffer.from(await (await service.storage.from(FIRMAS_BUCKET).download(firma!.imagen_path)).data!.arrayBuffer());
    expect([4, 6]).toContain(png[25]);

    const [descarga] = await Promise.all([
      anaPage.waitForEvent("download"),
      filaMia(anaPage, etiqueta).getByRole("button", { name: tm.acciones.descargar }).click(),
    ]);
    expect(descarga.suggestedFilename()).toBe(`Recibo-${etiqueta.replace("/", "-")}.pdf`);
    const pdf = leerPdfCrudo(await readFile((await descarga.path())!));
    // The receipt's own content is still there, and the stamp is added.
    expect(pdf.textos).toContain("Primera carga");
    const linea = pdf.textos.find((texto) => texto.startsWith(`Firmado electrónicamente por ${ana.nombre} el `));
    expect(linea).toMatch(/ el \d{2}\/\d{2}\/\d{4} a las \d{2}:\d{2} \(hora de Argentina\)$/);
    expect(pdf.conMascara).toBe(true);
    // CR-6: the signature on the printed spot, just above its dotted line;
    // the stamp line still at the bottom of the page.
    expect(pdf.imagenes).toHaveLength(1);
    expect(pdf.imagenes[0].x + pdf.imagenes[0].ancho / 2).toBeCloseTo(CENTRO_ETIQUETA_X, 1);
    expect(pdf.imagenes[0].y).toBeCloseTo(LINEA_PUNTEADA_Y + 2, 1);
    expect(pdf.textosUbicados.find((t) => t.texto === linea)?.y).toBeCloseTo(24, 1);
  });

  await test.step("4. Estado de firmas: Ana Firmado with the time, Beto Pendiente; the Legajos card counts Beto", async () => {
    await estado();
    await expect(admin.getByRole("heading", { level: 1, name: te.title })).toBeVisible();
    await expect(filaEstado(admin, ana.nombre)).toHaveAttribute("data-estado", "firmado");
    await expect(filaEstado(admin, ana.nombre).getByTestId("firmado-at")).toHaveText(/^Firmado el \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
    await expect(filaEstado(admin, beto.nombre)).toHaveAttribute("data-estado", "pendiente");
    await expect(filaEstado(admin, beto.nombre).getByText(te.estados.pendiente, { exact: true })).toBeVisible();

    // Beto is one of the employees the card counts (the same definition, from
    // the database), and the card shows that number.
    const { data: pendientes } = await service
      .from("recibos")
      .select("empleado_id, recibo_periodos!inner(estado)")
      .eq("estado", "pendiente")
      .in("recibo_periodos.estado", ["publicado", "cerrado"])
      .eq("empleado_id", beto.id);
    expect(pendientes).toHaveLength(1);
    await expect(async () => {
      await admin.goto("/legajos");
      const tarjeta = admin.locator('[data-kpi="recibos-sin-firmar"]');
      await expect(tarjeta).toContainText(copy.legajos.kpi.recibosSinFirmar);
      const mostrado = await tarjeta.locator("dd").first().innerText({ timeout: 10_000 });
      expect(Number(mostrado)).toBe(await contarSinFirmar());
    }).toPass({ timeout: 60_000 });
  });

  await test.step("5. the Admin replaces Ana's signed receipt; she signs again; the Detalle keeps the replaced file", async () => {
    const firmadoAntes = await reciboDe(periodoId, ana.id);
    await carga();
    await subir(admin, ana.nombre, ana.dni, "Segunda carga");
    const reemplazo = admin.getByRole("dialog", { name: tc.dialogos.reemplazo.title });
    await expect(reemplazo.getByText(formatCopy(tc.dialogos.reemplazo.firmado, { nombre: ana.nombre }))).toBeVisible();
    await reemplazo.getByRole("button", { name: tc.dialogos.reemplazo.confirmar }).click();
    await expect(filaCarga(admin, ana.nombre).getByText(tc.fila.cargado)).toBeVisible();
    const nuevo = await reciboDe(periodoId, ana.id);
    expect(nuevo).toMatchObject({ id: firmadoAntes.id, estado: "pendiente", firmado_at: null });
    expect(nuevo.archivo_path).not.toBe(firmadoAntes.archivo_path);
    // The signed file and its evidence stay, in the Admin-only history.
    const { data: historial } = await service.from("recibo_historial").select("archivo_path, estado_al_reemplazo").eq("recibo_id", nuevo.id);
    expect(historial).toEqual([{ archivo_path: firmadoAntes.archivo_path, estado_al_reemplazo: "firmado" }]);
    expect((await service.from("recibo_firmas").select("id").eq("recibo_id", nuevo.id)).data).toHaveLength(1);

    await anaPage.reload();
    await expect(navMisRecibos(anaPage, 1)).toBeVisible();
    await expect(filaMia(anaPage, etiqueta).getByText(tm.estados.pendiente)).toBeVisible();
    await expect(filaMia(anaPage, etiqueta).getByRole("button", { name: tm.acciones.descargar })).toHaveCount(0);
    // Her signature is registered already: only the confirmation is asked.
    await firmar(anaPage, etiqueta, false);
    await expect(navMisRecibos(anaPage, 0)).toBeVisible();
    expect((await service.from("recibo_firmas").select("id").eq("recibo_id", nuevo.id)).data).toHaveLength(2);

    await estado();
    await expect(filaEstado(admin, ana.nombre)).toHaveAttribute("data-estado", "firmado");
    const detalle = await abrirDetalle(admin, ana, etiqueta);
    await expect(detalle.getByTestId("detalle-firma")).toContainText(formatCopy(te.dialogo.firma.versionValor, { version: "1" }));
    const anterior = detalle.getByRole("listitem", { name: formatCopy(te.dialogo.reemplazos.item, { n: "1" }) });
    await expect(anterior).toContainText(te.dialogo.reemplazos.estados.firmado);
    await expect(anterior).toContainText(te.dialogo.reemplazos.firmadoAt);
    await detalle.getByRole("button", { name: te.dialogo.cerrar }).click();
    await expect(detalle).toHaveCount(0);
  });

  await test.step("6. the Admin closes the period: no uploads; Beto still signs; the Admin re-opens", async () => {
    await carga();
    await cambiarPeriodo(tc.acciones.cerrar, tc.confirmaciones.cerrar.confirmar, tc.confirmaciones.cerrar.title);
    await expect(admin.getByTestId("banner-cerrado")).toBeVisible();
    for (const persona of [ana, beto]) {
      await expect(filaCarga(admin, persona.nombre).getByRole("button", { name: tc.fila.reemplazar })).toHaveCount(0);
      await expect(filaCarga(admin, persona.nombre).getByRole("button", { name: tc.fila.elegir })).toHaveCount(0);
      await expect(filaCarga(admin, persona.nombre).getByRole("button", { name: tc.fila.ver })).toBeVisible();
    }

    const betoPage = await sesion(browser, beto);
    await betoPage.goto("/mis-recibos");
    await expect(betoPage.getByRole("list", { name: tm.lista.label }).getByRole("listitem")).toHaveCount(1);
    await firmar(betoPage, etiqueta, true);
    await expect(navMisRecibos(betoPage, 0)).toBeVisible();
    await betoPage.context().close();
    expect(await reciboDe(periodoId, beto.id)).toMatchObject({ estado: "firmado" });

    await carga();
    await cambiarPeriodo(tc.acciones.reabrir, tc.confirmaciones.reabrir.confirmar, tc.confirmaciones.reabrir.title);
    await expect(admin.getByTestId("banner-cerrado")).toHaveCount(0);
    await expect(filaCarga(admin, beto.nombre).getByRole("button", { name: tc.fila.reemplazar })).toBeVisible();
    const { data: log } = await service.from("recibo_periodo_historial").select("accion").eq("periodo_id", periodoId).order("created_at");
    expect(log?.map((fila) => fila.accion)).toEqual(["creado", "publicado", "cerrado", "reabierto"]);
  });

  await test.step("7. an upload with another DNI, Aceptar: the override is recorded and shown in the Detalle", async () => {
    await subir(admin, beto.nombre, "11222333", "Carga con otro DNI");
    // CR-8: a labelled DNI that is not Beto's, on page 1.
    const dni = admin.getByRole("dialog", { name: tc.dialogos.dniDistinto.title });
    await expect(
      dni.getByText(formatCopy(tc.dialogos.dniDistinto.body, { nombre: beto.nombre, paginas: formatCopy(tc.dialogos.paginasUna, { n: "1" }) })),
    ).toBeVisible();
    await dni.getByRole("button", { name: tc.dialogos.aceptar }).click();
    const reemplazo = admin.getByRole("dialog", { name: tc.dialogos.reemplazo.title });
    await expect(reemplazo.getByText(formatCopy(tc.dialogos.reemplazo.firmado, { nombre: beto.nombre }))).toBeVisible();
    await reemplazo.getByRole("button", { name: tc.dialogos.reemplazo.confirmar }).click();
    await expect(filaCarga(admin, beto.nombre).getByText(tc.fila.cargado)).toBeVisible();

    const actual = await reciboDe(periodoId, beto.id);
    expect(actual.estado).toBe("pendiente");
    const { data: overrides } = await service.from("recibo_overrides").select("motivo, archivo_path, admin_id").eq("recibo_id", actual.id);
    expect(overrides).toEqual([{ motivo: "dni_no_encontrado", archivo_path: actual.archivo_path, admin_id: adminUser.id }]);

    await estado();
    await expect(filaEstado(admin, beto.nombre)).toHaveAttribute("data-estado", "pendiente");
    const detalle = await abrirDetalle(admin, beto, etiqueta);
    await expect(detalle.getByTestId("detalle-dni")).toContainText(te.dialogo.dni.motivos.dni_no_encontrado);
    await expect(detalle.getByTestId("detalle-dni")).not.toContainText(te.dialogo.dni.vacio);
    await expect(detalle.getByTestId("detalle-firma")).toContainText(te.dialogo.firma.sinFirma);
    const anterior = detalle.getByRole("listitem", { name: formatCopy(te.dialogo.reemplazos.item, { n: "1" }) });
    await expect(anterior).toContainText(te.dialogo.reemplazos.estados.firmado);
    await detalle.getByRole("button", { name: te.dialogo.cerrar }).click();
  });

  await anaPage.context().close();
  await admin.context().close();
});
