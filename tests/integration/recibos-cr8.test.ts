import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copyMisRecibos } from "@/lib/copy/mis-recibos";
import { copyRecibos } from "@/lib/copy/recibos";
import { Constants, type Database } from "@/lib/supabase/database.types";
import { pdfConTexto } from "../pdf-minimo";
import { pngFirma } from "../png-minimo";
import { crearDesactivado, type ActorCapturado } from "./actores";
import { anonClient, createTestUser, deleteTestUsers, serviceClient, type TestUser, type TypedClient } from "./helpers";
import {
  despejarRetenidos,
  firmarRecibo,
  mesActualArgentina,
  nuevaFirma,
  nuevoPeriodo,
  nuevoRecibo,
  ponerDni,
  RECIBOS_BUCKET,
  rutaRecibo,
  subir,
} from "./recibos";

// CR-8 against the local stack: the four receipt types in every month, one
// per type; Quitar (recibo_quitar, the recibo_quitados log, the controlled
// delete of history and overrides, the quitarRecibo action with its files);
// Admins as receipt owners; no receipt without a DNI; no future periods; and
// isolation for every type. Invented names and DNIs only. Append-only rows
// (evidence, history, overrides, removal lines) stay, as in the other
// receipt suites.

type Tipo = Database["public"]["Enums"]["recibo_tipo"];

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const recibos = await import("@/app/(app)/recibos/actions");
const misRecibos = await import("@/app/(app)/mis-recibos/actions");
const { listarMisRecibos } = await import("@/lib/recibos/mis-recibos-datos");

const service = serviceClient();
const e = copyRecibos.errors;
const me = copyMisRecibos.errors;
const NO_JUNIO_NI_DICIEMBRE = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11];
let admin: TestUser;
let adminDueno: TestUser;
let adminSinDni: TestUser;
let ana: TestUser;
let beto: TestUser;
let sinDni: TestUser;
let adminInactivo: ActorCapturado;
const cuentas: string[] = [];

beforeAll(async () => {
  admin = await createTestUser(service, "cr8-admin", "admin");
  adminDueno = await createTestUser(service, "cr8-admin-dueno", "admin");
  adminSinDni = await createTestUser(service, "cr8-admin-sin-dni", "admin");
  ana = await createTestUser(service, "cr8-ana");
  beto = await createTestUser(service, "cr8-beto");
  sinDni = await createTestUser(service, "cr8-sin-dni");
  adminInactivo = await crearDesactivado(service, admin, "cr8-admin-inactivo", "admin");
  cuentas.push(admin.id, adminDueno.id, adminSinDni.id, ana.id, beto.id, sinDni.id, adminInactivo.id);
  await ponerDni(service, [admin.id, adminDueno.id, ana.id, beto.id, adminInactivo.id]);
  for (const [user, nombres, apellido] of [
    [adminDueno, "Dora", "Administra"],
    [ana, "Ana", "Prueba Tipos"],
  ] as const) {
    const { error } = await service.from("legajos").update({ nombres, apellido }).eq("profile_id", user.id);
    if (error) throw new Error(`legajo setup failed: ${error.message}`);
  }
}, 90_000);

afterAll(async () => {
  session.client = null;
  await despejarRetenidos(service, cuentas);
  await deleteTestUsers(service, cuentas);
});

const como = (user: TestUser) => {
  session.client = user.client;
};

const registrar = (
  c: TypedClient,
  periodoId: string,
  empleadoId: string,
  tipo: Tipo,
  opciones: { path?: string; reemplazar?: boolean } = {},
) =>
  c.rpc("recibo_registrar", {
    p_periodo_id: periodoId,
    p_empleado_id: empleadoId,
    p_tipo: tipo,
    p_archivo_path: opciones.path ?? rutaRecibo(empleadoId, periodoId),
    p_archivo_bytes: 2048,
    p_reemplazar: opciones.reemplazar ?? false,
  });

const quitar = (c: TypedClient, reciboId: string) => c.rpc("recibo_quitar", { p_recibo_id: reciboId });

// Everything recibo_quitar could touch for a receipt.
async function rastro(reciboId: string, periodoId: string) {
  const [recibo, historial, overrides, quitados] = await Promise.all([
    service.from("recibos").select("*").eq("id", reciboId),
    service.from("recibo_historial").select("*").eq("recibo_id", reciboId).order("id"),
    service.from("recibo_overrides").select("*").eq("recibo_id", reciboId).order("id"),
    service.from("recibo_quitados").select("*").eq("periodo_id", periodoId).order("id"),
  ]);
  return { recibo: recibo.data, historial: historial.data, overrides: overrides.data, quitados: quitados.data };
}

