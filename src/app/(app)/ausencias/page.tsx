import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { requireRole } from "@/lib/auth/require-role";
import { cargarAusencias } from "@/lib/ausencias/datos";
import type { ParametrosUrl } from "@/lib/ausencias/filtros";
import { copyAusencias } from "@/lib/copy/ausencias";
import { AusenciasScreen } from "./AusenciasScreen";

// The monthly calendar of approved leaves (PRD Fase 3 §3.10). Admin only and
// read only; the month and the filters come from the URL.
export default async function AusenciasPage({ searchParams }: { searchParams: Promise<ParametrosUrl> }) {
  await requireRole("admin");
  const datos = await cargarAusencias(await searchParams);
  return (
    <>
      <PageHeader kicker={copyAusencias.kicker} title={copyAusencias.title} />
      <div className="flex flex-col gap-4 px-[34px] pb-10 pt-[26px]">
        {datos ? (
          <AusenciasScreen {...datos} />
        ) : (
          <Panel>
            <p role="alert" className="text-accent-deep">
              {copyAusencias.fallo}
            </p>
          </Panel>
        )}
      </div>
    </>
  );
}
