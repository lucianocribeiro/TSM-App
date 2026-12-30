import { copyAusencias } from "@/lib/copy/ausencias";
import { formatCopy } from "@/lib/copy/format";
import { copyLicencias } from "@/lib/copy/licencias";
import { formatearFecha } from "@/lib/format/fecha";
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
  sedeId: string | null;
  sede: string | null;
  desactivada: boolean;
};

export type LicenciaMes = Pick<LicenciaLeida, "id" | "tipo" | "desde" | "hasta"> & { tramo: Tramo };
export type FilaCalendario = PersonaLeida & { empleadoId: string; licencias: LicenciaMes[] };

// One row per person with an approved leave in the month that passes the
// filters, by name; each one's leaves by start date.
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
    if (filtros.sede && persona.sedeId !== filtros.sede) continue;
    const fila = filas.get(empleadoId) ?? { ...persona, empleadoId, licencias: [] };
    fila.licencias.push({ id, tipo, desde, hasta, tramo });
    filas.set(empleadoId, fila);
  }
  for (const fila of filas.values()) fila.licencias.sort((a, b) => a.desde.localeCompare(b.desde));
  return [...filas.values()].sort(
    (a, b) => a.nombre.localeCompare(b.nombre, "es-AR") || a.empleadoId.localeCompare(b.empleadoId),
  );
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