// A receipt with one replaced file (history) and one override; the paths
// of the three rows (the override's is the current file's).
async function reciboConHistoria(periodoId: string, empleadoId: string, tipo: Tipo = "sueldo") {
  const reciboId = await nuevoRecibo(service, periodoId, empleadoId, admin.id, tipo);
  const actual = (await service.from("recibos").select("archivo_path").eq("id", reciboId).single()).data!.archivo_path;
  const anterior = rutaRecibo(empleadoId, periodoId);
  const historial = await service.from("recibo_historial").insert({
    recibo_id: reciboId,
    periodo_id: periodoId,
    empleado_id: empleadoId,
    tipo,
    archivo_path: anterior,
    archivo_bytes: 512,
    estado_al_reemplazo: "pendiente",
    cargado_por: admin.id,
    cargado_at: new Date(Date.now() - 3_600_000).toISOString(),
    reemplazado_por: admin.id,
  });
  const override = await service.from("recibo_overrides").insert({ recibo_id: reciboId, motivo: "dni_no_encontrado", archivo_path: anterior, admin_id: admin.id });
  if (historial.error || override.error) throw new Error(`history setup failed: ${historial.error?.message ?? override.error?.message}`);
  return { reciboId, actual, anterior };
}

// ---------------------------------------------------------------------------
// Types (D1)
// ---------------------------------------------------------------------------
describe("receipt types", () => {
  it("the enum has the four types in display order, and every stored receipt has one of them", async () => {
    expect(Constants.public.Enums.recibo_tipo).toEqual(["sueldo", "vacaciones", "aguinaldo", "otro"]);
    const { data, error } = await service.from("recibos").select("tipo").limit(1000);
    expect(error).toBeNull();
    for (const fila of data ?? []) expect(Constants.public.Enums.recibo_tipo).toContain(fila.tipo);
  });

  it("every type in a month that is not June or December, through the service role and recibo_registrar", async () => {
    const directo = await nuevoPeriodo(service, admin.id, "publicado", NO_JUNIO_NI_DICIEMBRE);
    for (const tipo of Constants.public.Enums.recibo_tipo) {
      expect((await nuevoRecibo(service, directo.id, beto.id, admin.id, tipo)).length).toBeGreaterThan(0);
    }
    const p = await nuevoPeriodo(service, admin.id, "borrador", NO_JUNIO_NI_DICIEMBRE);
    for (const tipo of Constants.public.Enums.recibo_tipo) {
      expect((await registrar(admin.client, p.id, ana.id, tipo)).error, tipo).toBeNull();
    }
    const { data } = await service.from("recibos").select("tipo, estado").eq("periodo_id", p.id).eq("empleado_id", ana.id);
    expect(data?.map((r) => r.tipo).sort()).toEqual(["aguinaldo", "otro", "sueldo", "vacaciones"]);
  });

  it("two receipts of the same type are refused; the type never changes", async () => {
    const p = await nuevoPeriodo(service, admin.id, "borrador", NO_JUNIO_NI_DICIEMBRE);
    const id = await nuevoRecibo(service, p.id, ana.id, admin.id, "vacaciones");
    const segundo = await service
      .from("recibos")
      .insert({ periodo_id: p.id, empleado_id: ana.id, tipo: "vacaciones", archivo_path: rutaRecibo(ana.id, p.id), archivo_bytes: 10, cargado_por: admin.id });
    expect(segundo.error?.code).toBe("23505");
    expect((await registrar(admin.client, p.id, ana.id, "vacaciones")).error).toMatchObject({ code: "55000", hint: "requiere_reemplazo" });

    const cambio = await service.from("recibos").update({ tipo: "otro" }).eq("id", id);
    expect(cambio.error).toMatchObject({ code: "55000", hint: "tipo_inmutable" });
    expect((await service.from("recibos").select("id, tipo").eq("periodo_id", p.id)).data).toEqual([{ id, tipo: "vacaciones" }]);
  });
});

