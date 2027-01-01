import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { inventarioAcciones } from "@/lib/auth/acciones-inventario.test-helpers";
import { CAMBIAR_PASSWORD_PATH, HOME_PATH, LOGIN_PATH } from "@/lib/auth/gate";
import { LOGIN_INACTIVIDAD } from "@/lib/auth/guardia";
import { copy } from "@/lib/copy/es-AR";
import { copyComunicados } from "@/lib/copy/comunicados";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { copyLicencias } from "@/lib/copy/licencias";
import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import { copyMisRecibos } from "@/lib/copy/mis-recibos";
import { copyNotificaciones } from "@/lib/copy/notificaciones";
import { copyRecibos } from "@/lib/copy/recibos";
import {
  crearCambioForzado,
  crearDesactivado,
  instantanea,
  nuevaSesion,
  sembrar,
  sesionCerrada,
  type ActorCapturado,
  type Semilla,
} from "./actores";
import { anonClient, createTestUser, deleteTestUsers, serviceClient, TEST_PASSWORD, uniqueEmail, type TestUser } from "./helpers";
import { borrarReciboYPeriodo, nuevoPeriodo, nuevoRecibo } from "./recibos";

// F1-11A, GAP-04: the action boundary matrix. Every Server Action in the
// action inventory (src/lib/auth/acciones-inventario.test-helpers.ts) has an
// entry in CASOS; an action without one fails "covers exactly the
// inventory's actions". For each, against the local stack, with the real
// session user read through the caller's own client (as in
// cambio-forzado-acciones.test.ts):
// - no session, the wrong role, a deactivated account (its session closed by
//   the deactivation, the browser still holding it) and a pending forced
//   password change are refused;
// - a foreign (or, for an Admin, own-account or mismatched) id is refused;
// - invalid input gets a controlled error;
// and nothing any fixture account owns changes (instantanea). The four
// intentional exceptions (login, logout, cerrarSesionPorInactividad,
// cambiarPassword) have their own expected behaviour below, and the five
// Usuarios wrappers their direct behavioural tests.

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
// Outside a request there are no cookies to set.
vi.mock("@/lib/sesion/marca-servidor", () => ({
  sellarActividad: async () => true,
  borrarActividad: async () => undefined,
}));

const miLegajo = await import("@/app/(app)/mi-legajo/actions");
const legajos = await import("@/app/(app)/legajos/actions");
const aprobaciones = await import("@/app/(app)/aprobaciones/actions");
const usuarios = await import("@/app/(app)/usuarios/actions");
const configuracion = await import("@/app/(app)/configuracion/actions");
const recibos = await import("@/app/(app)/recibos/actions");
const estadoFirmas = await import("@/app/(app)/recibos/estado/actions");
const misRecibos = await import("@/app/(app)/mis-recibos/actions");
const misLicencias = await import("@/app/(app)/mis-licencias/actions");
const licenciasAdmin = await import("@/app/(app)/aprobaciones/licencias/actions");
const comunicados = await import("@/app/(app)/comunicados/actions");
const comunicadosAdmin = await import("@/app/(app)/comunicados/gestion/actions");
const inclusion = await import("@/app/(app)/configuracion/recibos/actions");
const notificaciones = await import("@/lib/notificaciones/actions");
const auth = await import("@/lib/auth/actions");
// CR-9: the one Admin route handler with data (not a Server Action, so not
// in the inventory; its boundary is checked below, apart from CASOS).
const descargarZip = await import("@/app/(app)/recibos/descargar/[periodoId]/route");

const noAutorizado = { ok: false, error: copy.cuentas.errors.noAutorizado };
const soloAdmin = { ok: false, error: copy.miLegajo.errors.soloAdmin };
const fallo = (error: string) => ({ ok: false, error });
const docErrors = copy.miLegajo.documentos.errors;
const apErrors = copy.aprobaciones.errors;
const cuentaErrors = copy.cuentas.errors;
const configErrors = copy.configuracion.errors;
const recErrors = copyRecibos.errors;
const misErrors = copyMisRecibos.errors;
const TEMPORAL = "Temporal-2026";

const GRUPO_D = {
  grupo_sanguineo: "0+",
  alergias: "Intento",
  medicacion_habitual: "Ninguna",
  obra_social: "OSDE",
  numero_afiliado: "123",
  emergencia_nombre: "Contacto",
  emergencia_parentesco: "Madre",
  emergencia_domicilio: "Calle 2",
  emergencia_telefono: "11 5555-6666",
};
// Group E in its shape since CR-2 (list item ids). Every call here is refused
// before the values are read, so the ids need not exist.
const LABORALES = {
  numero_legajo: `FR-${Date.now()}`,
  area_id: "00000000-0000-4000-8000-0000000000a1",
  puesto_id: "00000000-0000-4000-8000-0000000000a2",
  fecha_ingreso: "2020-03-01",
  estado_laboral: "activo",
  sucursal_id: "00000000-0000-4000-8000-0000000000a3",
  convenio_id: "00000000-0000-4000-8000-0000000000a4",
  tarea_id: null,
  categoria_id: null,
};
const SUBIDA = { tipo: "licencia_conducir", fileName: "a.pdf", mimeType: "application/pdf", sizeBytes: 10 };
// CR-4: the list state and a field choice, as the export dialog sends them.
const EXPORTACION = {
  filtros: { busqueda: "", estadoLaboral: "", areaId: "", sucursalId: "", tareaId: "", mostrarBajas: true },
  seleccion: { campos: ["nombres", "numero_legajo"], hijos: true },
};

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

// propio: the caller's own seeded data (an Admin action targets victima).
// tercero: an employee who owns none of victima's data.
type Contexto = { propio: Semilla; victima: Semilla; tercero: string; desactivado: string };
type Llamada = (x: Contexto) => Promise<unknown>;
type Clase = "empleado" | "admin" | "sesion" | "publica" | "cierre" | "cambio-password";
type Caso = {
  // empleado: any active user (usuarioActivo); admin: an active Admin
  // (sessionWithRole); sesion: mantenerSesion; the rest are the exceptions.
  clase: Clase;
  // Input that would be valid for its caller.
  llamar: Llamada;
  // What every refused state gets.
  rechazo?: unknown;
  // The other role, when the action refuses it (an Empleado on an Admin
  // action is implied for clase "admin").
  rol?: { quien: "admin"; esperado: unknown };
  ajeno?: { llamar: Llamada; esperado: unknown };
  invalido?: { llamar: Llamada; esperado: unknown };
  // Why a column does not apply.
  noAplica?: Partial<Record<"rol" | "ajeno" | "invalido", string>>;
  // Extra "nothing happened" checks outside the snapshot.
  despues?: (x: Contexto) => Promise<void>;
};

const SIN_ID = "takes no id: it acts on the caller's own legajo or folder, from the session";
const GLOBAL = "an Admin reaches every employee's items by design";
let emailIntento = "";

// The Configuración lists are global: no employee owns an item, and an
// Admin reaches every item by design. The fixture item, created in
// beforeAll, must be exactly as it was after every refused call, with no
// history; and a refused addition must leave no item behind.
const CATALOGO = "the lists are global: no employee owns an item, and an Admin reaches every item by design";
const MARCA_CATALOGO = `Frontera ${Date.now()}`;
let itemFrontera = { id: "", version: 1 };
let itemFronteraAntes: unknown = null;
async function catalogoSinCambios() {
  const service = serviceClient();
  const { data: items } = await service.from("catalogo_items").select("*").like("nombre", `${MARCA_CATALOGO}%`);
  expect(items).toEqual([itemFronteraAntes]);
  const { data: eventos } = await service.from("catalogo_eventos").select("id").like("item_nombre", `${MARCA_CATALOGO}%`);
  expect(eventos).toEqual([]);
}

const M = "app/(app)/mi-legajo/actions.ts#";
const A = "app/(app)/aprobaciones/actions.ts#";
const L = "app/(app)/legajos/actions.ts#";
const U = "app/(app)/usuarios/actions.ts#";
const C = "app/(app)/configuracion/actions.ts#";
const R = "app/(app)/recibos/actions.ts#";
const RE = "app/(app)/recibos/estado/actions.ts#";

// F2-04: receipt periods are global (no employee owns one) and an Admin
// reaches every receipt by design. The fixture period, a draft created in
// beforeAll, must be exactly as it was after every refused call, with no
// receipt, no log entry and no other period created by a fixture account.
const PERIODOS = "receipt periods are global: no employee owns one, and an Admin reaches every period by design";
let periodoFrontera = "";
let periodoFronteraAntes: unknown = null;
let creadoresFrontera: string[] = [];
async function recibosSinCambios() {
  const service = serviceClient();
  expect((await service.from("recibo_periodos").select("*").eq("id", periodoFrontera).single()).data).toEqual(periodoFronteraAntes);
  // The two fixture periods (F2-04 draft, F2-05 published) and no other.
  const creados = (await service.from("recibo_periodos").select("id").in("created_by", creadoresFrontera)).data ?? [];
  expect(creados.map((p) => p.id).sort()).toEqual([periodoFrontera, reciboVictima.periodoId].sort());
  expect((await service.from("recibos").select("id").eq("periodo_id", periodoFrontera)).data).toEqual([]);
  expect((await service.from("recibo_periodo_historial").select("id").eq("periodo_id", periodoFrontera)).data).toEqual([]);
}
const rutaFrontera = (empleadoId: string) => `${empleadoId}/${periodoFrontera}/${randomUUID()}.pdf`;

