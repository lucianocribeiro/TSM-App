import { describe, expect, it } from "vitest";
import { admiteAguinaldo, MESES_AGUINALDO, ordenTipo, tiposDelMes, TIPOS_RECIBO } from "./tipo-recibo";

// CR-7: the receipt types and the months that take an aguinaldo.
describe("receipt types", () => {
  it("are the database enum, sueldo first", () => {
    expect(TIPOS_RECIBO).toEqual(["sueldo", "aguinaldo"]);
    expect(ordenTipo("sueldo")).toBeLessThan(ordenTipo("aguinaldo"));
  });

  it("an aguinaldo only in June and December", () => {
    expect(MESES_AGUINALDO).toEqual([6, 12]);
    for (let mes = 1; mes <= 12; mes++) {
      const junioODiciembre = mes === 6 || mes === 12;
      expect(admiteAguinaldo(mes), String(mes)).toBe(junioODiciembre);
      expect(tiposDelMes(mes), String(mes)).toEqual(junioODiciembre ? ["sueldo", "aguinaldo"] : ["sueldo"]);
    }
  });
});
