import { notFound } from "next/navigation";
import { z } from "zod";
import { requireActivo } from "@/lib/auth/require-role";
import { barrerAlEntrar, cargarMiLicencia } from "@/lib/licencias/datos";
import { createClient } from "@/lib/supabase/server";
import { LicenciaDetalleScreen } from "./LicenciaDetalleScreen";

type LicenciaPageProps = { params: Promise<{ id: string }> };

// One of the caller's own leaves. Someone else's, for an Admin too, gets the
// same 404 as one that does not exist.
export default async function LicenciaPage({ params }: LicenciaPageProps) {
  const yo = await requireActivo();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [licencia] = await Promise.all([cargarMiLicencia(supabase, yo.id, id), barrerAlEntrar(supabase, yo.id)]);
  if (licencia === "no-encontrada") notFound();
  return <LicenciaDetalleScreen licencia={licencia} />;
}
