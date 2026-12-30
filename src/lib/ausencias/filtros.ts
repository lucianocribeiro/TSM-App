import { LICENCIA_TIPOS, type LicenciaTipo } from "@/lib/licencias/tipos";
import { esMes, mesDe } from "./mes";

// The month and the filters of /ausencias, which live in the URL. Pure;
// shared by the page and the filter controls.

// "" = any value. Área and Sucursal by Configuración item id.
export type FiltrosAusencias = { area: string; sucursal: string; tipo: LicenciaTipo | "" };
export const SIN_FILTROS: FiltrosAusencias = { area: "", sucursal: "", tipo: "" };

export type ParametrosUrl = Record<string, string | string[] | undefined>;
type Opciones = readonly { value: string }[];

export function hayFiltros(filtros: FiltrosAusencias): boolean {
  return Boolean(filtros.area || filtros.sucursal || filtros.tipo);
}

// The month asked for; the current one when it is missing or malformed.
export function mesPedido(params: ParametrosUrl, hoy: string): string {
  return esMes(params.mes) ? params.mes : mesDe(hoy);
}

const conocido = (valor: unknown, opciones: Opciones): string =>
  typeof valor === "string" && opciones.some((opcion) => opcion.value === valor) ? valor : "";

// Only values the filters offer; anything else is no filter.
export function filtrosPedidos(params: ParametrosUrl, opciones: { area: Opciones; sucursal: Opciones }): FiltrosAusencias {
  return {
    area: conocido(params.area, opciones.area),
    sucursal: conocido(params.sucursal, opciones.sucursal),
    tipo: LICENCIA_TIPOS.find((tipo) => tipo === params.tipo) ?? "",
  };
}

export function urlAusencias(mes: string, filtros: FiltrosAusencias = SIN_FILTROS): string {
  const params = new URLSearchParams({ mes });
  for (const clave of ["area", "sucursal", "tipo"] as const) if (filtros[clave]) params.set(clave, filtros[clave]);
  return `/ausencias?${params}`;
}
