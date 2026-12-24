import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/copy/es-AR";
import type { Database } from "@/lib/supabase/database.types";
import { crearDesactivado, fakePdf, type ActorCapturado } from "./actores";
import { anonClient, createTestUser, deleteTestUsers, serviceClient, type TestUser, type TypedClient } from "./helpers";
import { LICENCIAS_BUCKET } from "./matriz-acceso";
import { despejarRetenidos, fakePng, RECIBOS_BUCKET, subir } from "./recibos";

// F3-03 (licencias) against the local stack: every transition with its
// history line and notification, every refusal with its code and hint, the
// overlap rule under simultaneous requests, the proofs and their bucket,
// isolation, and the purge refusal. The access matrix (matriz-acceso.ts)
// runs the three tables and the bucket for every actor and operation.
//
// Leaves, proofs and history cannot be deleted by any role, so the accounts
// of this file stay in the local database (as the receipts ones do).

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const { purgarCuenta } = await import("@/lib/admin/cuentas");

type Estado = Database["public"]["Enums"]["licencia_estado"];
const ESTADOS: Estado[] = ["pendiente", "comprobante_pedido", "aprobada", "rechazada", "cancelada"];
const service = serviceClient();
const PERMISO = { code: "42501" };
const FECHAS = { code: "22023", hint: "fechas_invalidas" };
const ARCHIVO = { code: "22023", hint: "archivo_inexistente" };
const MOTIVO = { code: "22023", hint: "motivo_requerido" };
const SUPERPUESTA = { code: "55000", hint: "licencia_superpuesta" };
const LIMITE = { code: "55000", hint: "limite_comprobantes" };
const PROPIA = { code: "55000", hint: "licencia_propia" };
const EMPLEADO = { code: "55000", hint: "empleado_invalido" };
const ESTADO = { code: "55000", hint: "estado_invalido" };
const INMUTABLE = { code: "55000", hint: "licencia_inmutable" };
const SOLO_AGREGAR = { code: "55000", hint: "registro_inmutable" };
const NO_ENCONTRADA = { code: "P0002", hint: "licencia_no_encontrada" };

let admin: TestUser;
let adminDos: TestUser;
let ana: TestUser;
let beto: TestUser;
let inactivo: ActorCapturado;
const cuentas: string[] = [];
const objetos: string[] = [];

async function usuario(label: string, role: "empleado" | "admin" = "empleado"): Promise<TestUser> {
  const user = await createTestUser(service, label, role);
  cuentas.push(user.id);
  return user;
}

// A day no other leave of this file uses.
let dias = 0;
function diaLibre(): string {
  return new Date(Date.UTC(2030, 0, 1 + 2 * dias++)).toISOString().slice(0, 10);
}

const pedirEn = (quien: TestUser, desde: string, hasta: string, nota = "") =>
  quien.client.rpc("licencia_pedir", { p_tipo: "salud", p_desde: desde, p_hasta: hasta, p_nota: nota });

async function pedir(quien: TestUser): Promise<string> {
  const dia = diaLibre();
  const { data, error } = await pedirEn(quien, dia, dia);
  if (error) throw new Error(`licencia_pedir failed: ${error.message}`);
  return data;
}

const rutaDe = (empleado: string, licencia: string, ext = "pdf") => `${empleado}/${licencia}/${randomUUID()}.${ext}`;
const registrar = (quien: TestUser, licencia: string, path: string) =>
  quien.client.rpc("licencia_registrar_comprobante", { p_licencia: licencia, p_archivo_path: path });
// The same, with the file stored first (setup: the service role).
async function adjuntar(quien: TestUser, licencia: string, path: string) {
  await subir(service, LICENCIAS_BUCKET, path, fakePdf("comprobante"), "application/pdf");
  objetos.push(path);
  return registrar(quien, licencia, path);
}
const aprobar = (quien: TestUser, id: string) => quien.client.rpc("licencia_aprobar", { p_licencia: id });
const rechazar = (quien: TestUser, id: string, motivo = "No corresponde") =>
  quien.client.rpc("licencia_rechazar", { p_licencia: id, p_motivo: motivo });
const pedirComprobante = (quien: TestUser, id: string, motivo = "Falta el certificado") =>
  quien.client.rpc("licencia_pedir_comprobante", { p_licencia: id, p_motivo: motivo });
