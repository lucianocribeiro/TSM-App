import { randomUUID } from "node:crypto";
import { DOCUMENTOS_BUCKET } from "@/lib/documentos/tipos";
import type { Database } from "@/lib/supabase/database.types";
import { fakePdf, rutaDocumento } from "./actores";
import type { TypedClient } from "./helpers";
import { escribirLaboral, laboralCompleto } from "./laborales";
import {
  borrarReciboYPeriodo,
  fakePng,
  FIRMAS_BUCKET,
  firmaMatriz,
  nuevoPeriodo,
  nuevoRecibo,
  nuevoReciboConArchivo,
  RECIBOS_BUCKET,
  reciboPermanente,
  rutaFirma,
  rutaRecibo,
  subir,
} from "./recibos";

// The access matrix (F1-11A, GAP-01 and GAP-02): every table and every
// bucket (legajo-docs; recibos and firmas, F2-03; licencias, F3-03; comunicados, F3-07), every actor, every operation (SELECT, INSERT, UPDATE,
// DELETE), with the exact expected outcome. Table-driven: a new table is one
// entry in TABLAS (the type requires an entry for every table in the
// generated types) with its expectation for every actor in ACTORES.
//
// Each cell runs on fresh target data owned by the cell's titular (set up
// with the service role and removed afterwards). A cell that is not allowed
// must also leave the titular's data exactly as it was.

export const OPS = ["select", "insert", "update", "delete"] as const;
export type Op = (typeof OPS)[number];

// Role actors (matriz-acceso.test.ts) and account-state actors
// (estado-cuenta-rls.test.ts). "-propio": on their own data; "-ajeno" and
// the Admin and anon: on another employee's data.
export const ACTORES_ROL = ["anon", "empleado-propio", "empleado-ajeno", "admin"] as const;
export const ACTORES_ESTADO = [
  "desactivado-propio",
  "admin-desactivado-ajeno",
  "admin-desactivado-propio",
  "cambio-forzado-propio",
] as const;
export type Actor = (typeof ACTORES_ROL)[number] | (typeof ACTORES_ESTADO)[number];

// permitido: the operation reached the target (rows returned or written).
// sin-filas: no error, but RLS let no row through; nothing was written.
// denegado: a permission error (42501: no privilege, or an RLS check failed);
//   for Storage writes, any refusal.
// error:<code>: another database error (the policy let it through).
export type Resultado = "permitido" | "sin-filas" | "denegado" | `error:${string}`;

export type Titular = { id: string; legajoId: string };
export type Llamante = { cliente: TypedClient; id: string | null };
type Objetivo = Record<string, string>;
type Operacion = (cliente: TypedClient, llamante: Llamante, titular: Titular, objetivo: Objetivo) => Promise<Resultado>;

export type EspecTabla = {
  preparar(service: TypedClient, titular: Titular): Promise<Objetivo>;
  estado(service: TypedClient, titular: Titular, objetivo: Objetivo): Promise<unknown>;
  ops: Record<Op, Operacion>;
  limpiar(service: TypedClient, titular: Titular, objetivo: Objetivo): Promise<void>;
  esperado: Record<Actor, Record<Op, Resultado>>;
};

type Respuesta = { data: unknown[] | null; error: { code?: string } | null };

export function clasificar({ data, error }: Respuesta): Resultado {
  if (error) return error.code === "42501" ? "denegado" : `error:${error.code ?? "desconocido"}`;
  return (data?.length ?? 0) > 0 ? "permitido" : "sin-filas";
}

const r = async (consulta: PromiseLike<Respuesta>) => clasificar(await consulta);

async function filas<T>(consulta: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await consulta;
  if (error) throw new Error(`service read failed: ${error.message}`);
  return data ?? [];
}

