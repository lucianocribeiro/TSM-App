import { nombreCompleto } from "@/lib/cuentas/listado";
import type { Database } from "@/lib/supabase/database.types";
import type { DocumentoTipo } from "@/lib/documentos/tipos";
import type { LicenciaEstado, LicenciaTipo } from "@/lib/licencias/tipos";
import type { CampoGrupo } from "./campos";
import { gruposDeSolicitud } from "./comparacion";

// The approvals inbox list (PRD US-7): pending change requests, pending
// documents and open leaves (F3-05) together, oldest first. Pure: the rows come from
// src/lib/aprobaciones/bandeja-datos.ts.

type CuentaEstado = Database["public"]["Enums"]["cuenta_estado"];

// The employee a pending item belongs to, as read with the Admin's session.
export type EmpleadoFila = {
  profile_id: string;
  nombres: string | null;
  apellido: string | null;
  // Group E (Admin only): the número de legajo.
  legajos_laborales: { numero_legajo: string | null } | null;
  profiles: { estado_cuenta: CuentaEstado };
};

export type SolicitudFila = {
  id: string;
  created_at: string;
  solicitudes_cambio_items: { campo: string }[];
  legajos: EmpleadoFila;
};

export type DocumentoPendienteFila = {
  id: string;
  tipo: DocumentoTipo;
  created_at: string;
  legajos: EmpleadoFila;
};

// A leave still open: pending, or waiting for a proof.
export type LicenciaAbiertaFila = {
  id: string;
  tipo: LicenciaTipo;
  desde: string;
  hasta: string;
  estado: LicenciaEstado;
  creada_en: string;
  licencia_comprobantes: { id: string }[];
  empleado: EmpleadoFila;
};

type ItemBase = {
  id: string;
  profileId: string;
  nombre: string | null;
  numeroLegajo: string | null;
  enviadoEn: string;
  dadoDeBaja: boolean;
  // The signed-in Admin's own legajo or leave: shown, never decided by them.
  propio: boolean;
};

export type ItemBandeja =
  | (ItemBase & { clase: "solicitud"; grupos: CampoGrupo[] })
  | (ItemBase & { clase: "documento"; tipo: DocumentoTipo })
  | (ItemBase & { clase: "licencia"; tipo: LicenciaTipo; desde: string; hasta: string; estado: LicenciaEstado; comprobantes: number });

function base(id: string, enviadoEn: string, legajo: EmpleadoFila, adminId: string): ItemBase {
  return {
    id,
    profileId: legajo.profile_id,
    nombre: nombreCompleto(legajo.nombres, legajo.apellido),
    numeroLegajo: legajo.legajos_laborales?.numero_legajo ?? null,
    enviadoEn,
    dadoDeBaja: legajo.profiles.estado_cuenta !== "activa",
    propio: legajo.profile_id === adminId,
  };
}

export function armarBandeja(
  solicitudes: readonly SolicitudFila[],
  documentos: readonly DocumentoPendienteFila[],
  adminId: string,
  licencias: readonly LicenciaAbiertaFila[] = [],
): ItemBandeja[] {
  const items: ItemBandeja[] = [
    ...solicitudes.map((fila) => ({
      ...base(fila.id, fila.created_at, fila.legajos, adminId),
      clase: "solicitud" as const,
      grupos: gruposDeSolicitud(fila.solicitudes_cambio_items.map((item) => item.campo)),
    })),
    ...documentos.map((fila) => ({
      ...base(fila.id, fila.created_at, fila.legajos, adminId),
      clase: "documento" as const,
      tipo: fila.tipo,
    })),
    ...licencias.map((fila) => ({
      ...base(fila.id, fila.creada_en, fila.empleado, adminId),
      clase: "licencia" as const,
      tipo: fila.tipo,
      desde: fila.desde,
      hasta: fila.hasta,
      estado: fila.estado,
      comprobantes: fila.licencia_comprobantes.length,
    })),
  ];
  // Oldest first; ties in a stable order.
  return items.sort((a, b) => a.enviadoEn.localeCompare(b.enviadoEn) || a.id.localeCompare(b.id));
}

const SECCIONES = { solicitud: "solicitudes", documento: "documentos", licencia: "licencias" } as const satisfies Record<ItemBandeja["clase"], string>;

export function rutaItem(item: Pick<ItemBandeja, "clase" | "id">): string {
  return `/aprobaciones/${SECCIONES[item.clase]}/${item.id}`;
}

// What the approvals count adds up: every change request and document, and
// other accounts' pending leaves. A leave waiting for a proof waits on the
// employee, and the Admin's own waits on another Admin.
export function cuentaComoPendiente(item: ItemBandeja): boolean {
  return item.clase !== "licencia" || (item.estado === "pendiente" && !item.propio);
}

// The inbox filter, in the URL (?tipo=). Anything else shows everything.
export const FILTROS = ["todas", "legajo", "licencias"] as const;
export type FiltroBandeja = (typeof FILTROS)[number];

export function filtroDe(valor: string | string[] | undefined): FiltroBandeja {
  return FILTROS.find((filtro) => filtro === valor) ?? "todas";
}

export function rutaFiltro(filtro: FiltroBandeja): string {
  return filtro === "todas" ? "/aprobaciones" : `/aprobaciones?tipo=${filtro}`;
}

export function filtrarBandeja(items: readonly ItemBandeja[], filtro: FiltroBandeja): ItemBandeja[] {
  return items.filter((item) => filtro === "todas" || (item.clase === "licencia") === (filtro === "licencias"));
}