const cancelar = (quien: TestUser, id: string) => quien.client.rpc("licencia_cancelar", { p_licencia: id });
const cargar = (quien: TestUser, empleado: string, desde: string, hasta = desde) =>
  quien.client.rpc("licencia_cargar_admin", { p_empleado: empleado, p_tipo: "vacaciones", p_desde: desde, p_hasta: hasta, p_nota: "" });

// A leave of the account, taken to the state through the real functions.
async function enEstado(quien: TestUser, estado: Estado): Promise<string> {
  const id = await pedir(quien);
  const paso = {
    pendiente: null,
    comprobante_pedido: () => pedirComprobante(admin, id),
    aprobada: () => aprobar(admin, id),
    rechazada: () => rechazar(admin, id),
    cancelada: () => cancelar(quien, id),
  }[estado];
  if (paso) expect((await paso()).error).toBeNull();
  return id;
}

async function licencia(id: string) {
  const { data, error } = await service.from("licencias").select("*").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data;
}

async function historial(id: string) {
  const { data, error } = await service
    .from("licencia_historial")
    .select("actor_id, estado_anterior, estado_nuevo, comentario")
    .eq("licencia_id", id)
    .order("creado_en");
  if (error) throw new Error(error.message);
  return data;
}

// Who was notified of the leave, as "<type> <recipient>", sorted.
async function avisos(id: string): Promise<string[]> {
  const { data, error } = await service.from("notificaciones").select("tipo, destinatario_id").eq("entidad_id", id);
  if (error) throw new Error(error.message);
  return data.map((n) => `${n.tipo} ${n.destinatario_id}`).sort();
}

async function adminsActivosSalvo(id: string): Promise<string[]> {
  const { data, error } = await service.from("profiles").select("id").eq("role", "admin").eq("estado_cuenta", "activa").neq("id", id);
  if (error) throw new Error(error.message);
  return data.map((p) => `licencia_pendiente ${p.id}`).sort();
}

async function comprobantes(id: string) {
  const { data, error } = await service.from("licencia_comprobantes").select("archivo_path, subido_por").eq("licencia_id", id);
  if (error) throw new Error(error.message);
  return data;
}

// Everything a refused call could have changed.
const foto = async (id: string) => ({
  licencia: await licencia(id),
  historial: await historial(id),
  comprobantes: await comprobantes(id),
  avisos: await avisos(id),
});

async function rechazado(id: string, llamada: () => PromiseLike<{ error: unknown }>, esperado: object, etiqueta?: string) {
  const antes = await foto(id);
  expect((await llamada()).error, etiqueta).toMatchObject(esperado);
  expect(await foto(id), etiqueta).toEqual(antes);
}

beforeAll(async () => {
  admin = await usuario("lic-admin", "admin");
  adminDos = await usuario("lic-admin-dos", "admin");
  ana = await usuario("lic-ana");
  beto = await usuario("lic-beto");
  inactivo = await crearDesactivado(service, admin, "lic-inactivo");
  cuentas.push(inactivo.id);
}, 120_000);

afterAll(async () => {
  session.client = null;
  if (objetos.length > 0) await service.storage.from(LICENCIAS_BUCKET).remove(objetos);
  await despejarRetenidos(service, cuentas);
  await deleteTestUsers(service, cuentas);
});

describe("licencia_pedir", () => {
  it("creates a pending leave with its history line and tells every active Admin", async () => {
    const dia = diaLibre();
    const { data: id, error } = await pedirEn(ana, dia, dia, "Turno médico");
    expect(error).toBeNull();
    expect(await licencia(id!)).toMatchObject({
      empleado_id: ana.id,
      tipo: "salud",
      desde: dia,
      hasta: dia,
      estado: "pendiente",
      nota: "Turno médico",
      cargada_por_admin_id: null,
    });
    expect(await historial(id!)).toEqual([{ actor_id: ana.id, estado_anterior: null, estado_nuevo: "pendiente", comentario: null }]);
    const esperados = await adminsActivosSalvo(ana.id);
    expect(esperados).toEqual(expect.arrayContaining([`licencia_pendiente ${admin.id}`, `licencia_pendiente ${adminDos.id}`]));
    expect(await avisos(id!)).toEqual(esperados);
  });

  it("an Admin asks too, and is not told about their own request", async () => {
    const id = await pedir(adminDos);
    const recibidos = await avisos(id);
    expect(recibidos).toEqual(await adminsActivosSalvo(adminDos.id));
    expect(recibidos).toContain(`licencia_pendiente ${admin.id}`);
    expect(recibidos).not.toContain(`licencia_pendiente ${adminDos.id}`);
  });

  it("takes past dates and stores a blank note as none; a note over 500 characters is refused", async () => {
    const { data, error } = await pedirEn(ana, "2001-05-01", "2001-05-03", "   ");
    expect(error).toBeNull();
    expect((await licencia(data!)).nota).toBeNull();
    const dia = diaLibre();
    expect((await pedirEn(ana, dia, dia, "x".repeat(501))).error?.code).toBe("23514");
    expect((await pedirEn(ana, dia, dia, "x".repeat(500))).error).toBeNull();
  });

  it("refuses an end before the start and dates that are not finite", async () => {
    expect((await pedirEn(ana, "2029-02-02", "2029-02-01")).error).toMatchObject(FECHAS);
    expect((await pedirEn(ana, "2029-02-02", "infinity")).error).toMatchObject(FECHAS);
  });

  it("refuses a deactivated account and anon", async () => {
    for (const c of [inactivo.porToken, anonClient()]) {
      const { error } = await c.rpc("licencia_pedir", { p_tipo: "salud", p_desde: "2029-01-01", p_hasta: "2029-01-01", p_nota: "" });
      expect(error).toMatchObject(PERMISO);
    }
  });
});

