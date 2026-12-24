"use client";

import { useEffect, useId, useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { Select } from "@/components/ui/Select";
import { TextArea } from "@/components/ui/TextArea";
import { copyLicencias } from "@/lib/copy/licencias";
import type { ActionResult } from "@/lib/action-result";
import { formatCopy } from "@/lib/copy/format";
import { ACCEPT } from "@/lib/licencias/navegador";
import { subirComprobantes, type SubidaPasos } from "@/lib/licencias/subida";
import { LICENCIA_TIPOS, MAX_COMPROBANTES, MAX_NOTA } from "@/lib/licencias/tipos";
import { validarArchivos, validarPedido, type Pedido, type PedidoCampos, type PedidoErrores } from "@/lib/licencias/validacion";

const t = copyLicencias.formulario;
const OPCIONES = LICENCIA_TIPOS.map((tipo) => ({ value: tipo, label: copyLicencias.tipos[tipo] }));

type LicenciaFormProps = {
  textos: { title: string; nota: string; archivosHint: string; enviar: string; sinRespuesta: string };
  // Creates the leave and gives its id.
  crear: (pedido: Pedido) => Promise<ActionResult<{ id: string }>>;
  pasos: SubidaPasos;
  onVolver: () => void;
  // The leave exists; fallidos: how many of its files could not be attached.
  onCreada: (fallidos: number) => void;
};

// The form of a leave: the owner's request, and the one an Admin enters. The
// leave is created first, then each file is uploaded and registered.
export function LicenciaForm({ textos, crear, pasos, onVolver, onCreada }: LicenciaFormProps) {
  const id = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [campos, setCampos] = useState<PedidoCampos>({ tipo: "", desde: "", hasta: "", nota: "" });
  const [archivos, setArchivos] = useState<File[]>([]);
  const [errores, setErrores] = useState<PedidoErrores>({});
  const [errorArchivos, setErrorArchivos] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [pendiente, startTransition] = useTransition();

  // The form replaces the list: take the focus with it.
  useEffect(() => titulo.current?.focus(), []);

  const set = (campo: keyof PedidoCampos) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { value } = event.target;
    setCampos((previos) => ({ ...previos, [campo]: value }));
    setErrores((previos) => ({ ...previos, [campo]: undefined }));
  };

  function elegidos(event: ChangeEvent<HTMLInputElement>) {
    const nuevos = [...archivos, ...Array.from(event.target.files ?? [])];
    event.target.value = "";
    const problema = validarArchivos(nuevos);
    setErrorArchivos(problema);
    if (!problema) setArchivos(nuevos);
  }

  function enviar(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const pedido = validarPedido(campos);
    if (!pedido.ok) {
      setErrores(pedido.errores);
      return;
    }
    startTransition(async () => {
      const result = await crear(pedido.data).catch(() => null);
      if (!result) {
        setError(textos.sinRespuesta);
        return;
      }
      if (!result.ok || !result.data) {
        if (!result.ok && result.fieldErrors) setErrores(result.fieldErrors);
        setError(result.ok ? textos.sinRespuesta : result.error);
        return;
      }
      setSubiendo(archivos.length > 0);
      onCreada(await subirComprobantes(pasos, result.data.id, archivos));
    });
  }

  return (
    <Panel className="max-w-[720px]">
      <form onSubmit={enviar} noValidate aria-labelledby={`${id}-titulo`} className="flex flex-col gap-[18px]">
        <h2 id={`${id}-titulo`} ref={titulo} tabIndex={-1} className="text-[24px] font-normal leading-[1.1] outline-none">
          {textos.title}
        </h2>
        <Select label={t.tipo} options={OPCIONES} placeholder={t.tipoPlaceholder} value={campos.tipo} onChange={set("tipo")} error={errores.tipo} disabled={pendiente} />
        <div className="grid gap-[18px] sm:grid-cols-2">
          <Field label={t.desde} type="date" value={campos.desde} onChange={set("desde")} error={errores.desde} disabled={pendiente} />
          <Field label={t.hasta} type="date" value={campos.hasta} onChange={set("hasta")} error={errores.hasta} disabled={pendiente} />
        </div>
        <TextArea
          label={textos.nota}
          hint={formatCopy(t.notaHint, { n: String(campos.nota.length), max: String(MAX_NOTA) })}
          maxLength={MAX_NOTA}
          value={campos.nota}
          onChange={set("nota")}
          error={errores.nota}
          disabled={pendiente}
        />
        <div role="group" aria-labelledby={`${id}-archivos`} className="flex flex-col gap-2">
          <p id={`${id}-archivos`} className="label-accent">
            {t.archivos}
          </p>
          <p className="text-[12.5px] italic text-ink-soft">{formatCopy(textos.archivosHint, { max: String(MAX_COMPROBANTES) })}</p>
          {archivos.length > 0 ? (
            <ul className="rounded-md border border-line-soft">
              {archivos.map((archivo, i) => (
                <li
                  key={`${i}-${archivo.name}`}
                  data-testid="archivo-elegido"
                  className="flex items-center justify-between gap-3 border-b border-line-soft px-3 py-2 last:border-b-0"
                >
                  <span className="min-w-0 break-words text-[14px]">{archivo.name}</span>
                  <button
                    type="button"
                    aria-label={formatCopy(t.quitarLabel, { archivo: archivo.name })}
                    onClick={() => {
                      setErrorArchivos(null);
                      setArchivos(archivos.filter((_, j) => j !== i));
                    }}
                    disabled={pendiente}
                    className="shrink-0 cursor-pointer text-[12.5px] text-accent-deep underline disabled:cursor-default disabled:opacity-45"
                  >
                    {t.quitar}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="relative">
            <input ref={input} type="file" multiple accept={ACCEPT} tabIndex={-1} className="sr-only" aria-label={t.archivosLabel} onChange={elegidos} />
            <Button variant="secondary" onClick={() => input.current?.click()} disabled={pendiente || archivos.length >= MAX_COMPROBANTES}>
              {t.agregar}
            </Button>
          </div>
          {errorArchivos ? (
            <p role="alert" className="break-words text-[12.5px] italic text-accent-deep">
              {errorArchivos}
            </p>
          ) : null}
        </div>
        {error ? (
          <p role="alert" data-testid="error-pedido" className="text-[14px] text-accent-deep">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onVolver} disabled={pendiente}>
            {t.cancelar}
          </Button>
          <Button type="submit" disabled={pendiente}>
            {subiendo ? t.subiendo : pendiente ? t.enviando : textos.enviar}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
