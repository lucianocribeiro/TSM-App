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
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TextArea } from "@/components/ui/TextArea";
import type { ActionResult } from "@/lib/action-result";
import { copy } from "@/lib/copy/es-AR";
import { formatCopy } from "@/lib/copy/format";
import { copyLicencias } from "@/lib/copy/licencias";
import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import { nombreCompleto } from "@/lib/cuentas/listado";
import { formatearFechaHora } from "@/lib/format/fecha";
import type { LicenciaAdminDetalle } from "@/lib/licencias/admin/tipos";
import { accionesDe, etiquetaEstado, MAX_MOTIVO, validarMotivo } from "@/lib/licencias/admin/vista";
import { ACCEPT } from "@/lib/licencias/navegador";
import { subirComprobante } from "@/lib/licencias/subida";
import { validarArchivo } from "@/lib/licencias/validacion";
import { textoDias, textoRango } from "@/lib/licencias/vista";
import { abrirEnPestana } from "@/lib/recibos/pestana";
import { EstadoLicencia } from "../../../mis-licencias/EstadoLicencia";
import { aprobarLicencia, pedirComprobanteDeLicencia, rechazarLicencia, verComprobanteAdmin } from "../actions";
import { PASOS_SUBIDA_ADMIN } from "../subida-admin";

const t = copyLicenciasAdmin;
const d = copyLicencias.detalle;
const e = copyLicencias.errors;
const bandeja = copy.aprobaciones.bandeja;

type Decision = "aprobar" | "rechazar" | "comprobante";
type Aviso = { texto: string; error: boolean };

const DECISIONES: Record<
  Decision,
  {
    textos: typeof t.aprobarDialogo;
    conMotivo: boolean;
    enviar: (licenciaId: string, motivo: string) => Promise<ActionResult>;
    exito: string;
    fallo: string;
  }
> = {
  aprobar: {
    textos: t.aprobarDialogo,
    conMotivo: false,
    enviar: (licenciaId) => aprobarLicencia({ licenciaId }),
    exito: t.exito.aprobada,
    fallo: t.errors.aprobarFallo,
  },
  rechazar: {
    textos: t.rechazarDialogo,
    conMotivo: true,
    enviar: (licenciaId, motivo) => rechazarLicencia({ licenciaId, motivo }),
    exito: t.exito.rechazada,
    fallo: t.errors.rechazarFallo,
  },
  comprobante: {
    textos: t.comprobanteDialogo,
    conMotivo: true,
    enviar: (licenciaId, motivo) => pedirComprobanteDeLicencia({ licenciaId, motivo }),
    exito: t.exito.comprobantePedido,
    fallo: t.errors.pedirComprobanteFallo,
  },
};

