"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ChangeEvent, type ReactNode } from "react";
import { Banner } from "@/components/ui/Banner";
import { Button, buttonClassName } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Dialog } from "@/components/ui/Dialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { copyLicencias } from "@/lib/copy/licencias";
import { formatCopy } from "@/lib/copy/format";
import { formatearFechaHora } from "@/lib/format/fecha";
import { ACCEPT } from "@/lib/licencias/navegador";
import { subirComprobante } from "@/lib/licencias/subida";
import { estaAbierta, MAX_COMPROBANTES, type LicenciaDetalle } from "@/lib/licencias/tipos";
import { validarArchivo } from "@/lib/licencias/validacion";
import { textoDias, textoRango } from "@/lib/licencias/vista";
import { abrirEnPestana } from "@/lib/recibos/pestana";
import { cancelarLicencia, verComprobanteLicencia } from "../actions";
import { EstadoLicencia } from "../EstadoLicencia";
import { PASOS_SUBIDA } from "../subida-navegador";

const t = copyLicencias;
const d = copyLicencias.detalle;

type Aviso = { texto: string; error: boolean };

// licencia: null when it could not be read.
export function LicenciaDetalleScreen({ licencia }: { licencia: LicenciaDetalle | null }) {
  const volver = (
    <Link href="/mis-licencias" className={buttonClassName("secondary")}>
      {d.volver}
    </Link>
  );
  if (!licencia) {
    return (
      <>
        <PageHeader kicker={t.title} title={t.title} actions={volver} />
        <div className="px-[34px] pb-10 pt-[26px]">
          <Panel>
            <p role="alert" className="text-accent-deep">
              {t.errors.detalleFallo}
            </p>
          </Panel>
        </div>
      </>
    );
  }
  return (
    <>
      <PageHeader kicker={t.title} title={t.tipos[licencia.tipo]} actions={volver} />
      <Detalle licencia={licencia} />
    </>
  );
}

