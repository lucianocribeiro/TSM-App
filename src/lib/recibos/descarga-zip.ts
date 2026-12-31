import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { copyRecibos } from "@/lib/copy/recibos";
import { copyTiposRecibo } from "@/lib/copy/tipos-recibo";
import type { Database } from "@/lib/supabase/database.types";
import { leerPorTandas } from "@/lib/supabase/tandas";
import { cuentasExcluidas } from "./exclusiones";
import { parseReciboPath } from "./paths";
import { ordenarPersonas, parteAscii } from "./personas";
import { ordenTipo, type TipoRecibo } from "./tipo-recibo";
import { RECIBOS_BUCKET } from "./tipos";
import { armarZip, ZipError, type EntradaZip } from "./zip";

// "Descargar todos" (CR-9, PRD Fase 2 RF-32), Admin only: every current
// receipt of a published or closed period in one flat ZIP. Called by the
// route handler only after its Admin guard and the uuid check.
//
// Everything goes through the Admin's session client (no service role): RLS
// gives an active Admin every receipt row and legajo name, and the recibos
// storage policy every object. Only public.recibos is read, so replaced
// versions (recibo_historial) never go in. The current file is the signed
// PDF once signed (signing replaces it) and the original otherwise, which
// gets "-sin-firmar" in its name.
//
// All or nothing: every file is read before the archive exists; if any one
// cannot be read, the request fails and no ZIP is produced. Logs carry
// UUIDs only, never names, DNIs or file names.

type Client = SupabaseClient<Database>;
type ReciboEstado = Database["public"]["Enums"]["recibo_estado"];
type PeriodoEstado = Database["public"]["Enums"]["recibo_periodo_estado"];
const e = copyRecibos.descargarTodos.errors;
const archivo = copyRecibos.descargarTodos.archivo;
const LOG = "[recibos-zip]";
// The roles that take part in receipts (CR-8).
const ROLES_CON_RECIBOS = ["empleado", "admin"] as const;
// Files read at once from Storage.
const LECTURAS_EN_PARALELO = 4;

const dosDigitos = (mes: number) => String(mes).padStart(2, "0");

// Recibos-MM-AAAA.zip.
export function nombreZip(periodo: { anio: number; mes: number }): string {
  return `${archivo.prefijoZip}-${dosDigitos(periodo.mes)}-${periodo.anio}.zip`;
}

// {Apellido}-{Nombre}-{Tipo}-{MM}-{AAAA}[-sin-firmar], ASCII only, without
// the extension. A missing surname or first names is left out; with neither,
// the display rule's fallback ("Usuario no disponible") in ASCII. Never an
// id, an email or a DNI.
export function baseNombreEntrada(input: {
  apellido: string | null;
  nombres: string | null;
  tipo: TipoRecibo;
  anio: number;
  mes: number;
  firmado: boolean;
}): string {
  const persona = [parteAscii(input.apellido), parteAscii(input.nombres)].filter(Boolean);
  const quien = persona.length > 0 ? persona : [parteAscii(copyRecibos.usuarioNoDisponible)];
  const partes = [...quien, parteAscii(copyTiposRecibo.corto[input.tipo]), dosDigitos(input.mes), String(input.anio)];
  if (!input.firmado) partes.push(archivo.sinFirmar);
  return partes.join("-");
}

// ".pdf" names, a repeated one (case ignored) suffixed -2, -3… in order.
export function nombresUnicos(bases: readonly string[]): string[] {
  const usados = new Set<string>();
  return bases.map((base) => {
    let nombre = `${base}.pdf`;
    for (let n = 2; usados.has(nombre.toLowerCase()); n++) nombre = `${base}-${n}.pdf`;
    usados.add(nombre.toLowerCase());
    return nombre;
  });
}

export type ReciboActual = { id: string; empleado_id: string; tipo: TipoRecibo; estado: ReciboEstado; archivo_path: string };
export type NombreLegajo = { profile_id: string; nombres: string | null; apellido: string | null };
export type ArchivoZip = { reciboId: string; path: string; nombre: string };