describe("overlap", () => {
  it.each(ESTADOS)("against a leave in %s", async (estado) => {
    const id = await enEstado(ana, estado);
    const { desde } = await licencia(id);
    const bloquea = ["pendiente", "comprobante_pedido", "aprobada"].includes(estado);
    // Both ways in: the request, and the one an Admin enters.
    if (bloquea) {
      await rechazado(id, () => pedirEn(ana, desde, desde), SUPERPUESTA);
      await rechazado(id, () => cargar(admin, ana.id, desde), SUPERPUESTA);
      // Another account's leave on the same day does not count.
      expect((await pedirEn(beto, desde, desde)).error).toBeNull();
    } else {
      expect((await pedirEn(ana, desde, desde)).error).toBeNull();
    }
  });

  it("the ends count: one shared day overlaps, the next day does not", async () => {
    const cuenta = await usuario("lic-bordes");
    expect((await pedirEn(cuenta, "2028-03-10", "2028-03-12")).error).toBeNull();
    for (const [desde, hasta] of [
      ["2028-03-12", "2028-03-15"],
      ["2028-03-08", "2028-03-10"],
      ["2028-03-11", "2028-03-11"],
      ["2028-03-01", "2028-03-30"],
    ] as const) {
      expect((await pedirEn(cuenta, desde, hasta)).error, `${desde} ${hasta}`).toMatchObject(SUPERPUESTA);
    }
    expect((await pedirEn(cuenta, "2028-03-13", "2028-03-15")).error).toBeNull();
    expect((await pedirEn(cuenta, "2028-03-08", "2028-03-09")).error).toBeNull();
  });

  it("simultaneous overlapping requests: only one gets in", async () => {
    const cuenta = await usuario("lic-simultanea");
    // Every two ranges share a day, so one gets in whatever the order.
    const respuestas = await Promise.all([
      ...Array.from({ length: 4 }, () => pedirEn(cuenta, "2028-06-01", "2028-06-05")),
      cargar(admin, cuenta.id, "2028-06-05", "2028-06-08"),
      cargar(adminDos, cuenta.id, "2028-06-01", "2028-06-08"),
    ]);
    expect(respuestas.filter((r) => r.error === null)).toHaveLength(1);
    for (const r of respuestas) if (r.error) expect(r.error).toMatchObject(SUPERPUESTA);
    const { count } = await service.from("licencias").select("id", { count: "exact", head: true }).eq("empleado_id", cuenta.id);
    expect(count).toBe(1);
  });

  it("two Admins asking and deciding on each other at the same time do not deadlock", async () => {
    const [deAdmin, deDos] = [await pedir(admin), await pedir(adminDos)];
    const respuestas = await Promise.all([aprobar(admin, deDos), aprobar(adminDos, deAdmin), pedir(admin), pedir(adminDos)]);
    expect(respuestas.slice(0, 2)).toMatchObject([{ error: null }, { error: null }]);
  });
});

