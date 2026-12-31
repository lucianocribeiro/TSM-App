import { randomUUID } from "node:crypto";
import { isValidElement, type ReactNode } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { HOME_PATH } from "@/lib/auth/gate";
import type { Database } from "@/lib/supabase/database.types";
import { copy } from "@/lib/copy/es-AR";
import { copyComunicados } from "@/lib/copy/comunicados";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { crearDesactivado, fakePdf, legajoIdDe } from "./actores";
import { createTestUser, deleteTestUsers, serviceClient, type TestUser } from "./helpers";
import { escribirLaboral, itemId, laboralCompleto } from "./laborales";
import { COMUNICADOS_BUCKET } from "./matriz-acceso";

// F3-08 against the local stack: the reads, the Server Actions with their
// effects, and the sweep, each with the caller's own session. The database
// functions are in comunicados.test.ts and every refused caller of the
// actions in acciones-frontera.test.ts.
//
// Every announcement is deleted at the end. The Admins stay in the local
// database: comunicados_borrados names them.

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({}),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const { listarRecibidos, contarSinLeer, cargarComunicado } = await import("@/lib/comunicados/datos");
const { cargarGestion, cargarLecturas, cargarEdicion, cargarOpciones } = await import("@/lib/comunicados/admin/datos");
const { barrerAdjuntos } = await import("@/lib/comunicados/admin/limpieza");
const propias = await import("@/app/(app)/comunicados/actions");
const gestion = await import("@/app/(app)/comunicados/gestion/actions");
const { default: DetallePage } = await import("@/app/(app)/comunicados/[id]/page");
const { default: GestionPage } = await import("@/app/(app)/comunicados/gestion/page");
const { default: NuevoPage } = await import("@/app/(app)/comunicados/nuevo/page");
const { default: EditarPage } = await import("@/app/(app)/comunicados/[id]/editar/page");
const { default: LecturasPage } = await import("@/app/(app)/comunicados/[id]/lecturas/page");

type Publicar = Database["public"]["Functions"]["comunicado_publicar"]["Args"];

const service = serviceClient();
const e = copyComunicadosAdmin.errors;
const fallo = (error: string) => ({ ok: false, error });
const TEXTO = { titulo: "Aviso de la app", cuerpo: "Uno\n\nDos" };
const MINUTO = 60_000;

let admin: TestUser;
let otroAdmin: TestUser;
let ana: TestUser;
let beto: TestUser;
let ventas: string;
const cuentas: string[] = [];
const publicados: string[] = [];

const como = (user: { client: unknown }) => {
  session.client = user.client;
};
async function usuario(label: string, rol: "empleado" | "admin" = "empleado") {
  const user = await createTestUser(service, label, rol);
  cuentas.push(user.id);
  return user;
}
async function publicado(args: Partial<Publicar>): Promise<string> {
  const { data, error } = await admin.client.rpc("comunicado_publicar", { p_id: randomUUID(), p_titulo: TEXTO.titulo, p_cuerpo: TEXTO.cuerpo, p_audiencia: "personas", ...args });
  if (error) throw new Error(`comunicado_publicar failed: ${error.message}`);
  publicados.push(data);
  return data;
}
const campos = (id: string, extra: object = {}) => ({ id, ...TEXTO, audiencia: "personas", area: "", sucursal: "", personas: [ana.id], ...extra });
const pdf = (fileName: string) => ({ fileName, mimeType: "application/pdf", sizeBytes: 10 });
// As the browser does it: paths from the action, then the Admin's upload.
async function subidos(comunicadoId: string | null, nombres: string[]) {
  como(admin);
  const preparada = await gestion.prepararAdjuntosComunicado({ comunicadoId, archivos: nombres.map(pdf) });
  if (!preparada.ok || !preparada.data) throw new Error("paths were refused");
  for (const path of preparada.data.paths) {
    const { error } = await admin.client.storage.from(COMUNICADOS_BUCKET).upload(path, fakePdf("app"), { contentType: "application/pdf" });
    if (error) throw new Error(`upload failed: ${error.message}`);
  }
  publicados.push(preparada.data.id);
  const { id, paths } = preparada.data;
  return { id, paths, adjuntos: paths.map((path, i) => ({ path, nombre: nombres[i] })) };
}
const existe = async (path: string) => (await service.storage.from(COMUNICADOS_BUCKET).download(path)).data !== null;
const adjuntosDe = async (id: string) =>
  (await service.from("comunicado_adjuntos").select("id, archivo_path").eq("comunicado_id", id).order("archivo_path")).data ?? [];
