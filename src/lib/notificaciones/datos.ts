import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { MAXIMO_LISTADO, type NotificacionesPropias } from "./tipos";

// The caller's own notifications, with the caller's session. RLS returns
// nobody else's, to an Admin either; the owner filter is here as well. Null
// when a read fails.
export async function cargarNotificaciones(
  client: SupabaseClient<Database>,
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
    client
      .from("notificaciones")
      .select("id", { count: "exact", head: true })
      .eq("destinatario_id", yo)
      .is("leida_en", null),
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
