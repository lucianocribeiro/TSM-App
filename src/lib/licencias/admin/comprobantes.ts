import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult } from "@/lib/action-result";
import { copyLicencias } from "@/lib/copy/licencias";
import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import { SIGNED_URL_TTL_SECONDS } from "@/lib/documentos/signed-url";
import type { Database } from "@/lib/supabase/database.types";
import { descartarComprobante, registrarComprobante } from "../comprobantes";
import { buildComprobantePath, parseComprobantePath } from "../paths";
import { LICENCIAS_BUCKET, MAX_COMPROBANTES, type LicenciaEstado } from "../tipos";
import { validarArchivo } from "../validacion";
import { admiteComprobanteAdmin } from "./vista";

// The server side of a proof an Admin attaches to someone else's leave: the
// flow of src/lib/licencias/comprobantes.ts, in that person's folder and
// with the Admin's own session. The owner always comes from the leave, never
// from the browser. The employee's functions are not relaxed: their actions
// keep passing the caller as the owner.

type Client = SupabaseClient<Database>;
const e = copyLicencias.errors;
const a = copyLicenciasAdmin.errors;
const fallo = (error: string): { ok: false; error: string } => ({ ok: false, error });

type Ajena = { ok: true; empleadoId: string; estado: LicenciaEstado; comprobantes: number } | { ok: false; error: string };

async function licenciaAjena(client: Client, adminId: string, licenciaId: string): Promise<Ajena> {
  const { data, error } = await client
    .from("licencias")
    .select("empleado_id, estado, licencia_comprobantes(id)")
    .eq("id", licenciaId)
    .maybeSingle();
  if (error) return fallo(e.subirFallo);
  if (!data) return fallo(a.noEncontrada);
  if (data.empleado_id === adminId) return fallo(a.propia);
  return { ok: true, empleadoId: data.empleado_id, estado: data.estado, comprobantes: data.licencia_comprobantes.length };
}

export async function prepararComprobanteAjeno(
  client: Client,
  adminId: string,
  input: { licenciaId: string; fileName: string; mimeType: string; sizeBytes: number },
): Promise<ActionResult<{ path: string }>> {
  const valido = validarArchivo({ name: input.fileName, type: input.mimeType, size: input.sizeBytes });
  if (!valido.ok) return fallo(valido.error);
  const licencia = await licenciaAjena(client, adminId, input.licenciaId);
  if (!licencia.ok) return licencia;
  if (!admiteComprobanteAdmin(licencia.estado)) return fallo(e.estadoInvalido);
  if (licencia.comprobantes >= MAX_COMPROBANTES) return fallo(e.limiteComprobantes);
  const path = buildComprobantePath({
    empleadoId: licencia.empleadoId,
    licenciaId: input.licenciaId,
    fileId: randomUUID(),
    mimeType: valido.mimeType,
  });
  return path ? { ok: true, data: { path } } : fallo(e.subirFallo);
}

export async function registrarComprobanteAjeno(
  client: Client,
  adminId: string,
  input: { licenciaId: string; path: string },
): Promise<ActionResult> {
  const licencia = await licenciaAjena(client, adminId, input.licenciaId);
  if (!licencia.ok) return licencia;
  return registrarComprobante(client, licencia.empleadoId, input);
}

// Only in someone else's folder; the storage policy removes it only if this
// Admin uploaded it and no proof references it.
export async function descartarComprobanteAjeno(client: Client, adminId: string, input: { path: string }): Promise<ActionResult> {
  const ruta = parseComprobantePath(input.path);
  if (!ruta || ruta.empleadoId === adminId) return fallo(e.subirFallo);
  return descartarComprobante(client, ruta.empleadoId, input);
}

// A 5-minute link to a registered proof of the leave asked for.
export async function urlComprobanteDe(
  client: Client,
  input: { licenciaId: string; comprobanteId: string },
): Promise<ActionResult<{ url: string }>> {
  const { data, error } = await client
    .from("licencia_comprobantes")
    .select("archivo_path")
    .eq("id", input.comprobanteId)
    .eq("licencia_id", input.licenciaId)
    .maybeSingle();
  if (error || !data) return fallo(e.verFallo);
  const firmada = await client.storage.from(LICENCIAS_BUCKET).createSignedUrl(data.archivo_path, SIGNED_URL_TTL_SECONDS);
  if (firmada.error || !firmada.data?.signedUrl) return fallo(e.verFallo);
  return { ok: true, data: { url: firmada.data.signedUrl } };
}
