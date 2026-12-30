import { Suspense } from "react";
import { requireRole } from "@/lib/auth/require-role";
import { cargarListadoLegajos } from "@/lib/legajo/admin-legajos";
import { EnLicencia, EnLicenciaCargando } from "./EnLicencia";
import { LegajosScreen } from "./LegajosScreen";
import { RecibosSinFirmar, RecibosSinFirmarCargando } from "./RecibosSinFirmar";

// Legajos (PRD US-4, US-8). Admin only: the page guards itself before reading
// any legajo, and every action checks the role again. The cards "Recibos sin
// firmar" (PRD Fase 2 RF-22) and "En licencia" (F3-06) stream in on their own.
export default async function LegajosPage() {
  await requireRole("admin");
  const listado = await cargarListadoLegajos();
  return (
    <LegajosScreen
      legajos={listado?.legajos ?? []}
      items={listado?.items ?? []}
      listaFallo={listado === null}
      kpi={
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),360px))]">
          <Suspense fallback={<RecibosSinFirmarCargando />}>
            <RecibosSinFirmar />
          </Suspense>
          <Suspense fallback={<EnLicenciaCargando />}>
            <EnLicencia />
          </Suspense>
        </div>
      }
    />
  );
}
