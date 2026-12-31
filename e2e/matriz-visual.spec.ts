import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { copy } from "../src/lib/copy/es-AR";
import { copyAusencias } from "../src/lib/copy/ausencias";
import { copyComunicadosAdmin } from "../src/lib/copy/comunicados-admin";
import { copyLicencias } from "../src/lib/copy/licencias";
import { copyLicenciasAdmin } from "../src/lib/copy/licencias-admin";
import { copyMisRecibos } from "../src/lib/copy/mis-recibos";
import { copyRecibos } from "../src/lib/copy/recibos";
import { copyTiposRecibo } from "../src/lib/copy/tipos-recibo";
import type { TipoRecibo } from "../src/lib/recibos/tipo-recibo";
import { pdfConTexto } from "../tests/pdf-minimo";
import { formatCopy } from "../src/lib/copy/format";
import { THEME_COOKIE, type Theme } from "../src/lib/theme/theme";
import { adminNuevo, altaAfipCargada, empleadoCompleto, registro, solicitudPendiente } from "./datos";
import { fillLogin, loginAs } from "./helpers";
import { assertNoSecretOnPage } from "./secrets";
import {
  archivoReemplazado,
  firmaRegistrada,
  firmadoConServicio,
  mesAleatorio,
  periodoPublicado,
  reciboEnPeriodo,
  reciboPublicado,
} from "./recibos-datos";
import { createE2EUser, fillLaboral, fillLegajo, itemIdE2E, localServiceClient, seedAdminClient } from "./service";

// F1-11B, GAP-08 (partial): the main screens in light and dark, at desktop
// (1280px) and mobile (390px) widths. Screenshots go to VISUAL_DIR, uploaded
// by CI as the e2e-visual-matrix artifact for review; no pixel comparison.
// What passes or fails here:
// - for every screen and combination, the theme asked for (theme cookie,
//   rendered by the server) is the one applied: data-theme on <html>, the
//   --bg token and the body background; and the browser logs no console
//   error and no page error;
// - per screen, in its own test, the page does not scroll sideways at 390px.

const VISUAL_DIR = "test-results/visual-matrix";
const ANCHOS = [
  { ancho: 1280, alto: 800 },
  { ancho: 390, alto: 844 },
] as const;
const TEMAS: Theme[] = ["light", "dark"];
// The --bg token of src/app/globals.css and its computed body background.
const FONDO: Record<Theme, { token: string; body: string }> = {
  light: { token: "#f3f2f2", body: "rgb(243, 242, 242)" },
  dark: { token: "#000418", body: "rgb(0, 4, 24)" },
};

const cuentas = registro();
// CR-5: the Área and Puesto created for the Sucursal por defecto screen.
const MARCA = `Visual CR5 ${randomUUID().slice(0, 8)}`;
// F3-08: the announcements of these screens, deleted at the end.
const comunicados: string[] = [];
test.afterAll(async () => {
  if (comunicados.length > 0) {
    const admin = await seedAdminClient();
    for (const id of comunicados) {
      const { data: paths } = await admin.rpc("comunicado_borrar", { p_id: id });
      if (paths?.length) await localServiceClient().storage.from("comunicados").remove(paths);
    }
  }
  await cuentas.limpiar();
  const service = localServiceClient();
  await service.from("catalogo_items").delete().like("nombre", `${MARCA}%`).eq("lista", "puesto");
  await service.from("catalogo_items").delete().like("nombre", `${MARCA}%`);
});

function baseURL(): string {
  const url = test.info().project.use.baseURL;
  if (!url) throw new Error("baseURL is required");
  return url;
}

function registrarErrores(page: Page, errores: string[]) {
  page.on("console", (message) => {
    if (message.type() === "error") errores.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errores.push(`page: ${error.message}`));
}

async function comprobarYCapturar(page: Page, nombre: string, ancho: number, tema: Theme, recorte?: Pantalla["recorte"]) {
  const combinacion = `${nombre} ${ancho}px ${tema}`;
  await expect(page.locator("html"), combinacion).toHaveAttribute("data-theme", tema);
  const aplicado = await page.evaluate(() => ({
    token: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim().toLowerCase(),
    body: getComputedStyle(document.body).backgroundColor,
  }));
  expect(aplicado, combinacion).toEqual(FONDO[tema]);
  await assertNoSecretOnPage(page);
  await page.addStyleTag({ content: "*, *::before, *::after, *::backdrop { transition: none !important; }" });
  const franja = await recorte?.(page);
  await page.screenshot({
    path: `${VISUAL_DIR}/${nombre}-${ancho}-${tema}.png`,
    fullPage: true,
    ...(franja ? { clip: { x: 0, y: franja.y, width: ancho, height: franja.alto } } : {}),
  });
}

// The page does not scroll sideways. On failure, the message names the
// elements that reach past the page edge.
async function sinScrollHorizontal(page: Page, combinacion: string) {
  const scroll = await page.evaluate(() => {
    const client = document.documentElement.clientWidth;
    // The innermost ones, with their position: an absolutely positioned
    // element escapes a scrolling box that is not its containing block.
    const culpables: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.right <= client + 1) continue;
      if (Array.from(el.children).some((hijo) => hijo.getBoundingClientRect().right > client + 1)) continue;
      const id = el.dataset.testid ? `[data-testid=${el.dataset.testid}]` : "";
      const label = el.getAttribute("aria-label") ? ` aria-label="${el.getAttribute("aria-label")}"` : "";
      culpables.push(`<${el.tagName.toLowerCase()}${id}${label} class="${el.className}"> position=${getComputedStyle(el).position} right=${Math.round(rect.right)}`);
    }
    return { scroll: document.documentElement.scrollWidth, client, culpables: culpables.slice(0, 6) };
  });
  expect(scroll.scroll, `${combinacion}: horizontal scroll; ${scroll.culpables.join(" | ")}`).toBeLessThanOrEqual(scroll.client);
}

// Screens reached once, then reloaded for every width and theme. trasCargar
// brings the screen back to the state shown after each reload (an open form).
type Pantalla = {
  nombre: string;
  abrir: (page: Page) => Promise<void>;
  trasCargar?: (page: Page) => Promise<void>;
  lista: (page: Page) => Locator;
  // A band of the page to capture, for a screen inside a long page.
  recorte?: (page: Page) => Promise<{ y: number; alto: number }>;
};

// From just above an element to the end of the page.
async function desde(page: Page, elemento: Locator) {
  const caja = (await elemento.boundingBox())!;
  const { scroll, total } = await page.evaluate(() => ({ scroll: window.scrollY, total: document.documentElement.scrollHeight }));
  const y = Math.max(0, Math.floor(caja.y + scroll - 24));
  return { y, alto: total - y };
}

