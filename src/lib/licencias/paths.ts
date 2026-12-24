import { DOCUMENTO_MIME_TYPES, isDocumentoMimeType, type DocumentoMimeType } from "@/lib/documentos/tipos";

// Object paths in the licencias bucket: <empleado_id>/<licencia_id>/<uuid>.<ext>.
// Mirrors public.is_valid_licencia_path. Invalid input returns null.

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const RUTA = new RegExp(`^(${UUID})/(${UUID})/(${UUID}\\.(pdf|jpg|png))$`);

export type ComprobantePath = { empleadoId: string; licenciaId: string; archivo: string; mimeType: DocumentoMimeType };

export function parseComprobantePath(path: string): ComprobantePath | null {
  const partes = RUTA.exec(path);
  if (!partes) return null;
  const mimeType = Object.keys(DOCUMENTO_MIME_TYPES)
    .filter(isDocumentoMimeType)
    .find((mime) => DOCUMENTO_MIME_TYPES[mime].pathExtension === partes[4]);
  return mimeType ? { empleadoId: partes[1], licenciaId: partes[2], archivo: partes[3], mimeType } : null;
}

export function buildComprobantePath(input: {
  empleadoId: string;
  licenciaId: string;
  fileId: string;
  mimeType: DocumentoMimeType;
}): string | null {
  const extension = DOCUMENTO_MIME_TYPES[input.mimeType].pathExtension;
  const path = `${input.empleadoId}/${input.licenciaId}/${input.fileId}.${extension}`.toLowerCase();
  return parseComprobantePath(path) ? path : null;
}
