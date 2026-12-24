"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Panel";
import { copyLicencias } from "@/lib/copy/licencias";
import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import type { LicenciaLegajo } from "@/lib/licencias/admin/tipos";
import { etiquetaEstado, textoCargada } from "@/lib/licencias/admin/vista";
import type { Pedido } from "@/lib/licencias/validacion";
import { textoDias, textoRango } from "@/lib/licencias/vista";
import { cargarLicencia } from "../../aprobaciones/licencias/actions";
import { PASOS_SUBIDA_ADMIN } from "../../aprobaciones/licencias/subida-admin";
import { EstadoLicencia } from "../../mis-licencias/EstadoLicencia";
import { LicenciaForm } from "../../mis-licencias/LicenciaForm";

const t = copyLicenciasAdmin.legajo;
const TEXTOS = { ...copyLicenciasAdmin.formulario, sinRespuesta: copyLicenciasAdmin.errors.cargarSinRespuesta };

type LicenciasSectionProps = {
  profileId: string;
  // Null: they could not be read.
  licencias: LicenciaLegajo[] | null;
  // The Admin's own legajo: their leaves are asked for in Mis licencias.
  propio: boolean;
  activa: boolean;
};

// Every leave of this person, and the form to enter one on their behalf.
export function LicenciasSection({ profileId, licencias, propio, activa }: LicenciasSectionProps) {
  const router = useRouter();
  const [cargando, setCargando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  if (cargando) {
    return (
      <LicenciaForm
        textos={TEXTOS}
        crear={(pedido: Pedido) => cargarLicencia({ empleadoId: profileId, ...pedido })}
        pasos={PASOS_SUBIDA_ADMIN}
        onVolver={() => setCargando(false)}
        onCreada={(fallidos) => {
          setCargando(false);
          setAviso(textoCargada(fallidos));
          router.refresh();
        }}
      />
    );
  }

  return (
    <Panel data-testid="licencias-legajo" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[24px] font-normal leading-[1.1]">{t.title}</h2>
        {!propio && activa ? (
          <Button
            onClick={() => {
              setAviso(null);
              setCargando(true);
            }}
          >
            {t.cargar}
          </Button>
        ) : null}
      </div>
      {propio ? <p className="text-[14px] text-ink-soft">{t.propio}</p> : null}
      {aviso ? (
        <p role="status" data-testid="aviso-licencias" className="text-[14px] text-ink-soft">
          {aviso}
        </p>
      ) : null}
      {licencias === null ? (
        <p role="alert" className="text-accent-deep">
          {copyLicenciasAdmin.errors.listaFallo}
        </p>
      ) : licencias.length === 0 ? (
        <p className="text-ink-soft">{t.vacio}</p>
      ) : (
        <ul aria-label={t.lista}>
          {licencias.map((licencia) => (
            <li key={licencia.id} data-testid="licencia-legajo" className="border-b border-line-soft last:border-b-0">
              <Link
                href={`/aprobaciones/licencias/${licencia.id}`}
                prefetch={false}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-ink no-underline transition-colors hover:bg-accent-soft"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span>{copyLicencias.tipos[licencia.tipo]}</span>
                  <span className="text-[12.5px] tabular-nums text-ink-soft">
                    {textoRango(licencia.desde, licencia.hasta)} · {textoDias(licencia.desde, licencia.hasta)}
                  </span>
                </span>
                <EstadoLicencia estado={licencia.estado} etiqueta={etiquetaEstado(licencia.estado)} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
