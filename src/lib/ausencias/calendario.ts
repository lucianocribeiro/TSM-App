import { copyAusencias } from "@/lib/copy/ausencias";
import { formatCopy } from "@/lib/copy/format";
import { copyLicencias } from "@/lib/copy/licencias";
import { formatearFecha } from "@/lib/format/fecha";
import { filtrarLegajos, FILTROS_INICIALES, type LegajoListItem } from "@/lib/legajo/listado";
import type { LicenciaEstado, LicenciaTipo } from "@/lib/licencias/tipos";
import type { Database } from "@/lib/supabase/database.types";
import type { FiltrosAusencias } from "./filtros";
import { tramoEnMes, type Tramo } from "./mes";

// What the calendar shows, from rows already read (./datos.ts). Pure.

type CuentaEstado = Database["public"]["Enums"]["cuenta_estado"];

export type LicenciaLeida = { id: string; empleadoId: string; tipo: LicenciaTipo; desde: string; hasta: string; estado: LicenciaEstado };

export type PersonaLeida = {
  // As shown: the legajo's name, else the email, else the fallback text.
  nombre: string;
  areaId: string | null;
  area: string | null;
  sucursalId: string | null;
  sucursal: string | null;
  desactivada: boolean;
  // The place in Legajos' order; null without a name in the legajo.
  orden: number | null;
};

// The place of each person with a name in the order of the Legajos list
// (surname, then name), deactivated accounts included.
export function ordenDeLegajos(legajos: readonly LegajoListItem[]): Map<string, number> {
  const conNombre = legajos.filter((legajo) => legajo.nombre);
  return new Map(filtrarLegajos(conNombre, { ...FILTROS_INICIALES, mostrarBajas: true }).map((legajo, i) => [legajo.profileId, i]));
}

// Those without a name last, by what is shown.
function compararPersonas(a: FilaCalendario, b: FilaCalendario): number {
  if (a.orden !== null && b.orden !== null) return a.orden - b.orden;
  if (a.orden !== null || b.orden !== null) return a.orden !== null ? -1 : 1;
  return a.nombre.localeCompare(b.nombre, "es-AR") || a.empleadoId.localeCompare(b.empleadoId);
}

export type LicenciaMes = Pick<LicenciaLeida, "id" | "tipo" | "desde" | "hasta"> & { tramo: Tramo };
export type FilaCalendario = PersonaLeida & { empleadoId: string; licencias: LicenciaMes[] };

// One row per person with an approved leave in the month that passes the
// filters, in the order of Legajos; each one's leaves by start date.
export function armarCalendario(
  mes: string,
  licencias: readonly LicenciaLeida[],
  personas: ReadonlyMap<string, PersonaLeida>,
  filtros: FiltrosAusencias,
): FilaCalendario[] {
  const filas = new Map<string, FilaCalendario>();
  for (const { id, empleadoId, tipo, desde, hasta, estado } of licencias) {
    const tramo = estado === "aprobada" ? tramoEnMes({ desde, hasta }, mes) : null;
    const persona = personas.get(empleadoId);
    if (!tramo || !persona) continue;
    if (filtros.tipo && tipo !== filtros.tipo) continue;
    if (filtros.area && persona.areaId !== filtros.area) continue;
    if (filtros.sucursal && persona.sucursalId !== filtros.sucursal) continue;
    const fila = filas.get(empleadoId) ?? { ...persona, empleadoId, licencias: [] };
    fila.licencias.push({ id, tipo, desde, hasta, tramo });
    filas.set(empleadoId, fila);
  }
  for (const fila of filas.values()) fila.licencias.sort((a, b) => a.desde.localeCompare(b.desde));
  return [...filas.values()].sort(compararPersonas);
}

// "En licencia" (Legajos): the people with an active account and an approved
// leave that covers the day.
export function contarEnLicencia(
  licencias: readonly (Pick<LicenciaLeida, "empleadoId" | "desde" | "hasta" | "estado"> & { estadoCuenta: CuentaEstado })[],
  hoy: string,
): number {
  const cubren = licencias.filter(
    (licencia) => licencia.estado === "aprobada" && licencia.estadoCuenta === "activa" && licencia.desde <= hoy && licencia.hasta >= hoy,
  );
  return new Set(cubren.map((licencia) => licencia.empleadoId)).size;
}

// A bar's accessible name: "Persona, Tipo, del D al D".
export function nombreBarra(persona: string, licencia: Pick<LicenciaLeida, "tipo" | "desde" | "hasta">): string {
  return formatCopy(licencia.desde === licencia.hasta ? copyAusencias.barraUnDia : copyAusencias.barra, {
    persona,
    tipo: copyLicencias.tipos[licencia.tipo],
    desde: formatearFecha(licencia.desde),
    hasta: formatearFecha(licencia.hasta),
  });
}
