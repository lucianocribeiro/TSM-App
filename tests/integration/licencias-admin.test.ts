import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/copy/es-AR";
import { copyLicencias } from "@/lib/copy/licencias";
import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import { barrerComprobantesAdmin } from "@/lib/licencias/admin/limpieza";
import { LICENCIAS_BUCKET } from "@/lib/licencias/tipos";
import { fakePdf } from "./actores";
import { createTestUser, deleteTestUsers, serviceClient, type TestUser, type TypedClient } from "./helpers";

// F3-05 against the local stack: the Admin's Server Actions on leaves, the
// reads of the inbox, the detail and the legajo, and the Admin's sweep.
// Leaves cannot be deleted, so these accounts stay in the local database.

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const acciones = await import("@/app/(app)/aprobaciones/licencias/actions");
const propias = await import("@/app/(app)/mis-licencias/actions");
const campana = await import("@/lib/notificaciones/actions");
const { cargarBandeja, contarPendientes } = await import("@/lib/aprobaciones/bandeja-datos");
const { cargarLicenciaAdmin, listarLicenciasDe } = await import("@/lib/licencias/admin/datos");

const a = copyLicenciasAdmin.errors;
const e = copyLicencias.errors;
const fallo = (error: string) => ({ ok: false, error });
const service = serviceClient();
const PDF = "application/pdf";
const MINUTO = 60_000;
let admin: TestUser;
let adminDos: TestUser;
let ana: TestUser;
let beto: TestUser;
const objetos: string[] = [];

beforeAll(async () => {
  admin = await createTestUser(service, "licadm-admin", "admin");
  adminDos = await createTestUser(service, "licadm-admin-dos", "admin");
  ana = await createTestUser(service, "licadm-ana");
  beto = await createTestUser(service, "licadm-beto");
  expect((await service.from("legajos").update({ nombres: "Ana", apellido: "Licencias" }).eq("profile_id", ana.id)).error).toBeNull();
}, 120_000);

afterAll(async () => {
  session.client = null;
  if (objetos.length > 0) await service.storage.from(LICENCIAS_BUCKET).remove(objetos);
  await deleteTestUsers(service, [admin.id, adminDos.id, ana.id, beto.id]);
});

const como = (user: TestUser) => {
  session.client = user.client;
};

let dias = 0;
const diaLibre = () => new Date(Date.UTC(2034, 0, 1 + 2 * dias++)).toISOString().slice(0, 10);

async function pedir(user: TestUser): Promise<string> {
  como(user);
  const dia = diaLibre();
  const result = await propias.pedirLicencia({ tipo: "examen", desde: dia, hasta: dia, nota: "" });
  if (!result.ok || !result.data) throw new Error(`request failed: ${JSON.stringify(result)}`);
  return result.data.id;
}

async function filaDe(id: string) {
  const { data, error } = await service.from("licencias").select("estado, cargada_por_admin_id, licencia_comprobantes(id, archivo_path, subido_por)").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data;
}

async function avisosDe(user: TestUser, entidad: string) {
  const { data } = await service.from("notificaciones").select("tipo").eq("destinatario_id", user.id).eq("entidad_id", entidad);
  return (data ?? []).map((fila) => fila.tipo);
}

async function subirComo(client: TypedClient, path: string) {
  const { error } = await client.storage.from(LICENCIAS_BUCKET).upload(path, fakePdf("comprobante"), { contentType: PDF });
  expect(error).toBeNull();
  objetos.push(path);
}

const existe = async (path: string) => (await service.storage.from(LICENCIAS_BUCKET).download(path)).data !== null;

// The browser's three steps, as the signed-in Admin.
async function adjuntar(quien: TestUser, licenciaId: string) {
  como(quien);
  const preparada = await acciones.prepararComprobanteAdmin({ licenciaId, fileName: "nota.pdf", mimeType: PDF, sizeBytes: 20 });
  if (!preparada.ok || !preparada.data) throw new Error(`prepare failed: ${JSON.stringify(preparada)}`);
  await subirComo(quien.client, preparada.data.path);
  return { path: preparada.data.path, result: await acciones.registrarComprobanteAdmin({ licenciaId, path: preparada.data.path }) };
}

