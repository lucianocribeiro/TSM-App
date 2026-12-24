"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { usuarioActivo } from "@/lib/auth/require-role";
import { copy } from "@/lib/copy/es-AR";
import { copyLicencias } from "@/lib/copy/licencias";
import { descartarComprobante, prepararComprobante, registrarComprobante, urlComprobante } from "@/lib/licencias/comprobantes";
import { licenciaError } from "@/lib/licencias/errores";
import { validarPedido } from "@/lib/licencias/validacion";
import { createClient } from "@/lib/supabase/server";

// Server Actions of /mis-licencias (F3-04): any active account, only as the
// owner. Each one checks the account first, then parses its input with a
// strict schema, before any other I/O. Writes go through the leave functions
// (F3-03), which check the owner again; reads filter by owner.

const e = copyLicencias.errors;
const noAutorizado: ActionResult<never> = { ok: false, error: copy.cuentas.errors.noAutorizado };

const PEDIDO = z.strictObject({ tipo: z.string(), desde: z.string(), hasta: z.string(), nota: z.string() });
const SUBIDA = z.strictObject({
  licenciaId: z.uuid(),
  fileName: z.string().max(255),
  mimeType: z.string().max(255),
  sizeBytes: z.number(),
});
const PATH = z.string().min(1).max(255);
const REGISTRO = z.strictObject({ licenciaId: z.uuid(), path: PATH });
const DESCARTE = z.strictObject({ path: PATH });
const LICENCIA = z.strictObject({ licenciaId: z.uuid() });
const COMPROBANTE = z.strictObject({ comprobanteId: z.uuid() });

function revalidar() {
  revalidatePath("/mis-licencias");
  revalidatePath("/mis-licencias/[id]", "page");
}

export async function pedirLicencia(input: unknown): Promise<ActionResult<{ id: string }>> {
  const yo = await usuarioActivo();
  if (!yo) return noAutorizado;
  const parsed = PEDIDO.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.pedirFallo };
  const pedido = validarPedido(parsed.data);
  if (!pedido.ok) return { ok: false, error: copy.miLegajo.errors.revisarCampos, fieldErrors: pedido.errores };

  const { tipo, desde, hasta, nota } = pedido.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("licencia_pedir", { p_tipo: tipo, p_desde: desde, p_hasta: hasta, p_nota: nota });
  if (error || !data) return { ok: false, error: error ? licenciaError(error, e.pedirFallo) : e.pedirFallo };
  revalidar();
  return { ok: true, data: { id: data } };
}

export async function prepararComprobanteLicencia(input: unknown): Promise<ActionResult<{ path: string }>> {
  const yo = await usuarioActivo();
  if (!yo) return noAutorizado;
  const parsed = SUBIDA.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.subirFallo };
  return prepararComprobante(await createClient(), yo.id, parsed.data);
}

export async function registrarComprobanteLicencia(input: unknown): Promise<ActionResult> {
  const yo = await usuarioActivo();
  if (!yo) return noAutorizado;
  const parsed = REGISTRO.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.subirFallo };
  const result = await registrarComprobante(await createClient(), yo.id, parsed.data);
  if (result.ok) revalidar();
  return result;
}

export async function descartarComprobanteLicencia(input: unknown): Promise<ActionResult> {
  const yo = await usuarioActivo();
  if (!yo) return noAutorizado;
  const parsed = DESCARTE.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.subirFallo };
  return descartarComprobante(await createClient(), yo.id, parsed.data);
}

export async function cancelarLicencia(input: unknown): Promise<ActionResult> {
  const yo = await usuarioActivo();
  if (!yo) return noAutorizado;
  const parsed = LICENCIA.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.cancelarFallo };
  const supabase = await createClient();
  const { error } = await supabase.rpc("licencia_cancelar", { p_licencia: parsed.data.licenciaId });
  if (error) return { ok: false, error: licenciaError(error, e.cancelarFallo) };
  revalidar();
  return { ok: true };
}

export async function verComprobanteLicencia(input: unknown): Promise<ActionResult<{ url: string }>> {
  const yo = await usuarioActivo();
  if (!yo) return noAutorizado;
  const parsed = COMPROBANTE.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.verFallo };
  return urlComprobante(await createClient(), yo.id, parsed.data.comprobanteId);
}
