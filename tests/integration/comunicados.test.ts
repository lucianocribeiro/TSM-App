import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/copy/es-AR";
import type { Database, Json } from "@/lib/supabase/database.types";
import { crearDesactivado, fakePdf, legajoIdDe, type ActorCapturado } from "./actores";
import { anonClient, createTestUser, deleteTestUsers, serviceClient, type TestUser, type TypedClient } from "./helpers";
import { escribirLaboral, itemId, laboralCompleto } from "./laborales";
import { COMUNICADOS_BUCKET } from "./matriz-acceso";
import { fakePng, subir } from "./recibos";

// F3-07 (comunicados) against the local stack: who sees each audience, every
// function with its effects and refusals, reads by version, the guard
// triggers, the bucket, simultaneous calls, and the purge. The access matrix
// (matriz-acceso.ts) runs the five tables and the bucket for every actor.
//
// Every announcement is deleted at the end, and with it the notifications it
// sent to accounts of other files. The Admins stay in the local database:
// comunicados_borrados names them.

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const { purgarCuenta } = await import("@/lib/admin/cuentas");

type Args = Database["public"]["Functions"]["comunicado_publicar"]["Args"];
type ArgsEditar = Database["public"]["Functions"]["comunicado_editar"]["Args"];

const service = serviceClient();
const PERMISO = { code: "42501" };
const NO_ENCONTRADO = { code: "P0002", hint: "comunicado_no_encontrado" };
const AUDIENCIA = { code: "22023", hint: "audiencia_invalida" };
const ARCHIVO = { code: "22023", hint: "archivo_inexistente" };
const NOMBRE = { code: "22023", hint: "nombre_adjunto_invalido" };
const LIMITE = { code: "55000", hint: "limite_adjuntos" };
const DESTINATARIO = { code: "55000", hint: "destinatario_invalido" };
const INMUTABLE = { code: "55000", hint: "registro_inmutable" };
const TEXTO = { p_titulo: "Aviso de prueba", p_cuerpo: "Texto de prueba" };

// ana: Ventas, Casa Central. beto: Administración, San Martín. caro: no
// group E at all.
let admin: TestUser;
let adminDos: TestUser;
let ana: TestUser;
let beto: TestUser;
let caro: TestUser;
let inactivo: ActorCapturado;
let ventas: string;
let administracion: string;
let casaCentral: string;
let sanMartin: string;
const cuentas: string[] = [];
const publicados: string[] = [];
const objetos: string[] = [];

async function usuario(label: string, role: "empleado" | "admin" = "empleado"): Promise<TestUser> {
  const user = await createTestUser(service, label, role);
  cuentas.push(user.id);
  return user;
}

async function ubicar(user: TestUser, area: "Ventas" | "Administración", sucursal: "Casa Central" | "San Martín") {
  await escribirLaboral(service, await legajoIdDe(service, user.id), {
    ...(await laboralCompleto(service, "COM")),
    area_id: await itemId(service, "area", area),
    puesto_id: await itemId(service, "puesto", area === "Ventas" ? "Mostrador (SM)" : "Otros", area),
    sucursal_id: await itemId(service, "sucursal", sucursal),
  });
}

function publicar(quien: TestUser, args: Partial<Args> = {}) {
  const id = args.p_id ?? randomUUID();
  publicados.push(id);
  return quien.client.rpc("comunicado_publicar", { p_id: id, ...TEXTO, p_audiencia: "todas", ...args });
}

async function publicado(args: Partial<Args> = {}, quien = admin): Promise<string> {
  const { data, error } = await publicar(quien, args);
  if (error) throw new Error(`comunicado_publicar failed: ${error.message}`);
  return data;
}

const editar = (quien: TestUser, id: string, args: Partial<ArgsEditar> = {}) =>
  quien.client.rpc("comunicado_editar", { p_id: id, ...TEXTO, p_audiencia: "todas", ...args });
const borrar = (quien: TestUser, id: string) => quien.client.rpc("comunicado_borrar", { p_id: id });
const leer = (quien: { client: TypedClient }, id: string) => quien.client.rpc("comunicado_marcar_leido", { p_id: id });

const rutaDe = (id: string, ext = "pdf") => `${id}/${randomUUID()}.${ext}`;
// Files in an announcement's folder, stored with the service role (setup).
async function archivos(id: string, cuantos: number): Promise<string[]> {
  const paths = Array.from({ length: cuantos }, () => rutaDe(id)).sort();
  for (const path of paths) await subir(service, COMUNICADOS_BUCKET, path, fakePdf("adjunto"), "application/pdf");
  objetos.push(...paths);
  return paths;
}
// What the functions take: each path with its name.
const conNombre = (paths: string[], nombre = "adjunto.pdf") => paths.map((ruta) => ({ ruta, nombre }));
const existe = async (path: string) => (await service.storage.from(COMUNICADOS_BUCKET).download(path)).data !== null;

async function filas<T>(consulta: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  return data ?? [];
}

