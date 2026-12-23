import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { barrerComprobantes } from "./limpieza";
import type { LicenciaDetalle, LicenciaEstado, LicenciaResumen } from "./tipos";

// The reads of Mis licencias, with the caller's session. An Admin's RLS
// reaches every leave, so each query also filters by the owner (PRD Fase 3
// §3.7). Proofs and history are read through the leave.

type Client = SupabaseClient<Database>;
type LineaHistorial = { estado_nuevo: LicenciaEstado; comentario: string | null; creado_en: string };

// The reason of the latest request for a proof, only while it is open.
function motivoVigente(estado: LicenciaEstado, historial: readonly LineaHistorial[]): string | null {
  if (estado !== "comprobante_pedido") return null;
  const pedidos = historial.filter((linea) => linea.estado_nuevo === "comprobante_pedido");
  return pedidos.sort((a, b) => b.creado_en.localeCompare(a.creado_en))[0]?.comentario ?? null;
}

// Latest first by start date. Null when the read fails.
export async function listarMisLicencias(client: Client, yo: string): Promise<LicenciaResumen[] | null> {
  const { data, error } = await client
    .from("licencias")
    .select("id, tipo, desde, hasta, estado, licencia_comprobantes(id), licencia_historial(estado_nuevo, comentario, creado_en)")
    .eq("empleado_id", yo)
    .order("desde", { ascending: false })
    .order("creada_en", { ascending: false });
  if (error || !data) return null;
  return data.map((fila) => ({
    id: fila.id,
    tipo: fila.tipo,
    desde: fila.desde,
    hasta: fila.hasta,
    estado: fila.estado,
    comprobantes: fila.licencia_comprobantes.length,
    motivoPedido: motivoVigente(fila.estado, fila.licencia_historial),
  }));
}

// One leave of the caller's. Someone else's and an unknown one are the same.
export async function cargarMiLicencia(client: Client, yo: string, id: string): Promise<LicenciaDetalle | "no-encontrada" | null> {
  const { data, error } = await client
    .from("licencias")
    .select(
      "id, tipo, desde, hasta, estado, nota, cargada_por_admin_id, licencia_comprobantes(id, subido_en), licencia_historial(id, estado_nuevo, comentario, creado_en)",
    )
    .eq("id", id)
    .eq("empleado_id", yo)
    .order("subido_en", { referencedTable: "licencia_comprobantes" })
    .order("creado_en", { referencedTable: "licencia_historial" })
    .maybeSingle();
  if (error) return null;
  if (!data) return "no-encontrada";
  return {
    id: data.id,
    tipo: data.tipo,
    desde: data.desde,
    hasta: data.hasta,
    estado: data.estado,
    nota: data.nota,
    cargadaPorAdmin: data.cargada_por_admin_id !== null,
    motivoPedido: motivoVigente(data.estado, data.licencia_historial),
    comprobantes: data.licencia_comprobantes.map(({ id }) => ({ id })),
    historial: data.licencia_historial.map((linea) => ({
      id: linea.id,
      estado: linea.estado_nuevo,
      motivo: linea.comentario,
      creadoEn: linea.creado_en,
    })),
  };
}

// The sweep when a page opens. A failure is noted (no paths or ids) and
// never stops the page.
export async function barrerAlEntrar(client: Client, yo: string): Promise<void> {
  const barrido = await barrerComprobantes(client, yo);
  if (!barrido.ok) console.error("[mis-licencias] licencias cleanup failed: sweep");
}
