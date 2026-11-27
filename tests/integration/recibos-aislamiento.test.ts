import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/copy/es-AR";
import { copyMisRecibos } from "@/lib/copy/mis-recibos";
import { pdfConTexto } from "../pdf-minimo";
import { pngFirma } from "../png-minimo";
import { anonClient, createTestUser, deleteTestUsers, serviceClient, type TestUser, type TypedClient } from "./helpers";
import {
  borrarReciboYPeriodo,
  despejarRetenidos,
  FIRMAS_BUCKET,
  firmarRecibo as firmarConServicio,
  nuevaFirmaConImagen,
  nuevoPeriodo,
  ponerEstadoPeriodo,
  RECIBOS_BUCKET,
  rutaFirma,
  rutaRecibo,
  subir,
} from "./recibos";

// F2-08: the receipts isolation suite, for the gaps the earlier suites leave
// (the coverage inventory is in the TSM-F2-08 report; the access matrix,
// recibos-rls, recibos-storage, the function and action suites and
// acciones-frontera already cover the rest). The database, storage and the
// real Server Actions are the boundary; every call to the session client and
// every privileged client obtained is recorded, so "refused before any I/O"
// and "the same answer as a nonexistent id" are checked on what the action
// actually did, not only on what it returned. Invented names, DNIs and
// signatures only. Accounts that end up with receipt evidence, overrides or
// registered signatures stay in the local test database (append-only rows,
// ON DELETE RESTRICT), as in the other receipt suites.

// ---------------------------------------------------------------------------
// The I/O trace
// ---------------------------------------------------------------------------
const traza = vi.hoisted(() => ({ pasos: [] as string[] }));
const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
// Every service-role client the receipts modules obtain is a step.
vi.mock("@/lib/supabase/admin", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/supabase/admin")>();
  return {
    ...real,
    createAdminClient: () => {
      traza.pasos.push("privilegiado");
      return real.createAdminClient();
    },
  };
});

const recibos = await import("@/app/(app)/recibos/actions");
const estadoFirmas = await import("@/app/(app)/recibos/estado/actions");
const misRecibos = await import("@/app/(app)/mis-recibos/actions");
const { contarMisPendientes, listarMisRecibos } = await import("@/lib/recibos/mis-recibos-datos");

// A proxy over a real client that records each table, function, storage and
// Auth call it is asked for, then runs it on the real client.
function conMetodosGrabados<T extends object>(objeto: T, prefijo: string): T {
  return new Proxy(objeto, {
    get(destino, propiedad) {
      const valor: unknown = Reflect.get(destino, propiedad, destino);
      if (typeof valor !== "function") return valor;
      return (...args: unknown[]) => {
        traza.pasos.push(`${prefijo}.${String(propiedad)}`);
        return Reflect.apply(valor, destino, args);
      };
    },
  });
}

function grabado(client: TypedClient): TypedClient {
  return new Proxy(client, {
    get(destino, propiedad) {
      if (propiedad === "from") {
        return (tabla: string) => {
          traza.pasos.push(`from:${tabla}`);
          return destino.from(tabla as never);
        };
      }
      if (propiedad === "rpc") {
        return (...args: unknown[]) => {
          traza.pasos.push(`rpc:${String(args[0])}`);
          return Reflect.apply(destino.rpc, destino, args);
        };
      }
      if (propiedad === "storage") {
        const storage = destino.storage;
        return { from: (bucket: string) => conMetodosGrabados(storage.from(bucket), `storage:${bucket}`) };
      }
      if (propiedad === "auth") return conMetodosGrabados(destino.auth, "auth");
      const valor: unknown = Reflect.get(destino, propiedad, destino);
      return typeof valor === "function" ? valor.bind(destino) : valor;
    },
  });
}

// What the central guard reads: the verified user and the own profile.
const GUARDIA = ["auth.getUser", "from:profiles"];

// Calls an action as the user and returns its answer and the steps it took.
async function comoTrazado<R>(user: TestUser, llamar: () => Promise<R>): Promise<{ resultado: R; pasos: string[] }> {
  session.client = grabado(user.client);
  traza.pasos = [];
  const resultado = await llamar();
  const pasos = [...traza.pasos];
  session.client = null;
  expect(sinBytes(resultado), JSON.stringify(resultado).slice(0, 200)).toBe(true);
  return { resultado, pasos };
}

