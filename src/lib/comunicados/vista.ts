import { copyComunicados } from "@/lib/copy/comunicados";
import { formatCopy } from "@/lib/copy/format";
import { formatearFechaHora } from "@/lib/format/fecha";

const t = copyComunicados;

export function textoAdjuntos(n: number): string | null {
  if (n === 0) return null;
  return n === 1 ? t.adjunto : formatCopy(t.adjuntos, { n: String(n) });
}

// "Publicado el …", and "Editado el …" when it was.
export function textosFechas({ publicadoEn, editadoEn }: { publicadoEn: string; editadoEn: string | null }): string[] {
  const publicado = formatCopy(t.publicado, { fecha: formatearFechaHora(publicadoEn) });
  return editadoEn ? [publicado, formatCopy(t.editado, { fecha: formatearFechaHora(editadoEn) })] : [publicado];
}
