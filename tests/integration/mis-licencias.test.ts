import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copyLicencias } from "@/lib/copy/licencias";
import { barrerComprobantes } from "@/lib/licencias/limpieza";
import { LICENCIAS_BUCKET } from "@/lib/licencias/tipos";
import { clienteConToken, crearDesactivado, fakePdf, type ActorCapturado } from "./actores";
import { anonClient, createTestUser, deleteTestUsers, serviceClient, type TestUser, type TypedClient } from "./helpers";
import { fakePng } from "./recibos";

// F3-04 against the local stack: the removal of files that never became a
// proof (storage policies and sweep), and the /mis-licencias Server Actions
// and reads as the screens use them. Leaves cannot be deleted, so these
// accounts stay in the local database.

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const acciones = await import("@/app/(app)/mis-licencias/actions");
const { cargarMiLicencia, listarMisLicencias } = await import("@/lib/licencias/datos");

const e = copyLicencias.errors;
const service = serviceClient();
const PDF = "application/pdf";
const MINUTO = 60_000;
let admin: TestUser;
let adminDos: TestUser;
let ana: TestUser;
let beto: TestUser;
let inactivo: ActorCapturado;
const cuentas: string[] = [];
const objetos: string[] = [];

beforeAll(async () => {
  admin = await createTestUser(service, "mislic-admin", "admin");
  adminDos = await createTestUser(service, "mislic-admin-dos", "admin");
  ana = await createTestUser(service, "mislic-ana");
  beto = await createTestUser(service, "mislic-beto");
  inactivo = await crearDesactivado(service, admin, "mislic-inactivo");
  cuentas.push(admin.id, adminDos.id, ana.id, beto.id, inactivo.id);
}, 120_000);

afterAll(async () => {
  session.client = null;
  if (objetos.length > 0) await service.storage.from(LICENCIAS_BUCKET).remove(objetos);
  await deleteTestUsers(service, cuentas);
});

function como(user: TestUser) {
  session.client = user.client;
}

let dias = 0;
const diaLibre = () => new Date(Date.UTC(2032, 0, 1 + 2 * dias++)).toISOString().slice(0, 10);

async function pedir(user: TestUser): Promise<string> {
  como(user);
  const dia = diaLibre();
  const result = await acciones.pedirLicencia({ tipo: "salud", desde: dia, hasta: dia, nota: "" });
  if (!result.ok || !result.data) throw new Error(`request failed: ${JSON.stringify(result)}`);
  return result.data.id;
}

const rutaDe = (empleado: string, licencia: string) => `${empleado}/${licencia}/${randomUUID()}.pdf`;

async function subirComo(client: TypedClient, path: string, cuerpo: Buffer = fakePdf("comprobante"), contentType = PDF) {
  const { error } = await client.storage.from(LICENCIAS_BUCKET).upload(path, cuerpo, { contentType });
  expect(error).toBeNull();
  objetos.push(path);
}

async function borrar(client: TypedClient, path: string): Promise<number> {
  const { data } = await client.storage.from(LICENCIAS_BUCKET).remove([path]);
  return data?.length ?? 0;
}

const existe = async (path: string) => (await service.storage.from(LICENCIAS_BUCKET).download(path)).data !== null;

// The three steps of the browser: prepare, upload with the user's session,
// register.
async function adjuntar(user: TestUser, licenciaId: string) {
  como(user);
  const preparada = await acciones.prepararComprobanteLicencia({ licenciaId, fileName: "Certificado.PDF", mimeType: PDF, sizeBytes: 20 });
  if (!preparada.ok || !preparada.data) throw new Error(`prepare failed: ${JSON.stringify(preparada)}`);
  const { path } = preparada.data;
  await subirComo(user.client, path);
  return { path, result: await acciones.registrarComprobanteLicencia({ licenciaId, path }) };
}

async function comprobantesDe(licenciaId: string) {
  const { data, error } = await service.from("licencia_comprobantes").select("id, archivo_path").eq("licencia_id", licenciaId);
  if (error) throw new Error(error.message);
  return data;
}

