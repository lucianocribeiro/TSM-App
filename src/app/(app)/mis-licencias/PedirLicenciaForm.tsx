"use client";

import { copyLicencias } from "@/lib/copy/licencias";
import { pedirLicencia } from "./actions";
import { LicenciaForm } from "./LicenciaForm";
import { PASOS_SUBIDA } from "./subida-navegador";

const TEXTOS = { ...copyLicencias.formulario, sinRespuesta: copyLicencias.errors.pedirSinRespuesta };

type PedirLicenciaFormProps = {
  onVolver: () => void;
  // The leave exists; fallidos: how many of its files could not be attached.
  onPedida: (fallidos: number) => void;
};

// The caller's own request.
export function PedirLicenciaForm({ onVolver, onPedida }: PedirLicenciaFormProps) {
  return <LicenciaForm textos={TEXTOS} crear={pedirLicencia} pasos={PASOS_SUBIDA} onVolver={onVolver} onCreada={onPedida} />;
}
