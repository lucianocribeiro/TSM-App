import { copy } from "@/lib/copy/es-AR";
import { copyNotificaciones } from "@/lib/copy/notificaciones";

// The es-AR message for a refusal of the notification functions.
export function notificacionError(error: { code?: string; hint?: string | null }): string {
  if (error.hint === "notificacion_no_encontrada") return copyNotificaciones.errors.noEncontrada;
  if (error.code === "42501") return copy.cuentas.errors.noAutorizado;
  return copyNotificaciones.errors.marcarFallo;
}
