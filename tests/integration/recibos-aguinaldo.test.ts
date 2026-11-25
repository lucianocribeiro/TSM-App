import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copyMisRecibos } from "@/lib/copy/mis-recibos";
import { pdfConTexto } from "../pdf-minimo";
import { pngFirma } from "../png-minimo";
import { anonClient, createTestUser, deleteTestUsers, serviceClient, type TestUser } from "./helpers";
import {
  despejarRetenidos,
  firmarRecibo,
  nuevaFirma,
  nuevoPeriodo,
  nuevoRecibo,
  RECIBOS_BUCKET,
  rutaRecibo,
  subir,
} from "./recibos";

// CR-7: the aguinaldo (SAC) receipt, against the local stack. The schema
// (type column, June/December rule, type immutability, one receipt per
// employee, period and type), recibo_registrar per type, signing each type
// on its own (evidence, stamped files, counter, Legajos card) and isolation.
// Invented names only. Append-only rows (evidence, history, overrides) stay,
// as in the other receipt suites.

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const misRecibos = await import("@/app/(app)/mis-recibos/actions");
const estado = await import("@/lib/recibos/estado");
const { extraerTextoPdf } = await import("@/lib/recibos/pdf-texto");

const service = serviceClient();
const me = copyMisRecibos.errors;
let admin: TestUser;
let ana: TestUser;
let beto: TestUser;
const cuentas: string[] = [];
const NO_JUNIO_NI_DICIEMBRE = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11];

beforeAll(async () => {
  admin = await createTestUser(service, "cr7-admin", "admin");
  ana = await createTestUser(service, "cr7-ana");
  beto = await createTestUser(service, "cr7-beto");
  cuentas.push(admin.id, ana.id, beto.id);
  const { error } = await service.from("legajos").update({ nombres: "Ana", apellido: "Prueba Aguinaldo" }).eq("profile_id", ana.id);
  if (error) throw new Error(`legajo setup failed: ${error.message}`);
}, 60_000);

afterAll(async () => {
  session.client = null;
  await despejarRetenidos(service, cuentas);
  await deleteTestUsers(service, cuentas);
});

const como = (user: TestUser) => {
  session.client = user.client;
};

const insertar = (periodoId: string, empleadoId: string, tipo?: "sueldo" | "aguinaldo") =>
  service
    .from("recibos")
    .insert({
      periodo_id: periodoId,
      empleado_id: empleadoId,
      ...(tipo ? { tipo } : {}),
      archivo_path: rutaRecibo(empleadoId, periodoId),
      archivo_bytes: 1024,
      cargado_por: admin.id,
    })
    .select("id, tipo")
    .single();

describe("schema", () => {
  it("a receipt without a type is a sueldo receipt (existing rows)", async () => {
    const p = await nuevoPeriodo(service, admin.id, "publicado", NO_JUNIO_NI_DICIEMBRE);
    const { data, error } = await insertar(p.id, ana.id);
    expect(error).toBeNull();
    expect(data?.tipo).toBe("sueldo");
    const { data: historial } = await service.from("recibo_historial").select("tipo").limit(1);
    for (const fila of historial ?? []) expect(["sueldo", "aguinaldo"]).toContain(fila.tipo);
  });

  it("an aguinaldo outside June and December is refused, also for the service role", async () => {
    const p = await nuevoPeriodo(service, admin.id, "publicado", NO_JUNIO_NI_DICIEMBRE);
    const { data, error } = await insertar(p.id, ana.id, "aguinaldo");
    expect(data).toBeNull();
    expect(error).toMatchObject({ code: "23514", hint: "aguinaldo_mes_invalido" });
    const { data: filas } = await service.from("recibos").select("id").eq("periodo_id", p.id);
    expect(filas).toEqual([]);
  });

  it.each([6, 12])("month %i: one sueldo and one aguinaldo per employee; not two of the same type", async (mes) => {
    const p = await nuevoPeriodo(service, admin.id, "publicado", [mes]);
    expect((await insertar(p.id, ana.id, "sueldo")).error).toBeNull();
    expect((await insertar(p.id, ana.id, "aguinaldo")).error).toBeNull();
    expect((await insertar(p.id, ana.id, "sueldo")).error?.code).toBe("23505");
    expect((await insertar(p.id, ana.id, "aguinaldo")).error?.code).toBe("23505");
    // Another employee has their own pair.
    expect((await insertar(p.id, beto.id, "aguinaldo")).error).toBeNull();
    const { data } = await service.from("recibos").select("tipo").eq("periodo_id", p.id).eq("empleado_id", ana.id).order("tipo");
    expect(data?.map((r) => r.tipo).sort()).toEqual(["aguinaldo", "sueldo"]);
  });

  it("the type of a receipt cannot change, for any role", async () => {
    const p = await nuevoPeriodo(service, admin.id, "publicado", [6]);
    const id = await nuevoRecibo(service, p.id, ana.id, admin.id, "sueldo");
    const { error } = await service.from("recibos").update({ tipo: "aguinaldo" }).eq("id", id);
    expect(error).toMatchObject({ code: "55000", hint: "tipo_inmutable" });
    // Moving an aguinaldo to a month without one is refused as well.
    const aguinaldo = await nuevoRecibo(service, p.id, beto.id, admin.id, "aguinaldo");
    const otro = await nuevoPeriodo(service, admin.id, "publicado", NO_JUNIO_NI_DICIEMBRE);
    const movido = await service.from("recibos").update({ periodo_id: otro.id }).eq("id", aguinaldo);
    expect(movido.error).toMatchObject({ code: "23514", hint: "aguinaldo_mes_invalido" });
    const { data } = await service.from("recibos").select("id, tipo, periodo_id").in("id", [id, aguinaldo]);
    expect(data?.find((r) => r.id === id)).toEqual({ id, tipo: "sueldo", periodo_id: p.id });
    expect(data?.find((r) => r.id === aguinaldo)).toEqual({ id: aguinaldo, tipo: "aguinaldo", periodo_id: p.id });
  });
});

