import { beforeEach, describe, expect, it, vi } from "vitest";
import { copyRecibos } from "@/lib/copy/recibos";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin/cuentas", () => ({ listarCuentas: async () => ({ ok: true, data: [] }) }));

const { cambiarInclusion, mensajeDeInclusion } = await import("./inclusion");
const { armarCuentasInclusion, estadoSwitch } = await import("./inclusion-vista");

// CR-10: the Configuración → Recibos de sueldo model, the hint mapping and
// the change step, with the database replaced. Invented names only.

const e = copyRecibos.inclusion.errors;
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const nombre = (p: { nombres: string | null; apellido: string | null }) => `${p.nombres ?? ""} ${p.apellido ?? ""}`.trim();

beforeEach(() => vi.restoreAllMocks());

describe("screen model", () => {
  const cuentas = [
    { id: A, rol: "empleado" as const, nombres: "Zoe", apellido: "Zapata", email: null },
    { id: B, rol: "admin" as const, nombres: "Ana", apellido: "Álvarez", email: null },
    { id: C, rol: "empleado" as const, nombres: "Beto", apellido: "Benítez", email: null },
  ];

  it("by surname; included unless excluded; with receipts flagged", () => {
    expect(armarCuentasInclusion(cuentas, new Set([C]), new Set([B]), nombre)).toEqual([
      { cuentaId: B, nombre: "Ana Álvarez", rol: "admin", incluida: true, conRecibos: true },
      { cuentaId: C, nombre: "Beto Benítez", rol: "empleado", incluida: false, conRecibos: false },
      { cuentaId: A, nombre: "Zoe Zapata", rol: "empleado", incluida: true, conRecibos: false },
    ]);
  });

  it("an included account with receipts: switch disabled with the message; anything else can change", () => {
    expect(estadoSwitch({ incluida: true, conRecibos: true })).toEqual({ bloqueado: true, motivo: "Esta cuenta tiene recibos y no puede ser excluida." });
    expect(estadoSwitch({ incluida: true, conRecibos: false })).toEqual({ bloqueado: false, motivo: null });
    expect(estadoSwitch({ incluida: false, conRecibos: false })).toEqual({ bloqueado: false, motivo: null });
  });
});

describe("hint mapping and the change", () => {
  it("maps every recibo_inclusion_cambiar hint; anything else is the generic error", () => {
    expect(mensajeDeInclusion({ hint: "cuenta_con_recibos" })).toBe("Esta cuenta tiene recibos y no puede ser excluida.");
    expect(mensajeDeInclusion({ hint: "cuenta_inexistente" })).toBe(e.cuentaInexistente);
    expect(mensajeDeInclusion({ hint: "otra" })).toBe(e.cambioFallo);
    expect(mensajeDeInclusion(null)).toBe(e.cambioFallo);
  });

  it("calls the function with the account and the choice, and answers whether it changed", async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    expect(await cambiarInclusion({ rpc } as never, { cuentaId: A, incluir: false })).toEqual({ ok: true, data: { cambio: true } });
    expect(rpc).toHaveBeenCalledWith("recibo_inclusion_cambiar", { p_cuenta_id: A, p_incluir: false });
    const sinCambio = vi.fn(async () => ({ data: false, error: null }));
    expect(await cambiarInclusion({ rpc: sinCambio } as never, { cuentaId: A, incluir: true })).toEqual({ ok: true, data: { cambio: false } });
    const rechazo = vi.fn(async () => ({ data: null, error: { hint: "cuenta_con_recibos" } }));
    expect(await cambiarInclusion({ rpc: rechazo } as never, { cuentaId: A, incluir: false })).toEqual({ ok: false, error: e.cuentaConRecibos });
  });
});