// F2-04: an Admin on a draft receipts period with one named employee row.
// CR-8: tipos seeds those receipts for the employee (one line each), and
// sinDni adds an account without a DNI in its legajo (no upload controls).
async function abrirRecibos(page: Page, etiqueta: string, { tipos = [] as TipoRecibo[], sinDni = false } = {}): Promise<string> {
  const admin = await adminNuevo(`visual-${etiqueta}`, cuentas.add);
  const empleado = await createE2EUser(`visual-${etiqueta}-empleado`);
  cuentas.add(empleado.id);
  const nombre = `Visual ${randomUUID().slice(0, 6)}`;
  await fillLegajo(empleado.id, { nombres: nombre, apellido: "Recibos", dni: "27333444" });
  if (sinDni) {
    const otro = await createE2EUser(`visual-${etiqueta}-sin-dni`);
    cuentas.add(otro.id);
    await fillLegajo(otro.id, { nombres: nombre, apellido: "Sin DNI", dni: null });
  }
  const service = localServiceClient();
  let periodo: { id: string; anio: number; mes: number } | null = null;
  for (let intento = 0; intento < 50 && !periodo; intento++) {
    const { data } = await service
      .from("recibo_periodos")
      .insert({ anio: 2030 + Math.floor(Math.random() * 70), mes: mesAleatorio(), created_by: admin.id })
      .select("id, anio, mes")
      .single();
    periodo = data;
  }
  expect(periodo).not.toBeNull();
  for (const tipo of tipos) await reciboEnPeriodo(periodo!, empleado.id, admin.id, tipo);
  await loginAs(page, admin);
  await page.goto(`/recibos?periodo=${periodo!.id}`);
  return `${nombre} Recibos`;
}
let filaVisual = "";

// CR-8: the first Sueldo through "Agregar recibo", later ones through the line's Reemplazar.
async function subirVisual(page: Page, nombre: string, lineas: string[]) {
  const fila = page.getByRole("listitem", { name: nombre });
  // Rendered first, so a missing line really means "no Sueldo yet".
  await expect(fila).toBeVisible();
  const existente = fila.locator('[data-testid="linea-recibo"][data-tipo="sueldo"]');
  const destino = (await existente.count()) > 0 ? existente : fila.getByTestId("agregar-recibo");
  await destino.locator('input[type="file"]').setInputFiles({ name: "recibo.pdf", mimeType: "application/pdf", buffer: pdfConTexto(lineas) });
}

// F2-05: an Empleado on Mis Recibos with one pending receipt, and a
// registered signature when asked.
// varios (CR-8): one period with Sueldo, Vacaciones and Aguinaldo. comoAdmin
// (CR-8): the same screen for an Admin with their own receipt. Returns the
// label of the last item seeded when there are several.
async function abrirMisRecibos(page: Page, etiqueta: string, { conRecibo = true, conFirma = false, varios = false, comoAdmin = false } = {}) {
  const admin = await adminNuevo(`visual-${etiqueta}-admin`, cuentas.add);
  const titular = comoAdmin ? await adminNuevo(`visual-${etiqueta}-titular`, cuentas.add) : await createE2EUser(`visual-${etiqueta}`);
  if (!comoAdmin) cuentas.add(titular.id);
  await fillLegajo(titular.id, { nombres: "Visual", apellido: comoAdmin ? "Admin Mis Recibos" : "Mis Recibos" });
  let ultimo = "";
  if (varios) {
    const periodo = await periodoPublicado(admin.id);
    for (const tipo of ["sueldo", "vacaciones", "aguinaldo"] as const) {
      const recibo = await reciboEnPeriodo(periodo, titular.id, admin.id, tipo);
      ultimo = formatCopy(copyMisRecibos.lista.item, { tipo: copyTiposRecibo.completo[tipo], periodo: recibo.etiqueta });
    }
  } else if (conRecibo) await reciboPublicado(titular.id, admin.id);
  if (conFirma) await firmaRegistrada(titular.id);
  await loginAs(page, titular);
  await page.goto("/mis-recibos");
  return ultimo;
}
let misRecibosVarios = "";
const misRecibos = copyMisRecibos;

// F2-06: an Admin on Estado de firmas for a published period with a signed
// receipt (with a replaced file and a DNI override) and a pending one; with
// detalle, the signed receipt's detail is open (from the URL, so it survives
// every reload). varios (CR-8): the signer also has pending Vacaciones and
// Aguinaldo receipts.
async function abrirEstado(page: Page, etiqueta: string, { detalle = false, varios = false } = {}): Promise<string> {
  const admin = await adminNuevo(`visual-${etiqueta}`, cuentas.add);
  await fillLegajo(admin.id, { nombres: "Visual", apellido: "Admin Estado" });
  const sufijo = randomUUID().slice(0, 6);
  const firmante = await createE2EUser(`visual-${etiqueta}-firmante`);
  const pendiente = await createE2EUser(`visual-${etiqueta}-pendiente`);
  cuentas.add(firmante.id);
  cuentas.add(pendiente.id);
  await fillLegajo(firmante.id, { nombres: `Visual ${sufijo}`, apellido: "Firmado" });
  await fillLegajo(pendiente.id, { nombres: `Visual ${sufijo}`, apellido: "Pendiente" });
  const periodo = await periodoPublicado(admin.id);
  const recibo = await reciboEnPeriodo(periodo, firmante.id, admin.id);
  if (varios) {
    await reciboEnPeriodo(periodo, firmante.id, admin.id, "vacaciones");
    await reciboEnPeriodo(periodo, firmante.id, admin.id, "aguinaldo");
  }
  await archivoReemplazado({ id: recibo.id, periodoId: periodo.id }, firmante.id, admin.id);
  const override = await localServiceClient()
    .from("recibo_overrides")
    .insert({ recibo_id: recibo.id, motivo: "no_verificable", archivo_path: recibo.path, admin_id: admin.id });
  expect(override.error).toBeNull();
  await firmadoConServicio(recibo.id, firmante.id);
  await reciboEnPeriodo(periodo, pendiente.id, admin.id);
  await loginAs(page, admin);
  await page.goto(`/recibos/estado?periodo=${periodo.id}${detalle ? `&recibo=${recibo.id}` : ""}`);
  return `Visual ${sufijo} Firmado`;
}
let estadoVisual = "";

// CR-9: Estado de firmas of a draft period (no receipts): "Descargar todos"
// disabled, with its reason.
async function abrirEstadoBorrador(page: Page, etiqueta: string) {
  const admin = await adminNuevo(`visual-${etiqueta}`, cuentas.add);
  const service = localServiceClient();
  let periodo: string | null = null;
  for (let intento = 0; intento < 50 && !periodo; intento++) {
    const { data } = await service
      .from("recibo_periodos")
      .insert({ anio: 2030 + Math.floor(Math.random() * 70), mes: mesAleatorio(), created_by: admin.id })
      .select("id")
      .single();
    periodo = data?.id ?? null;
  }
  expect(periodo).not.toBeNull();
  await loginAs(page, admin);
  await page.goto(`/recibos/estado?periodo=${periodo}`);
}

