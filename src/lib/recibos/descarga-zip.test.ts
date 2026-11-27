import { beforeEach, describe, expect, it, vi } from "vitest";
import { copyRecibos } from "@/lib/copy/recibos";

vi.mock("server-only", () => ({}));

const { baseNombreEntrada, nombresUnicos, nombreZip, planDescarga, zipDelPeriodo } = await import("./descarga-zip");

// CR-9: the file names, the selection of the current files and the loader's
// refusals and all-or-nothing reads, with the database and Storage replaced.
// Invented names only.

const e = copyRecibos.descargarTodos.errors;
const PERIODO = "33333333-3333-4333-8333-333333333333";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ruta = (empleado: string, archivo: string) => `${empleado}/${PERIODO}/${archivo}.pdf`;
const ARCHIVO = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("names", () => {
  const base = { apellido: "Pérez", nombres: "Ana María", anio: 2026, mes: 3, firmado: true } as const;

  it("is {Apellido}-{Nombre}-{Tipo}-MM-AAAA for the four types; -sin-firmar when not signed", () => {
    expect(baseNombreEntrada({ ...base, tipo: "sueldo" })).toBe("Perez-Ana-Maria-Sueldo-03-2026");
    expect(baseNombreEntrada({ ...base, tipo: "vacaciones" })).toBe("Perez-Ana-Maria-Vacaciones-03-2026");
    expect(baseNombreEntrada({ ...base, tipo: "aguinaldo" })).toBe("Perez-Ana-Maria-Aguinaldo-03-2026");
    expect(baseNombreEntrada({ ...base, tipo: "otro", firmado: false })).toBe("Perez-Ana-Maria-Otro-03-2026-sin-firmar");
  });

  it("is ASCII only: accents and ñ dropped, spaces and symbols to -", () => {
    expect(baseNombreEntrada({ ...base, apellido: "Muñoz D'Alessandro", nombres: " Zoë  Íñigo ", tipo: "sueldo" })).toBe(
      "Munoz-D-Alessandro-Zoe-Inigo-Sueldo-03-2026",
    );
  });

  it("without a name: one part alone, or the fallback; never an id", () => {
    expect(baseNombreEntrada({ ...base, nombres: null, tipo: "sueldo" })).toBe("Perez-Sueldo-03-2026");
    expect(baseNombreEntrada({ ...base, apellido: "  ", nombres: null, tipo: "sueldo", firmado: false })).toBe(
      "Usuario-no-disponible-Sueldo-03-2026-sin-firmar",
    );
  });

  it("a repeated name gets -2, -3… (case ignored)", () => {
    expect(nombresUnicos(["Perez-Ana-Sueldo-03-2026", "perez-ana-sueldo-03-2026", "Perez-Ana-Sueldo-03-2026", "Otro"])).toEqual([
      "Perez-Ana-Sueldo-03-2026.pdf",
      "perez-ana-sueldo-03-2026-2.pdf",
      "Perez-Ana-Sueldo-03-2026-3.pdf",
      "Otro.pdf",
    ]);
  });

  it("the ZIP is Recibos-MM-AAAA.zip", () => {
    expect(nombreZip({ anio: 2026, mes: 3 })).toBe("Recibos-03-2026.zip");
  });
});

describe("planDescarga: one current file per receipt", () => {
  const recibos = [
    { id: "r-vac-a", empleado_id: A, tipo: "vacaciones" as const, estado: "pendiente" as const, archivo_path: ruta(A, ARCHIVO(2)) },
    { id: "r-sue-a", empleado_id: A, tipo: "sueldo" as const, estado: "firmado" as const, archivo_path: ruta(A, ARCHIVO(1)) },
    { id: "r-sue-b", empleado_id: B, tipo: "sueldo" as const, estado: "pendiente" as const, archivo_path: ruta(B, ARCHIVO(3)) },
    { id: "r-sue-c", empleado_id: C, tipo: "sueldo" as const, estado: "firmado" as const, archivo_path: ruta(C, ARCHIVO(4)) },
  ];
  const legajos = [
    { profile_id: A, nombres: "Ana", apellido: "Álvarez" },
    { profile_id: B, nombres: "Ana", apellido: "Alvarez" },
  ];

  it("signed: the current (signed) file; unsigned: the original with -sin-firmar; by surname, then type; collisions numbered", () => {
    expect(planDescarga({ anio: 2026, mes: 11 }, recibos, legajos)).toEqual([
      { reciboId: "r-sue-a", path: ruta(A, ARCHIVO(1)), nombre: "Alvarez-Ana-Sueldo-11-2026.pdf" },
      { reciboId: "r-vac-a", path: ruta(A, ARCHIVO(2)), nombre: "Alvarez-Ana-Vacaciones-11-2026-sin-firmar.pdf" },
      { reciboId: "r-sue-b", path: ruta(B, ARCHIVO(3)), nombre: "Alvarez-Ana-Sueldo-11-2026-sin-firmar.pdf" },
      // No legajo name: the fallback, last.
      { reciboId: "r-sue-c", path: ruta(C, ARCHIVO(4)), nombre: "Usuario-no-disponible-Sueldo-11-2026.pdf" },
    ]);
  });

  it("two accounts with the same name and file name get -2", () => {
    const iguales = [
      { id: "1", empleado_id: A, tipo: "sueldo" as const, estado: "firmado" as const, archivo_path: ruta(A, ARCHIVO(1)) },
      { id: "2", empleado_id: B, tipo: "sueldo" as const, estado: "firmado" as const, archivo_path: ruta(B, ARCHIVO(2)) },
    ];
    const mismos = [
      { profile_id: A, nombres: "Ana", apellido: "Pérez" },
      { profile_id: B, nombres: "Ana", apellido: "Perez" },
    ];
    expect(planDescarga({ anio: 2026, mes: 11 }, iguales, mismos).map((p) => p.nombre)).toEqual([
      "Perez-Ana-Sueldo-11-2026.pdf",
      "Perez-Ana-Sueldo-11-2026-2.pdf",
    ]);
  });
});

