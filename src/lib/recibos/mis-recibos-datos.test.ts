import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { ordenarRecibos } = await import("./mis-recibos-datos");

// CR-7: Mis Recibos lists newest period first and, within a period, the
// sueldo receipt before the aguinaldo.
const recibo = (id: string, anio: number, mes: number, tipo: "sueldo" | "aguinaldo") => ({
  id,
  tipo,
  anio,
  mes,
  estado: "pendiente" as const,
  firmadoAt: null,
});

describe("ordenarRecibos", () => {
  it("newest period first; sueldo before aguinaldo in the same period", () => {
    const lista = [
      recibo("jun-g", 2026, 6, "aguinaldo"),
      recibo("may", 2026, 5, "sueldo"),
      recibo("dic-25-g", 2025, 12, "aguinaldo"),
      recibo("jun-s", 2026, 6, "sueldo"),
      recibo("dic-25-s", 2025, 12, "sueldo"),
      recibo("jul", 2026, 7, "sueldo"),
    ];
    expect(ordenarRecibos(lista).map((r) => r.id)).toEqual(["jul", "jun-s", "jun-g", "may", "dic-25-s", "dic-25-g"]);
  });
});