describe("storage: files with no proof row", () => {
  it("the owner removes their own; nobody else does", async () => {
    const path = rutaDe(ana.id, await pedir(ana));
    await subirComo(ana.client, path);
    // The Admin reads it, but did not upload it.
    for (const c of [beto.client, admin.client, inactivo.porToken, anonClient()]) expect(await borrar(c, path)).toBe(0);
    expect(await existe(path)).toBe(true);
    expect(await borrar(ana.client, path)).toBe(1);
    expect(await existe(path)).toBe(false);
  });

  it("an Admin removes the one they uploaded to someone else's leave; the owner and another Admin do not", async () => {
    const path = rutaDe(ana.id, await pedir(ana));
    await subirComo(admin.client, path);
    for (const c of [ana.client, adminDos.client, beto.client]) expect(await borrar(c, path)).toBe(0);
    expect(await existe(path)).toBe(true);
    expect(await borrar(admin.client, path)).toBe(1);
  });

  it("a registered proof is never removed: owner, Admins, another Empleado", async () => {
    const id = await pedir(ana);
    const propia = await adjuntar(ana, id);
    expect(propia.result).toEqual({ ok: true });
    const delAdmin = rutaDe(ana.id, id);
    await subirComo(admin.client, delAdmin);
    expect((await admin.client.rpc("licencia_registrar_comprobante", { p_licencia: id, p_archivo_path: delAdmin })).error).toBeNull();
    for (const path of [propia.path, delAdmin]) {
      for (const c of [ana.client, admin.client, adminDos.client, beto.client]) expect(await borrar(c, path)).toBe(0);
      expect(await existe(path)).toBe(true);
    }
  });

  it("an account deactivated after the upload does not remove its own", async () => {
    const user = await createTestUser(service, "mislic-baja");
    cuentas.push(user.id);
    const path = rutaDe(user.id, await pedir(user));
    await subirComo(user.client, path);
    // The token held before the deactivation, still unexpired.
    const { data } = await user.client.auth.getSession();
    const porToken = clienteConToken(data.session!.access_token);
    expect((await admin.client.rpc("desactivar_cuenta", { p_profile_id: user.id, p_motivo: "Prueba F3-04" })).error).toBeNull();
    expect(await borrar(porToken, path)).toBe(0);
    expect(await existe(path)).toBe(true);
  });
});

describe("registering and deleting the same file at once (AUD-F3-04-01)", () => {
  const RONDAS = 60;
  // Milliseconds the registration waits before starting, by round. The delete
  // goes through one more service, so most rounds need it to meet.
  const DEMORAS = [0, 0, 2, 4, 6, 8, 10, 13, 16, 20];

  it(`${RONDAS} rounds: the proof and its file both stay, or neither does`, async () => {
    const cuenta = { registro: 0, borrado: 0 };
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const id = await pedir(ana);
      const path = rutaDe(ana.id, id);
      await subirComo(ana.client, path);

      const [registro, borrado] = await Promise.all([
        new Promise((listo) => setTimeout(listo, DEMORAS[ronda % DEMORAS.length])).then(() =>
          ana.client.rpc("licencia_registrar_comprobante", { p_licencia: id, p_archivo_path: path }),
        ),
        ana.client.storage.from(LICENCIAS_BUCKET).remove([path]),
      ]);

      const filas = (await comprobantesDe(id)).length;
      const estado = { ronda, filas, archivo: await existe(path), borrados: borrado.data?.length, errorBorrado: borrado.error, hint: registro.error?.hint };
      if (registro.error === null) {
        expect(estado).toEqual({ ronda, filas: 1, archivo: true, borrados: 0, errorBorrado: null, hint: undefined });
        cuenta.registro++;
      } else {
        expect(estado).toEqual({ ronda, filas: 0, archivo: false, borrados: 1, errorBorrado: null, hint: "archivo_inexistente" });
        cuenta.borrado++;
      }
    }
    console.log(`AUD-F3-04-01: ${RONDAS} rounds, proof kept ${cuenta.registro}, file deleted ${cuenta.borrado}`);
  }, 120_000);
});

