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

describe("Carga de recibos rows per receipt type (CR-7)", () => {
  const personas = [persona("a", "Ana", "Álvarez"), persona("b", "Beto", "Benítez")];
  const recibos = [
    { id: "s-a", empleado_id: "a", estado: "firmado" as const, tipo: "sueldo" as const },
    { id: "g-a", empleado_id: "a", estado: "pendiente" as const, tipo: "aguinaldo" as const },
    { id: "s-b", empleado_id: "b", estado: "pendiente" as const, tipo: "sueldo" as const },
  ];

  it("June and December: two slots per employee, sueldo first, each with its own state", () => {
    for (const mes of [6, 12]) {
      expect(armarFilasCarga(personas, recibos, mes).map((f) => [f.nombre, f.recibos])).toEqual([
        [
          "Ana Álvarez",
          [
            { tipo: "sueldo", estado: "firmado", reciboId: "s-a" },
            { tipo: "aguinaldo", estado: "cargado", reciboId: "g-a" },
          ],
        ],
        [
          "Beto Benítez",
          [
            { tipo: "sueldo", estado: "cargado", reciboId: "s-b" },
            { tipo: "aguinaldo", estado: "sin_recibo", reciboId: null },
          ],
        ],
      ]);
    }
  });

  it("other months: one sueldo slot, as before", () => {
    for (const mes of [1, 5, 7, 11]) {
      expect(armarFilasCarga(personas, recibos.filter((r) => r.tipo === "sueldo"), mes).map((f) => f.recibos)).toEqual([
        [{ tipo: "sueldo", estado: "firmado", reciboId: "s-a" }],
        [{ tipo: "sueldo", estado: "cargado", reciboId: "s-b" }],
      ]);
    }
  });
});