describe("recibo_registrar per type", () => {
  const registrar = (
    c: TestUser["client"],
    periodoId: string,
    empleadoId: string,
    tipo: "sueldo" | "aguinaldo",
    opciones: { path?: string; reemplazar?: boolean; motivo?: "dni_no_encontrado" | "no_verificable" | "sin_dni" } = {},
  ) =>
    c.rpc("recibo_registrar", {
      p_periodo_id: periodoId,
      p_empleado_id: empleadoId,
      p_tipo: tipo,
      p_archivo_path: opciones.path ?? rutaRecibo(empleadoId, periodoId),
      p_archivo_bytes: 2048,
      p_reemplazar: opciones.reemplazar ?? false,
      ...(opciones.motivo ? { p_override_motivo: opciones.motivo } : {}),
    });

  it("an aguinaldo in June registers next to the sueldo; in March it is refused before any write", async () => {
    const junio = await nuevoPeriodo(service, admin.id, "borrador", [6]);
    const sueldo = await registrar(admin.client, junio.id, ana.id, "sueldo");
    const aguinaldo = await registrar(admin.client, junio.id, ana.id, "aguinaldo", { motivo: "sin_dni" });
    expect(sueldo.error).toBeNull();
    expect(aguinaldo.error).toBeNull();
    expect(aguinaldo.data).not.toBe(sueldo.data);
    const { data: filas } = await service.from("recibos").select("id, tipo, estado").eq("periodo_id", junio.id).order("tipo");
    expect(filas?.find((f) => f.tipo === "aguinaldo")).toMatchObject({ id: aguinaldo.data, estado: "pendiente" });
    // The override belongs to the aguinaldo only.
    const { data: overrides } = await service.from("recibo_overrides").select("recibo_id, motivo").in("recibo_id", [sueldo.data!, aguinaldo.data!]);
    expect(overrides).toEqual([{ recibo_id: aguinaldo.data, motivo: "sin_dni" }]);

    const marzo = await nuevoPeriodo(service, admin.id, "borrador", [3]);
    const fuera = await registrar(admin.client, marzo.id, ana.id, "aguinaldo");
    expect(fuera.error).toMatchObject({ code: "23514", hint: "aguinaldo_mes_invalido" });
    expect((await service.from("recibos").select("id").eq("periodo_id", marzo.id)).data).toEqual([]);
  });

  it("the replacement of a pending and of a signed aguinaldo copies its type into the history; the sueldo is untouched", async () => {
    const p = await nuevoPeriodo(service, admin.id, "publicado", [12]);
    const sueldoId = (await registrar(admin.client, p.id, beto.id, "sueldo")).data!;
    const aguinaldoId = (await registrar(admin.client, p.id, beto.id, "aguinaldo")).data!;
    const sueldoAntes = (await service.from("recibos").select("*").eq("id", sueldoId).single()).data;

    // Without p_reemplazar: the question, per type.
    const pregunta = await registrar(admin.client, p.id, beto.id, "aguinaldo");
    expect(pregunta.error).toMatchObject({ hint: "requiere_reemplazo", details: "pendiente" });

    const segundo = rutaRecibo(beto.id, p.id);
    expect((await registrar(admin.client, p.id, beto.id, "aguinaldo", { path: segundo, reemplazar: true })).data).toBe(aguinaldoId);

    // Signed, then replaced again: back to pendiente, history keeps the type and the signature.
    const firma = await nuevaFirma(service, beto.id);
    await firmarRecibo(service, aguinaldoId, beto.id, firma);
    const tercero = rutaRecibo(beto.id, p.id);
    const firmado = await registrar(admin.client, p.id, beto.id, "aguinaldo", { path: tercero, reemplazar: true, motivo: "no_verificable" });
    expect(firmado.error).toBeNull();

    const { data: historial } = await service
      .from("recibo_historial")
      .select("recibo_id, tipo, estado_al_reemplazo, firma_id")
      .eq("recibo_id", aguinaldoId)
      .order("reemplazado_at");
    expect(historial).toEqual([
      { recibo_id: aguinaldoId, tipo: "aguinaldo", estado_al_reemplazo: "pendiente", firma_id: null },
      { recibo_id: aguinaldoId, tipo: "aguinaldo", estado_al_reemplazo: "firmado", firma_id: firma },
    ]);
    expect((await service.from("recibos").select("estado, archivo_path, tipo").eq("id", aguinaldoId).single()).data).toEqual({
      estado: "pendiente",
      archivo_path: tercero,
      tipo: "aguinaldo",
    });
    expect((await service.from("recibos").select("*").eq("id", sueldoId).single()).data).toEqual(sueldoAntes);
    expect((await service.from("recibo_historial").select("id").eq("recibo_id", sueldoId)).data).toEqual([]);
  });

  it("an Empleado and anon are refused as before", async () => {
    const p = await nuevoPeriodo(service, admin.id, "borrador", [6]);
    expect((await registrar(ana.client, p.id, ana.id, "aguinaldo")).error?.code).toBe("42501");
    expect((await registrar(anonClient(), p.id, ana.id, "aguinaldo")).error).not.toBeNull();
    expect((await service.from("recibos").select("id").eq("periodo_id", p.id)).data).toEqual([]);
  });
});