describe("transitions", () => {
  const DECISIONES = [
    ["aprobar", aprobar, ["pendiente", "comprobante_pedido"], "aprobada", null, "licencia_aprobada"],
    ["rechazar", rechazar, ["pendiente", "comprobante_pedido"], "rechazada", "No corresponde", "licencia_rechazada"],
    ["pedir_comprobante", pedirComprobante, ["pendiente"], "comprobante_pedido", "Falta el certificado", "licencia_comprobante_pedido"],
  ] as const;

  for (const [nombre, accion, desde, nuevo, comentario, aviso] of DECISIONES) {
    for (const estado of ESTADOS) {
      const permitida = (desde as readonly Estado[]).includes(estado);
      it(`${nombre} from ${estado}: ${permitida ? "allowed" : "estado_invalido"}`, async () => {
        const id = await enEstado(ana, estado);
        if (!permitida) return rechazado(id, () => accion(adminDos, id), ESTADO);
        const antes = await foto(id);
        expect((await accion(adminDos, id)).error).toBeNull();
        const despues = await foto(id);
        expect(despues.licencia).toEqual({ ...antes.licencia, estado: nuevo, actualizada_en: despues.licencia.actualizada_en });
        expect(despues.licencia.actualizada_en > antes.licencia.actualizada_en).toBe(true);
        expect(despues.historial).toEqual([
          ...antes.historial,
          { actor_id: adminDos.id, estado_anterior: estado, estado_nuevo: nuevo, comentario },
        ]);
        // The owner, and nobody else.
        expect(despues.avisos).toEqual([...antes.avisos, `${aviso} ${ana.id}`].sort());
      });
    }
  }

  it.each(ESTADOS)("cancelar from %s", async (estado) => {
    const id = await enEstado(ana, estado);
    if (estado !== "pendiente" && estado !== "comprobante_pedido") return rechazado(id, () => cancelar(ana, id), ESTADO);
    const antes = await foto(id);
    expect((await cancelar(ana, id)).error).toBeNull();
    const despues = await foto(id);
    expect(despues.licencia.estado).toBe("cancelada");
    expect(despues.historial.at(-1)).toEqual({ actor_id: ana.id, estado_anterior: estado, estado_nuevo: "cancelada", comentario: null });
    expect(despues.historial).toHaveLength(antes.historial.length + 1);
    expect(despues.avisos).toEqual(antes.avisos);
  });

  it("an Admin does not decide on, or enter, their own leave", async () => {
    const id = await pedir(admin);
    for (const accion of [aprobar, rechazar, pedirComprobante]) {
      await rechazado(id, () => accion(admin, id), PROPIA);
    }
    expect((await cargar(admin, admin.id, diaLibre())).error).toMatchObject(PROPIA);
    // Another Admin does.
    expect((await aprobar(adminDos, id)).error).toBeNull();
  });

  it("a reason is required to reject and to ask for a proof", async () => {
    const id = await pedir(ana);
    for (const motivo of ["", "   ", "\n\t"]) {
      await rechazado(id, () => rechazar(admin, id, motivo), MOTIVO);
      await rechazado(id, () => pedirComprobante(admin, id, motivo), MOTIVO);
    }
  });

  it("an Empleado decides nothing, not even on their own; only the owner cancels", async () => {
    const id = await pedir(ana);
    for (const quien of [ana, beto]) {
      for (const accion of [aprobar, rechazar, pedirComprobante]) await rechazado(id, () => accion(quien, id), PERMISO);
      expect((await cargar(quien, beto.id, diaLibre())).error).toMatchObject(PERMISO);
    }
    await rechazado(id, () => cancelar(admin, id), PERMISO);
  });

  it("someone else's leave and an unknown one get the same answer", async () => {
    const id = await pedir(ana);
    const errores = [];
    for (const buscada of [id, randomUUID()]) {
      for (const { error } of [await cancelar(beto, buscada), await registrar(beto, buscada, rutaDe(beto.id, buscada))]) {
        expect(error).toMatchObject(NO_ENCONTRADA);
        errores.push(error?.message);
      }
    }
    expect(new Set(errores).size).toBe(1);
    for (const accion of [aprobar, rechazar, pedirComprobante, cancelar]) {
      expect((await accion(admin, randomUUID())).error).toMatchObject(NO_ENCONTRADA);
    }
    expect((await licencia(id)).estado).toBe("pendiente");
  });

  it("a request whose owner was deactivated can still be closed, with no notification", async () => {
    const cuenta = await usuario("lic-baja");
    const id = await pedir(cuenta);
    const antes = await avisos(id);
    expect((await admin.client.rpc("desactivar_cuenta", { p_profile_id: cuenta.id, p_motivo: "Prueba" })).error).toBeNull();
    expect((await rechazar(admin, id)).error).toBeNull();
    expect((await licencia(id)).estado).toBe("rechazada");
    expect(await avisos(id)).toEqual(antes);
  });
});

