import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { MAXIMO_LISTADO, type NotificacionesPropias } from "./tipos";

type Client = SupabaseClient<Database>;

const sinLeerDe = (client: Client, yo: string) =>
  client.from("notificaciones").select("id", { count: "exact", head: true }).eq("destinatario_id", yo).is("leida_en", null);

// How many of the caller's own are unread; null when it cannot be read.
export async function contarSinLeer(client: Client, yo: string): Promise<number | null> {
  const { count, error } = await sinLeerDe(client, yo);
  return error ? null : count;
}

// The caller's own notifications, with the caller's session. RLS returns
// nobody else's, to an Admin either; the owner filter is here as well. Null
// when a read fails.
export async function cargarNotificaciones(
  client: Client,
  yo: string,
): Promise<NotificacionesPropias | null> {
  const [ultimas, sinLeer] = await Promise.all([
    client
      .from("notificaciones")
      .select("id, tipo, entidad_id, creada_en, leida_en")
      .eq("destinatario_id", yo)
      .order("creada_en", { ascending: false })
      .order("id")
      .limit(MAXIMO_LISTADO),
    sinLeerDe(client, yo),
  ]);
  if (ultimas.error || sinLeer.error || sinLeer.count === null) return null;
  return {
    items: (ultimas.data ?? []).map((fila) => ({
      id: fila.id,
      tipo: fila.tipo,
      entidadId: fila.entidad_id,
      creadaEn: fila.creada_en,
      leida: fila.leida_en !== null,
    })),
    noLeidas: sinLeer.count,
  };
}
