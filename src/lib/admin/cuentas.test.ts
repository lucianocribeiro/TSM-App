import { describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/copy/es-AR";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

const { cuentaErrorMessage } = await import("./cuentas");

// The es-AR message of each account-function refusal (purge included).
const e = copy.cuentas.errors;

describe("cuentaErrorMessage", () => {
  it("maps every typed hint of the account functions", () => {
    expect(cuentaErrorMessage({ code: "55000", hint: "cuenta_propia" })).toBe(e.cuentaPropia);
    expect(cuentaErrorMessage({ code: "55000", hint: "ultimo_admin" })).toBe(e.ultimoAdmin);
    expect(cuentaErrorMessage({ code: "55000", hint: "email_no_coincide" })).toBe(e.emailConfirmacionNoCoincide);
    expect(cuentaErrorMessage({ code: "55000", hint: "historial_otras_cuentas" })).toBe(e.historialEnOtrasCuentas);
  });

  it("TSM-CR10-FIX-01: receipts history (exclusions, their log, removed receipts) has its own message", () => {
    expect(cuentaErrorMessage({ code: "55000", hint: "cuenta_con_historial_recibos" })).toBe(
      "Esta cuenta tiene historial en Recibos y no se puede purgar.",
    );
  });

  it("TSM-F3-03: an account with leaves has its own message", () => {
    expect(cuentaErrorMessage({ code: "55000", hint: "cuenta_con_licencias" })).toBe("Esta cuenta tiene licencias y no se puede purgar.");
  });

  it("TSM-F3-07: an account that wrote announcements has its own message", () => {
    expect(cuentaErrorMessage({ code: "55000", hint: "cuenta_con_comunicados" })).toBe("Esta cuenta publicó comunicados y no se puede purgar.");
  });

  it("a raw foreign-key error from a receipt table is still the receipts message; anything else falls back", () => {
    expect(cuentaErrorMessage({ code: "23503", message: 'update or delete on table "profiles" violates foreign key constraint on table "recibos"' })).toBe(
      e.tieneRecibos,
    );
    expect(cuentaErrorMessage({ code: "P0002" })).toBe(e.cuentaNoEncontrada);
    expect(cuentaErrorMessage({ code: "XX000" })).toBe(e.accionFallo);
    expect(cuentaErrorMessage(null)).toBe(e.accionFallo);
  });
});