describe("licencia_cargar_admin", () => {
  it("enters an approved leave, with who entered it, and tells the employee only", async () => {
    for (const empleado of [ana, adminDos]) {
      const { data: id, error } = await cargar(admin, empleado.id, diaLibre());
      expect(error).toBeNull();
      expect(await licencia(id!)).toMatchObject({ empleado_id: empleado.id, estado: "aprobada", cargada_por_admin_id: admin.id });
      expect(await historial(id!)).toEqual([{ actor_id: admin.id, estado_anterior: null, estado_nuevo: "aprobada", comentario: null }]);
      expect(await avisos(id!)).toEqual([`licencia_aprobada ${empleado.id}`]);
    }
  });

  it("refuses invalid dates and an unknown or deactivated account", async () => {
    expect((await cargar(admin, ana.id, "2029-02-02", "2029-02-01")).error).toMatchObject(FECHAS);
    for (const id of [inactivo.id, randomUUID()]) {
      expect((await cargar(admin, id, diaLibre())).error).toMatchObject(EMPLEADO);
    }
    const { data } = await service.from("licencias").select("id").eq("empleado_id", inactivo.id);
    expect(data).toEqual([]);
  });
});

describe("licencia_registrar_comprobante", () => {
  it("the owner on a pending leave: one row, no change of state, nobody told", async () => {
    const id = await pedir(ana);
    const antes = await foto(id);
    const path = rutaDe(ana.id, id, "jpg");
    expect((await adjuntar(ana, id, path)).error).toBeNull();
    expect(await foto(id)).toEqual({ ...antes, comprobantes: [{ archivo_path: path, subido_por: ana.id }] });
  });

  it("the owner answering a request for a proof: back to pending, with its line, and every other active Admin told again", async () => {
    for (const quien of [ana, adminDos]) {
      const id = await enEstado(quien, "comprobante_pedido");
      const antes = await foto(id);
      expect((await adjuntar(quien, id, rutaDe(quien.id, id))).error).toBeNull();
      const despues = await foto(id);
      expect(despues.licencia.estado).toBe("pendiente");
      expect(despues.historial).toEqual([
        ...antes.historial,
        { actor_id: quien.id, estado_anterior: "comprobante_pedido", estado_nuevo: "pendiente", comentario: null },
      ]);
      expect(despues.avisos).toEqual([...antes.avisos, ...(await adminsActivosSalvo(quien.id))].sort());
    }
  });

  it.each(ESTADOS)("who can attach on %s", async (estado) => {
    const id = await enEstado(ana, estado);
    const abierta = estado === "pendiente" || estado === "comprobante_pedido";
    // The Admin first: their upload never changes the state.
    const antes = await foto(id);
    if (abierta || estado === "aprobada") {
      const path = rutaDe(ana.id, id);
      expect((await adjuntar(admin, id, path)).error).toBeNull();
      expect(await foto(id)).toEqual({ ...antes, comprobantes: [{ archivo_path: path, subido_por: admin.id }] });
    } else {
      await rechazado(id, () => registrar(admin, id, rutaDe(ana.id, id)), ESTADO);
    }
    if (!abierta) await rechazado(id, () => registrar(ana, id, rutaDe(ana.id, id)), ESTADO);
  });

  it("refuses a path of another owner, of another leave, or malformed", async () => {
    const id = await pedir(ana);
    const otra = await pedir(ana);
    for (const path of [
      rutaDe(beto.id, id),
      rutaDe(ana.id, otra),
      rutaDe(ana.id, id, "gif"),
      `${ana.id}/${id}/archivo.pdf`,
      `${ana.id}/${id}/../${randomUUID()}.pdf`,
      "",
    ]) {
      await rechazado(id, () => registrar(ana, id, path), { code: "22023", hint: null }, path);
    }
  });

  it("refuses a well-formed path with no stored file, for the owner and an Admin, and changes nothing", async () => {
    for (const estado of ["pendiente", "comprobante_pedido"] as const) {
      const id = await enEstado(ana, estado);
      const path = rutaDe(ana.id, id);
      // Another file of the same leave, and the same name in another bucket,
      // do not count.
      objetos.push(rutaDe(ana.id, id));
      await subir(service, LICENCIAS_BUCKET, objetos.at(-1)!, fakePdf("otro"), "application/pdf");
      await subir(service, RECIBOS_BUCKET, path, fakePdf("otro bucket"), "application/pdf");
      try {
        await rechazado(id, () => registrar(ana, id, path), ARCHIVO, estado);
        await rechazado(id, () => registrar(admin, id, path), ARCHIVO, estado);
      } finally {
        await service.storage.from(RECIBOS_BUCKET).remove([path]);
      }
      expect((await licencia(id)).estado).toBe(estado);

      // Once stored, it is registered as usual.
      expect((await adjuntar(ana, id, path)).error).toBeNull();
      expect(await comprobantes(id)).toEqual([{ archivo_path: path, subido_por: ana.id }]);
      expect((await licencia(id)).estado).toBe("pendiente");
    }
  });

  it("takes 5 proofs and refuses the sixth, whoever attaches it", async () => {
    const id = await pedir(ana);
    // At the same time: the count is taken under the lock.
    const respuestas = await Promise.all(Array.from({ length: 7 }, () => adjuntar(ana, id, rutaDe(ana.id, id))));
    expect(respuestas.filter((r) => r.error === null)).toHaveLength(5);
    await rechazado(id, () => registrar(ana, id, rutaDe(ana.id, id)), LIMITE);
    await rechazado(id, () => registrar(admin, id, rutaDe(ana.id, id)), LIMITE);
  });
});

