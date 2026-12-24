import Link from "next/link";
import { Banner } from "@/components/ui/Banner";
import { buttonClassName } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { SegmentedNav } from "@/components/ui/SegmentedNav";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { rowClassName, Table, Td, Th } from "@/components/ui/Table";
import {
  cuentaComoPendiente,
  filtrarBandeja,
  FILTROS,
  rutaFiltro,
  rutaItem,
  type FiltroBandeja,
  type ItemBandeja,
} from "@/lib/aprobaciones/bandeja";
import { mensajeResultado, type ResultadoDecision } from "@/lib/aprobaciones/resultado";
import { copy } from "@/lib/copy/es-AR";
import { formatCopy } from "@/lib/copy/format";
import { copyLicencias } from "@/lib/copy/licencias";
import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import { formatearFechaHora } from "@/lib/format/fecha";
import { etiquetaEstado } from "@/lib/licencias/admin/vista";
import { textoComprobantes, textoDias, textoRango } from "@/lib/licencias/vista";
import { EstadoLicencia } from "../mis-licencias/EstadoLicencia";

const t = copy.aprobaciones.bandeja;
const l = copyLicenciasAdmin.bandeja;

type AprobacionesScreenProps = {
  // Every open item; the filter is applied here.
  items: ItemBandeja[];
  filtro: FiltroBandeja;
  listaFallo: boolean;
  // The decision just made, confirmed here.
  resultado: ResultadoDecision | null;
};

export function AprobacionesScreen({ items: todos, filtro, listaFallo, resultado }: AprobacionesScreenProps) {
  const items = filtrarBandeja(todos, filtro);
  return (
    <>
      <PageHeader kicker={t.kicker} title={t.title} />
      <div className="flex flex-col gap-4 px-[34px] pb-10 pt-[26px]">
        <p className="text-[12.5px] italic text-ink-soft">{t.intro}</p>
        {resultado ? (
          <Banner>
            <span data-testid="resultado-decision">{mensajeResultado(resultado)}</span>
          </Banner>
        ) : null}
        <SegmentedNav
          label={l.filtroLabel}
          items={FILTROS.map((key) => ({ key, href: rutaFiltro(key), label: l.filtros[key] }))}
          actual={filtro}
        />
        {listaFallo ? (
          <Panel>
            <p role="alert" className="text-accent-deep">
              {t.listaFallo}
            </p>
          </Panel>
        ) : items.length === 0 ? (
          <Panel>
            <p className="text-ink-soft" data-testid="bandeja-vacia">
              {t.vacio}
            </p>
          </Panel>
        ) : (
          <>
            <p className="text-[12.5px] text-ink-soft tabular-nums">{formatCopy(t.total, { n: String(items.filter(cuentaComoPendiente).length) })}</p>
            <Table>
              <thead>
                <tr>
                  <Th>{t.columnas.empleado}</Th>
                  <Th>{t.columnas.pendiente}</Th>
                  <Th>{t.columnas.enviado}</Th>
                  <Th>{t.columnas.acciones}</Th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <ItemRow key={`${item.clase}-${item.id}`} item={item} />
                ))}
              </tbody>
            </Table>
          </>
        )}
      </div>
    </>
  );
}

function descripcion(item: Exclude<ItemBandeja, { clase: "licencia" }>): string {
  if (item.clase === "documento") return formatCopy(t.tipoDocumento, { documento: copy.documentos.tipos[item.tipo] });
  const grupos = item.grupos.map((grupo) => copy.miLegajo.grupos[grupo]).join(", ");
  return formatCopy(t.tipoSolicitud, { grupos });
}

function LicenciaResumen({ item }: { item: Extract<ItemBandeja, { clase: "licencia" }> }) {
  return (
    <div className="flex min-w-[230px] flex-col items-start gap-1.5">
      <span>{formatCopy(l.tipo, { tipo: copyLicencias.tipos[item.tipo] })}</span>
      <span className="text-[12.5px] tabular-nums text-ink-soft">
        {formatCopy(l.fechas, { rango: textoRango(item.desde, item.hasta), dias: textoDias(item.desde, item.hasta) })}
      </span>
      <span className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-soft">
        <EstadoLicencia estado={item.estado} etiqueta={etiquetaEstado(item.estado)} />
        {textoComprobantes(item.comprobantes)}
      </span>
    </div>
  );
}

function ItemRow({ item }: { item: ItemBandeja }) {
  const href = rutaItem(item);
  return (
    <tr className={rowClassName(false)} data-testid="bandeja-item" data-clase={item.clase} data-baja={item.dadoDeBaja ? "true" : undefined}>
      <Td className="min-w-[220px]">
        <div className={item.dadoDeBaja ? "text-ink-soft" : undefined}>
          {item.nombre ?? <span className="italic text-ink-soft">{t.sinNombre}</span>}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-soft tabular-nums">
          {item.numeroLegajo ? <span>{formatCopy(t.numeroLegajo, { numero: item.numeroLegajo })}</span> : null}
          {item.dadoDeBaja ? <StatusBadge label={t.dadoDeBaja} tone="secondary" /> : null}
          {item.propio ? <StatusBadge label={item.clase === "licencia" ? l.tuPedido : t.propio} tone="secondary" /> : null}
        </div>
      </Td>
      <Td>{item.clase === "licencia" ? <LicenciaResumen item={item} /> : descripcion(item)}</Td>
      <Td className="whitespace-nowrap tabular-nums text-ink-soft">{formatearFechaHora(item.enviadoEn)}</Td>
      <Td>
        {item.clase === "licencia" && item.propio ? (
          <span className="text-[12.5px] italic text-ink-soft">{l.tuPedidoNota}</span>
        ) : (
          <Link href={href} prefetch={false} className={buttonClassName("secondary", "whitespace-nowrap")}>
            {t.revisar}
          </Link>
        )}
      </Td>
    </tr>
  );
}
