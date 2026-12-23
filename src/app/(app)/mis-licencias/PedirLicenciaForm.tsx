"use client";

import { useEffect, useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { Select } from "@/components/ui/Select";
import { TextArea } from "@/components/ui/TextArea";
import { copyLicencias } from "@/lib/copy/licencias";
import { formatCopy } from "@/lib/copy/format";
import { subirComprobantes } from "@/lib/licencias/subida";
import { LICENCIA_TIPOS, MAX_COMPROBANTES, MAX_NOTA } from "@/lib/licencias/tipos";
import { validarArchivos, validarPedido, type PedidoCampos, type PedidoErrores } from "@/lib/licencias/validacion";
import { pedirLicencia } from "./actions";
import { ACCEPT, PASOS_SUBIDA } from "./subida-navegador";

const t = copyLicencias.formulario;
const e = copyLicencias.errors;
const OPCIONES = LICENCIA_TIPOS.map((tipo) => ({ value: tipo, label: copyLicencias.tipos[tipo] }));

type PedirLicenciaFormProps = {
  onVolver: () => void;
  // The leave exists; fallidos: how many of its files could not be attached.
  onPedida: (fallidos: number) => void;
};

// The leave is created first, then each file is uploaded and registered.
export function PedirLicenciaForm({ onVolver, onPedida }: PedirLicenciaFormProps) {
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
      const result = await pedirLicencia(pedido.data).catch(() => null);
      if (!result) {
        setError(e.pedirSinRespuesta);
        return;
      }
      if (!result.ok || !result.data) {
        if (!result.ok && result.fieldErrors) setErrores(result.fieldErrors);
        setError(result.ok ? e.pedirSinRespuesta : result.error);
        return;
      }
      setSubiendo(archivos.length > 0);
      onPedida(await subirComprobantes(PASOS_SUBIDA, result.data.id, archivos));
    });
  }

  return (
    <Panel className="max-w-[720px]">
      <form onSubmit={enviar} noValidate aria-labelledby="pedir-licencia-titulo" className="flex flex-col gap-[18px]">
        <h2 id="pedir-licencia-titulo" ref={titulo} tabIndex={-1} className="text-[24px] font-normal leading-[1.1] outline-none">
          {t.title}
        </h2>
        <Select label={t.tipo} options={OPCIONES} placeholder={t.tipoPlaceholder} value={campos.tipo} onChange={set("tipo")} error={errores.tipo} disabled={pendiente} />
        <div className="grid gap-[18px] sm:grid-cols-2">
          <Field label={t.desde} type="date" value={campos.desde} onChange={set("desde")} error={errores.desde} disabled={pendiente} />
          <Field label={t.hasta} type="date" value={campos.hasta} onChange={set("hasta")} error={errores.hasta} disabled={pendiente} />
        </div>
        <TextArea
          label={t.nota}
          hint={formatCopy(t.notaHint, { n: String(campos.nota.length), max: String(MAX_NOTA) })}
          maxLength={MAX_NOTA}
          value={campos.nota}
          onChange={set("nota")}
          error={errores.nota}
          disabled={pendiente}
        />
        <div role="group" aria-labelledby="pedir-licencia-archivos" className="flex flex-col gap-2">
          <p id="pedir-licencia-archivos" className="label-accent">
            {t.archivos}
          </p>
          <p className="text-[12.5px] italic text-ink-soft">{formatCopy(t.archivosHint, { max: String(MAX_COMPROBANTES) })}</p>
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
            {subiendo ? t.subiendo : pendiente ? t.enviando : t.enviar}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
