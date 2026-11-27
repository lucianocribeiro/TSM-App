// The current month in Argentina's time zone, whatever the server's or the
// browser's zone is (CR-8, decision D5: no period later than it). Pure;
// shared by the period Server Action and the "Nuevo período" month picker.
// The database (recibo_periodo_crear) is the final guard.

const MES_ARGENTINA = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "numeric",
  timeZone: "America/Argentina/Buenos_Aires",
});

export type MesAnio = { anio: number; mes: number };

export function mesActual(ahora: Date = new Date()): MesAnio {
  const partes = MES_ARGENTINA.formatToParts(ahora);
  const valor = (tipo: "year" | "month") => Number(partes.find((p) => p.type === tipo)?.value);
  return { anio: valor("year"), mes: valor("month") };
}

// Later than the current month (Argentina time).
export function esPeriodoFuturo(periodo: MesAnio, ahora: Date = new Date()): boolean {
  const actual = mesActual(ahora);
  return periodo.anio * 12 + periodo.mes > actual.anio * 12 + actual.mes;
}
