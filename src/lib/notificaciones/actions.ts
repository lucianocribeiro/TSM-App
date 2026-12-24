"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { usuarioActivo } from "@/lib/auth/require-role";
import { copy } from "@/lib/copy/es-AR";
import { copyNotificaciones } from "@/lib/copy/notificaciones";
import { createClient } from "@/lib/supabase/server";
import { contarSinLeer } from "./datos";
import { notificacionError } from "./errores";

// Server Actions of the bell (F3-02): any active account, on its own
// notifications only (the database functions act on auth.uid()). No key
// besides the ones named.
const marcarInput = z.strictObject({ id: z.uuid() });
const marcarTodasInput = z.strictObject({});

const noAutorizado = { ok: false as const, error: copy.cuentas.errors.noAutorizado };
const entradaInvalida = { ok: false as const, error: copyNotificaciones.errors.marcarFallo };

export async function marcarNotificacionLeida(input: unknown): Promise<ActionResult> {
  const user = await usuarioActivo();
  if (!user) return noAutorizado;
  const parsed = marcarInput.safeParse(input);
  if (!parsed.success) return entradaInvalida;

  const supabase = await createClient();
  const { error } = await supabase.rpc("notificacion_marcar_leida", { p_id: parsed.data.id });
  if (error) return { ok: false, error: notificacionError(error) };
  // The layout renders the bell.
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function marcarTodasNotificacionesLeidas(input: unknown): Promise<ActionResult<{ marcadas: number }>> {
  const user = await usuarioActivo();
  if (!user) return noAutorizado;
  const parsed = marcarTodasInput.safeParse(input);
  if (!parsed.success) return entradaInvalida;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("notificaciones_marcar_todas_leidas");
  if (error) return { ok: false, error: notificacionError(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: { marcadas: data } };
}

// The unread count for the bell, asked again on navigation (F3-05). It takes
// no input: any argument is refused.
export async function contarNotificacionesSinLeer(...args: unknown[]): Promise<ActionResult<{ total: number }>> {
  const user = await usuarioActivo();
  if (!user) return noAutorizado;
  if (args.length > 0) return { ok: false, error: copyNotificaciones.cargaFallo };
  const total = await contarSinLeer(await createClient(), user.id);
  return total === null ? { ok: false, error: copyNotificaciones.cargaFallo } : { ok: true, data: { total } };
}
