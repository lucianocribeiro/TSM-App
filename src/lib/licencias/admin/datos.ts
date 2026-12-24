import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listarCuentas } from "@/lib/admin/cuentas";
import { copy } from "@/lib/copy/es-AR";
import { nombreCompleto } from "@/lib/cuentas/listado";
import type { Database } from "@/lib/supabase/database.types";
import type { LicenciaAdminDetalle, LicenciaLegajo } from "./tipos";

// The Admin's reads of leaves, with their own session: an active Admin's RLS
// reaches every leave. The pages call requireRole("admin") first.

type Client = SupabaseClient<Database>;

// Names of the accounts that acted on a leave: from their legajo, else their
// email (as in Usuarios). Accounts are listed only when a name is missing.
async function nombresDe(client: Client, ids: readonly string[]): Promise<(id: string) => string> {
  const nombres = new Map<string, string>();
  const { data } = await client.from("legajos").select("profile_id, nombres, apellido").in("profile_id", [...new Set(ids)]);
  for (const fila of data ?? []) {
    const nombre = nombreCompleto(fila.nombres, fila.apellido);
    if (nombre) nombres.set(fila.profile_id, nombre);
  }
  if (ids.some((id) => !nombres.has(id))) {
    const cuentas = await listarCuentas();
    for (const cuenta of cuentas.ok ? (cuentas.data ?? []) : []) if (!nombres.has(cuenta.id)) nombres.set(cuenta.id, cuenta.nombre ?? cuenta.email);
  }
  return (id) => nombres.get(id) ?? copy.aprobaciones.bandeja.sinNombre;
}

// One leave of any account, in any state. Null when the read fails.
export async function cargarLicenciaAdmin(client: Client, adminId: string, id: string): Promise<LicenciaAdminDetalle | "no-encontrada" | null> {
  const { data, error } = await client
    .from("licencias")
    .select(
      `id, tipo, desde, hasta, estado, nota, creada_en, empleado_id, cargada_por_admin_id,
       empleado:profiles!licencias_empleado_id_fkey(estado_cuenta, legajos(nombres, apellido, legajos_laborales(numero_legajo))),
       licencia_comprobantes(id, subido_en), licencia_historial(id, estado_nuevo, comentario, creado_en, actor_id)`,
    )
    .eq("id", id)
    .order("subido_en", { referencedTable: "licencia_comprobantes" })
    .order("creado_en", { referencedTable: "licencia_historial" })
    .maybeSingle();
  if (error) return null;
  if (!data) return "no-encontrada";

  const { empleado, cargada_por_admin_id: cargadaPor } = data;
  const nombreDe = await nombresDe(client, [...data.licencia_historial.map((linea) => linea.actor_id), ...(cargadaPor ? [cargadaPor] : [])]);
  return {
    id: data.id,
    tipo: data.tipo,
    desde: data.desde,
    hasta: data.hasta,
    estado: data.estado,
    nota: data.nota,
    creadaEn: data.creada_en,
    empleado: {
      profileId: data.empleado_id,
      nombres: empleado.legajos?.nombres ?? null,
      apellido: empleado.legajos?.apellido ?? null,
      numeroLegajo: empleado.legajos?.legajos_laborales?.numero_legajo ?? null,
      estadoCuenta: empleado.estado_cuenta,
    },
    propia: data.empleado_id === adminId,
    cargadaPor: cargadaPor ? nombreDe(cargadaPor) : null,
    comprobantes: data.licencia_comprobantes.map((comprobante) => ({ id: comprobante.id })),
    historial: data.licencia_historial.map((linea) => ({
      id: linea.id,
      estado: linea.estado_nuevo,
      motivo: linea.comentario,
      creadoEn: linea.creado_en,
      actor: nombreDe(linea.actor_id),
    })),
  };
}

// Every leave of one account, latest first by start date.
export async function listarLicenciasDe(client: Client, profileId: string): Promise<LicenciaLegajo[] | null> {
  const { data, error } = await client
    .from("licencias")
    .select("id, tipo, desde, hasta, estado, licencia_comprobantes(id)")
    .eq("empleado_id", profileId)
    .order("desde", { ascending: false })
    .order("creada_en", { ascending: false });
  if (error || !data) return null;
  return data.map(({ licencia_comprobantes, ...fila }) => ({ ...fila, comprobantes: licencia_comprobantes.length }));
}
