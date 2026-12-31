"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { usuarioActivo } from "@/lib/auth/require-role";
import { copy } from "@/lib/copy/es-AR";
import { copyComunicados } from "@/lib/copy/comunicados";
import { urlAdjunto } from "@/lib/comunicados/datos";
import { createClient } from "@/lib/supabase/server";

// Server Actions of /comunicados (F3-08) for any active account, only on
// announcements it sees. Each one checks the account first, then parses its
// input with a strict schema, before any other I/O. The Admin's are in
// ./gestion/actions.ts.

const e = copyComunicados.errors;
const noAutorizado: ActionResult<never> = { ok: false, error: copy.cuentas.errors.noAutorizado };

const COMUNICADO = z.strictObject({ comunicadoId: z.uuid() });
const ADJUNTO = z.strictObject({ adjuntoId: z.uuid() });

export async function marcarComunicadoLeido(input: unknown): Promise<ActionResult> {
  const yo = await usuarioActivo();
  if (!yo) return noAutorizado;
  const parsed = COMUNICADO.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.leerFallo };
  const supabase = await createClient();
  const { error } = await supabase.rpc("comunicado_marcar_leido", { p_id: parsed.data.comunicadoId });
  if (error) return { ok: false, error: error.hint === "comunicado_no_encontrado" ? e.noEncontrado : e.leerFallo };
  // The menu's count.
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function verAdjuntoComunicado(input: unknown): Promise<ActionResult<{ url: string }>> {
  const yo = await usuarioActivo();
  if (!yo) return noAutorizado;
  const parsed = ADJUNTO.safeParse(input);
  if (!parsed.success) return { ok: false, error: e.verFallo };
  return urlAdjunto(await createClient(), parsed.data.adjuntoId);
}
