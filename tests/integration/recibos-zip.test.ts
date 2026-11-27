import { randomUUID } from "node:crypto";
import { crc32 } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/copy/es-AR";
import { copyRecibos } from "@/lib/copy/recibos";
import { crearDesactivado, type ActorCapturado } from "./actores";
import { anonClient, createTestUser, deleteTestUsers, serviceClient, type TestUser, type TypedClient } from "./helpers";
import { despejarRetenidos, firmarRecibo, nuevaFirma, nuevoPeriodo, nuevoRecibo, ponerDni, RECIBOS_BUCKET, rutaRecibo, subir } from "./recibos";

// CR-9 ("Descargar todos") against the local stack: GET
// /recibos/descargar/[periodoId] as the signed-in user's own session (no
// service role in the route). The ZIP is parsed back here and checked entry
// by entry: one per current receipt, the signed file when signed, the
// original (named -sin-firmar) otherwise, never a replaced version, never
// another period's file. Refusals read no file. Invented names and DNIs.
// Append-only rows (evidence, history) stay, as in the other receipt suites.

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const ruta = await import("@/app/(app)/recibos/descargar/[periodoId]/route");

const service = serviceClient();
const ez = copyRecibos.descargarTodos.errors;
let admin: TestUser;
let dora: TestUser;
let ana: TestUser;
let beto: TestUser;
let adminInactivo: ActorCapturado;
const cuentas: string[] = [];

type Periodo = { id: string; anio: number; mes: number };
let publicado: Periodo;
let cerrado: Periodo;
let otro: Periodo;
const bytes = {
  firmado: Buffer.from("%PDF-1.4\n% CR9 signed sueldo of Ana\n%%EOF\n"),
  historial: Buffer.from("%PDF-1.4\n% CR9 replaced version of Ana\n%%EOF\n"),
  vacaciones: Buffer.from("%PDF-1.4\n% CR9 unsigned vacaciones of Ana\n%%EOF\n"),
  dora: Buffer.from("%PDF-1.4\n% CR9 unsigned sueldo of the Admin\n%%EOF\n"),
  otroPeriodo: Buffer.from("%PDF-1.4\n% CR9 another period\n%%EOF\n"),
  cerrado: Buffer.from("%PDF-1.4\n% CR9 closed period\n%%EOF\n"),
};

const mm = (p: Periodo) => `${String(p.mes).padStart(2, "0")}-${p.anio}`;

// A receipt row with its current file uploaded.
async function reciboConArchivo(periodo: Periodo, dueno: string, contenido: Buffer, tipo: "sueldo" | "vacaciones" = "sueldo") {
  const id = await nuevoRecibo(service, periodo.id, dueno, admin.id, tipo);
  const { data } = await service.from("recibos").select("archivo_path").eq("id", id).single();
  await subir(service, RECIBOS_BUCKET, data!.archivo_path, contenido, "application/pdf");
  return { id, path: data!.archivo_path };
}

beforeAll(async () => {
  admin = await createTestUser(service, "cr9-admin", "admin");
  dora = await createTestUser(service, "cr9-admin-dueno", "admin");
  ana = await createTestUser(service, "cr9-ana");
  beto = await createTestUser(service, "cr9-beto");
  adminInactivo = await crearDesactivado(service, admin, "cr9-admin-inactivo", "admin");
  cuentas.push(admin.id, dora.id, ana.id, beto.id, adminInactivo.id);
  await ponerDni(service, [dora.id, ana.id, beto.id]);
  for (const [user, nombres, apellido] of [
    [ana, "Ana", "Muñoz Peña"],
    [dora, "Dora", "Administra"],
  ] as const) {
    const { error } = await service.from("legajos").update({ nombres, apellido }).eq("profile_id", user.id);
    if (error) throw new Error(`legajo setup failed: ${error.message}`);
  }

  publicado = await nuevoPeriodo(service, admin.id, "publicado");
  // Ana's Sueldo: replaced once (the old file stays in storage, referenced
  // by the history), then signed; the current file is the signed one.
  const sueldo = await reciboConArchivo(publicado, ana.id, bytes.firmado);
  const viejo = rutaRecibo(ana.id, publicado.id);
  await subir(service, RECIBOS_BUCKET, viejo, bytes.historial, "application/pdf");
  const historial = await service.from("recibo_historial").insert({
    recibo_id: sueldo.id,
    periodo_id: publicado.id,
    empleado_id: ana.id,
    archivo_path: viejo,
    archivo_bytes: bytes.historial.byteLength,
    estado_al_reemplazo: "pendiente",
    cargado_por: admin.id,
    cargado_at: new Date().toISOString(),
    reemplazado_por: admin.id,
  });
  if (historial.error) throw new Error(`history setup failed: ${historial.error.message}`);
  await firmarRecibo(service, sueldo.id, ana.id, await nuevaFirma(service, ana.id));
  // Ana's Vacaciones and the Admin's own Sueldo, both unsigned.
  await reciboConArchivo(publicado, ana.id, bytes.vacaciones, "vacaciones");
  await reciboConArchivo(publicado, dora.id, bytes.dora);

  // Another period with Ana's file: never in the first ZIP.
  otro = await nuevoPeriodo(service, admin.id, "publicado");
  await reciboConArchivo(otro, ana.id, bytes.otroPeriodo);

  cerrado = await nuevoPeriodo(service, admin.id, "cerrado");
  await reciboConArchivo(cerrado, beto.id, bytes.cerrado);
}, 120_000);