// ---------------------------------------------------------------------------
// zipDelPeriodo with a session client double
// ---------------------------------------------------------------------------
type Respuesta = { data: unknown; error: unknown };
function cliente(tablas: Record<string, Respuesta>, archivos: Record<string, Uint8Array | null>) {
  const tablasLeidas: string[] = [];
  const descargas: string[] = [];
  const consulta = (tabla: string) => {
    tablasLeidas.push(tabla);
    const cadena: Record<string, unknown> = {};
    for (const metodo of ["select", "eq", "in", "neq", "order"]) cadena[metodo] = () => cadena;
    cadena.maybeSingle = async () => tablas[tabla] ?? { data: null, error: null };
    cadena.then = (ok: (r: Respuesta) => unknown) => Promise.resolve(tablas[tabla] ?? { data: [], error: null }).then(ok);
    return cadena;
  };
  return {
    client: {
      from: consulta,
      storage: {
        from: () => ({
          download: async (path: string) => {
            descargas.push(path);
            const bytes = archivos[path];
            return bytes ? { data: new Blob([bytes as BlobPart]), error: null } : { data: null, error: { message: "not found" } };
          },
        }),
      },
    } as never,
    tablasLeidas,
    descargas,
  };
}

const periodo = (estado: string) => ({ data: { id: PERIODO, anio: 2026, mes: 11, estado }, error: null });
const sueldoA = { id: "r1", empleado_id: A, tipo: "sueldo", estado: "firmado", archivo_path: ruta(A, ARCHIVO(1)) };
const vacA = { id: "r2", empleado_id: A, tipo: "vacaciones", estado: "pendiente", archivo_path: ruta(A, ARCHIVO(2)) };
const tablasBase = (estado = "publicado") => ({
  recibo_periodos: periodo(estado),
  recibos: { data: [sueldoA, vacA], error: null },
  legajos: { data: [{ profile_id: A, nombres: "Ana", apellido: "Gómez" }], error: null },
});
const bytes = (s: string) => new TextEncoder().encode(s);

describe("zipDelPeriodo", () => {
  it("reads only the current receipts (never the history), both files, and answers the ZIP for a published or closed period", async () => {
    for (const estado of ["publicado", "cerrado"]) {
      const { client, tablasLeidas, descargas } = cliente(tablasBase(estado), {
        [sueldoA.archivo_path]: bytes("firmado"),
        [vacA.archivo_path]: bytes("original"),
      });
      const zip = await zipDelPeriodo(client, PERIODO, new Date("2026-11-27T12:00:00Z"));
      expect(zip).toMatchObject({ ok: true, nombre: "Recibos-11-2026.zip" });
      expect(tablasLeidas).not.toContain("recibo_historial");
      expect(descargas.sort()).toEqual([sueldoA.archivo_path, vacA.archivo_path].sort());
    }
  });

  it("refuses an unknown period (404), a draft (409) and a period without receipts (409) before any file read", async () => {
    const desconocido = cliente({ ...tablasBase(), recibo_periodos: { data: null, error: null } }, {});
    expect(await zipDelPeriodo(desconocido.client, PERIODO)).toEqual({ ok: false, status: 404, error: e.inexistente });
    const borrador = cliente(tablasBase("borrador"), {});
    expect(await zipDelPeriodo(borrador.client, PERIODO)).toEqual({ ok: false, status: 409, error: e.borrador });
    const vacio = cliente({ ...tablasBase(), recibos: { data: [], error: null } }, {});
    expect(await zipDelPeriodo(vacio.client, PERIODO)).toEqual({ ok: false, status: 409, error: e.sinRecibos });
    expect([...desconocido.descargas, ...borrador.descargas, ...vacio.descargas]).toEqual([]);
  });

  it("all or nothing: one unreadable file fails the whole request, logged with UUIDs only", async () => {
    const { client } = cliente(tablasBase(), { [sueldoA.archivo_path]: bytes("firmado"), [vacA.archivo_path]: null });
    expect(await zipDelPeriodo(client, PERIODO)).toEqual({ ok: false, status: 500, error: e.lectura });
    const registro = vi.mocked(console.error).mock.calls.flat().map(String).join(" ");
    expect(registro).not.toMatch(/Gómez|Gomez|Ana|\.pdf/);
  });

  it("a failed read of the period or the receipts is a generic error", async () => {
    const roto = cliente({ ...tablasBase(), recibos: { data: null, error: { message: "x" } } }, {});
    expect(await zipDelPeriodo(roto.client, PERIODO)).toEqual({ ok: false, status: 500, error: e.fallo });
  });
});
