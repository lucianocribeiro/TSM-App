import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listarCuentas } from "@/lib/admin/cuentas";
import { sessionWithRole } from "@/lib/auth/require-role";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { cargarListadoLegajos, type ListadoLegajos } from "@/lib/legajo/admin-legajos";
import { nombreItem, type Opcion } from "@/lib/legajo/laborales";
import { filtrarLegajos, FILTROS_INICIALES, opcionesFiltro, type LegajoListItem } from "@/lib/legajo/listado";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { leerTodo } from "../paginas";
import { alcanza, textoAudiencia, type Audiencia } from "./alcance";
import type { ComunicadoEdicion, ComunicadoGestion, Lecturas, OpcionesFormulario, Persona } from "./tipos";

// The Admin's reads of every announcement, with their own session (RLS lets
// an active Admin read them all). Each loader checks for an active Admin
// itself before reading anything, on top of the page's requireRole and the
// route guard. The Área and Sucursal come from comunicados_audiencia(): no
// API user can select those columns.

type Client = SupabaseClient<Database>;
type Fila = { id: string; audiencia: Audiencia["audiencia"] };

async function leerAudiencias(client: Client): Promise<((fila: Fila) => Audiencia) | null> {
  const [items, destinatarios] = await Promise.all([
    leerTodo((desde, hasta) => client.rpc("comunicados_audiencia").order("comunicado_id").range(desde, hasta)),
    leerTodo((desde, hasta) =>
      client.from("comunicado_destinatarios").select("comunicado_id, profile_id").order("comunicado_id").order("profile_id").range(desde, hasta),
    ),
  ]);
  if (!items || !destinatarios) return null;
  const porId = new Map(items.map((item) => [item.comunicado_id, item]));
  const personas = new Map<string, Set<string>>();
  for (const { comunicado_id, profile_id } of destinatarios) {
    const grupo = personas.get(comunicado_id) ?? new Set();
    personas.set(comunicado_id, grupo.add(profile_id));
  }
  return ({ id, audiencia }) => ({
    audiencia,
    areaId: porId.get(id)?.area_id ?? null,
    sucursalId: porId.get(id)?.sucursal_id ?? null,
    destinatarios: personas.get(id) ?? new Set(),
  });
}