// CR-10: Configuración → Recibos de sueldo, with an account that has a
// receipt (switch on and disabled, with its message) and one without (its
// switch opens the exclude confirmation). Returns the latter's name.
async function abrirInclusion(page: Page, etiqueta: string): Promise<string> {
  const sufijo = randomUUID().slice(0, 6);
  const admin = await adminNuevo(`visual-${etiqueta}`, cuentas.add);
  const conRecibo = await createE2EUser(`visual-${etiqueta}-con-recibo`);
  cuentas.add(conRecibo.id);
  await fillLegajo(conRecibo.id, { nombres: `Rita ${sufijo}`, apellido: "Visual Conrecibo", dni: "93456781" });
  const libre = await createE2EUser(`visual-${etiqueta}-libre`);
  cuentas.add(libre.id);
  await fillLegajo(libre.id, { nombres: `Elsa ${sufijo}`, apellido: "Visual Libre", dni: "93456782" });
  await reciboEnPeriodo(await periodoPublicado(admin.id), conRecibo.id, admin.id);
  await loginAs(page, admin);
  await page.goto("/configuracion/recibos");
  return `Elsa ${sufijo} Visual Libre`;
}
let inclusionVisual = "";

// F3-04: an Empleado with leaves in the given states, each with its history,
// written as the leave functions would. Returns the leaves' ids, in order.
type EstadoLicencia = "pendiente" | "comprobante_pedido" | "aprobada" | "rechazada" | "cancelada";
const MOTIVOS: Partial<Record<EstadoLicencia, string>> = {
  comprobante_pedido: "Necesitamos el certificado médico con la fecha del turno.",
  rechazada: "En esas fechas ya hay dos personas de tu sucursal de vacaciones. Pedila para otra semana.",
};
const TIPOS_LICENCIA = ["salud", "vacaciones", "examen", "maternidad_paternidad", "fallecimiento_familiar"] as const;

async function abrirLicencias(page: Page, etiqueta: string, estados: readonly EstadoLicencia[]): Promise<string[]> {
  const admin = await adminNuevo(`visual-${etiqueta}-admin`, cuentas.add);
  const empleado = await createE2EUser(`visual-${etiqueta}`);
  cuentas.add(empleado.id);
  const ids = await sembrarLicencias(empleado, admin, estados);
  await loginAs(page, empleado);
  await page.goto("/mis-licencias");
  return ids;
}

async function sembrarLicencias(empleado: { id: string }, admin: { id: string }, estados: readonly EstadoLicencia[]): Promise<string[]> {
  const service = localServiceClient();
  const ids: string[] = [];
  for (const [i, estado] of estados.entries()) {
    const mes = String(9 - i).padStart(2, "0");
    const { data, error } = await service
      .from("licencias")
      .insert({ empleado_id: empleado.id, tipo: TIPOS_LICENCIA[i], desde: `2026-${mes}-07`, hasta: `2026-${mes}-${11 + i}`, estado, nota: "Tengo turno a la mañana." })
      .select("id")
      .single();
    expect(error).toBeNull();
    const id = data!.id;
    ids.push(id);
    const linea = { licencia_id: id, actor_id: empleado.id, estado_nuevo: "pendiente" as const, creado_en: `2026-${mes}-01T13:00:00Z` };
    expect((await service.from("licencia_historial").insert(linea)).error).toBeNull();
    if (estado !== "pendiente") {
      const cambio = await service.from("licencia_historial").insert({
        licencia_id: id,
        actor_id: estado === "cancelada" ? empleado.id : admin.id,
        estado_anterior: "pendiente",
        estado_nuevo: estado,
        comentario: MOTIVOS[estado] ?? null,
        creado_en: `2026-${mes}-02T14:30:00Z`,
      });
      expect(cambio.error).toBeNull();
    }
    const comprobante = await service
      .from("licencia_comprobantes")
      .insert({ licencia_id: id, archivo_path: `${empleado.id}/${id}/${randomUUID()}.pdf`, subido_por: empleado.id });
    expect(comprobante.error).toBeNull();
  }
  return ids;
}

// F3-05: an Admin and an employee, both with a name, and the employee's
// leaves in the given states. Signed in as the Admin.
async function abrirLicenciasAdmin(page: Page, etiqueta: string, estados: readonly EstadoLicencia[]) {
  const admin = await adminNuevo(`visual-${etiqueta}-admin`, cuentas.add);
  await fillLegajo(admin.id, { nombres: "Marta", apellido: "Visual Admin" });
  const empleado = await empleadoCompleto(`visual-${etiqueta}`, cuentas.add);
  const ids = await sembrarLicencias(empleado, admin, estados);
  await loginAs(page, admin);
  return { admin, empleado, ids };
}

// The inbox lists every open item, oldest first: these four come before any
// other test's.
async function abrirBandeja(page: Page) {
  const { admin, empleado } = await abrirLicenciasAdmin(page, "bandeja", []);
  await solicitudPendiente(empleado, [{ campo: "telefono_celular", valor_propuesto: "11 2222-3333" }], "2020-01-02T12:00:00Z");
  const abiertas = await localServiceClient().from("licencias").insert([
    { empleado_id: empleado.id, tipo: "vacaciones", desde: "2027-02-01", hasta: "2027-02-14", estado: "pendiente", creada_en: "2020-01-03T12:00:00Z" },
    { empleado_id: empleado.id, tipo: "examen", desde: "2027-03-08", hasta: "2027-03-08", estado: "comprobante_pedido", creada_en: "2020-01-04T12:00:00Z" },
    { empleado_id: admin.id, tipo: "salud", desde: "2027-02-10", hasta: "2027-02-11", estado: "pendiente", creada_en: "2020-01-05T12:00:00Z" },
  ]);
  expect(abiertas.error).toBeNull();
  await page.goto("/aprobaciones");
}

// F3-06: a month with every type of leave, one that comes from the month
// before, one that goes on in the next, and a deactivated account. Leaves
// stay in the database, so each test and retry has its own January: these
// all start on a Friday, and the two screens show the same month.
const ENEROS = [2044, 2049, 2055, 2066, 2072, 2077, 2083, 2094];
async function abrirAusencias(page: Page, etiqueta: string) {
  const { title, retry } = test.info();
  const anio = ENEROS[(etiqueta === "ausencias" ? 0 : 1) + (title.startsWith("visual") ? 0 : 2) + 4 * Math.min(retry, 1)];
  const fecha = (dia: number) => new Date(Date.UTC(anio, 0, dia)).toISOString().slice(0, 10);
  const personas = [
    { nombres: "Ana", licencias: [["vacaciones", 6, 17], ["examen", 23, 23]] },
    { nombres: "Bruno", area: { area: "Administración", puesto: "Otros" }, licencias: [["salud", -2, 4], ["maternidad_paternidad", 20, 40]] },
    { nombres: "Carla", desactivada: true, licencias: [["vacaciones", 12, 14]] },
    { nombres: "Diego", licencias: [["matrimonio", 8, 17], ["fallecimiento_familiar", 25, 27]] },
  ] as const;
  const service = localServiceClient();
  for (const persona of personas) {
    const empleado = await empleadoCompleto(`visual-${etiqueta}`, cuentas.add);
    await fillLegajo(empleado.id, { nombres: persona.nombres, apellido: "Prueba Visual" });
    if ("area" in persona) await fillLaboral(empleado.id, { numero_legajo: `VA-${empleado.id.slice(0, 8)}`, ...persona.area });
    const { error } = await service.from("licencias").insert(
      persona.licencias.map(([tipo, desde, hasta]) => ({ empleado_id: empleado.id, tipo, desde: fecha(desde), hasta: fecha(hasta), estado: "aprobada" as const })),
    );
    expect(error).toBeNull();
    if ("desactivada" in persona) expect((await service.from("profiles").update({ estado_cuenta: "inactiva" }).eq("id", empleado.id)).error).toBeNull();
  }
  await loginAs(page, await adminNuevo(`visual-${etiqueta}-admin`, cuentas.add));
  await page.goto(`/ausencias?mes=${fecha(1).slice(0, 7)}`);
}

