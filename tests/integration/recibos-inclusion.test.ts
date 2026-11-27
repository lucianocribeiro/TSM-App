import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copyRecibos } from "@/lib/copy/recibos";
import { crearDesactivado, type ActorCapturado } from "./actores";
import { anonClient, createTestUser, deleteTestUsers, serviceClient, type TestUser, type TypedClient } from "./helpers";
import {
  borrarReciboYPeriodo,
  despejarRetenidos,
  firmarRecibo,
  nuevaFirma,
  nuevoPeriodo,
  nuevoRecibo,
  ponerDni,
  RECIBOS_BUCKET,
  rutaRecibo,
  subir,
} from "./recibos";

// CR-10 (which accounts receive payslips) against the local stack: the
// default (everyone included), recibo_inclusion_cambiar (exclude only
// without receipts, include again, no-ops, refusals), the cuenta_excluida
// refusal of recibo_registrar, the read-only tables (no direct write for any
// API role; the history append-only for every role) and the excluded
// account left out of Carga, Estado de firmas, the Legajos card and the ZIP.
// Invented names and DNIs. History rows are append-only, so the accounts
// they name stay in the local test database (despejarRetenidos first).

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const accionInclusion = await import("@/app/(app)/configuracion/recibos/actions");
const accionesRecibos = await import("@/app/(app)/recibos/actions");
const { cargarInclusion } = await import("@/lib/recibos/inclusion");
const { filasDelPeriodo } = await import("@/lib/recibos/carga-datos");
const estado = await import("@/lib/recibos/estado");
const { zipDelPeriodo } = await import("@/lib/recibos/descarga-zip");

const service = serviceClient();
const ei = copyRecibos.inclusion.errors;
let admin: TestUser;
let ana: TestUser;
let beto: TestUser;
let carla: TestUser;
let dario: TestUser;
let adminInactivo: ActorCapturado;
let inactivo: ActorCapturado;
const cuentas: string[] = [];

const como = (user: { client: TypedClient } | null) => {
  session.client = user ? user.client : anonClient();
};

beforeAll(async () => {
  admin = await createTestUser(service, "cr10-admin", "admin");
  ana = await createTestUser(service, "cr10-ana");
  beto = await createTestUser(service, "cr10-beto");
  carla = await createTestUser(service, "cr10-carla");
  dario = await createTestUser(service, "cr10-dario");
  adminInactivo = await crearDesactivado(service, admin, "cr10-admin-inactivo", "admin");
  inactivo = await crearDesactivado(service, admin, "cr10-inactivo");
  cuentas.push(admin.id, ana.id, beto.id, carla.id, dario.id, adminInactivo.id, inactivo.id);
  await ponerDni(service, [ana.id, beto.id, carla.id, dario.id]);
  for (const [user, nombres, apellido] of [
    [admin, "Admin", "Inclusión"],
    [ana, "Ana", "Inclusión"],
    [beto, "Beto", "Inclusión"],
    [carla, "Carla", "Inclusión"],
    [dario, "Darío", "Inclusión"],
  ] as const) {
    const { error } = await service.from("legajos").update({ nombres, apellido }).eq("profile_id", user.id);
    if (error) throw new Error(`legajo setup failed: ${error.message}`);
  }
}, 120_000);

afterAll(async () => {
  session.client = null;
  await service.from("recibo_exclusiones").delete().in("cuenta_id", cuentas);
  await despejarRetenidos(service, cuentas);
  await deleteTestUsers(service, cuentas);
});

const cambiar = (client: TypedClient, cuentaId: string, incluir: boolean) =>
  client.rpc("recibo_inclusion_cambiar", { p_cuenta_id: cuentaId, p_incluir: incluir });

async function estadoDe(cuentaId: string) {
  const [fila, historial] = await Promise.all([
    service.from("recibo_exclusiones").select("cuenta_id, excluida_por").eq("cuenta_id", cuentaId),
    service.from("recibo_exclusiones_historial").select("accion, cambiado_por").eq("cuenta_id", cuentaId).order("cambiado_en").order("id"),
  ]);
  return { excluida: (fila.data ?? []).length > 0, fila: fila.data ?? [], historial: historial.data ?? [] };
}