describe("isolation", () => {
  it("an Empleado reads their own leaves, proofs and history only; an Admin every one; deactivated and anon none", async () => {
    const deAna = await enEstado(ana, "rechazada");
    const abierta = await pedir(ana);
    expect((await adjuntar(ana, abierta, rutaDe(ana.id, abierta))).error).toBeNull();
    const deBeto = await pedir(beto);
    const deInactivo = await service
      .from("licencias")
      .insert({ empleado_id: inactivo.id, tipo: "salud", desde: "2020-01-01", hasta: "2020-01-01" })
      .select("id")
      .single();
    expect(deInactivo.error).toBeNull();

    const leer = async (c: TypedClient, ids: string[]) => {
      const [l, comp, h] = await Promise.all([
        c.from("licencias").select("id").in("id", ids),
        c.from("licencia_comprobantes").select("licencia_id").in("licencia_id", ids),
        c.from("licencia_historial").select("licencia_id").in("licencia_id", ids),
      ]);
      return [l, comp, h].map((r) => r.error?.code ?? r.data!.length);
    };
    const todas = [deAna, abierta];
    expect(await leer(ana.client, todas)).toEqual([2, 1, 3]);
    expect(await leer(admin.client, todas)).toEqual([2, 1, 3]);
    expect(await leer(beto.client, todas)).toEqual([0, 0, 0]);
    expect(await leer(inactivo.porToken, [...todas, deInactivo.data!.id])).toEqual([0, 0, 0]);
    expect(await leer(anonClient(), todas)).toEqual(["42501", "42501", "42501"]);

    // Unfiltered, the owner's list has nobody else's.
    const propias = await ana.client.from("licencias").select("id, empleado_id");
    expect(new Set(propias.data!.map((l) => l.empleado_id))).toEqual(new Set([ana.id]));
    expect(propias.data!.map((l) => l.id)).not.toContain(deBeto);
    // The reason of a rejection reaches the employee.
    const motivo = await ana.client.from("licencia_historial").select("comentario").eq("licencia_id", deAna).eq("estado_nuevo", "rechazada");
    expect(motivo.data).toEqual([{ comentario: "No corresponde" }]);
  });

  it("the triggers refuse, for the service role too, any direct change and any delete", async () => {
    const id = await pedir(ana);
    expect((await adjuntar(ana, id, rutaDe(ana.id, id))).error).toBeNull();
    const cambiar = (valores: Database["public"]["Tables"]["licencias"]["Update"]) =>
      service.from("licencias").update(valores).eq("id", id);
    for (const valores of [
      { estado: "aprobada" as const },
      { actualizada_en: new Date().toISOString() },
      { empleado_id: beto.id },
      { tipo: "examen" as const },
      { desde: "2000-01-01" },
      { hasta: "2099-01-01" },
      { nota: "Otra" },
      { cargada_por_admin_id: admin.id },
      { creada_en: "2020-01-01" },
    ]) {
      await rechazado(id, () => cambiar(valores), INMUTABLE, Object.keys(valores)[0]);
    }
    await rechazado(id, () => service.from("licencias").delete().eq("id", id), INMUTABLE);
    await rechazado(id, () => service.from("licencia_historial").update({ comentario: "x" }).eq("licencia_id", id), SOLO_AGREGAR);
    await rechazado(id, () => service.from("licencia_historial").delete().eq("licencia_id", id), SOLO_AGREGAR);
    await rechazado(id, () => service.from("licencia_comprobantes").update({ subido_por: beto.id }).eq("licencia_id", id), SOLO_AGREGAR);
    await rechazado(id, () => service.from("licencia_comprobantes").delete().eq("licencia_id", id), SOLO_AGREGAR);
  });
});