async function primera<T>(consulta: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T> {
  const [fila] = await filas(consulta);
  if (!fila) throw new Error("service write returned no row");
  return fila;
}

// One recibo_quitados line per titular for the matrix (append-only: kept),
// written with the service role.
const quitadosMatriz = new Map<string, Promise<string>>();
function quitadoPermanente(service: TypedClient, titular: string, periodo: string): Promise<string> {
  let hecho = quitadosMatriz.get(titular);
  if (!hecho) {
    hecho = primera(
      service
        .from("recibo_quitados")
        .insert({ periodo_id: periodo, empleado_id: titular, tipo: "vacaciones", estado_al_quitar: "borrador", quitado_por: titular })
        .select("id"),
    ).then((fila) => fila.id);
    quitadosMatriz.set(titular, hecho);
  }
  return hecho;
}

// CR-10: one recibo_exclusiones_historial line per titular for the matrix
// (append-only: kept), written with the service role.
const historialInclusionMatriz = new Map<string, Promise<string>>();
function historialInclusionPermanente(service: TypedClient, titular: string): Promise<string> {
  let hecho = historialInclusionMatriz.get(titular);
  if (!hecho) {
    hecho = primera(
      service.from("recibo_exclusiones_historial").insert({ cuenta_id: titular, accion: "excluir", cambiado_por: titular }).select("id"),
    ).then((fila) => fila.id);
    historialInclusionMatriz.set(titular, hecho);
  }
  return hecho;
}

// F3-02: one notification per titular for the matrix (no role can delete it:
// kept), written with the service role.
const notificacionesMatriz = new Map<string, Promise<string>>();
function notificacionPermanente(service: TypedClient, titular: string): Promise<string> {
  let hecho = notificacionesMatriz.get(titular);
  if (!hecho) {
    hecho = primera(service.from("notificaciones").insert({ destinatario_id: titular, tipo: "comunicado_nuevo" }).select("id")).then(
      (fila) => fila.id,
    );
    notificacionesMatriz.set(titular, hecho);
  }
  return hecho;
}

// F3-03: one leave per titular for the matrix, with its history line and a
// proof (no role can delete them: kept), written with the service role. It is
// open, so the upload rule would take a file from its owner.
export const LICENCIAS_BUCKET = "licencias";
type LicenciaPermanente = { licencia: string; historial: string; comprobante: string; path: string };
const licenciasMatriz = new Map<string, Promise<LicenciaPermanente>>();
function licenciaPermanente(service: TypedClient, titular: string): Promise<LicenciaPermanente> {
  let hecho = licenciasMatriz.get(titular);
  if (!hecho) {
    hecho = (async () => {
      const licencia = await primera(
        service.from("licencias").insert({ empleado_id: titular, tipo: "salud", desde: "2020-01-01", hasta: "2020-01-02" }).select("id"),
      );
      const path = `${titular}/${licencia.id}/${randomUUID()}.pdf`;
      const historial = await primera(
        service.from("licencia_historial").insert({ licencia_id: licencia.id, actor_id: titular, estado_nuevo: "pendiente" }).select("id"),
      );
      const comprobante = await primera(
        service.from("licencia_comprobantes").insert({ licencia_id: licencia.id, archivo_path: path, subido_por: titular }).select("id"),
      );
      return { licencia: licencia.id, historial: historial.id, comprobante: comprobante.id, path };
    })();
    licenciasMatriz.set(titular, hecho);
  }
  return hecho;
}

// F3-07: one announcement per titular for the matrix, addressed to them alone,
// with an attachment, a read and a line in the log of deleted ones (no API
// role can delete them: kept), written with the service role.
export const COMUNICADOS_BUCKET = "comunicados";
type ComunicadoPermanente = { comunicado: string; path: string };
const comunicadosMatriz = new Map<string, Promise<ComunicadoPermanente>>();
function comunicadoPermanente(service: TypedClient, titular: string): Promise<ComunicadoPermanente> {
  let hecho = comunicadosMatriz.get(titular);
  if (!hecho) {
    hecho = (async () => {
      const comunicado = randomUUID();
      const path = `${comunicado}/${randomUUID()}.pdf`;
      const comun = { titulo: "Matriz", audiencia: "personas" as const, publicado_por: titular };
      await primera(service.from("comunicados").insert({ id: comunicado, cuerpo: "Matriz", ...comun }).select("id"));
      await primera(service.from("comunicado_destinatarios").insert({ comunicado_id: comunicado, profile_id: titular }).select("profile_id"));
      await primera(service.from("comunicado_adjuntos").insert({ comunicado_id: comunicado, archivo_path: path, nombre: "matriz.pdf", subido_por: titular }).select("id"));
      await primera(service.from("comunicado_lecturas").insert({ comunicado_id: comunicado, profile_id: titular, version: 1 }).select("version"));
      await primera(
        service
          .from("comunicados_borrados")
          .insert({ comunicado_id: comunicado, publicado_en: new Date().toISOString(), borrado_por: titular, ...comun })
          .select("id"),
      );
      return { comunicado, path };
    })();
    comunicadosMatriz.set(titular, hecho);
  }
  return hecho;
}

const P = "permitido";
const V = "sin-filas";
const N = "denegado";
const e = (select: Resultado, insert: Resultado, update: Resultado, del: Resultado): Record<Op, Resultado> => ({
  select,
  insert,
  update,
  delete: del,
});

// The same expectation for every account-state actor that cannot reach
// anything (inactive account), and for the forced-change actor, who by design
// is an active user at the database (the app refuses them).
const inactivo = (fila: Record<Op, Resultado>) => ({
  "desactivado-propio": fila,
  "admin-desactivado-ajeno": fila,
  "admin-desactivado-propio": fila,
});

type Tabla = keyof Database["public"]["Tables"];
export const BUCKET_DOCUMENTOS = `storage.objects (${DOCUMENTOS_BUCKET})`;
// CR-3: the Admin-only type, row and object, on top of the generic entries.
export const DOCUMENTOS_ALTA_AFIP = "legajo_documentos (alta_afip)";
export const BUCKET_ALTA_AFIP = `storage.objects (${DOCUMENTOS_BUCKET}, alta_afip)`;
// F2-03: the receipts and signatures buckets.
export const BUCKET_RECIBOS = `storage.objects (${RECIBOS_BUCKET})`;
export const BUCKET_FIRMAS = `storage.objects (${FIRMAS_BUCKET})`;
// F3-03: the proofs of the leaves.
export const BUCKET_LICENCIAS = `storage.objects (${LICENCIAS_BUCKET})`;
// F3-07: the attachments of the announcements.
export const BUCKET_COMUNICADOS = `storage.objects (${COMUNICADOS_BUCKET})`;

// The titular's current Alta de AFIP, as an Admin leaves it (approved at
// once): object and row. The service role keeps the values it writes.
async function altaAfipVigente(service: TypedClient, titular: Titular, conObjeto: boolean) {
  const path = rutaDocumento(titular.id, "alta_afip");
  if (conObjeto) {
    const subida = await service.storage.from(DOCUMENTOS_BUCKET).upload(path, fakePdf("matriz alta afip"), {
      contentType: "application/pdf",
    });
    if (subida.error) throw new Error(`service upload failed: ${subida.error.message}`);
  }
  const documento = await primera(
    service
      .from("legajo_documentos")
      .insert({
        legajo_id: titular.legajoId,
        tipo: "alta_afip",
        storage_path: path,
        file_name: "alta.pdf",
        mime_type: "application/pdf",
        size_bytes: 10,
        uploaded_by: titular.id,
        estado: "aprobado",
        revisado_por: titular.id,
        revisado_en: new Date().toISOString(),
      })
      .select("id"),
  );
  return { path, documento: documento.id };
}

// A pending change request with one item, for solicitudes_cambio and its items.
async function solicitudPendiente(service: TypedClient, titular: Titular): Promise<Objetivo> {
  const solicitud = await primera(
    service.from("solicitudes_cambio").insert({ legajo_id: titular.legajoId, solicitado_por: titular.id }).select("id"),
  );
  const item = await primera(
    service
      .from("solicitudes_cambio_items")
      .insert({ solicitud_id: solicitud.id, campo: "alergias", valor_propuesto: "Polen" })
      .select("id"),
  );
  return { id: solicitud.id, item: item.id };
}

async function solicitudesDe(service: TypedClient, titular: Titular) {
  const solicitudes = await filas(service.from("solicitudes_cambio").select("*").eq("legajo_id", titular.legajoId).order("id"));
  const items = await filas(
    service
      .from("solicitudes_cambio_items")
      .select("*")
      .in(
        "solicitud_id",
        solicitudes.map((s) => s.id),
      )
      .order("id"),
  );
  return { solicitudes, items };
}

async function borrarSolicitudes(service: TypedClient, titular: Titular) {
  await service.from("solicitudes_cambio").delete().eq("legajo_id", titular.legajoId);
}

export const TABLAS: Record<
  Tabla | typeof BUCKET_DOCUMENTOS | typeof DOCUMENTOS_ALTA_AFIP | typeof BUCKET_ALTA_AFIP | typeof BUCKET_RECIBOS | typeof BUCKET_FIRMAS | typeof BUCKET_LICENCIAS | typeof BUCKET_COMUNICADOS,
  EspecTabla
> = {
  // No INSERT or DELETE for any API role; UPDATE (role) is Admin only.
  // An inactive user keeps SELECT of their own row, and only that.
  profiles: {
    preparar: async (service, titular) => {
      const perfil = await primera(service.from("profiles").select("role").eq("id", titular.id));
      return { role: perfil.role };
    },
    estado: (service, titular) => filas(service.from("profiles").select("*").eq("id", titular.id)),
    ops: {
      select: (c, _l, t) => r(c.from("profiles").select("id").eq("id", t.id)),
      insert: (c) => r(c.from("profiles").insert({ id: randomUUID() }).select("id")),
      // The same role again: allowed or not, the value does not change.
      update: (c, _l, t, o) =>
        r(c.from("profiles").update({ role: o.role as Database["public"]["Enums"]["app_role"] }).eq("id", t.id).select("id")),
      delete: (c, _l, t) => r(c.from("profiles").delete().eq("id", t.id).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, V, N),
      "empleado-ajeno": e(V, N, V, N),
      admin: e(P, N, P, N),
      "desactivado-propio": e(P, N, V, N),
      "admin-desactivado-ajeno": e(V, N, V, N),
      "admin-desactivado-propio": e(P, N, V, N),
      "cambio-forzado-propio": e(P, N, V, N),
    },
  },

  // Every profile already has its legajo: an Admin INSERT passes the policy
  // and stops at the unique profile_id (23505). No DELETE grant.
  legajos: {
    preparar: async () => ({}),
    estado: (service, titular) => filas(service.from("legajos").select("*").eq("id", titular.legajoId)),
    ops: {
      select: (c, _l, t) => r(c.from("legajos").select("id").eq("id", t.legajoId)),
      insert: (c, _l, t) => r(c.from("legajos").insert({ profile_id: t.id }).select("id")),
      update: (c, _l, t) => r(c.from("legajos").update({ alergias: `Matriz ${randomUUID()}` }).eq("id", t.legajoId).select("id")),
      delete: (c, _l, t) => r(c.from("legajos").delete().eq("id", t.legajoId).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, V, N),
      "empleado-ajeno": e(V, N, V, N),
      admin: e(P, "error:23505", P, N),
      ...inactivo(e(V, N, V, N)),
      "cambio-forzado-propio": e(P, N, V, N),
    },
  },

  // Group E (CR-2): every operation is for an active Admin only; nobody else
  // reads it, their own included. Every legajo already has its row: an
  // Admin INSERT passes the policy and stops at the primary key (23505). No
  // DELETE grant (the row goes with its legajo). The target is a complete
  // group E with a fresh número de legajo.
  legajos_laborales: {
    preparar: async (service, titular) => {
      const valores = await laboralCompleto(service, "MATRIZ");
      await escribirLaboral(service, titular.legajoId, valores);
      return { numero: valores.numero_legajo ?? "" };
    },
    estado: (service, titular) => filas(service.from("legajos_laborales").select("*").eq("legajo_id", titular.legajoId)),
    ops: {
      select: (c, _l, t) => r(c.from("legajos_laborales").select("legajo_id").eq("legajo_id", t.legajoId)),
      insert: (c, _l, t) => r(c.from("legajos_laborales").insert({ legajo_id: t.legajoId }).select("legajo_id")),
      update: (c, _l, t, o) =>
        r(c.from("legajos_laborales").update({ numero_legajo: `${o.numero}-cambiado` }).eq("legajo_id", t.legajoId).select("legajo_id")),
      delete: (c, _l, t) => r(c.from("legajos_laborales").delete().eq("legajo_id", t.legajoId).select("legajo_id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(V, N, V, N),
      "empleado-ajeno": e(V, N, V, N),
      admin: e(P, "error:23505", P, N),
      ...inactivo(e(V, N, V, N)),
      "cambio-forzado-propio": e(V, N, V, N),
    },
  },

  // Writes are Admin only (an Empleado's changes go through requests).
  legajo_hijos: {
    preparar: async (service, titular) => {
      const hijo = await primera(
        service
          .from("legajo_hijos")
          .insert({ legajo_id: titular.legajoId, nombre_completo: "Hijo Matriz", fecha_nacimiento: "2015-05-05" })
          .select("id"),
      );
      return { id: hijo.id };
    },
    estado: (service, titular) => filas(service.from("legajo_hijos").select("*").eq("legajo_id", titular.legajoId).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("legajo_hijos").select("id").eq("id", o.id)),
      insert: (c, _l, t) =>
        r(
          c
            .from("legajo_hijos")
            .insert({ legajo_id: t.legajoId, nombre_completo: "Hijo Intento", fecha_nacimiento: "2016-06-06" })
            .select("id"),
        ),
      update: (c, _l, _t, o) => r(c.from("legajo_hijos").update({ nombre_completo: "Hijo Cambiado" }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("legajo_hijos").delete().eq("id", o.id).select("id")),
    },
    limpiar: async (service, titular) => {
      await service.from("legajo_hijos").delete().eq("legajo_id", titular.legajoId);
    },
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, V, V),
      "empleado-ajeno": e(V, N, V, V),
      admin: e(P, P, P, P),
      ...inactivo(e(V, N, V, V)),
      "cambio-forzado-propio": e(P, N, V, V),
    },
  },

  // The target is a pending document. The caller inserts as the uploader;
  // an Admin's UPDATE names themselves as the uploader (the policy asks it).
  legajo_documentos: {
    preparar: async (service, titular) => {
      const documento = await primera(
        service
          .from("legajo_documentos")
          .insert({
            legajo_id: titular.legajoId,
            tipo: "dni_frente",
            storage_path: rutaDocumento(titular.id, "dni_frente"),
            file_name: "matriz.pdf",
            mime_type: "application/pdf",
            size_bytes: 10,
            uploaded_by: titular.id,
          })
          .select("id"),
      );
      return { id: documento.id };
    },
    estado: (service, titular) =>
      filas(service.from("legajo_documentos").select("*").eq("legajo_id", titular.legajoId).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("legajo_documentos").select("id").eq("id", o.id)),
      insert: (c, l, t) =>
        r(
          c
            .from("legajo_documentos")
            .insert({
              legajo_id: t.legajoId,
              tipo: "dni_dorso",
              storage_path: rutaDocumento(t.id, "dni_dorso"),
              file_name: "intento.pdf",
              mime_type: "application/pdf",
              size_bytes: 10,
              uploaded_by: l.id ?? t.id,
            })
            .select("id"),
        ),
      update: (c, l, t, o) =>
        r(c.from("legajo_documentos").update({ file_name: "cambiado.pdf", uploaded_by: l.id ?? t.id }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("legajo_documentos").delete().eq("id", o.id).select("id")),
    },
    limpiar: async (service, titular) => {
      await service.from("legajo_documentos").delete().eq("legajo_id", titular.legajoId);
    },
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, P, V, P),
      "empleado-ajeno": e(V, N, V, V),
      admin: e(P, P, P, P),
      ...inactivo(e(V, N, V, V)),
      "cambio-forzado-propio": e(P, P, V, P),
    },
  },

  // CR-3. The target is the titular's current Alta de AFIP. The owner reads
  // it and nothing else: INSERT of the type is refused by the policy for a
  // non-admin; UPDATE is Admin only; the owner's DELETE needs a pending
  // document, which an Alta de AFIP never is. The Admin's INSERT passes the
  // policy and meets the one-current-per-type index (the target is current).
  [DOCUMENTOS_ALTA_AFIP]: {
    preparar: async (service, titular) => {
      const { documento } = await altaAfipVigente(service, titular, false);
      return { id: documento };
    },
    estado: (service, titular) =>
      filas(service.from("legajo_documentos").select("*").eq("legajo_id", titular.legajoId).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("legajo_documentos").select("id").eq("id", o.id)),
      insert: (c, l, t) =>
        r(
          c
            .from("legajo_documentos")
            .insert({
              legajo_id: t.legajoId,
              tipo: "alta_afip",
              storage_path: rutaDocumento(t.id, "alta_afip"),
              file_name: "intento.pdf",
              mime_type: "application/pdf",
              size_bytes: 10,
              uploaded_by: l.id ?? t.id,
            })
            .select("id"),
        ),
      update: (c, l, t, o) =>
        r(c.from("legajo_documentos").update({ file_name: "cambiado.pdf", uploaded_by: l.id ?? t.id }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("legajo_documentos").delete().eq("id", o.id).select("id")),
    },
    limpiar: async (service, titular) => {
      await service.from("legajo_documentos").delete().eq("legajo_id", titular.legajoId);
    },
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, V, V),
      "empleado-ajeno": e(V, N, V, V),
      admin: e(P, "error:23505", P, P),
      ...inactivo(e(V, N, V, V)),
      "cambio-forzado-propio": e(P, N, V, V),
    },
  },

  // No INSERT (crear_solicitud only) or DELETE grant. UPDATE is the
  // requester's own cancellation, and nothing else.
  solicitudes_cambio: {
    preparar: solicitudPendiente,
    estado: solicitudesDe,
    ops: {
      select: (c, _l, _t, o) => r(c.from("solicitudes_cambio").select("id").eq("id", o.id)),
      insert: (c, _l, t) => r(c.from("solicitudes_cambio").insert({ legajo_id: t.legajoId }).select("id")),
      update: (c, _l, _t, o) => r(c.from("solicitudes_cambio").update({ estado: "cancelada" }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("solicitudes_cambio").delete().eq("id", o.id).select("id")),
    },
    limpiar: borrarSolicitudes,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, P, N),
      "empleado-ajeno": e(V, N, V, N),
      admin: e(P, N, V, N),
      ...inactivo(e(V, N, V, N)),
      "cambio-forzado-propio": e(P, N, P, N),
    },
  },

  // Read only for every API role.
  solicitudes_cambio_items: {
    preparar: solicitudPendiente,
    estado: solicitudesDe,
    ops: {
      select: (c, _l, _t, o) => r(c.from("solicitudes_cambio_items").select("id").eq("id", o.item)),
      insert: (c, _l, _t, o) =>
        r(c.from("solicitudes_cambio_items").insert({ solicitud_id: o.id, campo: "nombres", valor_propuesto: "Intento" }).select("id")),
      update: (c, _l, _t, o) =>
        r(c.from("solicitudes_cambio_items").update({ valor_propuesto: "Cambiado" }).eq("id", o.item).select("id")),
      delete: (c, _l, _t, o) => r(c.from("solicitudes_cambio_items").delete().eq("id", o.item).select("id")),
    },
    limpiar: borrarSolicitudes,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  // Read only for every API role; written by the account functions.
  cuenta_eventos: {
    preparar: async (service, titular) => {
      const evento = await primera(
        service.from("cuenta_eventos").insert({ profile_id: titular.id, tipo: "reactivacion", actor_id: titular.id }).select("id"),
      );
      return { id: evento.id };
    },
    estado: (service, titular) => filas(service.from("cuenta_eventos").select("*").eq("profile_id", titular.id).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("cuenta_eventos").select("id").eq("id", o.id)),
      insert: (c, l, t) =>
        r(c.from("cuenta_eventos").insert({ profile_id: t.id, tipo: "creacion", actor_id: l.id ?? t.id }).select("id")),
      update: (c, _l, _t, o) => r(c.from("cuenta_eventos").update({ motivo: null }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("cuenta_eventos").delete().eq("id", o.id).select("id")),
    },
    limpiar: async (service, _titular, objetivo) => {
      await service.from("cuenta_eventos").delete().eq("id", objetivo.id);
    },
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  // Configuración lists: global (no titular), Admin only for every operation.
  // The target is a fresh item with a unique name; the cell's attempts carry
  // the same prefix, so estado and limpiar find them (and their history).
  catalogo_items: {
    preparar: async (service) => {
      const marca = `Matriz ${randomUUID()}`;
      const item = await primera(service.from("catalogo_items").insert({ lista: "tarea", nombre: marca }).select("id"));
      return { id: item.id, marca };
    },
    estado: async (service, _titular, o) => ({
      items: await filas(service.from("catalogo_items").select("*").like("nombre", `${o.marca}%`).order("id")),
      eventos: await filas(service.from("catalogo_eventos").select("*").like("item_nombre", `${o.marca}%`).order("id")),
    }),
    ops: {
      select: (c, _l, _t, o) => r(c.from("catalogo_items").select("id").eq("id", o.id)),
      insert: (c, _l, _t, o) => r(c.from("catalogo_items").insert({ lista: "tarea", nombre: `${o.marca} intento` }).select("id")),
      update: (c, _l, _t, o) => r(c.from("catalogo_items").update({ nombre: `${o.marca} cambiado` }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("catalogo_items").delete().eq("id", o.id).select("id")),
    },
    limpiar: async (service, _titular, o) => {
      await service.from("catalogo_eventos").delete().like("item_nombre", `${o.marca}%`);
      await service.from("catalogo_items").delete().like("nombre", `${o.marca}%`);
    },
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(V, N, V, V),
      "empleado-ajeno": e(V, N, V, V),
      admin: e(P, P, P, P),
      ...inactivo(e(V, N, V, V)),
      "cambio-forzado-propio": e(V, N, V, V),
    },
  },

  // CR-4. Read only, and for an active Admin only; written by
  // registrar_exportacion (no INSERT, UPDATE or DELETE grant).
  exportaciones: {
    preparar: async (service, titular) => {
      const fila = await primera(
        service
          .from("exportaciones")
          .insert({ actor_id: titular.id, campos: ["nombres"], incluye_hijos: false, cantidad: 1, filtros: {}, resultado: "ok" })
          .select("id"),
      );
      return { id: fila.id };
    },
    estado: (service, titular) => filas(service.from("exportaciones").select("*").eq("actor_id", titular.id).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("exportaciones").select("id").eq("id", o.id)),
      insert: (c, l, t) =>
        r(
          c
            .from("exportaciones")
            .insert({ actor_id: l.id ?? t.id, campos: ["nombres"], incluye_hijos: false, cantidad: 9, filtros: {}, resultado: "ok" })
            .select("id"),
        ),
      update: (c, _l, _t, o) => r(c.from("exportaciones").update({ cantidad: 2 }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("exportaciones").delete().eq("id", o.id).select("id")),
    },
    limpiar: async (service, titular) => {
      await service.from("exportaciones").delete().eq("actor_id", titular.id);
    },
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(V, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(V, N, N, N),
    },
  },

  // Read only, and for an active Admin only; written by the trigger.
  catalogo_eventos: {
    preparar: async (service, titular) => {
      const marca = `Matriz ${randomUUID()}`;
      const evento = await primera(
        service
          .from("catalogo_eventos")
          .insert({ item_id: randomUUID(), lista: "tarea", item_nombre: marca, accion: "alta", valor_nuevo: marca, actor_id: titular.id })
          .select("id"),
      );
      return { id: evento.id, marca };
    },
    estado: (service, _titular, o) => filas(service.from("catalogo_eventos").select("*").like("item_nombre", `${o.marca}%`).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("catalogo_eventos").select("id").eq("id", o.id)),
      insert: (c, l, t, o) =>
        r(
          c
            .from("catalogo_eventos")
            .insert({ item_id: randomUUID(), lista: "tarea", item_nombre: `${o.marca} intento`, accion: "alta", actor_id: l.id ?? t.id })
            .select("id"),
        ),
      update: (c, _l, _t, o) => r(c.from("catalogo_eventos").update({ valor_nuevo: "Cambiado" }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("catalogo_eventos").delete().eq("id", o.id).select("id")),
    },
    limpiar: async (service, _titular, o) => {
      await service.from("catalogo_eventos").delete().like("item_nombre", `${o.marca}%`);
    },
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(V, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(V, N, N, N),
    },
  },

  // F2-02, receipts. Read only for every API role (writes come with the
  // SECURITY DEFINER functions of F2-04 and F2-05): no INSERT, UPDATE or
  // DELETE grant, so every write is refused (42501).
  // Periods are global. The target is a draft: an Empleado sees nothing of
  // it (recibos-rls.test.ts covers the published and closed states).
  recibo_periodos: {
    preparar: async (service, titular) => ({ id: (await nuevoPeriodo(service, titular.id, "borrador")).id }),
    estado: (service, _titular, o) => filas(service.from("recibo_periodos").select("*").eq("id", o.id)),
    ops: {
      select: (c, _l, _t, o) => r(c.from("recibo_periodos").select("id").eq("id", o.id)),
      insert: (c, l, t) => r(c.from("recibo_periodos").insert({ anio: 2100, mes: 12, created_by: l.id ?? t.id }).select("id")),
      update: (c, _l, _t, o) => r(c.from("recibo_periodos").update({ mes: 1 }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("recibo_periodos").delete().eq("id", o.id).select("id")),
    },
    limpiar: (service, _titular, o) => borrarReciboYPeriodo(service, null, o.id),
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(V, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(V, N, N, N),
    },
  },

  // The titular's receipt in a published period. The owner reads it.
  recibos: {
    preparar: async (service, titular) => {
      const periodo = await nuevoPeriodo(service, titular.id, "publicado");
      return { periodo: periodo.id, id: await nuevoRecibo(service, periodo.id, titular.id, titular.id) };
    },
    estado: (service, _titular, o) => filas(service.from("recibos").select("*").eq("periodo_id", o.periodo).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("recibos").select("id").eq("id", o.id)),
      insert: (c, l, t, o) =>
        r(
          c
            .from("recibos")
            .insert({ periodo_id: o.periodo, empleado_id: l.id ?? t.id, archivo_path: "intento.pdf", archivo_bytes: 1, cargado_por: l.id ?? t.id })
            .select("id"),
        ),
      update: (c, _l, _t, o) => r(c.from("recibos").update({ archivo_bytes: 2 }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("recibos").delete().eq("id", o.id).select("id")),
    },
    limpiar: async (service, _titular, o) => {
      await service.from("recibos").delete().eq("periodo_id", o.periodo);
      await borrarReciboYPeriodo(service, null, o.periodo);
    },
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  // Append-only and Admin only: the period log, the replaced receipts and
  // the DNI-check overrides. The target is the titular's permanent set
  // (./recibos.ts), made once: these rows cannot be removed.
  recibo_periodo_historial: {
    preparar: async (service, titular) => {
      const permanente = await reciboPermanente(service, titular.id);
      return { id: permanente.logPeriodo, periodo: permanente.periodo };
    },
    estado: (service, _titular, o) =>
      filas(service.from("recibo_periodo_historial").select("*").eq("periodo_id", o.periodo).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("recibo_periodo_historial").select("id").eq("id", o.id)),
      insert: (c, l, t, o) =>
        r(c.from("recibo_periodo_historial").insert({ periodo_id: o.periodo, accion: "cerrado", actor_id: l.id ?? t.id }).select("id")),
      update: (c, _l, _t, o) => r(c.from("recibo_periodo_historial").update({ accion: "reabierto" }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("recibo_periodo_historial").delete().eq("id", o.id).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(V, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(V, N, N, N),
    },
  },

  recibo_historial: {
    preparar: async (service, titular) => {
      const permanente = await reciboPermanente(service, titular.id);
      return { id: permanente.historial, recibo: permanente.recibo, periodo: permanente.periodo };
    },
    estado: (service, _titular, o) => filas(service.from("recibo_historial").select("*").eq("recibo_id", o.recibo).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("recibo_historial").select("id").eq("id", o.id)),
      insert: (c, l, t, o) =>
        r(
          c
            .from("recibo_historial")
            .insert({
              recibo_id: o.recibo,
              periodo_id: o.periodo,
              empleado_id: t.id,
              archivo_path: "intento.pdf",
              archivo_bytes: 1,
              estado_al_reemplazo: "pendiente",
              cargado_por: l.id ?? t.id,
              cargado_at: new Date().toISOString(),
              reemplazado_por: l.id ?? t.id,
            })
            .select("id"),
        ),
      update: (c, _l, _t, o) => r(c.from("recibo_historial").update({ archivo_bytes: 2 }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("recibo_historial").delete().eq("id", o.id).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(V, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(V, N, N, N),
    },
  },

  recibo_overrides: {
    preparar: async (service, titular) => {
      const permanente = await reciboPermanente(service, titular.id);
      return { id: permanente.override, recibo: permanente.recibo };
    },
    estado: (service, _titular, o) => filas(service.from("recibo_overrides").select("*").eq("recibo_id", o.recibo).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("recibo_overrides").select("id").eq("id", o.id)),
      insert: (c, l, t, o) =>
        r(
          c
            .from("recibo_overrides")
            .insert({ recibo_id: o.recibo, motivo: "sin_dni", archivo_path: "intento.pdf", admin_id: l.id ?? t.id })
            .select("id"),
        ),
      update: (c, _l, _t, o) => r(c.from("recibo_overrides").update({ motivo: "dni_no_encontrado" }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("recibo_overrides").delete().eq("id", o.id).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(V, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(V, N, N, N),
    },
  },

  // CR-8: the Quitar log. No grant and no policy for any API role: nobody
  // reads or writes it from the app (recibo_quitar writes it); append-only.
  recibo_quitados: {
    preparar: async (service, titular) => {
      const permanente = await reciboPermanente(service, titular.id);
      return { id: await quitadoPermanente(service, titular.id, permanente.periodo), periodo: permanente.periodo };
    },
    estado: (service, titular) => filas(service.from("recibo_quitados").select("*").eq("empleado_id", titular.id).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("recibo_quitados").select("id").eq("id", o.id)),
      insert: (c, l, t, o) =>
        r(
          c
            .from("recibo_quitados")
            .insert({ periodo_id: o.periodo, empleado_id: t.id, tipo: "otro", estado_al_quitar: "borrador", quitado_por: l.id ?? t.id })
            .select("id"),
        ),
      update: (c, _l, _t, o) => r(c.from("recibo_quitados").update({ tipo: "sueldo" }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("recibo_quitados").delete().eq("id", o.id).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(N, N, N, N),
      "empleado-ajeno": e(N, N, N, N),
      admin: e(N, N, N, N),
      ...inactivo(e(N, N, N, N)),
      "cambio-forzado-propio": e(N, N, N, N),
    },
  },

  // CR-10: who is excluded from payslips. Read only: every row for an
  // active Admin, the account's own row for an active account; no write
  // grant for any API role (recibo_inclusion_cambiar writes it). The row is
  // written for the cell with the service role and removed afterwards.
  recibo_exclusiones: {
    preparar: async (service, titular) => {
      const { error } = await service.from("recibo_exclusiones").upsert({ cuenta_id: titular.id, excluida_por: titular.id });
      if (error) throw new Error(`exclusion setup failed: ${error.message}`);
      return { id: titular.id };
    },
    estado: (service, titular) => filas(service.from("recibo_exclusiones").select("*").eq("cuenta_id", titular.id)),
    ops: {
      select: (c, _l, _t, o) => r(c.from("recibo_exclusiones").select("cuenta_id").eq("cuenta_id", o.id)),
      insert: (c, l, t) => r(c.from("recibo_exclusiones").insert({ cuenta_id: t.id, excluida_por: l.id ?? t.id }).select("cuenta_id")),
      update: (c, _l, _t, o) =>
        r(c.from("recibo_exclusiones").update({ excluida_en: new Date().toISOString() }).eq("cuenta_id", o.id).select("cuenta_id")),
      delete: (c, _l, _t, o) => r(c.from("recibo_exclusiones").delete().eq("cuenta_id", o.id).select("cuenta_id")),
    },
    limpiar: async (service, titular) => {
      await service.from("recibo_exclusiones").delete().eq("cuenta_id", titular.id);
    },
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  // CR-10: the include/exclude log. Admin read only; append-only for every
  // role (recibo_inclusion_cambiar writes it).
  recibo_exclusiones_historial: {
    preparar: async (service, titular) => ({ id: await historialInclusionPermanente(service, titular.id) }),
    estado: (service, titular) => filas(service.from("recibo_exclusiones_historial").select("*").eq("cuenta_id", titular.id).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("recibo_exclusiones_historial").select("id").eq("id", o.id)),
      insert: (c, l, t) =>
        r(c.from("recibo_exclusiones_historial").insert({ cuenta_id: t.id, accion: "incluir", cambiado_por: l.id ?? t.id }).select("id")),
      update: (c, _l, _t, o) => r(c.from("recibo_exclusiones_historial").update({ accion: "incluir" }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("recibo_exclusiones_historial").delete().eq("id", o.id).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(V, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(V, N, N, N),
    },
  },

  // F3-02: each account reads only its own notifications, an Admin included
  // (unlike every other table); the functions write them.
  notificaciones: {
    preparar: async (service, titular) => ({ id: await notificacionPermanente(service, titular.id) }),
    estado: (service, titular) => filas(service.from("notificaciones").select("*").eq("destinatario_id", titular.id).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("notificaciones").select("id").eq("id", o.id)),
      insert: (c, _l, t) => r(c.from("notificaciones").insert({ destinatario_id: t.id, tipo: "comunicado_nuevo" }).select("id")),
      update: (c, _l, _t, o) => r(c.from("notificaciones").update({ leida_en: new Date().toISOString() }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("notificaciones").delete().eq("id", o.id).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(V, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  // F3-03: the owner reads their leaves, proofs and history, an Admin every
  // row; only the functions write them.
  licencias: {
    preparar: async (service, titular) => ({ ...(await licenciaPermanente(service, titular.id)) }),
    estado: (service, titular) => filas(service.from("licencias").select("*").eq("empleado_id", titular.id).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("licencias").select("id").eq("id", o.licencia)),
      insert: (c, _l, t) =>
        r(c.from("licencias").insert({ empleado_id: t.id, tipo: "salud", desde: "2021-01-01", hasta: "2021-01-01" }).select("id")),
      update: (c, _l, _t, o) => r(c.from("licencias").update({ estado: "aprobada" }).eq("id", o.licencia).select("id")),
      delete: (c, _l, _t, o) => r(c.from("licencias").delete().eq("id", o.licencia).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  // F3-07: each account reads the announcements addressed to it and their
  // attachments, and its own reads; an Admin every row. Only an Admin sees the
  // recipients, and nobody the log of deleted ones. The functions write them.
  comunicados: {
    preparar: async (service, titular) => ({ ...(await comunicadoPermanente(service, titular.id)) }),
    estado: (service, _titular, o) => filas(service.from("comunicados").select("*").eq("id", o.comunicado)),
    ops: {
      select: (c, _l, _t, o) => r(c.from("comunicados").select("id").eq("id", o.comunicado)),
      insert: (c, _l, t, o) => r(c.from("comunicados").insert({ id: randomUUID(), titulo: "Intento", cuerpo: `${o.comunicado}`, audiencia: "todas", publicado_por: t.id }).select("id")),
      update: (c, _l, _t, o) => r(c.from("comunicados").update({ titulo: "Intento" }).eq("id", o.comunicado).select("id")),
      delete: (c, _l, _t, o) => r(c.from("comunicados").delete().eq("id", o.comunicado).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  comunicado_destinatarios: {
    preparar: async (service, titular) => ({ ...(await comunicadoPermanente(service, titular.id)) }),
    estado: (service, _titular, o) => filas(service.from("comunicado_destinatarios").select("*").eq("comunicado_id", o.comunicado)),
    ops: {
      select: (c, _l, _t, o) => r(c.from("comunicado_destinatarios").select("profile_id").eq("comunicado_id", o.comunicado)),
      insert: (c, _l, t, o) => r(c.from("comunicado_destinatarios").insert({ comunicado_id: o.comunicado, profile_id: t.id }).select("profile_id")),
      update: (c, _l, _t, o) => r(c.from("comunicado_destinatarios").update({ profile_id: randomUUID() }).eq("comunicado_id", o.comunicado).select("profile_id")),
      delete: (c, _l, _t, o) => r(c.from("comunicado_destinatarios").delete().eq("comunicado_id", o.comunicado).select("profile_id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(V, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(V, N, N, N),
    },
  },

  comunicado_adjuntos: {
    preparar: async (service, titular) => ({ ...(await comunicadoPermanente(service, titular.id)) }),
    estado: (service, _titular, o) => filas(service.from("comunicado_adjuntos").select("*").eq("comunicado_id", o.comunicado)),
    ops: {
      select: (c, _l, _t, o) => r(c.from("comunicado_adjuntos").select("id").eq("comunicado_id", o.comunicado)),
      insert: (c, _l, t, o) => r(c.from("comunicado_adjuntos").insert({ comunicado_id: o.comunicado, archivo_path: `${o.comunicado}/${randomUUID()}.pdf`, nombre: "matriz.pdf", subido_por: t.id }).select("id")),
      update: (c, _l, _t, o) => r(c.from("comunicado_adjuntos").update({ subido_en: new Date().toISOString() }).eq("comunicado_id", o.comunicado).select("id")),
      delete: (c, _l, _t, o) => r(c.from("comunicado_adjuntos").delete().eq("comunicado_id", o.comunicado).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  comunicado_lecturas: {
    preparar: async (service, titular) => ({ ...(await comunicadoPermanente(service, titular.id)) }),
    estado: (service, _titular, o) => filas(service.from("comunicado_lecturas").select("*").eq("comunicado_id", o.comunicado)),
    ops: {
      select: (c, _l, _t, o) => r(c.from("comunicado_lecturas").select("profile_id").eq("comunicado_id", o.comunicado)),
      insert: (c, _l, t, o) => r(c.from("comunicado_lecturas").insert({ comunicado_id: o.comunicado, profile_id: t.id, version: 2 }).select("profile_id")),
      update: (c, _l, _t, o) => r(c.from("comunicado_lecturas").update({ leido_en: new Date().toISOString() }).eq("comunicado_id", o.comunicado).select("profile_id")),
      delete: (c, _l, _t, o) => r(c.from("comunicado_lecturas").delete().eq("comunicado_id", o.comunicado).select("profile_id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  comunicados_borrados: {
    preparar: async (service, titular) => ({ ...(await comunicadoPermanente(service, titular.id)) }),
    estado: (service, _titular, o) => filas(service.from("comunicados_borrados").select("*").eq("comunicado_id", o.comunicado)),
    ops: {
      select: (c, _l, _t, o) => r(c.from("comunicados_borrados").select("id").eq("comunicado_id", o.comunicado)),
      insert: (c, _l, t, o) => r(c.from("comunicados_borrados").insert({
            comunicado_id: o.comunicado,
            titulo: "Intento",
            audiencia: "todas",
            publicado_por: t.id,
            publicado_en: new Date().toISOString(),
            borrado_por: t.id,
          }).select("id")),
      update: (c, _l, _t, o) => r(c.from("comunicados_borrados").update({ titulo: "Intento" }).eq("comunicado_id", o.comunicado).select("id")),
      delete: (c, _l, _t, o) => r(c.from("comunicados_borrados").delete().eq("comunicado_id", o.comunicado).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(N, N, N, N),
      "empleado-ajeno": e(N, N, N, N),
      admin: e(N, N, N, N),
      ...inactivo(e(N, N, N, N)),
      "cambio-forzado-propio": e(N, N, N, N),
    },
  },

  licencia_comprobantes: {
    preparar: async (service, titular) => ({ ...(await licenciaPermanente(service, titular.id)) }),
    estado: (service, _titular, o) => filas(service.from("licencia_comprobantes").select("*").eq("licencia_id", o.licencia).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("licencia_comprobantes").select("id").eq("id", o.comprobante)),
      insert: (c, _l, t, o) =>
        r(c.from("licencia_comprobantes").insert({ licencia_id: o.licencia, archivo_path: `${t.id}/${o.licencia}/${randomUUID()}.pdf`, subido_por: t.id }).select("id")),
      update: (c, _l, _t, o) => r(c.from("licencia_comprobantes").update({ subido_en: new Date().toISOString() }).eq("id", o.comprobante).select("id")),
      delete: (c, _l, _t, o) => r(c.from("licencia_comprobantes").delete().eq("id", o.comprobante).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  licencia_historial: {
    preparar: async (service, titular) => ({ ...(await licenciaPermanente(service, titular.id)) }),
    estado: (service, _titular, o) => filas(service.from("licencia_historial").select("*").eq("licencia_id", o.licencia).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("licencia_historial").select("id").eq("id", o.historial)),
      insert: (c, _l, t, o) =>
        r(c.from("licencia_historial").insert({ licencia_id: o.licencia, actor_id: t.id, estado_nuevo: "aprobada" }).select("id")),
      update: (c, _l, _t, o) => r(c.from("licencia_historial").update({ comentario: "Intento" }).eq("id", o.historial).select("id")),
      delete: (c, _l, _t, o) => r(c.from("licencia_historial").delete().eq("id", o.historial).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  // The owner reads their own signatures and evidence.
  firmas_empleado: {
    preparar: async (service, titular) => ({ id: (await reciboPermanente(service, titular.id)).firma }),
    estado: (service, titular) => filas(service.from("firmas_empleado").select("*").eq("empleado_id", titular.id).order("version")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("firmas_empleado").select("id").eq("id", o.id)),
      insert: (c, _l, t) =>
        r(c.from("firmas_empleado").insert({ empleado_id: t.id, version: 99, imagen_path: "intento.png", activa: false }).select("id")),
      update: (c, _l, _t, o) => r(c.from("firmas_empleado").update({ activa: false }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("firmas_empleado").delete().eq("id", o.id).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  recibo_firmas: {
    preparar: async (service, titular) => {
      const permanente = await reciboPermanente(service, titular.id);
      return { id: permanente.evidencia, recibo: permanente.recibo, firma: permanente.firma };
    },
    estado: (service, titular) => filas(service.from("recibo_firmas").select("*").eq("empleado_id", titular.id).order("id")),
    ops: {
      select: (c, _l, _t, o) => r(c.from("recibo_firmas").select("id").eq("id", o.id)),
      insert: (c, _l, t, o) =>
        r(c.from("recibo_firmas").insert({ recibo_id: o.recibo, empleado_id: t.id, firma_id: o.firma }).select("id")),
      update: (c, _l, _t, o) => r(c.from("recibo_firmas").update({ firmado_at: new Date().toISOString() }).eq("id", o.id).select("id")),
      delete: (c, _l, _t, o) => r(c.from("recibo_firmas").delete().eq("id", o.id).select("id")),
    },
    limpiar: async () => undefined,
    esperado: {
      anon: e(N, N, N, N),
      "empleado-propio": e(P, N, N, N),
      "empleado-ajeno": e(V, N, N, N),
      admin: e(P, N, N, N),
      ...inactivo(e(V, N, N, N)),
      "cambio-forzado-propio": e(P, N, N, N),
    },
  },

  // The target is an object with a pending document row (an Empleado may
  // overwrite or delete it). SELECT is a download; INSERT an upload to a new
  // path in the titular's folder; UPDATE an overwrite; DELETE a removal.
  [BUCKET_DOCUMENTOS]: {
    preparar: async (service, titular) => {
      const path = rutaDocumento(titular.id, "dni_frente");
      const subida = await service.storage.from(DOCUMENTOS_BUCKET).upload(path, fakePdf("matriz original"), {
        contentType: "application/pdf",
      });
      if (subida.error) throw new Error(`service upload failed: ${subida.error.message}`);
      const documento = await primera(
        service
          .from("legajo_documentos")
          .insert({
            legajo_id: titular.legajoId,
            tipo: "dni_frente",
            storage_path: path,
            file_name: "matriz.pdf",
            mime_type: "application/pdf",
            size_bytes: 10,
            uploaded_by: titular.id,
          })
          .select("id"),
      );
      return { path, nuevo: rutaDocumento(titular.id, "dni_dorso"), documento: documento.id };
    },
    estado: async (service, _titular, o) => {
      const bucket = service.storage.from(DOCUMENTOS_BUCKET);
      const [actual, nuevo] = await Promise.all([bucket.download(o.path), bucket.download(o.nuevo)]);
      return {
        actual: actual.data ? await actual.data.text() : null,
        nuevo: nuevo.data ? await nuevo.data.text() : null,
      };
    },
    ops: {
      select: async (c, _l, _t, o) => ((await c.storage.from(DOCUMENTOS_BUCKET).download(o.path)).data ? P : V),
      insert: async (c, _l, _t, o) => {
        const { error } = await c.storage
          .from(DOCUMENTOS_BUCKET)
          .upload(o.nuevo, fakePdf("matriz intento"), { contentType: "application/pdf" });
        return error ? N : P;
      },
      update: async (c, _l, _t, o) => {
        const { error } = await c.storage
          .from(DOCUMENTOS_BUCKET)
          .update(o.path, fakePdf("matriz cambiado"), { contentType: "application/pdf" });
        return error ? N : P;
      },
      delete: async (c, _l, _t, o) => {
        const { data, error } = await c.storage.from(DOCUMENTOS_BUCKET).remove([o.path]);
        if (error) return N;
        return (data?.length ?? 0) > 0 ? P : V;
      },
    },
    limpiar: async (service, _titular, o) => {
      await service.storage.from(DOCUMENTOS_BUCKET).remove([o.path, o.nuevo]);
      await service.from("legajo_documentos").delete().eq("id", o.documento);
    },
    esperado: {
      anon: e(V, N, N, V),
      "empleado-propio": e(P, P, P, P),
      "empleado-ajeno": e(V, N, N, V),
      admin: e(P, P, P, P),
      ...inactivo(e(V, N, N, V)),
      "cambio-forzado-propio": e(P, P, P, P),
    },
  },

  // CR-3. The target is the object of the titular's current Alta de AFIP.
  // The owner downloads it and writes nothing under alta_afip/: no upload
  // (INSERT, to a new path there), no overwrite, no removal (the storage API
  // answers a refused removal with no objects). The Admin does everything.
  [BUCKET_ALTA_AFIP]: {
    preparar: async (service, titular) => {
      const { path, documento } = await altaAfipVigente(service, titular, true);
      return { path, nuevo: rutaDocumento(titular.id, "alta_afip"), documento };
    },
    estado: async (service, _titular, o) => {
      const bucket = service.storage.from(DOCUMENTOS_BUCKET);
      const [actual, nuevo] = await Promise.all([bucket.download(o.path), bucket.download(o.nuevo)]);
      return {
        actual: actual.data ? await actual.data.text() : null,
        nuevo: nuevo.data ? await nuevo.data.text() : null,
      };
    },
    ops: {
      select: async (c, _l, _t, o) => ((await c.storage.from(DOCUMENTOS_BUCKET).download(o.path)).data ? P : V),
      insert: async (c, _l, _t, o) => {
        const { error } = await c.storage
          .from(DOCUMENTOS_BUCKET)
          .upload(o.nuevo, fakePdf("matriz intento"), { contentType: "application/pdf" });
        return error ? N : P;
      },
      update: async (c, _l, _t, o) => {
        const { error } = await c.storage
          .from(DOCUMENTOS_BUCKET)
          .update(o.path, fakePdf("matriz cambiado"), { contentType: "application/pdf" });
        return error ? N : P;
      },
      delete: async (c, _l, _t, o) => {
        const { data, error } = await c.storage.from(DOCUMENTOS_BUCKET).remove([o.path]);
        if (error) return N;
        return (data?.length ?? 0) > 0 ? P : V;
      },
    },
    limpiar: async (service, _titular, o) => {
      await service.storage.from(DOCUMENTOS_BUCKET).remove([o.path, o.nuevo]);
      await service.from("legajo_documentos").delete().eq("id", o.documento);
    },
    esperado: {
      anon: e(V, N, N, V),
      "empleado-propio": e(P, N, N, V),
      "empleado-ajeno": e(V, N, N, V),
      admin: e(P, P, P, P),
      ...inactivo(e(V, N, N, V)),
      "cambio-forzado-propio": e(P, N, N, V),
    },
  },

  // F2-03. Both buckets: read only, and only through the referencing row.
  // The target is the object of the titular's receipt in a published period
  // (recibos) or of their registered signature (firmas). SELECT is a
  // download; INSERT an upload to a new path in the titular's folder; UPDATE
  // an overwrite; DELETE a removal (refused removals answer no objects). No
  // API role writes either bucket, the Admin included; anon reads nothing.
  [BUCKET_RECIBOS]: {
    preparar: async (service, titular) => {
      const periodo = await nuevoPeriodo(service, titular.id, "publicado");
      const recibo = await nuevoReciboConArchivo(service, periodo.id, titular.id, titular.id);
      return { periodo: periodo.id, recibo: recibo.id, path: recibo.path, nuevo: rutaRecibo(titular.id, periodo.id) };
    },
    estado: async (service, _titular, o) => {
      const bucket = service.storage.from(RECIBOS_BUCKET);
      const [actual, nuevo] = await Promise.all([bucket.download(o.path), bucket.download(o.nuevo)]);
      return {
        actual: actual.data ? await actual.data.text() : null,
        nuevo: nuevo.data ? await nuevo.data.text() : null,
      };
    },
    ops: {
      select: async (c, _l, _t, o) => ((await c.storage.from(RECIBOS_BUCKET).download(o.path)).data ? P : V),
      insert: async (c, _l, _t, o) => {
        const { error } = await c.storage
          .from(RECIBOS_BUCKET)
          .upload(o.nuevo, fakePdf("matriz intento"), { contentType: "application/pdf" });
        return error ? N : P;
      },
      update: async (c, _l, _t, o) => {
        const { error } = await c.storage
          .from(RECIBOS_BUCKET)
          .update(o.path, fakePdf("matriz cambiado"), { contentType: "application/pdf" });
        return error ? N : P;
      },
      delete: async (c, _l, _t, o) => {
        const { data, error } = await c.storage.from(RECIBOS_BUCKET).remove([o.path]);
        if (error) return N;
        return (data?.length ?? 0) > 0 ? P : V;
      },
    },
    limpiar: async (service, _titular, o) => {
      await service.storage.from(RECIBOS_BUCKET).remove([o.path, o.nuevo]);
      await borrarReciboYPeriodo(service, o.recibo, o.periodo);
    },
    esperado: {
      anon: e(V, N, N, V),
      "empleado-propio": e(P, N, N, V),
      "empleado-ajeno": e(V, N, N, V),
      admin: e(P, N, N, V),
      ...inactivo(e(V, N, N, V)),
      "cambio-forzado-propio": e(P, N, N, V),
    },
  },

  [BUCKET_FIRMAS]: {
    preparar: async (service, titular) => {
      const firma = await firmaMatriz(service, titular.id);
      // Stored again for each cell: the previous cell's cleanup removed it.
      await subir(service, FIRMAS_BUCKET, firma.path, fakePng("matriz original"), "image/png");
      return { path: firma.path, nuevo: rutaFirma(titular.id, 999) };
    },
    estado: async (service, _titular, o) => {
      const bucket = service.storage.from(FIRMAS_BUCKET);
      const [actual, nuevo] = await Promise.all([bucket.download(o.path), bucket.download(o.nuevo)]);
      return {
        actual: actual.data ? await actual.data.text() : null,
        nuevo: nuevo.data ? await nuevo.data.text() : null,
      };
    },
    ops: {
      select: async (c, _l, _t, o) => ((await c.storage.from(FIRMAS_BUCKET).download(o.path)).data ? P : V),
      insert: async (c, _l, _t, o) => {
        const { error } = await c.storage.from(FIRMAS_BUCKET).upload(o.nuevo, fakePng("matriz intento"), { contentType: "image/png" });
        return error ? N : P;
      },
      update: async (c, _l, _t, o) => {
        const { error } = await c.storage.from(FIRMAS_BUCKET).update(o.path, fakePng("matriz cambiado"), { contentType: "image/png" });
        return error ? N : P;
      },
      delete: async (c, _l, _t, o) => {
        const { data, error } = await c.storage.from(FIRMAS_BUCKET).remove([o.path]);
        if (error) return N;
        return (data?.length ?? 0) > 0 ? P : V;
      },
    },
    limpiar: async (service, _titular, o) => {
      await service.storage.from(FIRMAS_BUCKET).remove([o.path, o.nuevo]);
    },
    esperado: {
      anon: e(V, N, N, V),
      "empleado-propio": e(P, N, N, V),
      "empleado-ajeno": e(V, N, N, V),
      admin: e(P, N, N, V),
      ...inactivo(e(V, N, N, V)),
      "cambio-forzado-propio": e(P, N, N, V),
    },
  },
  [BUCKET_LICENCIAS]: {
    preparar: async (service, titular) => {
      const { licencia, path } = await licenciaPermanente(service, titular.id);
      // Stored again for each cell: the previous cell's cleanup removed it.
      await subir(service, LICENCIAS_BUCKET, path, fakePdf("matriz original"), "application/pdf");
      return { path, nuevo: `${titular.id}/${licencia}/${randomUUID()}.pdf` };
    },
    estado: async (service, _titular, o) => {
      const bucket = service.storage.from(LICENCIAS_BUCKET);
      const [actual, nuevo] = await Promise.all([bucket.download(o.path), bucket.download(o.nuevo)]);
      return {
        actual: actual.data ? await actual.data.text() : null,
        nuevo: nuevo.data ? await nuevo.data.text() : null,
      };
    },
    ops: {
      select: async (c, _l, _t, o) => ((await c.storage.from(LICENCIAS_BUCKET).download(o.path)).data ? P : V),
      insert: async (c, _l, _t, o) => {
        const { error } = await c.storage
          .from(LICENCIAS_BUCKET)
          .upload(o.nuevo, fakePdf("matriz intento"), { contentType: "application/pdf" });
        return error ? N : P;
      },
      update: async (c, _l, _t, o) => {
        const { error } = await c.storage
          .from(LICENCIAS_BUCKET)
          .update(o.path, fakePdf("matriz cambiado"), { contentType: "application/pdf" });
        return error ? N : P;
      },
      delete: async (c, _l, _t, o) => {
        const { data, error } = await c.storage.from(LICENCIAS_BUCKET).remove([o.path]);
        if (error) return N;
        return (data?.length ?? 0) > 0 ? P : V;
      },
    },
    limpiar: async (service, _titular, o) => {
      await service.storage.from(LICENCIAS_BUCKET).remove([o.path, o.nuevo]);
    },
    // The owner and an Admin upload (the leave is open); nobody overwrites or
    // removes a proof.
    esperado: {
      anon: e(V, N, N, V),
      "empleado-propio": e(P, P, N, V),
      "empleado-ajeno": e(V, N, N, V),
      admin: e(P, P, N, V),
      ...inactivo(e(V, N, N, V)),
      "cambio-forzado-propio": e(P, P, N, V),
    },
  },
  [BUCKET_COMUNICADOS]: {
    preparar: async (service, titular) => {
      const { comunicado, path } = await comunicadoPermanente(service, titular.id);
      // Stored again for each cell: the previous cell's cleanup removed it.
      await subir(service, COMUNICADOS_BUCKET, path, fakePdf("matriz original"), "application/pdf");
      return { path, nuevo: `${comunicado}/${randomUUID()}.pdf` };
    },
    estado: async (service, _titular, o) => {
      const bucket = service.storage.from(COMUNICADOS_BUCKET);
      const [actual, nuevo] = await Promise.all([bucket.download(o.path), bucket.download(o.nuevo)]);
      return {
        actual: actual.data ? await actual.data.text() : null,
        nuevo: nuevo.data ? await nuevo.data.text() : null,
      };
    },
    ops: {
      select: async (c, _l, _t, o) => ((await c.storage.from(COMUNICADOS_BUCKET).download(o.path)).data ? P : V),
      insert: async (c, _l, _t, o) => {
        const { error } = await c.storage
          .from(COMUNICADOS_BUCKET)
          .upload(o.nuevo, fakePdf("matriz intento"), { contentType: "application/pdf" });
        return error ? N : P;
      },
      update: async (c, _l, _t, o) => {
        const { error } = await c.storage
          .from(COMUNICADOS_BUCKET)
          .update(o.path, fakePdf("matriz cambiado"), { contentType: "application/pdf" });
        return error ? N : P;
      },
      delete: async (c, _l, _t, o) => {
        const { data, error } = await c.storage.from(COMUNICADOS_BUCKET).remove([o.path]);
        if (error) return N;
        return (data?.length ?? 0) > 0 ? P : V;
      },
    },
    limpiar: async (service, _titular, o) => {
      await service.storage.from(COMUNICADOS_BUCKET).remove([o.path, o.nuevo]);
    },
    // Only an Admin uploads; nobody overwrites or removes an attachment.
    esperado: {
      anon: e(V, N, N, V),
      "empleado-propio": e(P, N, N, V),
      "empleado-ajeno": e(V, N, N, V),
      admin: e(P, P, N, V),
      ...inactivo(e(V, N, N, V)),
      "cambio-forzado-propio": e(P, N, N, V),
    },
  },
};

// Runs one cell on fresh target data and returns the outcome with the
// titular's data before and after.
export async function ejecutarCelda(
  service: TypedClient,
  espec: EspecTabla,
  op: Op,
  llamante: Llamante,
  titular: Titular,
): Promise<{ resultado: Resultado; antes: unknown; despues: unknown }> {
  const objetivo = await espec.preparar(service, titular);
  try {
    const antes = await espec.estado(service, titular, objetivo);
    const resultado = await espec.ops[op](llamante.cliente, llamante, titular, objetivo);
    const despues = await espec.estado(service, titular, objetivo);
    return { resultado, antes, despues };
  } finally {
    await espec.limpiar(service, titular, objetivo);
  }
}
