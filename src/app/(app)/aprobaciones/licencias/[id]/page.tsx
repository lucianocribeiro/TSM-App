import { notFound } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/require-role";
import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import { cargarLicenciaAdmin } from "@/lib/licencias/admin/datos";
import { barrerAlAbrir } from "@/lib/licencias/admin/limpieza";
import { createClient } from "@/lib/supabase/server";
import { DetalleNoDisponible } from "../../DetalleEncabezado";
import { LicenciaAdminScreen } from "./LicenciaAdminScreen";

type LicenciaPageProps = { params: Promise<{ id: string }> };

// One leave of any account, in any state (F3-05): decided here while it is
// open, read only once closed or when it is the Admin's own.
export default async function LicenciaAdminPage({ params }: LicenciaPageProps) {
  const admin = await requireRole("admin");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const licencia = await cargarLicenciaAdmin(supabase, admin.id, id);
  if (licencia === "no-encontrada") return <DetalleNoDisponible mensaje={copyLicenciasAdmin.errors.noEncontrada} />;
  if (!licencia) return <DetalleNoDisponible mensaje={copyLicenciasAdmin.errors.detalleFallo} />;
  // Their own files are swept in Mis licencias.
  if (!licencia.propia) await barrerAlAbrir(supabase, { empleadoId: licencia.empleado.profileId, licenciaId: licencia.id });
  return <LicenciaAdminScreen licencia={licencia} />;
}
