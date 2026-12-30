import Link from "next/link";
import { Button, buttonClassName } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Panel } from "@/components/ui/Panel";
import type { FilaCalendario } from "@/lib/ausencias/calendario";
import type { DatosAusencias } from "@/lib/ausencias/datos";
import { hayFiltros, urlAusencias } from "@/lib/ausencias/filtros";
import { diasDe, mesDe, mesVecino, tituloMes } from "@/lib/ausencias/mes";
import { copyAusencias } from "@/lib/copy/ausencias";
import { formatCopy } from "@/lib/copy/format";
import { copyLicencias } from "@/lib/copy/licencias";
import { LICENCIA_TIPOS } from "@/lib/licencias/tipos";
import { textoDias, textoRango } from "@/lib/licencias/vista";
import { CalendarioMes } from "./CalendarioMes";
import { FiltrosAusencias } from "./FiltrosAusencias";
import { FONDO_TIPO, MarcaTipo } from "./MarcaTipo";
import { DatosPersona, rutaLicencia } from "./partes";

const t = copyAusencias;

export function AusenciasScreen({ hoy, mes, filtros, opciones, filas }: DatosAusencias) {
  const titulo = tituloMes(mes);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 aria-live="polite" className="text-[26px] font-normal leading-[1.1] lining-nums">
          {titulo}
        </h2>
        <nav aria-label={t.navegacion.label} className="flex flex-wrap items-center gap-2">
          <IrAlMes href={urlDe(mesVecino(mes, -1))} texto={t.navegacion.anterior} />
          <IrAlMes href={urlDe(mesDe(hoy))} texto={t.navegacion.hoy} />
          <IrAlMes href={urlDe(mesVecino(mes, 1))} texto={t.navegacion.siguiente} />
        </nav>
      </div>
      <FiltrosAusencias mes={mes} filtros={filtros} opciones={opciones} />
      {filas.length === 0 ? (
        <Panel>
          <p data-testid="ausencias-vacio" className="text-ink-soft">
            {hayFiltros(filtros) ? t.vacioConFiltros : t.vacio}
          </p>
        </Panel>
      ) : (
        <>
          <CalendarioMes label={formatCopy(t.calendario, { mes: titulo })} mes={mes} dias={diasDe(mes, hoy)} filas={filas} />
          <Leyenda />
          <ListaMes label={formatCopy(t.lista, { mes: titulo })} filas={filas} />
        </>
      )}
    </>
  );

  function urlDe(destino: string | null): string | null {
    return destino && urlAusencias(destino, filtros);
  }
}

function IrAlMes({ href, texto }: { href: string | null; texto: string }) {
  if (!href) {
    return (
      <Button variant="secondary" disabled>
        {texto}
      </Button>
    );
  }
  return (
    <Link href={href} prefetch={false} scroll={false} className={buttonClassName("secondary")}>
      {texto}
    </Link>
  );
}

// What each mark and short form of the calendar means, on wide screens; the
// list of the narrow ones names every type.
function Leyenda() {
  return (
    <ul aria-label={t.leyenda} data-testid="leyenda" className="hidden flex-wrap gap-x-5 gap-y-2 text-[12.5px] nav:flex">
      {LICENCIA_TIPOS.map((tipo) => (
        <li key={tipo} className="flex items-center gap-2">
          <span className={cx("inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[11px] leading-tight text-ink", FONDO_TIPO[tipo])}>
            <MarcaTipo tipo={tipo} />
            {t.abreviaturas[tipo]}
          </span>
          {copyLicencias.tipos[tipo]}
        </li>
      ))}
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="size-4 rounded-sm border border-line bg-line-soft" />
        {t.finDeSemana}
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="size-4 rounded-sm border border-accent bg-accent-soft" />
        {t.hoy}
      </li>
    </ul>
  );
}

// Below the nav breakpoint: one card per person, nothing to scroll sideways.
function ListaMes({ label, filas }: { label: string; filas: FilaCalendario[] }) {
  return (
    <ul aria-label={label} className="flex flex-col gap-3 nav:hidden">
      {filas.map((fila) => (
        <li key={fila.empleadoId} data-testid="ausencia-tarjeta" className="flex flex-col gap-2 rounded-md border border-line bg-surface px-[18px] py-[14px]">
          <h3 className="break-words font-body text-[15px] font-semibold">{fila.nombre}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <DatosPersona fila={fila} />
          </div>
          <ul className="flex flex-col gap-2 text-[14px]">
            {fila.licencias.map((licencia) => (
              <li key={licencia.id} className="flex items-start gap-2">
                <MarcaTipo tipo={licencia.tipo} className="mt-[5px] text-accent-deep" />
                <Link href={rutaLicencia(licencia.id)} prefetch={false} className="tabular-nums">
                  {formatCopy(t.licencia, {
                    tipo: copyLicencias.tipos[licencia.tipo],
                    rango: textoRango(licencia.desde, licencia.hasta),
                    dias: textoDias(licencia.desde, licencia.hasta),
                  })}
                </Link>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