// F3-08: announcements for chosen people, so no other test's account gets
// them. dia: of December 2026; editado: published again that day.
const TEXTO_COMUNICADO = [
  "Desde el lunes 4 de enero cambiamos el horario de atención al público en todas las sucursales.",
  "De lunes a viernes abrimos de 8 a 16. Los sábados, de 8 a 12.",
  "En los adjuntos está el detalle por sucursal y el cronograma de guardias.\nSi tenés dudas, hablá con tu responsable.",
].join("\n\n");
// One short and one long (CR-12).
const NOMBRES_ADJUNTOS = [
  "Cronograma de guardias.pdf",
  "Detalle_de_horarios_por_sucursal_y_por_sector_para_la_temporada_de_verano_2027_version_final_revisada_por_administracion.pdf",
];
type ComunicadoVisual = { titulo: string; dia: number; personas: string[]; editado?: number; adjuntos?: number; leyeron?: string[] };
async function comunicadoVisual(adminId: string, { titulo, dia, personas, editado, adjuntos = 0, leyeron = [] }: ComunicadoVisual): Promise<string> {
  const service = localServiceClient();
  const id = randomUUID();
  const fecha = (d: number) => new Date(Date.UTC(2026, 11, d, 13, 5)).toISOString();
  const version = editado ? 2 : 1;
  const { error } = await service.from("comunicados").insert({
    id,
    titulo,
    cuerpo: TEXTO_COMUNICADO,
    audiencia: "personas",
    publicado_por: adminId,
    publicado_en: fecha(dia),
    ...(editado ? { version, editado_por: adminId, editado_en: fecha(editado) } : {}),
  });
  expect(error).toBeNull();
  comunicados.push(id);
  expect((await service.from("comunicado_destinatarios").insert(personas.map((profile_id) => ({ comunicado_id: id, profile_id })))).error).toBeNull();
  for (let i = 0; i < adjuntos; i++) {
    const archivo_path = `${id}/${randomUUID()}.pdf`;
    const subida = await service.storage.from("comunicados").upload(archivo_path, Buffer.from("%PDF-1.4 visual"), { contentType: "application/pdf" });
    expect(subida.error).toBeNull();
    expect((await service.from("comunicado_adjuntos").insert({ comunicado_id: id, archivo_path, nombre: NOMBRES_ADJUNTOS[i], subido_por: adminId })).error).toBeNull();
  }
  if (leyeron.length > 0) {
    const lecturas = leyeron.map((profile_id, i) => ({ comunicado_id: id, profile_id, version, leido_en: fecha((editado ?? dia) + i + 1) }));
    expect((await service.from("comunicado_lecturas").insert(lecturas)).error).toBeNull();
  }
  return id;
}
async function personasVisuales(label: string, nombres: string[]) {
  const personas = [];
  for (const nombre of nombres) {
    const persona = await empleadoCompleto(label, cuentas.add);
    await fillLegajo(persona.id, { nombres: nombre });
    personas.push({ ...persona, nombre: `${nombre} ${persona.apellido}` });
  }
  return personas;
}
let paraElegir: Awaited<ReturnType<typeof personasVisuales>> = [];

const abrirMotivo = async (page: Page) => {
  await page.getByRole("button", { name: copyLicenciasAdmin.detalle.rechazar, exact: true }).click();
  await page.getByLabel(copyLicenciasAdmin.motivo.label, { exact: true }).fill(MOTIVOS.rechazada!);
};

