"use client";

import Link from "next/link";
import { useState } from "react";
import { Banner } from "@/components/ui/Banner";
import { buttonClassName } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import type { LegajoActual } from "@/lib/aprobaciones/solicitudes";
import type { CatalogoItem } from "@/lib/configuracion/listas";
import { copy } from "@/lib/copy/es-AR";
import type { HistorialTipo } from "@/lib/documentos/historial";
import type { ResumenDocumento } from "@/lib/documentos/resumen";
import { grupoBloqueado } from "@/lib/legajo/bloqueo";
import { GRUPOS_EDITABLES, type GrupoEditable } from "@/lib/legajo/grupos";
import type { ActualLaboral, DatoLaboral, FormLaboral } from "@/lib/legajo/laborales";
import type { LicenciaLegajo } from "@/lib/licencias/admin/tipos";
import type { SolicitudActual } from "@/lib/legajo/mi-legajo";
import type { Database } from "@/lib/supabase/database.types";
import { DocumentosSection, type AccionesDocumentos } from "../../mi-legajo/DocumentosSection";
import { GrupoPanel } from "../../mi-legajo/GrupoPanel";
import {
  actualizarGrupoLegajo,
  descartarSubidaAdmin,
  eliminarDocumentoAdmin,
  obtenerUrlDocumentoAdmin,
  prepararSubidaAdmin,
  registrarDocumentoAdmin,
} from "../actions";
import { GrupoLaboralPanel } from "./GrupoLaboralPanel";
import { HistorialDocumentos } from "./HistorialDocumentos";
import { LicenciasSection } from "./LicenciasSection";

const t = copy.legajos;

type LegajoAdminScreenProps = {
  profileId: string;
  nombre: string | null;
  // The Admin's own legajo.
  propio: boolean;
  estadoCuenta: Database["public"]["Enums"]["cuenta_estado"];
  actual: LegajoActual;
  solicitud: SolicitudActual | null;
  laborales: DatoLaboral[];
  formLaboral: FormLaboral;
  actualLaboral: ActualLaboral | null;
  // The Configuración lists, for the group E dropdowns.
  items: CatalogoItem[];
  documentos: ResumenDocumento[];
  // Replaced versions, by type (Admin only).
  historial: HistorialTipo[];
  // Null: they could not be read.
  licencias: LicenciaLegajo[] | null;
};

export function LegajoAdminScreen({
  profileId,
  nombre,
  propio,
  estadoCuenta,
  actual,
  solicitud,
  laborales,
  formLaboral,
  actualLaboral,
  items,
  documentos,
  historial,
  licencias,
}: LegajoAdminScreenProps) {
  const [aviso, setAviso] = useState<string | null>(null);

  const pendiente = solicitud?.estado === "pendiente" ? solicitud : null;
  // Proposed values of the pending request, by field, shown under each value.
  const propuestos = new Map((pendiente?.items ?? []).map((item) => [item.campo, item.valorPropuesto]));

  // The actions, bound to this employee.
  const guardarGrupo = (input: { grupo: GrupoEditable; valores: Record<string, unknown> }) =>
    actualizarGrupoLegajo({ ...input, profileId });
  const accionesDocumentos: AccionesDocumentos = {
    preparar: (input) => prepararSubidaAdmin({ ...input, profileId }),
    registrar: (input) => registrarDocumentoAdmin({ ...input, profileId }),
    descartar: (input) => descartarSubidaAdmin({ ...input, profileId }),
    descargar: (input) => obtenerUrlDocumentoAdmin({ ...input, profileId }),
    eliminar: (input) => eliminarDocumentoAdmin({ ...input, profileId }),
  };

  return (
    <>
      <PageHeader
        kicker={t.detalle.kicker}
        title={nombre ?? t.sinNombre}
        actions={
          <>
            <Link href="/legajos" className={buttonClassName("secondary")}>
              {t.detalle.volver}
            </Link>
            <Link href={`/usuarios/${profileId}`} prefetch={false} className={buttonClassName("secondary")}>
              {t.detalle.verCuenta}
            </Link>
          </>
        }
      />
      <div className="flex flex-col gap-5 px-[34px] pb-10 pt-[26px]">
        <Banner>{propio ? t.detalle.propio : t.detalle.nota}</Banner>

        {estadoCuenta !== "activa" ? (
          <Banner>
            <span data-testid="banner-baja">{t.detalle.cuentaInactiva}</span>
          </Banner>
        ) : null}

        {pendiente ? (
          <Banner
            tone="attention"
            actions={
              <Link href={`/aprobaciones/solicitudes/${pendiente.id}`} className={buttonClassName("secondary")}>
                {t.detalle.revisarSolicitud}
              </Link>
            }
          >
            <span data-testid="banner-pendiente">{t.detalle.solicitudPendiente}</span>
          </Banner>
        ) : null}

        {aviso ? (
          <p role="status" className="text-[12.5px] italic text-ink-soft">
            {aviso}
          </p>
        ) : null}

        {GRUPOS_EDITABLES.map((grupo) => (
          <GrupoPanel
            key={grupo}
            grupo={grupo}
            actual={actual}
            propuestos={propuestos}
            bloqueado={grupoBloqueado(grupo, pendiente !== null)}
            esAdmin
            guardar={guardarGrupo}
            onGuardado={setAviso}
          />
        ))}

        <GrupoLaboralPanel
          profileId={profileId}
          laborales={laborales}
          inicial={formLaboral}
          actual={actualLaboral}
          items={items}
          onGuardado={setAviso}
        />

        <DocumentosSection
          documentos={documentos}
          acciones={accionesDocumentos}
          esAdmin
          eliminable="vigente"
          intro={t.documentos.intro}
          onAviso={setAviso}
        />

        <HistorialDocumentos historial={historial} descargar={accionesDocumentos.descargar} />

        <LicenciasSection profileId={profileId} licencias={licencias} propio={propio} activa={estadoCuenta === "activa"} />
      </div>
    </>
  );
}