describe("default", () => {
  it("every account is included: no exclusion row, and the screen marks them included", async () => {
    for (const id of [admin.id, ana.id, beto.id]) expect((await estadoDe(id)).excluida, id).toBe(false);
    const filas = await cargarInclusion(admin.client);
    expect(filas).not.toBeNull();
    for (const id of [admin.id, ana.id, beto.id, carla.id]) {
      expect(filas!.find((fila) => fila.cuentaId === id), id).toMatchObject({ incluida: true, conRecibos: false });
    }
    // Inactive accounts are not listed.
    expect(filas!.map((fila) => fila.cuentaId)).not.toContain(inactivo.id);
  });
});

describe("recibo_inclusion_cambiar", () => {
  it("exclude without receipts: one row and one history line; include again: no row and a second line; no-ops write nothing", async () => {
    expect(await cambiar(admin.client, beto.id, false)).toMatchObject({ data: true, error: null });
    expect(await estadoDe(beto.id)).toEqual({
      excluida: true,
      fila: [{ cuenta_id: beto.id, excluida_por: admin.id }],
      historial: [{ accion: "excluir", cambiado_por: admin.id }],
    });
    // Excluding again: no change, no second line.
    expect(await cambiar(admin.client, beto.id, false)).toMatchObject({ data: false, error: null });
    expect((await estadoDe(beto.id)).historial).toHaveLength(1);

    expect(await cambiar(admin.client, beto.id, true)).toMatchObject({ data: true, error: null });
    expect(await estadoDe(beto.id)).toEqual({
      excluida: false,
      fila: [],
      historial: [
        { accion: "excluir", cambiado_por: admin.id },
        { accion: "incluir", cambiado_por: admin.id },
      ],
    });
    // Including an included account: no change.
    expect(await cambiar(admin.client, beto.id, true)).toMatchObject({ data: false, error: null });
    expect((await estadoDe(beto.id)).historial).toHaveLength(2);
  });

  it("an account with a receipt (a draft period's, or a signed one) cannot be excluded; nothing is written", async () => {
    const borrador = await nuevoPeriodo(service, admin.id, "borrador");
    const enBorrador = await nuevoRecibo(service, borrador.id, ana.id, admin.id);
    try {
      expect((await cambiar(admin.client, ana.id, false)).error).toMatchObject({ code: "55000", hint: "cuenta_con_recibos" });
      expect(await estadoDe(ana.id)).toEqual({ excluida: false, fila: [], historial: [] });
      // The action maps it to the screen's message.
      como(admin);
      expect(await accionInclusion.cambiarInclusionRecibos({ cuentaId: ana.id, incluir: false })).toEqual({
        ok: false,
        error: "Esta cuenta tiene recibos y no puede ser excluida.",
      });
    } finally {
      await borrarReciboYPeriodo(service, enBorrador, borrador.id);
    }

    const publicado = await nuevoPeriodo(service, admin.id, "publicado");
    const firmado = await nuevoRecibo(service, publicado.id, dario.id, admin.id, "vacaciones");
    await firmarRecibo(service, firmado, dario.id, await nuevaFirma(service, dario.id));
    expect((await cambiar(admin.client, dario.id, false)).error).toMatchObject({ code: "55000", hint: "cuenta_con_recibos" });
    expect(await estadoDe(dario.id)).toEqual({ excluida: false, fila: [], historial: [] });
    // The screen shows the account with its switch locked.
    expect((await cargarInclusion(admin.client))!.find((fila) => fila.cuentaId === dario.id)).toMatchObject({ incluida: true, conRecibos: true });
  });

  it("an Empleado, an inactive Admin and anon are refused (42501); nothing is written", async () => {
    for (const [quien, cliente] of [
      ["empleado", ana.client],
      ["admin inactivo", adminInactivo.porToken],
      ["anon", anonClient()],
    ] as const) {
      for (const incluir of [false, true]) {
        expect((await cambiar(cliente, carla.id, incluir)).error?.code, `${quien} ${incluir}`).toBe("42501");
      }
    }
    // An Empleado cannot change their own flag either.
    expect((await cambiar(ana.client, ana.id, false)).error?.code).toBe("42501");
    expect(await estadoDe(carla.id)).toEqual({ excluida: false, fila: [], historial: [] });
    expect(await estadoDe(ana.id)).toEqual({ excluida: false, fila: [], historial: [] });
  });

  it("an unknown or inactive account is cuenta_inexistente; nothing is written", async () => {
    for (const id of [randomUUID(), inactivo.id, adminInactivo.id]) {
      for (const incluir of [false, true]) {
        expect((await cambiar(admin.client, id, incluir)).error, `${id} ${incluir}`).toMatchObject({ code: "P0002", hint: "cuenta_inexistente" });
      }
      expect(await estadoDe(id)).toEqual({ excluida: false, fila: [], historial: [] });
    }
  });
});