// AUD-CR12-01: every shape that is not exactly {"ruta": text, "nombre": text},
// built on a path that is stored, so only the shape is wrong.
const formasInvalidas = (ruta: string): [string, Json, object][] => [
  ["an item that is text", "x", ARCHIVO],
  ["an item that is a number", 7, ARCHIVO],
  ["an item that is null", null, ARCHIVO],
  ["an item that is a list", [ruta, "a.pdf"], ARCHIVO],
  ["an empty item", {}, ARCHIVO],
  ["one more key", { ruta, nombre: "a.pdf", extra: "x" }, ARCHIVO],
  ["no ruta", { nombre: "a.pdf" }, ARCHIVO],
  ["a numeric ruta", { ruta: 7, nombre: "a.pdf" }, ARCHIVO],
  ["a null ruta", { ruta: null, nombre: "a.pdf" }, ARCHIVO],
  ["no nombre", { ruta }, NOMBRE],
  ["a numeric nombre", { ruta, nombre: 2027 }, NOMBRE],
  ["a boolean nombre", { ruta, nombre: true }, NOMBRE],
  ["a null nombre", { ruta, nombre: null }, NOMBRE],
  ["an object as nombre", { ruta, nombre: { a: "a.pdf" } }, NOMBRE],
];

// Everything of an announcement, read with the service role.
const foto = async (id: string) => ({
  comunicado: await filas(service.from("comunicados").select("*").eq("id", id)),
  destinatarios: await filas(service.from("comunicado_destinatarios").select("*").eq("comunicado_id", id).order("profile_id")),
  adjuntos: await filas(service.from("comunicado_adjuntos").select("*").eq("comunicado_id", id).order("archivo_path")),
  lecturas: await filas(service.from("comunicado_lecturas").select("*").eq("comunicado_id", id).order("profile_id").order("version")),
  avisos: await filas(service.from("notificaciones").select("*").eq("entidad_id", id).order("id")),
});
const VACIO = { comunicado: [], destinatarios: [], adjuntos: [], lecturas: [], avisos: [] };

const ve = async (client: TypedClient, id: string) => (await filas(client.from("comunicados").select("id").eq("id", id))).length === 1;
// Which of this file's accounts see it, through RLS or as recipients.
async function quienesVen(id: string): Promise<string[]> {
  const ven: string[] = [];
  for (const [nombre, client] of [["ana", ana.client], ["beto", beto.client], ["caro", caro.client], ["inactivo", inactivo.porToken]] as const) {
    if (await ve(client, id)) ven.push(nombre);
  }
  return ven;
}

// Who was notified, of this file's accounts.
async function avisados(id: string, tipo: "comunicado_nuevo" | "comunicado_editado"): Promise<string[]> {
  const nombres = new Map([[admin.id, "admin"], [adminDos.id, "adminDos"], [ana.id, "ana"], [beto.id, "beto"], [caro.id, "caro"], [inactivo.id, "inactivo"]]);
  const avisos = await filas(service.from("notificaciones").select("destinatario_id").eq("entidad_id", id).eq("tipo", tipo));
  return avisos.flatMap((aviso) => nombres.get(aviso.destinatario_id) ?? []).sort();
}

beforeAll(async () => {
  admin = await usuario("com-admin", "admin");
  adminDos = await usuario("com-admin-dos", "admin");
  ana = await usuario("com-ana");
  beto = await usuario("com-beto");
  caro = await usuario("com-caro");
  inactivo = await crearDesactivado(service, admin, "com-inactivo");
  cuentas.push(inactivo.id);
  ventas = await itemId(service, "area", "Ventas");
  administracion = await itemId(service, "area", "Administración");
  casaCentral = await itemId(service, "sucursal", "Casa Central");
  sanMartin = await itemId(service, "sucursal", "San Martín");
  await ubicar(ana, "Ventas", "Casa Central");
  await ubicar(beto, "Administración", "San Martín");
  await ubicar(inactivo, "Ventas", "Casa Central");
}, 120_000);

afterAll(async () => {
  session.client = null;
  const quedan = await filas(service.from("comunicados").select("id").in("id", publicados));
  for (const { id } of quedan) await borrar(admin, id);
  if (objetos.length > 0) await service.storage.from(COMUNICADOS_BUCKET).remove(objetos);
  await deleteTestUsers(service, cuentas);
}, 120_000);

