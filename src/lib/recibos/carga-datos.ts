import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listarCuentas } from "@/lib/admin/cuentas";
import { copyRecibos, type EstadoFilaRecibo } from "@/lib/copy/recibos";
import { nombreCompleto, normalizarBusqueda } from "@/lib/cuentas/listado";
import type { Database } from "@/lib/supabase/database.types";
import { ordenTipo, tiposDisponibles, type TipoRecibo } from "./tipo-recibo";

// Reads of the Carga de recibos screen (F2-04, RF-05, RF-06), with the
// Admin's session (RLS). Rows: every active account, Empleado or Admin
// (CR-8, D4), by surname, each with its receipts of the period (one line per
// existing receipt, in type order) and the types still free for "Agregar
// recibo". An account without a DNI in its legajo gets no upload (D4). Never
// a raw id on screen: the name, else the email, else the fallback copy
// (RF-21).

type Client = SupabaseClient<Database>;
type PeriodoEstado = Database["public"]["Enums"]["recibo_periodo_estado"];

export type PeriodoVista = { id: string; anio: number; mes: number; estado: PeriodoEstado };
// One existing receipt. conFirma: it is signed now, or was signed before a
// replacement (signature evidence exists): Quitar is refused (D2).
export type ReciboCarga = { tipo: TipoRecibo; estado: Exclude<EstadoFilaRecibo, "sin_recibo">; reciboId: string; conFirma: boolean };
export type FilaCarga = {
  empleadoId: string;
  nombre: string;
  // No DNI in the legajo: no upload controls (D4).
  sinDni: boolean;
  recibos: ReciboCarga[];
  // The types not used yet in the period, in display order (Sueldo first).
  disponibles: TipoRecibo[];
};

// Newest first.
export async function listarPeriodos(client: Client): Promise<PeriodoVista[] | null> {
  const { data, error } = await client
    .from("recibo_periodos")
    .select("id, anio, mes, estado")
    .order("anio", { ascending: false })
    .order("mes", { ascending: false });
  return error ? null : (data ?? []);
}

type Persona = { id: string; nombres: string | null; apellido: string | null; email: string | null };

// By surname, then first names, then the shown name (es-AR, accents ignored).
export function ordenarPersonas<T extends Persona>(personas: readonly T[]): T[] {
  const clave = (p: Persona) =>
    [p.apellido, p.nombres, p.email].map((parte) => normalizarBusqueda(parte ?? "") || "￿");
  return [...personas].sort((a, b) => {
    const [ka, kb] = [clave(a), clave(b)];
    for (let i = 0; i < ka.length; i++) {
      const orden = ka[i].localeCompare(kb[i], "es-AR");
      if (orden !== 0) return orden;
    }
    return 0;
  });
}

export function nombreVisible(p: Persona): string {
  return nombreCompleto(p.nombres, p.apellido) ?? (p.email?.trim() || copyRecibos.usuarioNoDisponible);
}

type ReciboLeido = { id: string; empleado_id: string; estado: Database["public"]["Enums"]["recibo_estado"]; tipo: TipoRecibo };
type PersonaCarga = Persona & { conDni: boolean };

// Pure: the rows for people already ordered. conEvidencia: the receipts with
// any signature evidence.
export function armarFilasCarga(
  personas: readonly PersonaCarga[],
  recibos: readonly ReciboLeido[],
  conEvidencia: ReadonlySet<string> = new Set(),
): FilaCarga[] {
  return personas.map((persona) => {
    const propios = recibos
      .filter((recibo) => recibo.empleado_id === persona.id)
      .sort((a, b) => ordenTipo(a.tipo) - ordenTipo(b.tipo))
      .map(
        (recibo): ReciboCarga => ({
          tipo: recibo.tipo,
          estado: recibo.estado === "firmado" ? "firmado" : "cargado",
          reciboId: recibo.id,
          conFirma: recibo.estado === "firmado" || conEvidencia.has(recibo.id),
        }),
      );
    return {
      empleadoId: persona.id,
      nombre: nombreVisible(persona),
      sinDni: !persona.conDni,
      recibos: propios,
      disponibles: tiposDisponibles(propios.map((recibo) => recibo.tipo)),
    };
  });
}

export async function filasDelPeriodo(client: Client, periodo: { id: string }): Promise<FilaCarga[] | null> {
  const [perfiles, recibos] = await Promise.all([
    client.from("profiles").select("id").in("role", ["empleado", "admin"]).eq("estado_cuenta", "activa"),
    client.from("recibos").select("id, empleado_id, estado, tipo").eq("periodo_id", periodo.id),
  ]);
  if (perfiles.error || recibos.error) return null;
  const ids = (perfiles.data ?? []).map((perfil) => perfil.id);
  if (ids.length === 0) return [];

  // The period's signature evidence, filtered by period in the query itself.
  const [legajos, evidencias] = await Promise.all([
    client.from("legajos").select("profile_id, nombres, apellido, dni").in("profile_id", ids),
    client
      .from("recibo_firmas")
      .select("recibo_id, recibos!recibo_firmas_recibo_fkey!inner(periodo_id)")
      .eq("recibos.periodo_id", periodo.id),
  ]);
  if (legajos.error || evidencias.error) return null;
  const porPerfil = new Map((legajos.data ?? []).map((legajo) => [legajo.profile_id, legajo]));

  // Emails only for whoever has no name in the legajo.
  let emails = new Map<string, string>();
  if (ids.some((id) => !nombreCompleto(porPerfil.get(id)?.nombres ?? null, porPerfil.get(id)?.apellido ?? null))) {
    const cuentas = await listarCuentas();
    if (cuentas.ok) emails = new Map((cuentas.data ?? []).map((cuenta) => [cuenta.id, cuenta.email]));
    else console.error("[recibos] account lookup failed; unnamed accounts shown with the fallback");
  }

  const personas = ids.map((id) => ({
    id,
    nombres: porPerfil.get(id)?.nombres ?? null,
    apellido: porPerfil.get(id)?.apellido ?? null,
    email: emails.get(id) || null,
    conDni: Boolean(porPerfil.get(id)?.dni),
  }));
  const conEvidencia = new Set((evidencias.data ?? []).map((evidencia) => evidencia.recibo_id));
  return armarFilasCarga(ordenarPersonas(personas), recibos.data ?? [], conEvidencia);
}
