import { describe, expect, it } from "vitest";
import { esPeriodoFuturo, mesActual } from "./mes-actual";

// CR-8 (D5): the current month is Argentina's (UTC-3), whatever the
// server's or the browser's time zone is.
describe("mesActual / esPeriodoFuturo", () => {
  it("is the Argentina month, across the year boundary", () => {
    // 01/01/2027 02:59 UTC is 31/12/2026 23:59 in Argentina.
    expect(mesActual(new Date("2027-01-01T02:59:00Z"))).toEqual({ anio: 2026, mes: 12 });
    // 01/01/2027 03:00 UTC is midnight in Argentina: January.
    expect(mesActual(new Date("2027-01-01T03:00:00Z"))).toEqual({ anio: 2027, mes: 1 });
  });

  it("refuses only a month after the current one", () => {
    const finDeAnio = new Date("2027-01-01T02:59:00Z");
    expect(esPeriodoFuturo({ anio: 2027, mes: 1 }, finDeAnio)).toBe(true);
    expect(esPeriodoFuturo({ anio: 2026, mes: 12 }, finDeAnio)).toBe(false);
    expect(esPeriodoFuturo({ anio: 2026, mes: 1 }, finDeAnio)).toBe(false);
    expect(esPeriodoFuturo({ anio: 2000, mes: 1 }, finDeAnio)).toBe(false);
    const enero = new Date("2027-01-01T03:00:00Z");
    expect(esPeriodoFuturo({ anio: 2027, mes: 1 }, enero)).toBe(false);
    expect(esPeriodoFuturo({ anio: 2027, mes: 2 }, enero)).toBe(true);
    expect(esPeriodoFuturo({ anio: 2028, mes: 1 }, enero)).toBe(true);
  });
});
