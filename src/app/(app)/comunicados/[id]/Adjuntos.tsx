import { Panel } from "@/components/ui/Panel";
import type { Adjunto } from "@/lib/comunicados/tipos";
import { copyComunicados } from "@/lib/copy/comunicados";
import { ListaAdjuntos } from "../ListaAdjuntos";

export function Adjuntos({ adjuntos }: { adjuntos: Adjunto[] }) {
  return (
    <Panel className="flex max-w-[860px] flex-col gap-3">
      <h2 className="text-[24px] font-normal leading-[1.1]">{copyComunicados.detalle.adjuntos}</h2>
      <ListaAdjuntos adjuntos={adjuntos} />
    </Panel>
  );
}