describe("sweep", () => {
  it.each(["empleado", "admin"] as const)("%s: removes own unregistered files older than 15 minutes, and nothing else", async (rol) => {
    const yo = rol === "admin" ? admin : ana;
    const id = await pedir(yo);
    const registrado = (await adjuntar(yo, id)).path;
    const huerfano = rutaDe(yo.id, id);
    await subirComo(yo.client, huerfano);
    // Someone else's orphan, which an Admin can read.
    const ajeno = rutaDe(beto.id, await pedir(beto));
    await subirComo(beto.client, ajeno);

    expect(await barrerComprobantes(yo.client, yo.id, new Date(Date.now() + 10 * MINUTO))).toEqual({ ok: true, eliminados: 0 });
    expect(await existe(huerfano)).toBe(true);
    expect(await barrerComprobantes(yo.client, yo.id, new Date(Date.now() + 20 * MINUTO))).toMatchObject({ ok: true });
    expect(await existe(huerfano)).toBe(false);
    expect(await existe(registrado)).toBe(true);
    expect(await existe(ajeno)).toBe(true);
  });
});

describe("Server Actions", () => {
  it("asks for a leave: the caller's, pending, with the note", async () => {
    como(ana);
    const result = await acciones.pedirLicencia({ tipo: "examen", desde: "2031-05-02", hasta: "2031-05-04", nota: "  Final  " });
    expect(result).toEqual({ ok: true, data: { id: expect.any(String) } });
    const id = (result as { data: { id: string } }).data.id;
    expect((await service.from("licencias").select("empleado_id, tipo, desde, hasta, nota, estado").eq("id", id).single()).data).toEqual({
      empleado_id: ana.id,
      tipo: "examen",
      desde: "2031-05-02",
      hasta: "2031-05-04",
      nota: "Final",
      estado: "pendiente",
    });
    expect(await acciones.pedirLicencia({ tipo: "salud", desde: "2031-05-04", hasta: "2031-05-09", nota: "" })).toEqual({ ok: false, error: e.superpuesta });
  });

  it("attaches up to 5 proofs, then refuses before any upload", async () => {
    const id = await pedir(ana);
    for (let i = 0; i < 5; i++) expect((await adjuntar(ana, id)).result).toEqual({ ok: true });
    como(ana);
    const sexto = { licenciaId: id, fileName: "a.pdf", mimeType: PDF, sizeBytes: 10 };
    expect(await acciones.prepararComprobanteLicencia(sexto)).toEqual({ ok: false, error: e.limiteComprobantes });
    expect(await comprobantesDe(id)).toHaveLength(5);
  });

  it("does not register a file that is missing or is not what its name says, and removes the latter", async () => {
    const id = await pedir(ana);
    como(ana);
    expect(await acciones.registrarComprobanteLicencia({ licenciaId: id, path: rutaDe(ana.id, id) })).toEqual({ ok: false, error: e.archivoInexistente });
    const disfrazado = rutaDe(ana.id, id);
    await subirComo(ana.client, disfrazado, fakePng("x"), "image/png");
    expect((await acciones.registrarComprobanteLicencia({ licenciaId: id, path: disfrazado })).ok).toBe(false);
    expect(await existe(disfrazado)).toBe(false);
    expect(await comprobantesDe(id)).toEqual([]);
  });

  it("discard removes an unregistered file and keeps a registered one", async () => {
    const id = await pedir(ana);
    const { path } = await adjuntar(ana, id);
    const suelto = rutaDe(ana.id, id);
    await subirComo(ana.client, suelto);
    como(ana);
    await acciones.descartarComprobanteLicencia({ path });
    expect(await existe(path)).toBe(true);
    expect(await acciones.descartarComprobanteLicencia({ path: suelto })).toEqual({ ok: true });
    expect(await existe(suelto)).toBe(false);
  });

  it("a requested proof shows its reason; attaching it goes back to pendiente; then it can be cancelled once", async () => {
    const id = await pedir(ana);
    expect((await admin.client.rpc("licencia_pedir_comprobante", { p_licencia: id, p_motivo: "Falta el certificado" })).error).toBeNull();
    expect(await cargarMiLicencia(ana.client, ana.id, id)).toMatchObject({ estado: "comprobante_pedido", motivoPedido: "Falta el certificado" });
    expect((await adjuntar(ana, id)).result).toEqual({ ok: true });
    const detalle = await cargarMiLicencia(ana.client, ana.id, id);
    expect(detalle).toMatchObject({ estado: "pendiente", motivoPedido: null, comprobantes: [{ id: expect.any(String) }] });
    expect((detalle as { historial: { estado: string }[] }).historial.map((linea) => linea.estado)).toEqual(["pendiente", "comprobante_pedido", "pendiente"]);

    como(ana);
    expect(await acciones.cancelarLicencia({ licenciaId: id })).toEqual({ ok: true });
    expect(await acciones.cancelarLicencia({ licenciaId: id })).toEqual({ ok: false, error: e.estadoInvalido });
    expect(await acciones.prepararComprobanteLicencia({ licenciaId: id, fileName: "a.pdf", mimeType: PDF, sizeBytes: 10 })).toEqual({
      ok: false,
      error: e.estadoInvalido,
    });
  });
});

