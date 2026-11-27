import { z } from "zod";
import { autorizarAccion } from "@/lib/auth/require-role";
import { copy } from "@/lib/copy/es-AR";
import { copyRecibos } from "@/lib/copy/recibos";
import { zipDelPeriodo } from "@/lib/recibos/descarga-zip";
import { flujoZip } from "@/lib/recibos/zip";
import { createClient } from "@/lib/supabase/server";

// "Descargar todos" (CR-9, PRD Fase 2 RF-32): GET /recibos/descargar/{periodoId}
// answers the period's ZIP. Admin only: the route map classes it admin (the
// proxy guard), and the handler checks first, with the same central guard as
// the Admin Server Actions (no session 401; inactive, a pending forced
// password change or another role 403), before any read. Then the strict
// uuid check (400), and the loader: unknown period 404, a draft or a period
// without receipts 409, any file that cannot be read 500 (no ZIP at all).
// Errors are es-AR JSON ({ error }).
//
// Node runtime and a streamed body: Vercel caps a buffered response at
// 4.5 MB but not a streamed one; every file is read before the first byte
// is sent, so a failure is always a clean error, never a partial ZIP.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = z.uuid();
const e = copyRecibos.descargarTodos.errors;

function error(status: number, mensaje: string): Response {
  return Response.json({ error: mensaje }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(_request: Request, { params }: { params: Promise<{ periodoId: string }> }): Promise<Response> {
  const acceso = await autorizarAccion({ rol: "admin" });
  if (!acceso.ok) return error(acceso.motivo === "sin-sesion" ? 401 : 403, copy.cuentas.errors.noAutorizado);

  const parsed = UUID.safeParse((await params).periodoId);
  if (!parsed.success) return error(400, e.invalido);

  const zip = await zipDelPeriodo(await createClient(), parsed.data);
  if (!zip.ok) return error(zip.status, zip.error);

  return new Response(flujoZip(zip.partes), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${zip.nombre}"`,
      "Cache-Control": "no-store",
    },
  });
}
