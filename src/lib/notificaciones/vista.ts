import { etiquetaCampana } from "@/lib/aprobaciones/campana";
import { formatCopy } from "@/lib/copy/format";
import { copyNotificaciones } from "@/lib/copy/notificaciones";

// The bell's accessible name: the unread count and, for an Admin
// (pendientes not null), the pending approvals first.
export function etiquetaNotificaciones(noLeidas: number, pendientes: number | null): string {
  const propias = formatCopy(copyNotificaciones.sinLeer, { n: String(noLeidas) });
  return pendientes === null ? propias : `${etiquetaCampana(pendientes)}. ${propias}`;
}

const RELATIVA = new Intl.RelativeTimeFormat("es-AR", { numeric: "always" });
const MINUTO = 60_000;
const UNIDADES: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 60 * MINUTO],
  ["month", 30 * 24 * 60 * MINUTO],
  ["day", 24 * 60 * MINUTO],
  ["hour", 60 * MINUTO],
  ["minute", MINUTO],
];

// "ahora", "hace 5 minutos", "hace 1 día": elapsed time, rounded down. A
// time ahead of this clock (the server's may be slightly ahead) is "ahora".
export function fechaRelativa(iso: string, ahora: number): string {
  const transcurrido = ahora - new Date(iso).getTime();
  if (Number.isNaN(transcurrido)) return "";
  for (const [unidad, ms] of UNIDADES) {
    if (transcurrido >= ms) return RELATIVA.format(-Math.floor(transcurrido / ms), unidad);
  }
  return copyNotificaciones.ahora;
}
