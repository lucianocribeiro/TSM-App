import { describe, expect, it } from "vitest";
import { copyTiposRecibo } from "@/lib/copy/tipos-recibo";
import { Constants } from "@/lib/supabase/database.types";
import { ordenTipo, tiposDisponibles, TIPOS_RECIBO } from "./tipo-recibo";

// CR-8: the fixed list of receipt types, every type in every month, one
// receipt per type; one source for the list, the labels and the order.
describe("receipt types", () => {
  it("are exactly the database enum, in display order Sueldo, Vacaciones, Aguinaldo, Otro", () => {
    expect(TIPOS_RECIBO).toEqual(["sueldo", "vacaciones", "aguinaldo", "otro"]);
    expect([...TIPOS_RECIBO].sort()).toEqual([...Constants.public.Enums.recibo_tipo].sort());
    expect(TIPOS_RECIBO.map(ordenTipo)).toEqual([0, 1, 2, 3]);
  });

  it("have their es-AR short and full labels, and file name parts", () => {
    expect(TIPOS_RECIBO.map((tipo) => copyTiposRecibo.corto[tipo])).toEqual(["Sueldo", "Vacaciones", "Aguinaldo", "Otro"]);
    expect(TIPOS_RECIBO.map((tipo) => copyTiposRecibo.completo[tipo])).toEqual([
      "Recibo de sueldo",
      "Recibo de vacaciones",
      "Recibo de aguinaldo (SAC)",
      "Otro recibo",
    ]);
    expect(TIPOS_RECIBO.map((tipo) => copyTiposRecibo.archivo[tipo])).toEqual(["", "Vacaciones", "Aguinaldo", "Otro"]);
  });

  it("the types still free are the unused ones, in display order (Sueldo first when free)", () => {
    expect(tiposDisponibles([])).toEqual(["sueldo", "vacaciones", "aguinaldo", "otro"]);
    expect(tiposDisponibles(["aguinaldo"])).toEqual(["sueldo", "vacaciones", "otro"]);
    expect(tiposDisponibles(["sueldo", "otro"])).toEqual(["vacaciones", "aguinaldo"]);
    expect(tiposDisponibles(["otro", "sueldo", "aguinaldo", "vacaciones"])).toEqual([]);
  });
});
