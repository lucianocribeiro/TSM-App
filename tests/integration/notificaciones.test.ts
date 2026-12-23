import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/copy/es-AR";
import { copyNotificaciones } from "@/lib/copy/notificaciones";
import type { Database } from "@/lib/supabase/database.types";
import { crearDesactivado, type ActorCapturado } from "./actores";
import { anonClient, createTestUser, deleteTestUsers, serviceClient, type TestUser, type TypedClient } from "./helpers";
import { borrarReciboYPeriodo, nuevoPeriodo, nuevoRecibo } from "./recibos";

// F3-02 (in-app notifications) against the local stack: own rows only for
// every role, no direct write, one-way read mark, the typed refusals, and
// the purge. Rows are created with notificacion_crear through the service
// role (setup only: no signed-in user may execute it). No role can delete a
// notification, so accounts holding some are removed with purgar_cuenta.

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const acciones = await import("@/lib/notificaciones/actions");
const { cargarNotificaciones } = await import("@/lib/notificaciones/datos");
const { purgarCuenta } = await import("@/lib/admin/cuentas");

type Tipo = Database["public"]["Enums"]["notificacion_tipo"];
const service = serviceClient();
const INMUTABLE = { code: "55000", hint: "notificacion_inmutable" };
const NO_ENCONTRADA = { code: "P0002", hint: "notificacion_no_encontrada" };
// admin removes the accounts at the end; adminDos is an Admin with
// notifications of their own.
let admin: TestUser;
let adminDos: TestUser;
let ana: TestUser;
let beto: TestUser;
let inactivo: ActorCapturado;

async function crear(destinatario: string, tipo: Tipo = "comunicado_nuevo", entidad: string = randomUUID()): Promise<string> {
  const { data, error } = await service.rpc("notificacion_crear", { p_destinatario: destinatario, p_tipo: tipo, p_entidad: entidad });
  if (error) throw new Error(`notification setup failed: ${error.message}`);
  return data;
}