const recibidos = async (user: TestUser) => {
  const lista = await listarRecibidos(user.client, user.id);
  if (!lista) throw new Error("the list could not be read");
  return lista;
};
const detalle = (id: string, searchParams = {}) => DetallePage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(searchParams) });

beforeAll(async () => {
  admin = await usuario("coapp-admin", "admin");
  otroAdmin = await usuario("coapp-otro-admin", "admin");
  ana = await usuario("coapp-ana");
  beto = await usuario("coapp-beto");
  for (const [user, nombres, apellido] of [[ana, "Ana", "Coappari"], [beto, "Beto", "Coappari"]] as const) {
    expect((await service.from("legajos").update({ nombres, apellido }).eq("profile_id", user.id)).error).toBeNull();
  }
  // Ventas; beto has no group E.
  await escribirLaboral(service, await legajoIdDe(service, ana.id), await laboralCompleto(service, "COA"));
  ventas = await itemId(service, "area", "Ventas");
}, 120_000);

afterAll(async () => {
  session.client = null;
  const { data } = await service.from("comunicados").select("id").in("id", publicados);
  for (const { id } of data ?? []) {
    const { data: paths } = await admin.client.rpc("comunicado_borrar", { p_id: id });
    if (paths?.length) await service.storage.from(COMUNICADOS_BUCKET).remove(paths);
  }
  await deleteTestUsers(service, cuentas);
}, 120_000);

describe("received", () => {
  it("each account gets its own, newest first, unread until opened; nothing says who else got them", async () => {
    const primero = await publicado({ p_personas: [ana.id, beto.id] });
    const porArea = await publicado({ p_audiencia: "area", p_area: ventas });
    const deBeto = await publicado({ p_personas: [beto.id] });

    const deAna = await recibidos(ana);
    expect(deAna.map((c) => c.id)).toEqual([porArea, primero]);
    expect(deAna[1]).toEqual({ id: primero, titulo: TEXTO.titulo, publicadoEn: expect.any(String), editadoEn: null, adjuntos: 0, leido: false });
    expect(await contarSinLeer(ana.client, ana.id)).toBe(2);

    const abierto = await cargarComunicado(ana.client, ana.id, porArea);
    expect(abierto).toEqual({ id: porArea, ...TEXTO, publicadoEn: expect.any(String), editadoEn: null, adjuntos: [], porLeer: true });
    for (const dato of [deAna, abierto]) {
      const texto = JSON.stringify(dato);
      for (const ajeno of [ventas, "Ventas", beto.id, admin.id, "audiencia"]) expect(texto).not.toContain(ajeno);
    }

    como(ana);
    expect(await propias.marcarComunicadoLeido({ comunicadoId: porArea })).toEqual({ ok: true });
    expect((await recibidos(ana)).map((c) => c.leido)).toEqual([true, false]);
    expect(await contarSinLeer(ana.client, ana.id)).toBe(1);
    expect(await contarSinLeer(beto.client, beto.id)).toBe(2);
    expect(await cargarComunicado(ana.client, ana.id, porArea)).toMatchObject({ porLeer: false });

    expect(await cargarComunicado(ana.client, ana.id, deBeto)).toBe("no-encontrado");
    expect(await propias.marcarComunicadoLeido({ comunicadoId: deBeto })).toEqual(fallo(copyComunicados.errors.noEncontrado));
  });

  it("an Admin's list and count have only the ones addressed to them; they can open the rest, never as unread", async () => {
    const ajeno = await publicado({ p_personas: [ana.id] });
    const propio = await publicado({ p_personas: [otroAdmin.id, ana.id] });
    expect((await recibidos(otroAdmin)).map((c) => c.id)).toEqual([propio]);
    expect(await contarSinLeer(otroAdmin.client, otroAdmin.id)).toBe(1);
    expect(await cargarComunicado(otroAdmin.client, otroAdmin.id, ajeno)).toMatchObject({ id: ajeno, porLeer: false });
    // Another account's read is not theirs.
    expect((await ana.client.rpc("comunicado_marcar_leido", { p_id: propio })).error).toBeNull();
    expect(await recibidos(otroAdmin)).toMatchObject([{ id: propio, leido: false }]);
  });

  it("the page: not addressed, unknown and malformed are the same 404; from a notification, the list", async () => {
    const deBeto = await publicado({ p_personas: [beto.id] });
    como(ana);
    for (const id of [deBeto, randomUUID(), "x"]) await expect(detalle(id), id).rejects.toThrow("NEXT_NOT_FOUND");
    for (const id of [deBeto, randomUUID()]) await expect(detalle(id, { aviso: "1" }), id).rejects.toThrow("NEXT_REDIRECT:/comunicados");
    como(beto);
    expect(isValidElement((await detalle(deBeto)) as ReactNode)).toBe(true);
  });
});

