import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult } from "@/lib/action-result";
import { copy } from "@/lib/copy/es-AR";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { formatCopy } from "@/lib/copy/format";
import { validarArchivo } from "@/lib/licencias/validacion";
import type { Database } from "@/lib/supabase/database.types";
import { COMUNICADOS_BUCKET } from "../tipos";
import { buildAdjuntoPath, parseAdjuntoPath } from "./paths";
import { validarAdjuntos } from "./validacion";

// The server side of the attachments: paths for the browser to upload to,
// the check of what was stored, and the deletes. Always with the Admin's own
// session client: the storage policies let an Admin delete only files no
// attachment names.

type Client = SupabaseClient<Database>;
const e = copyComunicadosAdmin.errors;

export type ArchivoInput = { fileName: string; mimeType: string; sizeBytes: number };

// A fresh path for each file, in the announcement's folder. Without an id,
// the server generates the one it will be published with.
export function prepararRutas(comunicadoId: string | null, archivos: readonly ArchivoInput[]): ActionResult<{ id: string; paths: string[] }> {
  const declarados = archivos.map((archivo) => ({ name: archivo.fileName, type: archivo.mimeType, size: archivo.sizeBytes }));
  const problema = validarAdjuntos(declarados);
  if (problema) return { ok: false, error: problema };
  const id = (comunicadoId ?? randomUUID()).toLowerCase();
  const paths: string[] = [];
  for (const archivo of declarados) {
    const valido = validarArchivo(archivo);
    if (!valido.ok) return { ok: false, error: valido.error };
    paths.push(buildAdjuntoPath(id, randomUUID(), valido.mimeType));
  }
  return { ok: true, data: { id, paths } };
}

// What was actually stored, not what the browser declared: every path in
// this announcement's folder, with the format its name says. An es-AR error,
// or null.
export async function verificarSubidos(client: Client, comunicadoId: string, paths: readonly string[]): Promise<string | null> {
  if (paths.length === 0) return null;
  const rutas = paths.map(parseAdjuntoPath);
  const carpeta = comunicadoId.toLowerCase();
  const { data, error } = await client.storage.from(COMUNICADOS_BUCKET).list(carpeta, { limit: 1000 });
  if (error) return e.prepararFallo;
  for (const [i, ruta] of rutas.entries()) {
    const objeto = ruta?.comunicadoId === carpeta ? data?.find((entrada) => entrada.name === ruta.archivo) : undefined;
    if (!ruta || !objeto) return e.archivoInexistente;
    const metadata = (objeto.metadata ?? {}) as { size?: number; mimetype?: string };
    const valido = validarArchivo({ name: ruta.archivo, type: metadata.mimetype ?? "", size: metadata.size ?? 0 });
    const problema = valido.ok ? (valido.mimeType === ruta.mimeType ? null : copy.documentos.validation.fileTypeMismatch) : valido.error;
    if (problema) return formatCopy(e.archivo, { archivo: String(i + 1), error: problema });
  }
  return null;
}

// One by one, never several in one request: a delete of many could block
// with an edit that attaches them (PRD Fase 3 §4.6). How many failed.
export async function eliminarArchivos(client: Client, paths: readonly string[]): Promise<number> {
  let fallidos = 0;
  for (const path of paths) {
    try {
      const { error } = await client.storage.from(COMUNICADOS_BUCKET).remove([path]);
      if (error) fallidos++;
    } catch {
      fallidos++;
    }
  }
  // No paths or ids; the sweep of the management page takes them later.
  if (fallidos > 0) console.error(`[comunicados] attachments cleanup failed: ${fallidos}`);
  return fallidos;
}