// F2-05: the victim's pending receipt in a published period (created in
// beforeAll, removed in afterAll), the target of the "another employee's id"
// column; and no signature may appear for any fixture account.
const M2 = "app/(app)/mis-recibos/actions.ts#";
let reciboVictima = { id: "", periodoId: "" };
let reciboVictimaAntes: unknown = null;
async function misRecibosSinCambios() {
  const service = serviceClient();
  expect((await service.from("recibos").select("*").eq("id", reciboVictima.id).single()).data).toEqual(reciboVictimaAntes);
  expect((await service.from("recibo_firmas").select("id").eq("recibo_id", reciboVictima.id)).data).toEqual([]);
  expect((await service.from("firmas_empleado").select("id").in("empleado_id", creadoresFrontera)).data).toEqual([]);
}
const OWNER = "any active role (CR-8: Admins have receipts too) acts here only on their own receipts and signature";
const firmaFrontera = (empleadoId: string) => `${empleadoId}/1-${randomUUID()}.png`;
const S = "lib/auth/actions.ts#";

// F3-02: an unread notification of an account outside the fixtures (created
// in beforeAll, purged in afterAll), the target of the "another account's id"
// column. It must stay unread after every call.
const NO = "lib/notificaciones/actions.ts#";
const PROPIAS = "any active role (Empleado or Admin) acts here only on their own notifications";
const noErrors = copyNotificaciones.errors;
let notificacionAjena = "";
async function notificacionSinCambios() {
  const { data } = await serviceClient().from("notificaciones").select("leida_en").eq("id", notificacionAjena);
  expect(data).toEqual([{ leida_en: null }]);
}

// F3-04: a pending leave with a registered proof, of an account outside the
// fixtures (created in beforeAll; leaves cannot be deleted, so it stays in
// the local database). The target of the "another account's id" column: it
// must stay as it was, and no fixture account may get a leave.
const ML = "app/(app)/mis-licencias/actions.ts#";
const PROPIAS_LICENCIAS = "any active role (Empleado or Admin) acts here only on their own leaves";
const liErrors = copyLicencias.errors;
const PEDIDO = { tipo: "salud", desde: "2031-02-03", hasta: "2031-02-04", nota: "" };
let licenciaAjena = { id: "", comprobanteId: "", path: "" };
let licenciaAjenaAntes: unknown = null;
async function fotoLicencia() {
  const service = serviceClient();
  const { data } = await service.from("licencias").select("*, licencia_comprobantes(*), licencia_historial(*)").eq("id", licenciaAjena.id).single();
  const { data: archivo } = await service.storage.from("licencias").download(licenciaAjena.path);
  return { data, archivo: archivo ? await archivo.text() : null };
}
async function licenciasSinCambios() {
  expect(await fotoLicencia()).toEqual(licenciaAjenaAntes);
  expect((await serviceClient().from("licencias").select("id").in("empleado_id", creadoresFrontera)).data).toEqual([]);
}
const subidaAjena = () => ({ licenciaId: licenciaAjena.id, fileName: "a.pdf", mimeType: "application/pdf", sizeBytes: 10 });

// F3-05: the Admin's actions on the same leave. "Another id" is one that does
// not match: their own leaves are in licencias-admin.test.ts.
const AL = "app/(app)/aprobaciones/licencias/actions.ts#";
const laErrors = copyLicenciasAdmin.errors;

// F3-08: an announcement with one attachment, for an account outside the
// fixtures and published by it (setup only; it stays in the local database
// with that account). It must stay as it was, unread, and no fixture account
// may publish one.
const CO = "app/(app)/comunicados/actions.ts#";
const CG = "app/(app)/comunicados/gestion/actions.ts#";
const PROPIOS_COMUNICADOS = "any active role (Empleado or Admin) acts here only on the announcements it sees";
const coErrors = copyComunicados.errors;
const cgErrors = copyComunicadosAdmin.errors;
let comunicadoAjeno = { id: "", adjuntoId: "", path: "", destinatario: "" };
let comunicadoAjenoAntes: unknown = null;
async function fotoComunicado() {
  const service = serviceClient();
  const { data, error } = await service
    .from("comunicados")
    .select("*, comunicado_adjuntos(*), comunicado_destinatarios(*), comunicado_lecturas(*)")
    .eq("id", comunicadoAjeno.id)
    .single();
  if (error) throw new Error(`announcement read failed: ${error.message}`);
  const { data: archivo } = await service.storage.from("comunicados").download(comunicadoAjeno.path);
  return { data, archivo: archivo ? await archivo.text() : null };
}
async function comunicadosSinCambios() {
  expect(await fotoComunicado()).toEqual(comunicadoAjenoAntes);
  expect((await serviceClient().from("comunicados").select("id").in("publicado_por", creadoresFrontera)).data).toEqual([]);
}
const archivoComunicado = { fileName: "a.pdf", mimeType: "application/pdf", sizeBytes: 10 };
const camposComunicado = (id: string) => ({
  id,
  titulo: "Intento",
  cuerpo: "Intento",
  audiencia: "personas",
  area: "",
  sucursal: "",
  personas: [comunicadoAjeno.destinatario],
});
const edicionComunicado = (id: string) => ({ ...camposComunicado(id), adjuntosNuevos: [], adjuntosQuitar: [] });
const tituloVacio = { ok: false, error: copy.miLegajo.errors.revisarCampos, fieldErrors: { titulo: cgErrors.tituloRequerido } };