describe("who sees it", () => {
  it("todas: every active account; the Admins and nobody deactivated or anonymous", async () => {
    const id = await publicado();
    expect(await quienesVen(id)).toEqual(["ana", "beto", "caro"]);
    expect(await ve(adminDos.client, id)).toBe(true);
    expect((await anonClient().from("comunicados").select("id")).error).toMatchObject(PERMISO);
  });

  it("area and sucursal: whoever has it today, also who arrives after it was published", async () => {
    const porArea = await publicado({ p_audiencia: "area", p_area: ventas });
    const porSucursal = await publicado({ p_audiencia: "sucursal", p_sucursal: casaCentral });
    expect(await quienesVen(porArea)).toEqual(["ana"]);
    expect(await quienesVen(porSucursal)).toEqual(["ana"]);
    try {
      await ubicar(beto, "Ventas", "San Martín");
      expect(await quienesVen(porArea)).toEqual(["ana", "beto"]);
      expect(await quienesVen(porSucursal)).toEqual(["ana"]);
      await ubicar(beto, "Administración", "Casa Central");
      expect(await quienesVen(porArea)).toEqual(["ana"]);
      expect(await quienesVen(porSucursal)).toEqual(["ana", "beto"]);
      // Arriving later sends no notification.
      expect(await avisados(porArea, "comunicado_nuevo")).toEqual(["ana"]);
    } finally {
      await ubicar(beto, "Administración", "San Martín");
    }
  });

  it("personas: the chosen ones only, not who arrives later in their Área", async () => {
    const id = await publicado({ p_audiencia: "personas", p_personas: [ana.id, ana.id] });
    expect((await foto(id)).destinatarios).toEqual([{ comunicado_id: id, profile_id: ana.id }]);
    expect(await quienesVen(id)).toEqual(["ana"]);
    try {
      await ubicar(beto, "Ventas", "Casa Central");
      expect(await quienesVen(id)).toEqual(["ana"]);
    } finally {
      await ubicar(beto, "Administración", "San Martín");
    }
  });

  it("an Admin reads every one, but is a recipient only of theirs", async () => {
    const ajeno = await publicado({ p_audiencia: "personas", p_personas: [ana.id] });
    const propio = await publicado({ p_audiencia: "personas", p_personas: [adminDos.id] });
    expect(await ve(adminDos.client, ajeno)).toBe(true);
    const { data } = await adminDos.client.rpc("comunicados_visibles");
    expect(data).toContain(propio);
    expect(data).not.toContain(ajeno);
    expect((await ana.client.rpc("comunicados_visibles")).data).toContain(ajeno);
  });

  it("only an Admin sees the recipients; reads are one's own, or all for an Admin", async () => {
    const id = await publicado({ p_audiencia: "personas", p_personas: [ana.id, beto.id] });
    for (const quien of [ana, beto]) expect((await leer(quien, id)).error).toBeNull();
    const destinatarios = (c: TypedClient) => filas(c.from("comunicado_destinatarios").select("profile_id").eq("comunicado_id", id));
    const lecturas = (c: TypedClient) => filas(c.from("comunicado_lecturas").select("profile_id").eq("comunicado_id", id));
    expect(await destinatarios(ana.client)).toEqual([]);
    expect(await destinatarios(adminDos.client)).toHaveLength(2);
    expect(await lecturas(ana.client)).toEqual([{ profile_id: ana.id }]);
    expect(await lecturas(caro.client)).toEqual([]);
    expect(await lecturas(inactivo.porToken)).toEqual([]);
    expect(await lecturas(adminDos.client)).toHaveLength(2);
  });

  it("the Área and the Sucursal are read by an Admin only, through their function (Constitution §4)", async () => {
    const id = await publicado({ p_audiencia: "area", p_area: ventas });
    for (const quien of [ana, adminDos]) {
      expect((await quien.client.from("comunicados").select("area_id").eq("id", id)).error).toMatchObject(PERMISO);
      expect((await quien.client.from("comunicados").select("sucursal_id").eq("id", id)).error).toMatchObject(PERMISO);
    }
    expect((await ana.client.rpc("comunicados_audiencia")).error).toMatchObject(PERMISO);
    const { data } = await adminDos.client.rpc("comunicados_audiencia");
    expect(data).toContainEqual({ comunicado_id: id, area_id: ventas, sucursal_id: null });
  });
});

