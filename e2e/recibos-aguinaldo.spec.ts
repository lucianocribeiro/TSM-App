import { randomInt, randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { formatCopy } from "../src/lib/copy/format";
import { copyMisRecibos } from "../src/lib/copy/mis-recibos";
import { copyRecibos } from "../src/lib/copy/recibos";
import { copyTiposRecibo } from "../src/lib/copy/tipos-recibo";
import type { TipoRecibo } from "../src/lib/recibos/tipo-recibo";
import { pdfConTexto } from "../tests/pdf-minimo";
import { adminNuevo, registro } from "./datos";
import { loginAs } from "./helpers";
import { createE2EUser, fillLegajo, localServiceClient } from "./service";

// CR-7, as changed by CR-8: the aguinaldo (SAC) receipt is one of four types
// and is allowed in every month. An Admin uploads Sueldo, Aguinaldo and Otro
// for a test employee in a month that is neither June nor December and
// publishes; the employee sees three items in type order, signs and
// downloads each (named per type); Estado de firmas shows every type with
// its own counts and Detalle names the type. Invented names and DNIs only;
// accounts with receipts stay in the local e2e database, as elsewhere.

const tc = copyRecibos;
const te = copyRecibos.estado;
const tm = copyMisRecibos;
const tt = copyTiposRecibo;
const cuentas = registro();
test.afterAll(cuentas.limpiar);

// Neither June nor December: CR-8 removed the month rule.
const MESES = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11];

// The printed spot (CR-6) so no notice interrupts the flow.
const archivo = (dni: string, linea: string) => ({
  name: "recibo.pdf",
  mimeType: "application/pdf",
  buffer: pdfConTexto(["RECIBO DE HABERES - EMPRESA DE PRUEBA", `DNI ${dni}`, linea, "..............................", "Firma Empleado"]),
});

// A draft period, inserted with the service role (any month the test likes).
async function periodoBorrador(adminId: string): Promise<{ id: string; anio: number; mes: number }> {
  const service = localServiceClient();
  for (let intento = 0; intento < 50; intento++) {
    const { data } = await service
      .from("recibo_periodos")
      .insert({ anio: randomInt(2030, 2100), mes: MESES[randomInt(0, MESES.length)], created_by: adminId })
      .select("id, anio, mes")
      .single();
    if (data) return data;
  }
  throw new Error("no free month");
}

async function sesion(browser: Browser, user: { email: string; password: string }): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await loginAs(page, user);
  return page;
}

const filaCarga = (page: Page, nombre: string) => page.getByRole("list", { name: tc.tabla.label }).getByRole("listitem", { name: nombre });
const linea = (page: Page, nombre: string, tipo: TipoRecibo) => filaCarga(page, nombre).locator(`[data-testid="linea-recibo"][data-tipo="${tipo}"]`);
const filaMia = (page: Page, nombre: string) => page.getByRole("list", { name: tm.lista.label }).getByRole("listitem", { name: nombre, exact: true });

async function agregar(page: Page, nombre: string, dni: string, tipo: TipoRecibo) {
  const bloque = filaCarga(page, nombre).getByTestId("agregar-recibo");
  await bloque.getByLabel(tc.fila.tipo).selectOption(tipo);
  await bloque.getByLabel(formatCopy(tc.fila.zona, { tipo: tt.completo[tipo], nombre }), { exact: true }).setInputFiles(archivo(dni, `Recibo ${tipo}`));
  await expect(linea(page, nombre, tipo)).toBeVisible();
}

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

