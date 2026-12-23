import { copyLicencias } from "@/lib/copy/licencias";
import { formatCopy } from "@/lib/copy/format";
import { formatearFecha } from "@/lib/format/fecha";

const t = copyLicencias;
const DIA_MS = 24 * 60 * 60 * 1000;

// Calendar days, both ends included. UTC, so no day is lost to a clock change.
export function diasCorridos(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / DIA_MS) + 1;
}

export function textoDias(desde: string, hasta: string): string {
  const n = diasCorridos(desde, hasta);
  return n === 1 ? t.dia : formatCopy(t.dias, { n: String(n) });
}

export function textoRango(desde: string, hasta: string): string {
  return formatCopy(t.rango, { desde: formatearFecha(desde), hasta: formatearFecha(hasta) });
}

export function textoComprobantes(n: number): string {
  if (n === 0) return t.sinComprobantes;
  return n === 1 ? t.comprobante : formatCopy(t.comprobantes, { n: String(n) });
}

// After a request: how many of its files could not be attached.
export function textoPedida(fallidos: number): string {
  if (fallidos === 0) return t.exito.pedida;
  return fallidos === 1 ? t.exito.pedidaSinUno : formatCopy(t.exito.pedidaSinVarios, { n: String(fallidos) });
}
