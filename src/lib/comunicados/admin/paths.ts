import { DOCUMENTO_MIME_TYPES, isDocumentoMimeType, type DocumentoMimeType } from "@/lib/documentos/tipos";

// Object paths in the comunicados bucket: <comunicado_id>/<uuid>.<ext>, as
// interno.comunicado_ruta_valida.

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const RUTA = new RegExp(`^(${UUID})/(${UUID}\\.(pdf|jpg|png))$`);

export type AdjuntoPath = { comunicadoId: string; archivo: string; mimeType: DocumentoMimeType };

export function parseAdjuntoPath(path: string): AdjuntoPath | null {
  const partes = RUTA.exec(path);
  if (!partes) return null;
  const mimeType = Object.keys(DOCUMENTO_MIME_TYPES)
    .filter(isDocumentoMimeType)
    .find((mime) => DOCUMENTO_MIME_TYPES[mime].pathExtension === partes[3]);
  return mimeType ? { comunicadoId: partes[1], archivo: partes[2], mimeType } : null;
}

export function buildAdjuntoPath(comunicadoId: string, fileId: string, mimeType: DocumentoMimeType): string {
  return `${comunicadoId}/${fileId}.${DOCUMENTO_MIME_TYPES[mimeType].pathExtension}`.toLowerCase();
}
