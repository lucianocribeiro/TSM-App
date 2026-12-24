import { subirArchivo } from "@/lib/licencias/navegador";
import type { SubidaPasos } from "@/lib/licencias/subida";
import { descartarComprobanteAdmin, prepararComprobanteAdmin, registrarComprobanteAdmin } from "./actions";

// The steps of a proof's upload by an Admin, to someone else's leave.
export const PASOS_SUBIDA_ADMIN: SubidaPasos = {
  preparar: prepararComprobanteAdmin,
  subirArchivo,
  registrar: registrarComprobanteAdmin,
  descartar: descartarComprobanteAdmin,
};
