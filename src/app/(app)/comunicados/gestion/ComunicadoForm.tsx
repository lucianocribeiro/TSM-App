"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { Button, buttonClassName } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { Select } from "@/components/ui/Select";
import { TextArea } from "@/components/ui/TextArea";
import { enviarComunicado } from "@/lib/comunicados/admin/envio";
import { subirArchivo } from "@/lib/comunicados/admin/navegador";
import {
  AUDIENCIAS,
  GESTION_PATH,
  MAX_ADJUNTOS,
  MAX_CUERPO,
  MAX_TITULO,
  type ComunicadoCampos,
  type ComunicadoEdicion,
  type OpcionesFormulario,
  type Persona,
} from "@/lib/comunicados/admin/tipos";
import { validarAdjuntos, validarComunicado, type ComunicadoErrores } from "@/lib/comunicados/admin/validacion";
import { nombreAdjunto } from "@/lib/comunicados/vista";
import { copyComunicados } from "@/lib/copy/comunicados";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { formatCopy } from "@/lib/copy/format";
import { ACCEPT } from "@/lib/licencias/navegador";
import { abrirEnPestana } from "@/lib/recibos/pestana";
import { verAdjuntoComunicado } from "../actions";
import { descartarAdjuntosComunicado, editarComunicado, prepararAdjuntosComunicado, publicarComunicado } from "./actions";
import { ElegirPersonas } from "./ElegirPersonas";

const t = copyComunicadosAdmin.formulario;
const e = copyComunicadosAdmin.errors;
const OPCIONES_AUDIENCIA = AUDIENCIAS.map((audiencia) => ({ value: audiencia, label: t.opciones[audiencia] }));
const VACIO: ComunicadoCampos = { titulo: "", cuerpo: "", audiencia: "todas", area: "", sucursal: "", personas: [] };
const enlace = "shrink-0 cursor-pointer text-[12.5px] text-accent-deep underline disabled:cursor-default disabled:opacity-45";
const contador = (n: number, max: number) => formatCopy(t.contador, { n: n.toLocaleString("es-AR"), max: max.toLocaleString("es-AR") });

