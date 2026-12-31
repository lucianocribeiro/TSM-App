import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { formatCopy } from "@/lib/copy/format";
import type { ComunicadoAudiencia } from "../tipos";

// Who sees an announcement today, for the Admin's counts. Mirrors the
// database's rule (interno.comunicado_alcanza), which only answers for the
// caller. Pure.

export type Audiencia = {
  audiencia: ComunicadoAudiencia;
  areaId: string | null;
  sucursalId: string | null;
  destinatarios: ReadonlySet<string>;
};

export type Cuenta = { profileId: string; areaId: string | null; sucursalId: string | null; estadoCuenta: "activa" | "inactiva" };

export function alcanza({ audiencia, areaId, sucursalId, destinatarios }: Audiencia, cuenta: Cuenta): boolean {
  if (cuenta.estadoCuenta !== "activa") return false;
  switch (audiencia) {
    case "todas":
      return true;
    case "area":
      return areaId !== null && cuenta.areaId === areaId;
    case "sucursal":
      return sucursalId !== null && cuenta.sucursalId === sucursalId;
    case "personas":
      return destinatarios.has(cuenta.profileId);
  }
}

const t = copyComunicadosAdmin;

export function textoAudiencia({ audiencia, areaId, sucursalId, destinatarios }: Audiencia, nombreItem: (id: string) => string | undefined): string {
  const nombre = (id: string | null) => (id && nombreItem(id)) || t.audiencia.sinNombre;
  switch (audiencia) {
    case "todas":
      return t.audiencia.todas;
    case "area":
      return formatCopy(t.audiencia.area, { nombre: nombre(areaId) });
    case "sucursal":
      return formatCopy(t.audiencia.sucursal, { nombre: nombre(sucursalId) });
    case "personas":
      return destinatarios.size === 1 ? t.audiencia.persona : formatCopy(t.audiencia.personas, { n: String(destinatarios.size) });
  }
}

export function textoLeidoPor(leyeron: number, alcance: number): string {
  return formatCopy(t.leidoPor, { x: String(leyeron), y: String(alcance) });
}
