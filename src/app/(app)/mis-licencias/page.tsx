import { requireActivo } from "@/lib/auth/require-role";
import { barrerAlEntrar, listarMisLicencias } from "@/lib/licencias/datos";
import { createClient } from "@/lib/supabase/server";
import { MisLicenciasScreen } from "./MisLicenciasScreen";

// Mis licencias (F3-04): the caller's own leaves, latest first, and the
// request form. Any active account, only as the owner.
export default async function MisLicenciasPage() {
  const yo = await requireActivo();
  const supabase = await createClient();
  const [licencias] = await Promise.all([listarMisLicencias(supabase, yo.id), barrerAlEntrar(supabase, yo.id)]);
  return <MisLicenciasScreen licencias={licencias} />;
}
