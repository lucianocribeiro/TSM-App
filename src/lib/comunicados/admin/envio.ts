import type { ActionResult } from "@/lib/action-result";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { formatCopy } from "@/lib/copy/format";
import type { ArchivoDeclarado } from "@/lib/licencias/validacion";
import { nombreDeArchivo } from "./nombre";
import type { AdjuntoNuevo } from "./tipos";

// The browser side of publishing and editing: paths from the server, every
// file to Storage, and only then one call that writes the announcement. If a
// file does not upload, that call is never made. Never throws.

export type EnvioPasos<A extends ArchivoDeclarado = File> = {
  preparar: (input: {
    comunicadoId: string | null;
    archivos: { fileName: string; mimeType: string; sizeBytes: number }[];
  }) => Promise<ActionResult<{ id: string; paths: string[] }>>;
  subirArchivo: (path: string, archivo: A) => Promise<{ error: unknown }>;
  descartar: (input: { paths: string[] }) => Promise<ActionResult>;
  // Publishes or edits.
  guardar: (id: string, adjuntos: AdjuntoNuevo[]) => Promise<ActionResult>;
};

export type EnvioResultado = { ok: true } | { ok: false; error: string; id: string | null; fieldErrors?: Record<string, string> };

const e = copyComunicadosAdmin.errors;

export async function enviarComunicado<A extends ArchivoDeclarado>(
  pasos: EnvioPasos<A>,
  // The id: the announcement being edited, or the one an earlier attempt
  // got, so that a retry cannot publish it twice. Null the first time.
  comunicadoId: string | null,
  archivos: readonly A[],
  textos: { subir: string; sinRespuesta: string },
): Promise<EnvioResultado> {
  const preparada = await pasos
    .preparar({ comunicadoId, archivos: archivos.map((archivo) => ({ fileName: archivo.name, mimeType: archivo.type, sizeBytes: archivo.size })) })
    .catch(() => null);
  if (!preparada?.ok || !preparada.data) {
    return { ok: false, id: comunicadoId, error: preparada && !preparada.ok ? preparada.error : e.prepararFallo };
  }
  const { id, paths } = preparada.data;

  // What this attempt uploaded goes away with it; what cannot be discarded
  // is left to the sweep. A file already attached is never deleted.
  const descartar = async (subidos: string[]) => {
    if (subidos.length > 0) await pasos.descartar({ paths: subidos }).catch(() => null);
  };

  for (const [i, archivo] of archivos.entries()) {
    const subida = await pasos.subirArchivo(paths[i], archivo).catch((error: unknown) => ({ error: error ?? true }));
    if (subida.error) {
      // This one too: an upload that failed for the browser may have arrived.
      await descartar(paths.slice(0, i + 1));
      return { ok: false, id, error: formatCopy(textos.subir, { archivo: archivo.name }) };
    }
  }

  const guardada = await pasos.guardar(id, paths.map((path, i) => ({ path, nombre: nombreDeArchivo(archivos[i].name) }))).catch(() => null);
  if (guardada?.ok) return { ok: true };
  await descartar(paths);
  return guardada ? { ...guardada, id } : { ok: false, id, error: textos.sinRespuesta };
}
