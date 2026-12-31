"use client";

import { useId, useState } from "react";
import { Field } from "@/components/ui/Field";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { Persona } from "@/lib/comunicados/admin/tipos";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { formatCopy } from "@/lib/copy/format";
import { normalizarBusqueda } from "@/lib/cuentas/listado";

const t = copyComunicadosAdmin.formulario;
const MAX_RESULTADOS = 8;
const FILA = "flex items-center justify-between gap-3 border-b border-line-soft px-3 py-2 last:border-b-0";
const enlace = "shrink-0 cursor-pointer text-[12.5px] text-accent-deep underline disabled:cursor-default disabled:opacity-45";

type ElegirPersonasProps = {
  // The active accounts to choose from.
  personas: readonly Persona[];
  elegidas: readonly Persona[];
  onCambio: (elegidas: Persona[]) => void;
  error?: string;
  disabled: boolean;
};

export function ElegirPersonas({ personas, elegidas, onCambio, error, disabled }: ElegirPersonasProps) {
  const id = useId();
  const [busqueda, setBusqueda] = useState("");
  const termino = normalizarBusqueda(busqueda);
  const libres = personas.filter((persona) => !elegidas.some((elegida) => elegida.id === persona.id));
  const encontradas = termino ? libres.filter((persona) => normalizarBusqueda(persona.nombre).includes(termino)) : [];

  return (
    <div role="group" aria-label={t.personas} aria-describedby={error ? `${id}-error` : undefined} className="flex flex-col gap-3">
      <Field
        label={t.buscar}
        type="search"
        autoComplete="off"
        value={busqueda}
        onChange={(event) => setBusqueda(event.target.value)}
        // Enter would publish.
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
        disabled={disabled}
      />
      <p role="status" className="text-[12.5px] italic text-ink-soft">
        {!termino ? t.buscarHint : encontradas.length === 0 ? t.sinResultados : encontradas.length > MAX_RESULTADOS ? t.masResultados : null}
      </p>
      {encontradas.length > 0 ? (
        <ul aria-label={t.resultados} className="rounded-md border border-line-soft">
          {encontradas.slice(0, MAX_RESULTADOS).map((persona) => (
            <li key={persona.id} data-testid="persona-encontrada" className={FILA}>
              <Nombre persona={persona} />
              <button
                type="button"
                aria-label={formatCopy(t.agregarLabel, { nombre: persona.nombre })}
                onClick={() => {
                  onCambio([...elegidas, persona]);
                  setBusqueda("");
                }}
                disabled={disabled}
                className={enlace}
              >
                {t.agregar}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {elegidas.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p id={`${id}-elegidas`} className="label-accent">
            {t.elegidas}
          </p>
          <ul aria-labelledby={`${id}-elegidas`} className="rounded-md border border-line-soft">
            {elegidas.map((persona) => (
              <li key={persona.id} data-testid="persona-elegida" className={FILA}>
                <Nombre persona={persona} />
                <button
                  type="button"
                  aria-label={formatCopy(t.quitarLabel, { nombre: persona.nombre })}
                  onClick={() => onCambio(elegidas.filter((elegida) => elegida.id !== persona.id))}
                  disabled={disabled}
                  className={enlace}
                >
                  {t.quitar}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-[12.5px] italic text-accent-deep">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// The número de legajo tells apart two people with the same name.
function Nombre({ persona }: { persona: Persona }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
      <span className="[overflow-wrap:anywhere]">{persona.nombre}</span>
      {persona.numeroLegajo ? <span className="text-[12.5px] text-ink-soft">{formatCopy(t.numeroLegajo, { n: persona.numeroLegajo })}</span> : null}
      {persona.activa ? null : <StatusBadge label={t.desactivada} tone="secondary" />}
    </span>
  );
}
