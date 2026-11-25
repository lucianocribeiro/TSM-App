import { randomInt, randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { formatCopy } from "../src/lib/copy/format";
import { copyMisRecibos } from "../src/lib/copy/mis-recibos";
import { copyRecibos } from "../src/lib/copy/recibos";
import { pdfConTexto } from "../tests/pdf-minimo";
import { adminNuevo, registro } from "./datos";
import { loginAs } from "./helpers";
import { mesAleatorio } from "./recibos-datos";
import { createE2EUser, fillLegajo, localServiceClient } from "./service";

// CR-7: the aguinaldo (SAC) receipt end to end. An Admin creates a June
// period, uploads the sueldo and the aguinaldo for a test employee and
// publishes; the employee sees two items, signs each and downloads each
// (named per type); Estado de firmas shows both with the aguinaldo counts. A
// month without aguinaldo shows one slot. Invented names and DNIs only;
// accounts with receipts stay in the local e2e database, as elsewhere.

const tc = copyRecibos;
const te = copyRecibos.estado;
const tm = copyMisRecibos;
const cuentas = registro();
test.afterAll(cuentas.limpiar);

// The printed spot (CR-6) so no notice interrupts the flow.
const archivo = (dni: string, linea: string) => ({
  name: "recibo.pdf",
  mimeType: "application/pdf",
  buffer: pdfConTexto(["RECIBO DE HABERES - EMPRESA DE PRUEBA", `DNI ${dni}`, linea, "..............................", "Firma Empleado"]),
});

async function anioLibre(mes: number): Promise<number> {
  const service = localServiceClient();
  for (let intento = 0; intento < 50; intento++) {
    const anio = randomInt(2030, 2100);
    const { data } = await service.from("recibo_periodos").select("id").eq("anio", anio).eq("mes", mes).maybeSingle();
    if (!data) return anio;
  }
  throw new Error("no free year");
}

async function sesion(browser: Browser, user: { email: string; password: string }): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await loginAs(page, user);
  return page;
}

const filaCarga = (page: Page, nombre: string) => page.getByRole("list", { name: tc.tabla.label }).getByRole("listitem", { name: nombre });
const slot = (page: Page, nombre: string, tipo: "sueldo" | "aguinaldo") => filaCarga(page, nombre).getByRole("group", { name: tc.tipos[tipo] });
const filaMia = (page: Page, nombre: string) => page.getByRole("list", { name: tm.lista.label }).getByRole("listitem", { name: nombre, exact: true });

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

