import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult } from "@/lib/action-result";
import { copyRecibos } from "@/lib/copy/recibos";
import { listarCuentas } from "@/lib/admin/cuentas";
import { nombreCompleto } from "@/lib/cuentas/listado";
import type { Database } from "@/lib/supabase/database.types";
import { leerPorTandas } from "@/lib/supabase/tandas";
import { nombreVisible } from "./carga-datos";
import { cuentasExcluidas } from "./exclusiones";
import { armarCuentasInclusion, type CuentaInclusion } from "./inclusion-vista";

// Which accounts receive payslips (CR-10, PRD Fase 2 RF-33), Admin only.
// Default: included. A row in recibo_exclusiones excludes an account; only
// recibo_inclusion_cambiar writes it (active Admin, refused for an account
// with any receipt). Reads with the Admin's session client (RLS: an active
// Admin reads every exclusion, receipt owner and legajo name).

type Client = SupabaseClient<Database>;
const e = copyRecibos.inclusion.errors;

const PAGINA = 1000;

// The owners of at least one receipt (any period, state or type), paged by
// id, one column. Null when a read fails.
async function duenosDeRecibos(client: Client): Promise<Set<string> | null> {
  const duenos = new Set<string>();
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await client.from("recibos").select("id, empleado_id").order("id", { ascending: true }).range(desde, desde + PAGINA - 1);
    if (error) return null;
    for (const fila of data ?? []) duenos.add(fila.empleado_id);
    if ((data ?? []).length < PAGINA) return duenos;
  }
}

// The screen's rows: every active account (Empleado and Admin), by surname,
// shown by the display rule (name, else email, else the fallback). Null
// when a read fails. The caller has passed the Admin guard.
export async function cargarInclusion(client: Client): Promise<CuentaInclusion[] | null> {
  const [perfiles, excluidas, duenos] = await Promise.all([
    client.from("profiles").select("id, role").in("role", ["empleado", "admin"]).eq("estado_cuenta", "activa"),
    cuentasExcluidas(client),
    duenosDeRecibos(client),
  ]);
  if (perfiles.error || !excluidas || !duenos) return null;
  const ids = (perfiles.data ?? []).map((perfil) => perfil.id);
  if (ids.length === 0) return [];
  const legajos = await leerPorTandas(ids, (tanda) => client.from("legajos").select("profile_id, nombres, apellido").in("profile_id", tanda));
  if (legajos.error) return null;
  const porPerfil = new Map((legajos.data ?? []).map((legajo) => [legajo.profile_id, legajo]));

  // Emails only for whoever has no name in the legajo.
  let emails = new Map<string, string>();
  if (ids.some((id) => !nombreCompleto(porPerfil.get(id)?.nombres ?? null, porPerfil.get(id)?.apellido ?? null))) {
    const cuentas = await listarCuentas();
    if (cuentas.ok) emails = new Map((cuentas.data ?? []).map((cuenta) => [cuenta.id, cuenta.email]));
    else console.error("[recibos-inclusion] account lookup failed; unnamed accounts shown with the fallback");
  }
  const cuentas = (perfiles.data ?? []).map((perfil) => ({
    id: perfil.id,
    rol: perfil.role,
    nombres: porPerfil.get(perfil.id)?.nombres ?? null,
    apellido: porPerfil.get(perfil.id)?.apellido ?? null,
    email: emails.get(perfil.id) || null,
  }));
  return armarCuentasInclusion(cuentas, excluidas, duenos, nombreVisible);
}

// ---------------------------------------------------------------------------
// The change
// ---------------------------------------------------------------------------
type ErrorFuncion = { hint?: string | null } | null;

// The recibo_inclusion_cambiar refusals (HINT) as es-AR copy.
export function mensajeDeInclusion(error: ErrorFuncion): string {
  switch (error?.hint) {
    case "cuenta_con_recibos":
      return e.cuentaConRecibos;
    case "cuenta_inexistente":
      return e.cuentaInexistente;
    default:
      return e.cambioFallo;
  }
}

export async function cambiarInclusion(client: Client, input: { cuentaId: string; incluir: boolean }): Promise<ActionResult<{ cambio: boolean }>> {
  const { data, error } = await client.rpc("recibo_inclusion_cambiar", { p_cuenta_id: input.cuentaId, p_incluir: input.incluir });
  if (error || typeof data !== "boolean") return { ok: false, error: mensajeDeInclusion(error) };
  return { ok: true, data: { cambio: data } };
}
