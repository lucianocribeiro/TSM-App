import type { SupabaseClient } from "@supabase/supabase-js";
import { seleccionarHuerfanos, UMBRAL_HUERFANO_MS, type ObjetoGuardado } from "@/lib/documentos/limpieza";
import type { Database } from "@/lib/supabase/database.types";
import { LICENCIAS_BUCKET } from "./tipos";

// Files uploaded to the licencias bucket that never became a proof (a failed
// or abandoned upload) must not stay. As the legajo-docs sweep, everything
// runs with the caller's own session: the storage policies let whoever
// uploaded an unregistered file list and remove it, and nobody a registered
// one.

type Client = SupabaseClient<Database>;

// Removes one object. False when Storage reported an error; an object the
// policies protect (a registered proof) is left alone without one.
export async function eliminarComprobante(client: Client, path: string): Promise<boolean> {
  try {
    const { error } = await client.storage.from(LICENCIAS_BUCKET).remove([path]);
    return !error;
  } catch {
    return false;
  }
}

export type BarridoResultado = { ok: true; eliminados: number } | { ok: false };

// The lazy sweep of the caller's own folder, <yo>/<licencia>/: removes what
// has no proof row and is older than the threshold (15 minutes).
export async function barrerComprobantes(client: Client, yo: string, now: Date = new Date()): Promise<BarridoResultado> {
  try {
    const bucket = client.storage.from(LICENCIAS_BUCKET);
    const raiz = await bucket.list(yo, { limit: 1000 });
    if (raiz.error) return { ok: false };
    // Folders have no id.
    const carpetas = (raiz.data ?? []).filter((entrada) => entrada.id === null).map((entrada) => `${yo}/${entrada.name}`);
    const listados = await Promise.all(
      carpetas.map(async (carpeta) => ({ carpeta, ...(await bucket.list(carpeta, { limit: 1000 })) })),
    );
    const objetos: ObjetoGuardado[] = [];
    for (const { carpeta, data, error } of listados) {
      if (error) return { ok: false };
      for (const entrada of data ?? []) {
        if (entrada.id !== null) objetos.push({ path: `${carpeta}/${entrada.name}`, creadoEn: entrada.created_at ?? null });
      }
    }
    if (objetos.length === 0) return { ok: true, eliminados: 0 };

    const filas = await client
      .from("licencia_comprobantes")
      .select("archivo_path, licencias!inner(empleado_id)")
      .eq("licencias.empleado_id", yo);
    if (filas.error) return { ok: false };
    const registrados = new Set((filas.data ?? []).map((fila) => fila.archivo_path));

    const huerfanos = seleccionarHuerfanos(objetos, registrados, yo, now, UMBRAL_HUERFANO_MS);
    if (huerfanos.length === 0) return { ok: true, eliminados: 0 };
    const { data, error } = await bucket.remove(huerfanos);
    return error ? { ok: false } : { ok: true, eliminados: data?.length ?? 0 };
  } catch {
    return { ok: false };
  }
}
