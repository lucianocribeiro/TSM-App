import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult } from "@/lib/action-result";
import { copyComunicados } from "@/lib/copy/comunicados";
import { SIGNED_URL_TTL_SECONDS } from "@/lib/documentos/signed-url";
import type { Database } from "@/lib/supabase/database.types";
import { leerTodo } from "./paginas";
import { COMUNICADOS_BUCKET, type ComunicadoDetalle, type ComunicadoRecibido } from "./tipos";

// The reads of any active account, with its own session. RLS shows an
// Empleado only the announcements addressed to it, but an Admin every one,
// so "received" always means comunicados_visibles(): the database's rule for
// the caller. Nothing here reads recipients, or another account's reads.

type Client = SupabaseClient<Database>;

async function visibles(client: Client): Promise<Set<string> | null> {
  const ids = await leerTodo<string>((desde, hasta) => client.rpc("comunicados_visibles").range(desde, hasta));
  return ids && new Set(ids);
}

const leyo = (version: number, lecturas: readonly { version: number }[]) => lecturas.some((lectura) => lectura.version === version);

// The ones addressed to the caller, newest first. Null when a read fails.
export async function listarRecibidos(client: Client, yo: string): Promise<ComunicadoRecibido[] | null> {
  const [mios, filas] = await Promise.all([
    visibles(client),
    leerTodo((desde, hasta) =>
      client
        .from("comunicados")
        .select("id, titulo, version, publicado_en, editado_en, comunicado_adjuntos(id), comunicado_lecturas(version)")
        .eq("comunicado_lecturas.profile_id", yo)
        .order("publicado_en", { ascending: false })
        .order("id")
        .range(desde, hasta),
    ),
  ]);
  if (!mios || !filas) return null;
  return filas
    .filter((fila) => mios.has(fila.id))
    .map((fila) => ({
      id: fila.id,
      titulo: fila.titulo,
      publicadoEn: fila.publicado_en,
      editadoEn: fila.editado_en,
      adjuntos: fila.comunicado_adjuntos.length,
      leido: leyo(fila.version, fila.comunicado_lecturas),
    }));
}

// The menu's count. Null when a read fails.
export async function contarSinLeer(client: Client, yo: string): Promise<number | null> {
  const [mios, filas] = await Promise.all([
    visibles(client),
    leerTodo((desde, hasta) =>
      client
        .from("comunicados")
        .select("id, version, comunicado_lecturas(version)")
        .eq("comunicado_lecturas.profile_id", yo)
        .order("id")
        .range(desde, hasta),
    ),
  ]);
  if (!mios || !filas) return null;
  return filas.filter((fila) => mios.has(fila.id) && !leyo(fila.version, fila.comunicado_lecturas)).length;
}

// One announcement the caller may read: addressed to it or, for an Admin,
// any. One it may not and one that does not exist are the same answer.
export async function cargarComunicado(client: Client, yo: string, id: string): Promise<ComunicadoDetalle | "no-encontrado" | null> {
  const [mios, { data, error }] = await Promise.all([
    visibles(client),
    client
      .from("comunicados")
      .select("id, titulo, cuerpo, version, publicado_en, editado_en, comunicado_adjuntos(id, nombre, subido_en), comunicado_lecturas(version)")
      .eq("id", id)
      .eq("comunicado_lecturas.profile_id", yo)
      .order("subido_en", { referencedTable: "comunicado_adjuntos" })
      .order("nombre", { referencedTable: "comunicado_adjuntos" })
      .order("id", { referencedTable: "comunicado_adjuntos" })
      .maybeSingle(),
  ]);
  if (error || !mios) return null;
  if (!data) return "no-encontrado";
  return {
    id: data.id,
    titulo: data.titulo,
    cuerpo: data.cuerpo,
    publicadoEn: data.publicado_en,
    editadoEn: data.editado_en,
    adjuntos: data.comunicado_adjuntos.map(({ id: adjuntoId, nombre }) => ({ id: adjuntoId, nombre })),
    porLeer: mios.has(data.id) && !leyo(data.version, data.comunicado_lecturas),
  };
}

// A 5-minute link to an attachment. RLS returns the row, and the storage
// policy signs the file, only when the caller sees its announcement (an
// Admin, any).
export async function urlAdjunto(client: Client, adjuntoId: string): Promise<ActionResult<{ url: string }>> {
  const fallo = { ok: false, error: copyComunicados.errors.verFallo } as const;
  const { data, error } = await client.from("comunicado_adjuntos").select("archivo_path").eq("id", adjuntoId).maybeSingle();
  if (error || !data) return fallo;
  const firmada = await client.storage.from(COMUNICADOS_BUCKET).createSignedUrl(data.archivo_path, SIGNED_URL_TTL_SECONDS);
  if (firmada.error || !firmada.data?.signedUrl) return fallo;
  return { ok: true, data: { url: firmada.data.signedUrl } };
}
