"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Dialog } from "@/components/ui/Dialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Switch } from "@/components/ui/Switch";
import { formatCopy } from "@/lib/copy/format";
import { copyRecibos } from "@/lib/copy/recibos";
import { estadoSwitch, type CuentaInclusion } from "@/lib/recibos/inclusion-vista";
import { VistasConfiguracion } from "../VistasConfiguracion";
import { cambiarInclusionRecibos } from "./actions";

const t = copyRecibos.inclusion;

type Aviso = { texto: string; error: boolean };

// Configuración → Recibos de sueldo (CR-10, RF-33): one row per active
// account with its "Recibe recibo" switch. Including needs no confirmation;
// excluding asks first. An account with receipts keeps its switch on and
// disabled, with the reason. The switch shows the saved state: it moves only
// when the change is saved (so it "reverts" on any error), and the page is
// refreshed after every answer.
export function InclusionRecibosScreen({ cuentas, listaFallo }: { cuentas: CuentaInclusion[]; listaFallo: boolean }) {
  return (
    <>
      <PageHeader kicker={t.kicker} title={t.title} />
      <div className="flex flex-col gap-4 px-[34px] pb-10 pt-[26px]">
        <VistasConfiguracion actual="recibos" />
        <p className="text-ink-soft">{t.intro}</p>
        {listaFallo ? (
          <Panel>
            <p role="alert" className="text-accent-deep">
              {t.errors.listaFallo}
            </p>
          </Panel>
        ) : cuentas.length === 0 ? (
          <Panel>
            <p className="text-ink-soft">{t.tabla.vacio}</p>
          </Panel>
        ) : (
          <ul aria-label={t.tabla.label} className="rounded-md border border-line bg-surface">
            {cuentas.map((cuenta) => (
              <FilaInclusion key={cuenta.cuentaId} cuenta={cuenta} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function FilaInclusion({ cuenta }: { cuenta: CuentaInclusion }) {
  const router = useRouter();
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [pendiente, startTransition] = useTransition();
  const { bloqueado, motivo } = estadoSwitch(cuenta);
  const motivoId = `inclusion-motivo-${cuenta.cuentaId}`;

  function guardar(incluir: boolean) {
    setAviso(null);
    startTransition(async () => {
      const result = await cambiarInclusionRecibos({ cuentaId: cuenta.cuentaId, incluir });
      setConfirmando(false);
      if (!result.ok) setAviso({ texto: result.error, error: true });
      else if (result.data?.cambio === false) setAviso({ texto: t.avisos.sinCambio, error: false });
      else setAviso({ texto: formatCopy(incluir ? t.avisos.incluida : t.avisos.excluida, { nombre: cuenta.nombre }), error: false });
      router.refresh();
    });
  }

  return (
    <li
      aria-label={cuenta.nombre}
      data-testid="fila-inclusion"
      data-incluida={cuenta.incluida ? "true" : "false"}
      className="flex flex-col gap-2 border-b border-line-soft px-[18px] py-[14px] last:border-b-0 sm:flex-row sm:items-center sm:gap-5"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <p className="min-w-0 break-words text-[15px]">{cuenta.nombre}</p>
        <StatusBadge label={t.roles[cuenta.rol]} tone="secondary" className="shrink-0" />
      </div>
      <div className="flex min-w-0 flex-col gap-1 sm:items-end">
        <div className="flex items-center gap-3">
          <span className="text-[13px] text-ink-soft">{pendiente ? t.guardando : cuenta.incluida ? t.estados.incluida : t.estados.excluida}</span>
          <Switch
            checked={cuenta.incluida}
            label={formatCopy(t.switchDe, { nombre: cuenta.nombre })}
            disabled={bloqueado || pendiente}
            aria-describedby={motivo ? motivoId : undefined}
            onChange={(incluir) => (incluir ? guardar(true) : setConfirmando(true))}
          />
        </div>
        {motivo ? (
          <p id={motivoId} className="text-[12.5px] italic text-ink-soft" data-testid="inclusion-motivo">
            {motivo}
          </p>
        ) : null}
        {aviso ? (
          <p role={aviso.error ? "alert" : "status"} className={cx("text-[12.5px] italic", aviso.error ? "text-accent-deep" : "text-ink-soft")}>
            {aviso.texto}
          </p>
        ) : null}
      </div>
      <Dialog
        open={confirmando}
        onClose={() => (pendiente ? undefined : setConfirmando(false))}
        title={t.confirmarExcluir.title}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmando(false)} disabled={pendiente}>
              {copyRecibos.common.cancelar}
            </Button>
            <Button onClick={() => guardar(false)} disabled={pendiente}>
              {pendiente ? t.guardando : t.confirmarExcluir.confirmar}
            </Button>
          </>
        }
      >
        <p className="text-ink-soft" data-testid="confirmar-excluir">
          {formatCopy(t.confirmarExcluir.body, { nombre: cuenta.nombre })}
        </p>
      </Dialog>
    </li>
  );
}
