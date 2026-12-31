"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { sessionWithRole } from "@/lib/auth/require-role";
import { eliminarArchivos, prepararRutas, verificarSubidos } from "@/lib/comunicados/admin/adjuntos";
import { comunicadoError } from "@/lib/comunicados/admin/errores";
import { nombreValido } from "@/lib/comunicados/admin/nombre";
import { AUDIENCIAS, MAX_ADJUNTOS, type AdjuntoNuevo } from "@/lib/comunicados/admin/tipos";
import { validarComunicado } from "@/lib/comunicados/admin/validacion";
import { copy } from "@/lib/copy/es-AR";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { createClient } from "@/lib/supabase/server";

// The Admin's Server Actions of the announcements (F3-08). Each one checks
// for an active Admin first, then parses its input with a strict schema,
// before any other I/O. Writes go through the announcement functions
// (F3-07), which check the Admin again.

const e = copyComunicadosAdmin.errors;
const noAutorizado: ActionResult<never> = { ok: false, error: copy.cuentas.errors.noAutorizado };

const PATHS = z.array(z.string().min(1).max(255)).max(MAX_ADJUNTOS);
const ITEM = z.union([z.literal(""), z.uuid()]);
const CAMPOS = {
  id: z.uuid(),
  titulo: z.string(),
  cuerpo: z.string(),
  audiencia: z.enum(AUDIENCIAS),
  area: ITEM,
  sucursal: ITEM,
  personas: z.array(z.uuid()).max(1000),
};
const PREPARAR = z.strictObject({
  comunicadoId: z.uuid().nullable(),
  archivos: z.array(z.strictObject({ fileName: z.string().max(255), mimeType: z.string().max(255), sizeBytes: z.number() })).max(MAX_ADJUNTOS),
});
const DESCARTAR = z.strictObject({ paths: PATHS });
const ADJUNTOS = z.array(z.strictObject({ path: z.string().min(1).max(255), nombre: z.string().max(1000) })).max(MAX_ADJUNTOS);
const PUBLICAR = z.strictObject({ ...CAMPOS, adjuntos: ADJUNTOS });
const EDITAR = z.strictObject({ ...CAMPOS, adjuntosNuevos: ADJUNTOS, adjuntosQuitar: z.array(z.uuid()).max(MAX_ADJUNTOS) });
const BORRAR = z.strictObject({ comunicadoId: z.uuid() });

const revisar = (fieldErrors: Record<string, string>): ActionResult => ({
  ok: false,
  error: copy.miLegajo.errors.revisarCampos,
  fieldErrors,
});

const paraLaBase = (adjuntos: readonly AdjuntoNuevo[]) => adjuntos.map(({ path, nombre }) => ({ ruta: path, nombre }));

// The announcement's id and a path for each file. Writes nothing.
export async function prepararAdjuntosComunicado(input: unknown): Promise<ActionResult<{ id: string; paths: string[] }>> {
  if (!(await sessionWithRole("admin"))) return noAutorizado;
  const parsed = PREPARAR.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.prepararFallo };
  return prepararRutas(parsed.data.comunicadoId, parsed.data.archivos);
}

// Files of an attempt that was not saved. The storage policy keeps the ones
// an attachment names.
export async function descartarAdjuntosComunicado(input: unknown): Promise<ActionResult> {
  if (!(await sessionWithRole("admin"))) return noAutorizado;
  const parsed = DESCARTAR.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.descartarFallo };
  const fallidos = await eliminarArchivos(await createClient(), parsed.data.paths);
  return fallidos > 0 ? { ok: false, error: e.descartarFallo } : { ok: true };
}

export async function publicarComunicado(input: unknown): Promise<ActionResult> {
  if (!(await sessionWithRole("admin"))) return noAutorizado;
  const parsed = PUBLICAR.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.publicarFallo };
  const { id, adjuntos, ...campos } = parsed.data;
  const valido = validarComunicado(campos);
  if (!valido.ok) return revisar(valido.errores);
  if (!adjuntos.every((adjunto) => nombreValido(adjunto.nombre))) return { ok: false, error: e.nombreAdjuntoInvalido };

  const supabase = await createClient();
  const problema = await verificarSubidos(supabase, id, adjuntos.map((adjunto) => adjunto.path));
  if (problema) return { ok: false, error: problema };
  const { titulo, cuerpo, audiencia, area, sucursal, personas } = valido.data;
  const { data, error } = await supabase.rpc("comunicado_publicar", {
    p_id: id,
    p_titulo: titulo,
    p_cuerpo: cuerpo,
    p_audiencia: audiencia,
    p_area: area || undefined,
    p_sucursal: sucursal || undefined,
    p_personas: personas,
    p_adjuntos: paraLaBase(adjuntos),
  });
  if (error || !data) return { ok: false, error: error ? comunicadoError(error, e.publicarFallo) : e.publicarFallo };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function editarComunicado(input: unknown): Promise<ActionResult> {
  if (!(await sessionWithRole("admin"))) return noAutorizado;
  const parsed = EDITAR.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.editarFallo };
  const { id, adjuntosNuevos, adjuntosQuitar, ...campos } = parsed.data;
  const valido = validarComunicado(campos);
  if (!valido.ok) return revisar(valido.errores);
  if (!adjuntosNuevos.every((adjunto) => nombreValido(adjunto.nombre))) return { ok: false, error: e.nombreAdjuntoInvalido };

  const supabase = await createClient();
  const problema = await verificarSubidos(supabase, id, adjuntosNuevos.map((adjunto) => adjunto.path));
  if (problema) return { ok: false, error: problema };
  const { titulo, cuerpo, audiencia, area, sucursal, personas } = valido.data;
  const { data, error } = await supabase.rpc("comunicado_editar", {
    p_id: id,
    p_titulo: titulo,
    p_cuerpo: cuerpo,
    p_audiencia: audiencia,
    p_area: area || undefined,
    p_sucursal: sucursal || undefined,
    p_personas: personas,
    p_adjuntos_nuevos: paraLaBase(adjuntosNuevos),
    p_adjuntos_quitar: adjuntosQuitar,
  });
  if (error || !data) return { ok: false, error: error ? comunicadoError(error, e.editarFallo) : e.editarFallo };
  // Saved: a file that cannot be deleted now is left to the sweep.
  await eliminarArchivos(supabase, data);
  revalidatePath("/", "layout");
  return { ok: true };
}

// No revalidation here: it would refresh the announcement's own page, now a
// not-found one, before the browser leaves it (BorrarComunicado refreshes).
export async function borrarComunicado(input: unknown): Promise<ActionResult> {
  if (!(await sessionWithRole("admin"))) return noAutorizado;
  const parsed = BORRAR.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.borrarFallo };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("comunicado_borrar", { p_id: parsed.data.comunicadoId });
  if (error || !data) return { ok: false, error: error ? comunicadoError(error, e.borrarFallo) : e.borrarFallo };
  await eliminarArchivos(supabase, data);
  return { ok: true };
}
