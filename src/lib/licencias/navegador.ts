import { createClient } from "@/lib/supabase/client";
import type { SubidaPasos } from "./subida";
import { LICENCIAS_BUCKET } from "./tipos";

// The browser's part of a proof's upload, for the leave's owner and for an
// Admin: the file goes straight to Storage with the user's session, as the
// legajo documents. Each side adds its own Server Actions.

export const ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

export const subirArchivo: SubidaPasos["subirArchivo"] = (path, archivo) =>
  createClient().storage.from(LICENCIAS_BUCKET).upload(path, archivo, { contentType: archivo.type, upsert: false });