// ---------------------------------------------------------------------------
// File bytes in a response (item 17) and signed URL lifetimes (item 16)
// ---------------------------------------------------------------------------
// No byte container anywhere in the value, no PDF or PNG content (raw or
// base64) in any string, and a response small enough that it cannot carry a
// file: receipts and signatures travel only as signed URLs.
const MARCAS_ARCHIVO = ["%PDF", "JVBERi0", "\u0089PNG", "iVBORw0K"];
const MAX_RESPUESTA = 4096;
function sinBytes(valor: unknown): boolean {
  const recorrer = (v: unknown): boolean => {
    if (v instanceof ArrayBuffer || ArrayBuffer.isView(v) || v instanceof Blob) return false;
    if (typeof v === "string") return !MARCAS_ARCHIVO.some((marca) => v.includes(marca));
    if (Array.isArray(v)) return v.every(recorrer);
    if (v && typeof v === "object") return Object.values(v).every(recorrer);
    return true;
  };
  return recorrer(valor) && JSON.stringify(valor ?? null).length <= MAX_RESPUESTA;
}

// The claims of a Storage signed download URL's token.
function reclamos(url: string): { url: string; iat: number; exp: number } {
  const token = new URL(url).searchParams.get("token") ?? "";
  return JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
}

function urlDe(resultado: unknown): string {
  const r = resultado as { ok: boolean; data?: { url?: string } | null };
  expect(r.ok, JSON.stringify(resultado)).toBe(true);
  expect(typeof r.data?.url).toBe("string");
  return r.data!.url!;
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
const service = serviceClient();
let admin: TestUser;
let ana: TestUser;
let beto: TestUser;
const cuentas: string[] = [];
const me = copyMisRecibos.errors;
const noAutorizado = { ok: false, error: copy.cuentas.errors.noAutorizado };
const DNI_BETO = "31444555";

beforeAll(async () => {
  admin = await createTestUser(service, "aislamiento-admin", "admin");
  ana = await createTestUser(service, "aislamiento-ana");
  beto = await createTestUser(service, "aislamiento-beto");
  cuentas.push(admin.id, ana.id, beto.id);
  for (const [user, valores] of [
    [ana, { nombres: "Ana", apellido: "Aislada", dni: "30111222" }],
    [beto, { nombres: "Beto", apellido: "Aislado", dni: DNI_BETO }],
  ] as const) {
    const { error } = await service.from("legajos").update(valores).eq("profile_id", user.id);
    if (error) throw new Error(`legajo setup failed: ${error.message}`);
  }
}, 60_000);

afterAll(async () => {
  session.client = null;
  await despejarRetenidos(service, cuentas);
  await deleteTestUsers(service, cuentas);
});

// A pending receipt with a real, stored PDF in a period of the given state.
async function reciboConPdf(user: TestUser, estado: "borrador" | "publicado" | "cerrado" = "publicado") {
  const periodo = await nuevoPeriodo(service, admin.id, estado);
  const path = rutaRecibo(user.id, periodo.id);
  await subir(service, RECIBOS_BUCKET, path, pdfConTexto(["RECIBO DE HABERES - EMPRESA DE PRUEBA", "Aislamiento"]), "application/pdf");
  const { data, error } = await service
    .from("recibos")
    .insert({ periodo_id: periodo.id, empleado_id: user.id, archivo_path: path, archivo_bytes: 900, cargado_por: admin.id })
    .select("id")
    .single();
  if (error || !data) throw new Error(`receipt setup failed: ${error?.message}`);
  return { id: data.id, periodoId: periodo.id, path };
}

const existe = async (bucket: string, path: string) => (await service.storage.from(bucket).download(path)).data !== null;
const lee = async (cliente: TypedClient, bucket: string, path: string) => (await cliente.storage.from(bucket).download(path)).data !== null;
const fila = async (id: string) => (await service.from("recibos").select("*").eq("id", id).single()).data;

// ---------------------------------------------------------------------------
// Item 9: storage, beyond the per-path matrix
// ---------------------------------------------------------------------------
describe("storage: another employee's folders and an override-only file", () => {
  it("an Empleado lists nothing of another employee's folders, in either bucket, even knowing the period", async () => {
    const r = await reciboConPdf(ana);
    const firma = await nuevaFirmaConImagen(service, ana.id);
    for (const [bucket, carpeta] of [
      [RECIBOS_BUCKET, ana.id],
      [RECIBOS_BUCKET, `${ana.id}/${r.periodoId}`],
      [FIRMAS_BUCKET, ana.id],
    ] as const) {
      const { data } = await beto.client.storage.from(bucket).list(carpeta);
      expect(data ?? [], `${bucket} ${carpeta}`).toEqual([]);
      const { data: buscado } = await beto.client.storage.from(bucket).list(carpeta, { search: ".p" });
      expect(buscado ?? [], `${bucket} ${carpeta} search`).toEqual([]);
    }
    // The owner sees their own (the listing is not empty for everyone).
    const { data: propio } = await ana.client.storage.from(RECIBOS_BUCKET).list(`${ana.id}/${r.periodoId}`);
    expect((propio ?? []).map((o) => `${ana.id}/${r.periodoId}/${o.name}`)).toEqual([r.path]);
    expect(await lee(beto.client, FIRMAS_BUCKET, firma.path)).toBe(false);
  });

  it("a file only an override references stays out of the owner's reach; the Admin reads it", async () => {
    const r = await reciboConPdf(ana);
    // The unsigned file an override still holds (Constitution §11: it is
    // kept), with the current row pointing at another file.
    const anterior = rutaRecibo(ana.id, r.periodoId);
    await subir(service, RECIBOS_BUCKET, anterior, pdfConTexto(["RECIBO DE HABERES - EMPRESA DE PRUEBA", "Anterior"]), "application/pdf");
    const { error } = await service
      .from("recibo_overrides")
      .insert({ recibo_id: r.id, motivo: "dni_no_encontrado", archivo_path: anterior, admin_id: admin.id });
    expect(error).toBeNull();

    expect(await lee(ana.client, RECIBOS_BUCKET, r.path)).toBe(true);
    expect(await lee(ana.client, RECIBOS_BUCKET, anterior)).toBe(false);
    expect((await ana.client.storage.from(RECIBOS_BUCKET).createSignedUrl(anterior, 300)).data).toBeNull();
    const { data: listado } = await ana.client.storage.from(RECIBOS_BUCKET).list(`${ana.id}/${r.periodoId}`);
    expect((listado ?? []).map((o) => `${ana.id}/${r.periodoId}/${o.name}`)).toEqual([r.path]);
    expect(await lee(beto.client, RECIBOS_BUCKET, anterior)).toBe(false);
    expect(await lee(admin.client, RECIBOS_BUCKET, anterior)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Item 11: an employee's actions on another employee's ids
// ---------------------------------------------------------------------------
describe("employee actions with another employee's ids", () => {
  // The foreign call answers exactly as the nonexistent one and takes exactly
  // the same steps: the guard, at most the RLS-bound row read, and nothing
  // else (no storage, no function, no privileged client).
  const PERMITIDOS = new Set([...GUARDIA, "from:recibos"]);

  it("each answers as for a nonexistent id, with the same steps, and touches nothing of the owner", async () => {
    const r = await reciboConPdf(ana);
    const firma = await nuevaFirmaConImagen(service, ana.id);
    await nuevaFirmaConImagen(service, beto.id);
    const antes = { recibo: await fila(r.id), archivo: await existe(RECIBOS_BUCKET, r.path), firma: await existe(FIRMAS_BUCKET, firma.path) };
    const otraCarpeta = randomUUID();

    const pares: [string, () => Promise<unknown>, () => Promise<unknown>, unknown][] = [
      [
        "obtenerUrlRecibo ver",
        () => misRecibos.obtenerUrlRecibo({ reciboId: r.id, modo: "ver" }),
        () => misRecibos.obtenerUrlRecibo({ reciboId: randomUUID(), modo: "ver" }),
        { ok: false, error: me.noEncontrado },
      ],
      [
        "obtenerUrlRecibo descargar",
        () => misRecibos.obtenerUrlRecibo({ reciboId: r.id, modo: "descargar" }),
        () => misRecibos.obtenerUrlRecibo({ reciboId: randomUUID(), modo: "descargar" }),
        { ok: false, error: me.noEncontrado },
      ],
      [
        "firmarRecibo",
        () => misRecibos.firmarRecibo({ reciboId: r.id }),
        () => misRecibos.firmarRecibo({ reciboId: randomUUID() }),
        { ok: false, error: me.noEncontrado },
      ],
      [
        "registrarFirma",
        () => misRecibos.registrarFirma({ path: rutaFirma(ana.id, 2) }),
        () => misRecibos.registrarFirma({ path: rutaFirma(otraCarpeta, 2) }),
        { ok: false, error: me.firmaFallo },
      ],
      [
        "descartarSubidaFirma",
        () => misRecibos.descartarSubidaFirma({ path: firma.path }),
        () => misRecibos.descartarSubidaFirma({ path: rutaFirma(otraCarpeta, 1) }),
        { ok: false, error: me.accionFallo },
      ],
    ];

    for (const [nombre, ajeno, inexistente, esperado] of pares) {
      const a = await comoTrazado(beto, ajeno);
      const n = await comoTrazado(beto, inexistente);
      expect(a.resultado, nombre).toEqual(esperado);
      expect(n.resultado, nombre).toEqual(esperado);
      expect(a.pasos, nombre).toEqual(n.pasos);
      expect(a.pasos.slice(0, 2), nombre).toEqual(GUARDIA);
      expect(a.pasos.filter((paso) => !PERMITIDOS.has(paso)), nombre).toEqual([]);
    }

    expect({ recibo: await fila(r.id), archivo: await existe(RECIBOS_BUCKET, r.path), firma: await existe(FIRMAS_BUCKET, firma.path) }).toEqual(antes);
    expect((await service.from("recibo_firmas").select("id").eq("recibo_id", r.id)).data).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Item 12: the wrong role, refused before any I/O
// ---------------------------------------------------------------------------
describe("the wrong role is refused before any I/O", () => {
  it("an Empleado calling every Admin receipt action gets only the guard's reads", async () => {
    const r = await reciboConPdf(ana);
    const firma = await nuevaFirmaConImagen(service, ana.id);
    const p = r.periodoId;
    const antes = { recibo: await fila(r.id), periodo: (await service.from("recibo_periodos").select("*").eq("id", p).single()).data };

    // Valid input for each, so only the role can refuse it.
    const deAdmin: Record<string, () => Promise<unknown>> = {
      crearPeriodoRecibos: () => recibos.crearPeriodoRecibos({ anio: 2001, mes: 1 }),
      publicarPeriodoRecibos: () => recibos.publicarPeriodoRecibos({ periodoId: p }),
      cerrarPeriodoRecibos: () => recibos.cerrarPeriodoRecibos({ periodoId: p }),
      reabrirPeriodoRecibos: () => recibos.reabrirPeriodoRecibos({ periodoId: p }),
      prepararSubidaRecibo: () => recibos.prepararSubidaRecibo({ periodoId: p, empleadoId: ana.id, tipo: "sueldo", tamano: 1024, tipoArchivo: "application/pdf" }),
      registrarRecibo: () => recibos.registrarRecibo({ periodoId: p, empleadoId: ana.id, tipo: "sueldo", path: r.path, confirmarReemplazo: true }),
      descartarSubidaRecibo: () => recibos.descartarSubidaRecibo({ periodoId: p, empleadoId: ana.id, path: r.path }),
      quitarRecibo: () => recibos.quitarRecibo({ reciboId: r.id }),
      obtenerUrlReciboAdmin: () => recibos.obtenerUrlReciboAdmin({ reciboId: r.id }),
      obtenerUrlArchivoReciboAdmin: () => estadoFirmas.obtenerUrlArchivoReciboAdmin({ origen: "actual", id: r.id, modo: "descargar" }),
      obtenerUrlFirmaAdmin: () => estadoFirmas.obtenerUrlFirmaAdmin({ firmaId: firma.id }),
    };
    // Every exported Admin action is in the list.
    const exportadas = (modulo: object) => Object.keys(modulo).filter((k) => typeof (modulo as Record<string, unknown>)[k] === "function");
    expect([...exportadas(recibos), ...exportadas(estadoFirmas)].sort()).toEqual(Object.keys(deAdmin).sort());

    for (const [nombre, llamar] of Object.entries(deAdmin)) {
      const { resultado, pasos } = await comoTrazado(ana, llamar);
      expect(resultado, nombre).toEqual(noAutorizado);
      expect(pasos, nombre).toEqual(GUARDIA);
    }

    expect({ recibo: await fila(r.id), periodo: (await service.from("recibo_periodos").select("*").eq("id", p).single()).data }).toEqual(antes);
    expect(await existe(RECIBOS_BUCKET, r.path)).toBe(true);
  });

  // CR-8 (D4): an Admin has Mis Recibos too, as an owner only. Another
  // account's receipt or signature path gets the answer of a missing one,
  // and nothing changes.
  it("an Admin calling every Mis Recibos action on another account's data reaches nothing of it", async () => {
    const r = await reciboConPdf(ana);
    const firmaAna = await nuevaFirmaConImagen(service, ana.id);
    const antes = { recibo: await fila(r.id), archivo: await existe(RECIBOS_BUCKET, r.path), firma: await existe(FIRMAS_BUCKET, firmaAna.path) };
    const ajena = rutaFirma(ana.id, 99);

    const deDueno: Record<string, [() => Promise<unknown>, unknown]> = {
      prepararSubidaFirma: [() => misRecibos.prepararSubidaFirma({ tamano: 0, tipo: "image/png" }), { ok: false, error: me.firmaVacia }],
      registrarFirma: [() => misRecibos.registrarFirma({ path: ajena }), { ok: false, error: me.firmaFallo }],
      descartarSubidaFirma: [() => misRecibos.descartarSubidaFirma({ path: firmaAna.path }), { ok: false, error: me.accionFallo }],
      obtenerUrlRecibo: [() => misRecibos.obtenerUrlRecibo({ reciboId: r.id, modo: "ver" }), { ok: false, error: me.noEncontrado }],
      obtenerUrlMiFirma: [() => misRecibos.obtenerUrlMiFirma({}), { ok: true, data: null }],
      firmarRecibo: [() => misRecibos.firmarRecibo({ reciboId: r.id }), { ok: false, error: me.noEncontrado }],
    };
    const exportadas = Object.keys(misRecibos).filter((k) => typeof (misRecibos as Record<string, unknown>)[k] === "function");
    expect(exportadas.sort()).toEqual(Object.keys(deDueno).sort());

    for (const [nombre, [llamar, esperado]] of Object.entries(deDueno)) {
      const { resultado, pasos } = await comoTrazado(admin, llamar);
      expect(resultado, nombre).toEqual(esperado);
      expect(pasos.slice(0, 2), nombre).toEqual(GUARDIA);
    }
    // The same answer as a nonexistent receipt, with the same reads.
    const inexistente = await comoTrazado(admin, () => misRecibos.obtenerUrlRecibo({ reciboId: randomUUID(), modo: "ver" }));
    const ajeno = await comoTrazado(admin, () => misRecibos.obtenerUrlRecibo({ reciboId: r.id, modo: "ver" }));
    expect(ajeno).toEqual(inexistente);

    expect({ recibo: await fila(r.id), archivo: await existe(RECIBOS_BUCKET, r.path), firma: await existe(FIRMAS_BUCKET, firmaAna.path) }).toEqual(antes);
    expect((await service.from("firmas_empleado").select("id").eq("empleado_id", admin.id)).data).toEqual([]);
    expect((await service.from("recibo_firmas").select("id").eq("recibo_id", r.id)).data).toEqual([]);
    expect(await listarMisRecibos(admin.client, admin.id)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Item 15: a draft period, through the screen's reads and actions
// ---------------------------------------------------------------------------
describe("a draft period, through the Mis Recibos reads and actions", () => {
  it("the employee's own receipt in a draft is not listed, not counted, not viewable and not signable, until it is published", async () => {
    const carlos = await createTestUser(service, "aislamiento-carlos");
    cuentas.push(carlos.id);
    const r = await reciboConPdf(carlos, "borrador");
    try {
      expect(await listarMisRecibos(carlos.client, carlos.id)).toEqual([]);
      expect(await contarMisPendientes(carlos.client)).toBe(0);
      const inexistente = await comoTrazado(carlos, () => misRecibos.obtenerUrlRecibo({ reciboId: randomUUID(), modo: "ver" }));
      const ver = await comoTrazado(carlos, () => misRecibos.obtenerUrlRecibo({ reciboId: r.id, modo: "ver" }));
      expect(ver.resultado).toEqual({ ok: false, error: me.noEncontrado });
      expect(ver.pasos).toEqual(inexistente.pasos);
      expect((await comoTrazado(carlos, () => misRecibos.firmarRecibo({ reciboId: r.id }))).resultado).toEqual({ ok: false, error: me.noEncontrado });
      expect(await fila(r.id)).toMatchObject({ estado: "pendiente", archivo_path: r.path });

      // Published, the same reads see it: the checks above are not vacuous.
      await ponerEstadoPeriodo(service, r.periodoId, "publicado", admin.id);
      expect((await listarMisRecibos(carlos.client, carlos.id))?.map((x) => x.id)).toEqual([r.id]);
      expect(await contarMisPendientes(carlos.client)).toBe(1);
      expect(urlDe((await comoTrazado(carlos, () => misRecibos.obtenerUrlRecibo({ reciboId: r.id, modo: "ver" }))).resultado)).toContain(
        `/object/sign/${RECIBOS_BUCKET}/`,
      );
    } finally {
      await service.storage.from(RECIBOS_BUCKET).remove([r.path]);
      await borrarReciboYPeriodo(service, r.id, r.periodoId);
    }
  });
});

// ---------------------------------------------------------------------------
// Items 16 and 17: every link lasts 5 minutes; no response carries a file
// ---------------------------------------------------------------------------
describe("links and responses", () => {
  const CINCO_MINUTOS = 300;

  it("every receipt and signature link an action returns is a signed URL whose token expires 5 minutes after issue", async () => {
    // Beto: a signed receipt (as recibo_firmar leaves it), its replaced file
    // in the history and his registered signature, all stored.
    const r = await reciboConPdf(beto);
    const firma = await nuevaFirmaConImagen(service, beto.id);
    await firmarConServicio(service, r.id, beto.id, firma.id);
    const reemplazado = rutaRecibo(beto.id, r.periodoId);
    await subir(service, RECIBOS_BUCKET, reemplazado, pdfConTexto(["RECIBO DE HABERES - EMPRESA DE PRUEBA", "Reemplazado"]), "application/pdf");
    const { data: historial, error } = await service
      .from("recibo_historial")
      .insert({
        recibo_id: r.id,
        periodo_id: r.periodoId,
        empleado_id: beto.id,
        archivo_path: reemplazado,
        archivo_bytes: 900,
        estado_al_reemplazo: "pendiente",
        cargado_por: admin.id,
        cargado_at: new Date(Date.now() - 3_600_000).toISOString(),
        reemplazado_por: admin.id,
      })
      .select("id")
      .single();
    expect(error).toBeNull();

    const enlaces: [string, TestUser, () => Promise<unknown>, string][] = [
      ["obtenerUrlRecibo ver", beto, () => misRecibos.obtenerUrlRecibo({ reciboId: r.id, modo: "ver" }), `${RECIBOS_BUCKET}/${r.path}`],
      ["obtenerUrlRecibo descargar", beto, () => misRecibos.obtenerUrlRecibo({ reciboId: r.id, modo: "descargar" }), `${RECIBOS_BUCKET}/${r.path}`],
      ["obtenerUrlMiFirma", beto, () => misRecibos.obtenerUrlMiFirma({}), `${FIRMAS_BUCKET}/${firma.path}`],
      ["obtenerUrlReciboAdmin", admin, () => recibos.obtenerUrlReciboAdmin({ reciboId: r.id }), `${RECIBOS_BUCKET}/${r.path}`],
      [
        "obtenerUrlArchivoReciboAdmin actual",
        admin,
        () => estadoFirmas.obtenerUrlArchivoReciboAdmin({ origen: "actual", id: r.id, modo: "descargar" }),
        `${RECIBOS_BUCKET}/${r.path}`,
      ],
      [
        "obtenerUrlArchivoReciboAdmin historial",
        admin,
        () => estadoFirmas.obtenerUrlArchivoReciboAdmin({ origen: "historial", id: historial!.id, modo: "ver" }),
        `${RECIBOS_BUCKET}/${reemplazado}`,
      ],
      ["obtenerUrlFirmaAdmin", admin, () => estadoFirmas.obtenerUrlFirmaAdmin({ firmaId: firma.id }), `${FIRMAS_BUCKET}/${firma.path}`],
    ];

    for (const [nombre, quien, llamar, objeto] of enlaces) {
      const { resultado, pasos } = await comoTrazado(quien, llamar);
      const url = urlDe(resultado);
      expect(new URL(url).pathname, nombre).toContain("/object/sign/");
      const token = reclamos(url);
      expect(token.url, nombre).toBe(objeto);
      expect(token.exp - token.iat, nombre).toBe(CINCO_MINUTOS);
      expect(Math.abs(token.iat - Math.floor(Date.now() / 1000)), nombre).toBeLessThan(60);
      // A session-bound link: no privileged client was needed to issue it.
      expect(pasos, nombre).not.toContain("privilegiado");
      expect(pasos.some((paso) => paso.endsWith(".createSignedUrl")), nombre).toBe(true);
      expect((await fetch(url)).status, nombre).toBe(200);
    }
  });

  it("the actions that move files answer with paths, tokens and states only, never the file", async () => {
    // Admin: prepare, upload with the token, register (DNI found).
    const periodo = await nuevoPeriodo(service, admin.id, "publicado");
    const preparada = await comoTrazado(admin, () =>
      recibos.prepararSubidaRecibo({ periodoId: periodo.id, empleadoId: beto.id, tipo: "sueldo", tamano: 900, tipoArchivo: "application/pdf" }),
    );
    const subida = preparada.resultado as { ok: boolean; data?: { bucket: string; path: string; token: string } };
    expect(subida.ok).toBe(true);
    const { error: errorSubida } = await anonClient()
      .storage.from(subida.data!.bucket)
      .uploadToSignedUrl(subida.data!.path, subida.data!.token, pdfConTexto(["RECIBO DE HABERES - EMPRESA DE PRUEBA", `DNI ${DNI_BETO}`]), {
        contentType: "application/pdf",
      });
    expect(errorSubida).toBeNull();
    const registro = await comoTrazado(admin, () => recibos.registrarRecibo({ periodoId: periodo.id, empleadoId: beto.id, tipo: "sueldo", path: subida.data!.path }));
    expect(registro.resultado).toEqual({ ok: true, data: { estado: "registrado", reciboId: expect.any(String), lugarFirma: "no_encontrado" } });
    const reciboId = (registro.resultado as { data: { reciboId: string } }).data.reciboId;

    // Beto: draw (a PNG), prepare, upload, register; then sign the receipt.
    // His active signature from the test above is replaced by version 2.
    const png = pngFirma();
    const firmaPreparada = await comoTrazado(beto, () => misRecibos.prepararSubidaFirma({ tamano: png.byteLength, tipo: "image/png" }));
    const datosFirma = (firmaPreparada.resultado as { ok: boolean; data?: { bucket: string; path: string; token: string } }).data!;
    const { error: errorFirma } = await anonClient()
      .storage.from(datosFirma.bucket)
      .uploadToSignedUrl(datosFirma.path, datosFirma.token, png, { contentType: "image/png" });
    expect(errorFirma).toBeNull();
    const registrada = await comoTrazado(beto, () => misRecibos.registrarFirma({ path: datosFirma.path }));
    expect(registrada.resultado).toMatchObject({ ok: true, data: { version: expect.any(Number) } });
    const firmado = await comoTrazado(beto, () => misRecibos.firmarRecibo({ reciboId }));
    expect(firmado.resultado).toEqual({ ok: true, data: { estado: "firmado", firmadoAt: expect.any(String) } });

    // comoTrazado checked each answer has no bytes; the signed file exists
    // and is reached only through a link.
    const { data: actual } = await service.from("recibos").select("archivo_path, estado").eq("id", reciboId).single();
    expect(actual?.estado).toBe("firmado");
    expect(await existe(RECIBOS_BUCKET, actual!.archivo_path)).toBe(true);
    const enlace = await comoTrazado(beto, () => misRecibos.obtenerUrlRecibo({ reciboId, modo: "descargar" }));
    const descargado = await fetch(urlDe(enlace.resultado));
    expect(descargado.status).toBe(200);
    expect(Buffer.from(await descargado.arrayBuffer()).subarray(0, 4).toString("latin1")).toBe("%PDF");
  });
});
