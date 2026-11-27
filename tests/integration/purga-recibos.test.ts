import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/copy/es-AR";
import { anonClient, createTestUser, deleteTestUsers, serviceClient, type TestUser } from "./helpers";
import { despejarRetenidos, nuevoPeriodo } from "./recibos";

// TSM-CR10-FIX-01: the account purge refuses, with a typed hint, an account
// named in the receipts history (recibo_exclusiones and its log, CR-10;
// recibo_quitados, CR-8), as the account or as the author, instead of the
// raw 23503 of the ON DELETE RESTRICT foreign keys. Nothing is deleted then.
// An account with no receipts and no such history still purges as before.
// Invented names only. Accounts kept by design stay in the local database.

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const cuentas = await import("@/lib/admin/cuentas");

const service = serviceClient();
const errors = copy.cuentas.errors;
const REFUSAL = { code: "55000", hint: "cuenta_con_historial_recibos" };
let admin: TestUser;
const retenidas: string[] = [];

beforeAll(async () => {
  admin = await createTestUser(service, "purga-recibos-admin", "admin");
  retenidas.push(admin.id);
}, 60_000);

afterAll(async () => {
  session.client = null;
  await despejarRetenidos(service, retenidas);
  await deleteTestUsers(service, retenidas);
});

const cambiar = (user: TestUser, cuentaId: string, incluir: boolean) =>
  user.client.rpc("recibo_inclusion_cambiar", { p_cuenta_id: cuentaId, p_incluir: incluir });

// The account is still there: profile, legajo and Auth user.
async function intacta(id: string) {
  const [perfil, legajo, auth] = await Promise.all([
    service.from("profiles").select("id").eq("id", id).maybeSingle(),
    service.from("legajos").select("id").eq("profile_id", id).maybeSingle(),
    service.auth.admin.getUserById(id),
  ]);
  return { perfil: perfil.data?.id ?? null, legajo: Boolean(legajo.data), auth: auth.data.user?.id ?? null };
}

// Refused by the function (typed hint) and by the module (es-AR copy);
// nothing deleted.
async function esperarRechazo(cuenta: TestUser) {
  const directo = await admin.client.rpc("purgar_cuenta", { p_profile_id: cuenta.id, p_email_confirmacion: cuenta.email });
  expect(directo.error).toMatchObject(REFUSAL);
  session.client = admin.client;
  expect(await cuentas.purgarCuenta({ profileId: cuenta.id, emailConfirmacion: cuenta.email })).toEqual({
    ok: false,
    error: errors.historialRecibos,
  });
  expect(await intacta(cuenta.id)).toEqual({ perfil: cuenta.id, legajo: true, auth: cuenta.id });
}

describe("purgar_cuenta: receipts history (CR-10, CR-8)", () => {
  it("(a) an excluded account is refused, nothing deleted", async () => {
    const cuenta = await createTestUser(service, "purga-excluida");
    retenidas.push(cuenta.id);
    expect((await cambiar(admin, cuenta.id, false)).data).toBe(true);
    await esperarRechazo(cuenta);
  });

  it("(b) an account excluded and included again (history only) is refused, nothing deleted", async () => {
    const cuenta = await createTestUser(service, "purga-reincluida");
    retenidas.push(cuenta.id);
    expect((await cambiar(admin, cuenta.id, false)).data).toBe(true);
    expect((await cambiar(admin, cuenta.id, true)).data).toBe(true);
    const { count } = await service.from("recibo_exclusiones").select("cuenta_id", { count: "exact", head: true }).eq("cuenta_id", cuenta.id);
    expect(count).toBe(0);
    await esperarRechazo(cuenta);
  });

  it("(c) an Admin who excluded someone else (the author) is refused, nothing deleted", async () => {
    const autor = await createTestUser(service, "purga-autor", "admin");
    const otra = await createTestUser(service, "purga-autor-otra");
    retenidas.push(autor.id, otra.id);
    expect((await cambiar(autor, otra.id, false)).data).toBe(true);
    expect((await cambiar(autor, otra.id, true)).data).toBe(true);
    await esperarRechazo(autor);
  });

  it("CR-8: an account named in recibo_quitados (as the owner or the remover) is refused", async () => {
    const duena = await createTestUser(service, "purga-quitado-duena");
    const quitador = await createTestUser(service, "purga-quitado-autor", "admin");
    retenidas.push(duena.id, quitador.id);
    const periodo = await nuevoPeriodo(service, admin.id, "borrador");
    const linea = await service
      .from("recibo_quitados")
      .insert({ periodo_id: periodo.id, empleado_id: duena.id, tipo: "sueldo", estado_al_quitar: "borrador", quitado_por: quitador.id });
    expect(linea.error).toBeNull();
    await esperarRechazo(duena);
    await esperarRechazo(quitador);
  });

  it("an account with no receipts and no receipts history still purges as before", async () => {
    const cuenta = await createTestUser(service, "purga-limpia");
    session.client = admin.client;
    const result = await cuentas.purgarCuenta({ profileId: cuenta.id, emailConfirmacion: cuenta.email });
    expect(result.ok).toBe(true);
    expect(await intacta(cuenta.id)).toEqual({ perfil: null, legajo: false, auth: null });
  });

  it("the refusal comes after the role check: an Empleado and anon still get 42501", async () => {
    const cuenta = await createTestUser(service, "purga-excluida-rol");
    const empleado = await createTestUser(service, "purga-excluida-empleado");
    retenidas.push(cuenta.id, empleado.id);
    expect((await cambiar(admin, cuenta.id, false)).data).toBe(true);
    for (const cliente of [empleado.client, anonClient()]) {
      const r = await cliente.rpc("purgar_cuenta", { p_profile_id: cuenta.id, p_email_confirmacion: cuenta.email });
      expect(r.error?.code).toBe("42501");
    }
    expect(await intacta(cuenta.id)).toEqual({ perfil: cuenta.id, legajo: true, auth: cuenta.id });
  });
});
