import Link from "next/link";
import { buttonClassName } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { rutaItem, type ItemBandeja } from "@/lib/aprobaciones/bandeja";
import { copy } from "@/lib/copy/es-AR";
import { formatCopy } from "@/lib/copy/format";
import { copyLicencias } from "@/lib/copy/licencias";
import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import { textoDias, textoRango } from "@/lib/licencias/vista";

// What a table row and a card of the inbox both show of an item.

const t = copy.aprobaciones.bandeja;
const l = copyLicenciasAdmin.bandeja;

export type ItemLicencia = Extract<ItemBandeja, { clase: "licencia" }>;

// What it is: the changed sections, the document, or the type of leave.
export function descripcion(item: ItemBandeja): string {
  if (item.clase === "licencia") return formatCopy(l.tipo, { tipo: copyLicencias.tipos[item.tipo] });
  if (item.clase === "documento") return formatCopy(t.tipoDocumento, { documento: copy.documentos.tipos[item.tipo] });
  return formatCopy(t.tipoSolicitud, { grupos: item.grupos.map((grupo) => copy.miLegajo.grupos[grupo]).join(", ") });
}

export function fechasLicencia(item: ItemLicencia): string {
  return formatCopy(l.fechas, { rango: textoRango(item.desde, item.hasta), dias: textoDias(item.desde, item.hasta) });
}

export function Nombre({ item }: { item: ItemBandeja }) {
  return item.nombre ?? <span className="italic text-ink-soft">{t.sinNombre}</span>;
}

export function DatosPersona({ item }: { item: ItemBandeja }) {
  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-soft tabular-nums">
      {item.numeroLegajo ? <span>{formatCopy(t.numeroLegajo, { numero: item.numeroLegajo })}</span> : null}
      {item.dadoDeBaja ? <StatusBadge label={t.dadoDeBaja} tone="secondary" /> : null}
      {item.propio ? <StatusBadge label={item.clase === "licencia" ? l.tuPedido : t.propio} tone="secondary" /> : null}
    </div>
  );
}

// The link to the item, or who decides it when it is the Admin's own leave.
// id and labelledBy: a name that also says whose item it is.
export function Accion({ item, id, labelledBy }: { item: ItemBandeja; id?: string; labelledBy?: string }) {
  if (item.clase === "licencia" && item.propio) return <span className="text-[12.5px] italic text-ink-soft">{l.tuPedidoNota}</span>;
  return (
    <Link href={rutaItem(item)} prefetch={false} id={id} aria-labelledby={labelledBy} className={buttonClassName("secondary", "whitespace-nowrap")}>
      {t.revisar}
    </Link>
  );
}