const PANTALLAS: Pantalla[] = [
  {
    nombre: "login",
    abrir: async (page) => {
      await page.goto("/login");
    },
    lista: (page) => page.getByRole("heading", { level: 1, name: copy.auth.login.title }),
  },
  {
    nombre: "cambiar-password",
    abrir: async (page) => {
      const user = await createE2EUser("visual-forzado");
      cuentas.add(user.id);
      expect((await localServiceClient().from("profiles").update({ debe_cambiar_password: true }).eq("id", user.id)).error).toBeNull();
      await fillLogin(page, user.email, user.password);
      await expect(page).toHaveURL(/\/cambiar-password$/);
    },
    lista: (page) => page.getByRole("heading", { level: 1, name: copy.password.title }),
  },
  {
    nombre: "mi-legajo-con-datos",
    abrir: async (page) => loginAs(page, await empleadoCompleto("visual-mi-legajo", cuentas.add)),
    lista: (page) => page.getByTestId("grupo-A"),
  },
  {
    nombre: "mi-legajo-vacio",
    abrir: async (page) => {
      const user = await createE2EUser("visual-vacio");
      cuentas.add(user.id);
      await loginAs(page, user);
    },
    lista: (page) => page.getByText(copy.miLegajo.vacio.title, { exact: true }),
  },
  {
    nombre: "legajos",
    abrir: async (page) => {
      await loginAs(page, await adminNuevo("visual-legajos", cuentas.add));
      await page.goto("/legajos");
    },
    // With the cards "Recibos sin firmar" (F2-06) and "En licencia" (F3-06).
    trasCargar: (page) => expect(page.locator('[data-kpi="recibos-sin-firmar"]')).toBeVisible(),
    lista: (page) => page.locator('[data-kpi="en-licencia"]'),
  },
  {
    nombre: "legajo-detalle",
    abrir: async (page) => {
      const emp = await empleadoCompleto("visual-detalle", cuentas.add);
      await loginAs(page, await adminNuevo("visual-detalle-admin", cuentas.add));
      await page.goto(`/legajos/${emp.id}`);
    },
    lista: (page) => page.getByTestId("grupo-E"),
  },
  // CR-2: group E as a form of Configuración dropdowns.
  {
    nombre: "legajo-detalle-laborales",
    abrir: async (page) => {
      const emp = await empleadoCompleto("visual-laborales", cuentas.add);
      await loginAs(page, await adminNuevo("visual-laborales-admin", cuentas.add));
      await page.goto(`/legajos/${emp.id}`);
    },
    trasCargar: async (page) => {
      await page.getByTestId("grupo-E").getByRole("button", { name: copy.miLegajo.editar }).click();
    },
    lista: (page) => page.getByTestId("grupo-E").getByRole("combobox", { name: /Puesto/ }),
  },
  // CR-5: group E with Convenio "No": Tarea and Categoría disabled.
  {
    nombre: "legajo-detalle-sin-convenio",
    abrir: async (page) => {
      const emp = await empleadoCompleto("visual-sin-convenio", cuentas.add);
      await fillLaboral(emp.id, { numero_legajo: `V5-${emp.id.slice(0, 8)}`, convenio: "No", tarea: null, categoria: null });
      await loginAs(page, await adminNuevo("visual-sin-convenio-admin", cuentas.add));
      await page.goto(`/legajos/${emp.id}`);
    },
    trasCargar: async (page) => {
      await page.getByTestId("grupo-E").getByRole("button", { name: copy.miLegajo.editar }).click();
    },
    lista: (page) => page.getByTestId("grupo-E").getByRole("combobox", { name: /Tarea/ }),
  },
  // CR-3: the documents with an Alta de AFIP, download only for the
  // employee, and among the Admin's documents in the legajo.
  {
    nombre: "mi-legajo-documentos",
    abrir: async (page) => {
      const emp = await empleadoCompleto("visual-documentos", cuentas.add);
      const admin = await adminNuevo("visual-documentos-admin", cuentas.add);
      await altaAfipCargada(emp, admin.id, "visual-alta-afip");
      await loginAs(page, emp);
    },
    lista: (page) => page.getByTestId("documento-alta_afip").getByRole("button", { name: copy.miLegajo.documentos.descargar }),
  },
  {
    nombre: "legajo-detalle-documentos",
    abrir: async (page) => {
      const emp = await empleadoCompleto("visual-detalle-documentos", cuentas.add);
      const admin = await adminNuevo("visual-detalle-documentos-admin", cuentas.add);
      await altaAfipCargada(emp, admin.id, "visual-alta-afip-admin");
      await loginAs(page, admin);
      await page.goto(`/legajos/${emp.id}`);
    },
    lista: (page) => page.getByTestId("documento-alta_afip").getByRole("button", { name: copy.legajos.documentos.reemplazar }),
  },
  // CR-4: the export dialog over the Legajos list (the list itself, with the
  // button, is "legajos"), the export history, and an Admin's own Mi Legajo
  // with group E read only.
  {
    nombre: "legajos-exportar",
    abrir: async (page) => {
      await empleadoCompleto("visual-exportar", cuentas.add);
      await loginAs(page, await adminNuevo("visual-exportar-admin", cuentas.add));
      await page.goto("/legajos");
    },
    trasCargar: async (page) => {
      await page.getByRole("button", { name: copy.exportacion.boton }).click();
    },
    lista: (page) => page.getByRole("dialog", { name: copy.exportacion.dialogo.title }).getByTestId("exportar-grupo-E"),
  },
  {
    nombre: "legajos-exportaciones",
    abrir: async (page) => {
      const admin = await adminNuevo("visual-exportaciones", cuentas.add);
      const { error } = await localServiceClient().from("exportaciones").insert({
        actor_id: admin.id,
        campos: ["nombres", "apellido", "cuil", "numero_legajo", "area"],
        incluye_hijos: true,
        cantidad: 12,
        filtros: { busqueda: "", estadoLaboral: "activo", areaId: "", sucursalId: "", tareaId: "", mostrarBajas: true },
        resultado: "ok",
      });
      expect(error).toBeNull();
      await loginAs(page, admin);
      await page.goto("/legajos/exportaciones");
    },
    lista: (page) => page.getByTestId("exportacion-row").first(),
  },
  {
    nombre: "mi-legajo-admin",
    abrir: async (page) => {
      const admin = await adminNuevo("visual-mi-legajo-admin", cuentas.add);
      // Unique: the screen opens once per test (matrix and no-scroll).
      await fillLaboral(admin.id, { numero_legajo: `V-${admin.id.slice(0, 8)}` });
      await loginAs(page, admin);
    },
    lista: (page) => page.getByTestId("grupo-E-propio"),
  },
  {
    nombre: "aprobaciones",
    abrir: async (page) => {
      await loginAs(page, await adminNuevo("visual-aprobaciones", cuentas.add));
      await page.goto("/aprobaciones");
    },
    lista: (page) => page.getByRole("heading", { level: 1, name: copy.aprobaciones.bandeja.title }),
  },
  {
    nombre: "solicitud-detalle",
    abrir: async (page) => {
      const emp = await empleadoCompleto("visual-solicitud", cuentas.add);
      const solicitud = await solicitudPendiente(emp, [
        { campo: "telefono_celular", valor_propuesto: "11 7777-8888" },
        { campo: "alergias", valor_propuesto: "Polen" },
      ]);
      await loginAs(page, await adminNuevo("visual-solicitud-admin", cuentas.add));
      await page.goto(`/aprobaciones/solicitudes/${solicitud.id}`);
    },
    lista: (page) => page.getByTestId("decision"),
  },
  {
    nombre: "usuarios",
    abrir: async (page) => {
      await loginAs(page, await adminNuevo("visual-usuarios", cuentas.add));
      await page.goto("/usuarios");
    },
    lista: (page) => page.getByRole("heading", { level: 1, name: copy.usuarios.title }),
  },
  // The longest list: Puestos, grouped by Área.
  {
    nombre: "configuracion",
    abrir: async (page) => {
      await loginAs(page, await adminNuevo("visual-configuracion", cuentas.add));
      await page.goto("/configuracion?lista=puesto");
    },
    lista: (page) => page.getByRole("heading", { level: 2, name: copy.configuracion.titulos.puesto }),
  },
  // CR-5: a Puesto with its Sucursal por defecto, and the Convenio list
  // with the system item "No".
  {
    nombre: "configuracion-puesto-defecto",
    abrir: async (page) => {
      const service = localServiceClient();
      const sufijo = randomUUID().slice(0, 8);
      const { data: area } = await service.from("catalogo_items").insert({ lista: "area", nombre: `${MARCA} ${sufijo}` }).select("id").single();
      const { error } = await service
        .from("catalogo_items")
        .insert({ lista: "puesto", area_id: area!.id, nombre: `${MARCA} Mostrador ${sufijo}` });
      expect(error).toBeNull();
      const { error: defecto } = await service
        .from("catalogo_items")
        .update({ sucursal_defecto_id: await itemIdE2E("sucursal", "San Justo") })
        .eq("lista", "puesto")
        .eq("area_id", area!.id);
      expect(defecto).toBeNull();
      await loginAs(page, await adminNuevo("visual-configuracion-defecto", cuentas.add));
      await page.goto("/configuracion?lista=puesto");
    },
    lista: (page) =>
      page.getByText(formatCopy(copy.configuracion.sucursalDefecto.valor, { nombre: "San Justo" }), { exact: true }).first(),
  },
  {
    nombre: "configuracion-convenio",
    abrir: async (page) => {
      await loginAs(page, await adminNuevo("visual-configuracion-convenio", cuentas.add));
      await page.goto("/configuracion?lista=convenio");
    },
    lista: (page) => page.getByText(copy.configuracion.sistema, { exact: true }),
  },
  {
    // CR-10: the list with a disabled row (an account with receipts).
    nombre: "configuracion-recibos",
    abrir: async (page) => {
      inclusionVisual = await abrirInclusion(page, "configuracion-recibos");
    },
    lista: (page) => page.getByTestId("inclusion-motivo").first(),
  },
  {
    // CR-10: the exclude confirmation.
    nombre: "configuracion-recibos-excluir",
    abrir: async (page) => {
      inclusionVisual = await abrirInclusion(page, "configuracion-recibos-excluir");
    },
    trasCargar: async (page) => {
      await page
        .getByRole("listitem", { name: inclusionVisual, exact: true })
        .getByRole("switch", { name: formatCopy(copyRecibos.inclusion.switchDe, { nombre: inclusionVisual }) })
        .click();
    },
    lista: (page) => page.getByRole("dialog", { name: copyRecibos.inclusion.confirmarExcluir.title }).getByTestId("confirmar-excluir"),
  },
  {
    nombre: "recibos",
    abrir: async (page) => {
      filaVisual = await abrirRecibos(page, "recibos");
    },
    lista: (page) => page.getByRole("listitem", { name: filaVisual }),
  },
  {
    nombre: "recibos-nuevo-periodo",
    abrir: async (page) => {
      await abrirRecibos(page, "recibos-nuevo");
    },
    trasCargar: async (page) => {
      await page.getByTestId("fila-vistas").getByRole("button", { name: copyRecibos.periodos.nuevo }).click();
    },
    lista: (page) => page.getByRole("dialog", { name: copyRecibos.nuevoPeriodo.title }),
  },
  {
    // The DNI question after an upload whose file has another DNI (CR-8:
    // naming the page).
    nombre: "recibos-dialogo-dni",
    abrir: async (page) => {
      filaVisual = await abrirRecibos(page, "recibos-dni");
    },
    trasCargar: async (page) => {
      await subirVisual(page, filaVisual, ["RECIBO DE PRUEBA", "DNI 11222333"]);
    },
    lista: (page) => page.getByRole("dialog", { name: copyRecibos.dialogos.dniDistinto.title }),
  },
  {
    // CR-6: a registered file without the "Firma Empleado" spot.
    nombre: "recibos-sin-lugar-firma",
    abrir: async (page) => {
      filaVisual = await abrirRecibos(page, "recibos-lugar");
    },
    trasCargar: async (page) => {
      await subirVisual(page, filaVisual, ["RECIBO DE PRUEBA", "DNI 27333444"]);
      // Each combination reloads and uploads again: from the second one on,
      // the employee has a receipt and the replacement question comes first.
      const reemplazo = page.getByRole("dialog", { name: copyRecibos.dialogos.reemplazo.title });
      const aviso = page.getByRole("dialog", { name: copyRecibos.dialogos.sinLugarFirma.title });
      await expect(reemplazo.or(aviso)).toBeVisible();
      if (await reemplazo.isVisible()) await reemplazo.getByRole("button", { name: copyRecibos.dialogos.reemplazo.confirmar }).click();
    },
    lista: (page) => page.getByRole("dialog", { name: copyRecibos.dialogos.sinLugarFirma.title }),
  },
  {
    nombre: "recibos-estado",
    abrir: async (page) => {
      estadoVisual = await abrirEstado(page, "recibos-estado");
    },
    lista: (page) => page.getByRole("listitem", { name: estadoVisual, exact: true }),
  },
  {
    nombre: "recibos-estado-detalle",
    abrir: async (page) => {
      estadoVisual = await abrirEstado(page, "recibos-estado-detalle", { detalle: true });
    },
    lista: (page) => page.getByRole("dialog").getByTestId("detalle-firma-imagen"),
  },
  {
    // CR-8: Carga with several types for one account (one line each, and
    // "Agregar recibo" with the free type) and a row without a DNI.
    nombre: "recibos-tipos",
    abrir: async (page) => {
      filaVisual = await abrirRecibos(page, "recibos-tipos", { tipos: ["sueldo", "vacaciones", "aguinaldo"], sinDni: true });
    },
    lista: (page) => page.locator('[data-testid="fila-recibo"][data-sin-dni="true"]').filter({ hasText: copyRecibos.fila.sinDni }).first(),
  },
  {
    // CR-8: the Quitar confirmation on a pending receipt.
    nombre: "recibos-quitar",
    abrir: async (page) => {
      filaVisual = await abrirRecibos(page, "recibos-quitar", { tipos: ["sueldo", "otro"] });
    },
    trasCargar: async (page) => {
      await page
        .getByRole("listitem", { name: filaVisual })
        .locator('[data-testid="linea-recibo"][data-tipo="otro"]')
        .getByRole("button", { name: copyRecibos.fila.quitar })
        .click();
    },
    lista: (page) => page.getByRole("dialog", { name: copyRecibos.dialogos.quitar.title }).getByTestId("quitar-cuerpo"),
  },
  {
    // CR-8: Estado de firmas with several types and a counts line per other type.
    nombre: "recibos-estado-tipos",
    abrir: async (page) => {
      estadoVisual = await abrirEstado(page, "recibos-estado-tipos", { varios: true });
    },
    lista: (page) => page.getByTestId("conteo-estado-tipo").first(),
  },
  {
    // CR-9: "Descargar todos" enabled, next to the period selector.
    nombre: "recibos-zip",
    abrir: async (page) => {
      estadoVisual = await abrirEstado(page, "recibos-zip");
    },
    lista: (page) => page.getByTestId("descargar-todos").getByRole("button", { name: copyRecibos.descargarTodos.boton }),
  },
  {
    // CR-9: "Descargar todos" disabled on a draft, with its reason.
    nombre: "recibos-zip-borrador",
    abrir: async (page) => {
      await abrirEstadoBorrador(page, "recibos-zip-borrador");
    },
    lista: (page) => page.getByTestId("descargar-todos-motivo"),
  },
  {
    // CR-8: Mis Recibos with Sueldo, Vacaciones and Aguinaldo of one period.
    nombre: "mis-recibos-tipos",
    abrir: async (page) => {
      misRecibosVarios = await abrirMisRecibos(page, "mis-recibos-tipos", { varios: true });
    },
    lista: (page) => page.getByRole("listitem", { name: misRecibosVarios }),
  },
  {
    // CR-8: an Admin on their own Mis Recibos, with the menu item.
    nombre: "mis-recibos-admin",
    abrir: async (page) => {
      await abrirMisRecibos(page, "mis-recibos-admin", { comoAdmin: true, conFirma: true });
    },
    lista: (page) => page.getByTestId("mi-recibo"),
  },
  {
    nombre: "mis-recibos",
    abrir: async (page) => {
      await abrirMisRecibos(page, "mis-recibos", { conFirma: true });
    },
    lista: (page) => page.getByTestId("mi-firma-imagen"),
  },
  {
    nombre: "mis-recibos-vacio",
    abrir: async (page) => {
      await abrirMisRecibos(page, "mis-recibos-vacio", { conRecibo: false });
    },
    lista: (page) => page.getByTestId("mis-recibos-vacio"),
  },
  {
    nombre: "mis-recibos-dibujo",
    abrir: async (page) => {
      await abrirMisRecibos(page, "mis-recibos-dibujo");
    },
    trasCargar: async (page) => {
      await page.getByRole("button", { name: misRecibos.miFirma.registrar }).click();
    },
    lista: (page) => page.getByRole("dialog", { name: misRecibos.dibujo.title }),
  },
  {
    nombre: "mis-recibos-confirmar",
    abrir: async (page) => {
      await abrirMisRecibos(page, "mis-recibos-confirmar", { conFirma: true });
    },
    trasCargar: async (page) => {
      await page.getByRole("button", { name: misRecibos.acciones.firmar }).click();
    },
    lista: (page) => page.getByTestId("declaracion-firma"),
  },
  {
    nombre: "configuracion-historial",
    abrir: async (page) => {
      await loginAs(page, await adminNuevo("visual-configuracion-historial", cuentas.add));
      await page.goto("/configuracion/historial");
    },
    lista: (page) => page.getByRole("heading", { level: 1, name: copy.configuracion.historial.title }),
  },
  // F3-04: Mis licencias.
  {
    nombre: "mis-licencias",
    abrir: async (page) => {
      await abrirLicencias(page, "licencias", ["pendiente", "comprobante_pedido", "aprobada", "rechazada", "cancelada"]);
    },
    lista: (page) => page.getByTestId("aviso-comprobante"),
  },
  {
    nombre: "mis-licencias-vacia",
    abrir: async (page) => {
      await abrirLicencias(page, "licencias-vacia", []);
    },
    lista: (page) => page.getByTestId("mis-licencias-vacio"),
  },
  {
    nombre: "mis-licencias-pedir",
    abrir: async (page) => {
      await abrirLicencias(page, "licencias-pedir", []);
    },
    trasCargar: async (page) => {
      const f = copyLicencias.formulario;
      await page.getByRole("button", { name: copyLicencias.pedir }).click();
      await page.getByLabel(f.tipo, { exact: true }).selectOption("salud");
      await page.getByLabel(f.desde, { exact: true }).fill("2027-03-10");
      await page.getByLabel(f.hasta, { exact: true }).fill("2027-03-12");
      await page.getByLabel(f.nota, { exact: true }).fill("Tengo turno a la mañana.");
      await page.getByLabel(f.archivosLabel).setInputFiles(
        ["certificado-medico.pdf", "orden-de-estudios-de-laboratorio-marzo-2027.pdf"].map((name) => ({
          name,
          mimeType: "application/pdf",
          buffer: Buffer.from("%PDF-1.4 visual"),
        })),
      );
    },
    lista: (page) => page.getByTestId("archivo-elegido").nth(1),
  },
  {
    nombre: "licencia-comprobante-pedido",
    abrir: async (page) => {
      const [id] = await abrirLicencias(page, "licencia-comprobante", ["comprobante_pedido"]);
      await page.goto(`/mis-licencias/${id}`);
    },
    lista: (page) => page.getByTestId("motivo-comprobante"),
  },
  {
    nombre: "licencia-rechazada",
    abrir: async (page) => {
      const [id] = await abrirLicencias(page, "licencia-rechazada", ["rechazada"]);
      await page.goto(`/mis-licencias/${id}`);
    },
    lista: (page) => page.getByTestId("historial-licencia").nth(1),
  },
  // F3-05: the Admin's side.
  {
    nombre: "aprobaciones-licencias",
    abrir: abrirBandeja,
    lista: (page) => page.getByText(copyLicenciasAdmin.bandeja.tuPedido, { exact: true }).filter({ visible: true }),
    // Down to the fourth item, table row or card (CR-11).
    recorte: async (page) => {
      const cuarto = page.getByTestId(/^bandeja-(item|tarjeta)$/).filter({ visible: true }).nth(3);
      const caja = (await cuarto.boundingBox())!;
      const scroll = await page.evaluate(() => window.scrollY);
      return { y: 0, alto: Math.max(800, Math.ceil(caja.y + caja.height + scroll + 12)) };
    },
  },
  {
    nombre: "licencia-admin-pendiente",
    abrir: async (page) => {
      const { ids } = await abrirLicenciasAdmin(page, "licencia-admin", ["pendiente"]);
      await page.goto(`/aprobaciones/licencias/${ids[0]}`);
    },
    lista: (page) => page.getByTestId("acciones-licencia"),
  },
  {
    nombre: "licencia-admin-rechazar",
    abrir: async (page) => {
      const { ids } = await abrirLicenciasAdmin(page, "licencia-rechazar", ["pendiente"]);
      await page.goto(`/aprobaciones/licencias/${ids[0]}`);
    },
    trasCargar: abrirMotivo,
    lista: (page) => page.getByRole("dialog", { name: copyLicenciasAdmin.rechazarDialogo.title }),
  },
  {
    nombre: "legajo-licencias",
    abrir: async (page) => {
      const { empleado } = await abrirLicenciasAdmin(page, "legajo-licencias", ["pendiente", "comprobante_pedido", "aprobada", "rechazada", "cancelada"]);
      await page.goto(`/legajos/${empleado.id}`);
    },
    lista: (page) => page.getByTestId("licencia-legajo").nth(4),
    recorte: (page) => desde(page, page.getByTestId("licencias-legajo")),
  },
  {
    nombre: "legajo-cargar-licencia",
    abrir: async (page) => {
      const { empleado } = await abrirLicenciasAdmin(page, "legajo-cargar", []);
      await page.goto(`/legajos/${empleado.id}`);
    },
    trasCargar: async (page) => {
      const f = copyLicencias.formulario;
      await page.getByRole("button", { name: copyLicenciasAdmin.legajo.cargar }).click();
      await page.getByLabel(f.tipo, { exact: true }).selectOption("vacaciones");
      await page.getByLabel(f.desde, { exact: true }).fill("2027-03-10");
      await page.getByLabel(f.hasta, { exact: true }).fill("2027-03-12");
      await page.getByLabel(f.archivosLabel).setInputFiles({ name: "nota-firmada.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 visual") });
    },
    lista: (page) => page.getByTestId("archivo-elegido"),
    recorte: (page) => desde(page, page.getByRole("form", { name: copyLicenciasAdmin.formulario.title })),
  },
  // F3-06: the Admin's calendar of approved leaves.
  {
    nombre: "ausencias",
    abrir: (page) => abrirAusencias(page, "ausencias"),
    lista: (page) => page.getByText(copyAusencias.desactivada, { exact: true }).filter({ visible: true }).first(),
  },
  {
    nombre: "ausencias-filtros",
    abrir: (page) => abrirAusencias(page, "ausencias-filtros"),
    trasCargar: async (page) => {
      const filtros = page.getByRole("search", { name: copyAusencias.filtros.label });
      await filtros.getByLabel(copyAusencias.filtros.area, { exact: true }).selectOption({ label: "Ventas" });
      await expect(page).toHaveURL(/[?&]area=/);
      await filtros.getByLabel(copyAusencias.filtros.tipo, { exact: true }).selectOption("vacaciones");
      await expect(page).toHaveURL(/&tipo=vacaciones$/);
    },
    lista: (page) => page.getByTestId(/^ausencia-(fila|tarjeta)$/).filter({ visible: true }).first(),
  },
  {
    nombre: "ausencias-vacio",
    abrir: async (page) => {
      await loginAs(page, await adminNuevo("visual-ausencias-vacio", cuentas.add));
      await page.goto("/ausencias?mes=2099-07");
    },
    lista: (page) => page.getByTestId("ausencias-vacio"),
  },
  // F3-08. The management page, which lists every announcement, is captured in
  // comunicados.serial.spec.ts.
  {
    nombre: "comunicados",
    abrir: async (page) => {
      const admin = await adminNuevo("visual-comunicados-admin", cuentas.add);
      const user = await empleadoCompleto("visual-comunicados", cuentas.add);
      const { id } = user;
      await comunicadoVisual(admin.id, { titulo: "Nuevo horario de atención en verano", dia: 28, personas: [id], adjuntos: 2 });
      await comunicadoVisual(admin.id, { titulo: "Inventario general del depósito: turnos y responsables de cada sector", dia: 21, editado: 23, personas: [id] });
      await comunicadoVisual(admin.id, { titulo: "Corte de luz programado", dia: 15, personas: [id], leyeron: [id] });
      await comunicadoVisual(admin.id, { titulo: "Capacitación en seguridad", dia: 10, personas: [id], adjuntos: 1, leyeron: [id] });
      await loginAs(page, user);
      await page.goto("/comunicados");
    },
    lista: (page) => page.getByTestId("comunicado").nth(3),
  },
  {
    nombre: "comunicado-detalle",
    abrir: async (page) => {
      const admin = await adminNuevo("visual-comunicado-admin", cuentas.add);
      const user = await empleadoCompleto("visual-comunicado", cuentas.add);
      const id = await comunicadoVisual(admin.id, { titulo: "Nuevo horario de atención en verano", dia: 28, editado: 29, personas: [user.id], adjuntos: 2 });
      await loginAs(page, user);
      await page.goto(`/comunicados/${id}`);
    },
    lista: (page) => page.getByTestId("adjunto").nth(1),
  },
  {
    nombre: "comunicado-nuevo",
    abrir: async (page) => {
      paraElegir = await personasVisuales("visual-elegir", ["Ana", "Bruno"]);
      await loginAs(page, await adminNuevo("visual-nuevo-admin", cuentas.add));
      await page.goto("/comunicados/nuevo");
    },
    trasCargar: async (page) => {
      const f = copyComunicadosAdmin.formulario;
      await page.getByLabel(f.titulo, { exact: true }).fill("Nuevo horario de atención en verano");
      await page.getByLabel(f.cuerpo, { exact: true }).fill(TEXTO_COMUNICADO);
      await page.getByLabel(f.audiencia, { exact: true }).selectOption("personas");
      for (const { apellido, nombre } of paraElegir) {
        await page.getByLabel(f.buscar, { exact: true }).fill(apellido);
        await page.getByRole("button", { name: formatCopy(f.agregarLabel, { nombre }), exact: true }).click();
      }
      await expect(page.getByTestId("persona-elegida")).toHaveCount(2);
      await page.getByLabel(f.adjuntosLabel).setInputFiles([
        { name: "horarios-por-sucursal-verano-2027.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 visual") },
      ]);
    },
    lista: (page) => page.getByTestId("archivo-elegido"),
  },
  {
    nombre: "comunicado-lecturas",
    abrir: async (page) => {
      const admin = await adminNuevo("visual-lecturas-admin", cuentas.add);
      const ids = (await personasVisuales("visual-lecturas", ["Ana", "Bruno", "Carla", "Diego", "Elena"])).map((persona) => persona.id);
      const id = await comunicadoVisual(admin.id, { titulo: "Nuevo horario de atención en verano", dia: 26, personas: ids, leyeron: ids.slice(0, 3) });
      await loginAs(page, admin);
      await page.goto(`/comunicados/${id}/lecturas`);
    },
    lista: (page) => page.getByTestId("faltan"),
  },
];