// Pure: the files of the ZIP, one per current receipt (its current file:
// the signed PDF when signed, else the original), ordered by surname, then
// first names, then type; with their final names.
export function planDescarga(
  periodo: { anio: number; mes: number },
  recibos: readonly ReciboActual[],
  legajos: readonly NombreLegajo[],
): ArchivoZip[] {
  const porPerfil = new Map(legajos.map((legajo) => [legajo.profile_id, legajo]));
  const personas = ordenarPersonas(
    [...new Set(recibos.map((r) => r.empleado_id))].map((id) => ({
      id,
      nombres: porPerfil.get(id)?.nombres ?? null,
      apellido: porPerfil.get(id)?.apellido ?? null,
      email: null,
    })),
  );
  const orden = new Map(personas.map((persona, i) => [persona.id, i]));
  const ordenados = [...recibos].sort((a, b) => (orden.get(a.empleado_id) ?? 0) - (orden.get(b.empleado_id) ?? 0) || ordenTipo(a.tipo) - ordenTipo(b.tipo));
  const nombres = nombresUnicos(
    ordenados.map((recibo) =>
      baseNombreEntrada({
        apellido: porPerfil.get(recibo.empleado_id)?.apellido ?? null,
        nombres: porPerfil.get(recibo.empleado_id)?.nombres ?? null,
        tipo: recibo.tipo,
        ...periodo,
        firmado: recibo.estado === "firmado",
      }),
    ),
  );
  return ordenados.map((recibo, i) => ({ reciboId: recibo.id, path: recibo.archivo_path, nombre: nombres[i] }));
}

export type ZipPeriodo =
  | { ok: true; nombre: string; partes: Uint8Array[]; tamano: number }
  | { ok: false; status: 400 | 404 | 409 | 500; error: string };

const fallo = (status: 400 | 404 | 409 | 500, error: string): ZipPeriodo => ({ ok: false, status, error });

async function leerArchivo(client: Client, path: string): Promise<Uint8Array | null> {
  if (!parseReciboPath(path)) return null;
  try {
    const { data, error } = await client.storage.from(RECIBOS_BUCKET).download(path);
    if (error || !data) return null;
    return new Uint8Array(await data.arrayBuffer());
  } catch {
    return null;
  }
}

// The period's ZIP, or the refusal: 404 unknown period, 409 draft or no
// receipts, 500 any read failure (nothing is returned then).
export async function zipDelPeriodo(client: Client, periodoId: string, ahora: Date = new Date()): Promise<ZipPeriodo> {
  const periodo = await client.from("recibo_periodos").select("id, anio, mes, estado").eq("id", periodoId).maybeSingle();
  if (periodo.error) return fallo(500, e.fallo);
  if (!periodo.data) return fallo(404, e.inexistente);
  const estado: PeriodoEstado = periodo.data.estado;
  if (estado === "borrador") return fallo(409, e.borrador);

  const recibos = await client
    .from("recibos")
    .select("id, empleado_id, tipo, estado, archivo_path, profiles!recibos_empleado_id_fkey!inner(role)")
    .eq("periodo_id", periodoId)
    .in("profiles.role", [...ROLES_CON_RECIBOS]);
  if (recibos.error) return fallo(500, e.fallo);
  // CR-10: excluded accounts are left out (they have no receipts by rule).
  const excluidas = await cuentasExcluidas(client);
  if (!excluidas) return fallo(500, e.fallo);
  const filas: ReciboActual[] = (recibos.data ?? []).filter((fila) => !excluidas.has(fila.empleado_id)).map(({ id, empleado_id, tipo, estado: estadoRecibo, archivo_path }) => ({
    id,
    empleado_id,
    tipo,
    estado: estadoRecibo,
    archivo_path,
  }));
  if (filas.length === 0) return fallo(409, e.sinRecibos);

  const ids = [...new Set(filas.map((fila) => fila.empleado_id))];
  const legajos = await leerPorTandas(ids, (tanda) => client.from("legajos").select("profile_id, nombres, apellido").in("profile_id", tanda));
  if (legajos.error) return fallo(500, e.fallo);

  const plan = planDescarga(periodo.data, filas, legajos.data ?? []);
  const leidos: (Uint8Array | null)[] = new Array(plan.length).fill(null);
  for (let desde = 0; desde < plan.length; desde += LECTURAS_EN_PARALELO) {
    const lote = plan.slice(desde, desde + LECTURAS_EN_PARALELO);
    const bytes = await Promise.all(lote.map((item) => leerArchivo(client, item.path)));
    for (let i = 0; i < bytes.length; i++) {
      if (!bytes[i]) {
        console.error(`${LOG} file of receipt ${lote[i].reciboId} could not be read (period ${periodoId}); no ZIP`);
        return fallo(500, e.lectura);
      }
      leidos[desde + i] = bytes[i];
    }
  }

  const entradas: EntradaZip[] = plan.map((item, i) => ({ nombre: item.nombre, bytes: leidos[i]! }));
  try {
    const zip = armarZip(entradas, ahora);
    return { ok: true, nombre: nombreZip(periodo.data), ...zip };
  } catch (error) {
    if (error instanceof ZipError) {
      console.error(`${LOG} ZIP refused (${error.motivo}) for period ${periodoId}`);
      return fallo(500, e.demasiadoGrande);
    }
    throw error;
  }
}
