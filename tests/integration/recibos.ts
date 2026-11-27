import { randomInt, randomUUID } from "node:crypto";
import type { Database } from "@/lib/supabase/database.types";
import type { TypedClient } from "./helpers";

// Receipts fixtures (F2-02), written with the service role. There are no
// write functions yet (F2-04, F2-05), so tests set every state directly.
//
// Retention by design: evidence, logs and registered signatures cannot be
// deleted (guard triggers, even for the service role), and every foreign key
// to profiles is ON DELETE RESTRICT. An account that ends up with any of
// those rows cannot be removed afterwards, so deleteTestUsers (which ignores
// errors) leaves it in the local test database. Receipts and periods without
// evidence or history are removed by the tests that create them.

type PeriodoEstado = Database["public"]["Enums"]["recibo_periodo_estado"];

const UNIQUE_VIOLATION = "23505";

// A period in a month no other test uses: random (anio, mes), again on a
// clash with the unique key.
// meses: the months to choose from (CR-7: June and December take an aguinaldo).
export async function nuevoPeriodo(
  service: TypedClient,
  creadoPor: string,
  estado: PeriodoEstado = "borrador",
  meses: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
) {
  const ahora = new Date().toISOString();
  for (let intento = 0; intento < 50; intento++) {
    const { data, error } = await service
      .from("recibo_periodos")
      .insert({
        anio: randomInt(2000, 2101),
        mes: meses[randomInt(0, meses.length)],
        estado,
        created_by: creadoPor,
        publicado_at: estado === "borrador" ? null : ahora,
        publicado_por: estado === "borrador" ? null : creadoPor,
        cerrado_at: estado === "cerrado" ? ahora : null,
        cerrado_por: estado === "cerrado" ? creadoPor : null,
      })
      .select("id, anio, mes")
      .single();
    if (data) return data;
    if (error?.code !== UNIQUE_VIOLATION) throw new Error(`period setup failed: ${error?.message}`);
  }
  throw new Error("period setup failed: no free month");
}

// CR-8: a random (anio, mes) strictly before the current month in Argentina
// time, for periods created through recibo_periodo_crear (which refuses a
// future month). Callers retry on periodo_existente.
export function mesPasadoAleatorio(): { anio: number; mes: number } {
  const { anio: actual, mes: mesActual } = mesActualArgentina();
  const limite = actual * 12 + (mesActual - 1); // months since year 0, current month excluded
  const desde = 2000 * 12;
  const n = randomInt(desde, limite);
  return { anio: Math.floor(n / 12), mes: (n % 12) + 1 };
}

// The current month in Argentina time.
export function mesActualArgentina(ahora: Date = new Date()): { anio: number; mes: number } {
  const partes = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "numeric", timeZone: "America/Argentina/Buenos_Aires" }).formatToParts(ahora);
  const valor = (tipo: "year" | "month") => Number(partes.find((p) => p.type === tipo)?.value);
  return { anio: valor("year"), mes: valor("month") };
}

// CR-8: receipts go only to accounts with a DNI in the legajo. An invented,
// random 8-digit DNI for each account (setup only).
export async function ponerDni(service: TypedClient, ids: readonly string[]) {
  for (const id of ids) {
    const { error } = await service.from("legajos").update({ dni: String(randomInt(20_000_000, 50_000_000)) }).eq("profile_id", id);
    if (error) throw new Error(`dni setup failed: ${error.message}`);
  }
}

export async function ponerEstadoPeriodo(service: TypedClient, periodoId: string, estado: PeriodoEstado, actor: string) {
  const ahora = new Date().toISOString();
  const { error } = await service
    .from("recibo_periodos")
    .update({
      estado,
      publicado_at: estado === "borrador" ? null : ahora,
      publicado_por: estado === "borrador" ? null : actor,
      cerrado_at: estado === "cerrado" ? ahora : null,
      cerrado_por: estado === "cerrado" ? actor : null,
    })
    .eq("id", periodoId);
  if (error) throw new Error(`period state failed: ${error.message}`);
}

type TipoRecibo = Database["public"]["Enums"]["recibo_tipo"];