describe("the licencias bucket", () => {
  const subirComo = (c: TypedClient, path: string, cuerpo: Buffer = fakePdf("comprobante"), contentType = "application/pdf") => {
    objetos.push(path);
    return c.storage.from(LICENCIAS_BUCKET).upload(path, cuerpo, { contentType });
  };
  const lee = async (c: TypedClient, path: string) => (await c.storage.from(LICENCIAS_BUCKET).download(path)).data !== null;

  it("is private, 10 MB, PDF, JPG and PNG only", async () => {
    const { data } = await service.storage.getBucket(LICENCIAS_BUCKET);
    expect(data).toMatchObject({
      public: false,
      file_size_limit: 10 * 1024 * 1024,
      allowed_mime_types: ["application/pdf", "image/jpeg", "image/png"],
    });
    const id = await pedir(ana);
    expect((await subirComo(ana.client, rutaDe(ana.id, id, "png"), fakePng("ok"), "image/png")).error).toBeNull();
    expect((await subirComo(ana.client, rutaDe(ana.id, id), Buffer.from("texto"), "text/plain")).error).not.toBeNull();
    expect((await subirComo(ana.client, rutaDe(ana.id, id), Buffer.alloc(10 * 1024 * 1024 + 1))).error).not.toBeNull();
  });

  it("the owner reads their own upload, registered or not; others never; an Admin always", async () => {
    const id = await pedir(ana);
    const path = rutaDe(ana.id, id);
    expect((await subirComo(ana.client, path)).error).toBeNull();
    // Not registered yet: whoever uploaded it reads it, so it can be swept
    // (F3-04).
    expect(await lee(ana.client, path)).toBe(true);
    for (const c of [beto.client, inactivo.porToken, anonClient()]) expect(await lee(c, path)).toBe(false);
    expect(await lee(admin.client, path)).toBe(true);

    expect((await registrar(ana, id, path)).error).toBeNull();
    expect(await lee(ana.client, path)).toBe(true);
    expect((await ana.client.storage.from(LICENCIAS_BUCKET).createSignedUrl(path, 300)).data?.signedUrl).toBeTruthy();
    for (const c of [beto.client, inactivo.porToken, anonClient()]) {
      expect(await lee(c, path)).toBe(false);
      expect((await c.storage.from(LICENCIAS_BUCKET).createSignedUrl(path, 300)).data).toBeNull();
    }
  });

  it("uploads follow the leave: owner while open, Admin also once approved, nobody on a closed one or in another folder", async () => {
    const abierta = await pedir(ana);
    const aprobada = await enEstado(ana, "aprobada");
    const rechazada = await enEstado(ana, "rechazada");
    const casos: [string, TypedClient, string, boolean][] = [
      ["owner, comprobante pedido", ana.client, rutaDe(ana.id, await enEstado(ana, "comprobante_pedido")), true],
      ["owner, approved", ana.client, rutaDe(ana.id, aprobada), false],
      ["Admin, approved", admin.client, rutaDe(ana.id, aprobada), true],
      ["owner, rejected", ana.client, rutaDe(ana.id, rechazada), false],
      ["Admin, rejected", admin.client, rutaDe(ana.id, rechazada), false],
      ["Admin, own approved", admin.client, rutaDe(admin.id, await (async () => {
        const id = await pedir(admin);
        expect((await aprobar(adminDos, id)).error).toBeNull();
        return id;
      })()), false],
      ["another Empleado", beto.client, rutaDe(ana.id, abierta), false],
      ["own folder, someone else's leave", beto.client, rutaDe(beto.id, abierta), false],
      ["Admin, folder of another owner", admin.client, rutaDe(beto.id, abierta), false],
      ["unknown leave", ana.client, rutaDe(ana.id, randomUUID()), false],
      ["anon", anonClient(), rutaDe(ana.id, abierta), false],
    ];
    for (const [etiqueta, c, path, permitido] of casos) {
      expect((await subirComo(c, path)).error === null, etiqueta).toBe(permitido);
    }
  });

  it("an Admin uploads and registers a proof on someone else's leave in comprobante_pedido, which stays there", async () => {
    const id = await enEstado(ana, "comprobante_pedido");
    const antes = await foto(id);
    const path = rutaDe(ana.id, id);
    expect((await subirComo(admin.client, path)).error).toBeNull();
    expect((await registrar(admin, id, path)).error).toBeNull();
    // Only the owner's proof sends it back to pendiente.
    expect(antes.licencia.estado).toBe("comprobante_pedido");
    expect(await foto(id)).toEqual({ ...antes, comprobantes: [{ archivo_path: path, subido_por: admin.id }] });
  });
});

