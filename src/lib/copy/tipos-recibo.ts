// The receipt type labels (CR-8), shared by the Admin receipts screens, Mis
// Recibos and the server (download file names). One source: no other module
// spells a type out.

import type { Database } from "@/lib/supabase/database.types";

type TipoRecibo = Database["public"]["Enums"]["recibo_tipo"];

export type CopyTiposRecibo = {
  // Short labels: the type dropdown, the type of a line.
  corto: Record<TipoRecibo, string>;
  // Full names: Mis Recibos items, dialog titles.
  completo: Record<TipoRecibo, string>;
  // The type part of a download file name (ASCII; none for Sueldo).
  archivo: Record<TipoRecibo, string>;
};

export const copyTiposRecibo: CopyTiposRecibo = {
  corto: { sueldo: "Sueldo", vacaciones: "Vacaciones", aguinaldo: "Aguinaldo", otro: "Otro" },
  completo: {
    sueldo: "Recibo de sueldo",
    vacaciones: "Recibo de vacaciones",
    aguinaldo: "Recibo de aguinaldo (SAC)",
    otro: "Otro recibo",
  },
  archivo: { sueldo: "", vacaciones: "Vacaciones", aguinaldo: "Aguinaldo", otro: "Otro" },
};