describe("owner only, for an Admin too", () => {
  it("lists and opens the caller's leaves only", async () => {
    const deAna = await pedir(ana);
    const deAdmin = await pedir(admin);
    // The Admin's session does reach Ana's leave.
    expect((await admin.client.from("licencias").select("id").eq("id", deAna)).data).toEqual([{ id: deAna }]);
    for (const [yo, propia, ajena] of [
      [admin, deAdmin, deAna],
      [ana, deAna, deAdmin],
    ] as const) {
      const ids = (await listarMisLicencias(yo.client, yo.id))!.map((licencia) => licencia.id);
      expect(ids).toContain(propia);
      const { data } = await service.from("licencias").select("id").eq("empleado_id", yo.id);
      expect([...ids].sort()).toEqual(data!.map((fila) => fila.id).sort());
      expect(await cargarMiLicencia(yo.client, yo.id, ajena)).toBe("no-encontrada");
      expect(await cargarMiLicencia(yo.client, yo.id, randomUUID())).toBe("no-encontrada");
    }
    const desdes = (await listarMisLicencias(ana.client, ana.id))!.map((licencia) => licencia.desde);
    expect(desdes).toEqual([...desdes].sort().reverse());
  });

  it("signs the owner's proofs, and nobody else's", async () => {
    const id = await pedir(ana);
    await adjuntar(ana, id);
    const [{ id: comprobanteId }] = await comprobantesDe(id);
    como(ana);
    const propia = await acciones.verComprobanteLicencia({ comprobanteId });
    expect(propia.ok).toBe(true);
    const url = (propia as { data: { url: string } }).data.url;
    expect((await fetch(url)).status).toBe(200);
    for (const otro of [admin, beto]) {
      como(otro);
      expect(await acciones.verComprobanteLicencia({ comprobanteId })).toEqual({ ok: false, error: e.verFallo });
    }
  });

  it("an Admin does not cancel or attach to someone else's from here", async () => {
    const id = await pedir(ana);
    como(admin);
    expect((await acciones.cancelarLicencia({ licenciaId: id })).ok).toBe(false);
    expect(await acciones.prepararComprobanteLicencia({ licenciaId: id, fileName: "a.pdf", mimeType: PDF, sizeBytes: 10 })).toEqual({
      ok: false,
      error: e.noEncontrada,
    });
    expect((await service.from("licencias").select("estado").eq("id", id).single()).data).toEqual({ estado: "pendiente" });
  });
});