// ---------------------------------------------------------------------------
// Quitar (D2): the function
// ---------------------------------------------------------------------------
describe("recibo_quitar", () => {
  it("a draft receipt: removed with its history and overrides, one removal line, every stored path returned", async () => {
    const p = await nuevoPeriodo(service, admin.id, "borrador");
    const r = await reciboConHistoria(p.id, ana.id, "vacaciones");
    const { data, error } = await quitar(admin.client, r.reciboId);
    expect(error).toBeNull();
    expect([...(data ?? [])].sort()).toEqual([r.actual, r.anterior].sort());

    const despues = await rastro(r.reciboId, p.id);
    expect(despues.recibo).toEqual([]);
    expect(despues.historial).toEqual([]);
    expect(despues.overrides).toEqual([]);
    expect(despues.quitados).toHaveLength(1);
    const [linea] = despues.quitados!;
    expect(Object.keys(linea).sort()).toEqual(["empleado_id", "estado_al_quitar", "id", "periodo_id", "quitado_en", "quitado_por", "tipo"]);
    expect(linea).toMatchObject({ periodo_id: p.id, empleado_id: ana.id, tipo: "vacaciones", estado_al_quitar: "borrador", quitado_por: admin.id });
    expect(Math.abs(new Date(linea.quitado_en).getTime() - Date.now())).toBeLessThan(60_000);
  });

  it("a published, unsigned receipt: removed, as publicado_pendiente", async () => {
    const p = await nuevoPeriodo(service, admin.id, "publicado");
    const id = await nuevoRecibo(service, p.id, ana.id, admin.id, "otro");
    expect((await quitar(admin.client, id)).error).toBeNull();
    const despues = await rastro(id, p.id);
    expect(despues.recibo).toEqual([]);
    expect(despues.quitados?.map((q) => [q.tipo, q.estado_al_quitar])).toEqual([["otro", "publicado_pendiente"]]);
  });

  it("refuses a signed receipt, a receipt replaced after a signature, a closed period and a missing receipt; nothing changes", async () => {
    // Signed.
    const firmadoP = await nuevoPeriodo(service, admin.id, "publicado");
    const firmado = await nuevoRecibo(service, firmadoP.id, beto.id, admin.id);
    await firmarRecibo(service, firmado, beto.id, await nuevaFirma(service, beto.id));
    // Signed, then replaced (pending again, the signature evidence stays).
    const reemplazadoP = await nuevoPeriodo(service, admin.id, "publicado");
    const reemplazado = (await registrar(admin.client, reemplazadoP.id, beto.id, "sueldo")).data!;
    await firmarRecibo(service, reemplazado, beto.id, await nuevaFirma(service, beto.id));
    expect((await registrar(admin.client, reemplazadoP.id, beto.id, "sueldo", { reemplazar: true })).error).toBeNull();
    expect((await service.from("recibos").select("estado").eq("id", reemplazado).single()).data).toEqual({ estado: "pendiente" });
    // Closed.
    const cerradoP = await nuevoPeriodo(service, admin.id, "cerrado");
    const cerrado = await reciboConHistoria(cerradoP.id, beto.id);

    for (const [nombre, id, periodo, esperado] of [
      ["signed", firmado, firmadoP.id, { code: "55000", hint: "recibo_con_firma" }],
      ["replaced after a signature", reemplazado, reemplazadoP.id, { code: "55000", hint: "recibo_con_firma" }],
      ["closed period", cerrado.reciboId, cerradoP.id, { code: "55000", hint: "periodo_cerrado" }],
    ] as const) {
      const antes = await rastro(id, periodo);
      expect((await quitar(admin.client, id)).error, nombre).toMatchObject(esperado);
      expect(await rastro(id, periodo), nombre).toEqual(antes);
    }
    expect((await quitar(admin.client, randomUUID())).error).toMatchObject({ code: "P0002", hint: "recibo_inexistente" });
  });

  it("an Empleado, an inactive Admin and anon cannot run it; nothing changes", async () => {
    const p = await nuevoPeriodo(service, admin.id, "borrador");
    const r = await reciboConHistoria(p.id, ana.id);
    const antes = await rastro(r.reciboId, p.id);
    for (const [quien, cliente] of [
      ["empleado", ana.client],
      ["admin inactivo", adminInactivo.porToken],
      ["anon", anonClient()],
    ] as const) {
      expect((await quitar(cliente, r.reciboId)).error?.code, quien).toBe("42501");
    }
    expect(await rastro(r.reciboId, p.id)).toEqual(antes);
  });

  it("removing receipt A leaves receipt B's history and overrides untouched", async () => {
    const p = await nuevoPeriodo(service, admin.id, "borrador");
    const a = await reciboConHistoria(p.id, ana.id);
    const b = await reciboConHistoria(p.id, beto.id);
    const antesB = await rastro(b.reciboId, p.id);
    expect((await quitar(admin.client, a.reciboId)).error).toBeNull();
    const despuesB = await rastro(b.reciboId, p.id);
    expect(despuesB.recibo).toEqual(antesB.recibo);
    expect(despuesB.historial).toEqual(antesB.historial);
    expect(despuesB.overrides).toEqual(antesB.overrides);
    expect(despuesB.historial).toHaveLength(1);
    expect(despuesB.overrides).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Quitar (D2): append-only outside the function
// ---------------------------------------------------------------------------
describe("history, overrides and removal lines stay append-only outside recibo_quitar", () => {
  it("a direct DELETE is refused for the service role (registro_inmutable) and for authenticated users (no grant)", async () => {
    const p = await nuevoPeriodo(service, admin.id, "borrador");
    const r = await reciboConHistoria(p.id, ana.id);
    const { data: linea, error } = await service
      .from("recibo_quitados")
      .insert({ periodo_id: p.id, empleado_id: ana.id, tipo: "sueldo", estado_al_quitar: "borrador", quitado_por: admin.id })
      .select("id")
      .single();
    expect(error).toBeNull();
    const antes = await rastro(r.reciboId, p.id);

    for (const tabla of ["recibo_historial", "recibo_overrides"] as const) {
      const borrado = await service.from(tabla).delete().eq("recibo_id", r.reciboId);
      expect(borrado.error, tabla).toMatchObject({ code: "55000", hint: "registro_inmutable" });
      for (const cliente of [admin.client, ana.client]) {
        expect((await cliente.from(tabla).delete().eq("recibo_id", r.reciboId)).error?.code, tabla).toBe("42501");
      }
    }
    const borradoLinea = await service.from("recibo_quitados").delete().eq("id", linea!.id);
    expect(borradoLinea.error).toMatchObject({ code: "55000", hint: "registro_inmutable" });
    const cambioLinea = await service.from("recibo_quitados").update({ tipo: "otro" }).eq("id", linea!.id);
    expect(cambioLinea.error).toMatchObject({ code: "55000", hint: "registro_inmutable" });
    for (const cliente of [admin.client, ana.client]) {
      expect((await cliente.from("recibo_quitados").delete().eq("id", linea!.id)).error?.code).toBe("42501");
    }
    expect(await rastro(r.reciboId, p.id)).toEqual(antes);
  });

  it("recibo_quitados is not readable by an Admin or an Empleado", async () => {
    for (const cliente of [admin.client, ana.client]) {
      const { data, error } = await cliente.from("recibo_quitados").select("id").limit(1);
      expect(data).toBeNull();
      expect(error?.code).toBe("42501");
    }
  });
});

// ---------------------------------------------------------------------------
// Quitar (D2): the Server Action, files included
// ---------------------------------------------------------------------------
describe("quitarRecibo", () => {
  const existe = async (path: string) => (await service.storage.from(RECIBOS_BUCKET).download(path)).data !== null;
  const pdf = () => pdfConTexto(["RECIBO DE HABERES - EMPRESA DE PRUEBA", "Quitar"]);

  it("removes the receipt and every stored file (current and replaced)", async () => {
    const p = await nuevoPeriodo(service, admin.id, "borrador");
    const r = await reciboConHistoria(p.id, ana.id, "aguinaldo");
    await subir(service, RECIBOS_BUCKET, r.actual, pdf(), "application/pdf");
    await subir(service, RECIBOS_BUCKET, r.anterior, pdf(), "application/pdf");
    como(admin);
    expect(await recibos.quitarRecibo({ reciboId: r.reciboId })).toEqual({ ok: true });
    expect(await existe(r.actual)).toBe(false);
    expect(await existe(r.anterior)).toBe(false);
    expect((await rastro(r.reciboId, p.id)).recibo).toEqual([]);
  });

  it("a signed receipt is refused with its message, and its file stays", async () => {
    const p = await nuevoPeriodo(service, admin.id, "publicado");
    const id = await nuevoRecibo(service, p.id, beto.id, admin.id);
    const { archivo_path } = (await service.from("recibos").select("archivo_path").eq("id", id).single()).data!;
    await subir(service, RECIBOS_BUCKET, archivo_path, pdf(), "application/pdf");
    await firmarRecibo(service, id, beto.id, await nuevaFirma(service, beto.id));
    como(admin);
    expect(await recibos.quitarRecibo({ reciboId: id })).toEqual({ ok: false, error: e.quitarFirmado });
    expect(await existe(archivo_path)).toBe(true);
    expect((await service.from("recibos").select("id").eq("id", id)).data).toEqual([{ id }]);
    como(admin);
    expect(await recibos.quitarRecibo({ reciboId: randomUUID() })).toEqual({ ok: false, error: e.reciboInexistente });
  });
});

// ---------------------------------------------------------------------------
// Admins with receipts (D4)
// ---------------------------------------------------------------------------
describe("an Admin as a receipt owner", () => {
  async function registrarFirmaDe(user: TestUser) {
    como(user);
    const png = pngFirma();
    const preparada = await misRecibos.prepararSubidaFirma({ tamano: png.byteLength, tipo: "image/png" });
    if (!preparada.ok || !preparada.data) throw new Error(`prepare failed: ${JSON.stringify(preparada)}`);
    const { error } = await anonClient()
      .storage.from(preparada.data.bucket)
      .uploadToSignedUrl(preparada.data.path, preparada.data.token, png, { contentType: "image/png" });
    if (error) throw new Error(`upload failed: ${error.message}`);
    como(user);
    const registrada = await misRecibos.registrarFirma({ path: preparada.data.path });
    if (!registrada.ok) throw new Error(`signature registration failed: ${JSON.stringify(registrada)}`);
  }

  it("gets a receipt registered, sees it, signs it and downloads it; the counter goes 1 -> 0", async () => {
    const contador = async () => (await adminDueno.client.rpc("mis_recibos_pendientes_count")).data;
    const antes = (await contador())!;
    const p = await nuevoPeriodo(service, admin.id, "publicado");
    const path = rutaRecibo(adminDueno.id, p.id);
    await subir(service, RECIBOS_BUCKET, path, pdfConTexto(["RECIBO DE HABERES - EMPRESA DE PRUEBA", "Dora Administra"]), "application/pdf");
    const { data: reciboId, error } = await registrar(admin.client, p.id, adminDueno.id, "sueldo", { path });
    expect(error).toBeNull();
    expect(await contador()).toBe(antes + 1);

    const lista = await listarMisRecibos(adminDueno.client, adminDueno.id);
    expect(lista?.find((r) => r.id === reciboId)).toMatchObject({ tipo: "sueldo", anio: p.anio, mes: p.mes, estado: "pendiente" });
    // Only their own receipts, though RLS lets an Admin read every row.
    const ajenos = (await service.from("recibos").select("id").neq("empleado_id", adminDueno.id).limit(1000)).data ?? [];
    expect(lista?.some((r) => ajenos.some((a) => a.id === r.id))).toBe(false);

    await registrarFirmaDe(adminDueno);
    como(adminDueno);
    expect(await misRecibos.firmarRecibo({ reciboId: reciboId! })).toMatchObject({ ok: true, data: { estado: "firmado" } });
    expect(await contador()).toBe(antes);
    expect((await service.from("recibo_firmas").select("empleado_id").eq("recibo_id", reciboId!)).data).toEqual([{ empleado_id: adminDueno.id }]);

    como(adminDueno);
    const descarga = await misRecibos.obtenerUrlRecibo({ reciboId: reciboId!, modo: "descargar" });
    expect(descarga.ok && decodeURIComponent(descarga.data!.url)).toContain(`Recibo-${String(p.mes).padStart(2, "0")}-${p.anio}.pdf`);
  });

  it("cannot sign or open another account's receipt through Mis Recibos", async () => {
    const p = await nuevoPeriodo(service, admin.id, "publicado");
    const id = await nuevoRecibo(service, p.id, ana.id, admin.id);
    como(adminDueno);
    expect(await misRecibos.firmarRecibo({ reciboId: id })).toEqual({ ok: false, error: me.noEncontrado });
    como(adminDueno);
    expect(await misRecibos.obtenerUrlRecibo({ reciboId: id, modo: "ver" })).toEqual({ ok: false, error: me.noEncontrado });
    expect((await service.from("recibos").select("estado").eq("id", id).single()).data).toEqual({ estado: "pendiente" });
    expect((await service.from("recibo_firmas").select("id").eq("recibo_id", id)).data).toEqual([]);
  });

  it("an account without a DNI gets no receipt (sin_dni), Empleado or Admin; an inactive account is refused as before", async () => {
    const p = await nuevoPeriodo(service, admin.id, "borrador");
    for (const destino of [sinDni.id, adminSinDni.id]) {
      expect((await registrar(admin.client, p.id, destino, "sueldo")).error).toMatchObject({ code: "55000", hint: "sin_dni" });
      como(admin);
      expect(
        await recibos.prepararSubidaRecibo({ periodoId: p.id, empleadoId: destino, tipo: "sueldo", tamano: 1024, tipoArchivo: "application/pdf" }),
      ).toEqual({ ok: false, error: e.sinDni });
    }
    expect((await registrar(admin.client, p.id, adminInactivo.id, "sueldo")).error).toMatchObject({ code: "55000", hint: "empleado_no_elegible" });
    expect((await service.from("recibos").select("id").eq("periodo_id", p.id)).data).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// No future periods (D5)
// ---------------------------------------------------------------------------
describe("no future periods", () => {
  const siguiente = ({ anio, mes }: { anio: number; mes: number }) => (mes === 12 ? { anio: anio + 1, mes: 1 } : { anio, mes: mes + 1 });

  it("the next month (and later) is periodo_futuro, through the function and the action; nothing is created", async () => {
    const actual = mesActualArgentina();
    const proximo = siguiente(actual);
    const enUnAnio = { anio: actual.anio + 1, mes: actual.mes };
    for (const futuro of [proximo, enUnAnio]) {
      const { data, error } = await admin.client.rpc("recibo_periodo_crear", { p_anio: futuro.anio, p_mes: futuro.mes });
      expect(data).toBeNull();
      expect(error).toMatchObject({ code: "22023", hint: "periodo_futuro" });
      como(admin);
      expect(await recibos.crearPeriodoRecibos(futuro)).toEqual({ ok: false, error: e.periodoFuturo });
    }
    expect((await service.from("recibo_periodos").select("id").eq("created_by", admin.id).eq("anio", proximo.anio).eq("mes", proximo.mes)).data).toEqual([]);
  });

  it("the current month is not refused as future", async () => {
    const actual = mesActualArgentina();
    const { data, error } = await admin.client.rpc("recibo_periodo_crear", { p_anio: actual.anio, p_mes: actual.mes });
    // Another run (or fixture) may hold this month already.
    if (error) expect(error).toMatchObject({ code: "23505", hint: "periodo_existente" });
    else expect(typeof data).toBe("string");
  });
});

// ---------------------------------------------------------------------------
// Isolation, every type
// ---------------------------------------------------------------------------
describe("isolation for every type", () => {
  it("an Empleado never reaches another employee's receipt of any type; the owner sees all of hers in type order", async () => {
    const p = await nuevoPeriodo(service, admin.id, "publicado", NO_JUNIO_NI_DICIEMBRE);
    const ids: Record<string, string> = {};
    for (const tipo of Constants.public.Enums.recibo_tipo) {
      const id = await nuevoRecibo(service, p.id, ana.id, admin.id, tipo);
      ids[tipo] = id;
      const { archivo_path } = (await service.from("recibos").select("archivo_path").eq("id", id).single()).data!;
      await subir(service, RECIBOS_BUCKET, archivo_path, pdfConTexto(["RECIBO DE HABERES - EMPRESA DE PRUEBA", tipo]), "application/pdf");
      expect((await beto.client.from("recibos").select("id").eq("id", id)).data, tipo).toEqual([]);
      expect((await beto.client.storage.from(RECIBOS_BUCKET).download(archivo_path)).data, tipo).toBeNull();
      como(beto);
      expect(await misRecibos.obtenerUrlRecibo({ reciboId: id, modo: "ver" }), tipo).toEqual({ ok: false, error: me.noEncontrado });
      como(beto);
      expect(await misRecibos.firmarRecibo({ reciboId: id }), tipo).toEqual({ ok: false, error: me.noEncontrado });
    }
    const propios = (await listarMisRecibos(ana.client, ana.id))?.filter((r) => r.anio === p.anio && r.mes === p.mes);
    expect(propios?.map((r) => r.tipo)).toEqual(["sueldo", "vacaciones", "aguinaldo", "otro"]);
    expect((await service.from("recibos").select("estado").in("id", Object.values(ids))).data?.every((r) => r.estado === "pendiente")).toBe(true);
  });
});
