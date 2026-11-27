"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ChangeEvent, type DragEvent } from "react";
import { Banner } from "@/components/ui/Banner";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { Select } from "@/components/ui/Select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatCopy } from "@/lib/copy/format";
import { copyRecibos } from "@/lib/copy/recibos";
import { copyTiposRecibo } from "@/lib/copy/tipos-recibo";
import { pasoSiguiente, responder, type Confirmaciones, type Paso } from "@/lib/recibos/carga-flujo";
import type { FilaCarga, PeriodoVista, ReciboCarga } from "@/lib/recibos/carga-datos";
import { etiquetaPeriodo } from "@/lib/recibos/etiqueta";
import { mesActual } from "@/lib/recibos/mes-actual";
import { abrirEnPestana } from "@/lib/recibos/pestana";
import type { TipoRecibo } from "@/lib/recibos/tipo-recibo";
import { createClient } from "@/lib/supabase/client";
import {
  cerrarPeriodoRecibos,
  crearPeriodoRecibos,
  descartarSubidaRecibo,
  obtenerUrlReciboAdmin,
  prepararSubidaRecibo,
  publicarPeriodoRecibos,
  quitarRecibo,
  reabrirPeriodoRecibos,
  registrarRecibo,
} from "./actions";
import { VistasRecibos } from "./VistasRecibos";

const t = copyRecibos;
const tt = copyTiposRecibo;
const PDF = "application/pdf";

type CargaRecibosScreenProps = {
  periodos: PeriodoVista[];
  periodo: PeriodoVista | null;
  filas: FilaCarga[];
  listaFallo: boolean;
};

// MM/AAAA (kept as an export of this screen for its callers).
export { etiquetaPeriodo };