describe("publishing, editing and deleting", () => {
  it("publishes with its files; only who sees it, or an Admin, gets a signed URL", async () => {
    const { id, paths, adjuntos: nuevosAdjuntos } = await subidos(null, ["uno.pdf", "dos.pdf"]);
    expect(paths.every((path) => path.startsWith(`${id}/`))).toBe(true);
    expect(await gestion.publicarComunicado({ ...campos(id), adjuntos: nuevosAdjuntos })).toEqual({ ok: true });
    const adjuntos = await adjuntosDe(id);
    expect(adjuntos.map((a) => a.archivo_path)).toEqual([...paths].sort());
    expect((await recibidos(ana)).find((c) => c.id === id)).toMatchObject({ adjuntos: 2, leido: false });

    // Their names, for who sees it and on the Admin's screens (CR-12).
    const nombres = [{ id: expect.any(String), nombre: "dos.pdf" }, { id: expect.any(String), nombre: "uno.pdf" }];
    expect(await cargarComunicado(ana.client, ana.id, id)).toMatchObject({ adjuntos: nombres });
    expect(await cargarComunicado(beto.client, beto.id, id)).toBe("no-encontrado");
    expect(await cargarEdicion(id)).toMatchObject({ comunicado: { adjuntos: nombres } });
    expect((await cargarGestion())?.find((c) => c.id === id)).toMatchObject({ adjuntos: nombres });

    const [{ id: adjuntoId }] = adjuntos;
    for (const user of [ana, otroAdmin]) {
      como(user);
      const url = await propias.verAdjuntoComunicado({ adjuntoId });
      expect(url).toEqual({ ok: true, data: { url: expect.stringContaining("token=") } });
      expect((await fetch(url.ok ? url.data!.url : "")).status).toBe(200);
    }
    como(beto);
    expect(await propias.verAdjuntoComunicado({ adjuntoId })).toEqual(fallo(copyComunicados.errors.verFallo));

    // A retry of the same publication.
    como(admin);
    expect(await gestion.publicarComunicado({ ...campos(id), adjuntos: [] })).toEqual(fallo(e.yaPublicado));
    // Discarding a published file does nothing to it.
    await gestion.descartarAdjuntosComunicado({ paths: [paths[0]] });
    expect(await existe(paths[0])).toBe(true);
  });

  it("refuses files that are not there or are not what they say, and publishes nothing", async () => {
    const { id, paths } = await subidos(null, ["uno.pdf"]);
    const falso = `${id}/${randomUUID()}.png`;
    expect((await service.storage.from(COMUNICADOS_BUCKET).upload(falso, fakePdf("x"), { contentType: "application/pdf" })).error).toBeNull();
    const otra = await subidos(null, ["otra.pdf"]);
    for (const [adjuntos, error] of [
      [[paths[0], `${id}/${randomUUID()}.pdf`], e.archivoInexistente],
      [[paths[0], otra.paths[0]], e.archivoInexistente],
      [[paths[0], "x.pdf"], e.archivoInexistente],
      [[paths[0], falso], `«2»: ${copy.documentos.validation.fileTypeMismatch}`],
    ] as const) {
      expect(await gestion.publicarComunicado({ ...campos(id), adjuntos: adjuntos.map((path) => ({ path, nombre: "archivo.pdf" })) })).toEqual(fallo(error));
    }
    expect((await service.from("comunicados").select("id").in("id", [id, otra.id])).data).toEqual([]);
    // The form discards them.
    expect(await gestion.descartarAdjuntosComunicado({ paths: [paths[0], falso, otra.paths[0]] })).toEqual({ ok: true });
    for (const path of [paths[0], falso, otra.paths[0]]) expect(await existe(path)).toBe(false);
  });

  it("a name that is not valid is refused before anything is written; one from before CR-12 is still read", async () => {
    const { id, paths } = await subidos(null, ["uno.pdf"]);
    for (const nombre of ["carpeta/uno.pdf", "x".repeat(201), "uno\n.pdf", ""]) {
      expect(await gestion.publicarComunicado({ ...campos(id), adjuntos: [{ path: paths[0], nombre }] }), nombre).toEqual(fallo(e.nombreAdjuntoInvalido));
    }
    expect((await service.from("comunicados").select("id").eq("id", id)).data).toEqual([]);
    expect(await gestion.publicarComunicado({ ...campos(id), adjuntos: [] })).toEqual({ ok: true });
    expect(await gestion.editarComunicado({ ...campos(id), adjuntosNuevos: [{ path: paths[0], nombre: "a/b.pdf" }], adjuntosQuitar: [] })).toEqual(fallo(e.nombreAdjuntoInvalido));
    // What the migration leaves on the rows it finds.
    expect((await service.from("comunicado_adjuntos").insert({ comunicado_id: id, archivo_path: paths[0], nombre: "Adjunto 1 (PDF)", subido_por: admin.id })).error).toBeNull();
    expect(await cargarComunicado(ana.client, ana.id, id)).toMatchObject({ adjuntos: [{ nombre: "Adjunto 1 (PDF)" }] });
  });

  it("the database's refusals come back in es-AR", async () => {
    como(admin);
    const id = randomUUID();
    const inactivo = await crearDesactivado(service, admin, "coapp-inactivo");
    cuentas.push(inactivo.id);
    expect(await gestion.publicarComunicado({ ...campos(id, { audiencia: "area", area: randomUUID(), personas: [] }), adjuntos: [] })).toEqual(fallo(e.audienciaInvalida));
    expect(await gestion.publicarComunicado({ ...campos(id, { personas: [inactivo.id] }), adjuntos: [] })).toEqual(fallo(e.destinatarioInvalido));
    expect(await gestion.publicarComunicado({ ...campos(id, { titulo: " " }), adjuntos: [] })).toEqual({
      ok: false,
      error: copy.miLegajo.errors.revisarCampos,
      fieldErrors: { titulo: e.tituloRequerido },
    });
    for (const accion of [
      () => gestion.editarComunicado({ ...campos(id), adjuntosNuevos: [], adjuntosQuitar: [] }),
      () => gestion.borrarComunicado({ comunicadoId: id }),
    ]) {
      expect(await accion()).toEqual(fallo(e.noEncontrado));
    }
  });

  it("editing leaves it unread, swaps files and deletes the removed one; deleting removes it all", async () => {
    const { id, paths, adjuntos: nuevosAdjuntos } = await subidos(null, ["uno.pdf", "dos.pdf"]);
    expect(await gestion.publicarComunicado({ ...campos(id), adjuntos: nuevosAdjuntos })).toEqual({ ok: true });
    como(ana);
    await propias.marcarComunicadoLeido({ comunicadoId: id });

    const quitar = (await adjuntosDe(id)).find((a) => a.archivo_path === paths[0])!;
    const nuevos = await subidos(id, ["tres.pdf"]);
    expect(nuevos.id).toBe(id);
    expect(
      await gestion.editarComunicado({ ...campos(id, { titulo: "Aviso editado" }), adjuntosNuevos: nuevos.adjuntos, adjuntosQuitar: [quitar.id] }),
    ).toEqual({ ok: true });
    expect((await adjuntosDe(id)).map((a) => a.archivo_path)).toEqual([paths[1], ...nuevos.paths].sort());
    expect(await existe(paths[0])).toBe(false);
    expect((await recibidos(ana)).find((c) => c.id === id)).toMatchObject({ titulo: "Aviso editado", leido: false, adjuntos: 2, editadoEn: expect.any(String) });

    como(admin);
    expect(await gestion.borrarComunicado({ comunicadoId: id })).toEqual({ ok: true });
    expect(await adjuntosDe(id)).toEqual([]);
    for (const path of [paths[1], ...nuevos.paths]) expect(await existe(path)).toBe(false);
    expect((await recibidos(ana)).some((c) => c.id === id)).toBe(false);
  });
});

