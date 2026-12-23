import { HOME_PATH } from "@/lib/auth/gate";
import type { Database } from "@/lib/supabase/database.types";

export type NotificacionTipo = Database["public"]["Enums"]["notificacion_tipo"];

export type Notificacion = {
  id: string;
  tipo: NotificacionTipo;
  creadaEn: string;
  leida: boolean;
};

// What the bell shows: the caller's latest notifications, newest first, and
// how many are unread in total (they may be more than the listed ones).
export type NotificacionesPropias = { items: Notificacion[]; noLeidas: number };

// How many notifications the panel lists.
export const MAXIMO_LISTADO = 20;

// Where each type leads. The leave and announcement pages do not exist yet:
// until then each type points to a page its recipient's role can open. F3-04,
// F3-05 and F3-08 update this map (PRD Fase 3 §5).
export const DESTINOS: Record<NotificacionTipo, string> = {
  // Admins only.
  licencia_pendiente: "/aprobaciones",
  licencia_aprobada: HOME_PATH,
  licencia_rechazada: HOME_PATH,
  licencia_comprobante_pedido: HOME_PATH,
  comunicado_nuevo: HOME_PATH,
};