describe("comunicado_publicar", () => {
  it("stores it at version 1, with its files, and tells who sees it now but who publishes", async () => {
    const id = randomUUID();
    const paths = await archivos(id, 2);
    expect(await publicado({ p_id: id, p_adjuntos: conNombre(paths) })).toBe(id);
    const { comunicado, adjuntos } = await foto(id);
    expect(comunicado).toEqual([
      expect.objectContaining({ titulo: TEXTO.p_titulo, cuerpo: TEXTO.p_cuerpo, audiencia: "todas", version: 1, publicado_por: admin.id, editado_por: null, editado_en: null }),
    ]);
    expect(adjuntos.map((a) => [a.archivo_path, a.subido_por])).toEqual(paths.map((path) => [path, admin.id]));
    expect(await avisados(id, "comunicado_nuevo")).toEqual(["adminDos", "ana", "beto", "caro"]);
  });

  it("refuses each invalid value with its hint and leaves nothing", async () => {
    const id = randomUUID();
    const [bueno] = await archivos(id, 1);
    const otro = randomUUID();
    const [deOtro] = await archivos(otro, 1);
    const casos: [string, Partial<Args>, object][] = [
      ["blank title", { p_titulo: " \n" }, { code: "22023", hint: "titulo_requerido" }],
      ["blank text", { p_cuerpo: "" }, { code: "22023", hint: "cuerpo_requerido" }],
      ["long title", { p_titulo: "x".repeat(151) }, { code: "23514" }],
      ["long text", { p_cuerpo: "x".repeat(10_001) }, { code: "23514" }],
      ["area without one", { p_audiencia: "area" }, AUDIENCIA],
      ["sucursal without one", { p_audiencia: "sucursal" }, AUDIENCIA],
      ["area with a sucursal too", { p_audiencia: "area", p_area: ventas, p_sucursal: casaCentral }, AUDIENCIA],
      ["todas with an area", { p_area: ventas }, AUDIENCIA],
      ["todas with people", { p_personas: [ana.id] }, AUDIENCIA],
      ["unknown area", { p_audiencia: "area", p_area: randomUUID() }, AUDIENCIA],
      ["a sucursal as area", { p_audiencia: "area", p_area: casaCentral }, AUDIENCIA],
      ["an area as sucursal", { p_audiencia: "sucursal", p_sucursal: ventas }, AUDIENCIA],
      ["nobody chosen", { p_audiencia: "personas" }, { code: "22023", hint: "destinatarios_requeridos" }],
      ["unknown person", { p_audiencia: "personas", p_personas: [ana.id, randomUUID()] }, DESTINATARIO],
      ["deactivated person", { p_audiencia: "personas", p_personas: [ana.id, inactivo.id] }, DESTINATARIO],
      ["six files", { p_adjuntos: conNombre(Array.from({ length: 6 }, () => rutaDe(id))) }, LIMITE],
      ["a file not stored", { p_adjuntos: conNombre([bueno, rutaDe(id)]) }, ARCHIVO],
      ["a file of another folder", { p_adjuntos: conNombre([bueno, deOtro]) }, ARCHIVO],
      ["a malformed path", { p_adjuntos: conNombre([`${id}/x.pdf`]) }, ARCHIVO],
    ];
    for (const [que, item] of [
      ["with a slash", { ruta: bueno, nombre: "carpeta/a.pdf" }],
      ["with a backslash", { ruta: bueno, nombre: "carpeta\\a.pdf" }],
      ["over 200", { ruta: bueno, nombre: "x".repeat(201) }],
      ["with a line break", { ruta: bueno, nombre: "a\nb.pdf" }],
      ["with DEL", { ruta: bueno, nombre: "a\u007fb.pdf" }],
      ["blank", { ruta: bueno, nombre: " " }],
      ["missing", { ruta: bueno }],
    ] as const) {
      casos.push([`a name ${que}`, { p_adjuntos: [item] }, NOMBRE]);
    }
    casos.push(["attachments that are not a list", { p_adjuntos: { ruta: bueno, nombre: "a.pdf" } }, ARCHIVO]);
    for (const [nombre, args, esperado] of casos) {
      expect((await publicar(admin, { p_id: id, ...args })).error, nombre).toMatchObject(esperado);
      expect(await foto(id), nombre).toEqual(VACIO);
    }
  });

  it("an attachment is exactly a path and a name, both text; anything else leaves nothing (AUD-CR12-01)", async () => {
    const id = randomUUID();
    const [bueno, otro] = await archivos(id, 2);
    for (const [forma, item, esperado] of formasInvalidas(bueno)) {
      // Alone, and after a valid one: no part of the list is taken.
      for (const lista of [[item], [{ ruta: otro, nombre: "a.pdf" }, item]]) {
        expect((await publicar(admin, { p_id: id, p_adjuntos: lista })).error, forma).toMatchObject(esperado);
        expect(await foto(id), forma).toEqual(VACIO);
      }
    }
    await publicado({ p_id: id, p_adjuntos: conNombre([bueno, otro]) });
    expect((await foto(id)).adjuntos).toHaveLength(2);
    expect((await foto(await publicado({ p_adjuntos: [] }))).adjuntos).toEqual([]);
  });

  it("the limits themselves are taken: 150, 10,000 and 5 files; an id is used once", async () => {
    const id = randomUUID();
    const args = { p_id: id, p_titulo: "x".repeat(150), p_cuerpo: "x".repeat(10_000), p_adjuntos: conNombre(await archivos(id, 5)) };
    await publicado(args);
    expect((await publicar(admin, { p_id: id })).error).toMatchObject({ code: "23505" });
    expect((await foto(id)).adjuntos).toHaveLength(5);
  });
});