const CASOS: Record<string, Caso> = {
  // /comunicados (F3-08)
  [`${CO}marcarComunicadoLeido`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => comunicados.marcarComunicadoLeido({ comunicadoId: comunicadoAjeno.id }),
    ajeno: { llamar: () => comunicados.marcarComunicadoLeido({ comunicadoId: comunicadoAjeno.id }), esperado: fallo(coErrors.noEncontrado) },
    invalido: { llamar: () => comunicados.marcarComunicadoLeido({ comunicadoId: "x" }), esperado: fallo(coErrors.leerFallo) },
    noAplica: { rol: PROPIOS_COMUNICADOS },
    despues: comunicadosSinCambios,
  },
  [`${CO}verAdjuntoComunicado`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => comunicados.verAdjuntoComunicado({ adjuntoId: comunicadoAjeno.adjuntoId }),
    ajeno: { llamar: () => comunicados.verAdjuntoComunicado({ adjuntoId: comunicadoAjeno.adjuntoId }), esperado: fallo(coErrors.verFallo) },
    invalido: { llamar: () => comunicados.verAdjuntoComunicado({ adjuntoId: "x" }), esperado: fallo(coErrors.verFallo) },
    noAplica: { rol: PROPIOS_COMUNICADOS },
    despues: comunicadosSinCambios,
  },
  // /comunicados/gestion (F3-08)
  [`${CG}prepararAdjuntosComunicado`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => comunicadosAdmin.prepararAdjuntosComunicado({ comunicadoId: null, archivos: [archivoComunicado] }),
    invalido: {
      llamar: () => comunicadosAdmin.prepararAdjuntosComunicado({ comunicadoId: null, archivos: Array(6).fill(archivoComunicado) }),
      esperado: fallo(cgErrors.prepararFallo),
    },
    noAplica: { ajeno: "writes and reads nothing: it answers with new paths, and an Admin edits every announcement by design" },
    despues: comunicadosSinCambios,
  },
  [`${CG}descartarAdjuntosComunicado`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => comunicadosAdmin.descartarAdjuntosComunicado({ paths: [comunicadoAjeno.path] }),
    // A published file: the storage policy keeps it, without an error (its
    // content is checked after every call, below).
    ajeno: { llamar: () => comunicadosAdmin.descartarAdjuntosComunicado({ paths: [comunicadoAjeno.path] }), esperado: { ok: true } },
    invalido: { llamar: () => comunicadosAdmin.descartarAdjuntosComunicado({ paths: [""] }), esperado: fallo(cgErrors.descartarFallo) },
    despues: comunicadosSinCambios,
  },
  [`${CG}publicarComunicado`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => comunicadosAdmin.publicarComunicado({ ...camposComunicado(randomUUID()), adjuntos: [] }),
    // The id of one already published.
    ajeno: {
      llamar: () => comunicadosAdmin.publicarComunicado({ ...camposComunicado(comunicadoAjeno.id), adjuntos: [] }),
      esperado: fallo(cgErrors.yaPublicado),
    },
    invalido: { llamar: () => comunicadosAdmin.publicarComunicado({ ...camposComunicado(randomUUID()), titulo: " ", adjuntos: [] }), esperado: tituloVacio },
    despues: comunicadosSinCambios,
  },
  [`${CG}editarComunicado`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => comunicadosAdmin.editarComunicado(edicionComunicado(comunicadoAjeno.id)),
    ajeno: { llamar: () => comunicadosAdmin.editarComunicado(edicionComunicado(randomUUID())), esperado: fallo(cgErrors.noEncontrado) },
    invalido: { llamar: () => comunicadosAdmin.editarComunicado({ ...edicionComunicado(comunicadoAjeno.id), titulo: " " }), esperado: tituloVacio },
    despues: comunicadosSinCambios,
  },
  [`${CG}borrarComunicado`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => comunicadosAdmin.borrarComunicado({ comunicadoId: comunicadoAjeno.id }),
    ajeno: { llamar: () => comunicadosAdmin.borrarComunicado({ comunicadoId: randomUUID() }), esperado: fallo(cgErrors.noEncontrado) },
    invalido: { llamar: () => comunicadosAdmin.borrarComunicado({ comunicadoId: "x" }), esperado: fallo(cgErrors.borrarFallo) },
    despues: comunicadosSinCambios,
  },

  // /aprobaciones/licencias (F3-05)
  [`${AL}aprobarLicencia`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => licenciasAdmin.aprobarLicencia({ licenciaId: licenciaAjena.id }),
    ajeno: { llamar: () => licenciasAdmin.aprobarLicencia({ licenciaId: randomUUID() }), esperado: fallo(laErrors.noEncontrada) },
    invalido: { llamar: () => licenciasAdmin.aprobarLicencia({ licenciaId: "x" }), esperado: fallo(laErrors.aprobarFallo) },
    despues: licenciasSinCambios,
  },
  [`${AL}rechazarLicencia`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => licenciasAdmin.rechazarLicencia({ licenciaId: licenciaAjena.id, motivo: "Intento" }),
    ajeno: { llamar: () => licenciasAdmin.rechazarLicencia({ licenciaId: randomUUID(), motivo: "Intento" }), esperado: fallo(laErrors.noEncontrada) },
    invalido: { llamar: () => licenciasAdmin.rechazarLicencia({ licenciaId: licenciaAjena.id, motivo: "  " }), esperado: fallo(liErrors.motivoRequerido) },
    despues: licenciasSinCambios,
  },
  [`${AL}pedirComprobanteDeLicencia`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => licenciasAdmin.pedirComprobanteDeLicencia({ licenciaId: licenciaAjena.id, motivo: "Intento" }),
    ajeno: {
      llamar: () => licenciasAdmin.pedirComprobanteDeLicencia({ licenciaId: randomUUID(), motivo: "Intento" }),
      esperado: fallo(laErrors.noEncontrada),
    },
    invalido: {
      llamar: () => licenciasAdmin.pedirComprobanteDeLicencia({ licenciaId: licenciaAjena.id, motivo: "" }),
      esperado: fallo(liErrors.motivoRequerido),
    },
    despues: licenciasSinCambios,
  },
  [`${AL}cargarLicencia`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => licenciasAdmin.cargarLicencia({ empleadoId: x.victima.id, ...PEDIDO }),
    ajeno: { llamar: (x) => licenciasAdmin.cargarLicencia({ empleadoId: x.propio.id, ...PEDIDO }), esperado: fallo(laErrors.cargarPropia) },
    invalido: {
      llamar: (x) => licenciasAdmin.cargarLicencia({ empleadoId: x.victima.id, ...PEDIDO, hasta: "2031-02-01" }),
      esperado: { ok: false, error: copy.miLegajo.errors.revisarCampos, fieldErrors: { hasta: liErrors.fechasInvalidas } },
    },
    despues: licenciasSinCambios,
  },
  [`${AL}prepararComprobanteAdmin`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => licenciasAdmin.prepararComprobanteAdmin(subidaAjena()),
    ajeno: {
      llamar: () => licenciasAdmin.prepararComprobanteAdmin({ ...subidaAjena(), licenciaId: randomUUID() }),
      esperado: fallo(laErrors.noEncontrada),
    },
    invalido: {
      llamar: () => licenciasAdmin.prepararComprobanteAdmin({ ...subidaAjena(), sizeBytes: 0 }),
      esperado: fallo(copy.documentos.validation.fileEmpty),
    },
    despues: licenciasSinCambios,
  },
  [`${AL}registrarComprobanteAdmin`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => licenciasAdmin.registrarComprobanteAdmin({ licenciaId: licenciaAjena.id, path: licenciaAjena.path }),
    ajeno: {
      llamar: (x) => licenciasAdmin.registrarComprobanteAdmin({ licenciaId: licenciaAjena.id, path: `${x.victima.id}/${licenciaAjena.id}/${randomUUID()}.pdf` }),
      esperado: fallo(liErrors.subirFallo),
    },
    invalido: {
      llamar: () => licenciasAdmin.registrarComprobanteAdmin({ licenciaId: licenciaAjena.id, path: "../otro" }),
      esperado: fallo(liErrors.subirFallo),
    },
    despues: licenciasSinCambios,
  },
  [`${AL}descartarComprobanteAdmin`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => licenciasAdmin.descartarComprobanteAdmin({ path: licenciaAjena.path }),
    ajeno: {
      llamar: (x) => licenciasAdmin.descartarComprobanteAdmin({ path: `${x.propio.id}/${licenciaAjena.id}/${randomUUID()}.pdf` }),
      esperado: fallo(liErrors.subirFallo),
    },
    invalido: { llamar: () => licenciasAdmin.descartarComprobanteAdmin({ path: "" }), esperado: fallo(liErrors.subirFallo) },
    despues: licenciasSinCambios,
  },
  [`${AL}verComprobanteAdmin`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => licenciasAdmin.verComprobanteAdmin({ licenciaId: licenciaAjena.id, comprobanteId: licenciaAjena.comprobanteId }),
    ajeno: {
      llamar: () => licenciasAdmin.verComprobanteAdmin({ licenciaId: randomUUID(), comprobanteId: licenciaAjena.comprobanteId }),
      esperado: fallo(liErrors.verFallo),
    },
    invalido: {
      llamar: () => licenciasAdmin.verComprobanteAdmin({ licenciaId: licenciaAjena.id, comprobanteId: "x" }),
      esperado: fallo(liErrors.verFallo),
    },
    despues: licenciasSinCambios,
  },
  [`${NO}contarNotificacionesSinLeer`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => notificaciones.contarNotificacionesSinLeer(),
    invalido: { llamar: () => notificaciones.contarNotificacionesSinLeer({}), esperado: fallo(copyNotificaciones.cargaFallo) },
    noAplica: { rol: PROPIAS, ajeno: "takes no id" },
    despues: notificacionSinCambios,
  },

  // /mis-licencias (F3-04)
  [`${ML}pedirLicencia`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => misLicencias.pedirLicencia(PEDIDO),
    invalido: {
      llamar: () => misLicencias.pedirLicencia({ ...PEDIDO, hasta: "2031-02-01" }),
      esperado: { ok: false, error: copy.miLegajo.errors.revisarCampos, fieldErrors: { hasta: liErrors.fechasInvalidas } },
    },
    noAplica: { rol: PROPIAS_LICENCIAS, ajeno: "takes no id: it asks for the caller, from the session" },
    despues: licenciasSinCambios,
  },
  [`${ML}prepararComprobanteLicencia`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => misLicencias.prepararComprobanteLicencia(subidaAjena()),
    ajeno: { llamar: () => misLicencias.prepararComprobanteLicencia(subidaAjena()), esperado: fallo(liErrors.noEncontrada) },
    invalido: {
      llamar: () => misLicencias.prepararComprobanteLicencia({ ...subidaAjena(), sizeBytes: 0 }),
      esperado: fallo(copy.documentos.validation.fileEmpty),
    },
    noAplica: { rol: PROPIAS_LICENCIAS },
    despues: licenciasSinCambios,
  },
  [`${ML}registrarComprobanteLicencia`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => misLicencias.registrarComprobanteLicencia({ licenciaId: licenciaAjena.id, path: licenciaAjena.path }),
    ajeno: {
      llamar: () => misLicencias.registrarComprobanteLicencia({ licenciaId: licenciaAjena.id, path: licenciaAjena.path }),
      esperado: fallo(liErrors.subirFallo),
    },
    invalido: {
      llamar: () => misLicencias.registrarComprobanteLicencia({ licenciaId: licenciaAjena.id, path: "../otro" }),
      esperado: fallo(liErrors.subirFallo),
    },
    noAplica: { rol: PROPIAS_LICENCIAS },
    despues: licenciasSinCambios,
  },
  [`${ML}descartarComprobanteLicencia`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => misLicencias.descartarComprobanteLicencia({ path: licenciaAjena.path }),
    ajeno: { llamar: () => misLicencias.descartarComprobanteLicencia({ path: licenciaAjena.path }), esperado: fallo(liErrors.subirFallo) },
    invalido: { llamar: () => misLicencias.descartarComprobanteLicencia({ path: "" }), esperado: fallo(liErrors.subirFallo) },
    noAplica: { rol: PROPIAS_LICENCIAS },
    despues: licenciasSinCambios,
  },
  [`${ML}cancelarLicencia`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => misLicencias.cancelarLicencia({ licenciaId: licenciaAjena.id }),
    ajeno: { llamar: () => misLicencias.cancelarLicencia({ licenciaId: licenciaAjena.id }), esperado: fallo(liErrors.noEncontrada) },
    invalido: { llamar: () => misLicencias.cancelarLicencia({ licenciaId: "no-es-uuid" }), esperado: fallo(liErrors.cancelarFallo) },
    noAplica: { rol: PROPIAS_LICENCIAS },
    despues: licenciasSinCambios,
  },
  [`${ML}verComprobanteLicencia`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => misLicencias.verComprobanteLicencia({ comprobanteId: licenciaAjena.comprobanteId }),
    ajeno: { llamar: () => misLicencias.verComprobanteLicencia({ comprobanteId: licenciaAjena.comprobanteId }), esperado: fallo(liErrors.verFallo) },
    invalido: { llamar: () => misLicencias.verComprobanteLicencia({ comprobanteId: "x" }), esperado: fallo(liErrors.verFallo) },
    noAplica: { rol: PROPIAS_LICENCIAS },
    despues: licenciasSinCambios,
  },

  // /mi-legajo
  [`${M}enviarSolicitud`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => miLegajo.enviarSolicitud({ grupo: "D", valores: GRUPO_D }),
    rol: { quien: "admin", esperado: fallo(copy.miLegajo.errors.soloEmpleados) },
    invalido: { llamar: () => miLegajo.enviarSolicitud({ grupo: "Z", valores: {} }), esperado: fallo(apErrors.guardarFallo) },
    noAplica: { ajeno: SIN_ID },
  },
  [`${M}cancelarSolicitud`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: (x) => miLegajo.cancelarSolicitud({ solicitudId: x.propio.solicitudId }),
    ajeno: { llamar: (x) => miLegajo.cancelarSolicitud({ solicitudId: x.victima.solicitudId }), esperado: fallo(apErrors.noPendiente) },
    invalido: { llamar: () => miLegajo.cancelarSolicitud({ solicitudId: "no-es-uuid" }), esperado: fallo(apErrors.guardarFallo) },
    noAplica: { rol: "any active role may cancel their own request" },
  },
  [`${M}actualizarLegajoPropio`]: {
    clase: "admin",
    rechazo: soloAdmin,
    llamar: () => miLegajo.actualizarLegajoPropio({ grupo: "D", valores: GRUPO_D }),
    invalido: { llamar: () => miLegajo.actualizarLegajoPropio({ grupo: "Z", valores: {} }), esperado: fallo(apErrors.guardarFallo) },
    noAplica: { ajeno: SIN_ID },
  },
  [`${M}prepararSubidaDocumento`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => miLegajo.prepararSubidaDocumento(SUBIDA),
    invalido: { llamar: () => miLegajo.prepararSubidaDocumento({}), esperado: fallo(docErrors.subirFallo) },
    noAplica: { rol: "any active role uploads to their own folder", ajeno: SIN_ID },
  },
  [`${M}registrarDocumento`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: (x) => miLegajo.registrarDocumento({ tipo: "licencia_conducir", path: x.propio.huerfanoPath, fileName: "a.pdf" }),
    ajeno: {
      llamar: (x) => miLegajo.registrarDocumento({ tipo: "licencia_conducir", path: x.victima.huerfanoPath, fileName: "a.pdf" }),
      esperado: fallo(docErrors.subirFallo),
    },
    invalido: { llamar: () => miLegajo.registrarDocumento({}), esperado: fallo(docErrors.subirFallo) },
    noAplica: { rol: "any active role registers in their own folder" },
  },
  [`${M}descartarSubida`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: (x) => miLegajo.descartarSubida({ path: x.propio.huerfanoPath }),
    ajeno: { llamar: (x) => miLegajo.descartarSubida({ path: x.victima.huerfanoPath }), esperado: fallo(docErrors.subirFallo) },
    invalido: { llamar: () => miLegajo.descartarSubida({}), esperado: fallo(docErrors.subirFallo) },
    noAplica: { rol: "any active role discards in their own folder" },
  },
  [`${M}eliminarDocumentoPendiente`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: (x) => miLegajo.eliminarDocumentoPendiente({ documentoId: x.propio.docPendienteId }),
    ajeno: {
      llamar: (x) => miLegajo.eliminarDocumentoPendiente({ documentoId: x.victima.docPendienteId }),
      esperado: fallo(docErrors.eliminarFallo),
    },
    invalido: { llamar: () => miLegajo.eliminarDocumentoPendiente({ documentoId: "x" }), esperado: fallo(docErrors.eliminarFallo) },
    noAplica: { rol: "any active role deletes their own pending upload" },
  },
  [`${M}obtenerUrlDocumento`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: (x) => miLegajo.obtenerUrlDocumento({ documentoId: x.propio.docPendienteId }),
    ajeno: {
      llamar: (x) => miLegajo.obtenerUrlDocumento({ documentoId: x.victima.docPendienteId }),
      esperado: fallo(copy.documentos.errors.downloadFailed),
    },
    invalido: { llamar: () => miLegajo.obtenerUrlDocumento({ documentoId: "x" }), esperado: fallo(copy.documentos.errors.downloadFailed) },
    noAplica: { rol: "any active role downloads their own documents" },
  },

  // /aprobaciones
  [`${A}aprobarSolicitud`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => aprobaciones.aprobarSolicitud({ solicitudId: x.victima.solicitudId }),
    ajeno: { llamar: (x) => aprobaciones.aprobarSolicitud({ solicitudId: x.propio.solicitudId }), esperado: fallo(apErrors.cuentaPropia) },
    invalido: { llamar: () => aprobaciones.aprobarSolicitud({ solicitudId: "x" }), esperado: fallo(apErrors.guardarFallo) },
  },
  [`${A}rechazarSolicitud`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => aprobaciones.rechazarSolicitud({ solicitudId: x.victima.solicitudId, motivo: "Intento" }),
    ajeno: {
      llamar: (x) => aprobaciones.rechazarSolicitud({ solicitudId: x.propio.solicitudId, motivo: "Intento" }),
      esperado: fallo(apErrors.cuentaPropia),
    },
    invalido: { llamar: () => aprobaciones.rechazarSolicitud({ solicitudId: "x", motivo: "Motivo" }), esperado: fallo(apErrors.guardarFallo) },
  },
  [`${A}aprobarDocumento`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => aprobaciones.aprobarDocumento({ documentoId: x.victima.docPendienteId }),
    ajeno: { llamar: (x) => aprobaciones.aprobarDocumento({ documentoId: x.propio.docPendienteId }), esperado: fallo(apErrors.cuentaPropia) },
    invalido: { llamar: () => aprobaciones.aprobarDocumento({ documentoId: "x" }), esperado: fallo(apErrors.guardarFallo) },
  },
  [`${A}rechazarDocumento`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => aprobaciones.rechazarDocumento({ documentoId: x.victima.docPendienteId, motivo: "Intento" }),
    ajeno: {
      llamar: (x) => aprobaciones.rechazarDocumento({ documentoId: x.propio.docPendienteId, motivo: "Intento" }),
      esperado: fallo(apErrors.cuentaPropia),
    },
    invalido: { llamar: () => aprobaciones.rechazarDocumento({ documentoId: "x", motivo: "Motivo" }), esperado: fallo(apErrors.guardarFallo) },
  },
  [`${A}descargarDocumentoBandeja`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => aprobaciones.descargarDocumentoBandeja({ documentoId: x.victima.docAprobadoId }),
    invalido: {
      llamar: () => aprobaciones.descargarDocumentoBandeja({ documentoId: "x" }),
      esperado: fallo(copy.documentos.errors.downloadFailed),
    },
    noAplica: { ajeno: GLOBAL },
  },
  [`${A}contarPendientesCampana`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => aprobaciones.contarPendientesCampana(),
    noAplica: { ajeno: "takes no id", invalido: "takes no input" },
  },

  // /legajos
  [`${L}actualizarGrupoLegajo`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => legajos.actualizarGrupoLegajo({ profileId: x.victima.id, grupo: "D", valores: GRUPO_D }),
    invalido: { llamar: () => legajos.actualizarGrupoLegajo({ profileId: "x", grupo: "D", valores: GRUPO_D }), esperado: fallo(apErrors.guardarFallo) },
    noAplica: { ajeno: GLOBAL },
  },
  [`${L}actualizarDatosLaborales`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => legajos.actualizarDatosLaborales({ profileId: x.victima.id, valores: LABORALES }),
    invalido: { llamar: () => legajos.actualizarDatosLaborales({ profileId: "x", valores: LABORALES }), esperado: fallo(apErrors.guardarFallo) },
    noAplica: { ajeno: GLOBAL },
  },
  [`${L}prepararSubidaAdmin`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => legajos.prepararSubidaAdmin({ profileId: x.victima.id, ...SUBIDA }),
    invalido: { llamar: () => legajos.prepararSubidaAdmin({ profileId: "x", ...SUBIDA }), esperado: fallo(docErrors.subirFallo) },
    noAplica: { ajeno: GLOBAL },
  },
  [`${L}registrarDocumentoAdmin`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) =>
      legajos.registrarDocumentoAdmin({ profileId: x.victima.id, tipo: "licencia_conducir", path: x.victima.huerfanoPath, fileName: "a.pdf" }),
    // A path in another employee's folder than the one named.
    ajeno: {
      llamar: (x) =>
        legajos.registrarDocumentoAdmin({ profileId: x.tercero, tipo: "licencia_conducir", path: x.victima.huerfanoPath, fileName: "a.pdf" }),
      esperado: fallo(docErrors.subirFallo),
    },
    invalido: { llamar: () => legajos.registrarDocumentoAdmin({ profileId: "x" }), esperado: fallo(docErrors.subirFallo) },
  },
  [`${L}descartarSubidaAdmin`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => legajos.descartarSubidaAdmin({ profileId: x.victima.id, path: x.victima.huerfanoPath }),
    ajeno: {
      llamar: (x) => legajos.descartarSubidaAdmin({ profileId: x.tercero, path: x.victima.huerfanoPath }),
      esperado: fallo(docErrors.subirFallo),
    },
    invalido: { llamar: () => legajos.descartarSubidaAdmin({ profileId: "x" }), esperado: fallo(docErrors.subirFallo) },
  },
  [`${L}eliminarDocumentoAdmin`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => legajos.eliminarDocumentoAdmin({ profileId: x.victima.id, documentoId: x.victima.docAprobadoId }),
    // A document of another employee than the one named.
    ajeno: {
      llamar: (x) => legajos.eliminarDocumentoAdmin({ profileId: x.tercero, documentoId: x.victima.docAprobadoId }),
      esperado: fallo(docErrors.eliminarFallo),
    },
    invalido: { llamar: () => legajos.eliminarDocumentoAdmin({ profileId: "x" }), esperado: fallo(docErrors.eliminarFallo) },
  },
  // A refused export returns no file and logs nothing (instantanea covers
  // the export log); an unknown field key is refused, never dropped.
  [`${L}exportarLegajos`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => legajos.exportarLegajos(EXPORTACION),
    invalido: {
      llamar: () => legajos.exportarLegajos({ ...EXPORTACION, seleccion: { campos: ["nombres", "password"], hijos: false } }),
      esperado: fallo(copy.exportacion.errors.seleccion),
    },
    noAplica: { ajeno: "takes no id: it exports the list an active Admin reaches by design" },
  },
  [`${L}obtenerUrlDocumentoAdmin`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => legajos.obtenerUrlDocumentoAdmin({ profileId: x.victima.id, documentoId: x.victima.docAprobadoId }),
    ajeno: {
      llamar: (x) => legajos.obtenerUrlDocumentoAdmin({ profileId: x.tercero, documentoId: x.victima.docAprobadoId }),
      esperado: fallo(copy.documentos.errors.downloadFailed),
    },
    invalido: {
      llamar: () => legajos.obtenerUrlDocumentoAdmin({ profileId: "x" }),
      esperado: fallo(copy.documentos.errors.downloadFailed),
    },
  },

  // /recibos (F2-04)
  [`${R}crearPeriodoRecibos`]: {
    clase: "admin",
    rechazo: noAutorizado,
    // CR-8: a past month (a future one is refused before the database).
    llamar: () => recibos.crearPeriodoRecibos({ anio: 2000, mes: 1 }),
    invalido: { llamar: () => recibos.crearPeriodoRecibos({ anio: 1999, mes: 13 }), esperado: fallo(recErrors.accionFallo) },
    noAplica: { ajeno: PERIODOS },
    despues: recibosSinCambios,
  },
  [`${R}publicarPeriodoRecibos`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => recibos.publicarPeriodoRecibos({ periodoId: periodoFrontera }),
    invalido: { llamar: () => recibos.publicarPeriodoRecibos({ periodoId: "x" }), esperado: fallo(recErrors.accionFallo) },
    noAplica: { ajeno: PERIODOS },
    despues: recibosSinCambios,
  },
  [`${R}cerrarPeriodoRecibos`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => recibos.cerrarPeriodoRecibos({ periodoId: periodoFrontera }),
    invalido: { llamar: () => recibos.cerrarPeriodoRecibos({ periodoId: "x" }), esperado: fallo(recErrors.accionFallo) },
    noAplica: { ajeno: PERIODOS },
    despues: recibosSinCambios,
  },
  [`${R}reabrirPeriodoRecibos`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => recibos.reabrirPeriodoRecibos({ periodoId: periodoFrontera }),
    invalido: { llamar: () => recibos.reabrirPeriodoRecibos({ periodoId: "x" }), esperado: fallo(recErrors.accionFallo) },
    noAplica: { ajeno: PERIODOS },
    despues: recibosSinCambios,
  },
  [`${R}prepararSubidaRecibo`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => recibos.prepararSubidaRecibo({ periodoId: periodoFrontera, empleadoId: x.victima.id, tipo: "sueldo", tamano: 1024, tipoArchivo: "application/pdf" }),
    // CR-8: an active Admin receives receipts too; a deactivated account does not.
    ajeno: {
      llamar: (x) => recibos.prepararSubidaRecibo({ periodoId: periodoFrontera, empleadoId: x.desactivado, tipo: "sueldo", tamano: 1024, tipoArchivo: "application/pdf" }),
      esperado: fallo(recErrors.empleadoNoElegible),
    },
    invalido: {
      llamar: (x) => recibos.prepararSubidaRecibo({ periodoId: "x", empleadoId: x.victima.id, tipo: "sueldo", tamano: 1024, tipoArchivo: "application/pdf" }),
      esperado: fallo(recErrors.subidaFallo),
    },
    despues: recibosSinCambios,
  },
  [`${R}registrarRecibo`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => recibos.registrarRecibo({ periodoId: periodoFrontera, empleadoId: x.victima.id, tipo: "sueldo", path: rutaFrontera(x.victima.id) }),
    // Another employee's path for this employee: refused before any read of the object.
    ajeno: {
      llamar: (x) => recibos.registrarRecibo({ periodoId: periodoFrontera, empleadoId: x.victima.id, tipo: "sueldo", path: rutaFrontera(x.tercero) }),
      esperado: fallo(recErrors.registroFallo),
    },
    invalido: {
      llamar: (x) =>
        recibos.registrarRecibo({ periodoId: periodoFrontera, empleadoId: x.victima.id, tipo: "sueldo", path: rutaFrontera(x.victima.id), confirmarDni: "otro" }),
      esperado: fallo(recErrors.registroFallo),
    },
    despues: recibosSinCambios,
  },
  [`${R}descartarSubidaRecibo`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => recibos.descartarSubidaRecibo({ periodoId: periodoFrontera, empleadoId: x.victima.id, path: rutaFrontera(x.victima.id) }),
    ajeno: {
      llamar: (x) => recibos.descartarSubidaRecibo({ periodoId: periodoFrontera, empleadoId: x.victima.id, path: rutaFrontera(x.tercero) }),
      esperado: fallo(recErrors.accionFallo),
    },
    invalido: {
      llamar: (x) => recibos.descartarSubidaRecibo({ periodoId: periodoFrontera, empleadoId: x.victima.id, path: "../x.pdf" }),
      esperado: fallo(recErrors.accionFallo),
    },
    despues: recibosSinCambios,
  },
  // CR-8 (D2): Quitar. The victim's unsigned receipt in a published period
  // is a valid target, called only in the refused states; an Admin reaches
  // every receipt by design.
  // Configuración → Recibos de sueldo (CR-10).
  ["app/(app)/configuracion/recibos/actions.ts#cambiarInclusionRecibos"]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => inclusion.cambiarInclusionRecibos({ cuentaId: x.victima.id, incluir: false }),
    invalido: {
      llamar: (x) => inclusion.cambiarInclusionRecibos({ cuentaId: x.victima.id, incluir: "no" }),
      esperado: fallo(copyRecibos.inclusion.errors.cambioFallo),
    },
    noAplica: { ajeno: GLOBAL },
    despues: async (x) => {
      const service = serviceClient();
      expect((await service.from("recibo_exclusiones").select("cuenta_id").eq("cuenta_id", x.victima.id)).data).toEqual([]);
      expect((await service.from("recibo_exclusiones_historial").select("id").eq("cuenta_id", x.victima.id)).data).toEqual([]);
    },
  },
  [`${R}quitarRecibo`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => recibos.quitarRecibo({ reciboId: reciboVictima.id }),
    invalido: { llamar: () => recibos.quitarRecibo({ reciboId: "x" }), esperado: fallo(recErrors.quitarFallo) },
    noAplica: { ajeno: GLOBAL },
    despues: async () => {
      await recibosSinCambios();
      await misRecibosSinCambios();
      const service = serviceClient();
      expect((await service.from("recibo_quitados").select("id").eq("periodo_id", reciboVictima.periodoId)).data).toEqual([]);
      expect((await service.from("recibos").select("id").eq("id", reciboVictima.id)).data).toEqual([{ id: reciboVictima.id }]);
    },
  },
  [`${R}obtenerUrlReciboAdmin`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => recibos.obtenerUrlReciboAdmin({ reciboId: randomUUID() }),
    invalido: { llamar: () => recibos.obtenerUrlReciboAdmin({ reciboId: "x" }), esperado: fallo(recErrors.verFallo) },
    noAplica: { ajeno: GLOBAL },
  },

  // /recibos/estado (F2-06): read only; an Admin reads every receipt,
  // replaced file and signature by design.
  [`${RE}obtenerUrlArchivoReciboAdmin`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => estadoFirmas.obtenerUrlArchivoReciboAdmin({ origen: "actual", id: randomUUID(), modo: "ver" }),
    invalido: {
      llamar: () => estadoFirmas.obtenerUrlArchivoReciboAdmin({ origen: "actual", id: "x", modo: "ver" }),
      esperado: fallo(copyRecibos.estado.errors.verFallo),
    },
    noAplica: { ajeno: GLOBAL },
  },
  [`${RE}obtenerUrlFirmaAdmin`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => estadoFirmas.obtenerUrlFirmaAdmin({ firmaId: randomUUID() }),
    invalido: {
      llamar: () => estadoFirmas.obtenerUrlFirmaAdmin({ firmaId: "x" }),
      esperado: fallo(copyRecibos.estado.errors.firmaFallo),
    },
    noAplica: { ajeno: "an Admin sees every employee's registered signatures by design (PRD Fase 2 §2)" },
  },

  // /mis-recibos (F2-05). CR-8 (D4): any active account, Empleado or Admin,
  // acting only as the owner (an Admin on another account's data:
  // recibos-aislamiento.test.ts and recibos-cr8.test.ts).
  [`${M2}prepararSubidaFirma`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => misRecibos.prepararSubidaFirma({ tamano: 2048, tipo: "image/png" }),
    invalido: { llamar: () => misRecibos.prepararSubidaFirma({ tamano: 2048, tipo: "image/png", empleadoId: randomUUID() }), esperado: fallo(misErrors.firmaFallo) },
    noAplica: { ajeno: SIN_ID, rol: OWNER },
    despues: misRecibosSinCambios,
  },
  [`${M2}registrarFirma`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    noAplica: { rol: OWNER },
    llamar: (x) => misRecibos.registrarFirma({ path: firmaFrontera(x.propio.id) }),
    ajeno: { llamar: (x) => misRecibos.registrarFirma({ path: firmaFrontera(x.victima.id) }), esperado: fallo(misErrors.firmaFallo) },
    invalido: { llamar: () => misRecibos.registrarFirma({ path: "../x.png" }), esperado: fallo(misErrors.firmaFallo) },
    despues: misRecibosSinCambios,
  },
  [`${M2}descartarSubidaFirma`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    noAplica: { rol: OWNER },
    llamar: (x) => misRecibos.descartarSubidaFirma({ path: firmaFrontera(x.propio.id) }),
    ajeno: { llamar: (x) => misRecibos.descartarSubidaFirma({ path: firmaFrontera(x.victima.id) }), esperado: fallo(misErrors.accionFallo) },
    invalido: { llamar: () => misRecibos.descartarSubidaFirma({ path: 5 }), esperado: fallo(misErrors.accionFallo) },
    despues: misRecibosSinCambios,
  },
  [`${M2}obtenerUrlRecibo`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    noAplica: { rol: OWNER },
    llamar: () => misRecibos.obtenerUrlRecibo({ reciboId: reciboVictima.id, modo: "ver" }),
    ajeno: { llamar: () => misRecibos.obtenerUrlRecibo({ reciboId: reciboVictima.id, modo: "ver" }), esperado: fallo(misErrors.noEncontrado) },
    invalido: { llamar: () => misRecibos.obtenerUrlRecibo({ reciboId: reciboVictima.id, modo: "imprimir" }), esperado: fallo(misErrors.verFallo) },
    despues: misRecibosSinCambios,
  },
  [`${M2}obtenerUrlMiFirma`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => misRecibos.obtenerUrlMiFirma({}),
    invalido: { llamar: () => misRecibos.obtenerUrlMiFirma({ version: 0 }), esperado: fallo(misErrors.accionFallo) },
    noAplica: { ajeno: SIN_ID, rol: OWNER },
    despues: misRecibosSinCambios,
  },
  [`${M2}firmarRecibo`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    noAplica: { rol: OWNER },
    llamar: () => misRecibos.firmarRecibo({ reciboId: reciboVictima.id }),
    ajeno: { llamar: () => misRecibos.firmarRecibo({ reciboId: reciboVictima.id }), esperado: fallo(misErrors.noEncontrado) },
    invalido: { llamar: () => misRecibos.firmarRecibo({ reciboId: "x" }), esperado: fallo(misErrors.firmarFallo) },
    despues: misRecibosSinCambios,
  },

  // /usuarios
  [`${U}crearUsuarioAction`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => {
      emailIntento = uniqueEmail("frontera-alta-intento");
      return usuarios.crearUsuarioAction({ email: emailIntento, rol: "admin", passwordTemporal: TEMPORAL });
    },
    invalido: { llamar: () => usuarios.crearUsuarioAction({}), esperado: fallo(cuentaErrors.accionFallo) },
    noAplica: { ajeno: "creates a new account; there is no existing id" },
    despues: async () => {
      const { data } = await serviceClient().auth.admin.listUsers({ perPage: 1000 });
      expect(data.users.map((user) => user.email)).not.toContain(emailIntento);
    },
  },
  [`${U}restablecerPasswordAction`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => usuarios.restablecerPasswordAction({ profileId: x.victima.id, passwordTemporal: TEMPORAL }),
    ajeno: {
      llamar: (x) => usuarios.restablecerPasswordAction({ profileId: x.propio.id, passwordTemporal: TEMPORAL }),
      esperado: fallo(cuentaErrors.cuentaPropia),
    },
    invalido: { llamar: () => usuarios.restablecerPasswordAction({}), esperado: fallo(cuentaErrors.accionFallo) },
    // The password did not change.
    despues: async (x) => {
      await nuevaSesion(x.victima.email);
    },
  },
  [`${U}desactivarCuentaAction`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => usuarios.desactivarCuentaAction({ profileId: x.victima.id, motivo: "Intento" }),
    ajeno: {
      llamar: (x) => usuarios.desactivarCuentaAction({ profileId: x.propio.id, motivo: "Intento" }),
      esperado: fallo(cuentaErrors.cuentaPropia),
    },
    invalido: { llamar: () => usuarios.desactivarCuentaAction({}), esperado: fallo(cuentaErrors.accionFallo) },
  },
  [`${U}reactivarCuentaAction`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => usuarios.reactivarCuentaAction({ profileId: x.desactivado }),
    invalido: { llamar: () => usuarios.reactivarCuentaAction({}), esperado: fallo(cuentaErrors.accionFallo) },
    noAplica: { ajeno: "the caller's own account is active: nothing to reactivate" },
  },
  [`${U}purgarCuentaAction`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: (x) => usuarios.purgarCuentaAction({ profileId: x.victima.id, emailConfirmacion: x.victima.email }),
    ajeno: {
      llamar: (x) => usuarios.purgarCuentaAction({ profileId: x.propio.id, emailConfirmacion: x.propio.email }),
      esperado: fallo(cuentaErrors.cuentaPropia),
    },
    invalido: { llamar: () => usuarios.purgarCuentaAction({}), esperado: fallo(cuentaErrors.accionFallo) },
  },

  // /configuracion
  [`${C}agregarItem`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => configuracion.agregarItem({ lista: "tarea", nombre: `${MARCA_CATALOGO} intento` }),
    invalido: { llamar: () => configuracion.agregarItem({ lista: "otra", nombre: "Intento" }), esperado: fallo(configErrors.accionFallo) },
    noAplica: { ajeno: CATALOGO },
    despues: catalogoSinCambios,
  },
  [`${C}renombrarItem`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => configuracion.renombrarItem({ ...itemFrontera, nombre: `${MARCA_CATALOGO} cambiado` }),
    invalido: { llamar: () => configuracion.renombrarItem({ id: "x", version: 1, nombre: "Intento" }), esperado: fallo(configErrors.accionFallo) },
    noAplica: { ajeno: CATALOGO },
    despues: catalogoSinCambios,
  },
  [`${C}desactivarItem`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => configuracion.desactivarItem(itemFrontera),
    invalido: { llamar: () => configuracion.desactivarItem({ id: "x", version: 1 }), esperado: fallo(configErrors.accionFallo) },
    noAplica: { ajeno: CATALOGO },
    despues: catalogoSinCambios,
  },
  [`${C}reactivarItem`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => configuracion.reactivarItem(itemFrontera),
    invalido: { llamar: () => configuracion.reactivarItem({ id: "x", version: 0 }), esperado: fallo(configErrors.accionFallo) },
    noAplica: { ajeno: CATALOGO },
    despues: catalogoSinCambios,
  },
  [`${C}moverItem`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => configuracion.moverItem({ ...itemFrontera, direccion: "arriba" }),
    invalido: { llamar: () => configuracion.moverItem({ ...itemFrontera, direccion: "costado" }), esperado: fallo(configErrors.accionFallo) },
    noAplica: { ajeno: CATALOGO },
    despues: catalogoSinCambios,
  },
  [`${C}eliminarItem`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => configuracion.eliminarItem(itemFrontera),
    invalido: { llamar: () => configuracion.eliminarItem({ id: "x" }), esperado: fallo(configErrors.accionFallo) },
    noAplica: { ajeno: CATALOGO },
    despues: catalogoSinCambios,
  },
  // CR-5: a Puesto's Sucursal por defecto.
  [`${C}asignarSucursalDefecto`]: {
    clase: "admin",
    rechazo: noAutorizado,
    llamar: () => configuracion.asignarSucursalDefecto({ ...itemFrontera, sucursalId: null }),
    invalido: {
      llamar: () => configuracion.asignarSucursalDefecto({ ...itemFrontera, sucursalId: "no-es-uuid" }),
      esperado: fallo(configErrors.accionFallo),
    },
    noAplica: { ajeno: CATALOGO },
    despues: catalogoSinCambios,
  },

  // The bell (F3-02): the caller's own notifications, any active role.
  [`${NO}marcarNotificacionLeida`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => notificaciones.marcarNotificacionLeida({ id: notificacionAjena }),
    // An Admin gets no more than an Empleado: another account's is not found.
    rol: { quien: "admin", esperado: fallo(noErrors.noEncontrada) },
    ajeno: {
      llamar: async () => {
        const resultado = await notificaciones.marcarNotificacionLeida({ id: notificacionAjena });
        await notificacionSinCambios();
        return resultado;
      },
      esperado: fallo(noErrors.noEncontrada),
    },
    invalido: { llamar: () => notificaciones.marcarNotificacionLeida({ id: "x" }), esperado: fallo(noErrors.marcarFallo) },
    despues: notificacionSinCambios,
  },
  [`${NO}marcarTodasNotificacionesLeidas`]: {
    clase: "empleado",
    rechazo: noAutorizado,
    llamar: () => notificaciones.marcarTodasNotificacionesLeidas({}),
    invalido: {
      llamar: () => notificaciones.marcarTodasNotificacionesLeidas({ destinatario: notificacionAjena }),
      esperado: fallo(noErrors.marcarFallo),
    },
    noAplica: { rol: PROPIAS, ajeno: "takes no id: it acts on the caller's own notifications, from the session" },
    despues: notificacionSinCambios,
  },

  // Session and the intentional exceptions (their own describe blocks).
  [`${S}mantenerSesion`]: { clase: "sesion", llamar: () => auth.mantenerSesion() },
  [`${S}login`]: { clase: "publica", llamar: () => auth.login(null, form({})) },
  [`${S}logout`]: { clase: "cierre", llamar: () => auth.logout() },
  [`${S}cerrarSesionPorInactividad`]: { clase: "cierre", llamar: () => auth.cerrarSesionPorInactividad() },
  [`${S}cambiarPassword`]: { clase: "cambio-password", llamar: () => auth.cambiarPassword(null, form({})) },
};