describe("an excluded account receives no receipt", () => {
  it("recibo_registrar refuses it (cuenta_excluida) and the upload action refuses it early; nothing is written", async () => {
    expect((await cambiar(admin.client, carla.id, false)).data).toBe(true);
    const periodo = await nuevoPeriodo(service, admin.id, "publicado");
    try {
      const path = rutaRecibo(carla.id, periodo.id);
      const { data, error } = await admin.client.rpc("recibo_registrar", {
        p_periodo_id: periodo.id,
        p_empleado_id: carla.id,
        p_tipo: "sueldo",
        p_archivo_path: path,
        p_archivo_bytes: 1024,
        p_reemplazar: false,
      });
      expect(data).toBeNull();
      expect(error).toMatchObject({ code: "55000", hint: "cuenta_excluida" });
      expect((await service.from("recibos").select("id").eq("empleado_id", carla.id)).data).toEqual([]);

      como(admin);
      expect(
        await accionesRecibos.prepararSubidaRecibo({ periodoId: periodo.id, empleadoId: carla.id, tipo: "sueldo", tamano: 1024, tipoArchivo: "application/pdf" }),
      ).toEqual({ ok: false, error: ei.cuentaExcluida });
    } finally {
      await borrarReciboYPeriodo(service, null, periodo.id);
      expect((await cambiar(admin.client, carla.id, true)).data).toBe(true);
    }
  });
});

describe("the tables are read only for every API role; the history is append-only for every role", () => {
  it("no direct INSERT, UPDATE or DELETE for an Admin, an Empleado (their own row too) or anon", async () => {
    expect((await cambiar(admin.client, beto.id, false)).data).toBe(true);
    try {
      const antes = await estadoDe(beto.id);
      const [linea] = (await service.from("recibo_exclusiones_historial").select("id").eq("cuenta_id", beto.id)).data ?? [];
      for (const [quien, cliente] of [
        ["admin", admin.client],
        ["empleado propio", beto.client],
        ["empleado ajeno", ana.client],
        ["anon", anonClient()],
      ] as const) {
        const intentos = [
          cliente.from("recibo_exclusiones").insert({ cuenta_id: ana.id, excluida_por: admin.id }).select("cuenta_id"),
          cliente.from("recibo_exclusiones").update({ excluida_en: new Date().toISOString() }).eq("cuenta_id", beto.id).select("cuenta_id"),
          cliente.from("recibo_exclusiones").delete().eq("cuenta_id", beto.id).select("cuenta_id"),
          cliente.from("recibo_exclusiones_historial").insert({ cuenta_id: beto.id, accion: "incluir", cambiado_por: admin.id }).select("id"),
          cliente.from("recibo_exclusiones_historial").update({ accion: "incluir" }).eq("id", linea.id).select("id"),
          cliente.from("recibo_exclusiones_historial").delete().eq("id", linea.id).select("id"),
        ];
        for (const [i, intento] of intentos.entries()) expect((await intento).error?.code, `${quien} #${i}`).toBe("42501");
      }
      // The service role cannot change or remove a history line either.
      expect((await service.from("recibo_exclusiones_historial").update({ accion: "incluir" }).eq("id", linea.id)).error).toMatchObject({
        code: "55000",
        hint: "registro_inmutable",
      });
      expect((await service.from("recibo_exclusiones_historial").delete().eq("id", linea.id)).error).toMatchObject({
        code: "55000",
        hint: "registro_inmutable",
      });
      expect(await estadoDe(beto.id)).toEqual(antes);
    } finally {
      expect((await cambiar(admin.client, beto.id, true)).data).toBe(true);
    }
  });

  it("an account reads only its own exclusion row and no history; an Admin reads both", async () => {
    expect((await cambiar(admin.client, beto.id, false)).data).toBe(true);
    try {
      expect((await beto.client.from("recibo_exclusiones").select("cuenta_id")).data).toEqual([{ cuenta_id: beto.id }]);
      expect((await ana.client.from("recibo_exclusiones").select("cuenta_id").eq("cuenta_id", beto.id)).data).toEqual([]);
      expect((await beto.client.from("recibo_exclusiones_historial").select("id")).data).toEqual([]);
      expect((await anonClient().from("recibo_exclusiones").select("cuenta_id")).error?.code).toBe("42501");
      expect((await admin.client.from("recibo_exclusiones").select("cuenta_id").eq("cuenta_id", beto.id)).data).toEqual([{ cuenta_id: beto.id }]);
      expect(((await admin.client.from("recibo_exclusiones_historial").select("id").eq("cuenta_id", beto.id)).data ?? []).length).toBeGreaterThan(0);
    } finally {
      expect((await cambiar(admin.client, beto.id, true)).data).toBe(true);
    }
  });
});

