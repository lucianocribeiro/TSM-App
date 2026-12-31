import { createClient } from "@/lib/supabase/client";
import { COMUNICADOS_BUCKET } from "../tipos";
import type { EnvioPasos } from "./envio";

// The file goes straight to Storage with the Admin's session.
export const subirArchivo: EnvioPasos["subirArchivo"] = (path, archivo) =>
  createClient().storage.from(COMUNICADOS_BUCKET).upload(path, archivo, { contentType: archivo.type, upsert: false });
