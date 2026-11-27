import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

// CR-10: the accounts excluded from payslips (a row in recibo_exclusiones),
// read with the caller's session. No account module, so the ZIP route and
// the other receipt readers can use it. Every receipt list of accounts
// leaves them out (Carga, Estado de firmas, the Legajos card, the ZIP, the
// upload eligibility). Null when the read fails.
export async function cuentasExcluidas(client: SupabaseClient<Database>): Promise<Set<string> | null> {
  const { data, error } = await client.from("recibo_exclusiones").select("cuenta_id");
  if (error) return null;
  return new Set((data ?? []).map((fila) => fila.cuenta_id));
}

// Whether one account is excluded (its own row, readable by the account
// itself and by an Admin). Null when the read fails.
export async function cuentaExcluida(client: SupabaseClient<Database>, cuentaId: string): Promise<boolean | null> {
  const { data, error } = await client.from("recibo_exclusiones").select("cuenta_id").eq("cuenta_id", cuentaId).maybeSingle();
  if (error) return null;
  return data !== null;
}
