// Ausencias copy (F3-06): the Admin's monthly calendar of approved leaves.
// Admin only: the bundle check (scripts/bundle-mi-legajo.mjs) looks for these
// texts in the employee's client chunks. The menu entry and the Legajos card
// are in es-AR.ts; the leave types, dates and days in licencias.ts.

import type { Database } from "@/lib/supabase/database.types";

type LicenciaTipo = Database["public"]["Enums"]["licencia_tipo"];

export type CopyAusencias = {
  kicker: string;
  title: string;
  loading: string;
  // {mes}: the month's name, {anio}.
  mes: string;
  navegacion: { label: string; anterior: string; siguiente: string; hoy: string };
  filtros: { label: string; area: string; sucursal: string; tipo: string; todas: string; todos: string; limpiar: string };
  calendario: string;
  lista: string;
  persona: string;
  leyenda: string;
  // The short form of each type, for bars where its name does not fit.
  abreviaturas: Record<LicenciaTipo, string>;
  // Accessible names. {persona}, {tipo}, {desde}, {hasta}: dd/mm/aaaa.
  barra: string;
  barraUnDia: string;
  // {dia}: "sábado 2".
  diaHoy: string;
  hoy: string;
  finDeSemana: string;
  // {area}, {sucursal}.
  ubicacion: string;
  // {tipo}, {rango}, {dias}.
  licencia: string;
  desactivada: string;
  sinNombre: string;
  vacio: string;
  vacioConFiltros: string;
  fallo: string;
};

export const copyAusencias: CopyAusencias = {
  kicker: "Administración",
  title: "Ausencias",
  loading: "Cargando ausencias…",
  mes: "{mes} de {anio}",
  navegacion: { label: "Cambiar de mes", anterior: "Mes anterior", siguiente: "Mes siguiente", hoy: "Hoy" },
  filtros: {
    label: "Filtros de ausencias",
    area: "Área",
    sucursal: "Sucursal",
    tipo: "Tipo de licencia",
    todas: "Todas",
    todos: "Todos",
    limpiar: "Limpiar filtros",
  },
  calendario: "Calendario de ausencias de {mes}",
  lista: "Ausencias de {mes}",
  persona: "Persona",
  leyenda: "Referencias",
  abreviaturas: {
    vacaciones: "Vac",
    salud: "Sal",
    examen: "Exa",
    matrimonio: "Mat",
    maternidad_paternidad: "M/P",
    fallecimiento_familiar: "Fal",
  },
  barra: "{persona}, {tipo}, del {desde} al {hasta}",
  barraUnDia: "{persona}, {tipo}, el {desde}",
  diaHoy: "{dia}, hoy",
  hoy: "Hoy",
  finDeSemana: "Fin de semana",
  ubicacion: "{area} · {sucursal}",
  licencia: "{tipo} · {rango} ({dias})",
  desactivada: "Desactivada",
  sinNombre: "Sin nombre cargado",
  vacio: "No hay ausencias aprobadas en este mes.",
  vacioConFiltros: "No hay ausencias aprobadas en este mes con esos filtros.",
  fallo: "No pudimos cargar las ausencias. Actualizá la página para volver a intentar.",
};
