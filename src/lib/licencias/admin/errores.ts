import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import { licenciaError } from "../errores";

const e = copyLicenciasAdmin.errors;

// The hints whose message is written to the account that asked; the rest
// read the same for an Admin.
const POR_HINT: Record<string, string> = {
  licencia_propia: e.propia,
  licencia_superpuesta: e.superpuesta,
  licencia_no_encontrada: e.noEncontrada,
};

export function licenciaAdminError(error: { code?: string; hint?: string | null }, porDefecto: string): string {
  if (error.hint && Object.hasOwn(POR_HINT, error.hint)) return POR_HINT[error.hint];
  return licenciaError(error, porDefecto);
}