describe("comunicado_editar", () => {
  it("raises the version, leaves it unread for everyone and tells them again", async () => {
    const id = await publicado();
    expect((await leer(ana, id)).error).toBeNull();
    expect(await editar(adminDos, id, { p_titulo: "Otro título" })).toMatchObject({ data: [], error: null });
    const { comunicado, lecturas } = await foto(id);
    expect(comunicado).toEqual([
      expect.objectContaining({ titulo: "Otro título", version: 2, publicado_por: admin.id, editado_por: adminDos.id, editado_en: expect.any(String) }),
    ]);
    // Her read stays, of the version she read.
    expect(lecturas.map((l) => [l.profile_id, l.version])).toEqual([[ana.id, 1]]);
    expect(await avisados(id, "comunicado_editado")).toEqual(["admin", "ana", "beto", "caro"]);
    expect((await leer(ana, id)).error).toBeNull();
    expect((await foto(id)).lecturas.map((l) => l.version)).toEqual([1, 2]);
  });

  it("removes and adds files within the limit, and returns the removed paths", async () => {
    const id = randomUUID();
    const paths = await archivos(id, 5);
    await publicado({ p_id: id, p_adjuntos: conNombre(paths) });
    const [nuevo] = await archivos(id, 1);
    const antes = await foto(id);
    const [primero] = antes.adjuntos;
    expect((await editar(admin, id, { p_adjuntos_nuevos: conNombre([nuevo]) })).error).toMatchObject(LIMITE);
    expect((await editar(admin, id, { p_adjuntos_quitar: [primero.id], p_adjuntos_nuevos: conNombre([rutaDe(id)]) })).error).toMatchObject(ARCHIVO);
    expect((await editar(admin, id, { p_adjuntos_quitar: [randomUUID()] })).error).toMatchObject(ARCHIVO);
    expect(await foto(id)).toEqual(antes);

    const { data, error } = await editar(admin, id, { p_adjuntos_quitar: [primero.id], p_adjuntos_nuevos: conNombre([nuevo]) });
    expect(error).toBeNull();
    expect(data).toEqual([primero.archivo_path]);
    expect((await foto(id)).adjuntos.map((a) => a.archivo_path)).toEqual([...paths.filter((p) => p !== primero.archivo_path), nuevo].sort());
  });

  it("takes only a path and a name, both text; anything else changes nothing (AUD-CR12-01)", async () => {
    const id = randomUUID();
    const [uno, dos] = await archivos(id, 2);
    await publicado({ p_id: id, p_adjuntos: conNombre([uno]) });
    const antes = await foto(id);
    for (const [forma, item, esperado] of formasInvalidas(dos)) {
      expect((await editar(admin, id, { p_adjuntos_nuevos: [item] })).error, forma).toMatchObject(esperado);
      expect(await foto(id), forma).toEqual(antes);
    }
    expect((await editar(admin, id, { p_adjuntos_nuevos: [] })).error).toBeNull();
    expect((await foto(id)).adjuntos).toEqual(antes.adjuntos);
    expect((await editar(admin, id, { p_adjuntos_nuevos: conNombre([dos]) })).error).toBeNull();
    expect((await foto(id)).adjuntos).toHaveLength(2);
  });

  it("each attachment keeps its name (CR-12); a bad one refuses the edit and changes nothing", async () => {
    const id = randomUUID();
    const [uno, dos, tres] = await archivos(id, 3);
    const largo = `${"ñ".repeat(196)}.pdf`;
    await publicado({ p_id: id, p_adjuntos: [{ ruta: uno, nombre: "Guía <b>2027 (final).pdf" }, { ruta: dos, nombre: largo }] });
    const nombres = async () => new Map((await foto(id)).adjuntos.map((a) => [a.archivo_path, a.nombre]));
    expect(await nombres()).toEqual(new Map([[uno, "Guía <b>2027 (final).pdf"], [dos, largo]]));
    const antes = await foto(id);
    for (const nombre of ["a/b.pdf", "x".repeat(201), "a\tb.pdf"]) {
      expect((await editar(admin, id, { p_adjuntos_nuevos: conNombre([tres], nombre) })).error, nombre).toMatchObject(NOMBRE);
    }
    expect(await foto(id)).toEqual(antes);
    expect((await editar(admin, id, { p_adjuntos_nuevos: conNombre([tres], "tres.pdf") })).error).toBeNull();
    expect((await nombres()).get(tres)).toBe("tres.pdf");
    // Nor by any other way in.
    const directo = await service.from("comunicado_adjuntos").insert({ comunicado_id: id, archivo_path: rutaDe(id), nombre: "a/b.pdf", subido_por: admin.id });
    expect(directo.error).toMatchObject({ code: "23514" });
  });

  it("does not remove a file of another announcement", async () => {
    const otro = randomUUID();
    await publicado({ p_id: otro, p_adjuntos: conNombre(await archivos(otro, 1)) });
    const [ajeno] = (await foto(otro)).adjuntos;
    const id = await publicado();
    expect((await editar(admin, id, { p_adjuntos_quitar: [ajeno.id] })).error).toMatchObject(ARCHIVO);
    expect((await foto(otro)).adjuntos).toEqual([ajeno]);
  });

  it("a change of audience takes it from some and gives it to others", async () => {
    const id = await publicado({ p_audiencia: "personas", p_personas: [ana.id] });
    expect((await editar(admin, id, { p_audiencia: "area", p_area: administracion })).error).toBeNull();
    expect(await quienesVen(id)).toEqual(["beto"]);
    expect((await foto(id)).destinatarios).toEqual([]);
    expect(await avisados(id, "comunicado_editado")).toEqual(["beto"]);
    expect((await editar(admin, id, { p_audiencia: "sucursal", p_sucursal: sanMartin })).error).toBeNull();
    expect(await quienesVen(id)).toEqual(["beto"]);
    expect((await editar(admin, id, { p_audiencia: "personas", p_personas: [caro.id] })).error).toBeNull();
    expect(await quienesVen(id)).toEqual(["caro"]);
  });

  it("validates as publishing does; an unknown one is not found", async () => {
    const id = await publicado();
    const antes = await foto(id);
    for (const [args, esperado] of [
      [{ p_titulo: "" }, { hint: "titulo_requerido" }],
      [{ p_cuerpo: " " }, { hint: "cuerpo_requerido" }],
      [{ p_audiencia: "area" }, AUDIENCIA],
      [{ p_audiencia: "personas" }, { hint: "destinatarios_requeridos" }],
      [{ p_audiencia: "personas", p_personas: [inactivo.id] }, DESTINATARIO],
    ] as [Partial<ArgsEditar>, object][]) {
      expect((await editar(admin, id, args)).error).toMatchObject(esperado);
    }
    expect(await foto(id)).toEqual(antes);
    expect((await editar(admin, randomUUID())).error).toMatchObject(NO_ENCONTRADO);
  });
});