describe("signing each type on its own", () => {
  // A pending receipt with a real PDF.
  async function pendiente(periodoId: string, empleadoId: string, tipo: "sueldo" | "aguinaldo") {
    const path = rutaRecibo(empleadoId, periodoId);
    await subir(service, RECIBOS_BUCKET, path, pdfConTexto(["RECIBO DE HABERES - EMPRESA DE PRUEBA", tipo.toUpperCase()]), "application/pdf");
    const { data, error } = await service
      .from("recibos")
      .insert({ periodo_id: periodoId, empleado_id: empleadoId, tipo, archivo_path: path, archivo_bytes: 900, cargado_por: admin.id })
      .select("id")
      .single();
    if (error || !data) throw new Error(`receipt setup failed: ${error?.message}`);
    return data.id;
  }

  async function registrarFirmaAna() {
    como(ana);
    const png = pngFirma();
    const preparada = await misRecibos.prepararSubidaFirma({ tamano: png.byteLength, tipo: "image/png" });
    if (!preparada.ok || !preparada.data) throw new Error("prepare failed");
    const { error } = await anonClient().storage.from(preparada.data.bucket).uploadToSignedUrl(preparada.data.path, preparada.data.token, png, {
      contentType: "image/png",
    });
    if (error) throw new Error(`upload failed: ${error.message}`);
    como(ana);
    const registrada = await misRecibos.registrarFirma({ path: preparada.data.path });
    if (!registrada.ok) throw new Error("signature registration failed");
  }

  const contador = async () => (await ana.client.rpc("mis_recibos_pendientes_count")).data;
  const tarjeta = async () => {
    como(admin);
    return estado.contarEmpleadosConRecibosSinFirmar();
  };

  it("two evidence rows and two stamped files; the counter goes 2 -> 1 -> 0; the card counts Ana while either is pending", async () => {
    await registrarFirmaAna();
    const tarjetaAntes = (await tarjeta())!;
    const contadorAntes = (await contador())!;
    const p = await nuevoPeriodo(service, admin.id, "publicado", [6]);
    const sueldo = await pendiente(p.id, ana.id, "sueldo");
    const aguinaldo = await pendiente(p.id, ana.id, "aguinaldo");
    expect(await contador()).toBe(contadorAntes + 2);
    expect(await tarjeta()).toBe(tarjetaAntes + (contadorAntes > 0 ? 0 : 1));

    // The list shows both, sueldo first.
    como(ana);
    const { data: lista } = await ana.client.from("recibos").select("id, tipo").eq("periodo_id", p.id);
    expect(lista?.map((r) => r.tipo).sort()).toEqual(["aguinaldo", "sueldo"]);

    como(ana);
    expect(await misRecibos.firmarRecibo({ reciboId: aguinaldo })).toMatchObject({ ok: true, data: { estado: "firmado" } });
    expect(await contador()).toBe(contadorAntes + 1);
    expect(await tarjeta()).toBe(tarjetaAntes + (contadorAntes > 0 ? 0 : 1));

    como(ana);
    expect(await misRecibos.firmarRecibo({ reciboId: sueldo })).toMatchObject({ ok: true, data: { estado: "firmado" } });
    expect(await contador()).toBe(contadorAntes);
    expect(await tarjeta()).toBe(tarjetaAntes);

    const { data: evidencias } = await service.from("recibo_firmas").select("recibo_id").in("recibo_id", [sueldo, aguinaldo]);
    expect(evidencias?.map((ev) => ev.recibo_id).sort()).toEqual([sueldo, aguinaldo].sort());
    const { data: filas } = await service.from("recibos").select("id, estado, archivo_path").in("id", [sueldo, aguinaldo]);
    expect(new Set(filas?.map((f) => f.archivo_path)).size).toBe(2);
    for (const fila of filas ?? []) {
      expect(fila.estado).toBe("firmado");
      const { data: archivo } = await service.storage.from(RECIBOS_BUCKET).download(fila.archivo_path);
      const texto = await extraerTextoPdf(new Uint8Array(await archivo!.arrayBuffer()));
      expect(texto.ok && texto.paginas.at(-1)).toContain("Firmado electrónicamente por Ana Prueba Aguinaldo el ");
    }

    // Downloads are named per type.
    como(ana);
    const descarga = await misRecibos.obtenerUrlRecibo({ reciboId: aguinaldo, modo: "descargar" });
    expect(descarga.ok && decodeURIComponent(descarga.data!.url)).toContain(`Recibo-Aguinaldo-06-${p.anio}.pdf`);
  });

  it("a June period with only the sueldo uploaded and signed does not count the employee", async () => {
    const antes = (await tarjeta())!;
    const contadorAntes = (await contador())!;
    const p = await nuevoPeriodo(service, admin.id, "publicado", [12]);
    const sueldo = await pendiente(p.id, ana.id, "sueldo");
    como(ana);
    expect((await misRecibos.firmarRecibo({ reciboId: sueldo })).ok).toBe(true);
    expect(await contador()).toBe(contadorAntes);
    expect(await tarjeta()).toBe(antes);
  });

  it("another employee cannot read, sign or download either type", async () => {
    const p = await nuevoPeriodo(service, admin.id, "publicado", [6]);
    const sueldo = await pendiente(p.id, ana.id, "sueldo");
    const aguinaldo = await pendiente(p.id, ana.id, "aguinaldo");
    for (const id of [sueldo, aguinaldo]) {
      expect((await beto.client.from("recibos").select("id").eq("id", id)).data).toEqual([]);
      como(beto);
      expect(await misRecibos.firmarRecibo({ reciboId: id })).toEqual({ ok: false, error: me.noEncontrado });
      como(beto);
      expect(await misRecibos.obtenerUrlRecibo({ reciboId: id, modo: "ver" })).toEqual({ ok: false, error: me.noEncontrado });
      como(beto);
      expect(await misRecibos.obtenerUrlRecibo({ reciboId: id, modo: "descargar" })).toEqual({ ok: false, error: me.noEncontrado });
    }
    expect((await service.from("recibos").select("estado").in("id", [sueldo, aguinaldo])).data).toEqual([{ estado: "pendiente" }, { estado: "pendiente" }]);
  });
});