async function fila(id: string) {
  const { data, error } = await service.from("notificaciones").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function sinLeer(destinatario: string): Promise<number> {
  const { count } = await service
    .from("notificaciones")
    .select("id", { count: "exact", head: true })
    .eq("destinatario_id", destinatario)
    .is("leida_en", null);
  return count ?? -1;
}

const purgar = (cuenta: TestUser) =>
  admin.client.rpc("purgar_cuenta", { p_profile_id: cuenta.id, p_email_confirmacion: cuenta.email });

beforeAll(async () => {
  admin = await createTestUser(service, "notif-admin", "admin");
  adminDos = await createTestUser(service, "notif-admin-dos", "admin");
  ana = await createTestUser(service, "notif-ana");
  beto = await createTestUser(service, "notif-beto");
  // Written on the table: notificacion_crear refuses a deactivated account.
  inactivo = await crearDesactivado(service, admin, "notif-inactivo");
  const { error } = await service.from("notificaciones").insert({ destinatario_id: inactivo.id, tipo: "comunicado_nuevo" });
  if (error) throw new Error(`notification setup failed: ${error.message}`);
}, 120_000);

afterAll(async () => {
  session.client = null;
  const cuentas = [adminDos, ana, beto, inactivo];
  for (const cuenta of cuentas) await purgar(cuenta);
  await deleteTestUsers(service, [...cuentas.map((cuenta) => cuenta.id), admin.id]);
});

describe("reads", () => {
  it("an Empleado and an Admin list only their own; an Admin does not see another account's", async () => {
    const deAna = await crear(ana.id);
    const deBeto = await crear(beto.id);
    const deAdmin = await crear(adminDos.id, "licencia_pendiente");
    for (const [quien, propia, ajenas] of [
      [ana, deAna, [deBeto, deAdmin]],
      [adminDos, deAdmin, [deAna, deBeto]],
    ] as const) {
      const { data, error } = await quien.client.from("notificaciones").select("id, destinatario_id");
      expect(error).toBeNull();
      expect(data!.map((n) => n.id)).toContain(propia);
      expect(new Set(data!.map((n) => n.destinatario_id))).toEqual(new Set([quien.id]));
      expect((await quien.client.from("notificaciones").select("id").in("id", [...ajenas])).data).toEqual([]);
    }
    // An Admin with none sees none, though every account above has some.
    expect((await admin.client.from("notificaciones").select("id")).data).toEqual([]);
  });

  it("a deactivated account sees none of its own, and anon is refused", async () => {
    const propias = await inactivo.porToken.from("notificaciones").select("id");
    expect(propias).toMatchObject({ data: [], error: null });
    expect(await sinLeer(inactivo.id)).toBe(1);
    expect((await anonClient().from("notificaciones").select("id")).error?.code).toBe("42501");
  });

  it("the bell's read: the latest 20, newest first, and the whole unread count", async () => {
    const cuenta = await createTestUser(service, "notif-lista");
    try {
      const base = Date.now() - 3_600_000;
      const filas = Array.from({ length: 23 }, (_, i) => ({
        id: randomUUID(),
        destinatario_id: cuenta.id,
        tipo: "comunicado_nuevo" as const,
        creada_en: new Date(base + i * 60_000).toISOString(),
        leida_en: i === 22 ? new Date().toISOString() : null,
      }));
      expect((await service.from("notificaciones").insert(filas)).error).toBeNull();
      const leidas = await cargarNotificaciones(cuenta.client, cuenta.id);
      expect(leidas?.noLeidas).toBe(22);
      expect(leidas?.items.map((n) => n.id)).toEqual(filas.map((f) => f.id).reverse().slice(0, 20));
      expect(leidas?.items.map((n) => n.leida).slice(0, 2)).toEqual([true, false]);
      // Asked for someone else's id, even by an Admin: nothing.
      expect(await cargarNotificaciones(admin.client, cuenta.id)).toEqual({ items: [], noLeidas: 0 });
    } finally {
      await purgar(cuenta);
      await deleteTestUsers(service, [cuenta.id]);
    }
  });
});

describe("writes", () => {
  it("nobody inserts, updates or deletes directly: Empleado, Admin, deactivated, anon", async () => {
    const id = await crear(ana.id);
    const antes = await fila(id);
    const clientes: [string, TypedClient][] = [
      ["empleado", ana.client],
      ["admin", adminDos.client],
      ["desactivado", inactivo.porToken],
      ["anon", anonClient()],
    ];
    const total = async () =>
      (await service.from("notificaciones").select("id", { count: "exact", head: true }).eq("destinatario_id", ana.id)).count;
    const cuantas = await total();
    for (const [nombre, c] of clientes) {
      const insert = await c.from("notificaciones").insert({ destinatario_id: ana.id, tipo: "comunicado_nuevo" });
      const update = await c.from("notificaciones").update({ leida_en: new Date().toISOString() }).eq("id", id);
      const borrar = await c.from("notificaciones").delete().eq("id", id);
      expect([insert.error?.code, update.error?.code, borrar.error?.code], nombre).toEqual(["42501", "42501", "42501"]);
    }
    expect(await fila(id)).toEqual(antes);
    expect(await total()).toBe(cuantas);
  });

  it("the trigger refuses, for the service role too, any change but leida_en from null to a value, and any delete", async () => {
    const id = await crear(ana.id);
    const ahora = new Date().toISOString();
    const cambiar = (valores: Database["public"]["Tables"]["notificaciones"]["Update"]) =>
      service.from("notificaciones").update(valores).eq("id", id);

    const antes = await fila(id);
    for (const valores of [
      { id: randomUUID() },
      { destinatario_id: beto.id },
      { tipo: "licencia_aprobada" as const },
      { entidad_id: null },
      { creada_en: ahora },
      { leida_en: null },
      // Marking it read does not carry another change along.
      { leida_en: ahora, tipo: "licencia_aprobada" as const },
    ]) {
      expect((await cambiar(valores)).error, JSON.stringify(Object.keys(valores))).toMatchObject(INMUTABLE);
    }
    expect((await service.from("notificaciones").delete().eq("id", id)).error).toMatchObject(INMUTABLE);
    expect(await fila(id)).toEqual(antes);

    expect((await cambiar({ leida_en: ahora })).error).toBeNull();
    const leida = await fila(id);
    expect(leida?.leida_en).not.toBeNull();
    // Read stays read, at the time it was read.
    expect((await cambiar({ leida_en: null })).error).toMatchObject(INMUTABLE);
    expect((await cambiar({ leida_en: new Date(Date.now() + 60_000).toISOString() })).error).toMatchObject(INMUTABLE);
    expect((await service.from("notificaciones").delete().eq("id", id)).error).toMatchObject(INMUTABLE);
    expect(await fila(id)).toEqual(leida);
  });
});

describe("notificacion_crear", () => {
  it("is not executable by an Empleado, an Admin or anon", async () => {
    const antes = await sinLeer(beto.id);
    for (const c of [ana.client, adminDos.client, anonClient()]) {
      const { error } = await c.rpc("notificacion_crear", { p_destinatario: beto.id, p_tipo: "comunicado_nuevo", p_entidad: randomUUID() });
      expect(error?.code).toBe("42501");
    }
    expect(await sinLeer(beto.id)).toBe(antes);
  });

  it("writes one unread row with its type and entity", async () => {
    const entidad = randomUUID();
    const id = await crear(beto.id, "licencia_aprobada", entidad);
    expect(await fila(id)).toMatchObject({ destinatario_id: beto.id, tipo: "licencia_aprobada", entidad_id: entidad, leida_en: null });
  });

  it("refuses an unknown and a deactivated recipient", async () => {
    for (const destinatario of [randomUUID(), inactivo.id]) {
      const { error } = await service.rpc("notificacion_crear", {
        p_destinatario: destinatario,
        p_tipo: "comunicado_nuevo",
        p_entidad: randomUUID(),
      });
      expect(error).toMatchObject({ code: "55000", hint: "destinatario_invalido" });
    }
    expect(await sinLeer(inactivo.id)).toBe(1);
  });
});

describe("mark as read", () => {
  // Every case starts with nothing unread.
  beforeEach(async () => {
    for (const cuenta of [ana, beto, adminDos]) {
      expect((await cuenta.client.rpc("notificaciones_marcar_todas_leidas")).error).toBeNull();
    }
  });

  it("one: marks it once; a second time changes nothing and does not fail", async () => {
    const id = await crear(ana.id);
    const otra = await crear(ana.id);
    expect((await ana.client.rpc("notificacion_marcar_leida", { p_id: id })).error).toBeNull();
    const leida = await fila(id);
    expect(leida?.leida_en).not.toBeNull();
    expect((await ana.client.rpc("notificacion_marcar_leida", { p_id: id })).error).toBeNull();
    expect(await fila(id)).toEqual(leida);
    expect((await fila(otra))?.leida_en).toBeNull();
  });

  it("another account's (for an Admin too) and an unknown id get the same refusal", async () => {
    const deBeto = await crear(beto.id);
    const errores = [];
    for (const [c, id] of [
      [ana.client, deBeto],
      [adminDos.client, deBeto],
      [ana.client, randomUUID()],
    ] as const) {
      const { error } = await c.rpc("notificacion_marcar_leida", { p_id: id });
      expect(error).toMatchObject(NO_ENCONTRADA);
      errores.push(error?.message);
    }
    expect(new Set(errores).size).toBe(1);
    expect((await fila(deBeto))?.leida_en).toBeNull();
  });

  it("all: returns how many it marked and leaves other accounts' alone", async () => {
    for (let i = 0; i < 3; i++) await crear(ana.id);
    await crear(beto.id);
    expect(await ana.client.rpc("notificaciones_marcar_todas_leidas")).toMatchObject({ data: 3, error: null });
    expect(await sinLeer(ana.id)).toBe(0);
    expect(await sinLeer(beto.id)).toBe(1);
    expect(await ana.client.rpc("notificaciones_marcar_todas_leidas")).toMatchObject({ data: 0, error: null });
  });

  it("a deactivated account and anon are refused", async () => {
    for (const c of [inactivo.porToken, anonClient()]) {
      expect((await c.rpc("notificacion_marcar_leida", { p_id: randomUUID() })).error?.code).toBe("42501");
      expect((await c.rpc("notificaciones_marcar_todas_leidas")).error?.code).toBe("42501");
    }
    expect(await sinLeer(inactivo.id)).toBe(1);
  });

  it("the Server Actions, for an Empleado and an Admin", async () => {
    for (const cuenta of [ana, adminDos]) {
      const id = await crear(cuenta.id);
      await crear(cuenta.id);
      session.client = cuenta.client;
      expect(await acciones.marcarNotificacionLeida({ id })).toEqual({ ok: true });
      expect(await sinLeer(cuenta.id)).toBe(1);
      expect(await acciones.marcarTodasNotificacionesLeidas({})).toEqual({ ok: true, data: { marcadas: 1 } });
      expect(await sinLeer(cuenta.id)).toBe(0);
      expect(await acciones.marcarNotificacionLeida({ id: randomUUID() })).toEqual({
        ok: false,
        error: copyNotificaciones.errors.noEncontrada,
      });
    }
  });
});

describe("purgar_cuenta", () => {
  it("removes the account's notifications with it, and nobody else's", async () => {
    const cuenta = await createTestUser(service, "notif-purga");
    await crear(cuenta.id);
    const leida = await crear(cuenta.id);
    expect((await cuenta.client.rpc("notificacion_marcar_leida", { p_id: leida })).error).toBeNull();
    const deBeto = await crear(beto.id);

    session.client = admin.client;
    expect(await purgarCuenta({ profileId: cuenta.id, emailConfirmacion: cuenta.email })).toMatchObject({ ok: true });
    expect((await service.from("notificaciones").select("id").eq("destinatario_id", cuenta.id)).data).toEqual([]);
    expect((await service.from("profiles").select("id").eq("id", cuenta.id)).data).toEqual([]);
    expect(await fila(deBeto)).not.toBeNull();
  });

  it("a refused purge keeps them: wrong email, and an account with a receipt", async () => {
    const cuenta = await createTestUser(service, "notif-purga-no");
    const id = await crear(cuenta.id);
    try {
      const email = await admin.client.rpc("purgar_cuenta", { p_profile_id: cuenta.id, p_email_confirmacion: "otro@mitsm.test" });
      expect(email.error).toMatchObject({ code: "55000", hint: "email_no_coincide" });
      expect(await fila(id)).not.toBeNull();

      // Stops at the profile delete, after the notifications': all undone.
      const periodo = await nuevoPeriodo(service, admin.id, "borrador");
      const recibo = await nuevoRecibo(service, periodo.id, cuenta.id, admin.id);
      try {
        session.client = admin.client;
        expect(await purgarCuenta({ profileId: cuenta.id, emailConfirmacion: cuenta.email })).toEqual({
          ok: false,
          error: copy.cuentas.errors.tieneRecibos,
        });
        expect(await fila(id)).not.toBeNull();
      } finally {
        await borrarReciboYPeriodo(service, recibo, periodo.id);
      }
    } finally {
      await purgar(cuenta);
      await deleteTestUsers(service, [cuenta.id]);
    }
  });
});