for (const pantalla of PANTALLAS) {
  test(`visual matrix: ${pantalla.nombre}`, async ({ page }) => {
    const errores: string[] = [];
    registrarErrores(page, errores);
    await pantalla.abrir(page);
    for (const { ancho, alto } of ANCHOS) {
      await page.setViewportSize({ width: ancho, height: alto });
      for (const tema of TEMAS) {
        await page.context().addCookies([{ name: THEME_COOKIE, value: tema, url: baseURL() }]);
        await page.reload();
        await pantalla.trasCargar?.(page);
        await expect(pantalla.lista(page)).toBeVisible();
        await comprobarYCapturar(page, pantalla.nombre, ancho, tema, pantalla.recorte);
      }
    }
    expect(errores).toEqual([]);
  });
}

// No horizontal scroll at 390px, per screen, in both themes.
for (const pantalla of PANTALLAS) {
  test(`no horizontal scroll at 390px: ${pantalla.nombre}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await pantalla.abrir(page);
    for (const tema of TEMAS) {
      await page.context().addCookies([{ name: THEME_COOKIE, value: tema, url: baseURL() }]);
      await page.reload();
      await pantalla.trasCargar?.(page);
      await expect(pantalla.lista(page)).toBeVisible();
      await sinScrollHorizontal(page, `${pantalla.nombre} 390px ${tema}`);
    }
  });
}

// The inactivity warning depends on the page clock, which a reload would
// restart: each combination gets its own browser context and sign-in.
test("visual matrix: aviso-inactividad", async ({ browser }: { browser: Browser }) => {
  const user = await empleadoCompleto("visual-inactividad", cuentas.add);
  const errores: string[] = [];
  for (const { ancho, alto } of ANCHOS) {
    for (const tema of TEMAS) {
      const context = await browser.newContext({ baseURL: baseURL(), viewport: { width: ancho, height: alto } });
      await context.addCookies([{ name: THEME_COOKIE, value: tema, url: baseURL() }]);
      const page = await context.newPage();
      registrarErrores(page, errores);
      await page.clock.install();
      await loginAs(page, user);
      await page.clock.fastForward("13:00");
      await expect(page.getByRole("dialog", { name: copy.sesion.avisoTitulo })).toBeVisible();
      await comprobarYCapturar(page, "aviso-inactividad", ancho, tema);
      await context.close();
    }
  }
  expect(errores).toEqual([]);
});

test("no horizontal scroll at 390px: aviso-inactividad", async ({ browser }: { browser: Browser }) => {
  const user = await empleadoCompleto("visual-inactividad-scroll", cuentas.add);
  for (const tema of TEMAS) {
    const context = await browser.newContext({ baseURL: baseURL(), viewport: { width: 390, height: 844 } });
    await context.addCookies([{ name: THEME_COOKIE, value: tema, url: baseURL() }]);
    const page = await context.newPage();
    await page.clock.install();
    await loginAs(page, user);
    await page.clock.fastForward("13:00");
    await expect(page.getByRole("dialog", { name: copy.sesion.avisoTitulo })).toBeVisible();
    await sinScrollHorizontal(page, `aviso-inactividad 390px ${tema}`);
    await context.close();
  }
});