test("CR-8: Sueldo, Aguinaldo and Otro in a month that is not June or December, each signed and downloaded on its own", async ({ browser }) => {
  test.setTimeout(180_000);
  const adminUser = await adminNuevo("tipos-admin", cuentas.add);
  const admin = await sesion(browser, adminUser);
  const user = await createE2EUser("tipos-empleado");
  cuentas.add(user.id);
  const nombres = `Tipos ${randomUUID().slice(0, 6)}`;
  const dni = String(randomInt(20_000_000, 45_000_000));
  await fillLegajo(user.id, { nombres, apellido: "Prueba", dni });
  const nombre = `${nombres} Prueba`;
  const service = localServiceClient();

  // 1. Admin: three types uploaded through "Agregar recibo", then published.
  const periodo = await periodoBorrador(adminUser.id);
  const mm = String(periodo.mes).padStart(2, "0");
  const etiqueta = `${mm}/${periodo.anio}`;
  await admin.goto(`/recibos?periodo=${periodo.id}`);
  await expect(filaCarga(admin, nombre).getByText(tc.estadosFila.sin_recibo, { exact: true })).toBeVisible();
  for (const tipo of ["sueldo", "aguinaldo", "otro"] as const) await agregar(admin, nombre, dni, tipo);
  // Only Vacaciones is still free.
  await expect(filaCarga(admin, nombre).getByTestId("agregar-recibo").getByLabel(tc.fila.tipo).locator("option")).toHaveText([tt.corto.vacaciones]);
  const { data: cargados } = await service.from("recibos").select("tipo").eq("periodo_id", periodo.id).eq("empleado_id", user.id);
  expect(cargados?.map((r) => r.tipo).sort()).toEqual(["aguinaldo", "otro", "sueldo"]);

  await admin.getByRole("button", { name: tc.acciones.publicar, exact: true }).click();
  await admin
    .getByRole("dialog", { name: formatCopy(tc.confirmaciones.publicar.title, { periodo: etiqueta }) })
    .getByRole("button", { name: tc.confirmaciones.publicar.confirmar })
    .click();
  await expect(admin.getByText(formatCopy(tc.avisos.publicado, { periodo: etiqueta }))).toBeVisible();

  // 2. The employee: three items in type order; each signed and downloaded on its own.
  const empleado = await sesion(browser, user);
  await empleado.goto("/mis-recibos");
  const item = (tipo: TipoRecibo) => formatCopy(tm.lista.item, { tipo: tt.completo[tipo], periodo: etiqueta });
  const items = empleado.getByRole("list", { name: tm.lista.label }).getByRole("listitem");
  await expect(items).toHaveCount(3);
  for (const [i, tipo] of (["sueldo", "aguinaldo", "otro"] as const).entries()) await expect(items.nth(i)).toHaveAccessibleName(item(tipo));

  let primera = true;
  for (const tipo of ["aguinaldo", "sueldo", "otro"] as const) {
    await filaMia(empleado, item(tipo)).getByRole("button", { name: tm.acciones.firmar }).click();
    if (primera) await dibujarYGuardar(empleado);
    primera = false;
    const datos = { tipo: tt.completo[tipo], periodo: etiqueta };
    await empleado.getByRole("dialog", { name: formatCopy(tm.firmar.title, datos) }).getByRole("button", { name: tm.firmar.confirmar }).click();
    await expect(empleado.getByText(formatCopy(tm.firmar.exito, datos))).toBeVisible();
    await expect(filaMia(empleado, item(tipo)).getByText(tm.estados.firmado, { exact: true })).toBeVisible();
  }

  for (const [tipo, nombreArchivo] of [
    ["sueldo", `Recibo-${mm}-${periodo.anio}.pdf`],
    ["aguinaldo", `Recibo-Aguinaldo-${mm}-${periodo.anio}.pdf`],
    ["otro", `Recibo-Otro-${mm}-${periodo.anio}.pdf`],
  ] as const) {
    const [descarga] = await Promise.all([
      empleado.waitForEvent("download"),
      filaMia(empleado, item(tipo)).getByRole("button", { name: tm.acciones.descargar }).click(),
    ]);
    expect(descarga.suggestedFilename()).toBe(nombreArchivo);
  }
  const { data: evidencias } = await service
    .from("recibo_firmas")
    .select("recibo_id, recibos!inner(tipo, periodo_id)")
    .eq("empleado_id", user.id)
    .eq("recibos.periodo_id", periodo.id);
  expect(evidencias).toHaveLength(3);

  // 3. Estado de firmas: every type signed, one counts line per other type; Detalle names the type.
  await admin.goto(`/recibos/estado?periodo=${periodo.id}`);
  const fila = admin.getByRole("list", { name: te.tabla.label }).getByRole("listitem", { name: nombre, exact: true });
  await expect(fila.getByTestId("tipo-estado")).toHaveCount(3);
  for (const tipo of ["sueldo", "aguinaldo", "otro"] as const) {
    const grupo = fila.getByRole("group", { name: tt.completo[tipo] });
    await expect(grupo).toHaveAttribute("data-estado", "firmado");
    await expect(grupo.getByTestId("firmado-at")).toHaveText(/^Firmado el \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  }
  await expect(admin.getByTestId("conteo-estado")).toHaveText(/^Sueldo · Firmados: 1 · Pendientes: 0 · Sin recibo: \d+$/);
  const conteos = admin.getByTestId("conteo-estado-tipo");
  await expect(conteos).toHaveText([
    formatCopy(te.conteoTipo, { tipo: tt.corto.aguinaldo, firmados: "1", pendientes: "0" }),
    formatCopy(te.conteoTipo, { tipo: tt.corto.otro, firmados: "1", pendientes: "0" }),
  ]);
  await fila.getByRole("link", { name: formatCopy(te.detalleDe, { tipo: tt.completo.aguinaldo, nombre }) }).click();
  await expect(admin.getByRole("dialog", { name: formatCopy(te.dialogo.title, { tipo: tt.completo.aguinaldo, nombre, periodo: etiqueta }) })).toBeVisible();

  await empleado.context().close();
  await admin.context().close();
});
