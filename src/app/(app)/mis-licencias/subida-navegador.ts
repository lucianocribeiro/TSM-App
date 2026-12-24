import type { SubidaPasos } from "@/lib/licencias/subida";
import { LICENCIAS_BUCKET } from "@/lib/licencias/tipos";
import { createClient } from "@/lib/supabase/client";
import { descartarComprobanteLicencia, prepararComprobanteLicencia, registrarComprobanteLicencia } from "./actions";

export const ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

// The steps of a proof's upload in the browser: the file goes straight to
// Storage with the user's session, as the legajo documents.
export const PASOS_SUBIDA: SubidaPasos = {
  preparar: prepararComprobanteLicencia,
  subirArchivo: (path, archivo) =>
    createClient().storage.from(LICENCIAS_BUCKET).upload(path, archivo, { contentType: archivo.type, upsert: false }),
  registrar: registrarComprobanteLicencia,
  descartar: descartarComprobanteLicencia,
};
