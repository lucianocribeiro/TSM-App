import { copy } from "@/lib/copy/es-AR";
import { copyLicencias } from "@/lib/copy/licencias";

const e = copyLicencias.errors;

// The hints of the leave functions (F3-03). cuenta_con_licencias belongs to
// the purge (src/lib/admin/cuentas.ts).
const POR_HINT: Record<string, string> = {
  fechas_invalidas: e.fechasInvalidas,
  licencia_superpuesta: e.superpuesta,
  limite_comprobantes: e.limiteComprobantes,
  licencia_propia: e.propia,
  motivo_requerido: e.motivoRequerido,
  empleado_invalido: e.empleadoInvalido,
  estado_invalido: e.estadoInvalido,
  licencia_no_encontrada: e.noEncontrada,
  licencia_inmutable: e.inmutable,
  archivo_inexistente: e.archivoInexistente,
};

// The es-AR message for a refusal; porDefecto for anything unexpected.
export function licenciaError(error: { code?: string; hint?: string | null }, porDefecto: string): string {
  if (error.hint && Object.hasOwn(POR_HINT, error.hint)) return POR_HINT[error.hint];
  if (error.code === "42501") return copy.cuentas.errors.noAutorizado;
  return porDefecto;
}
