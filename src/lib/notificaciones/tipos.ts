import type { Database } from "@/lib/supabase/database.types";

export type NotificacionTipo = Database["public"]["Enums"]["notificacion_tipo"];

export type Notificacion = {
  id: string;
  tipo: NotificacionTipo;
  // The leave or announcement it is about.
  entidadId: string | null;
  creadaEn: string;
  leida: boolean;
};

// What the bell shows: the caller's latest notifications, newest first, and
// how many are unread in total (they may be more than the listed ones).
export type NotificacionesPropias = { items: Notificacion[]; noLeidas: number };

// How many notifications the panel lists.
export const MAXIMO_LISTADO = 20;

// Where each type leads: a leave's owner to its detail (F3-04), or to their
// list if the notification names no leave; an Admin to the request in
// Aprobaciones, or to its leaves (F3-05). An announcement's to it, or to the
// list if it names none (F3-08).
//
// DESDE_AVISO marks a visit that comes from a notification: an announcement
// deleted, or no longer addressed to the reader, then leads to the list and
// not to a not-found page.
const MIS_LICENCIAS_PATH = "/mis-licencias";
const miLicencia = (entidadId: string | null) => (entidadId ? `${MIS_LICENCIAS_PATH}/${entidadId}` : MIS_LICENCIAS_PATH);

export const DESDE_AVISO = "aviso";
const COMUNICADOS_PATH = "/comunicados";
const comunicado = (entidadId: string | null) => (entidadId ? `${COMUNICADOS_PATH}/${entidadId}?${DESDE_AVISO}=1` : COMUNICADOS_PATH);

const DESTINOS: Record<NotificacionTipo, (entidadId: string | null) => string> = {
  // Admins only.
  licencia_pendiente: (entidadId) => (entidadId ? `/aprobaciones/licencias/${entidadId}` : "/aprobaciones?tipo=licencias"),
  licencia_aprobada: miLicencia,
  licencia_rechazada: miLicencia,
  licencia_comprobante_pedido: miLicencia,
  comunicado_nuevo: comunicado,
  comunicado_editado: comunicado,
};

export function destinoDe({ tipo, entidadId }: Pick<Notificacion, "tipo" | "entidadId">): string {
  return DESTINOS[tipo](entidadId);
}
