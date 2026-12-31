import type { Opcion } from "@/lib/legajo/laborales";
import type { Adjunto, ComunicadoAudiencia } from "../tipos";

// What only an Admin gets of the announcements (F3-08).

export const MAX_TITULO = 150;
export const MAX_CUERPO = 10_000;
export const MAX_ADJUNTOS = 5;
export const AUDIENCIAS = ["todas", "area", "sucursal", "personas"] as const satisfies readonly ComunicadoAudiencia[];

export const GESTION_PATH = "/comunicados/gestion";

// An uploaded file to attach, with the name to show for it.
export type AdjuntoNuevo = { path: string; nombre: string };

export type ComunicadoGestion = {
  id: string;
  titulo: string;
  audiencia: string;
  publicadoEn: string;
  editadoEn: string | null;
  adjuntos: Adjunto[];
  // Of the active accounts that see it today (alcance), how many read the
  // current version.
  leyeron: number;
  alcance: number;
};

// An account to choose. The name as shown: the legajo's, else the email.
export type Persona = { id: string; nombre: string; numeroLegajo: string | null; activa: boolean };

export type OpcionesFormulario = { areas: Opcion[]; sucursales: Opcion[]; personas: Persona[] };

export type ComunicadoCampos = {
  titulo: string;
  cuerpo: string;
  audiencia: ComunicadoAudiencia;
  // The list item, "" unless the audience is that one.
  area: string;
  sucursal: string;
  personas: string[];
};

export type ComunicadoEdicion = { id: string; campos: ComunicadoCampos; elegidas: Persona[]; adjuntos: Adjunto[] };

export type Lecturas = {
  titulo: string;
  leyeron: { nombre: string; leidoEn: string }[];
  faltan: string[];
};