test("CR-7: a June period with sueldo and aguinaldo, each signed and downloaded on its own; other months have one slot", async ({ browser }) => {
  test.setTimeout(180_000);
  const admin = await sesion(browser, await adminNuevo("aguinaldo-admin", cuentas.add));
  const user = await createE2EUser("aguinaldo-empleado");
  cuentas.add(user.id);
  const nombres = `Aguinaldo ${randomUUID().slice(0, 6)}`;
  const dni = String(randomInt(20_000_000, 45_000_000));
  await fillLegajo(user.id, { nombres, apellido: "Prueba", dni });
  const nombre = `${nombres} Prueba`;
  const service = localServiceClient();

  // 1. Admin: a June period, two slots, both uploaded, published.
  const anio = await anioLibre(6);
  const etiqueta = `06/${anio}`;
  await admin.goto("/recibos");
  await admin.getByRole("button", { name: tc.periodos.nuevo }).click();
  const nuevo = admin.getByRole("dialog", { name: tc.nuevoPeriodo.title });
  await nuevo.getByLabel(tc.nuevoPeriodo.mes).selectOption("6");
  await nuevo.getByLabel(tc.nuevoPeriodo.anio).fill(String(anio));
  await nuevo.getByRole("button", { name: tc.nuevoPeriodo.crear }).click();
  await expect(admin).toHaveURL(/\/recibos\?periodo=[0-9a-f-]{36}$/);
  const periodoId = new URL(admin.url()).searchParams.get("periodo")!;

  await expect(slot(admin, nombre, "sueldo")).toBeVisible();
  await expect(slot(admin, nombre, "aguinaldo")).toBeVisible();
  await expect(slot(admin, nombre, "aguinaldo").getByText(tc.estadosFila.sin_recibo, { exact: true })).toBeVisible();
  await filaCarga(admin, nombre).getByLabel(formatCopy(tc.fila.zona, { nombre }), { exact: true }).setInputFiles(archivo(dni, "Sueldo junio"));
  await expect(slot(admin, nombre, "sueldo").getByText(tc.fila.cargado)).toBeVisible();
  await filaCarga(admin, nombre).getByLabel(formatCopy(tc.fila.zonaAguinaldo, { nombre }), { exact: true }).setInputFiles(archivo(dni, "Aguinaldo junio"));
  await expect(slot(admin, nombre, "aguinaldo").getByText(tc.fila.cargado)).toBeVisible();
  const { data: cargados } = await service.from("recibos").select("tipo, estado").eq("periodo_id", periodoId).eq("empleado_id", user.id);
  expect(cargados?.map((r) => r.tipo).sort()).toEqual(["aguinaldo", "sueldo"]);

  await admin.getByRole("button", { name: tc.acciones.publicar, exact: true }).click();
  await admin
    .getByRole("dialog", { name: formatCopy(tc.confirmaciones.publicar.title, { periodo: etiqueta }) })
    .getByRole("button", { name: tc.confirmaciones.publicar.confirmar })
    .click();
  await expect(admin.getByText(formatCopy(tc.avisos.publicado, { periodo: etiqueta }))).toBeVisible();

  // 2. The employee: two items, sueldo first; each signed and downloaded on its own.
  const empleado = await sesion(browser, user);
  await empleado.goto("/mis-recibos");
  const sueldo = formatCopy(tm.lista.periodo, { periodo: etiqueta });
  const aguinaldo = formatCopy(tm.lista.periodoAguinaldo, { periodo: etiqueta });
  const items = empleado.getByRole("list", { name: tm.lista.label }).getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toHaveAccessibleName(sueldo);
  await expect(items.nth(1)).toHaveAccessibleName(aguinaldo);

  await filaMia(empleado, aguinaldo).getByRole("button", { name: tm.acciones.firmar }).click();
  await dibujarYGuardar(empleado);
  await empleado
    .getByRole("dialog", { name: formatCopy(tm.firmar.titleAguinaldo, { periodo: etiqueta }) })
    .getByRole("button", { name: tm.firmar.confirmar })
    .click();
  await expect(empleado.getByText(formatCopy(tm.firmar.exitoAguinaldo, { periodo: etiqueta }))).toBeVisible();
  await expect(filaMia(empleado, aguinaldo).getByText(tm.estados.firmado, { exact: true })).toBeVisible();
  await expect(filaMia(empleado, sueldo).getByRole("button", { name: tm.acciones.descargar })).toHaveCount(0);

  await filaMia(empleado, sueldo).getByRole("button", { name: tm.acciones.firmar }).click();
  await empleado
    .getByRole("dialog", { name: formatCopy(tm.firmar.title, { periodo: etiqueta }) })
    .getByRole("button", { name: tm.firmar.confirmar })
    .click();
  await expect(empleado.getByText(formatCopy(tm.firmar.exito, { periodo: etiqueta }))).toBeVisible();

  for (const [item, nombreArchivo] of [
    [sueldo, `Recibo-06-${anio}.pdf`],
    [aguinaldo, `Recibo-Aguinaldo-06-${anio}.pdf`],
  ] as const) {
    const [descarga] = await Promise.all([
      empleado.waitForEvent("download"),
      filaMia(empleado, item).getByRole("button", { name: tm.acciones.descargar }).click(),
    ]);
    expect(descarga.suggestedFilename()).toBe(nombreArchivo);
  }
  const { data: evidencias } = await service
    .from("recibo_firmas")
    .select("recibo_id, recibos!inner(tipo, periodo_id)")
    .eq("empleado_id", user.id)
    .eq("recibos.periodo_id", periodoId);
  expect(evidencias).toHaveLength(2);

  // 3. Estado de firmas: both types, signed; the aguinaldo counts.
  await admin.goto(`/recibos/estado?periodo=${periodoId}`);
  const fila = admin.getByRole("list", { name: te.tabla.label }).getByRole("listitem", { name: nombre, exact: true });
  for (const tipo of ["sueldo", "aguinaldo"] as const) {
    const grupo = fila.getByRole("group", { name: te.tipos[tipo] });
    await expect(grupo).toHaveAttribute("data-estado", "firmado");
    await expect(grupo.getByTestId("firmado-at")).toHaveText(/^Firmado el \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  }
  await expect(admin.getByTestId("conteo-estado-aguinaldo")).toHaveText(/^Aguinaldo \(SAC\) · Firmados: 1 · Pendientes: 0 · Sin recibo: \d+$/);
  await expect(admin.getByTestId("conteo-estado")).toHaveText(/^Firmados: 1 · Pendientes: 0 · Sin recibo: \d+$/);
  // Detalle names the type.
  await fila.getByRole("link", { name: formatCopy(te.detalleDeAguinaldo, { nombre }) }).click();
  await expect(admin.getByRole("dialog", { name: formatCopy(te.dialogo.titleAguinaldo, { nombre, periodo: etiqueta }) })).toBeVisible();

  // 4. A month without aguinaldo: one slot, no aguinaldo line.
  const mes = mesAleatorio();
  const otroAnio = await anioLibre(mes);
  const { data: otro } = await service
    .from("recibo_periodos")
    .insert({ anio: otroAnio, mes, created_by: (await service.from("recibo_periodos").select("created_by").eq("id", periodoId).single()).data!.created_by })
    .select("id")
    .single();
  await admin.goto(`/recibos?periodo=${otro!.id}`);
  await expect(filaCarga(admin, nombre)).toBeVisible();
  await expect(filaCarga(admin, nombre).locator('input[type="file"]')).toHaveCount(1);
  await expect(filaCarga(admin, nombre).getByRole("group", { name: tc.tipos.aguinaldo })).toHaveCount(0);
  await admin.goto(`/recibos/estado?periodo=${otro!.id}`);
  await expect(admin.getByTestId("conteo-estado")).toBeVisible();
  await expect(admin.getByTestId("conteo-estado-aguinaldo")).toHaveCount(0);
  await service.from("recibo_periodos").delete().eq("id", otro!.id);
});