describe("an excluded account is left out of every receipt list", () => {
  it("not a Carga row, not an Estado de firmas row, not on the Legajos card, not in the ZIP", async () => {
    const periodo = await nuevoPeriodo(service, admin.id, "publicado");
    // Ana has a pending receipt (included). Carla is excluded, and is given
    // a receipt directly with the service role (the database rule forbids it
    // through the app), so the query filters themselves are what is checked.
    const deAna = await nuevoRecibo(service, periodo.id, ana.id, admin.id);
    const pathAna = (await service.from("recibos").select("archivo_path").eq("id", deAna).single()).data!.archivo_path;
    await subir(service, RECIBOS_BUCKET, pathAna, Buffer.from("%PDF-1.4\n% CR10 Ana\n%%EOF\n"), "application/pdf");
    expect((await cambiar(admin.client, carla.id, false)).data).toBe(true);
    const deCarla = await nuevoRecibo(service, periodo.id, carla.id, admin.id);
    const pathCarla = (await service.from("recibos").select("archivo_path").eq("id", deCarla).single()).data!.archivo_path;
    await subir(service, RECIBOS_BUCKET, pathCarla, Buffer.from("%PDF-1.4\n% CR10 Carla\n%%EOF\n"), "application/pdf");
    try {
      como(admin);
      const carga = await filasDelPeriodo(admin.client, periodo);
      expect(carga!.map((fila) => fila.empleadoId)).toContain(ana.id);
      expect(carga!.map((fila) => fila.empleadoId)).not.toContain(carla.id);

      const filas = (await estado.cargarEstadoPeriodo(periodo.id))!.filas.map((fila) => fila.empleadoId);
      expect(filas).toContain(ana.id);
      expect(filas).not.toContain(carla.id);

      const conCarla = await estado.contarEmpleadosConRecibosSinFirmar();
      expect((await cambiar(admin.client, carla.id, true)).data).toBe(true);
      const sinFiltro = await estado.contarEmpleadosConRecibosSinFirmar();
      // Included again, her pending receipt counts: one more account.
      expect(sinFiltro).toBe((conCarla ?? 0) + 1);
      // With a receipt she cannot be excluded again through the function (the
      // rule); the row is restored with the service role, as the fixture did.
      expect((await cambiar(admin.client, carla.id, false)).error).toMatchObject({ code: "55000", hint: "cuenta_con_recibos" });
      const restaurada = await service.from("recibo_exclusiones").insert({ cuenta_id: carla.id, excluida_por: admin.id });
      expect(restaurada.error).toBeNull();

      const zip = await zipDelPeriodo(admin.client, periodo.id);
      expect(zip.ok).toBe(true);
      if (zip.ok) {
        const texto = Buffer.concat(zip.partes.map((parte) => Buffer.from(parte))).toString("latin1");
        expect(texto).toContain("% CR10 Ana");
        expect(texto).not.toContain("% CR10 Carla");
      }
    } finally {
      await service.from("recibos").delete().in("id", [deAna, deCarla]);
      await borrarReciboYPeriodo(service, null, periodo.id);
      await service.from("recibo_exclusiones").delete().eq("cuenta_id", carla.id);
    }
  });
});