describe("purgar_cuenta", () => {
  async function rechazaPurga(cuenta: TestUser) {
    const { error } = await admin.client.rpc("purgar_cuenta", { p_profile_id: cuenta.id, p_email_confirmacion: cuenta.email });
    expect(error).toMatchObject({ code: "55000", hint: "cuenta_con_licencias" });
    session.client = admin.client;
    expect(await purgarCuenta({ profileId: cuenta.id, emailConfirmacion: cuenta.email })).toEqual({
      ok: false,
      error: copy.cuentas.errors.tieneLicencias,
    });
    expect((await service.from("profiles").select("id").eq("id", cuenta.id)).data).toHaveLength(1);
    expect((await service.from("legajos").select("id").eq("profile_id", cuenta.id)).data).toHaveLength(1);
    expect((await service.auth.admin.getUserById(cuenta.id)).data.user?.id).toBe(cuenta.id);
  }
  const avisosDe = async (id: string) =>
    (await service.from("notificaciones").select("id", { count: "exact", head: true }).eq("destinatario_id", id)).count;

  it("refuses the owner of a leave and deletes nothing, notifications included", async () => {
    const cuenta = await usuario("lic-purga-duena");
    expect((await cargar(admin, cuenta.id, diaLibre())).error).toBeNull();
    expect(await avisosDe(cuenta.id)).toBe(1);
    await rechazaPurga(cuenta);
    expect(await avisosDe(cuenta.id)).toBe(1);
  });

  it("refuses who entered a leave, who attached a proof and who only decided one", async () => {
    // Rows written directly, so each account is named in one place only.
    const fila = (valores: Partial<Database["public"]["Tables"]["licencias"]["Insert"]> = {}) => {
      const dia = diaLibre();
      return service
        .from("licencias")
        .insert({ empleado_id: ana.id, tipo: "salud", desde: dia, hasta: dia, ...valores })
        .select("id")
        .single();
    };
    const cargadora = await usuario("lic-purga-cargo", "admin");
    expect((await fila({ cargada_por_admin_id: cargadora.id, estado: "aprobada" })).error).toBeNull();
    await rechazaPurga(cargadora);

    const adjuntadora = await usuario("lic-purga-adjunto", "admin");
    const conComprobante = (await fila()).data!.id;
    const comprobante = await service
      .from("licencia_comprobantes")
      .insert({ licencia_id: conComprobante, archivo_path: rutaDe(ana.id, conComprobante), subido_por: adjuntadora.id });
    expect(comprobante.error).toBeNull();
    await rechazaPurga(adjuntadora);

    const decisora = await usuario("lic-purga-decidio", "admin");
    expect((await aprobar(decisora, await pedir(ana))).error).toBeNull();
    await rechazaPurga(decisora);
  });

  it("an account with no leaves still purges, an Admin told about some included; earlier refusals come first", async () => {
    const limpia = await usuario("lic-purga-limpia");
    const adminLimpio = await usuario("lic-purga-admin-limpio", "admin");
    await pedir(ana);
    expect(await avisosDe(adminLimpio.id)).toBe(1);
    session.client = admin.client;
    for (const cuenta of [limpia, adminLimpio]) {
      expect(await purgarCuenta({ profileId: cuenta.id, emailConfirmacion: cuenta.email })).toMatchObject({ ok: true });
      expect((await service.from("profiles").select("id").eq("id", cuenta.id)).data).toEqual([]);
    }
    const { error } = await admin.client.rpc("purgar_cuenta", { p_profile_id: ana.id, p_email_confirmacion: "otro@mitsm.test" });
    expect(error).toMatchObject({ code: "55000", hint: "email_no_coincide" });
  });
});