describe("comunicado_borrar", () => {
  it("removes everything of it, other notifications aside, and leaves one line nobody reads", async () => {
    const id = randomUUID();
    const paths = await archivos(id, 2);
    const otro = await publicado();
    await publicado({ p_id: id, p_audiencia: "personas", p_personas: [ana.id, beto.id], p_adjuntos: conNombre(paths) });
    expect((await leer(ana, id)).error).toBeNull();
    expect((await editar(admin, id, { p_audiencia: "personas", p_personas: [ana.id, beto.id] })).error).toBeNull();
    const otroAntes = await foto(otro);

    expect(await borrar(adminDos, id)).toMatchObject({ data: paths, error: null });
    expect(await foto(id)).toEqual(VACIO);
    expect(await foto(otro)).toEqual(otroAntes);
    expect(await filas(service.from("comunicados_borrados").select("*").eq("comunicado_id", id))).toEqual([
      expect.objectContaining({ titulo: TEXTO.p_titulo, audiencia: "personas", publicado_por: admin.id, borrado_por: adminDos.id }),
    ]);
    for (const c of [admin.client, ana.client, anonClient()]) {
      expect((await c.from("comunicados_borrados").select("id")).error).toMatchObject(PERMISO);
    }
    expect((await borrar(admin, id)).error).toMatchObject(NO_ENCONTRADO);
  });
});

describe("comunicado_marcar_leido", () => {
  it("only when it is visible, once per version; twice does not fail", async () => {
    const id = await publicado({ p_audiencia: "personas", p_personas: [ana.id] });
    expect((await leer(ana, id)).error).toBeNull();
    const { lecturas } = await foto(id);
    expect(lecturas).toEqual([expect.objectContaining({ profile_id: ana.id, version: 1 })]);
    expect((await leer(ana, id)).error).toBeNull();
    expect((await foto(id)).lecturas).toEqual(lecturas);
  });

  it("someone else's and an unknown one get the same answer, for an Admin who is not a recipient too", async () => {
    const id = await publicado({ p_audiencia: "personas", p_personas: [ana.id] });
    const errores = [await leer(beto, id), await leer(adminDos, id), await leer(beto, randomUUID())].map((r) => r.error);
    for (const error of errores) expect(error).toMatchObject(NO_ENCONTRADO);
    expect(new Set(errores.map((error) => error?.message)).size).toBe(1);
    expect((await foto(id)).lecturas).toEqual([]);
  });
});

describe("who writes", () => {
  it("an Empleado, a deactivated account and anon run none of the Admin's functions", async () => {
    const id = await publicado();
    const antes = await foto(id);
    for (const client of [ana.client, inactivo.porToken, anonClient()]) {
      const quien = { ...ana, client };
      expect((await publicar(quien)).error).toMatchObject(PERMISO);
      expect((await editar(quien, id)).error).toMatchObject(PERMISO);
      expect((await borrar(quien, id)).error).toMatchObject(PERMISO);
    }
    for (const client of [inactivo.porToken, anonClient()]) expect((await leer({ client }, id)).error).toMatchObject(PERMISO);
    expect(await foto(id)).toEqual(antes);
  });

  it("the triggers refuse, for the service role too, any direct change and any delete", async () => {
    const id = randomUUID();
    await publicado({ p_id: id, p_audiencia: "personas", p_personas: [ana.id], p_adjuntos: conNombre(await archivos(id, 1)) });
    expect((await leer(ana, id)).error).toBeNull();
    const borrado = await publicado();
    expect((await borrar(admin, borrado)).error).toBeNull();
    const antes = await foto(id);
    const ahora = new Date().toISOString();
    const intentos = [
      service.from("comunicados").update({ titulo: "Otro", version: 2 }).eq("id", id),
      service.from("comunicados").update({ publicado_por: adminDos.id }).eq("id", id),
      service.from("comunicados").delete().eq("id", id),
      service.from("comunicado_destinatarios").update({ profile_id: beto.id }).eq("comunicado_id", id),
      service.from("comunicado_destinatarios").delete().eq("comunicado_id", id),
      service.from("comunicado_adjuntos").update({ subido_en: ahora }).eq("comunicado_id", id),
      service.from("comunicado_adjuntos").delete().eq("comunicado_id", id),
      service.from("comunicado_lecturas").update({ leido_en: ahora }).eq("comunicado_id", id),
      service.from("comunicado_lecturas").delete().eq("comunicado_id", id),
      service.from("comunicados_borrados").update({ titulo: "Otro" }).eq("comunicado_id", borrado),
      service.from("comunicados_borrados").delete().eq("comunicado_id", borrado),
    ];
    for (const [i, intento] of intentos.entries()) expect((await intento).error, String(i)).toMatchObject(INMUTABLE);
    expect((await service.from("notificaciones").delete().eq("entidad_id", id)).error).toMatchObject({ hint: "notificacion_inmutable" });
    expect(await foto(id)).toEqual(antes);
  });

  it("an Área named by an announcement is not deleted from Configuración", async () => {
    const alta = await service.from("catalogo_items").insert({ lista: "area", nombre: `Com ${randomUUID().slice(0, 8)}` }).select("id").single();
    const area = alta.data!.id;
    const id = await publicado({ p_audiencia: "area", p_area: area });
    expect((await service.from("catalogo_items").delete().eq("id", area)).error).toMatchObject({ code: "23503" });
    expect((await borrar(admin, id)).error).toBeNull();
    expect((await service.from("catalogo_items").delete().eq("id", area)).error).toBeNull();
  });
});

