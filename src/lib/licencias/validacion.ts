import { copy } from "@/lib/copy/es-AR";
import { copyLicencias } from "@/lib/copy/licencias";
import { formatCopy } from "@/lib/copy/format";
import { DOCUMENTO_MIME_TYPES, isDocumentoMimeType, MAX_DOCUMENTO_BYTES, type DocumentoMimeType } from "@/lib/documentos/tipos";
import { LICENCIA_TIPOS, MAX_COMPROBANTES, MAX_NOTA, type LicenciaTipo } from "./tipos";

// The checks of the request form, the same in the browser (immediate
// feedback) and in the Server Actions. The database and the bucket enforce
// them too.

const e = copyLicencias.errors;
const archivoErrors = copy.documentos.validation;

export type PedidoCampos = { tipo: string; desde: string; hasta: string; nota: string };
export type PedidoErrores = Partial<Record<keyof PedidoCampos, string>>;
export type Pedido = { tipo: LicenciaTipo; desde: string; hasta: string; nota: string };

// A real calendar date, YYYY-MM-DD.
function esFecha(valor: string): boolean {
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? new Date(`${valor}T00:00:00Z`) : null;
  return fecha !== null && !Number.isNaN(fecha.getTime()) && fecha.toISOString().startsWith(valor);
}

export function validarPedido(campos: PedidoCampos): { ok: true; data: Pedido } | { ok: false; errores: PedidoErrores } {
  const errores: PedidoErrores = {};
  const tipo = LICENCIA_TIPOS.find((codigo) => codigo === campos.tipo);
  if (!tipo) errores.tipo = e.tipoRequerido;
  if (!esFecha(campos.desde)) errores.desde = e.desdeRequerida;
  if (!esFecha(campos.hasta)) errores.hasta = e.hastaRequerida;
  // ISO dates sort as text.
  else if (!errores.desde && campos.hasta < campos.desde) errores.hasta = e.fechasInvalidas;
  const nota = campos.nota.trim();
  if (nota.length > MAX_NOTA) errores.nota = e.notaLarga;
  if (!tipo || Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, data: { tipo, desde: campos.desde, hasta: campos.hasta, nota } };
}

export type ArchivoDeclarado = { name: string; type: string; size: number };

export function validarArchivo(archivo: ArchivoDeclarado): { ok: true; mimeType: DocumentoMimeType } | { ok: false; error: string } {
  if (!Number.isInteger(archivo.size) || archivo.size <= 0) return { ok: false, error: archivoErrors.fileEmpty };
  if (archivo.size > MAX_DOCUMENTO_BYTES) return { ok: false, error: archivoErrors.fileTooLarge };
  if (!isDocumentoMimeType(archivo.type)) return { ok: false, error: archivoErrors.fileTypeNotAllowed };
  const extension = /\.([^.]+)$/.exec(archivo.name.trim())?.[1].toLowerCase() ?? "";
  const permitidas: readonly string[] = DOCUMENTO_MIME_TYPES[archivo.type].fileExtensions;
  if (!permitidas.includes(extension)) return { ok: false, error: archivoErrors.fileTypeMismatch };
  return { ok: true, mimeType: archivo.type };
}

// The files chosen for a request: how many, then each one.
export function validarArchivos(archivos: readonly ArchivoDeclarado[]): string | null {
  if (archivos.length > MAX_COMPROBANTES) return e.demasiadosArchivos;
  for (const archivo of archivos) {
    const valido = validarArchivo(archivo);
    if (!valido.ok) return formatCopy(e.archivo, { archivo: archivo.name, error: valido.error });
  }
  return null;
}