function Detalle({ licencia }: { licencia: LicenciaDetalle }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [subiendo, startSubida] = useTransition();
  const [cancelando, startCancelacion] = useTransition();
  const abierta = estaAbierta(licencia.estado);

  function elegido(event: ChangeEvent<HTMLInputElement>) {
    const archivo = event.target.files?.[0];
    event.target.value = "";
    if (!archivo) return;
    setAviso(null);
    const valido = validarArchivo(archivo);
    if (!valido.ok) {
      setAviso({ texto: valido.error, error: true });
      return;
    }
    startSubida(async () => {
      const error = await subirComprobante(PASOS_SUBIDA, licencia.id, archivo);
      setAviso(error ? { texto: error, error: true } : { texto: t.exito.adjuntado, error: false });
      router.refresh();
    });
  }

  function cancelar() {
    startCancelacion(async () => {
      const result = await cancelarLicencia({ licenciaId: licencia.id }).catch(() => null);
      setConfirmando(false);
      setAviso(result?.ok ? { texto: t.exito.cancelada, error: false } : { texto: result?.error ?? t.errors.cancelarFallo, error: true });
      router.refresh();
    });
  }

  async function ver(comprobanteId: string) {
    setAviso(null);
    const error = await abrirEnPestana(() => verComprobanteLicencia({ comprobanteId }), t.errors.verFallo);
    if (error) setAviso({ texto: error, error: true });
  }

  return (
    <div className="flex flex-col gap-4 px-[34px] pb-10 pt-[26px]">
      {licencia.motivoPedido ? (
        <div data-testid="motivo-comprobante">
          <Banner tone="attention">
            <p className="whitespace-pre-line break-words">{formatCopy(d.motivoPedido, { motivo: licencia.motivoPedido })}</p>
          </Banner>
        </div>
      ) : null}
      {aviso ? (
        <p
          role={aviso.error ? "alert" : "status"}
          data-testid="aviso-licencia"
          className={cx("text-[14px]", aviso.error ? "text-accent-deep" : "text-ink-soft")}
        >
          {aviso.texto}
        </p>
      ) : null}

      <Panel className="flex flex-col gap-[18px]">
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-x-[26px] gap-y-[18px]">
          <Dato label={d.fechas}>
            <span className="tabular-nums">{textoRango(licencia.desde, licencia.hasta)}</span>
          </Dato>
          <Dato label={d.duracion}>{textoDias(licencia.desde, licencia.hasta)}</Dato>
          <Dato label={d.estado}>
            <EstadoLicencia estado={licencia.estado} />
          </Dato>
        </dl>
        {licencia.nota ? (
          <dl>
            <Dato label={licencia.cargadaPorAdmin ? d.notaAdmin : d.nota}>
              <span className="whitespace-pre-line break-words">{licencia.nota}</span>
            </Dato>
          </dl>
        ) : null}
        {licencia.cargadaPorAdmin ? <p className="text-ink-soft">{d.cargadaPorAdmin}</p> : null}
        {abierta ? (
          <div className="relative flex flex-wrap gap-2">
            {licencia.comprobantes.length < MAX_COMPROBANTES ? (
              <>
                <input ref={input} type="file" accept={ACCEPT} tabIndex={-1} className="sr-only" aria-label={d.adjuntarLabel} onChange={elegido} />
                <Button onClick={() => input.current?.click()} disabled={subiendo || cancelando}>
                  {subiendo ? d.subiendo : d.adjuntar}
                </Button>
              </>
            ) : null}
            <Button variant="secondary" onClick={() => setConfirmando(true)} disabled={subiendo || cancelando}>
              {d.cancelar}
            </Button>
          </div>
        ) : null}
      </Panel>

      <Panel className="flex flex-col gap-3">
        <h2 className="text-[24px] font-normal leading-[1.1]">{d.comprobantes}</h2>
        {licencia.comprobantes.length === 0 ? (
          <p className="text-ink-soft">{t.sinComprobantes}</p>
        ) : (
          <ul>
            {licencia.comprobantes.map(({ id }, i) => (
              <li key={id} data-testid="comprobante" className="flex items-center justify-between gap-3 border-b border-line-soft py-2 last:border-b-0">
                <span>{formatCopy(d.comprobanteN, { n: String(i + 1) })}</span>
                <Button variant="secondary" aria-label={formatCopy(d.verLabel, { n: String(i + 1) })} onClick={() => void ver(id)}>
                  {d.ver}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="flex flex-col gap-3">
        <h2 className="text-[24px] font-normal leading-[1.1]">{d.historial}</h2>
        <ol>
          {licencia.historial.map((linea) => (
            <li key={linea.id} data-testid="historial-licencia" className="flex flex-col gap-1.5 border-b border-line-soft py-3 last:border-b-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <EstadoLicencia estado={linea.estado} />
                <time dateTime={linea.creadoEn} className="text-[12.5px] tabular-nums text-ink-soft">
                  {formatearFechaHora(linea.creadoEn)}
                </time>
              </div>
              {linea.motivo ? <p className="whitespace-pre-line break-words text-[14px]">{formatCopy(d.motivo, { motivo: linea.motivo })}</p> : null}
            </li>
          ))}
        </ol>
      </Panel>

      <Dialog
        open={confirmando}
        onClose={() => setConfirmando(false)}
        dismissible={!cancelando}
        title={t.cancelarDialogo.title}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmando(false)} disabled={cancelando}>
              {t.cancelarDialogo.volver}
            </Button>
            <Button onClick={cancelar} disabled={cancelando}>
              {cancelando ? t.cancelarDialogo.cancelando : t.cancelarDialogo.confirmar}
            </Button>
          </>
        }
      >
        <p className="text-ink-soft">{t.cancelarDialogo.body}</p>
      </Dialog>
    </div>
  );
}

function Dato({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <dt className="label-accent">{label}</dt>
      <dd className="min-w-0 max-w-full text-[15px]">{children}</dd>
    </div>
  );
}
