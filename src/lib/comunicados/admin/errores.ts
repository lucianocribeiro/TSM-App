import { copy } from "@/lib/copy/es-AR";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";

const e = copyComunicadosAdmin.errors;

// The hints of the announcement functions (F3-07, CR-12). cuenta_con_comunicados
// belongs to the purge (src/lib/admin/cuentas.ts).
const POR_HINT: Record<string, string> = {
  titulo_requerido: e.tituloRequerido,
  cuerpo_requerido: e.cuerpoRequerido,
  audiencia_invalida: e.audienciaInvalida,
  destinatarios_requeridos: e.destinatariosRequeridos,
  destinatario_invalido: e.destinatarioInvalido,
  limite_adjuntos: e.limiteAdjuntos,
  nombre_adjunto_invalido: e.nombreAdjuntoInvalido,
  archivo_inexistente: e.archivoInexistente,
  comunicado_no_encontrado: e.noEncontrado,
};

// The es-AR message for a refusal; porDefecto for anything unexpected.
export function comunicadoError(error: { code?: string; hint?: string | null }, porDefecto: string): string {
  if (error.hint && Object.hasOwn(POR_HINT, error.hint)) return POR_HINT[error.hint];
  if (error.code === "42501") return copy.cuentas.errors.noAutorizado;
  // The id is taken: an earlier call that never answered did publish it.
  if (error.code === "23505") return e.yaPublicado;
  return porDefecto;
}
