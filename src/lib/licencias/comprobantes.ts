import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult } from "@/lib/action-result";
import { copy } from "@/lib/copy/es-AR";
import { copyLicencias } from "@/lib/copy/licencias";
import { SIGNED_URL_TTL_SECONDS } from "@/lib/documentos/signed-url";
import type { Database } from "@/lib/supabase/database.types";
import { licenciaError } from "./errores";
import { eliminarComprobante } from "./limpieza";
import { buildComprobantePath, parseComprobantePath } from "./paths";
import { estaAbierta, LICENCIAS_BUCKET, MAX_COMPROBANTES } from "./tipos";
import { validarArchivo } from "./validacion";

// The server side of a proof's upload by the leave's owner, the flow of the
// legajo documents (src/lib/documentos/registro.ts): prepararComprobante
// gives a fresh path, the browser sends the file straight to Storage with
// the caller's session (so it never meets the Server Actions body limit),
// and registrarComprobante checks what was stored and records it. A failure
// after the upload removes the object. Every function runs with the caller's
// own session client.

type Client = SupabaseClient<Database>;
const e = copyLicencias.errors;
const fallo = (error: string): { ok: false; error: string } => ({ ok: false, error });

function avisarFalloLimpieza(motivo: string) {
  console.error(`[mis-licencias] licencias cleanup failed: ${motivo}`);
}

export async function prepararComprobante(
  client: Client,
  yo: string,
  input: { licenciaId: string; fileName: string; mimeType: string; sizeBytes: number },
): Promise<ActionResult<{ path: string }>> {
  const valido = validarArchivo({ name: input.fileName, type: input.mimeType, size: input.sizeBytes });
  if (!valido.ok) return fallo(valido.error);

  const { data, error } = await client
    .from("licencias")
    .select("estado, licencia_comprobantes(id)")
    .eq("id", input.licenciaId)
    .eq("empleado_id", yo)
    .maybeSingle();
  if (error) return fallo(e.subirFallo);
  if (!data) return fallo(e.noEncontrada);
  if (!estaAbierta(data.estado)) return fallo(e.estadoInvalido);
  if (data.licencia_comprobantes.length >= MAX_COMPROBANTES) return fallo(e.limiteComprobantes);

  const path = buildComprobantePath({ empleadoId: yo, licenciaId: input.licenciaId, fileId: randomUUID(), mimeType: valido.mimeType });
  return path ? { ok: true, data: { path } } : fallo(e.subirFallo);
}

export async function registrarComprobante(
  client: Client,
  yo: string,
  input: { licenciaId: string; path: string },
): Promise<ActionResult> {
  const ruta = parseComprobantePath(input.path);
  if (!ruta || ruta.empleadoId !== yo || ruta.licenciaId !== input.licenciaId.toLowerCase()) return fallo(e.subirFallo);

  // From here the object may exist: every failure removes it. The policies
  // keep one that is already registered.
  const descartar = async (error: string): Promise<ActionResult> => {
    if (await eliminarComprobante(client, input.path)) return fallo(error);
    avisarFalloLimpieza("register");
    return fallo(e.limpiezaFallo);
  };

  // What was actually stored, not what the browser declared.
  const listado = await client.storage.from(LICENCIAS_BUCKET).list(`${yo}/${ruta.licenciaId}`, { search: ruta.archivo });
  if (listado.error) return descartar(e.subirFallo);
  const objeto = listado.data?.find((entrada) => entrada.name === ruta.archivo);
  if (!objeto) return descartar(e.archivoInexistente);
  const metadata = (objeto.metadata ?? {}) as { size?: number; mimetype?: string };
  const valido = validarArchivo({ name: ruta.archivo, type: metadata.mimetype ?? "", size: metadata.size ?? 0 });
  if (!valido.ok) return descartar(valido.error);
  if (valido.mimeType !== ruta.mimeType) return descartar(copy.documentos.validation.fileTypeMismatch);

  const { error } = await client.rpc("licencia_registrar_comprobante", {
    p_licencia: input.licenciaId,
    p_archivo_path: input.path,
  });
  return error ? descartar(licenciaError(error, e.subirFallo)) : { ok: true };
}

// Called when the registration failed or never answered. Only in the
// caller's folder; a registered proof stays (storage policy).
export async function descartarComprobante(client: Client, yo: string, input: { path: string }): Promise<ActionResult> {
  if (parseComprobantePath(input.path)?.empleadoId !== yo) return fallo(e.subirFallo);
  if (await eliminarComprobante(client, input.path)) return { ok: true };
  avisarFalloLimpieza("discard");
  return fallo(e.limpiezaFallo);
}

// A 5-minute link to a registered proof of the caller's own leave. An
// Admin's RLS reaches every proof, so the owner is checked here too.
export async function urlComprobante(client: Client, yo: string, comprobanteId: string): Promise<ActionResult<{ url: string }>> {
  const { data, error } = await client
    .from("licencia_comprobantes")
    .select("archivo_path, licencias!inner(empleado_id)")
    .eq("id", comprobanteId)
    .eq("licencias.empleado_id", yo)
    .maybeSingle();
  if (error || !data) return fallo(e.verFallo);
  const firmada = await client.storage.from(LICENCIAS_BUCKET).createSignedUrl(data.archivo_path, SIGNED_URL_TTL_SECONDS);
  if (firmada.error || !firmada.data?.signedUrl) return fallo(e.verFallo);
  return { ok: true, data: { url: firmada.data.signedUrl } };
}
