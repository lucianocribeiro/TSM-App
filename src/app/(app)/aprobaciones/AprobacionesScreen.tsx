import { Banner } from "@/components/ui/Banner";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { SegmentedNav } from "@/components/ui/SegmentedNav";
import { rowClassName, Table, Td, Th } from "@/components/ui/Table";
import {
  cuentaComoPendiente,
  filtrarBandeja,
  FILTROS,
  rutaFiltro,
  type FiltroBandeja,
  type ItemBandeja,
} from "@/lib/aprobaciones/bandeja";
import { mensajeResultado, type ResultadoDecision } from "@/lib/aprobaciones/resultado";
import { copy } from "@/lib/copy/es-AR";
import { formatCopy } from "@/lib/copy/format";
import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import { formatearFechaHora } from "@/lib/format/fecha";
import { etiquetaEstado } from "@/lib/licencias/admin/vista";
import { textoComprobantes } from "@/lib/licencias/vista";
import { EstadoLicencia } from "../mis-licencias/EstadoLicencia";
import { BandejaTarjetas } from "./BandejaTarjetas";
import { Accion, DatosPersona, descripcion, fechasLicencia, Nombre, type ItemLicencia } from "./partes";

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
  // Some listed items are not for this Admin to decide now: their own leaves
  // and those waiting for a proof.
  const paraResolver = items.filter(cuentaComoPendiente).length;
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
            <p className="text-[12.5px] text-ink-soft tabular-nums" data-testid="bandeja-total">
              {paraResolver > 0 ? formatCopy(t.total, { n: String(paraResolver) }) : t.vacio}
            </p>
            <div className="hidden nav:block">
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
            </div>
            <BandejaTarjetas items={items} />
          </>
        )}
      </div>
    </>
  );
}

function LicenciaResumen({ item }: { item: ItemLicencia }) {
  return (
    <div className="flex min-w-[230px] flex-col items-start gap-1.5">
      <span>{descripcion(item)}</span>
      <span className="text-[12.5px] tabular-nums text-ink-soft">{fechasLicencia(item)}</span>
      <span className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-soft">
        <EstadoLicencia estado={item.estado} etiqueta={etiquetaEstado(item.estado)} />
        {textoComprobantes(item.comprobantes)}
      </span>
    </div>
  );
}

function ItemRow({ item }: { item: ItemBandeja }) {
  return (
    <tr className={rowClassName(false)} data-testid="bandeja-item" data-clase={item.clase} data-baja={item.dadoDeBaja ? "true" : undefined}>
      <Td className="min-w-[220px]">
        <div className={item.dadoDeBaja ? "text-ink-soft" : undefined}>
          <Nombre item={item} />
        </div>
        <DatosPersona item={item} />
      </Td>
      <Td>{item.clase === "licencia" ? <LicenciaResumen item={item} /> : descripcion(item)}</Td>
      <Td className="whitespace-nowrap tabular-nums text-ink-soft">{formatearFechaHora(item.enviadoEn)}</Td>
      <Td>
        <Accion item={item} />
      </Td>
    </tr>
  );
}