describe("management", () => {
  it("the audience, and how many of who sees it today read the current version", async () => {
    const inactivo = await usuario("coapp-se-va");
    const personas = await publicado({ p_personas: [ana.id, beto.id, inactivo.id] });
    const porArea = await publicado({ p_audiencia: "area", p_area: ventas });
    for (const user of [ana, inactivo]) expect((await user.client.rpc("comunicado_marcar_leido", { p_id: personas })).error).toBeNull();
    expect((await service.from("profiles").update({ estado_cuenta: "inactiva" }).eq("id", inactivo.id)).error).toBeNull();

    como(admin);
    const fila = async (id: string) => (await cargarGestion())?.find((c) => c.id === id);
    expect(await fila(personas)).toMatchObject({ audiencia: "3 personas", leyeron: 1, alcance: 2 });
    expect(await fila(porArea)).toMatchObject({ audiencia: "Área: Ventas", leyeron: 0 });
    expect(await cargarLecturas(personas)).toEqual({
      titulo: TEXTO.titulo,
      leyeron: [{ nombre: "Ana Coappari", leidoEn: expect.any(String) }],
      faltan: ["Beto Coappari"],
    });
    expect(await cargarLecturas(randomUUID())).toBe("no-encontrado");

    // The edition: the deactivated one is marked and not offered; without a
    // name it shows its email, never the id.
    const edicion = await cargarEdicion(personas);
    if (!edicion || edicion === "no-encontrado") throw new Error("the edition could not be read");
    expect(edicion.comunicado.elegidas.map((p) => [p.nombre, p.activa])).toEqual([["Ana Coappari", true], ["Beto Coappari", true], [inactivo.email, false]]);
    expect(edicion.opciones.personas.some((p) => p.id === inactivo.id)).toBe(false);
    expect(await cargarEdicion(porArea)).toMatchObject({ comunicado: { campos: { audiencia: "area", area: ventas, personas: [] } } });
    expect((await cargarOpciones())?.areas.map((o) => o.value)).toContain(ventas);

    const args = { ...campos(personas, { personas: [ana.id, inactivo.id] }), adjuntosNuevos: [], adjuntosQuitar: [] };
    expect(await gestion.editarComunicado(args)).toEqual(fallo(e.destinatarioInvalido));
    expect(await gestion.editarComunicado({ ...args, personas: [ana.id] })).toEqual({ ok: true });
    expect(await fila(personas)).toMatchObject({ audiencia: "1 persona", leyeron: 0, alcance: 1 });
  });

  it("an Empleado and a deactivated Admin get nothing from the loaders, and the pages send them away", async () => {
    const id = await publicado({ p_personas: [ana.id] });
    const adminInactivo = await usuario("coapp-admin-inactivo", "admin");
    expect((await service.from("profiles").update({ estado_cuenta: "inactiva" }).eq("id", adminInactivo.id)).error).toBeNull();
    const params = { params: Promise.resolve({ id }) };
    for (const user of [ana, adminInactivo]) {
      como(user);
      expect(await Promise.all([cargarGestion(), cargarLecturas(id), cargarEdicion(id), cargarOpciones()])).toEqual([null, null, null, null]);
      for (const pagina of [() => GestionPage({ searchParams: Promise.resolve({}) }), () => NuevoPage(), () => EditarPage(params), () => LecturasPage(params)]) {
        await expect(pagina()).rejects.toThrow(`NEXT_REDIRECT:${HOME_PATH}`);
      }
    }
  });
});

