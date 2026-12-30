// Notifications copy (F3-02): the bell, its panel, and the text of each type.
// The database stores no text: a notification's text is the one of its type.

import type { Database } from "@/lib/supabase/database.types";

type NotificacionTipo = Database["public"]["Enums"]["notificacion_tipo"];

export type CopyNotificaciones = {
  titulo: string;
  // The bell's accessible name (after the approvals count, for an Admin).
  sinLeer: string;
  marcaNoLeida: string;
  marcarTodas: string;
  vacio: string;
  cargaFallo: string;
  ahora: string;
  tipos: Record<NotificacionTipo, string>;
  errors: {
    noEncontrada: string;
    marcarFallo: string;
  };
};

export const copyNotificaciones: CopyNotificaciones = {
  titulo: "Notificaciones",
  sinLeer: "Notificaciones: {n} sin leer",
  marcaNoLeida: "Sin leer",
  marcarTodas: "Marcar todas como leídas",
  vacio: "No tenés notificaciones.",
  cargaFallo: "No pudimos cargar tus notificaciones. Actualizá la página para volver a intentar.",
  ahora: "ahora",
  tipos: {
    licencia_pendiente: "Hay un pedido de licencia para revisar.",
    licencia_aprobada: "Tu pedido de licencia fue aprobado.",
    licencia_rechazada: "Tu pedido de licencia fue rechazado.",
    licencia_comprobante_pedido: "Te pidieron un comprobante para tu licencia. Adjuntalo para seguir con el pedido.",
    comunicado_nuevo: "Hay un comunicado nuevo.",
    comunicado_editado: "Se actualizó un comunicado.",
  },
  errors: {
    noEncontrada: "No encontramos esa notificación. Actualizá la página.",
    marcarFallo: "No pudimos actualizar tus notificaciones. Volvé a intentar en unos minutos.",
  },
};
