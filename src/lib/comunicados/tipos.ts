import type { Database } from "@/lib/supabase/database.types";

// Comunicados internos (F3-08): what an active account gets of the ones
// addressed to it. Never who else got it, nor its Área or Sucursal
// (Constitution §4, §14): those types are in ./admin.

export type ComunicadoAudiencia = Database["public"]["Enums"]["comunicado_audiencia"];

export const COMUNICADOS_BUCKET = "comunicados";
export const COMUNICADOS_PATH = "/comunicados";

export type ComunicadoRecibido = {
  id: string;
  titulo: string;
  publicadoEn: string;
  editadoEn: string | null;
  adjuntos: number;
  leido: boolean;
};

// The name of the file the Admin chose (CR-12): text, never a path.
export type Adjunto = { id: string; nombre: string };

export type ComunicadoDetalle = {
  id: string;
  titulo: string;
  cuerpo: string;
  publicadoEn: string;
  editadoEn: string | null;
  adjuntos: Adjunto[];
  // Addressed to the caller and its current version not read yet.
  porLeer: boolean;
};
