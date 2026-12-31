import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { seleccionarHuerfanos, UMBRAL_HUERFANO_MS, type ObjetoGuardado } from "@/lib/documentos/limpieza";
import type { Database } from "@/lib/supabase/database.types";
import { leerTodo } from "../paginas";
import { COMUNICADOS_BUCKET } from "../tipos";
import { eliminarArchivos } from "./adjuntos";

// The sweep of the comunicados bucket, with the Admin's own session: files
// uploaded and never published, and removed ones whose delete failed. Takes
// what no attachment names and is older than 15 minutes.

const LISTADO = 1000;
// Folders listed at the same time.
const TANDA = 10;

export type BarridoResultado = { ok: true; eliminados: number } | { ok: false };

export async function barrerAdjuntos(client: SupabaseClient<Database>, now: Date = new Date()): Promise<BarridoResultado> {
  try {
    const bucket = client.storage.from(COMUNICADOS_BUCKET);
    const carpetas: string[] = [];
    for (let offset = 0; ; offset += LISTADO) {
      const { data, error } = await bucket.list("", { limit: LISTADO, offset });
      if (error) return { ok: false };
      // Folders have no id.
      carpetas.push(...data.filter((entrada) => entrada.id === null).map((entrada) => entrada.name));
      if (data.length < LISTADO) break;
    }
    const porCarpeta = new Map<string, ObjetoGuardado[]>();
    for (let i = 0; i < carpetas.length; i += TANDA) {
      const listados = await Promise.all(
        carpetas.slice(i, i + TANDA).map(async (carpeta) => ({ carpeta, ...(await bucket.list(carpeta, { limit: LISTADO })) })),
      );
      for (const { carpeta, data, error } of listados) {
        if (error) return { ok: false };
        const objetos = (data ?? []).filter((entrada) => entrada.id !== null);
        porCarpeta.set(carpeta, objetos.map((entrada) => ({ path: `${carpeta}/${entrada.name}`, creadoEn: entrada.created_at ?? null })));
      }
    }

    // Read after listing: a file attached meanwhile is already in it.
    const filas = await leerTodo((desde, hasta) => client.from("comunicado_adjuntos").select("archivo_path").order("archivo_path").range(desde, hasta));
    if (!filas) return { ok: false };
    const registrados = new Set(filas.map((fila) => fila.archivo_path));
    const huerfanos = [...porCarpeta].flatMap(([carpeta, objetos]) => seleccionarHuerfanos(objetos, registrados, carpeta, now, UMBRAL_HUERFANO_MS));
    const fallidos = await eliminarArchivos(client, huerfanos);
    return fallidos > 0 ? { ok: false } : { ok: true, eliminados: huerfanos.length };
  } catch {
    return { ok: false };
  }
}

// When the management page opens. A failure is noted (no paths or ids) and
// never stops the page.
export async function barrerAlEntrar(client: SupabaseClient<Database>): Promise<void> {
  const barrido = await barrerAdjuntos(client);
  if (!barrido.ok) console.error("[comunicados] attachments cleanup failed: sweep");
}
