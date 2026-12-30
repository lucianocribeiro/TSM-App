import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listarCuentas } from "@/lib/admin/cuentas";
import { sessionWithRole } from "@/lib/auth/require-role";
import { copyAusencias } from "@/lib/copy/ausencias";
import { cargarListadoLegajos } from "@/lib/legajo/admin-legajos";
import { hoyEnArgentina } from "@/lib/legajo/fechas";
import type { Opcion } from "@/lib/legajo/laborales";
import { opcionesFiltro } from "@/lib/legajo/listado";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { armarCalendario, contarEnLicencia, ordenDeLegajos, type FilaCalendario, type LicenciaLeida, type PersonaLeida } from "./calendario";
import { filtrosPedidos, mesPedido, type FiltrosAusencias, type ParametrosUrl } from "./filtros";
import { limitesDelMes } from "./mes";

// The Admin's reads of approved leaves (F3-06), read only and with the
// Admin's own session: RLS lets an active Admin read every leave. Each
// loader checks for an active Admin itself before reading anything, on top
// of the page's requireRole and the route guard.

type Client = SupabaseClient<Database>;
type LicenciaConCuenta = LicenciaLeida & { estadoCuenta: Database["public"]["Enums"]["cuenta_estado"] };

// Rows per request: the API returns at most 1000.
const PAGINA = 1000;

// Every approved leave that shares a day with the range, both ends included.
async function aprobadasEntre(client: Client, desde: string, hasta: string): Promise<LicenciaConCuenta[] | null> {
  const filas: LicenciaConCuenta[] = [];
  for (let inicio = 0; ; inicio += PAGINA) {
    const { data, error } = await client
      .from("licencias")
      .select("id, empleado_id, tipo, desde, hasta, estado, empleado:profiles!licencias_empleado_id_fkey!inner(estado_cuenta)")
      .eq("estado", "aprobada")
      .lte("desde", hasta)
      .gte("hasta", desde)
      .order("id")
      .range(inicio, inicio + PAGINA - 1);
    if (error) return null;
    for (const { empleado_id, empleado, ...fila } of data) filas.push({ ...fila, empleadoId: empleado_id, estadoCuenta: empleado.estado_cuenta });
    if (data.length < PAGINA) return filas;
  }
}

export type DatosAusencias = {
  hoy: string;
  mes: string;
  filtros: FiltrosAusencias;
  opciones: { area: Opcion[]; sucursal: Opcion[] };
  filas: FilaCalendario[];
};

// The calendar for the URL's parameters. Null when the caller is not an
// active Admin or a read fails.
export async function cargarAusencias(params: ParametrosUrl, ahora: Date = new Date()): Promise<DatosAusencias | null> {
  if (!(await sessionWithRole("admin"))) return null;
  const hoy = hoyEnArgentina(ahora);
  const mes = mesPedido(params, hoy);
  const { primero, ultimo } = limitesDelMes(mes);
  // The people and the lists come from where Legajos takes them.
  const [licencias, listado] = await Promise.all([aprobadasEntre(await createClient(), primero, ultimo), cargarListadoLegajos()]);
  if (!licencias || !listado) return null;

  const opciones = {
    area: opcionesFiltro(listado.items, listado.legajos, "area"),
    sucursal: opcionesFiltro(listado.items, listado.legajos, "sucursal"),
  };
  const legajos = new Map(listado.legajos.map((legajo) => [legajo.profileId, legajo]));
  const orden = ordenDeLegajos(listado.legajos);
  // Emails exist only in Auth: looked up only when a name is missing.
  const emails = new Map<string, string>();
  if (licencias.some((licencia) => !legajos.get(licencia.empleadoId)?.nombre)) {
    const cuentas = await listarCuentas();
    for (const cuenta of cuentas.ok ? (cuentas.data ?? []) : []) emails.set(cuenta.id, cuenta.email);
  }
  const personas = new Map<string, PersonaLeida>();
  for (const { empleadoId, estadoCuenta } of licencias) {
    const legajo = legajos.get(empleadoId);
    personas.set(empleadoId, {
      nombre: legajo?.nombre || emails.get(empleadoId) || copyAusencias.sinNombre,
      areaId: legajo?.areaId ?? null,
      area: legajo?.area ?? null,
      sucursalId: legajo?.sucursalId ?? null,
      sucursal: legajo?.sucursal ?? null,
      desactivada: estadoCuenta !== "activa",
      orden: orden.get(empleadoId) ?? null,
    });
  }
  const filtros = filtrosPedidos(params, opciones);
  return { hoy, mes, filtros, opciones, filas: armarCalendario(mes, licencias, personas, filtros) };
}

// The "En licencia" card of Legajos. Null as above.
export async function contarEnLicenciaHoy(ahora: Date = new Date()): Promise<number | null> {
  if (!(await sessionWithRole("admin"))) return null;
  const hoy = hoyEnArgentina(ahora);
  const licencias = await aprobadasEntre(await createClient(), hoy, hoy);
  return licencias && contarEnLicencia(licencias, hoy);
}
