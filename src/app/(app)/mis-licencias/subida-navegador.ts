import { subirArchivo } from "@/lib/licencias/navegador";
import type { SubidaPasos } from "@/lib/licencias/subida";
import { descartarComprobanteLicencia, prepararComprobanteLicencia, registrarComprobanteLicencia } from "./actions";

// The steps of a proof's upload by the leave's owner.
export const PASOS_SUBIDA: SubidaPasos = {
  preparar: prepararComprobanteLicencia,
  subirArchivo,
  registrar: registrarComprobanteLicencia,
  descartar: descartarComprobanteLicencia,
};
