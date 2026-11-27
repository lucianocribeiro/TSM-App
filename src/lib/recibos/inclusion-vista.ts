import { copyRecibos } from "@/lib/copy/recibos";
import type { Database } from "@/lib/supabase/database.types";
import { ordenarPersonas } from "./personas";

// Configuración → Recibos de sueldo (CR-10): the screen model, pure (no
// I/O), shared by the server loader (src/lib/recibos/inclusion.ts) and the
// screen. Admin only.

type Rol = Database["public"]["Enums"]["app_role"];
const e = copyRecibos.inclusion.errors;

// ---------------------------------------------------------------------------
// Screen model (Configuración → Recibos de sueldo)
// ---------------------------------------------------------------------------
export type CuentaInclusion = {
  cuentaId: string;
  nombre: string;
  rol: Rol;
  incluida: boolean;
  // Any receipt (any period, state or type): it cannot be excluded.
  conRecibos: boolean;
};

type Persona = { id: string; nombres: string | null; apellido: string | null; email: string | null };

// Pure: the rows for the active accounts, by surname.
export function armarCuentasInclusion(
  cuentas: readonly (Persona & { rol: Rol })[],
  excluidas: ReadonlySet<string>,
  conRecibos: ReadonlySet<string>,
  nombreDe: (persona: Persona) => string,
): CuentaInclusion[] {
  return ordenarPersonas(cuentas).map((cuenta) => ({
    cuentaId: cuenta.id,
    nombre: nombreDe(cuenta),
    rol: cuenta.rol,
    incluida: !excluidas.has(cuenta.id),
    conRecibos: conRecibos.has(cuenta.id),
  }));
}

// Pure: whether the switch can change, and why not.
export function estadoSwitch(cuenta: Pick<CuentaInclusion, "incluida" | "conRecibos">): { bloqueado: boolean; motivo: string | null } {
  // An included account with receipts cannot be excluded. (An excluded one
  // has no receipts by rule, so it can always be included again.)
  if (cuenta.incluida && cuenta.conRecibos) return { bloqueado: true, motivo: e.cuentaConRecibos };
  return { bloqueado: false, motivo: null };
}

