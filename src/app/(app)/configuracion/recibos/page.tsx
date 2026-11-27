import { requireRole } from "@/lib/auth/require-role";
import { cargarInclusion } from "@/lib/recibos/inclusion";
import { createClient } from "@/lib/supabase/server";
import { InclusionRecibosScreen } from "./InclusionRecibosScreen";

// Configuración → Recibos de sueldo (CR-10, PRD Fase 2 RF-33): which active
// accounts receive payslips. Admin only: the Configuración layout and this
// page guard before reading anything, and the action checks again.
export default async function ConfiguracionRecibosPage() {
  await requireRole("admin");
  const cuentas = await cargarInclusion(await createClient());
  return <InclusionRecibosScreen cuentas={cuentas ?? []} listaFallo={cuentas === null} />;
}
