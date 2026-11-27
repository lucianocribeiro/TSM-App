import { randomInt, randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { copy } from "../src/lib/copy/es-AR";
import { formatCopy } from "../src/lib/copy/format";
import { copyMisRecibos } from "../src/lib/copy/mis-recibos";
import { copyRecibos } from "../src/lib/copy/recibos";
import { copyTiposRecibo } from "../src/lib/copy/tipos-recibo";
import { mesActual } from "../src/lib/recibos/mes-actual";
import type { TipoRecibo } from "../src/lib/recibos/tipo-recibo";
import { pdfConPaginas } from "../tests/pdf-minimo";
import { adminNuevo, registro } from "./datos";
import { loginAs } from "./helpers";
import { mesPasadoLibre } from "./recibos-datos";
import { createE2EUser, fillLegajo, localServiceClient } from "./service";

// CR-8 end to end, as an Admin and as owners (PRD Fase 2 v1.3):
// - "Nuevo período" sits on the tabs row and offers no month after the
//   current one (Argentina time); the period is the current month (or, when
//   a previous local run already created it, a free past month);
// - Sueldo and Vacaciones for an employee and Sueldo for the Admin's own
//   account; the type dropdown hides the types already used;
// - a 2-page PDF with another DNI on page 2: the warning names page 2;
// - Quitar with its confirmation: the line goes, one removal log line stays;
// - an account without a DNI has no upload controls;
// - "Ver" opens a new tab;
// - after publishing, the employee and the Admin each sign their own receipt
//   in Mis Recibos, and a signed receipt cannot be removed.
// Invented names and DNIs only. Accounts with receipts stay in the local e2e
// database (receipt rows restrict deletion), as in the other receipt specs.

const tc = copyRecibos;
const tm = copyMisRecibos;
const tt = copyTiposRecibo;
const cuentas = registro();
test.afterAll(cuentas.limpiar);

type Persona = { id: string; email: string; password: string; dni: string; nombre: string };

async function conLegajo(user: { id: string; email: string; password: string }, etiqueta: string, dni: string | null): Promise<Persona> {
  const nombres = `${etiqueta} ${randomUUID().slice(0, 6)}`;
  const apellido = "Cambio Ocho";
  await fillLegajo(user.id, { nombres, apellido, dni });
  return { ...user, dni: dni ?? "", nombre: `${nombres} ${apellido}` };
}

const dniNuevo = () => String(randomInt(20_000_000, 45_000_000));

async function sesion(browser: Browser, user: { email: string; password: string }): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await loginAs(page, user);
  return page;
}

// The printed spot (CR-6), so no notice interrupts the flow; page 2 only when asked.
const archivo = (dni: string, paginaDos?: string) => ({
  name: "recibo.pdf",
  mimeType: "application/pdf",
  buffer: pdfConPaginas([
    ["RECIBO DE HABERES - EMPRESA DE PRUEBA", `DNI ${dni}`, "..............................", "Firma Empleado"],
    ...(paginaDos ? [["RECIBO DE HABERES - HOJA 2", paginaDos]] : []),
  ]),
});

const filaCarga = (page: Page, nombre: string) => page.getByRole("list", { name: tc.tabla.label }).getByRole("listitem", { name: nombre });
const linea = (page: Page, nombre: string, tipo: TipoRecibo) => filaCarga(page, nombre).locator(`[data-testid="linea-recibo"][data-tipo="${tipo}"]`);
const agregarDe = (page: Page, nombre: string) => filaCarga(page, nombre).getByTestId("agregar-recibo");

async function agregar(page: Page, persona: Persona, tipo: TipoRecibo, paginaDos?: string) {
  const bloque = agregarDe(page, persona.nombre);
  await bloque.getByLabel(tc.fila.tipo).selectOption(tipo);
  await bloque
    .getByLabel(formatCopy(tc.fila.zona, { tipo: tt.completo[tipo], nombre: persona.nombre }), { exact: true })
    .setInputFiles(archivo(persona.dni, paginaDos));
}

// Mis Recibos.
const filaMia = (page: Page, tipo: TipoRecibo, etiqueta: string) =>
  page
    .getByRole("list", { name: tm.lista.label })
    .getByRole("listitem", { name: formatCopy(tm.lista.item, { tipo: tt.completo[tipo], periodo: etiqueta }), exact: true });

