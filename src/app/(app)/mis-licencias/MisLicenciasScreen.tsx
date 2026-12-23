"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Banner } from "@/components/ui/Banner";
import { Button, buttonClassName } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { copyLicencias } from "@/lib/copy/licencias";
import { formatCopy } from "@/lib/copy/format";
import type { LicenciaResumen } from "@/lib/licencias/tipos";
import { textoComprobantes, textoDias, textoPedida, textoRango } from "@/lib/licencias/vista";
import { EstadoLicencia } from "./EstadoLicencia";
import { PedirLicenciaForm } from "./PedirLicenciaForm";

const t = copyLicencias;

// licencias: null when they could not be read.
export function MisLicenciasScreen({ licencias }: { licencias: LicenciaResumen[] | null }) {
  const router = useRouter();
  const [pidiendo, setPidiendo] = useState(false);
  // How many files of the last request could not be attached; null: no notice.
  const [fallidos, setFallidos] = useState<number | null>(null);

  if (pidiendo) {
    return (
      <>
        <PageHeader kicker={t.kicker} title={t.title} />
        <div className="px-[34px] pb-10 pt-[26px]">
          <PedirLicenciaForm
            onVolver={() => setPidiendo(false)}
            onPedida={(n) => {
              setFallidos(n);
              setPidiendo(false);
              router.refresh();
            }}
          />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        kicker={t.kicker}
        title={t.title}
        actions={
          <Button
            onClick={() => {
              setFallidos(null);
              setPidiendo(true);
            }}
          >
            {t.pedir}
          </Button>
        }
      />
      <div className="flex flex-col gap-4 px-[34px] pb-10 pt-[26px]">
        <p className="text-ink-soft">{t.intro}</p>
        {fallidos !== null ? (
          <div data-testid="aviso-licencias">
            <Banner tone={fallidos > 0 ? "attention" : "info"}>{textoPedida(fallidos)}</Banner>
          </div>
        ) : null}

        {licencias
          ?.filter((licencia) => licencia.estado === "comprobante_pedido")
          .map((licencia) => <AvisoComprobante key={licencia.id} licencia={licencia} />)}

        {licencias === null ? (
          <Panel>
            <p role="alert" className="text-accent-deep">
              {t.errors.listaFallo}
            </p>
          </Panel>
        ) : licencias.length === 0 ? (
          <Panel data-testid="mis-licencias-vacio">
            <p className="text-ink-soft">{t.vacio}</p>
          </Panel>
        ) : (
          <ul aria-label={t.lista.label} className="rounded-md border border-line bg-surface">
            {licencias.map((licencia) => (
              <FilaLicencia key={licencia.id} licencia={licencia} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function AvisoComprobante({ licencia }: { licencia: LicenciaResumen }) {
  return (
    <div data-testid="aviso-comprobante">
      <Banner
        tone="attention"
        actions={
          <Link href={`/mis-licencias/${licencia.id}`} className={buttonClassName()}>
            {t.aviso.adjuntar}
          </Link>
        }
      >
        <p className="font-semibold">{t.aviso.title}</p>
        <p className="tabular-nums">
          {t.tipos[licencia.tipo]}, {textoRango(licencia.desde, licencia.hasta)}
        </p>
        {licencia.motivoPedido ? (
          <p className="whitespace-pre-line break-words">{formatCopy(t.aviso.motivo, { motivo: licencia.motivoPedido })}</p>
        ) : null}
      </Banner>
    </div>
  );
}

function FilaLicencia({ licencia }: { licencia: LicenciaResumen }) {
  return (
    <li data-testid="mi-licencia" className="border-b border-line-soft last:border-b-0">
      <Link
        href={`/mis-licencias/${licencia.id}`}
        className="flex flex-col gap-2 px-[18px] py-[14px] text-ink no-underline transition-colors hover:bg-accent-soft sm:flex-row sm:items-center sm:justify-between"
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[15px]">{t.tipos[licencia.tipo]}</span>
          <span className="text-[14px] tabular-nums text-ink-soft">
            {textoRango(licencia.desde, licencia.hasta)} · {textoDias(licencia.desde, licencia.hasta)}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-[12.5px] text-ink-soft">{textoComprobantes(licencia.comprobantes)}</span>
          <EstadoLicencia estado={licencia.estado} />
        </span>
      </Link>
    </li>
  );
}