describe("the comunicados bucket", () => {
  const bucket = (c: TypedClient) => c.storage.from(COMUNICADOS_BUCKET);
  const baja = async (c: TypedClient, path: string) => (await bucket(c).download(path)).data !== null;

  it("is private, 10 MB, PDF, JPG and PNG only", async () => {
    const { data } = await service.storage.getBucket(COMUNICADOS_BUCKET);
    expect(data).toMatchObject({ public: false, file_size_limit: 10_485_760, allowed_mime_types: ["application/pdf", "image/jpeg", "image/png"] });
  });

  it("only an Admin uploads, before it exists and once it does, to a well-formed path", async () => {
    const id = randomUUID();
    const sube = async (c: TypedClient, path: string) => {
      objetos.push(path);
      return (await bucket(c).upload(path, fakePng("adjunto"), { contentType: "image/png" })).error === null;
    };
    const path = rutaDe(id, "png");
    expect(await sube(admin.client, path)).toBe(true);
    await publicado({ p_id: id, p_adjuntos: conNombre([path]) });
    expect(await sube(adminDos.client, rutaDe(id, "png"))).toBe(true);
    expect(await sube(admin.client, `${id}/otro.png`)).toBe(false);
    for (const c of [ana.client, inactivo.porToken, anonClient()]) expect(await sube(c, rutaDe(id, "png"))).toBe(false);
  });

  it("each account reads the attachments of what it sees; an Admin every object", async () => {
    const id = randomUUID();
    const [adjunto, suelto] = await archivos(id, 2);
    await publicado({ p_id: id, p_audiencia: "area", p_area: ventas, p_adjuntos: conNombre([adjunto]) });
    const nombres = async (c: TypedClient) => (await filas(c.from("comunicado_adjuntos").select("nombre").eq("comunicado_id", id))).map((a) => a.nombre);
    expect(await nombres(ana.client)).toEqual(["adjunto.pdf"]);
    for (const c of [beto.client, caro.client, inactivo.porToken]) expect(await nombres(c)).toEqual([]);
    expect(await baja(ana.client, adjunto)).toBe(true);
    expect((await bucket(ana.client).createSignedUrl(adjunto, 300)).error).toBeNull();
    expect(await baja(ana.client, suelto)).toBe(false);
    for (const c of [beto.client, caro.client, inactivo.porToken, anonClient()]) {
      expect(await baja(c, adjunto)).toBe(false);
      expect((await bucket(c).createSignedUrl(adjunto, 300)).data).toBeNull();
    }
    expect([await baja(adminDos.client, adjunto), await baja(adminDos.client, suelto)]).toEqual([true, true]);
    expect((await editar(admin, id, { p_audiencia: "area", p_area: administracion })).error).toBeNull();
    expect([await baja(ana.client, adjunto), await baja(beto.client, adjunto)]).toEqual([false, true]);
  });

  it("only an Admin deletes, and only what no attachment names", async () => {
    const id = randomUUID();
    const [adjunto, suelto] = await archivos(id, 2);
    await publicado({ p_id: id, p_adjuntos: conNombre([adjunto]) });
    for (const c of [ana.client, inactivo.porToken, anonClient()]) {
      await bucket(c).remove([suelto]);
      expect(await existe(suelto)).toBe(true);
    }
    for (const quien of [admin, adminDos]) expect((await bucket(quien.client).remove([adjunto])).data).toEqual([]);
    expect(await existe(adjunto)).toBe(true);
    expect((await bucket(adminDos.client).remove([suelto])).data).toHaveLength(1);
    // Deleted with its announcement, the file is free to go.
    expect((await borrar(admin, id)).data).toEqual([adjunto]);
    expect((await bucket(admin.client).remove([adjunto])).data).toHaveLength(1);
  });
});

