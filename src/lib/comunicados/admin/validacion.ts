import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { formatCopy } from "@/lib/copy/format";
import { validarArchivo, type ArchivoDeclarado } from "@/lib/licencias/validacion";
import { MAX_ADJUNTOS, MAX_CUERPO, MAX_TITULO, type ComunicadoCampos } from "./tipos";

// The checks of the form, the same in the browser (immediate feedback) and
// in the Server Actions. The database enforces them too.

const e = copyComunicadosAdmin.errors;

export type ComunicadoErrores = Partial<Record<"titulo" | "cuerpo" | "area" | "sucursal" | "personas", string>>;

// Valid fields come back trimmed and with only their own audience's value.
export function validarComunicado(
  campos: ComunicadoCampos,
): { ok: true; data: ComunicadoCampos } | { ok: false; errores: ComunicadoErrores } {
  const errores: ComunicadoErrores = {};
  const titulo = campos.titulo.trim();
  const cuerpo = campos.cuerpo.trim();
  if (!titulo) errores.titulo = e.tituloRequerido;
  else if (titulo.length > MAX_TITULO) errores.titulo = formatCopy(e.tituloLargo, { max: String(MAX_TITULO) });
  if (!cuerpo) errores.cuerpo = e.cuerpoRequerido;
  else if (cuerpo.length > MAX_CUERPO) errores.cuerpo = formatCopy(e.cuerpoLargo, { max: MAX_CUERPO.toLocaleString("es-AR") });
  const { audiencia } = campos;
  if (audiencia === "area" && !campos.area) errores.area = e.areaRequerida;
  if (audiencia === "sucursal" && !campos.sucursal) errores.sucursal = e.sucursalRequerida;
  if (audiencia === "personas" && campos.personas.length === 0) errores.personas = e.destinatariosRequeridos;
  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return {
    ok: true,
    data: {
      titulo,
      cuerpo,
      audiencia,
      area: audiencia === "area" ? campos.area : "",
      sucursal: audiencia === "sucursal" ? campos.sucursal : "",
      personas: audiencia === "personas" ? campos.personas : [],
    },
  };
}

// The files chosen, with the ones it already has: how many, then each one.
export function validarAdjuntos(archivos: readonly ArchivoDeclarado[], actuales = 0): string | null {
  if (archivos.length + actuales > MAX_ADJUNTOS) return e.limiteAdjuntos;
  for (const archivo of archivos) {
    const valido = validarArchivo(archivo);
    if (!valido.ok) return formatCopy(e.archivo, { archivo: archivo.name, error: valido.error });
  }
  return null;
}