export async function nuevoRecibo(
  service: TypedClient,
  periodoId: string,
  empleadoId: string,
  cargadoPor: string,
  tipo: TipoRecibo = "sueldo",
) {
  const { data, error } = await service
    .from("recibos")
    .insert({
      periodo_id: periodoId,
      empleado_id: empleadoId,
      tipo,
      archivo_path: `${empleadoId}/${periodoId}/${randomUUID()}.pdf`,
      archivo_bytes: 1024,
      cargado_por: cargadoPor,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`receipt setup failed: ${error?.message}`);
  return data.id;
}

// The employee's next signature version, active (the previous one retired).
export async function nuevaFirma(service: TypedClient, empleadoId: string) {
  const { data: previas } = await service
    .from("firmas_empleado")
    .select("id, version, activa")
    .eq("empleado_id", empleadoId)
    .order("version", { ascending: false });
  const activa = previas?.find((firma) => firma.activa);
  if (activa) {
    const { error } = await service.from("firmas_empleado").update({ activa: false }).eq("id", activa.id);
    if (error) throw new Error(`signature retire failed: ${error.message}`);
  }
  const version = (previas?.[0]?.version ?? 0) + 1;
  const { data, error } = await service
    .from("firmas_empleado")
    .insert({ empleado_id: empleadoId, version, imagen_path: rutaFirma(empleadoId, version), activa: true })
    .select("id")
    .single();
  if (error || !data) throw new Error(`signature setup failed: ${error?.message}`);
  return data.id;
}

// Signs a receipt as F2-05 will: the receipt and its evidence row.
export async function firmarRecibo(service: TypedClient, reciboId: string, empleadoId: string, firmaId: string) {
  const firmadoAt = new Date().toISOString();
  const firmado = await service
    .from("recibos")
    .update({ estado: "firmado", firmado_at: firmadoAt, firma_id: firmaId })
    .eq("id", reciboId);
  if (firmado.error) throw new Error(`receipt sign failed: ${firmado.error.message}`);
  const { data, error } = await service
    .from("recibo_firmas")
    .insert({ recibo_id: reciboId, empleado_id: empleadoId, firma_id: firmaId, firmado_at: firmadoAt })
    .select("id")
    .single();
  if (error || !data) throw new Error(`evidence setup failed: ${error?.message}`);
  return data.id;
}

// Removes a receipt with no evidence or history, and then its period.
export async function borrarReciboYPeriodo(service: TypedClient, reciboId: string | null, periodoId: string) {
  if (reciboId) await service.from("recibos").delete().eq("id", reciboId);
  await service.from("recibo_periodos").delete().eq("id", periodoId);
}

// One set of append-only rows per titular, made once and reused by every
// cell (they cannot be removed): a published period with the titular's
// signed receipt, its evidence, one history row, one override and one
// period log entry.
export type ReciboPermanente = {
  periodo: string;
  recibo: string;
  firma: string;
  evidencia: string;
  historial: string;
  override: string;
  logPeriodo: string;
};

const permanentes = new Map<string, Promise<ReciboPermanente>>();

export function reciboPermanente(service: TypedClient, titular: string): Promise<ReciboPermanente> {
  let hecho = permanentes.get(titular);
  if (!hecho) {
    hecho = crearPermanente(service, titular);
    permanentes.set(titular, hecho);
  }
  return hecho;
}

async function crearPermanente(service: TypedClient, titular: string): Promise<ReciboPermanente> {
  const periodo = await nuevoPeriodo(service, titular, "publicado");
  const recibo = await nuevoRecibo(service, periodo.id, titular, titular);
  const firma = await nuevaFirma(service, titular);
  const evidencia = await firmarRecibo(service, recibo, titular, firma);
  const historial = await service
    .from("recibo_historial")
    .insert({
      recibo_id: recibo,
      periodo_id: periodo.id,
      empleado_id: titular,
      archivo_path: `${titular}/${periodo.id}/anterior.pdf`,
      archivo_bytes: 512,
      estado_al_reemplazo: "pendiente",
      cargado_por: titular,
      cargado_at: new Date().toISOString(),
      reemplazado_por: titular,
    })
    .select("id")
    .single();
  const override = await service
    .from("recibo_overrides")
    .insert({ recibo_id: recibo, motivo: "no_verificable", archivo_path: `${titular}/${periodo.id}/anterior.pdf`, admin_id: titular })
    .select("id")
    .single();
  const logPeriodo = await service
    .from("recibo_periodo_historial")
    .insert({ periodo_id: periodo.id, accion: "publicado", actor_id: titular })
    .select("id")
    .single();
  for (const paso of [historial, override, logPeriodo]) {
    if (paso.error || !paso.data) throw new Error(`append-only setup failed: ${paso.error?.message}`);
  }
  return {
    periodo: periodo.id,
    recibo,
    firma,
    evidencia,
    historial: historial.data!.id,
    override: override.data!.id,
    logPeriodo: logPeriodo.data!.id,
  };
}

// For the accounts a test leaves behind because they hold receipt rows
// (deleteTestUsers cannot remove them): removes their Fase 1 data that
// other tests count across the whole database (pending requests and
// documents, the bell, and their files, receipt and signature objects
// included), so a kept account weighs on no
// other test. Accounts already gone are skipped. Call before deleteTestUsers.
export async function despejarRetenidos(service: TypedClient, ids: string[]) {
  const { DOCUMENTOS_BUCKET } = await import("@/lib/documentos/tipos");
  const bucket = service.storage.from(DOCUMENTOS_BUCKET);
  async function objetos(carpeta: string): Promise<string[]> {
    const { data } = await bucket.list(carpeta, { limit: 1000 });
    const rutas: string[] = [];
    for (const entrada of data ?? []) {
      const ruta = `${carpeta}/${entrada.name}`;
      rutas.push(...(entrada.id === null ? await objetos(ruta) : [ruta]));
    }
    return rutas;
  }
  for (const id of ids) {
    const { data: legajo } = await service.from("legajos").select("id").eq("profile_id", id).maybeSingle();
    if (!legajo) continue;
    await service.from("solicitudes_cambio").delete().eq("legajo_id", legajo.id);
    await service.from("legajo_documentos").delete().eq("legajo_id", legajo.id);
    const rutas = await objetos(id);
    if (rutas.length > 0) await bucket.remove(rutas);
  }
  // Their receipt and signature objects too (F2-03).
  await borrarObjetosRecibos(service, ids);
}

// Storage (F2-03). Paths follow the owner-first layouts of
// src/lib/recibos/paths.ts (written out here: that module is server-only).
export const RECIBOS_BUCKET = "recibos";
export const FIRMAS_BUCKET = "firmas";

export function rutaRecibo(empleadoId: string, periodoId: string): string {
  return `${empleadoId}/${periodoId}/${randomUUID()}.pdf`;
}

export function rutaFirma(empleadoId: string, version: number): string {
  return `${empleadoId}/${version}-${randomUUID()}.png`;
}

// A tiny valid-looking PNG (signature and IHDR start), for the firmas bucket.
export function fakePng(label: string): Buffer {
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(`FAKE TEST PNG - ${label}`)]);
}