describe("action boundary matrix (GAP-04)", () => {
  const service = serviceClient();
  let admin: TestUser;
  let empleado: TestUser;
  let victima: TestUser;
  let desactivado: ActorCapturado;
  let adminDesactivado: ActorCapturado;
  let forzado: ActorCapturado;
  let adminForzado: ActorCapturado;
  let notificado: TestUser;
  const semillas = new Map<string, Semilla>();
  const otros: string[] = [];
  let ids: string[] = [];

  beforeAll(async () => {
    admin = await createTestUser(service, "frontera-admin", "admin");
    empleado = await createTestUser(service, "frontera-empleado");
    victima = await createTestUser(service, "frontera-victima");
    desactivado = await crearDesactivado(service, admin, "frontera-desactivado");
    adminDesactivado = await crearDesactivado(service, admin, "frontera-admin-desactivado", "admin");
    forzado = await crearCambioForzado(service, admin, "frontera-forzado");
    adminForzado = await crearCambioForzado(service, admin, "frontera-admin-forzado", "admin");
    ids = [admin, empleado, victima, desactivado, adminDesactivado, forzado, adminForzado].map((user) => user.id);
    for (const user of [admin, empleado, victima, desactivado, adminDesactivado, forzado, adminForzado]) {
      semillas.set(user.id, await sembrar(service, user, admin.id));
    }
    const { data: item, error } = await service
      .from("catalogo_items")
      .insert({ lista: "tarea", nombre: MARCA_CATALOGO })
      .select("*")
      .single();
    if (error || !item) throw new Error(`catalog fixture failed: ${error?.message}`);
    itemFrontera = { id: item.id, version: item.version };
    itemFronteraAntes = item;
    // F2-04: the receipt period the /recibos actions are called on.
    creadoresFrontera = ids;
    const periodo = await nuevoPeriodo(service, admin.id, "borrador");
    periodoFrontera = periodo.id;
    periodoFronteraAntes = (await service.from("recibo_periodos").select("*").eq("id", periodo.id).single()).data;
    // F2-05: the victim's pending receipt in a published period.
    const publicado = await nuevoPeriodo(service, admin.id, "publicado");
    const reciboId = await nuevoRecibo(service, publicado.id, victima.id, admin.id);
    reciboVictima = { id: reciboId, periodoId: publicado.id };
    reciboVictimaAntes = (await service.from("recibos").select("*").eq("id", reciboId).single()).data;
    // F3-02: an account with one unread notification.
    notificado = await createTestUser(service, "frontera-notificado");
    const creada = await service.rpc("notificacion_crear", {
      p_destinatario: notificado.id,
      p_tipo: "comunicado_nuevo",
      p_entidad: randomUUID(),
    });
    if (creada.error) throw new Error(`notification fixture failed: ${creada.error.message}`);
    notificacionAjena = creada.data;
    // F3-04: an account with a pending leave and its proof.
    const licenciado = await createTestUser(service, "frontera-licenciado");
    const licencia = await service
      .from("licencias")
      .insert({ empleado_id: licenciado.id, tipo: "salud", desde: "2031-01-06", hasta: "2031-01-07" })
      .select("id")
      .single();
    if (licencia.error) throw new Error(`leave fixture failed: ${licencia.error.message}`);
    const path = `${licenciado.id}/${licencia.data.id}/${randomUUID()}.pdf`;
    const subido = await service.storage.from("licencias").upload(path, Buffer.from("%PDF-1.4 frontera"), { contentType: "application/pdf" });
    if (subido.error) throw new Error(`proof fixture failed: ${subido.error.message}`);
    const comprobante = await service
      .from("licencia_comprobantes")
      .insert({ licencia_id: licencia.data.id, archivo_path: path, subido_por: licenciado.id })
      .select("id")
      .single();
    if (comprobante.error) throw new Error(`proof row fixture failed: ${comprobante.error.message}`);
    licenciaAjena = { id: licencia.data.id, comprobanteId: comprobante.data.id, path };
    licenciaAjenaAntes = await fotoLicencia();
    // F3-08: an announcement with an attachment, of that same account.
    const comunicadoId = randomUUID();
    const comunicadoPath = `${comunicadoId}/${randomUUID()}.pdf`;
    const adjunto = await service.storage.from("comunicados").upload(comunicadoPath, Buffer.from("%PDF-1.4 frontera"), { contentType: "application/pdf" });
    if (adjunto.error) throw new Error(`attachment fixture failed: ${adjunto.error.message}`);
    const comunicado = await service
      .from("comunicados")
      .insert({ id: comunicadoId, titulo: "Frontera", cuerpo: "Frontera", audiencia: "personas", publicado_por: licenciado.id });
    if (comunicado.error) throw new Error(`announcement fixture failed: ${comunicado.error.message}`);
    const destinatario = await service.from("comunicado_destinatarios").insert({ comunicado_id: comunicadoId, profile_id: licenciado.id });
    if (destinatario.error) throw new Error(`recipient fixture failed: ${destinatario.error.message}`);
    const filaAdjunto = await service
      .from("comunicado_adjuntos")
      .insert({ comunicado_id: comunicadoId, archivo_path: comunicadoPath, nombre: "frontera.pdf", subido_por: licenciado.id })
      .select("id")
      .single();
    if (filaAdjunto.error) throw new Error(`attachment row fixture failed: ${filaAdjunto.error.message}`);
    comunicadoAjeno = { id: comunicadoId, adjuntoId: filaAdjunto.data.id, path: comunicadoPath, destinatario: licenciado.id };
    comunicadoAjenoAntes = await fotoComunicado();
  }, 120_000);

  afterAll(async () => {
    session.client = null;
    await service.from("catalogo_eventos").delete().like("item_nombre", `${MARCA_CATALOGO}%`);
    await service.from("catalogo_items").delete().like("nombre", `${MARCA_CATALOGO}%`);
    if (periodoFrontera) await service.from("recibo_periodos").delete().eq("id", periodoFrontera);
    if (reciboVictima.id) await borrarReciboYPeriodo(service, reciboVictima.id, reciboVictima.periodoId);
    // Only the purge removes an account's notifications (F3-02).
    if (notificado) {
      await admin.client.rpc("purgar_cuenta", { p_profile_id: notificado.id, p_email_confirmacion: notificado.email });
      otros.push(notificado.id);
    }
    await deleteTestUsers(service, [
      ...otros,
      empleado.id,
      victima.id,
      desactivado.id,
      forzado.id,
      adminDesactivado.id,
      adminForzado.id,
      admin.id,
    ]);
  });

  function contexto(user: TestUser): Contexto {
    return { propio: semillas.get(user.id)!, victima: semillas.get(victima.id)!, tercero: empleado.id, desactivado: desactivado.id };
  }

  // Calls as the given client and checks nothing any fixture account owns
  // changed, also when the action ends in a redirect (thrown).
  async function sinCambios(client: unknown, llamar: () => Promise<unknown>) {
    const antes = await instantanea(service, ids);
    session.client = client;
    let resultado: unknown;
    let lanzado: unknown = null;
    try {
      resultado = await llamar();
    } catch (error) {
      lanzado = error;
    }
    expect(await instantanea(service, ids)).toEqual(antes);
    if (lanzado) throw lanzado;
    return resultado;
  }

  it("covers exactly the inventory's actions (81), each with every applicable column or a reason", () => {
    const claves = inventarioAcciones()
      .map((accion) => accion.clave)
      .sort();
    expect(claves).toHaveLength(81);
    expect(Object.keys(CASOS).sort()).toEqual(claves);
    for (const [clave, caso] of Object.entries(CASOS)) {
      if (caso.clase !== "empleado" && caso.clase !== "admin") continue;
      expect(caso.rechazo, clave).toBeDefined();
      expect(Boolean(caso.ajeno) !== Boolean(caso.noAplica?.ajeno), `${clave}: ajeno`).toBe(true);
      expect(Boolean(caso.invalido) !== Boolean(caso.noAplica?.invalido), `${clave}: invalido`).toBe(true);
      if (caso.clase === "empleado") expect(Boolean(caso.rol) !== Boolean(caso.noAplica?.rol), `${clave}: rol`).toBe(true);
    }
  }, 60_000);

  for (const [clave, caso] of Object.entries(CASOS)) {
    if (caso.clase !== "empleado" && caso.clase !== "admin") continue;
    const esAdmin = caso.clase === "admin";

    describe(clave, () => {
      it("no session: refused, nothing changes", async () => {
        const resultado = await sinCambios(anonClient(), () => caso.llamar(contexto(victima)));
        expect(resultado).toEqual(caso.rechazo);
        await caso.despues?.(contexto(victima));
      });

      if (esAdmin) {
        it("an Empleado: refused, nothing changes", async () => {
          const resultado = await sinCambios(empleado.client, () => caso.llamar(contexto(empleado)));
          expect(resultado).toEqual(caso.rechazo);
          await caso.despues?.(contexto(empleado));
        });
      } else if (caso.rol) {
        const rol = caso.rol;
        it("an Admin: refused, nothing changes", async () => {
          const resultado = await sinCambios(admin.client, () => caso.llamar(contexto(admin)));
          expect(resultado).toEqual(rol.esperado);
        });
      }

      it("a deactivated account (session captured before): refused, nothing changes", async () => {
        const quien = esAdmin ? adminDesactivado : desactivado;
        const resultado = await sinCambios(quien.client, () => caso.llamar(contexto(quien)));
        expect(resultado).toEqual(caso.rechazo);
        await caso.despues?.(contexto(quien));
      });

      it("a pending forced password change: refused, nothing changes", async () => {
        const quien = esAdmin ? adminForzado : forzado;
        const resultado = await sinCambios(quien.client, () => caso.llamar(contexto(quien)));
        expect(resultado).toEqual(caso.rechazo);
        await caso.despues?.(contexto(quien));
      });

      if (caso.ajeno) {
        const ajeno = caso.ajeno;
        it(esAdmin ? "an own-account or mismatched id: refused, nothing changes" : "another employee's id: refused, nothing changes", async () => {
          const quien = esAdmin ? admin : empleado;
          const resultado = await sinCambios(quien.client, () => ajeno.llamar(contexto(quien)));
          expect(resultado).toEqual(ajeno.esperado);
        });
      }

      if (caso.invalido) {
        const invalido = caso.invalido;
        it("invalid input: a controlled error, nothing changes", async () => {
          const quien = esAdmin ? admin : empleado;
          const resultado = await sinCambios(quien.client, () => invalido.llamar(contexto(quien)));
          expect(resultado).toEqual(invalido.esperado);
        });
      }
    });
  }

  it("the other account's leave is exactly as it was after every call (F3-04)", licenciasSinCambios);
  it("the other account's announcement is exactly as it was after every call (F3-08)", comunicadosSinCambios);

  // CR-9: GET /recibos/descargar/[periodoId] ("Descargar todos"). Same
  // refused states as the Admin actions, answered as JSON with a status; a
  // refused call reads nothing and changes nothing. Not counted in the
  // inventory (81): it is a route handler, not a Server Action.
  describe("route handlers (CR-9): GET /recibos/descargar/[periodoId]", () => {
    async function pedir(periodoId: string): Promise<{ status: number; tipo: string | null; cuerpo: unknown }> {
      const respuesta = await descargarZip.GET(new Request(`http://localhost/recibos/descargar/${periodoId}`), {
        params: Promise.resolve({ periodoId }),
      });
      const tipo = respuesta.headers.get("content-type");
      return { status: respuesta.status, tipo, cuerpo: tipo?.includes("json") ? await respuesta.json() : null };
    }
    const negado = (status: number) => ({ status, tipo: expect.stringContaining("application/json"), cuerpo: { error: copy.cuentas.errors.noAutorizado } });
    const zipErrors = copyRecibos.descargarTodos.errors;

    it("no session: 401, nothing read or changed", async () => {
      expect(await sinCambios(anonClient(), () => pedir(reciboVictima.periodoId))).toEqual(negado(401));
    });

    it("an Empleado: 403, nothing read or changed", async () => {
      expect(await sinCambios(empleado.client, () => pedir(reciboVictima.periodoId))).toEqual(negado(403));
    });

    // Deactivation closes the account's sessions: the captured session is
    // no longer valid, so the guard answers as for no session (401).
    it("a deactivated Admin (session captured before): 401, nothing read or changed", async () => {
      expect(await sinCambios(adminDesactivado.client, () => pedir(reciboVictima.periodoId))).toEqual(negado(401));
    });

    it("an Admin with a pending forced password change: 403, nothing read or changed", async () => {
      expect(await sinCambios(adminForzado.client, () => pedir(reciboVictima.periodoId))).toEqual(negado(403));
    });

    it("an unknown period id: 404; a draft period: 409; nothing changes", async () => {
      expect(await sinCambios(admin.client, () => pedir(randomUUID()))).toMatchObject({ status: 404, cuerpo: { error: zipErrors.inexistente } });
      expect(await sinCambios(admin.client, () => pedir(periodoFrontera))).toMatchObject({ status: 409, cuerpo: { error: zipErrors.borrador } });
    });

    it("invalid input: 400 with a controlled error, nothing changes", async () => {
      for (const id of ["x", "", "../estado", `${randomUUID()}x`]) {
        expect(await sinCambios(admin.client, () => pedir(id)), id).toMatchObject({ status: 400, cuerpo: { error: zipErrors.invalido } });
      }
    });
  });

  describe(`${S}mantenerSesion`, () => {
    const terminada = (sesionTerminada: boolean) => ({ ok: false, error: copy.auth.errors.sesionInactividad, sesionTerminada });

    it("refuses no session, a deactivated account and a pending forced change; only the last keeps the session", async () => {
      expect(await sinCambios(anonClient(), () => auth.mantenerSesion())).toEqual(terminada(true));
      expect(await sinCambios(desactivado.client, () => auth.mantenerSesion())).toEqual(terminada(true));
      expect(await sinCambios(adminDesactivado.client, () => auth.mantenerSesion())).toEqual(terminada(true));
      expect(await sinCambios(forzado.client, () => auth.mantenerSesion())).toEqual(terminada(false));
      expect(await sinCambios(empleado.client, () => auth.mantenerSesion())).toEqual({ ok: true });
    });
  });

  // -------------------------------------------------------------------------
  // The four intentional exceptions.
  // -------------------------------------------------------------------------
  describe(`${S}login (public: it runs before there is a session)`, () => {
    const entrar = (email: string, password: string) => auth.login(null, form({ email, password }));

    it("signs in an active account and sends a pending forced change to its page", async () => {
      await expect(sinCambios(anonClient(), () => entrar(empleado.email, TEST_PASSWORD))).rejects.toThrow(`NEXT_REDIRECT:${HOME_PATH}`);
      await expect(sinCambios(anonClient(), () => entrar(forzado.email, TEST_PASSWORD))).rejects.toThrow(
        `NEXT_REDIRECT:${CAMBIAR_PASSWORD_PATH}`,
      );
    });

    it("refuses a deactivated account with its own message (reading only its own profile), and bad input generically", async () => {
      expect(await sinCambios(anonClient(), () => entrar(desactivado.email, TEST_PASSWORD))).toEqual(
        fallo(copy.auth.errors.cuentaInactiva),
      );
      expect(await sinCambios(anonClient(), () => entrar(empleado.email, "incorrecta-123"))).toEqual(
        fallo(copy.auth.errors.invalidCredentials),
      );
      expect(await sinCambios(anonClient(), () => auth.login(null, form({})))).toEqual(fallo(copy.auth.errors.invalidCredentials));
    });
  });

  describe(`${S}logout and ${S}cerrarSesionPorInactividad (sign-out paths: any session)`, () => {
    let salida: TestUser;
    let salidaForzada: ActorCapturado;

    beforeAll(async () => {
      salida = await createTestUser(service, "frontera-salida");
      salidaForzada = await crearCambioForzado(service, admin, "frontera-salida-forzada");
      otros.push(salida.id, salidaForzada.id);
    }, 60_000);

    it("logout ends the session and goes to the login page, in every state", async () => {
      const activa = await nuevaSesion(salida.email);
      const refresh = (await activa.auth.getSession()).data.session!.refresh_token;
      await expect(sinCambios(activa, () => auth.logout())).rejects.toThrow(`NEXT_REDIRECT:${LOGIN_PATH}`);
      expect(await sesionCerrada(refresh)).toBe(true);

      await expect(sinCambios(salidaForzada.client, () => auth.logout())).rejects.toThrow(`NEXT_REDIRECT:${LOGIN_PATH}`);
      await expect(sinCambios(desactivado.client, () => auth.logout())).rejects.toThrow(`NEXT_REDIRECT:${LOGIN_PATH}`);
      await expect(sinCambios(anonClient(), () => auth.logout())).rejects.toThrow(`NEXT_REDIRECT:${LOGIN_PATH}`);
    });

    it("cerrarSesionPorInactividad ends only this session and shows why, in every state", async () => {
      const esta = await nuevaSesion(salida.email);
      const otra = await nuevaSesion(salida.email);
      const refreshEsta = (await esta.auth.getSession()).data.session!.refresh_token;
      const refreshOtra = (await otra.auth.getSession()).data.session!.refresh_token;
      await expect(sinCambios(esta, () => auth.cerrarSesionPorInactividad())).rejects.toThrow(`NEXT_REDIRECT:${LOGIN_INACTIVIDAD}`);
      expect(await sesionCerrada(refreshEsta)).toBe(true);
      expect(await sesionCerrada(refreshOtra)).toBe(false);

      const forzada = await nuevaSesion(salidaForzada.email);
      await expect(sinCambios(forzada, () => auth.cerrarSesionPorInactividad())).rejects.toThrow(`NEXT_REDIRECT:${LOGIN_INACTIVIDAD}`);
      await expect(sinCambios(desactivado.client, () => auth.cerrarSesionPorInactividad())).rejects.toThrow(
        `NEXT_REDIRECT:${LOGIN_INACTIVIDAD}`,
      );
      await expect(sinCambios(anonClient(), () => auth.cerrarSesionPorInactividad())).rejects.toThrow(`NEXT_REDIRECT:${LOGIN_INACTIVIDAD}`);
    });
  });

  // The valid forced change itself is covered in cambio-forzado-acciones.test.ts.
  describe(`${S}cambiarPassword (allowed with a pending forced change)`, () => {
    const corta = () => auth.cambiarPassword(null, form({ actual: "x", password: "corta", confirmacion: "corta" }));

    it("refuses no session and a deactivated account, nothing changes", async () => {
      for (const client of [anonClient(), desactivado.client, adminDesactivado.client]) {
        expect(await sinCambios(client, corta)).toEqual(noAutorizado);
      }
    });

    it("lets a pending forced change and an active user through to validation (controlled error), nothing changes", async () => {
      for (const client of [forzado.client, adminForzado.client, empleado.client]) {
        expect(await sinCambios(client, corta)).toEqual(fallo(copy.password.errors.demasiadoCorta));
      }
    });
  });

  // -------------------------------------------------------------------------
  // The five Usuarios wrappers, behaviour (their refusals are in the matrix).
  // -------------------------------------------------------------------------
  describe("/usuarios wrappers, as an active Admin", () => {
    const perfil = async (id: string) =>
      (await service.from("profiles").select("estado_cuenta, debe_cambiar_password").eq("id", id).maybeSingle()).data;
    const puedeEntrar = async (email: string, password: string) =>
      (await anonClient().auth.signInWithPassword({ email, password })).error === null;

    it("crearUsuarioAction creates the account with a temporary password and the forced change", async () => {
      session.client = admin.client;
      const email = uniqueEmail("frontera-alta");
      const result = await usuarios.crearUsuarioAction({ email, rol: "empleado", passwordTemporal: TEMPORAL });
      expect(result).toEqual({ ok: true, data: { profileId: expect.any(String) } });
      const id = result.ok ? result.data!.profileId : "";
      otros.push(id);
      expect(await perfil(id)).toEqual({ estado_cuenta: "activa", debe_cambiar_password: true });
      const { data: eventos } = await service.from("cuenta_eventos").select("tipo, actor_id").eq("profile_id", id);
      expect(eventos).toEqual([{ tipo: "creacion", actor_id: admin.id }]);
      expect(await puedeEntrar(email, TEMPORAL)).toBe(true);
    });

    it("restablecerPasswordAction sets the temporary password and flags the change", async () => {
      const target = await createTestUser(service, "frontera-restablecer");
      otros.push(target.id);
      session.client = admin.client;
      expect(await usuarios.restablecerPasswordAction({ profileId: target.id, passwordTemporal: TEMPORAL })).toEqual({ ok: true });
      expect(await perfil(target.id)).toEqual({ estado_cuenta: "activa", debe_cambiar_password: true });
      expect(await puedeEntrar(target.email, TEMPORAL)).toBe(true);
      expect(await puedeEntrar(target.email, TEST_PASSWORD)).toBe(false);
    });

    it("desactivarCuentaAction and reactivarCuentaAction change the state and the ban", async () => {
      const target = await createTestUser(service, "frontera-baja");
      otros.push(target.id);
      session.client = admin.client;
      expect(await usuarios.desactivarCuentaAction({ profileId: target.id, motivo: "Prueba F1-11A" })).toEqual({ ok: true });
      expect((await perfil(target.id))?.estado_cuenta).toBe("inactiva");
      expect(await puedeEntrar(target.email, TEST_PASSWORD)).toBe(false);

      expect(await usuarios.reactivarCuentaAction({ profileId: target.id })).toEqual({ ok: true });
      expect((await perfil(target.id))?.estado_cuenta).toBe("activa");
      expect(await puedeEntrar(target.email, TEST_PASSWORD)).toBe(true);
    });

    it("purgarCuentaAction removes the account and returns only the outcome", async () => {
      const target = await createTestUser(service, "frontera-purga");
      session.client = admin.client;
      expect(await usuarios.purgarCuentaAction({ profileId: target.id, emailConfirmacion: target.email })).toEqual({ ok: true });
      expect(await perfil(target.id)).toBeNull();
      expect((await service.auth.admin.getUserById(target.id)).data.user).toBeNull();
    });
  });
});
