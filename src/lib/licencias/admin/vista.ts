import { copyLicencias } from "@/lib/copy/licencias";
import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import { formatCopy } from "@/lib/copy/format";
import { MAX_COMPROBANTES, type LicenciaEstado } from "../tipos";

const t = copyLicenciasAdmin;
export const MAX_MOTIVO = 500;

// The current state of a leave, as the Admin reads it.
export function etiquetaEstado(estado: LicenciaEstado): string {
  return estado === "comprobante_pedido" ? t.esperandoComprobante : copyLicencias.estados[estado];
}

export type AccionesLicencia = { aprobar: boolean; rechazar: boolean; pedirComprobante: boolean; adjuntar: boolean };

// What the Admin can do with a leave. The database functions check it again.
export function accionesDe(licencia: { estado: LicenciaEstado; propia: boolean; comprobantes: number }): AccionesLicencia {
  const { estado, propia } = licencia;
  const decide = !propia && (estado === "pendiente" || estado === "comprobante_pedido");
  return {
    aprobar: decide,
    rechazar: decide,
    pedirComprobante: decide && estado === "pendiente",
    adjuntar: !propia && admiteComprobanteAdmin(estado) && licencia.comprobantes < MAX_COMPROBANTES,
  };
}

export function admiteComprobanteAdmin(estado: LicenciaEstado): boolean {
  return estado === "pendiente" || estado === "comprobante_pedido" || estado === "aprobada";
}

export function validarMotivo(valor: string): { ok: true; motivo: string } | { ok: false; error: string } {
  const motivo = valor.trim();
  if (!motivo) return { ok: false, error: copyLicencias.errors.motivoRequerido };
  if (motivo.length > MAX_MOTIVO) return { ok: false, error: formatCopy(t.errors.motivoLargo, { max: String(MAX_MOTIVO) }) };
  return { ok: true, motivo };
}

// After entering a leave: how many of its files could not be attached.
export function textoCargada(fallidos: number): string {
  if (fallidos === 0) return t.exito.cargada;
  return fallidos === 1 ? t.exito.cargadaSinUno : formatCopy(t.exito.cargadaSinVarios, { n: String(fallidos) });
}