afterAll(async () => {
  session.client = null;
  await despejarRetenidos(service, cuentas);
  await deleteTestUsers(service, cuentas);
});

async function pedir(client: unknown, periodoId: string): Promise<Response> {
  session.client = client;
  return ruta.GET(new Request(`http://localhost/recibos/descargar/${periodoId}`), { params: Promise.resolve({ periodoId }) });
}

// A small ZIP reader: the end record, the central directory and each local
// header, STORE only; every entry's CRC is checked against its bytes.
type Entrada = { nombre: string; bytes: Buffer; flags: number; metodo: number };
function leerZip(zip: Buffer): Entrada[] {
  const fin = zip.length - 22;
  expect(zip.readUInt32LE(fin)).toBe(0x06054b50);
  const total = zip.readUInt16LE(fin + 10);
  const tamanoCentral = zip.readUInt32LE(fin + 12);
  let p = zip.readUInt32LE(fin + 16);
  expect(p + tamanoCentral).toBe(fin);
  const entradas: Entrada[] = [];
  for (let i = 0; i < total; i++) {
    expect(zip.readUInt32LE(p)).toBe(0x02014b50);
    const flags = zip.readUInt16LE(p + 8);
    const metodo = zip.readUInt16LE(p + 10);
    const crc = zip.readUInt32LE(p + 16);
    const tamano = zip.readUInt32LE(p + 20);
    const largoNombre = zip.readUInt16LE(p + 28);
    const local = zip.readUInt32LE(p + 42);
    const nombre = zip.subarray(p + 46, p + 46 + largoNombre).toString("utf8");
    expect(zip.readUInt32LE(local)).toBe(0x04034b50);
    expect(zip.subarray(local + 30, local + 30 + zip.readUInt16LE(local + 26)).toString("utf8")).toBe(nombre);
    const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const datos = zip.subarray(inicio, inicio + tamano);
    expect(crc32(datos) >>> 0, nombre).toBe(crc);
    entradas.push({ nombre, bytes: Buffer.from(datos), flags, metodo });
    p += 46 + largoNombre + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32);
  }
  return entradas;
}

// The user's own client, with every storage access and table read recorded.
function espiado(client: TypedClient) {
  const storage = vi.spyOn(client.storage, "from");
  const tablas = vi.spyOn(client, "from");
  return {
    client,
    storage,
    tablas: () => tablas.mock.calls.map((llamada) => llamada[0]),
    restaurar: () => {
      storage.mockRestore();
      tablas.mockRestore();
    },
  };
}

