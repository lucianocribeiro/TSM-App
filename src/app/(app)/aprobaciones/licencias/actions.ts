"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { sessionWithRole } from "@/lib/auth/require-role";
import { copy } from "@/lib/copy/es-AR";
import { copyLicencias } from "@/lib/copy/licencias";
import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import {
  descartarComprobanteAjeno,
  prepararComprobanteAjeno,
  registrarComprobanteAjeno,
  urlComprobanteDe,
} from "@/lib/licencias/admin/comprobantes";
import { licenciaAdminError } from "@/lib/licencias/admin/errores";
import { validarMotivo } from "@/lib/licencias/admin/vista";
import { validarPedido } from "@/lib/licencias/validacion";
import { createClient } from "@/lib/supabase/server";

// Server Actions of the Admin on leaves (F3-05), used by the Aprobaciones
// detail and by the legajo's Licencias section. Each one checks for an
// active Admin first, then parses its input with a strict schema, before any
// other I/O. Writes go through the leave functions (F3-03), which check the
// role again and refuse the Admin's own leave (licencia_propia).

const a = copyLicenciasAdmin.errors;
const e = copyLicencias.errors;
const noAutorizado: ActionResult<never> = { ok: false, error: copy.cuentas.errors.noAutorizado };

const LICENCIA = z.strictObject({ licenciaId: z.uuid() });
const CON_MOTIVO = z.strictObject({ licenciaId: z.uuid(), motivo: z.string() });
const CARGA = z.strictObject({ empleadoId: z.uuid(), tipo: z.string(), desde: z.string(), hasta: z.string(), nota: z.string() });
const SUBIDA = z.strictObject({
  licenciaId: z.uuid(),
  fileName: z.string().max(255),
  mimeType: z.string().max(255),
  sizeBytes: z.number(),
});
const PATH = z.string().min(1).max(255);
const REGISTRO = z.strictObject({ licenciaId: z.uuid(), path: PATH });
const DESCARTE = z.strictObject({ path: PATH });
const COMPROBANTE = z.strictObject({ licenciaId: z.uuid(), comprobanteId: z.uuid() });

// The inbox, the bell count the layout renders, the detail, the legajo and
// the owner's own screens.
function revalidar() {
  revalidatePath("/", "layout");
}

export async function aprobarLicencia(input: unknown): Promise<ActionResult> {
  const admin = await sessionWithRole("admin");
  if (!admin) return noAutorizado;
  const parsed = LICENCIA.safeParse(input);
  if (!parsed.success) return { ok: false, error: a.aprobarFallo };
  const supabase = await createClient();
  const { error } = await supabase.rpc("licencia_aprobar", { p_licencia: parsed.data.licenciaId });
  if (error) return { ok: false, error: licenciaAdminError(error, a.aprobarFallo) };
  revalidar();
  return { ok: true };
}

export async function rechazarLicencia(input: unknown): Promise<ActionResult> {
  const admin = await sessionWithRole("admin");
  if (!admin) return noAutorizado;
  const parsed = CON_MOTIVO.safeParse(input);
  if (!parsed.success) return { ok: false, error: a.rechazarFallo };
  const motivo = validarMotivo(parsed.data.motivo);
  if (!motivo.ok) return motivo;
  const supabase = await createClient();
  const { error } = await supabase.rpc("licencia_rechazar", { p_licencia: parsed.data.licenciaId, p_motivo: motivo.motivo });
  if (error) return { ok: false, error: licenciaAdminError(error, a.rechazarFallo) };
  revalidar();
  return { ok: true };
}

export async function pedirComprobanteDeLicencia(input: unknown): Promise<ActionResult> {
  const admin = await sessionWithRole("admin");
  if (!admin) return noAutorizado;
  const parsed = CON_MOTIVO.safeParse(input);
  if (!parsed.success) return { ok: false, error: a.pedirComprobanteFallo };
  const motivo = validarMotivo(parsed.data.motivo);
  if (!motivo.ok) return motivo;
  const supabase = await createClient();
  const { error } = await supabase.rpc("licencia_pedir_comprobante", { p_licencia: parsed.data.licenciaId, p_motivo: motivo.motivo });
  if (error) return { ok: false, error: licenciaAdminError(error, a.pedirComprobanteFallo) };
  revalidar();
  return { ok: true };
}

export async function cargarLicencia(input: unknown): Promise<ActionResult<{ id: string }>> {
  const admin = await sessionWithRole("admin");
  if (!admin) return noAutorizado;
  const parsed = CARGA.safeParse(input);
  if (!parsed.success) return { ok: false, error: a.cargarFallo };
  const { empleadoId, ...campos } = parsed.data;
  const pedido = validarPedido(campos);
  if (!pedido.ok) return { ok: false, error: copy.miLegajo.errors.revisarCampos, fieldErrors: pedido.errores };

  const { tipo, desde, hasta, nota } = pedido.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("licencia_cargar_admin", {
    p_empleado: empleadoId,
    p_tipo: tipo,
    p_desde: desde,
    p_hasta: hasta,
    p_nota: nota,
  });
  if (error?.hint === "licencia_propia") return { ok: false, error: a.cargarPropia };
  if (error || !data) return { ok: false, error: error ? licenciaAdminError(error, a.cargarFallo) : a.cargarFallo };
  revalidar();
  return { ok: true, data: { id: data } };
}

export async function prepararComprobanteAdmin(input: unknown): Promise<ActionResult<{ path: string }>> {
  const admin = await sessionWithRole("admin");
  if (!admin) return noAutorizado;
  const parsed = SUBIDA.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.subirFallo };
  return prepararComprobanteAjeno(await createClient(), admin.id, parsed.data);
}

export async function registrarComprobanteAdmin(input: unknown): Promise<ActionResult> {
  const admin = await sessionWithRole("admin");
  if (!admin) return noAutorizado;
  const parsed = REGISTRO.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.subirFallo };
  const result = await registrarComprobanteAjeno(await createClient(), admin.id, parsed.data);
  if (result.ok) revalidar();
  return result;
}

export async function descartarComprobanteAdmin(input: unknown): Promise<ActionResult> {
  const admin = await sessionWithRole("admin");
  if (!admin) return noAutorizado;
  const parsed = DESCARTE.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.subirFallo };
  return descartarComprobanteAjeno(await createClient(), admin.id, parsed.data);
}

export async function verComprobanteAdmin(input: unknown): Promise<ActionResult<{ url: string }>> {
  const admin = await sessionWithRole("admin");
  if (!admin) return noAutorizado;
  const parsed = COMPROBANTE.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.verFallo };
  return urlComprobanteDe(await createClient(), parsed.data);
}