describe("deciding", () => {
  it("approves once, and notifies the owner", async () => {
    const id = await pedir(ana);
    como(admin);
    expect(await acciones.aprobarLicencia({ licenciaId: id })).toEqual({ ok: true });
    expect((await filaDe(id)).estado).toBe("aprobada");
    expect(await avisosDe(ana, id)).toEqual(["licencia_aprobada"]);
    expect(await acciones.aprobarLicencia({ licenciaId: id })).toEqual(fallo(e.estadoInvalido));
    expect(await acciones.rechazarLicencia({ licenciaId: id, motivo: "Tarde" })).toEqual(fallo(e.estadoInvalido));
  });

  it("asks for a proof with its reason, then rejects with another; both stay in the history", async () => {
    const id = await pedir(ana);
    como(admin);
    expect(await acciones.pedirComprobanteDeLicencia({ licenciaId: id, motivo: "  Falta el certificado " })).toEqual({ ok: true });
    expect((await filaDe(id)).estado).toBe("comprobante_pedido");
    expect(await acciones.pedirComprobanteDeLicencia({ licenciaId: id, motivo: "Otra vez" })).toEqual(fallo(e.estadoInvalido));
    expect(await acciones.rechazarLicencia({ licenciaId: id, motivo: "   " })).toEqual(fallo("Escribí el motivo."));
    expect(await acciones.rechazarLicencia({ licenciaId: id, motivo: "No llegó" })).toEqual({ ok: true });
    const detalle = await cargarLicenciaAdmin(admin.client, admin.id, id);
    if (!detalle || detalle === "no-encontrada") throw new Error("detail not read");
    expect(detalle.historial.map(({ estado, motivo }) => [estado, motivo])).toEqual([
      ["pendiente", null],
      ["comprobante_pedido", "Falta el certificado"],
      ["rechazada", "No llegó"],
    ]);
    // The name from the legajo; without one, the email. Never an id.
    expect(detalle.historial.map(({ actor }) => actor)).toEqual(["Ana Licencias", admin.email, admin.email]);
    expect(detalle).toMatchObject({ propia: false, cargadaPor: null, empleado: { nombres: "Ana", apellido: "Licencias" } });
  });

  it("an Admin's own request: refused by every action, and nothing changes", async () => {
    const id = await pedir(admin);
    const propia = fallo("No podés resolver tu propio pedido.");
    como(admin);
    expect(await acciones.aprobarLicencia({ licenciaId: id })).toEqual(propia);
    expect(await acciones.rechazarLicencia({ licenciaId: id, motivo: "x" })).toEqual(propia);
    expect(await acciones.pedirComprobanteDeLicencia({ licenciaId: id, motivo: "x" })).toEqual(propia);
    expect(await acciones.prepararComprobanteAdmin({ licenciaId: id, fileName: "a.pdf", mimeType: PDF, sizeBytes: 9 })).toEqual(propia);
    const path = `${admin.id}/${id}/${randomUUID()}.pdf`;
    await subirComo(admin.client, path);
    expect(await acciones.registrarComprobanteAdmin({ licenciaId: id, path })).toEqual(propia);
    expect(await acciones.descartarComprobanteAdmin({ path })).toEqual(fallo(e.subirFallo));
    const dia = diaLibre();
    expect(await acciones.cargarLicencia({ empleadoId: admin.id, tipo: "salud", desde: dia, hasta: dia, nota: "" })).toEqual(fallo(a.cargarPropia));
    // Nor by calling the functions directly.
    for (const llamada of [
      admin.client.rpc("licencia_aprobar", { p_licencia: id }),
      admin.client.rpc("licencia_rechazar", { p_licencia: id, p_motivo: "x" }),
      admin.client.rpc("licencia_pedir_comprobante", { p_licencia: id, p_motivo: "x" }),
    ]) {
      expect((await llamada).error?.hint).toBe("licencia_propia");
    }
    expect(await filaDe(id)).toMatchObject({ estado: "pendiente", licencia_comprobantes: [] });
    expect(await cargarLicenciaAdmin(admin.client, admin.id, id)).toMatchObject({ propia: true });
    // Another Admin does.
    como(adminDos);
    expect(await acciones.aprobarLicencia({ licenciaId: id })).toEqual({ ok: true });
  });

  it("an Empleado executes none of them, on their own leave either", async () => {
    const id = await pedir(ana);
    como(ana);
    const noAutorizado = fallo(copy.cuentas.errors.noAutorizado);
    const dia = diaLibre();
    const path = `${ana.id}/${id}/${randomUUID()}.pdf`;
    for (const result of await Promise.all([
      acciones.aprobarLicencia({ licenciaId: id }),
      acciones.rechazarLicencia({ licenciaId: id, motivo: "x" }),
      acciones.pedirComprobanteDeLicencia({ licenciaId: id, motivo: "x" }),
      acciones.cargarLicencia({ empleadoId: beto.id, tipo: "salud", desde: dia, hasta: dia, nota: "" }),
      acciones.prepararComprobanteAdmin({ licenciaId: id, fileName: "a.pdf", mimeType: PDF, sizeBytes: 9 }),
      acciones.registrarComprobanteAdmin({ licenciaId: id, path }),
      acciones.descartarComprobanteAdmin({ path }),
      acciones.verComprobanteAdmin({ licenciaId: id, comprobanteId: randomUUID() }),
    ])) {
      expect(result).toEqual(noAutorizado);
    }
    expect((await filaDe(id)).estado).toBe("pendiente");
  });
});