// Publishes a new announcement, or edits one (comunicado). The files go up
// first and one call saves everything; if one does not go up, nothing is
// saved and the form stays as it was.
export function ComunicadoForm({ opciones, comunicado }: { opciones: OpcionesFormulario; comunicado: ComunicadoEdicion | null }) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  // The id this form publishes with, kept for a retry.
  const idComunicado = useRef<string | null>(comunicado?.id ?? null);
  const [campos, setCampos] = useState<Omit<ComunicadoCampos, "personas">>(comunicado?.campos ?? VACIO);
  const [elegidas, setElegidas] = useState<Persona[]>(comunicado?.elegidas ?? []);
  const [quitados, setQuitados] = useState<string[]>([]);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [errores, setErrores] = useState<ComunicadoErrores>({});
  const [errorArchivos, setErrorArchivos] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [pendiente, startTransition] = useTransition();

  // Each keeps its number while others are taken out.
  const actuales = (comunicado?.adjuntos ?? [])
    .map((adjunto, i) => ({ id: adjunto.id, nombre: nombreAdjunto(i, adjunto.formato) }))
    .filter((adjunto) => !quitados.includes(adjunto.id));

  function cambiar(cambios: Partial<Omit<ComunicadoCampos, "personas">>) {
    setCampos((previos) => ({ ...previos, ...cambios }));
    setErrores((previos) => ({ ...previos, ...Object.fromEntries(Object.keys(cambios).map((campo) => [campo, undefined])) }));
  }

  function elegidos(event: ChangeEvent<HTMLInputElement>) {
    const nuevos = [...archivos, ...Array.from(event.target.files ?? [])];
    event.target.value = "";
    const problema = validarAdjuntos(nuevos, actuales.length);
    setErrorArchivos(problema);
    if (!problema) setArchivos(nuevos);
  }

  // The checked fields, or null after showing what is wrong.
  function revisar(): ComunicadoCampos | null {
    setError(null);
    const valido = validarComunicado({ ...campos, personas: elegidas.map((persona) => persona.id) });
    const nuevos: ComunicadoErrores = valido.ok ? {} : { ...valido.errores };
    if (campos.audiencia === "personas" && elegidas.some((persona) => !persona.activa)) nuevos.personas = e.personasDesactivadas;
    setErrores(nuevos);
    return valido.ok && !nuevos.personas ? valido.data : null;
  }

  function enviar(datos: ComunicadoCampos) {
    startTransition(async () => {
      const resultado = await enviarComunicado(
        {
          preparar: prepararAdjuntosComunicado,
          subirArchivo,
          descartar: descartarAdjuntosComunicado,
          guardar: (idNuevo, paths) =>
            comunicado
              ? editarComunicado({ id: comunicado.id, ...datos, adjuntosNuevos: paths, adjuntosQuitar: quitados })
              : publicarComunicado({ id: idNuevo, ...datos, adjuntos: paths }),
        },
        idComunicado.current,
        archivos,
        comunicado ? { subir: e.subirEditar, sinRespuesta: e.editarSinRespuesta } : { subir: e.subirPublicar, sinRespuesta: e.publicarSinRespuesta },
      );
      if (resultado.ok) {
        router.push(`${GESTION_PATH}?aviso=${comunicado ? "editado" : "publicado"}`);
        return;
      }
      idComunicado.current = resultado.id;
      if (resultado.fieldErrors) setErrores(resultado.fieldErrors);
      setError(resultado.error);
    });
  }

  function alEnviar(event: FormEvent) {
    event.preventDefault();
    const datos = revisar();
    if (!datos) return;
    if (comunicado) setConfirmando(true);
    else enviar(datos);
  }

  async function ver(adjuntoId: string) {
    setErrorArchivos(null);
    setErrorArchivos(await abrirEnPestana(() => verAdjuntoComunicado({ adjuntoId }), copyComunicados.errors.verFallo));
  }

  const titulo = campos.titulo;
  return (
    <Panel className="max-w-[860px]">
      <form onSubmit={alEnviar} noValidate aria-label={comunicado ? t.editar : t.nuevo} className="flex flex-col gap-[18px]">
        <div className="flex flex-col gap-1.5">
          <Field
            label={t.titulo}
            maxLength={MAX_TITULO}
            value={titulo}
            onChange={(event) => cambiar({ titulo: event.target.value })}
            error={errores.titulo}
            disabled={pendiente}
            {...(errores.titulo ? {} : { "aria-describedby": `${id}-titulo` })}
          />
          <p id={`${id}-titulo`} className="text-[12.5px] italic text-ink-soft">
            {contador(titulo.length, MAX_TITULO)}
          </p>
        </div>
        <TextArea
          label={t.cuerpo}
          rows={10}
          hint={contador(campos.cuerpo.length, MAX_CUERPO)}
          maxLength={MAX_CUERPO}
          value={campos.cuerpo}
          onChange={(event) => cambiar({ cuerpo: event.target.value })}
          error={errores.cuerpo}
          disabled={pendiente}
        />
        <Select
          label={t.audiencia}
          options={OPCIONES_AUDIENCIA}
          value={campos.audiencia}
          onChange={(event) => cambiar({ audiencia: AUDIENCIAS.find((audiencia) => audiencia === event.target.value) ?? "todas" })}
          disabled={pendiente}
        />
        {campos.audiencia === "area" ? (
          <Select
            label={t.area}
            placeholder={t.elegi}
            options={opciones.areas}
            value={campos.area}
            onChange={(event) => cambiar({ area: event.target.value })}
            error={errores.area}
            disabled={pendiente}
          />
        ) : null}
        {campos.audiencia === "sucursal" ? (
          <Select
            label={t.sucursal}
            placeholder={t.elegi}
            options={opciones.sucursales}
            value={campos.sucursal}
            onChange={(event) => cambiar({ sucursal: event.target.value })}
            error={errores.sucursal}
            disabled={pendiente}
          />
        ) : null}
        {campos.audiencia === "personas" ? (
          <ElegirPersonas
            personas={opciones.personas}
            elegidas={elegidas}
            onCambio={(nuevas) => {
              setElegidas(nuevas);
              setErrores((previos) => ({ ...previos, personas: undefined }));
            }}
            error={errores.personas}
            disabled={pendiente}
          />
        ) : null}

        <div role="group" aria-labelledby={`${id}-adjuntos`} className="flex flex-col gap-2">
          <p id={`${id}-adjuntos`} className="label-accent">
            {t.adjuntos}
          </p>
          <p className="text-[12.5px] italic text-ink-soft">{formatCopy(t.adjuntosHint, { max: String(MAX_ADJUNTOS) })}</p>
          {actuales.length > 0 ? (
            <ul aria-label={t.adjuntosActuales} className="rounded-md border border-line-soft">
              {actuales.map((adjunto) => (
                <li key={adjunto.id} data-testid="adjunto-actual" className="flex items-center justify-between gap-3 border-b border-line-soft px-3 py-2 last:border-b-0">
                  <span className="text-[14px]">{adjunto.nombre}</span>
                  <span className="flex shrink-0 gap-3">
                    <button type="button" aria-label={`${copyComunicados.detalle.ver} ${adjunto.nombre}`} onClick={() => void ver(adjunto.id)} disabled={pendiente} className={enlace}>
                      {copyComunicados.detalle.ver}
                    </button>
                    <button
                      type="button"
                      aria-label={formatCopy(t.quitarLabel, { nombre: adjunto.nombre })}
                      onClick={() => {
                        setErrorArchivos(null);
                        setQuitados([...quitados, adjunto.id]);
                      }}
                      disabled={pendiente}
                      className={enlace}
                    >
                      {t.quitar}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {archivos.length > 0 ? (
            <ul aria-label={t.adjuntosNuevos} className="rounded-md border border-line-soft">
              {archivos.map((archivo, i) => (
                <li key={`${i}-${archivo.name}`} data-testid="archivo-elegido" className="flex items-center justify-between gap-3 border-b border-line-soft px-3 py-2 last:border-b-0">
                  <span className="min-w-0 text-[14px] [overflow-wrap:anywhere]">{archivo.name}</span>
                  <button
                    type="button"
                    aria-label={formatCopy(t.quitarLabel, { nombre: archivo.name })}
                    onClick={() => {
                      setErrorArchivos(null);
                      setArchivos(archivos.filter((_, j) => j !== i));
                    }}
                    disabled={pendiente}
                    className={enlace}
                  >
                    {t.quitar}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="relative">
            <input ref={input} type="file" multiple accept={ACCEPT} tabIndex={-1} className="sr-only" aria-label={t.adjuntosLabel} onChange={elegidos} />
            <Button variant="secondary" onClick={() => input.current?.click()} disabled={pendiente || archivos.length + actuales.length >= MAX_ADJUNTOS}>
              {t.adjuntar}
            </Button>
          </div>
          {errorArchivos ? (
            <p role="alert" className="text-[12.5px] italic text-accent-deep [overflow-wrap:anywhere]">
              {errorArchivos}
            </p>
          ) : null}
        </div>

        {error ? (
          <p role="alert" data-testid="error-comunicado" className="text-[14px] text-accent-deep [overflow-wrap:anywhere]">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Link href={GESTION_PATH} className={buttonClassName("secondary")}>
            {t.cancelar}
          </Link>
          <Button type="submit" disabled={pendiente}>
            {pendiente ? (archivos.length > 0 ? t.subiendo : t.enviando) : comunicado ? t.guardar : t.publicar}
          </Button>
        </div>
      </form>
      <Dialog
        open={confirmando}
        onClose={() => setConfirmando(false)}
        title={copyComunicadosAdmin.confirmarEdicion.title}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmando(false)}>
              {copyComunicadosAdmin.borrar.volver}
            </Button>
            <Button
              onClick={() => {
                setConfirmando(false);
                const datos = revisar();
                if (datos) enviar(datos);
              }}
            >
              {copyComunicadosAdmin.confirmarEdicion.confirmar}
            </Button>
          </>
        }
      >
        <p>{copyComunicadosAdmin.confirmarEdicion.body}</p>
      </Dialog>
    </Panel>
  );
}