async function dibujarYGuardar(page: Page) {
  const dialogo = page.getByRole("dialog", { name: tm.dibujo.title });
  const caja = (await page.getByTestId("signature-pad").boundingBox())!;
  for (const alto of [0.35, 0.6]) {
    await page.mouse.move(caja.x + caja.width * 0.1, caja.y + caja.height * alto);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) {
      await page.mouse.move(caja.x + caja.width * (0.1 + i * 0.065), caja.y + caja.height * (alto + (i % 2 ? 0.12 : -0.12)), { steps: 3 });
    }
    await page.mouse.up();
  }
  await dialogo.getByRole("button", { name: tm.dibujo.guardar }).click();
  await expect(dialogo).toHaveCount(0);
}

// The owner's first signature: the drawing, then the confirmation.
async function firmarPropio(page: Page, tipo: TipoRecibo, etiqueta: string) {
  await page.goto("/mis-recibos");
  const fila = filaMia(page, tipo, etiqueta);
  await fila.getByRole("button", { name: tm.acciones.firmar }).click();
  await dibujarYGuardar(page);
  const datos = { tipo: tt.completo[tipo], periodo: etiqueta };
  await page.getByRole("dialog", { name: formatCopy(tm.firmar.title, datos) }).getByRole("button", { name: tm.firmar.confirmar }).click();
  await expect(page.getByText(formatCopy(tm.firmar.exito, datos))).toBeVisible();
  await expect(fila.getByText(tm.estados.firmado, { exact: true })).toBeVisible();
}

async function reciboDe(periodoId: string, empleadoId: string, tipo: TipoRecibo) {
  const { data } = await localServiceClient()
    .from("recibos")
    .select("id, archivo_path, estado")
    .eq("periodo_id", periodoId)
    .eq("empleado_id", empleadoId)
    .eq("tipo", tipo)
    .maybeSingle();
  return data;
}

