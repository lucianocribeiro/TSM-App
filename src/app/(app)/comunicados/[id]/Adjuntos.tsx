"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Panel";
import type { Adjunto } from "@/lib/comunicados/tipos";
import { nombreAdjunto } from "@/lib/comunicados/vista";
import { copyComunicados } from "@/lib/copy/comunicados";
import { formatCopy } from "@/lib/copy/format";
import { abrirEnPestana } from "@/lib/recibos/pestana";
import { verAdjuntoComunicado } from "../actions";

const t = copyComunicados;

export function Adjuntos({ adjuntos }: { adjuntos: Adjunto[] }) {
  const [error, setError] = useState<string | null>(null);

  async function ver(adjuntoId: string) {
    setError(null);
    setError(await abrirEnPestana(() => verAdjuntoComunicado({ adjuntoId }), t.errors.verFallo));
  }

  return (
    <Panel className="flex max-w-[860px] flex-col gap-3">
      <h2 className="text-[24px] font-normal leading-[1.1]">{t.detalle.adjuntos}</h2>
      <ul>
        {adjuntos.map(({ id, formato }, i) => (
          <li key={id} data-testid="adjunto" className="flex items-center justify-between gap-3 border-b border-line-soft py-2 last:border-b-0">
            <span>{nombreAdjunto(i, formato)}</span>
            <Button variant="secondary" aria-label={formatCopy(t.detalle.verLabel, { n: String(i + 1) })} onClick={() => void ver(id)}>
              {t.detalle.ver}
            </Button>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="text-[14px] text-accent-deep">
          {error}
        </p>
      ) : null}
    </Panel>
  );
}
