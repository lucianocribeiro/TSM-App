import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { copyAusencias } from "@/lib/copy/ausencias";

export default function AusenciasLoading() {
  return (
    <>
      <PageHeader kicker={copyAusencias.kicker} title={copyAusencias.title} />
      <div className="px-[34px] pb-10 pt-[26px]">
        <Panel>
          <p role="status" className="text-ink-soft">
            {copyAusencias.loading}
          </p>
        </Panel>
      </div>
    </>
  );
}