export function LicenciaAdminScreen({ licencia }: { licencia: LicenciaAdminDetalle }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [motivo, setMotivo] = useState("");
  const [motivoError, setMotivoError] = useState<string | null>(null);
  const [subiendo, startSubida] = useTransition();
  const [decidiendo, startDecision] = useTransition();
  const { empleado } = licencia;
  const nombre = nombreCompleto(empleado.nombres, empleado.apellido) ?? bandeja.sinNombre;
  const tipo = copyLicencias.tipos[licencia.tipo];
  const rango = textoRango(licencia.desde, licencia.hasta);
  const acciones = accionesDe({ ...licencia, comprobantes: licencia.comprobantes.length });
  const ocupado = subiendo || decidiendo;
  const baja = empleado.estadoCuenta !== "activa";
  const abierta = decision ? DECISIONES[decision] : null;

  function abrir(cual: Decision) {
    setAviso(null);
    setMotivo("");
    setMotivoError(null);
    setDecision(cual);
  }

  function confirmar() {
    if (!abierta) return;
    let texto = "";
    if (abierta.conMotivo) {
      const validado = validarMotivo(motivo);
      if (!validado.ok) {
        setMotivoError(validado.error);
        return;
      }
      texto = validado.motivo;
    }
    startDecision(async () => {
      const result = await abierta.enviar(licencia.id, texto).catch(() => null);
      setDecision(null);
      setAviso(result?.ok ? { texto: abierta.exito, error: false } : { texto: result?.error ?? abierta.fallo, error: true });
      router.refresh();
    });
  }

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
      const error = await subirComprobante(PASOS_SUBIDA_ADMIN, licencia.id, archivo);
      setAviso(error ? { texto: error, error: true } : { texto: copyLicencias.exito.adjuntado, error: false });
      router.refresh();
    });
  }

  async function ver(comprobanteId: string) {
    setAviso(null);
    const error = await abrirEnPestana(() => verComprobanteAdmin({ licenciaId: licencia.id, comprobanteId }), e.verFallo);
    if (error) setAviso({ texto: error, error: true });
  }

  return (
    <>
      <PageHeader
        kicker={copy.aprobaciones.detalle.kicker}
        title={nombre}
        actions={
          <>
            <Link href="/aprobaciones" className={buttonClassName("secondary")}>
              {copy.aprobaciones.detalle.volver}
            </Link>
            <Link href={`/legajos/${empleado.profileId}`} prefetch={false} className={buttonClassName("secondary")}>
              {copy.aprobaciones.detalle.verLegajo}
            </Link>
          </>
        }
      />
      <div className="flex flex-col gap-4 px-[34px] pb-10 pt-[26px]">
        {licencia.propia ? (
          <Banner tone="attention">
            <span data-testid="banner-propio">{t.detalle.propio}</span>
          </Banner>
        ) : null}
        {baja ? <Banner>{t.detalle.cuentaInactiva}</Banner> : null}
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
          <div>
            <h2 className="text-[24px] font-normal leading-[1.1]">{t.detalle.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-soft tabular-nums">
              <span>
                {licencia.cargadaPor
                  ? formatCopy(t.detalle.cargadaPor, { nombre: licencia.cargadaPor, fecha: formatearFechaHora(licencia.creadaEn) })
                  : formatCopy(t.detalle.pedida, { fecha: formatearFechaHora(licencia.creadaEn) })}
              </span>
              {empleado.numeroLegajo ? <span>{formatCopy(bandeja.numeroLegajo, { numero: empleado.numeroLegajo })}</span> : null}
              {baja ? <StatusBadge label={bandeja.dadoDeBaja} tone="secondary" /> : null}
            </div>
          </div>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-x-[26px] gap-y-[18px]">
            <Dato label={copyLicencias.formulario.tipo}>{tipo}</Dato>
            <Dato label={d.fechas}>
              <span className="tabular-nums">{rango}</span>
            </Dato>
            <Dato label={d.duracion}>{textoDias(licencia.desde, licencia.hasta)}</Dato>
            <Dato label={d.estado}>
              <EstadoLicencia estado={licencia.estado} etiqueta={etiquetaEstado(licencia.estado)} />
            </Dato>
          </dl>
          {licencia.nota ? (
            <dl>
              <Dato label={t.detalle.nota}>
                <span className="whitespace-pre-line break-words">{licencia.nota}</span>
              </Dato>
            </dl>
          ) : null}
          {Object.values(acciones).some(Boolean) ? (
            <div data-testid="acciones-licencia" className="relative flex flex-wrap gap-2">
              {acciones.aprobar ? (
                <Button onClick={() => abrir("aprobar")} disabled={ocupado}>
                  {t.detalle.aprobar}
                </Button>
              ) : null}
              {acciones.rechazar ? (
                <Button variant="secondary" onClick={() => abrir("rechazar")} disabled={ocupado}>
                  {t.detalle.rechazar}
                </Button>
              ) : null}
              {acciones.pedirComprobante ? (
                <Button variant="secondary" onClick={() => abrir("comprobante")} disabled={ocupado}>
                  {t.detalle.pedirComprobante}
                </Button>
              ) : null}
              {acciones.adjuntar ? (
                <>
                  <input ref={input} type="file" accept={ACCEPT} tabIndex={-1} className="sr-only" aria-label={d.adjuntarLabel} onChange={elegido} />
                  <Button variant="secondary" onClick={() => input.current?.click()} disabled={ocupado}>
                    {subiendo ? d.subiendo : d.adjuntar}
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
        </Panel>

        <Panel className="flex flex-col gap-3">
          <h2 className="text-[24px] font-normal leading-[1.1]">{d.comprobantes}</h2>
          {licencia.comprobantes.length === 0 ? (
            <p className="text-ink-soft">{copyLicencias.sinComprobantes}</p>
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
                  <span className="min-w-0 break-words text-[12.5px] tabular-nums text-ink-soft">
                    {formatCopy(t.detalle.linea, { fecha: formatearFechaHora(linea.creadoEn), nombre: linea.actor })}
                  </span>
                </div>
                {linea.motivo ? <p className="whitespace-pre-line break-words text-[14px]">{formatCopy(d.motivo, { motivo: linea.motivo })}</p> : null}
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      <Dialog
        open={abierta !== null}
        onClose={() => setDecision(null)}
        dismissible={!decidiendo}
        title={abierta?.textos.title ?? ""}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDecision(null)} disabled={decidiendo}>
              {t.motivo.volver}
            </Button>
            <Button onClick={confirmar} disabled={decidiendo}>
              {decidiendo ? abierta?.textos.enviando : abierta?.textos.confirmar}
            </Button>
          </>
        }
      >
        <p className="text-ink-soft">{abierta ? formatCopy(abierta.textos.body, { nombre, tipo, rango }) : null}</p>
        {abierta?.conMotivo ? (
          <TextArea
            label={t.motivo.label}
            name="motivo"
            value={motivo}
            maxLength={MAX_MOTIVO}
            hint={formatCopy(t.motivo.hint, { n: String(motivo.length), max: String(MAX_MOTIVO) })}
            error={motivoError ?? undefined}
            disabled={decidiendo}
            onChange={(event) => {
              setMotivo(event.target.value);
              setMotivoError(null);
            }}
          />
        ) : null}
      </Dialog>
    </>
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
