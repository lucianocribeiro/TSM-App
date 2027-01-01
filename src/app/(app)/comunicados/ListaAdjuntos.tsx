"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { Adjunto } from "@/lib/comunicados/tipos";
import { copyComunicados } from "@/lib/copy/comunicados";
import { formatCopy } from "@/lib/copy/format";
import { abrirEnPestana } from "@/lib/recibos/pestana";
import { verAdjuntoComunicado } from "./actions";

const t = copyComunicados;

// Each attachment's name, as text, with «Ver» beside it. compacta: inside a
// row of the management list.
export function ListaAdjuntos({ adjuntos, compacta = false }: { adjuntos: Adjunto[]; compacta?: boolean }) {
  const [error, setError] = useState<string | null>(null);

  async function ver(adjuntoId: string) {
    setError(null);
    setError(await abrirEnPestana(() => verAdjuntoComunicado({ adjuntoId }), t.errors.verFallo));
  }

  return (
    <>
      <ul aria-label={t.detalle.adjuntos} className={compacta ? "flex flex-col gap-1 text-[13px]" : undefined}>
        {adjuntos.map(({ id, nombre }) => {
          const label = formatCopy(t.detalle.verLabel, { nombre });
          return (
            <li
              key={id}
              data-testid="adjunto"
              className={compacta ? "flex items-baseline gap-2" : "flex items-center justify-between gap-3 border-b border-line-soft py-2 last:border-b-0"}
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{nombre}</span>
              {compacta ? (
                <button type="button" aria-label={label} onClick={() => void ver(id)} className="shrink-0 cursor-pointer text-accent-deep underline">
                  {t.detalle.ver}
                </button>
              ) : (
                <Button variant="secondary" className="shrink-0" aria-label={label} onClick={() => void ver(id)}>
                  {t.detalle.ver}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {error ? (
        <p role="alert" className="text-[14px] text-accent-deep">
          {error}
        </p>
      ) : null}
    </>
  );
}