// People as shown, in the order of Legajos (surname, then name); those
// without a name last, by their email. Emails exist only in Auth: they are
// looked up only when a name is missing.
async function ordenarPersonas(legajos: readonly LegajoListItem[]): Promise<{ legajo: LegajoListItem; nombre: string }[]> {
  const conNombre = filtrarLegajos(legajos.filter((legajo) => legajo.nombre), { ...FILTROS_INICIALES, mostrarBajas: true });
  const sinNombre = legajos.filter((legajo) => !legajo.nombre);
  const emails = new Map<string, string>();
  if (sinNombre.length > 0) {
    const cuentas = await listarCuentas();
    for (const cuenta of cuentas.ok ? (cuentas.data ?? []) : []) emails.set(cuenta.id, cuenta.email);
  }
  const alFinal = sinNombre
    .map((legajo) => ({ legajo, nombre: emails.get(legajo.profileId) || copyComunicadosAdmin.audiencia.sinNombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es-AR"));
  return [...conNombre.map((legajo) => ({ legajo, nombre: legajo.nombre ?? "" })), ...alFinal];
}

// Every announcement, newest first. Null when the caller is not an active
// Admin or a read fails.
export async function cargarGestion(): Promise<ComunicadoGestion[] | null> {
  if (!(await sessionWithRole("admin"))) return null;
  const client = await createClient();
  const [filas, audienciaDe, lecturas, listado] = await Promise.all([
    leerTodo((desde, hasta) =>
      client
        .from("comunicados")
        .select("id, titulo, audiencia, version, publicado_en, editado_en, comunicado_adjuntos(id, nombre, subido_en)")
        .order("publicado_en", { ascending: false })
        .order("id")
        .order("subido_en", { referencedTable: "comunicado_adjuntos" })
        .order("nombre", { referencedTable: "comunicado_adjuntos" })
        .order("id", { referencedTable: "comunicado_adjuntos" })
        .range(desde, hasta),
    ),
    leerAudiencias(client),
    leerTodo((desde, hasta) =>
      client
        .from("comunicado_lecturas")
        .select("comunicado_id, profile_id, version")
        .order("comunicado_id")
        .order("profile_id")
        .order("version")
        .range(desde, hasta),
    ),
    cargarListadoLegajos(),
  ]);
  if (!filas || !audienciaDe || !lecturas || !listado) return null;

  const leidas = new Set(lecturas.map((lectura) => `${lectura.comunicado_id} ${lectura.version} ${lectura.profile_id}`));
  const items = new Map(listado.items.map((item) => [item.id, nombreItem(item)]));
  return filas.map((fila) => {
    const audiencia = audienciaDe(fila);
    const alcance = listado.legajos.filter((cuenta) => alcanza(audiencia, cuenta));
    return {
      id: fila.id,
      titulo: fila.titulo,
      audiencia: textoAudiencia(audiencia, (id) => items.get(id)),
      publicadoEn: fila.publicado_en,
      editadoEn: fila.editado_en,
      adjuntos: fila.comunicado_adjuntos.map(({ id, nombre }) => ({ id, nombre })),
      leyeron: alcance.filter((cuenta) => leidas.has(`${fila.id} ${fila.version} ${cuenta.profileId}`)).length,
      alcance: alcance.length,
    };
  });
}

// Who read the current version, by when, and who of those who see it today
// has not.
export async function cargarLecturas(id: string): Promise<Lecturas | "no-encontrado" | null> {
  if (!(await sessionWithRole("admin"))) return null;
  const client = await createClient();
  const [{ data, error }, audienciaDe, listado] = await Promise.all([
    client.from("comunicados").select("id, titulo, audiencia, version").eq("id", id).maybeSingle(),
    leerAudiencias(client),
    cargarListadoLegajos(),
  ]);
  if (error || !audienciaDe || !listado) return null;
  if (!data) return "no-encontrado";
  const lecturas = await leerTodo((desde, hasta) =>
    client
      .from("comunicado_lecturas")
      .select("profile_id, leido_en")
      .eq("comunicado_id", id)
      .eq("version", data.version)
      .order("leido_en")
      .order("profile_id")
      .range(desde, hasta),
  );
  if (!lecturas) return null;

  const audiencia = audienciaDe(data);
  const personas = await ordenarPersonas(listado.legajos.filter((cuenta) => alcanza(audiencia, cuenta)));
  const nombres = new Map(personas.map(({ legajo, nombre }) => [legajo.profileId, nombre]));
  const leyeron = lecturas.flatMap(({ profile_id, leido_en }) => {
    const nombre = nombres.get(profile_id);
    return nombre === undefined ? [] : [{ nombre, leidoEn: leido_en }];
  });
  const ya = new Set(lecturas.map((lectura) => lectura.profile_id));
  return { titulo: data.titulo, leyeron, faltan: personas.filter(({ legajo }) => !ya.has(legajo.profileId)).map(({ nombre }) => nombre) };
}

const aPersona = ({ legajo, nombre }: { legajo: LegajoListItem; nombre: string }): Persona => ({
  id: legajo.profileId,
  nombre,
  numeroLegajo: legajo.numeroLegajo,
  activa: legajo.estadoCuenta === "activa",
});

// A list's options, as Legajos' filters: the ones offered in Configuración
// plus the inactive ones a legajo still has; and the one the announcement
// already names, whatever its state.
function opciones({ items, legajos }: ListadoLegajos, lista: "area" | "sucursal", actual: string | null): Opcion[] {
  const base = opcionesFiltro(items, legajos, lista);
  const suya = actual && !base.some((opcion) => opcion.value === actual) ? items.find((item) => item.id === actual) : undefined;
  return suya ? [...base, { value: suya.id, label: nombreItem(suya) }] : base;
}

export async function cargarOpciones(): Promise<OpcionesFormulario | null> {
  if (!(await sessionWithRole("admin"))) return null;
  const listado = await cargarListadoLegajos();
  if (!listado) return null;
  const personas = await ordenarPersonas(listado.legajos.filter((legajo) => legajo.estadoCuenta === "activa"));
  return { areas: opciones(listado, "area", null), sucursales: opciones(listado, "sucursal", null), personas: personas.map(aPersona) };
}

export async function cargarEdicion(
  id: string,
): Promise<{ comunicado: ComunicadoEdicion; opciones: OpcionesFormulario } | "no-encontrado" | null> {
  if (!(await sessionWithRole("admin"))) return null;
  const client = await createClient();
  const [{ data, error }, audienciaDe, listado] = await Promise.all([
    client
      .from("comunicados")
      .select("id, titulo, cuerpo, audiencia, comunicado_adjuntos(id, nombre, subido_en)")
      .eq("id", id)
      .order("subido_en", { referencedTable: "comunicado_adjuntos" })
      .order("nombre", { referencedTable: "comunicado_adjuntos" })
      .order("id", { referencedTable: "comunicado_adjuntos" })
      .maybeSingle(),
    leerAudiencias(client),
    cargarListadoLegajos(),
  ]);
  if (error || !audienciaDe || !listado) return null;
  if (!data) return "no-encontrado";

  const { areaId, sucursalId, destinatarios } = audienciaDe(data);
  // Active accounts to choose from, and the chosen ones in any state.
  const personas = (
    await ordenarPersonas(listado.legajos.filter((legajo) => legajo.estadoCuenta === "activa" || destinatarios.has(legajo.profileId)))
  ).map(aPersona);
  return {
    comunicado: {
      id: data.id,
      campos: {
        titulo: data.titulo,
        cuerpo: data.cuerpo,
        audiencia: data.audiencia,
        area: areaId ?? "",
        sucursal: sucursalId ?? "",
        personas: [...destinatarios],
      },
      elegidas: personas.filter((persona) => destinatarios.has(persona.id)),
      adjuntos: data.comunicado_adjuntos.map(({ id: adjuntoId, nombre }) => ({ id: adjuntoId, nombre })),
    },
    opciones: {
      areas: opciones(listado, "area", areaId),
      sucursales: opciones(listado, "sucursal", sucursalId),
      personas: personas.filter((persona) => persona.activa),
    },
  };
}
