import { copyAusencias } from "@/lib/copy/ausencias";
import { formatCopy } from "@/lib/copy/format";

// Months as AAAA-MM and calendar days as AAAA-MM-DD. Pure: every
// calculation is in UTC on dates without a time, so no time zone moves a
// day; "today" comes from hoyEnArgentina (src/lib/legajo/fechas.ts).

// The years the calendar opens; anything else in the URL is ignored.
const ANIO_MIN = 2000;
const ANIO_MAX = 2100;

const NOMBRE_MES = new Intl.DateTimeFormat("es-AR", { month: "long", timeZone: "UTC" });
const NOMBRE_DIA = new Intl.DateTimeFormat("es-AR", { weekday: "long", timeZone: "UTC" });

export function esMes(valor: unknown): valor is string {
  if (typeof valor !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(valor)) return false;
  const anio = Number(valor.slice(0, 4));
  return anio >= ANIO_MIN && anio <= ANIO_MAX;
}

export function mesDe(fecha: string): string {
  return fecha.slice(0, 7);
}

function partes(mes: string): { anio: number; indice: number } {
  return { anio: Number(mes.slice(0, 4)), indice: Number(mes.slice(5, 7)) - 1 };
}

export function diasDelMes(mes: string): number {
  const { anio, indice } = partes(mes);
  return new Date(Date.UTC(anio, indice + 1, 0)).getUTCDate();
}

export function limitesDelMes(mes: string): { primero: string; ultimo: string } {
  return { primero: `${mes}-01`, ultimo: `${mes}-${String(diasDelMes(mes)).padStart(2, "0")}` };
}

// The month some months away, or null past the years the calendar opens.
export function mesVecino(mes: string, distancia: number): string | null {
  const { anio, indice } = partes(mes);
  const vecino = new Date(Date.UTC(anio, indice + distancia, 1)).toISOString().slice(0, 7);
  return esMes(vecino) ? vecino : null;
}

// "Enero de 2027".
export function tituloMes(mes: string): string {
  const { anio, indice } = partes(mes);
  const nombre = NOMBRE_MES.format(new Date(Date.UTC(anio, indice, 1)));
  return formatCopy(copyAusencias.mes, { mes: nombre.charAt(0).toUpperCase() + nombre.slice(1), anio: String(anio) });
}

export type Dia = { numero: number; nombre: string; finDeSemana: boolean; hoy: boolean };

export function diasDe(mes: string, hoy: string): Dia[] {
  const { anio, indice } = partes(mes);
  return Array.from({ length: diasDelMes(mes) }, (_, i) => {
    const fecha = new Date(Date.UTC(anio, indice, i + 1));
    return {
      numero: i + 1,
      nombre: NOMBRE_DIA.format(fecha),
      finDeSemana: fecha.getUTCDay() === 0 || fecha.getUTCDay() === 6,
      hoy: fecha.toISOString().slice(0, 10) === hoy,
    };
  });
}

export type Tramo = {
  // First and last day of the leave inside the month (1 to 31).
  inicio: number;
  fin: number;
  // It started before the month, or ends after it.
  sigueAntes: boolean;
  sigueDespues: boolean;
};

// The days of a leave that fall in the month, both ends included. Null when
// none does.
export function tramoEnMes(licencia: { desde: string; hasta: string }, mes: string): Tramo | null {
  const { primero, ultimo } = limitesDelMes(mes);
  if (licencia.desde > ultimo || licencia.hasta < primero) return null;
  const sigueAntes = licencia.desde < primero;
  const sigueDespues = licencia.hasta > ultimo;
  return {
    inicio: sigueAntes ? 1 : Number(licencia.desde.slice(8)),
    fin: sigueDespues ? diasDelMes(mes) : Number(licencia.hasta.slice(8)),
    sigueAntes,
    sigueDespues,
  };
}
