import { randomInt, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { formatCopy } from "../src/lib/copy/format";
import { copyRecibos } from "../src/lib/copy/recibos";
import { copyTiposRecibo } from "../src/lib/copy/tipos-recibo";
import { parteAscii } from "../src/lib/recibos/personas";
import type { TipoRecibo } from "../src/lib/recibos/tipo-recibo";
import { adminNuevo, registro } from "./datos";
import { loginAs } from "./helpers";
import { firmadoConServicio, periodoPublicado, reciboEnPeriodo } from "./recibos-datos";
import { createE2EUser, fillLegajo, localServiceClient } from "./service";

// CR-9 end to end: "Descargar todos" in Estado de firmas (PRD Fase 2 RF-32).
// An Admin downloads the ZIP of a published period with a signed Sueldo and
// an unsigned Vacaciones of an employee and an unsigned Sueldo of a test
// Admin: the download is Recibos-MM-AAAA.zip, its entries are exactly those
// three, with "-sin-firmar" on the unsigned ones, and the page stays. A
// draft period shows the button disabled with its reason. An Empleado never
// reaches the button, and the route refuses them. Invented names only;
// accounts with receipts stay in the local e2e database (rows restrict
// deletion), as in the other receipt specs.

const d = copyRecibos.descargarTodos;
const cuentas = registro();
test.afterAll(cuentas.limpiar);

// Entry names of a ZIP, from its central directory (no library; the archive
// is stored, so each entry's data follows its local header as is).
function leerZip(bytes: Buffer): { nombre: string; datos: Buffer }[] {
  let fin = -1;
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (bytes.readUInt32LE(i) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  expect(fin, "end of central directory record").toBeGreaterThanOrEqual(0);
  const total = bytes.readUInt16LE(fin + 10);
  let p = bytes.readUInt32LE(fin + 16);
  const entradas: { nombre: string; datos: Buffer }[] = [];
  for (let n = 0; n < total; n++) {
    expect(bytes.readUInt32LE(p), "central directory header").toBe(0x02014b50);
    const metodo = bytes.readUInt16LE(p + 10);
    const tamano = bytes.readUInt32LE(p + 20);
    const largoNombre = bytes.readUInt16LE(p + 28);
    const largoExtra = bytes.readUInt16LE(p + 30);
    const largoComentario = bytes.readUInt16LE(p + 32);
    const local = bytes.readUInt32LE(p + 42);
    const nombre = bytes.subarray(p + 46, p + 46 + largoNombre).toString("utf8");
    expect(metodo, `${nombre}: stored`).toBe(0);
    expect(bytes.readUInt32LE(local), `${nombre}: local header`).toBe(0x04034b50);
    const inicio = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    entradas.push({ nombre, datos: bytes.subarray(inicio, inicio + tamano) });
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  return entradas;
}

const mmaaaa = (periodo: { anio: number; mes: number }) => `${String(periodo.mes).padStart(2, "0")}-${periodo.anio}`;
const entrada = (persona: { nombres: string; apellido: string }, tipo: TipoRecibo, periodo: { anio: number; mes: number }, firmado: boolean) =>
  `${[parteAscii(persona.apellido), parteAscii(persona.nombres), copyTiposRecibo.corto[tipo], mmaaaa(periodo)].join("-")}${firmado ? "" : `-${d.archivo.sinFirmar}`}.pdf`;

test("Admin: Descargar todos saves the period's ZIP with every current receipt; a draft shows why it cannot", async ({ page }) => {
  test.setTimeout(120_000);
  const m = randomUUID().slice(0, 6);
  const admin = await adminNuevo("zip-admin", cuentas.add);
  const datosAdmin = { nombres: `Admin ${m}`, apellido: "Zip Ádmin" };
  await fillLegajo(admin.id, datosAdmin);
  const empleado = await createE2EUser("zip-empleado");
  cuentas.add(empleado.id);
  const datosEmpleado = { nombres: `Ana ${m}`, apellido: "Núñez Zip" };
  await fillLegajo(empleado.id, datosEmpleado);

  const periodo = await periodoPublicado(admin.id);
  const sueldo = await reciboEnPeriodo(periodo, empleado.id, admin.id, "sueldo");
  await firmadoConServicio(sueldo.id, empleado.id);
  await reciboEnPeriodo(periodo, empleado.id, admin.id, "vacaciones");
  await reciboEnPeriodo(periodo, admin.id, admin.id, "sueldo");

  await loginAs(page, admin);
  await page.goto(`/recibos/estado?periodo=${periodo.id}`);
  const bloque = page.getByTestId("descargar-todos");
  const boton = bloque.getByRole("button", { name: d.boton });
  await expect(boton).toBeEnabled();
  await expect(bloque.getByTestId("descargar-todos-motivo")).toHaveCount(0);

  const descarga = page.waitForEvent("download");
  await boton.click();
  const archivo = await descarga;
  const nombreZip = `${d.archivo.prefijoZip}-${mmaaaa(periodo)}.zip`;
  expect(archivo.suggestedFilename()).toBe(nombreZip);
  await expect(bloque.getByRole("status")).toHaveText(formatCopy(d.listo, { archivo: nombreZip }));
  await expect(boton).toBeEnabled();
  // The page stays.
  await expect(page).toHaveURL(new RegExp(`/recibos/estado\\?periodo=${periodo.id}$`));

  const entradas = leerZip(await readFile((await archivo.path())!));
  expect(entradas.map((e) => e.nombre).sort()).toEqual(
    [
      entrada(datosEmpleado, "sueldo", periodo, true),
      entrada(datosEmpleado, "vacaciones", periodo, false),
      entrada(datosAdmin, "sueldo", periodo, false),
    ].sort(),
  );
  for (const { nombre, datos } of entradas) expect(datos.subarray(0, 5).toString("latin1"), nombre).toBe("%PDF-");
  // ASCII names only (accents dropped, spaces as "-"), never an id.
  for (const { nombre } of entradas) {
    expect(nombre).toMatch(/^[A-Za-z0-9-]+\.pdf$/);
    expect(nombre).not.toContain(empleado.id);
    expect(nombre).not.toContain(admin.id);
  }

  // A draft period: disabled, with the reason.
  let borrador: string | null = null;
  for (let intento = 0; intento < 50 && !borrador; intento++) {
    const { data } = await localServiceClient()
      .from("recibo_periodos")
      .insert({ anio: randomInt(2030, 2101), mes: randomInt(1, 13), created_by: admin.id })
      .select("id")
      .single();
    borrador = data?.id ?? null;
  }
  expect(borrador).not.toBeNull();
  await page.goto(`/recibos/estado?periodo=${borrador}`);
  await expect(page.getByTestId("descargar-todos").getByRole("button", { name: d.boton })).toBeDisabled();
  await expect(page.getByTestId("descargar-todos-motivo")).toHaveText(d.soloPublicado);
  // And the route refuses it as well (409, es-AR message).
  const respuesta = await page.request.get(`/recibos/descargar/${borrador}`);
  expect(respuesta.status()).toBe(409);
  expect(await respuesta.json()).toEqual({ error: d.errors.borrador });
  // An empty draft has no log row (inserted directly): it can go.
  await localServiceClient().from("recibo_periodos").delete().eq("id", borrador!);
});

test("an Empleado never sees Descargar todos and the route refuses them", async ({ page }) => {
  const admin = await adminNuevo("zip-admin-ajeno", cuentas.add);
  const empleado = await createE2EUser("zip-empleado-ajeno");
  cuentas.add(empleado.id);
  await fillLegajo(empleado.id, { nombres: "Beto", apellido: "Sin Zip" });
  const periodo = await periodoPublicado(admin.id);
  await reciboEnPeriodo(periodo, empleado.id, admin.id);

  await loginAs(page, empleado);
  await page.goto(`/recibos/estado?periodo=${periodo.id}`);
  await expect(page).toHaveURL(/\/mi-legajo$/);
  await expect(page.getByTestId("descargar-todos")).toHaveCount(0);

  // The proxy sends an Empleado home before the handler; never a ZIP.
  const respuesta = await page.request.get(`/recibos/descargar/${periodo.id}`, { maxRedirects: 0 });
  expect(respuesta.status()).not.toBe(200);
  expect(respuesta.headers()["content-type"] ?? "").not.toContain("application/zip");
  expect(respuesta.headers()["content-disposition"] ?? "").toBe("");
});
