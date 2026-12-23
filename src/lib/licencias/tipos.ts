import type { Database } from "@/lib/supabase/database.types";

// Leaves (F3-03, F3-04). The limits mirror the database's.

export type LicenciaTipo = Database["public"]["Enums"]["licencia_tipo"];
export type LicenciaEstado = Database["public"]["Enums"]["licencia_estado"];

export const LICENCIAS_BUCKET = "licencias";
export const MAX_COMPROBANTES = 5;
export const MAX_NOTA = 500;

export const LICENCIA_TIPOS = [
  "vacaciones",
  "salud",
  "examen",
  "matrimonio",
  "maternidad_paternidad",
  "fallecimiento_familiar",
] as const satisfies readonly LicenciaTipo[];

// While open, its owner attaches proofs and can cancel it.
export function estaAbierta(estado: LicenciaEstado): boolean {
  return estado === "pendiente" || estado === "comprobante_pedido";
}

// What the owner's screens show. No storage path or account id goes to the
// browser: a proof is opened by its id.
export type LicenciaResumen = {
  id: string;
  tipo: LicenciaTipo;
  desde: string;
  hasta: string;
  estado: LicenciaEstado;
  comprobantes: number;
  // The Admin's reason, while a proof is requested.
  motivoPedido: string | null;
};

export type LicenciaDetalle = Omit<LicenciaResumen, "comprobantes"> & {
  nota: string | null;
  cargadaPorAdmin: boolean;
  comprobantes: { id: string }[];
  historial: { id: string; estado: LicenciaEstado; motivo: string | null; creadoEn: string }[];
};
