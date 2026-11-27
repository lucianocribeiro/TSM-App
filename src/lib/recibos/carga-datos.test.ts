import { describe, expect, it, vi } from "vitest";
import { copyRecibos } from "@/lib/copy/recibos";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin/cuentas", () => ({ listarCuentas: async () => ({ ok: true, data: [] }) }));

const { armarFilasCarga, nombreVisible, ordenarPersonas } = await import("./carga-datos");

// Invented names only.
const persona = (id: string, nombres: string | null, apellido: string | null, email: string | null = null) => ({ id, nombres, apellido, email });

describe("Carga de recibos rows", () => {
  it("sorts by surname, then first names, accents ignored; people without a name go last", () => {
    const filas = [
      persona("1", "Zoe", "Ñandú"),
      persona("2", "Ana", "Álvarez"),
      persona("3", null, null, "sin.nombre@mitsm.test"),
      persona("4", "Bruno", "Alvarez"),
      persona("5", "Carla", "Benítez"),
    ];
    expect(ordenarPersonas(filas).map((p) => p.id)).toEqual(["2", "4", "5", "1", "3"]);
  });

  it("shows the name, else the email, else the fallback; never an id", () => {
    expect(nombreVisible(persona("x", "Ana", "Pérez"))).toBe("Ana Pérez");
    expect(nombreVisible(persona("x", null, null, "ana@mitsm.test"))).toBe("ana@mitsm.test");
    expect(nombreVisible(persona("x", " ", null, ""))).toBe(copyRecibos.usuarioNoDisponible);
  });
});

describe("Carga de recibos rows per receipt (CR-8)", () => {
  const conDni = (p: ReturnType<typeof persona>, dni = true) => ({ ...p, conDni: dni });
  const personas = [conDni(persona("a", "Ana", "Álvarez")), conDni(persona("b", "Beto", "Benítez")), conDni(persona("c", "Carla", "Cruz"))];
  const recibos = [
    { id: "o-a", empleado_id: "a", estado: "pendiente" as const, tipo: "otro" as const },
    { id: "s-a", empleado_id: "a", estado: "firmado" as const, tipo: "sueldo" as const },
    { id: "v-a", empleado_id: "a", estado: "pendiente" as const, tipo: "vacaciones" as const },
    { id: "s-b", empleado_id: "b", estado: "pendiente" as const, tipo: "sueldo" as const },
  ];

  it("one line per existing receipt, in type order; the dropdown offers only the free types, Sueldo first", () => {
    const filas = armarFilasCarga(personas, recibos, new Set(["v-a"]));
    expect(filas.map((f) => [f.nombre, f.recibos, f.disponibles])).toEqual([
      [
        "Ana Álvarez",
        [
          { tipo: "sueldo", estado: "firmado", reciboId: "s-a", conFirma: true },
          // Pending now, signed before a replacement: still conFirma (no Quitar).
          { tipo: "vacaciones", estado: "cargado", reciboId: "v-a", conFirma: true },
          { tipo: "otro", estado: "cargado", reciboId: "o-a", conFirma: false },
        ],
        ["aguinaldo"],
      ],
      ["Beto Benítez", [{ tipo: "sueldo", estado: "cargado", reciboId: "s-b", conFirma: false }], ["vacaciones", "aguinaldo", "otro"]],
      // No receipt: no line ("Sin recibo"), every type free, Sueldo first.
      ["Carla Cruz", [], ["sueldo", "vacaciones", "aguinaldo", "otro"]],
    ]);
  });

  it("an account without a DNI in its legajo is flagged (no upload controls)", () => {
    const filas = armarFilasCarga([conDni(persona("a", "Ana", "Álvarez"), false), personas[1]], []);
    expect(filas.map((f) => [f.nombre, f.sinDni])).toEqual([
      ["Ana Álvarez", true],
      ["Beto Benítez", false],
    ]);
  });
});