export function CargaRecibosScreen({ periodos, periodo, filas, listaFallo }: CargaRecibosScreenProps) {
  const router = useRouter();
  const [aviso, setAviso] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  // The Sueldo receipts (every month), as before CR-7.
  const conRecibo = filas.filter((fila) => fila.recibos.some((r) => r.tipo === "sueldo")).length;
  const abierto = periodo !== null && periodo.estado !== "cerrado";

  return (
    <>
      <PageHeader kicker={t.kicker} title={t.title} />
      <div className="flex flex-col gap-4 px-[34px] pb-10 pt-[26px]">
        {/* CR-8 (D7): "Nuevo período" on the tabs row, right-aligned; below
            the tabs and full width on narrow screens. */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" data-testid="fila-vistas">
          <VistasRecibos actual="carga" periodoId={periodo?.id ?? null} />
          <Button variant="secondary" onClick={() => setCreando(true)} className="w-full sm:w-auto">
            {t.periodos.nuevo}
          </Button>
        </div>
        <p className="text-ink-soft">{t.intro}</p>
        {aviso ? (
          <p role="status" className="text-[12.5px] italic text-ink-soft" data-testid="aviso-recibos">
            {aviso}
          </p>
        ) : null}

        {listaFallo ? (
          <Panel>
            <p role="alert" className="text-accent-deep">
              {t.errors.listaFallo}
            </p>
          </Panel>
        ) : periodo === null ? (
          <Panel>
            <p className="text-ink-soft" data-testid="sin-periodos">
              {t.periodos.vacio}
            </p>
          </Panel>
        ) : (
          <>
            <PeriodoPanel
              periodos={periodos}
              periodo={periodo}
              onCambio={(mensaje) => {
                setAviso(mensaje);
                router.refresh();
              }}
            />
            {periodo.estado === "borrador" ? (
              <Banner tone="attention">
                <span data-testid="banner-borrador">{t.banners.borrador}</span>
              </Banner>
            ) : null}
            {periodo.estado === "cerrado" ? (
              <Banner>
                <span data-testid="banner-cerrado">{t.banners.cerrado}</span>
              </Banner>
            ) : null}
            <p className="text-[14px] tabular-nums text-ink-soft" data-testid="conteo-recibos">
              {formatCopy(t.conteo, { con: String(conRecibo), sin: String(filas.length - conRecibo) })}
            </p>
            {filas.length === 0 ? (
              <Panel>
                <p className="text-ink-soft">{t.tabla.sinEmpleados}</p>
              </Panel>
            ) : (
              <ul aria-label={t.tabla.label} className="rounded-md border border-line bg-surface">
                {filas.map((fila) => (
                  <FilaRecibo key={fila.empleadoId} fila={fila} periodo={periodo} editable={abierto} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      <NuevoPeriodoDialog
        open={creando}
        onClose={() => setCreando(false)}
        onCreado={(id, etiqueta) => {
          setCreando(false);
          setAviso(formatCopy(t.avisos.creado, { periodo: etiqueta }));
          router.push(`/recibos?periodo=${id}`);
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Period: selector, state and its one change (with confirmation)
// ---------------------------------------------------------------------------
type Cambio = "publicar" | "cerrar" | "reabrir";

const CAMBIO_DE: Record<PeriodoVista["estado"], Cambio> = { borrador: "publicar", publicado: "cerrar", cerrado: "reabrir" };
const ACCION_DE: Record<Cambio, (input: { periodoId: string }) => ReturnType<typeof publicarPeriodoRecibos>> = {
  publicar: publicarPeriodoRecibos,
  cerrar: cerrarPeriodoRecibos,
  reabrir: reabrirPeriodoRecibos,
};
const AVISO_DE: Record<Cambio, string> = { publicar: t.avisos.publicado, cerrar: t.avisos.cerrado, reabrir: t.avisos.reabierto };

function PeriodoPanel({
  periodos,
  periodo,
  onCambio,
}: {
  periodos: PeriodoVista[];
  periodo: PeriodoVista;
  onCambio: (mensaje: string) => void;
}) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const cambio = CAMBIO_DE[periodo.estado];
  const etiqueta = etiquetaPeriodo(periodo);
  const confirmacion = t.confirmaciones[cambio];

  function confirmar() {
    setError(null);
    startTransition(async () => {
      const result = await ACCION_DE[cambio]({ periodoId: periodo.id });
      setConfirmando(false);
      if (result.ok) onCambio(formatCopy(AVISO_DE[cambio], { periodo: etiqueta }));
      else setError(result.error);
    });
  }

  return (
    <Panel className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 sm:w-[260px]">
          <Select
            label={t.periodos.label}
            value={periodo.id}
            onChange={(event) => router.push(`/recibos?periodo=${event.target.value}`)}
            options={periodos.map((p) => ({
              value: p.id,
              label: formatCopy(t.periodos.opcion, { periodo: etiquetaPeriodo(p), estado: t.periodos.estados[p.estado] }),
            }))}
          />
        </div>
        <StatusBadge
          label={t.periodos.estados[periodo.estado]}
          tone={periodo.estado === "publicado" ? "active" : "secondary"}
          className="self-start sm:mb-2.5 sm:self-auto"
        />
      </div>
      <div className="flex flex-col gap-2 sm:items-end">
        <Button onClick={() => setConfirmando(true)} disabled={pendiente}>
          {t.acciones[cambio]}
        </Button>
        {error ? (
          <p role="alert" className="text-[12.5px] italic text-accent-deep">
            {error}
          </p>
        ) : null}
      </div>
      <Dialog
        open={confirmando}
        onClose={() => setConfirmando(false)}
        title={formatCopy(confirmacion.title, { periodo: etiqueta })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmando(false)} disabled={pendiente}>
              {t.common.cancelar}
            </Button>
            <Button onClick={confirmar} disabled={pendiente}>
              {pendiente ? t.acciones.procesando : confirmacion.confirmar}
            </Button>
          </>
        }
      >
        <p className="text-ink-soft">{confirmacion.body}</p>
      </Dialog>
    </Panel>
  );
}

// CR-8 (D5): the current month (Argentina time) and earlier ones only; the
// month list of the current year stops at the current month.
function NuevoPeriodoDialog({
  open,
  onClose,
  onCreado,
}: {
  open: boolean;
  onClose: () => void;
  onCreado: (periodoId: string, etiqueta: string) => void;
}) {
  const [hoy] = useState(() => mesActual());
  const [mes, setMes] = useState(String(hoy.mes));
  const [anio, setAnio] = useState(String(hoy.anio));
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const anioNumero = Number(anio);
  const ultimoMes = anioNumero < hoy.anio ? 12 : anioNumero === hoy.anio ? hoy.mes : 0;
  const meses = t.nuevoPeriodo.meses.slice(0, ultimoMes).map((nombre, i) => ({ value: String(i + 1), label: nombre }));
  const mesValido = Number(mes) >= 1 && Number(mes) <= ultimoMes;
  const mesElegido = mesValido ? mes : String(Math.max(ultimoMes, 1));

  function crear() {
    setError(null);
    const valores = { anio: anioNumero, mes: Number(mesElegido) };
    startTransition(async () => {
      const result = await crearPeriodoRecibos(valores);
      if (result.ok && result.data) onCreado(result.data.periodoId, etiquetaPeriodo(valores));
      else setError(result.ok ? t.errors.accionFallo : result.error);
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t.nuevoPeriodo.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pendiente}>
            {t.common.cancelar}
          </Button>
          <Button onClick={crear} disabled={pendiente || ultimoMes === 0}>
            {pendiente ? t.nuevoPeriodo.creando : t.nuevoPeriodo.crear}
          </Button>
        </>
      }
    >
      <p className="text-ink-soft">{t.nuevoPeriodo.intro}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label={t.nuevoPeriodo.mes}
          value={ultimoMes === 0 ? "" : mesElegido}
          onChange={(event) => setMes(event.target.value)}
          options={meses}
          disabled={ultimoMes === 0}
        />
        <Field
          label={t.nuevoPeriodo.anio}
          type="number"
          inputMode="numeric"
          min={2000}
          max={hoy.anio}
          value={anio}
          onChange={(event) => setAnio(event.target.value)}
        />
      </div>
      <p className="text-[12.5px] italic text-ink-soft" data-testid="nuevo-periodo-limite">
        {t.nuevoPeriodo.soloHastaHoy}
      </p>
      {error ? (
        <p role="alert" className="text-[12.5px] italic text-accent-deep">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// One account (CR-8): one line per existing receipt, then "Agregar recibo"
// with the types still free. No DNI in the legajo: no upload controls.
// ---------------------------------------------------------------------------
type Fase = "libre" | "subiendo" | "verificando";
type Pregunta = { paso: Exclude<Paso, { tipo: "listo" }>; path: string; confirmaciones: Confirmaciones };
type Mensaje = { texto: string; error: boolean };

function FilaRecibo({ fila, periodo, editable }: { fila: FilaCarga; periodo: PeriodoVista; editable: boolean }) {
  const subir = editable && !fila.sinDni;
  return (
    <li
      aria-label={fila.nombre}
      data-testid="fila-recibo"
      data-sin-dni={fila.sinDni ? "true" : undefined}
      className="flex flex-col gap-3 border-b border-line-soft px-[18px] py-[14px] last:border-b-0 md:flex-row md:items-start md:gap-5"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 md:w-[34%] md:pt-[6px]">
        <p className="min-w-0 break-words text-[15px]">{fila.nombre}</p>
        {fila.sinDni ? (
          <StatusBadge label={t.fila.sinDni} tone="secondary" className="shrink-0" />
        ) : fila.recibos.length === 0 ? (
          <StatusBadge label={t.estadosFila.sin_recibo} tone="secondary" className="shrink-0" />
        ) : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {fila.recibos.map((recibo) => (
          <LineaRecibo key={recibo.tipo} fila={fila} recibo={recibo} periodo={periodo} editable={editable} subir={subir} />
        ))}
        {subir ? (
          fila.disponibles.length > 0 ? (
            <AgregarRecibo fila={fila} periodo={periodo} />
          ) : (
            <p className="text-[12.5px] italic text-ink-soft">{t.fila.completo}</p>
          )
        ) : null}
      </div>
    </li>
  );
}

// The upload flow of one receipt type of one account: prepare, upload,
// register, and the DNI / replacement / signature spot dialogs after it.
function useSubida(fila: FilaCarga, periodo: PeriodoVista) {
  const router = useRouter();
  const [fase, setFase] = useState<Fase>("libre");
  const [mensaje, setMensaje] = useState<Mensaje | null>(null);
  const [pregunta, setPregunta] = useState<(Pregunta & { tipo: TipoRecibo }) | null>(null);
  const [sinLugarFirma, setSinLugarFirma] = useState(false);
  const ocupado = fase !== "libre" || pregunta !== null || sinLugarFirma;
  const ids = { periodoId: periodo.id, empleadoId: fila.empleadoId };

  // The answer to the last registration: done, or the next question.
  async function avanzar(tipo: TipoRecibo, path: string, confirmaciones: Confirmaciones) {
    setFase("verificando");
    const result = await registrarRecibo({ ...ids, tipo, path, ...confirmaciones });
    setFase("libre");
    if (!result.ok || !result.data) {
      setMensaje({ texto: result.ok ? t.errors.registroFallo : result.error, error: true });
      return;
    }
    const paso = pasoSiguiente(result.data);
    if (paso.tipo === "listo") {
      setMensaje({ texto: t.fila.cargado, error: false });
      // CR-6: registered; the Admin learns where the signature will go. It
      // comes last, after the DNI and replacement answers.
      setSinLugarFirma(paso.avisoLugarFirma);
      router.refresh();
      return;
    }
    setPregunta({ paso, path, confirmaciones, tipo });
  }

  async function procesar(tipo: TipoRecibo, file: File) {
    setMensaje(null);
    setFase("subiendo");
    const tipoArchivo = file.type || (file.name.toLowerCase().endsWith(".pdf") ? PDF : "");
    const preparada = await prepararSubidaRecibo({ ...ids, tipo, tamano: file.size, tipoArchivo });
    if (!preparada.ok || !preparada.data) {
      setFase("libre");
      setMensaje({ texto: preparada.ok ? t.errors.subidaFallo : preparada.error, error: true });
      return;
    }
    const { bucket, path, token } = preparada.data;
    const subida = await createClient().storage.from(bucket).uploadToSignedUrl(path, token, file, { contentType: tipoArchivo });
    if (subida.error) {
      setFase("libre");
      setMensaje({ texto: t.errors.subidaFallo, error: true });
      return;
    }
    await avanzar(tipo, path, {});
  }

  async function contestar(acepta: boolean) {
    if (!pregunta) return;
    const { paso, path, confirmaciones, tipo } = pregunta;
    setPregunta(null);
    const siguiente = responder(confirmaciones, paso, acepta);
    if (siguiente !== "descartar") {
      await avanzar(tipo, path, siguiente);
      return;
    }
    setFase("verificando");
    const descarte = await descartarSubidaRecibo({ ...ids, path });
    setFase("libre");
    setMensaje(descarte.ok ? { texto: t.fila.descartado, error: false } : { texto: descarte.error, error: true });
  }

  const dialogos = (
    <>
      {pregunta ? (
        <PreguntaDialog
          pregunta={pregunta}
          nombre={fila.nombre}
          periodo={etiquetaPeriodo(periodo)}
          tipo={pregunta.tipo}
          onRespuesta={(acepta) => void contestar(acepta)}
        />
      ) : null}
      {sinLugarFirma ? <SinLugarFirmaDialog nombre={fila.nombre} onCerrar={() => setSinLugarFirma(false)} /> : null}
    </>
  );

  return { fase, ocupado, mensaje, setMensaje, procesar, dialogos };
}

function TextoMensaje({ mensaje }: { mensaje: Mensaje | null }) {
  if (!mensaje) return null;
  return (
    <p role={mensaje.error ? "alert" : "status"} className={cx("text-[12.5px] italic", mensaje.error ? "text-accent-deep" : "text-ink-soft")}>
      {mensaje.texto}
    </p>
  );
}

function etiquetaBoton(fase: Fase, libre: string): string {
  return fase === "subiendo" ? t.fila.subiendo : fase === "verificando" ? t.fila.verificando : libre;
}

// One existing receipt: type, state, Ver, Reemplazar and Quitar.
function LineaRecibo({
  fila,
  recibo,
  periodo,
  editable,
  subir,
}: {
  fila: FilaCarga;
  recibo: ReciboCarga;
  periodo: PeriodoVista;
  // The period accepts changes (not closed).
  editable: boolean;
  // Uploads allowed: an open period and a DNI in the legajo.
  subir: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const subida = useSubida(fila, periodo);
  const [quitando, setQuitando] = useState(false);
  const [abriendo, setAbriendo] = useState(false);
  const nombres = { tipo: tt.completo[recibo.tipo], nombre: fila.nombre };
  const ocupado = subida.ocupado || abriendo;
  // D2: Quitar only while the period is not closed and the receipt never had a signature.
  const noQuitable = !editable ? t.fila.noQuitable.cerrado : recibo.estado === "firmado" ? t.fila.noQuitable.firmado : recibo.conFirma ? t.fila.noQuitable.conFirma : null;
  const motivoId = `no-quitable-${recibo.reciboId}`;

  function elegido(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void subida.procesar(recibo.tipo, file);
  }

  async function ver() {
    subida.setMensaje(null);
    setAbriendo(true);
    const error = await abrirEnPestana(() => obtenerUrlReciboAdmin({ reciboId: recibo.reciboId }), t.errors.verFallo);
    setAbriendo(false);
    if (error) subida.setMensaje({ texto: error, error: true });
  }

  return (
    <div
      role="group"
      aria-label={formatCopy(t.fila.linea, nombres)}
      data-testid="linea-recibo"
      data-tipo={recibo.tipo}
      data-estado={recibo.estado}
      className="flex min-w-0 flex-col gap-2 rounded-md border border-line-soft px-3 py-2"
    >
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[14px] font-medium">{tt.corto[recibo.tipo]}</span>
          <StatusBadge label={t.estadosFila[recibo.estado]} tone="active" className="shrink-0" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void ver()} disabled={ocupado} aria-label={formatCopy(t.fila.verDe, nombres)}>
            {t.fila.ver}
          </Button>
          {subir ? (
            <>
              <input
                ref={input}
                type="file"
                accept={PDF}
                className="sr-only"
                tabIndex={-1}
                aria-label={formatCopy(t.fila.zona, nombres)}
                onChange={elegido}
                disabled={ocupado}
              />
              <Button
                variant="secondary"
                onClick={() => input.current?.click()}
                disabled={ocupado}
                aria-label={formatCopy(t.fila.reemplazarDe, nombres)}
              >
                {etiquetaBoton(subida.fase, t.fila.reemplazar)}
              </Button>
            </>
          ) : null}
          <Button
            variant="secondary"
            onClick={() => setQuitando(true)}
            disabled={ocupado || noQuitable !== null}
            aria-label={formatCopy(t.fila.quitarDe, nombres)}
            aria-describedby={noQuitable ? motivoId : undefined}
          >
            {t.fila.quitar}
          </Button>
        </div>
      </div>
      {noQuitable ? (
        <p id={motivoId} className="text-[12.5px] italic text-ink-soft" data-testid="motivo-no-quitable">
          {noQuitable}
        </p>
      ) : null}
      <TextoMensaje mensaje={subida.mensaje} />
      {subida.dialogos}
      {quitando ? (
        <QuitarDialog
          reciboId={recibo.reciboId}
          detalle={formatCopy(t.dialogos.quitar.detalle, { ...nombres, periodo: etiquetaPeriodo(periodo) })}
          onCerrar={() => setQuitando(false)}
          onError={(texto) => subida.setMensaje({ texto, error: true })}
        />
      ) : null}
    </div>
  );
}

// "Agregar recibo": the type dropdown (only the free types, Sueldo first and
// preselected when free) and the drop zone / "Elegir archivo".
function AgregarRecibo({ fila, periodo }: { fila: FilaCarga; periodo: PeriodoVista }) {
  const input = useRef<HTMLInputElement>(null);
  const subida = useSubida(fila, periodo);
  const [elegidoTipo, setElegidoTipo] = useState<TipoRecibo>(fila.disponibles[0]);
  const [arrastrando, setArrastrando] = useState(false);
  // After an upload the free types change: fall back to the first one.
  const tipo = fila.disponibles.includes(elegidoTipo) ? elegidoTipo : fila.disponibles[0];
  const nombres = { tipo: tt.completo[tipo], nombre: fila.nombre };

  function elegido(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void subida.procesar(tipo, file);
  }

  function soltado(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setArrastrando(false);
    const file = event.dataTransfer.files?.[0];
    if (file && !subida.ocupado) void subida.procesar(tipo, file);
  }

  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="agregar-recibo" role="group" aria-label={formatCopy(t.fila.linea, { tipo: t.fila.agregar, nombre: fila.nombre })}>
      <p className="text-[13px] font-medium text-ink-soft">{t.fila.agregar}</p>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 sm:w-[200px]">
          <Select
            label={t.fila.tipo}
            value={tipo}
            onChange={(event) => setElegidoTipo(event.target.value as TipoRecibo)}
            options={fila.disponibles.map((valor) => ({ value: valor, label: tt.corto[valor] }))}
            disabled={subida.ocupado}
          />
        </div>
        <div
          onDragOver={(event) => {
            if (subida.ocupado) return;
            event.preventDefault();
            setArrastrando(true);
          }}
          onDragLeave={() => setArrastrando(false)}
          onDrop={soltado}
          className={cx(
            "flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:rounded-md sm:border sm:border-dashed sm:border-line sm:px-3 sm:py-2",
            arrastrando && "sm:border-accent sm:bg-accent-soft",
          )}
        >
          <span className="hidden flex-1 text-[12.5px] italic text-ink-soft sm:inline">{t.fila.soltar}</span>
          <input
            ref={input}
            type="file"
            accept={PDF}
            className="sr-only"
            tabIndex={-1}
            aria-label={formatCopy(t.fila.zona, nombres)}
            onChange={elegido}
            disabled={subida.ocupado}
          />
          <Button onClick={() => input.current?.click()} disabled={subida.ocupado}>
            {etiquetaBoton(subida.fase, t.fila.elegir)}
          </Button>
        </div>
      </div>
      <TextoMensaje mensaje={subida.mensaje} />
      {subida.dialogos}
    </div>
  );
}

// Quitar (D2): confirmation, then the action. The row updates on success,
// and also when only some file was left behind (the receipt is gone).
function QuitarDialog({
  reciboId,
  detalle,
  onCerrar,
  onError,
}: {
  reciboId: string;
  detalle: string;
  onCerrar: () => void;
  onError: (texto: string) => void;
}) {
  const router = useRouter();
  const d = t.dialogos.quitar;
  const [pendiente, startTransition] = useTransition();

  function confirmar() {
    startTransition(async () => {
      const result = await quitarRecibo({ reciboId });
      onCerrar();
      if (!result.ok) onError(result.error);
      router.refresh();
    });
  }

  return (
    <Dialog
      open
      onClose={() => (pendiente ? undefined : onCerrar())}
      title={d.title}
      footer={
        <>
          <Button variant="secondary" onClick={onCerrar} disabled={pendiente}>
            {t.common.cancelar}
          </Button>
          <Button onClick={confirmar} disabled={pendiente}>
            {pendiente ? d.quitando : d.confirmar}
          </Button>
        </>
      }
    >
      <p className="text-[14px] font-medium" data-testid="quitar-detalle">
        {detalle}
      </p>
      <p className="text-ink-soft" data-testid="quitar-cuerpo">
        {d.body}
      </p>
    </Dialog>
  );
}

// CR-6: the registered file has no "Firma Empleado" spot. Informative: the
// receipt is saved; Entendido (or Escape) closes it.
function SinLugarFirmaDialog({ nombre, onCerrar }: { nombre: string; onCerrar: () => void }) {
  const d = t.dialogos.sinLugarFirma;
  return (
    <Dialog open onClose={onCerrar} title={d.title} footer={<Button onClick={onCerrar}>{d.entendido}</Button>}>
      <p className="text-ink-soft" data-testid="aviso-lugar-firma">
        {formatCopy(d.body, { nombre })}
      </p>
    </Dialog>
  );
}

// "la página 2", "las páginas 2 y 3", "las páginas 1, 2 y 4" (CR-8).
function textoPaginas(paginas: readonly number[]): string {
  const d = t.dialogos;
  const numeros = paginas.map(String);
  if (numeros.length === 1) return formatCopy(d.paginasUna, { n: numeros[0] });
  return formatCopy(d.paginasVarias, { n: `${numeros.slice(0, -1).join(", ")}${d.paginasY}${numeros[numeros.length - 1]}` });
}

// The DNI result first, then the replacement (carga-flujo.ts). No way out
// but the two answers: Escape and the backdrop do nothing.
function PreguntaDialog({
  pregunta,
  nombre,
  periodo,
  tipo,
  onRespuesta,
}: {
  pregunta: Pregunta;
  nombre: string;
  periodo: string;
  tipo: TipoRecibo;
  onRespuesta: (acepta: boolean) => void;
}) {
  const d = t.dialogos;
  const { paso } = pregunta;
  let titulo: string;
  let cuerpo: string[];
  let si: string;
  let no: string;
  if (paso.tipo === "dialogo_reemplazo") {
    titulo = d.reemplazo.title;
    cuerpo = [formatCopy(d.reemplazo.body, { nombre, periodo, tipo: tt.corto[tipo] })];
    if (paso.firmado) cuerpo.push(formatCopy(d.reemplazo.firmado, { nombre }));
    si = d.reemplazo.confirmar;
    no = t.common.cancelar;
  } else {
    // CR-8: a page with another DNI names its pages.
    const texto = paso.paginas
      ? d.dniDistinto
      : paso.motivo === "dni_no_encontrado"
        ? d.dniNoEncontrado
        : paso.motivo === "sin_dni"
          ? d.sinDni
          : d.noVerificable;
    titulo = texto.title;
    const motivo = paso.detalle ? d.motivosNoVerificable[paso.detalle] : d.motivosNoVerificable.ilegible;
    cuerpo = [formatCopy(texto.body, { nombre, motivo, paginas: paso.paginas ? textoPaginas(paso.paginas) : "" })];
    cuerpo.push(formatCopy(d.tipoRecibo, { tipo: tt.corto[tipo] }));
    si = d.aceptar;
    no = d.rechazar;
  }
  return (
    <Dialog
      open
      dismissible={false}
      onClose={() => onRespuesta(false)}
      title={titulo}
      footer={
        <>
          <Button variant="secondary" onClick={() => onRespuesta(false)}>
            {no}
          </Button>
          <Button onClick={() => onRespuesta(true)}>{si}</Button>
        </>
      }
    >
      {cuerpo.map((parrafo) => (
        <p key={parrafo} className="text-ink-soft" data-testid="pregunta-recibo">
          {parrafo}
        </p>
      ))}
    </Dialog>
  );
}