test("CR-8: current-month period, several types, DNI on every page, Quitar, Ver in a new tab, Admins sign their own", async ({ browser }) => {
  test.setTimeout(300_000);
  const service = localServiceClient();
  const adminPersona = await conLegajo(await adminNuevo("cr8-admin", cuentas.add), "Admin", dniNuevo());
  const anaUser = await createE2EUser("cr8-ana");
  cuentas.add(anaUser.id);
  const ana = await conLegajo(anaUser, "Ana", dniNuevo());
  const sinDniUser = await createE2EUser("cr8-sin-dni");
  cuentas.add(sinDniUser.id);
  const sinDni = await conLegajo(sinDniUser, "SinDni", null);
  const admin = await sesion(browser, adminPersona);

  let periodoId = "";
  let etiqueta = "";

  await test.step("Nuevo período: on the tabs row, no month after the current one", async () => {
    await admin.goto("/recibos");
    const boton = admin.getByTestId("fila-vistas").getByRole("button", { name: tc.periodos.nuevo });
    await expect(boton).toBeVisible();
    await expect(admin.getByTestId("fila-vistas").getByRole("navigation", { name: tc.vistas.label })).toBeVisible();
    await boton.click();
    const dialogo = admin.getByRole("dialog", { name: tc.nuevoPeriodo.title });
    const hoy = mesActual();
    const mes = dialogo.getByLabel(tc.nuevoPeriodo.mes);
    const anio = dialogo.getByLabel(tc.nuevoPeriodo.anio);
    // The current year: January to the current month, nothing later.
    await expect(anio).toHaveValue(String(hoy.anio));
    await expect(mes.locator("option")).toHaveText(tc.nuevoPeriodo.meses.slice(0, hoy.mes));
    await expect(mes).toHaveValue(String(hoy.mes));
    // Next year: no month at all, and no creation.
    await anio.fill(String(hoy.anio + 1));
    await expect(mes.locator("option")).toHaveCount(0);
    await expect(dialogo.getByRole("button", { name: tc.nuevoPeriodo.crear })).toBeDisabled();

    // The current month, unless an earlier local run already created it.
    const { data: existente } = await service.from("recibo_periodos").select("id").eq("anio", hoy.anio).eq("mes", hoy.mes).maybeSingle();
    const destino = existente ? await mesPasadoLibre() : hoy;
    await anio.fill(String(destino.anio));
    await mes.selectOption(String(destino.mes));
    await dialogo.getByRole("button", { name: tc.nuevoPeriodo.crear }).click();
    await expect(admin).toHaveURL(/\/recibos\?periodo=[0-9a-f-]{36}$/);
    periodoId = new URL(admin.url()).searchParams.get("periodo")!;
    etiqueta = `${String(destino.mes).padStart(2, "0")}/${destino.anio}`;
    await expect(admin.getByTestId("banner-borrador")).toBeVisible();
  });

  await test.step("an account without a DNI has no upload controls", async () => {
    const fila = filaCarga(admin, sinDni.nombre);
    await expect(fila).toHaveAttribute("data-sin-dni", "true");
    await expect(fila.getByText(tc.fila.sinDni, { exact: true })).toBeVisible();
    await expect(fila.getByTestId("agregar-recibo")).toHaveCount(0);
    await expect(fila.locator('input[type="file"]')).toHaveCount(0);
  });

  await test.step("Sueldo and Vacaciones for Ana, Sueldo for the Admin; the dropdown hides used types", async () => {
    const tipoAna = agregarDe(admin, ana.nombre).getByLabel(tc.fila.tipo);
    await expect(filaCarga(admin, ana.nombre).getByText(tc.estadosFila.sin_recibo, { exact: true })).toBeVisible();
    await expect(tipoAna).toHaveValue("sueldo");
    await expect(tipoAna.locator("option")).toHaveText([tt.corto.sueldo, tt.corto.vacaciones, tt.corto.aguinaldo, tt.corto.otro]);
    await agregar(admin, ana, "sueldo");
    await expect(linea(admin, ana.nombre, "sueldo")).toHaveAttribute("data-estado", "cargado");
    await expect(tipoAna.locator("option")).toHaveText([tt.corto.vacaciones, tt.corto.aguinaldo, tt.corto.otro]);

    // Vacaciones, with a page 2 that shows another DNI: the warning names page 2.
    await agregar(admin, ana, "vacaciones", "DNI 87654321");
    const dni = admin.getByRole("dialog", { name: tc.dialogos.dniDistinto.title });
    await expect(
      dni.getByText(formatCopy(tc.dialogos.dniDistinto.body, { nombre: ana.nombre, paginas: formatCopy(tc.dialogos.paginasUna, { n: "2" }) })),
    ).toBeVisible();
    await expect(dni.getByText(formatCopy(tc.dialogos.tipoRecibo, { tipo: tt.corto.vacaciones }))).toBeVisible();
    await dni.getByRole("button", { name: tc.dialogos.aceptar }).click();
    await expect(linea(admin, ana.nombre, "vacaciones")).toHaveAttribute("data-estado", "cargado");
    const vacaciones = await reciboDe(periodoId, ana.id, "vacaciones");
    expect(vacaciones).not.toBeNull();
    expect((await service.from("recibo_overrides").select("motivo").eq("recibo_id", vacaciones!.id)).data).toEqual([{ motivo: "dni_no_encontrado" }]);
    await expect(tipoAna.locator("option")).toHaveText([tt.corto.aguinaldo, tt.corto.otro]);

    // The Admin's own account is a row like any other.
    await expect(agregarDe(admin, adminPersona.nombre).getByLabel(tc.fila.tipo)).toHaveValue("sueldo");
    await agregar(admin, adminPersona, "sueldo");
    await expect(linea(admin, adminPersona.nombre, "sueldo")).toHaveAttribute("data-estado", "cargado");
  });

  await test.step("Quitar: the confirmation, then the line goes and one log line stays", async () => {
    const vacaciones = (await reciboDe(periodoId, ana.id, "vacaciones"))!;
    await linea(admin, ana.nombre, "vacaciones")
      .getByRole("button", { name: formatCopy(tc.fila.quitarDe, { tipo: tt.completo.vacaciones, nombre: ana.nombre }) })
      .click();
    const dialogo = admin.getByRole("dialog", { name: tc.dialogos.quitar.title });
    await expect(dialogo.getByTestId("quitar-cuerpo")).toHaveText(tc.dialogos.quitar.body);
    await expect(dialogo.getByTestId("quitar-detalle")).toHaveText(
      formatCopy(tc.dialogos.quitar.detalle, { tipo: tt.completo.vacaciones, nombre: ana.nombre, periodo: etiqueta }),
    );
    await dialogo.getByRole("button", { name: tc.dialogos.quitar.confirmar }).click();
    await expect(dialogo).toHaveCount(0);
    await expect(linea(admin, ana.nombre, "vacaciones")).toHaveCount(0);
    await expect(linea(admin, ana.nombre, "sueldo")).toBeVisible();
    // Vacaciones is free again.
    await expect(agregarDe(admin, ana.nombre).getByLabel(tc.fila.tipo).locator("option")).toHaveText([
      tt.corto.vacaciones,
      tt.corto.aguinaldo,
      tt.corto.otro,
    ]);
    expect(await reciboDe(periodoId, ana.id, "vacaciones")).toBeNull();
    const { data: log } = await service
      .from("recibo_quitados")
      .select("tipo, estado_al_quitar, quitado_por")
      .eq("periodo_id", periodoId)
      .eq("empleado_id", ana.id);
    expect(log).toEqual([{ tipo: "vacaciones", estado_al_quitar: "borrador", quitado_por: adminPersona.id }]);
    expect((await service.from("recibo_overrides").select("id").eq("recibo_id", vacaciones.id)).data).toEqual([]);
    expect((await service.storage.from("recibos").download(vacaciones.archivo_path)).data).toBeNull();
  });

  await test.step("Ver opens the file in a new tab", async () => {
    const sueldo = (await reciboDe(periodoId, ana.id, "sueldo"))!;
    const pedido = admin.context().waitForEvent("request", (r) => r.url().includes("/object/sign/recibos/"));
    const [pestana] = await Promise.all([
      admin.waitForEvent("popup"),
      linea(admin, ana.nombre, "sueldo")
        .getByRole("button", { name: formatCopy(tc.fila.verDe, { tipo: tt.completo.sueldo, nombre: ana.nombre }) })
        .click(),
    ]);
    const url = (await pedido).url();
    expect(decodeURIComponent(url)).toContain(sueldo.archivo_path);
    expect(url).not.toContain("download=");
    // The Carga page stays where it was.
    await expect(admin).toHaveURL(new RegExp(`/recibos\\?periodo=${periodoId}$`));
    await pestana.close();
  });

  await test.step("publish; Ana and the Admin each sign their own receipt", async () => {
    await admin.getByRole("button", { name: tc.acciones.publicar, exact: true }).click();
    await admin
      .getByRole("dialog", { name: formatCopy(tc.confirmaciones.publicar.title, { periodo: etiqueta }) })
      .getByRole("button", { name: tc.confirmaciones.publicar.confirmar })
      .click();
    await expect(admin.getByText(formatCopy(tc.avisos.publicado, { periodo: etiqueta }))).toBeVisible();

    const anaPage = await sesion(browser, ana);
    await anaPage.goto("/mis-recibos");
    await expect(filaMia(anaPage, "sueldo", etiqueta)).toBeVisible();
    await firmarPropio(anaPage, "sueldo", etiqueta);
    await anaPage.context().close();

    // The Admin: Mis Recibos in the menu, with their own pending receipt only.
    const nav = admin.getByRole("navigation", { name: copy.nav.label });
    await admin.goto("/mi-legajo");
    await expect(nav.getByRole("link", { name: formatCopy(copy.nav.misRecibosPendiente, { label: copy.nav.misRecibos }) })).toBeVisible();
    await admin.goto("/mis-recibos");
    await expect(admin.getByRole("list", { name: tm.lista.label }).getByRole("listitem")).toHaveCount(1);
    await firmarPropio(admin, "sueldo", etiqueta);
    await expect(nav.getByRole("link", { name: copy.nav.misRecibos, exact: true })).toBeVisible();

    expect(await reciboDe(periodoId, ana.id, "sueldo")).toMatchObject({ estado: "firmado" });
    expect(await reciboDe(periodoId, adminPersona.id, "sueldo")).toMatchObject({ estado: "firmado" });
  });

  await test.step("a signed receipt cannot be removed", async () => {
    await admin.goto(`/recibos?periodo=${periodoId}`);
    for (const persona of [ana, adminPersona]) {
      const sueldo = linea(admin, persona.nombre, "sueldo");
      await expect(sueldo).toHaveAttribute("data-estado", "firmado");
      await expect(sueldo.getByRole("button", { name: formatCopy(tc.fila.quitarDe, { tipo: tt.completo.sueldo, nombre: persona.nombre }) })).toBeDisabled();
      await expect(sueldo.getByTestId("motivo-no-quitable")).toHaveText(tc.fila.noQuitable.firmado);
    }
  });

  await admin.context().close();
});
