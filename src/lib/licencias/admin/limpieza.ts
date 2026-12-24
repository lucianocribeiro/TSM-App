import type { SupabaseClient } from "@supabase/supabase-js";
import { seleccionarHuerfanos, UMBRAL_HUERFANO_MS } from "@/lib/documentos/limpieza";
import type { Database } from "@/lib/supabase/database.types";
import type { BarridoResultado } from "../limpieza";
import { LICENCIAS_BUCKET } from "../tipos";

// The sweep of one leave of someone else's, with the Admin's own session:
// what has no proof row and is older than 15 minutes. An Admin lists every
// file of the folder; the storage policy removes only the unregistered ones
// this same Admin uploaded and leaves the rest alone, without an error.
export async function barrerComprobantesAdmin(
  client: SupabaseClient<Database>,
  { empleadoId, licenciaId }: { empleadoId: string; licenciaId: string },
  now: Date = new Date(),
): Promise<BarridoResultado> {
  try {
    const bucket = client.storage.from(LICENCIAS_BUCKET);
    const carpeta = `${empleadoId}/${licenciaId}`;
    const [listado, filas] = await Promise.all([
      bucket.list(carpeta, { limit: 1000 }),
      client.from("licencia_comprobantes").select("archivo_path").eq("licencia_id", licenciaId),
    ]);
    if (listado.error || filas.error) return { ok: false };
    const objetos = (listado.data ?? [])
      .filter((entrada) => entrada.id !== null)
      .map((entrada) => ({ path: `${carpeta}/${entrada.name}`, creadoEn: entrada.created_at ?? null }));
    const registrados = new Set((filas.data ?? []).map((fila) => fila.archivo_path));
    const huerfanos = seleccionarHuerfanos(objetos, registrados, empleadoId, now, UMBRAL_HUERFANO_MS);
    if (huerfanos.length === 0) return { ok: true, eliminados: 0 };
    const { data, error } = await bucket.remove(huerfanos);
    return error ? { ok: false } : { ok: true, eliminados: data?.length ?? 0 };
  } catch {
    return { ok: false };
  }
}

// When the detail opens. A failure is noted (no paths or ids) and never
// stops the page.
export async function barrerAlAbrir(client: SupabaseClient<Database>, licencia: { empleadoId: string; licenciaId: string }): Promise<void> {
  const barrido = await barrerComprobantesAdmin(client, licencia);
  if (!barrido.ok) console.error("[aprobaciones] licencias cleanup failed: sweep");
}