describe("entering a leave for someone", () => {
  it("stays approved, says who entered it, notifies, and refuses an overlap or a deactivated account", async () => {
    como(admin);
    const dia = diaLibre();
    const datos = { empleadoId: beto.id, tipo: "vacaciones", desde: dia, hasta: dia, nota: "Acordada" };
    const result = await acciones.cargarLicencia(datos);
    if (!result.ok || !result.data) throw new Error(`load failed: ${JSON.stringify(result)}`);
    const { id } = result.data;
    expect(await filaDe(id)).toMatchObject({ estado: "aprobada", cargada_por_admin_id: admin.id });
    expect(await avisosDe(beto, id)).toEqual(["licencia_aprobada"]);
    expect(await cargarLicenciaAdmin(admin.client, admin.id, id)).toMatchObject({ cargadaPor: admin.email, nota: "Acordada" });
    expect(await acciones.cargarLicencia(datos)).toEqual(fallo(a.superpuesta));

    const baja = await createTestUser(service, "licadm-baja");
    expect((await admin.client.rpc("desactivar_cuenta", { p_profile_id: baja.id, p_motivo: "Prueba F3-05" })).error).toBeNull();
    expect(await acciones.cargarLicencia({ ...datos, empleadoId: baja.id })).toEqual(fallo(e.empleadoInvalido));
    await deleteTestUsers(service, [baja.id]);

    expect((await listarLicenciasDe(admin.client, beto.id))?.map((fila) => fila.id)).toEqual([id]);
  });
});

