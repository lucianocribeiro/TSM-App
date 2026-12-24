import type { ActionResult } from "@/lib/action-result";
import { copyLicencias } from "@/lib/copy/licencias";
import type { ArchivoDeclarado } from "./validacion";

// The browser side of a proof's upload, as subirDocumento
// (src/lib/documentos/subida.ts): a path from the server, the file to
// Storage, then the server records it; if the registration failed or never
// answered, the object is discarded. Never throws: an es-AR error, or null.

export type SubidaPasos<A extends ArchivoDeclarado = File> = {
  preparar: (input: { licenciaId: string; fileName: string; mimeType: string; sizeBytes: number }) => Promise<ActionResult<{ path: string }>>;
  subirArchivo: (path: string, archivo: A) => Promise<{ error: unknown }>;
  registrar: (input: { licenciaId: string; path: string }) => Promise<ActionResult>;
  descartar: (input: { path: string }) => Promise<ActionResult>;
};

const e = copyLicencias.errors;

export async function subirComprobante<A extends ArchivoDeclarado>(
  pasos: SubidaPasos<A>,
  licenciaId: string,
  archivo: A,
): Promise<string | null> {
  let path: string;
  try {
    const preparada = await pasos.preparar({ licenciaId, fileName: archivo.name, mimeType: archivo.type, sizeBytes: archivo.size });
    if (!preparada.ok) return preparada.error;
    if (!preparada.data) return e.subirFallo;
    path = preparada.data.path;
    const subida = await pasos.subirArchivo(path, archivo);
    // Nothing was stored: nothing to clean up.
    if (subida.error) return e.subirFallo;
  } catch {
    return e.subirFallo;
  }

  const registrada = await pasos.registrar({ licenciaId, path }).catch(() => null);
  if (registrada?.ok) return null;
  const descartada = await pasos.descartar({ path }).catch(() => null);
  if (!descartada?.ok) return e.limpiezaFallo;
  // Unanswered: it may have been recorded all the same.
  return registrada ? registrada.error : e.limpiezaFallo;
}

// One after another: each registration locks the leave. Returns how many
// were not attached.
export async function subirComprobantes<A extends ArchivoDeclarado>(
  pasos: SubidaPasos<A>,
  licenciaId: string,
  archivos: readonly A[],
): Promise<number> {
  let fallidos = 0;
  for (const archivo of archivos) if (await subirComprobante(pasos, licenciaId, archivo)) fallidos++;
  return fallidos;
}
