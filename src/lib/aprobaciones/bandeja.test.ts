import { describe, expect, it } from "vitest";
import { armarBandeja, cuentaComoPendiente, filtrarBandeja, filtroDe, rutaFiltro, rutaItem, type EmpleadoFila } from "./bandeja";

const ADMIN = "admin-1";
const empleado = (id: string, estado: "activa" | "inactiva" = "activa"): EmpleadoFila => ({
  profile_id: id,
  nombres: "Prueba",
  apellido: id,
  legajos_laborales: { numero_legajo: `L-${id}` },
  profiles: { estado_cuenta: estado },
});

describe("armarBandeja", () => {
  const items = armarBandeja(
    [
      { id: "s2", created_at: "2026-09-20T10:00:00+00:00", solicitudes_cambio_items: [{ campo: "alergias" }, { campo: "cuil" }], legajos: empleado("e1") },
      { id: "s1", created_at: "2026-09-18T10:00:00+00:00", solicitudes_cambio_items: [{ campo: "hijos" }], legajos: empleado(ADMIN) },
    ],
    [{ id: "d1", tipo: "dni_frente", created_at: "2026-09-19T10:00:00+00:00", legajos: empleado("e2", "inactiva") }],
    ADMIN,
  );

  it("mixes requests and documents, oldest first", () => {
    expect(items.map((item) => item.id)).toEqual(["s1", "d1", "s2"]);
  });

  it("describes what is pending and who it belongs to", () => {
    expect(items[2]).toMatchObject({ clase: "solicitud", grupos: ["A", "D"], nombre: "Prueba e1", numeroLegajo: "L-e1", dadoDeBaja: false, propio: false });
    expect(items[1]).toMatchObject({ clase: "documento", tipo: "dni_frente", dadoDeBaja: true, profileId: "e2" });
    expect(items[0]).toMatchObject({ propio: true, grupos: ["C"] });
  });

  it("links each item to its detail", () => {
    expect(rutaItem({ clase: "solicitud", id: "x" })).toBe("/aprobaciones/solicitudes/x");
    expect(rutaItem({ clase: "documento", id: "y" })).toBe("/aprobaciones/documentos/y");
    expect(rutaItem({ clase: "licencia", id: "z" })).toBe("/aprobaciones/licencias/z");
  });
});

describe("leaves in the inbox (F3-05)", () => {
  const licencia = (id: string, dia: number, de: string, estado: "pendiente" | "comprobante_pedido") => ({
    id,
    tipo: "salud" as const,
    desde: "2027-01-04",
    hasta: "2027-01-05",
    estado,
    creada_en: `2026-09-${dia}T10:00:00+00:00`,
    licencia_comprobantes: [{ id: "c1" }, { id: "c2" }],
    empleado: empleado(de),
  });
  const items = armarBandeja(
    [{ id: "s1", created_at: "2026-09-18T10:00:00+00:00", solicitudes_cambio_items: [{ campo: "hijos" }], legajos: empleado(ADMIN) }],
    [],
    ADMIN,
    [licencia("l3", 20, ADMIN, "pendiente"), licencia("l1", 17, "e1", "pendiente"), licencia("l2", 19, "e2", "comprobante_pedido")],
  );

  it("mixes them with the rest, oldest first", () => {
    expect(items.map((item) => item.id)).toEqual(["l1", "s1", "l2", "l3"]);
    expect(items[0]).toMatchObject({ clase: "licencia", tipo: "salud", comprobantes: 2, propio: false, nombre: "Prueba e1" });
    expect(items[3]).toMatchObject({ propio: true });
  });

  it("counts other accounts' pending ones only; change requests always", () => {
    expect(items.filter(cuentaComoPendiente).map((item) => item.id)).toEqual(["l1", "s1"]);
  });

  it("filters by type, from the URL", () => {
    expect(filtrarBandeja(items, "todas")).toHaveLength(4);
    expect(filtrarBandeja(items, "legajo").map((item) => item.id)).toEqual(["s1"]);
    expect(filtrarBandeja(items, "licencias").map((item) => item.id)).toEqual(["l1", "l2", "l3"]);
    expect([undefined, "x", ["licencias"], "licencias", "legajo"].map(filtroDe)).toEqual(["todas", "todas", "todas", "licencias", "legajo"]);
    expect(rutaFiltro("todas")).toBe("/aprobaciones");
    expect(rutaFiltro("licencias")).toBe("/aprobaciones?tipo=licencias");
  });
});
