import type { Database } from "@/lib/supabase/database.types";

// The receipt types (CR-8, PRD Fase 2 RF-25): a fixed list, every type in
// every month, at most one receipt of each type per account and period (the
// database enforces it too). The single source of the list and its display
// order; the es-AR labels are in src/lib/copy/tipos-recibo.ts. Pure, no copy,
// no I/O: shared by the Admin screens, Mis Recibos and the server.

export type TipoRecibo = Database["public"]["Enums"]["recibo_tipo"];

// Display order: Sueldo, Vacaciones, Aguinaldo, Otro.
export const TIPOS_RECIBO = ["sueldo", "vacaciones", "aguinaldo", "otro"] as const satisfies readonly TipoRecibo[];

export function ordenTipo(tipo: TipoRecibo): number {
  return TIPOS_RECIBO.indexOf(tipo);
}

// The types not used yet (an account's receipts in a period), in display
// order: what "Agregar recibo" offers, Sueldo first when it is free.
export function tiposDisponibles(usados: readonly TipoRecibo[]): TipoRecibo[] {
  return TIPOS_RECIBO.filter((tipo) => !usados.includes(tipo));
}
