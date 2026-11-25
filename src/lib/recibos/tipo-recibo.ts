import type { Database } from "@/lib/supabase/database.types";

// The receipt types (CR-7, PRD Fase 2 RF-25): sueldo every month, and the
// optional aguinaldo (SAC) only in June and December (the database enforces
// it too). Pure, no copy, no I/O: shared by the Admin screens, Mis Recibos
// and the server.

export type TipoRecibo = Database["public"]["Enums"]["recibo_tipo"];

export const TIPOS_RECIBO = ["sueldo", "aguinaldo"] as const satisfies readonly TipoRecibo[];

export const MESES_AGUINALDO: readonly number[] = [6, 12];

export function admiteAguinaldo(mes: number): boolean {
  return MESES_AGUINALDO.includes(mes);
}

// The receipt types a period of that month takes, sueldo first.
export function tiposDelMes(mes: number): TipoRecibo[] {
  return admiteAguinaldo(mes) ? ["sueldo", "aguinaldo"] : ["sueldo"];
}

// Sueldo before aguinaldo.
export function ordenTipo(tipo: TipoRecibo): number {
  return TIPOS_RECIBO.indexOf(tipo);
}
