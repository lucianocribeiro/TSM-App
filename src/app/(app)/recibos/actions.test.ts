import { beforeEach, describe, expect, it, vi } from "vitest";
import { copyRecibos } from "@/lib/copy/recibos";

// CR-7, CR-8: the upload inputs carry the receipt type, required, one of
// the four of the enum, in a strict schema (no unknown key); CR-8 also
// Quitar's strict input and the early refusal of a future period. The guard and the server logic
// are replaced; the end-to-end boundary is tests/integration/acciones-frontera.test.ts.

const mocks = vi.hoisted(() => ({ preparar: vi.fn(), registrar: vi.fn(), quitar: vi.fn(), rpc: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/auth/require-role", () => ({ sessionWithRole: async () => ({ id: "admin-id" }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: (...a: unknown[]) => mocks.rpc(...a) }) }));
vi.mock("@/lib/recibos/carga", () => ({
  prepararSubida: (...a: unknown[]) => mocks.preparar(...a),
  registrar: (...a: unknown[]) => mocks.registrar(...a),
  descartar: vi.fn(),
  quitar: (...a: unknown[]) => mocks.quitar(...a),
  mensajeDeFuncion: (_error: unknown, porDefecto: string) => porDefecto,
  urlRecibo: vi.fn(),
}));

const { crearPeriodoRecibos, prepararSubidaRecibo, quitarRecibo, registrarRecibo } = await import("./actions");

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
  mocks.quitar.mockReset().mockResolvedValue({ ok: true });
  mocks.rpc.mockReset().mockResolvedValue({ data: "periodo-id", error: null });
  vi.useRealTimers();
});

describe("prepararSubidaRecibo: tipo", () => {
  it("passes the type through for each of the four types", async () => {
    for (const tipo of ["sueldo", "vacaciones", "aguinaldo", "otro"]) {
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

describe("quitarRecibo (CR-8)", () => {
  it("passes the receipt id to the server logic", async () => {
    expect(await quitarRecibo({ reciboId: PERIODO })).toEqual({ ok: true });
    expect(mocks.quitar.mock.lastCall?.[1]).toBe(PERIODO);
  });

  it("refuses a missing or bad id and any unknown key before the server logic", async () => {
    for (const input of [{}, { reciboId: "x" }, { reciboId: PERIODO, extra: 1 }, null, "x"]) {
      expect(await quitarRecibo(input), JSON.stringify(input)).toEqual({ ok: false, error: e.quitarFallo });
    }
    expect(mocks.quitar).not.toHaveBeenCalled();
  });
});

describe("crearPeriodoRecibos: no future period (CR-8, D5)", () => {
  it("refuses a month after the current one in Argentina time before the database; the current month goes on", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 01/12/2026 01:30 UTC is still 30/11/2026 in Argentina (UTC-3).
    vi.setSystemTime(new Date("2026-12-01T01:30:00Z"));
    expect(await crearPeriodoRecibos({ anio: 2026, mes: 12 })).toEqual({ ok: false, error: e.periodoFuturo });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(await crearPeriodoRecibos({ anio: 2026, mes: 11 })).toEqual({ ok: true, data: { periodoId: "periodo-id" } });
    expect(mocks.rpc).toHaveBeenCalledWith("recibo_periodo_crear", { p_anio: 2026, p_mes: 11 });
  });
});
