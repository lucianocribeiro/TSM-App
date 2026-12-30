import { KpiStrip } from "@/components/ui/KpiStrip";
import { Panel } from "@/components/ui/Panel";
import { contarEnLicenciaHoy } from "@/lib/ausencias/datos";
import { copy } from "@/lib/copy/es-AR";

const t = copy.legajos.kpiLicencia;

// The "En licencia" card of Legajos (PRD Fase 3 §3.10): people with an active
// account and an approved leave that covers today. Streamed apart from the
// list, like RecibosSinFirmar. The whole card is the link's click area.
export async function EnLicencia() {
  const valor = await contarEnLicenciaHoy();
  if (valor === null) {
    return (
      <Panel>
        <p role="alert" className="text-[12.5px] italic text-accent-deep" data-testid="kpi-licencia-fallo">
          {t.fallo}
        </p>
      </Panel>
    );
  }
  return (
    <KpiStrip
      label={t.label}
      className="relative max-w-[360px] hover:border-accent [&_a]:after:absolute [&_a]:after:inset-0"
      items={[{ key: "en-licencia", label: t.enLicencia, value: valor, link: { href: "/ausencias", label: t.ver } }]}
    />
  );
}

export function EnLicenciaCargando() {
  return (
    <Panel className="max-w-[360px]">
      <p role="status" className="text-[12.5px] italic text-ink-soft" data-testid="kpi-licencia-cargando">
        {t.cargando}
      </p>
    </Panel>
  );
}