describe("the sweep", () => {
  it("deletes what no attachment names once it is older than 15 minutes, and nothing else", async () => {
    const { id, paths } = await subidos(null, ["uno.pdf"]);
    expect(await gestion.publicarComunicado({ ...campos(id), adjuntos: paths.map((path) => ({ path, nombre: "archivo.pdf" })) })).toEqual({ ok: true });
    const enSuCarpeta = (await subidos(id, ["dos.pdf"])).paths[0];
    const suelto = (await subidos(null, ["tres.pdf"])).paths[0];

    expect((await barrerAdjuntos(admin.client)).ok).toBe(true);
    for (const path of [paths[0], enSuCarpeta, suelto]) expect(await existe(path), "recent").toBe(true);

    // An Empleado's session removes nothing.
    const despues = new Date(Date.now() + 16 * MINUTO);
    await barrerAdjuntos(ana.client, despues);
    for (const path of [enSuCarpeta, suelto]) expect(await existe(path), "as an Empleado").toBe(true);

    const barrido = await barrerAdjuntos(admin.client, despues);
    expect(barrido.ok && barrido.eliminados).toBeGreaterThanOrEqual(2);
    expect([await existe(paths[0]), await existe(enSuCarpeta), await existe(suelto)]).toEqual([true, false, false]);
  });
});
