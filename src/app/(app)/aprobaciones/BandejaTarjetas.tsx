import type { ItemBandeja } from "@/lib/aprobaciones/bandeja";
import { copy } from "@/lib/copy/es-AR";
import { formatearFechaHora } from "@/lib/format/fecha";
import { etiquetaEstado } from "@/lib/licencias/admin/vista";
import { textoComprobantes } from "@/lib/licencias/vista";
import { EstadoLicencia } from "../mis-licencias/EstadoLicencia";
import { Accion, DatosPersona, descripcion, fechasLicencia, Nombre } from "./partes";

const t = copy.aprobaciones.bandeja;

// The inbox below the nav breakpoint: one card per item, in the table's
// order, with nothing to scroll sideways (CR-11).
export function BandejaTarjetas({ items }: { items: ItemBandeja[] }) {
  return (
    <ul aria-label={t.title} className="flex flex-col gap-3 nav:hidden">
      {items.map((item) => (
        <Tarjeta key={`${item.clase}-${item.id}`} item={item} />
      ))}
    </ul>
  );
}

function Tarjeta({ item }: { item: ItemBandeja }) {
  const base = `tarjeta-${item.clase}-${item.id}`;
  const ids = { nombre: `${base}-nombre`, que: `${base}-que`, accion: `${base}-accion` };
  // Requests and documents are only listed while pending.
  const estado = item.clase === "licencia" ? item.estado : "pendiente";
  return (
    <li
      data-testid="bandeja-tarjeta"
      data-clase={item.clase}
      data-baja={item.dadoDeBaja ? "true" : undefined}
      className="flex flex-col gap-3 rounded-md border border-line bg-surface px-[18px] py-[14px] text-[14px]"
    >
      <div>
        <h2 id={ids.nombre} className={`break-words font-body text-[15px] font-semibold ${item.dadoDeBaja ? "text-ink-soft" : ""}`}>
          <Nombre item={item} />
        </h2>
        <DatosPersona item={item} />
      </div>
      <div className="flex flex-col gap-1">
        <p id={ids.que}>{descripcion(item)}</p>
        {item.clase === "licencia" ? <p className="text-[12.5px] tabular-nums text-ink-soft">{fechasLicencia(item)}</p> : null}
        <p className="text-[12.5px] tabular-nums text-ink-soft">
          {t.columnas.enviado} {formatearFechaHora(item.enviadoEn)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-soft">
        <EstadoLicencia estado={estado} etiqueta={etiquetaEstado(estado)} />
        {item.clase === "licencia" ? textoComprobantes(item.comprobantes) : null}
      </div>
      <div>
        <Accion item={item} id={ids.accion} labelledBy={`${ids.accion} ${ids.nombre} ${ids.que}`} />
      </div>
    </li>
  );
}