describe("GET /recibos/descargar/[periodoId] as an active Admin", () => {
  it("a published period: 200, a flat ZIP of the current receipts only (signed file when signed, original -sin-firmar otherwise)", async () => {
    const respuesta = await pedir(admin.client, publicado.id);
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("content-type")).toBe("application/zip");
    expect(respuesta.headers.get("content-disposition")).toBe(`attachment; filename="Recibos-${mm(publicado)}.zip"`);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");

    const entradas = leerZip(Buffer.from(await respuesta.arrayBuffer()));
    // By surname (Administra before Muñoz Peña), then type order.
    expect(entradas.map((x) => x.nombre)).toEqual([
      `Administra-Dora-Sueldo-${mm(publicado)}-sin-firmar.pdf`,
      `Munoz-Pena-Ana-Sueldo-${mm(publicado)}.pdf`,
      `Munoz-Pena-Ana-Vacaciones-${mm(publicado)}-sin-firmar.pdf`,
    ]);
    expect(entradas.map((x) => x.bytes)).toEqual([bytes.dora, bytes.firmado, bytes.vacaciones]);
    for (const entrada of entradas) {
      expect(entrada.metodo, entrada.nombre).toBe(0);
      expect(entrada.flags & 0x0800, entrada.nombre).toBe(0x0800);
      expect(entrada.nombre).not.toMatch(/[/\\]/);
      // Never an id or a DNI in a name.
      for (const id of cuentas) expect(entrada.nombre).not.toContain(id);
      expect(entrada.nombre).not.toMatch(/\d{7,8}/);
    }
    // No replaced version, no other period's file.
    const todos = entradas.map((x) => x.bytes.toString("latin1")).join("|");
    expect(todos).not.toContain(bytes.historial.toString("latin1"));
    expect(todos).not.toContain(bytes.otroPeriodo.toString("latin1"));
  });

  it("a closed period: 200 with its receipt", async () => {
    const respuesta = await pedir(admin.client, cerrado.id);
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("content-disposition")).toBe(`attachment; filename="Recibos-${mm(cerrado)}.zip"`);
    const entradas = leerZip(Buffer.from(await respuesta.arrayBuffer()));
    expect(entradas).toHaveLength(1);
    expect(entradas[0].nombre).toMatch(new RegExp(`-Sueldo-${mm(cerrado)}-sin-firmar\\.pdf$`));
    expect(entradas[0].bytes).toEqual(bytes.cerrado);
  });

  it("a draft period: 409; a published period without receipts: 409; an unknown id: 404; a bad id: 400", async () => {
    const borrador = await nuevoPeriodo(service, admin.id, "borrador");
    await reciboConArchivo(borrador, beto.id, Buffer.from("%PDF-1.4\n% CR9 draft\n%%EOF\n"));
    const vacio = await nuevoPeriodo(service, admin.id, "publicado");
    for (const [id, status, error] of [
      [borrador.id, 409, ez.borrador],
      [vacio.id, 409, ez.sinRecibos],
      [randomUUID(), 404, ez.inexistente],
      ["no-es-un-uuid", 400, ez.invalido],
    ] as const) {
      const respuesta = await pedir(admin.client, id);
      expect(respuesta.status, id).toBe(status);
      expect(respuesta.headers.get("content-type"), id).toContain("application/json");
      expect(await respuesta.json(), id).toEqual({ error });
    }
    await service.from("recibo_periodos").delete().eq("id", vacio.id);
  });

  it("a file missing in Storage: the whole request fails (500), no ZIP body", async () => {
    const periodo = await nuevoPeriodo(service, admin.id, "publicado");
    await reciboConArchivo(periodo, ana.id, Buffer.from("%PDF-1.4\n% CR9 present\n%%EOF\n"));
    // A row whose object was never uploaded.
    await nuevoRecibo(service, periodo.id, beto.id, admin.id);
    const respuesta = await pedir(admin.client, periodo.id);
    expect(respuesta.status).toBe(500);
    expect(respuesta.headers.get("content-type")).toContain("application/json");
    expect(await respuesta.json()).toEqual({ error: ez.lectura });
  });
});

describe("GET /recibos/descargar/[periodoId] refused before any read", () => {
  it.each([
    ["no session", 401, () => anonClient()],
    ["an Empleado", 403, () => ana.client],
    // Deactivation closes the account's sessions: no valid session, 401.
    ["a deactivated Admin (session captured before)", 401, () => adminInactivo.client],
  ] as const)("%s: %i, no file read, only the caller's own profile", async (_quien, status, cliente) => {
    const espia = espiado(cliente());
    try {
      const respuesta = await pedir(espia.client, publicado.id);
      expect(respuesta.status).toBe(status);
      expect(respuesta.headers.get("content-type")).toContain("application/json");
      expect(await respuesta.json()).toEqual({ error: copy.cuentas.errors.noAutorizado });
      expect(espia.storage).not.toHaveBeenCalled();
      expect(espia.tablas().filter((tabla) => tabla !== "profiles")).toEqual([]);
    } finally {
      espia.restaurar();
    }
  });
});
