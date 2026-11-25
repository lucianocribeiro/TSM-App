import { beforeEach, describe, expect, it, vi } from "vitest";
import { copyRecibos } from "@/lib/copy/recibos";

// CR-7: the upload inputs carry the receipt type, required, one of the
// enum, in a strict schema (no unknown key). The guard and the server logic
// are replaced; the end-to-end boundary is tests/integration/acciones-frontera.test.ts.

const mocks = vi.hoisted(() => ({ preparar: vi.fn(), registrar: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/auth/require-role", () => ({ sessionWithRole: async () => ({ id: "admin-id" }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/recibos/carga", () => ({
  prepararSubida: (...a: unknown[]) => mocks.preparar(...a),
  registrar: (...a: unknown[]) => mocks.registrar(...a),
  descartar: vi.fn(),
  mensajeDeFuncion: vi.fn(),
  urlRecibo: vi.fn(),
}));

const { prepararSubidaRecibo, registrarRecibo } = await import("./actions");

const e = copyRecibos.errors;
const PERIODO = "33333333-3333-4333-8333-333333333333";
const EMPLEADO = "22222222-2222-4222-8222-222222222222";
const subida = { periodoId: PERIODO, empleadoId: EMPLEADO, tipo: "sueldo", tamano: 10, tipoArchivo: "application/pdf" };
const registro = { periodoId: PERIODO, empleadoId: EMPLEADO, tipo: "aguinaldo", path: "x.pdf" };

// The input without one key.
const sin = (objeto: Record<string, unknown>, clave: string) => Object.fromEntries(Object.entries(objeto).filter(([k]) => k !== clave));

beforeEach(() => {
  mocks.preparar.mockReset().mockResolvedValue({ ok: true, data: { bucket: "recibos", path: "p", token: "t" } });
  mocks.registrar.mockReset().mockResolvedValue({ ok: true, data: { estado: "confirmar_reemplazo", firmado: false } });
});

describe("prepararSubidaRecibo: tipo", () => {
  it("passes the type through for sueldo and aguinaldo", async () => {
    for (const tipo of ["sueldo", "aguinaldo"]) {
      expect((await prepararSubidaRecibo({ ...subida, tipo })).ok).toBe(true);
      expect(mocks.preparar.mock.lastCall?.[1]).toEqual({ ...subida, tipo });
    }
  });

  it("refuses a missing, unknown or non-string type, and any unknown key, before the server logic", async () => {
    for (const input of [sin(subida, "tipo"), { ...subida, tipo: "liquidacion" }, { ...subida, tipo: 6 }, { ...subida, tipo: null }, { ...subida, extra: 1 }]) {
      expect(await prepararSubidaRecibo(input), JSON.stringify(input)).toEqual({ ok: false, error: e.subidaFallo });
    }
    // The MIME type is tipoArchivo now: the old key is unknown.
    expect(await prepararSubidaRecibo({ ...sin(subida, "tipoArchivo"), tipo: "application/pdf" })).toEqual({ ok: false, error: e.subidaFallo });
    expect(mocks.preparar).not.toHaveBeenCalled();
  });
});

describe("registrarRecibo: tipo", () => {
  it("passes the type through", async () => {
    expect(await registrarRecibo(registro)).toEqual({ ok: true, data: { estado: "confirmar_reemplazo", firmado: false } });
    expect(mocks.registrar.mock.lastCall?.[1]).toMatchObject({ tipo: "aguinaldo", path: "x.pdf" });
  });

  it("refuses a missing or unknown type before the server logic", async () => {
    for (const input of [sin(registro, "tipo"), { ...registro, tipo: "SAC" }, { ...registro, tipo: "" }]) {
      expect(await registrarRecibo(input), JSON.stringify(input)).toEqual({ ok: false, error: e.registroFallo });
    }
    expect(mocks.registrar).not.toHaveBeenCalled();
  });
});