export async function subir(service: TypedClient, bucket: string, path: string, cuerpo: Buffer, contentType: string) {
  const { error } = await service.storage.from(bucket).upload(path, cuerpo, { contentType, upsert: true });
  if (error) throw new Error(`service upload failed: ${error.message}`);
}

// A receipt whose row points at a stored object.
export async function nuevoReciboConArchivo(service: TypedClient, periodoId: string, empleadoId: string, cargadoPor: string) {
  const id = await nuevoRecibo(service, periodoId, empleadoId, cargadoPor);
  const { data, error } = await service.from("recibos").select("archivo_path").eq("id", id).single();
  if (error || !data) throw new Error(`receipt read failed: ${error?.message}`);
  const { fakePdf } = await import("./actores");
  await subir(service, RECIBOS_BUCKET, data.archivo_path, fakePdf("recibo"), "application/pdf");
  return { id, path: data.archivo_path };
}

// The employee's next signature version with its image stored.
export async function nuevaFirmaConImagen(service: TypedClient, empleadoId: string) {
  const id = await nuevaFirma(service, empleadoId);
  const { data, error } = await service.from("firmas_empleado").select("imagen_path").eq("id", id).single();
  if (error || !data) throw new Error(`signature read failed: ${error?.message}`);
  await subir(service, FIRMAS_BUCKET, data.imagen_path, fakePng("firma"), "image/png");
  return { id, path: data.imagen_path };
}

// One registered signature per titular for the access matrix (signatures
// cannot be removed), its image uploaded again by every cell.
const firmasMatriz = new Map<string, Promise<{ id: string; path: string }>>();

export function firmaMatriz(service: TypedClient, titular: string) {
  let hecha = firmasMatriz.get(titular);
  if (!hecha) {
    hecha = nuevaFirmaConImagen(service, titular);
    firmasMatriz.set(titular, hecha);
  }
  return hecha;
}

// Removes every object in the given owners' folders of both buckets.
export async function borrarObjetosRecibos(service: TypedClient, ids: string[]) {
  for (const bucket of [RECIBOS_BUCKET, FIRMAS_BUCKET]) {
    const store = service.storage.from(bucket);
    const objetos = async (carpeta: string): Promise<string[]> => {
      const { data } = await store.list(carpeta, { limit: 1000 });
      const rutas: string[] = [];
      for (const entrada of data ?? []) {
        const ruta = `${carpeta}/${entrada.name}`;
        rutas.push(...(entrada.id === null ? await objetos(ruta) : [ruta]));
      }
      return rutas;
    };
    for (const id of ids) {
      const rutas = await objetos(id);
      if (rutas.length > 0) await store.remove(rutas);
    }
  }
}
