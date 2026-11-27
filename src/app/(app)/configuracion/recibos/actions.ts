"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { sessionWithRole } from "@/lib/auth/require-role";
import { copy } from "@/lib/copy/es-AR";
import { copyRecibos } from "@/lib/copy/recibos";
import { cambiarInclusion } from "@/lib/recibos/inclusion";
import { createClient } from "@/lib/supabase/server";

// Server Action of /configuracion/recibos (CR-10, PRD Fase 2 RF-33): include
// or exclude an account from payslips. Admin only: the central guard first,
// then a strict schema, before any other I/O. recibo_inclusion_cambiar
// checks the caller again in the database and refuses excluding an account
// with any receipt.

const noAutorizado: ActionResult<never> = { ok: false, error: copy.cuentas.errors.noAutorizado };
const CAMBIO = z.strictObject({ cuentaId: z.uuid(), incluir: z.boolean() });

export async function cambiarInclusionRecibos(input: unknown): Promise<ActionResult<{ cambio: boolean }>> {
  const admin = await sessionWithRole("admin");
  if (!admin) return noAutorizado;
  const parsed = CAMBIO.safeParse(input);
  if (!parsed.success) return { ok: false, error: copyRecibos.inclusion.errors.cambioFallo };
  const result = await cambiarInclusion(await createClient(), parsed.data);
  if (result.ok) {
    revalidatePath("/configuracion/recibos");
    revalidatePath("/recibos");
    // The menu (Mis Recibos) lives in the app layout.
    revalidatePath("/", "layout");
  }
  return result;
}