describe("proofs", () => {
  it("an Admin attaches to someone else's, in that person's folder; the state stays", async () => {
    const id = await pedir(ana);
    const { path, result } = await adjuntar(admin, id);
    expect(result).toEqual({ ok: true });
    expect(path.startsWith(`${ana.id}/${id}/`)).toBe(true);
    como(admin);
    expect(await acciones.pedirComprobanteDeLicencia({ licenciaId: id, motivo: "Falta otro" })).toEqual({ ok: true });
    expect((await adjuntar(admin, id)).result).toEqual({ ok: true });
    const fila = await filaDe(id);
    expect(fila.estado).toBe("comprobante_pedido");
    expect(fila.licencia_comprobantes.map((c) => c.subido_por)).toEqual([admin.id, admin.id]);
    // Registered: discarding it does nothing.
    await acciones.descartarComprobanteAdmin({ path });
    expect(await existe(path)).toBe(true);
    // Closed: no more.
    expect(await acciones.rechazarLicencia({ licenciaId: id, motivo: "x" })).toEqual({ ok: true });
    expect(await acciones.prepararComprobanteAdmin({ licenciaId: id, fileName: "a.pdf", mimeType: PDF, sizeBytes: 9 })).toEqual(fallo(e.estadoInvalido));
  });

  it("signs a registered proof of the leave asked for, and of no other", async () => {
    const [deAna, deBeto] = [await pedir(ana), await pedir(beto)];
    await adjuntar(admin, deAna);
    await adjuntar(admin, deBeto);
    const comprobanteId = (await filaDe(deAna)).licencia_comprobantes[0].id;
    const firmada = await acciones.verComprobanteAdmin({ licenciaId: deAna, comprobanteId });
    expect(firmada.ok && (await fetch(firmada.data!.url)).status).toBe(200);
    expect(await acciones.verComprobanteAdmin({ licenciaId: deBeto, comprobanteId })).toEqual(fallo(e.verFallo));
  });

  it("the employee's actions still reach only the caller's leaves, for an Admin too", async () => {
    const id = await pedir(ana);
    const { path } = await adjuntar(admin, id);
    const comprobanteId = (await filaDe(id)).licencia_comprobantes[0].id;
    como(admin);
    expect(await propias.cancelarLicencia({ licenciaId: id })).toMatchObject({ ok: false });
    expect(await propias.prepararComprobanteLicencia({ licenciaId: id, fileName: "a.pdf", mimeType: PDF, sizeBytes: 9 })).toEqual(fallo(e.noEncontrada));
    expect(await propias.registrarComprobanteLicencia({ licenciaId: id, path })).toEqual(fallo(e.subirFallo));
    expect(await propias.descartarComprobanteLicencia({ path })).toEqual(fallo(e.subirFallo));
    expect(await propias.verComprobanteLicencia({ comprobanteId })).toEqual(fallo(e.verFallo));
    expect(await filaDe(id)).toMatchObject({ estado: "pendiente", licencia_comprobantes: [{ id: comprobanteId }] });
  });

  it("the sweep removes this Admin's old unregistered files of that leave only", async () => {
    const id = await pedir(ana);
    const registrado = (await adjuntar(admin, id)).path;
    const ruta = (licencia: string) => `${ana.id}/${licencia}/${randomUUID()}.pdf`;
    const [mio, deOtroAdmin, deAna, deOtraLicencia] = [ruta(id), ruta(id), ruta(id), ruta(await pedir(ana))];
    await subirComo(admin.client, mio);
    await subirComo(adminDos.client, deOtroAdmin);
    await subirComo(ana.client, deAna);
    await subirComo(admin.client, deOtraLicencia);
    const barrer = (minutos: number) =>
      barrerComprobantesAdmin(admin.client, { empleadoId: ana.id, licenciaId: id }, new Date(Date.now() + minutos * MINUTO));
    expect(await barrer(10)).toMatchObject({ ok: true });
    expect(await existe(mio)).toBe(true);
    expect(await barrer(20)).toEqual({ ok: true, eliminados: 1 });
    expect(await existe(mio)).toBe(false);
    for (const path of [registrado, deOtroAdmin, deAna, deOtraLicencia]) expect(await existe(path)).toBe(true);
  });
});

describe("the inbox and its count", () => {
  it("lists open leaves of every account; counts other accounts' pending ones only", async () => {
    const pendiente = await pedir(ana);
    const esperando = await pedir(beto);
    const mia = await pedir(admin);
    como(admin);
    expect(await acciones.pedirComprobanteDeLicencia({ licenciaId: esperando, motivo: "Falta" })).toEqual({ ok: true });
    const bandeja = (await cargarBandeja(admin.id))!;
    const ver = (id: string) => bandeja.find((item) => item.id === id);
    expect(ver(pendiente)).toMatchObject({ clase: "licencia", estado: "pendiente", propio: false, nombre: "Ana Licencias" });
    expect(ver(esperando)).toMatchObject({ clase: "licencia", estado: "comprobante_pedido", propio: false });
    expect(ver(mia)).toMatchObject({ clase: "licencia", estado: "pendiente", propio: true });

    const antes = (await contarPendientes(admin.id))!;
    expect(await acciones.aprobarLicencia({ licenciaId: pendiente })).toEqual({ ok: true });
    expect(await contarPendientes(admin.id)).toBe(antes - 1);
    // Neither the one awaiting a proof nor their own was in the count.
    expect(await acciones.rechazarLicencia({ licenciaId: esperando, motivo: "x" })).toEqual({ ok: true });
    como(admin);
    expect(await propias.cancelarLicencia({ licenciaId: mia })).toEqual({ ok: true });
    expect(await contarPendientes(admin.id)).toBe(antes - 1);
  });

  it("the unread count is the caller's own", async () => {
    const lector = await createTestUser(service, "licadm-lector");
    como(lector);
    expect(await campana.contarNotificacionesSinLeer()).toEqual({ ok: true, data: { total: 0 } });
    await service.rpc("notificacion_crear", { p_destinatario: lector.id, p_tipo: "comunicado_nuevo", p_entidad: randomUUID() });
    expect(await campana.contarNotificacionesSinLeer()).toEqual({ ok: true, data: { total: 1 } });
    await admin.client.rpc("purgar_cuenta", { p_profile_id: lector.id, p_email_confirmacion: lector.email });
    await deleteTestUsers(service, [lector.id]);
  });
});