describe("at the same time", () => {
  it("editing and deleting the same one: deleted in the end, whichever goes first", async () => {
    for (let ronda = 0; ronda < 10; ronda++) {
      const id = await publicado();
      const [edicion, borrado] = await Promise.all([editar(adminDos, id), borrar(admin, id)]);
      expect(borrado.error).toBeNull();
      if (edicion.error) expect(edicion.error).toMatchObject(NO_ENCONTRADO);
      expect(await foto(id)).toEqual(VACIO);
    }
  }, 60_000);

  it("two edits both count", async () => {
    const id = await publicado();
    for (const { error } of await Promise.all([editar(admin, id), editar(adminDos, id)])) expect(error).toBeNull();
    expect((await foto(id)).comunicado[0].version).toBe(3);
  });

  it("reading while it is edited records a version that existed", async () => {
    for (let ronda = 0; ronda < 10; ronda++) {
      const id = await publicado();
      const respuestas = await Promise.all([editar(admin, id), leer(ana, id), leer(beto, id)]);
      for (const { error } of respuestas) expect(error).toBeNull();
      const { lecturas } = await foto(id);
      expect(lecturas).toHaveLength(2);
      for (const { version } of lecturas) expect([1, 2]).toContain(version);
    }
  }, 60_000);

  it("deleting while a recipient marks all their notifications does not deadlock", async () => {
    for (let ronda = 0; ronda < 10; ronda++) {
      const id = await publicado();
      for (let i = 0; i < 3; i++) expect((await editar(admin, id)).error).toBeNull();
      const respuestas = await Promise.all([borrar(admin, id), ana.client.rpc("notificaciones_marcar_todas_leidas")]);
      for (const { error } of respuestas) expect(error).toBeNull();
      expect((await foto(id)).avisos).toEqual([]);
    }
  }, 60_000);

  it("attaching and deleting the same file: both stay, or neither does", async () => {
    // Milliseconds the edit waits, by round: the delete goes through Storage.
    const DEMORAS = [0, 0, 2, 4, 6, 8, 10, 13, 16, 20];
    const id = await publicado();
    for (let ronda = 0; ronda < 40; ronda++) {
      const [path] = await archivos(id, 1);
      const [edicion, borrado] = await Promise.all([
        new Promise((listo) => setTimeout(listo, DEMORAS[ronda % DEMORAS.length])).then(() => editar(admin, id, { p_adjuntos_nuevos: conNombre([path]) })),
        adminDos.client.storage.from(COMUNICADOS_BUCKET).remove([path]),
      ]);
      const { adjuntos } = await foto(id);
      const estado = { ronda, adjuntos: adjuntos.length, archivo: await existe(path), borrados: borrado.data?.length };
      if (edicion.error === null) {
        expect(estado).toEqual({ ronda, adjuntos: 1, archivo: true, borrados: 0 });
        expect((await editar(admin, id, { p_adjuntos_quitar: [adjuntos[0].id] })).error).toBeNull();
      } else {
        expect(edicion.error).toMatchObject(ARCHIVO);
        expect(estado).toEqual({ ronda, adjuntos: 0, archivo: false, borrados: 1 });
      }
    }
  }, 120_000);
});

describe("purgar_cuenta", () => {
  const purgar = (cuenta: TestUser) => admin.client.rpc("purgar_cuenta", { p_profile_id: cuenta.id, p_email_confirmacion: cuenta.email });
  const CON_COMUNICADOS = { code: "55000", hint: "cuenta_con_comunicados" };

  it("refuses who published, edited, attached a file or deleted, and deletes nothing", async () => {
    const [publico, edito, adjunto, borro, publicoBorrado] = await Promise.all(
      ["publico", "edito", "adjunto", "borro", "publico-borrado"].map((label) => usuario(`com-purga-${label}`, "admin")),
    );
    await publicado({}, publico);
    const id = await publicado();
    expect((await editar(edito, id)).error).toBeNull();
    // Attached and nothing else: only on the table (attaching edits).
    expect((await service.from("comunicado_adjuntos").insert({ comunicado_id: id, archivo_path: rutaDe(id), nombre: "purga.pdf", subido_por: adjunto.id })).error).toBeNull();
    const delBorrado = await publicado({}, publicoBorrado);
    expect((await borrar(borro, delBorrado)).error).toBeNull();

    for (const cuenta of [publico, edito, adjunto, borro, publicoBorrado]) {
      const avisos = () => filas(service.from("notificaciones").select("id").eq("destinatario_id", cuenta.id).order("id"));
      const antes = await avisos();
      expect((await purgar(cuenta)).error, cuenta.email).toMatchObject(CON_COMUNICADOS);
      expect(await avisos()).toEqual(antes);
      expect(await filas(service.from("profiles").select("id").eq("id", cuenta.id))).toHaveLength(1);
    }
    session.client = admin.client;
    expect(await purgarCuenta({ profileId: publico.id, emailConfirmacion: publico.email })).toEqual({
      ok: false,
      error: copy.cuentas.errors.publicoComunicados,
    });
    // An earlier refusal still comes first.
    const otroEmail = await admin.client.rpc("purgar_cuenta", { p_profile_id: publico.id, p_email_confirmacion: "otro@mitsm.test" });
    expect(otroEmail.error).toMatchObject({ code: "55000", hint: "email_no_coincide" });
  });

  it("purges who only received and read, with their lines, and nobody else's", async () => {
    const cuenta = await usuario("com-purga-lector");
    const id = await publicado({ p_audiencia: "personas", p_personas: [cuenta.id, ana.id] });
    for (const quien of [cuenta, ana]) expect((await leer(quien, id)).error).toBeNull();
    expect((await purgar(cuenta)).error).toBeNull();
    const { comunicado, destinatarios, lecturas, avisos } = await foto(id);
    expect(comunicado).toHaveLength(1);
    expect(destinatarios.map((d) => d.profile_id)).toEqual([ana.id]);
    expect(lecturas.map((l) => l.profile_id)).toEqual([ana.id]);
    expect(avisos.map((a) => a.destinatario_id)).toEqual([ana.id]);
    expect(await filas(service.from("profiles").select("id").eq("id", cuenta.id))).toEqual([]);
  });
});
