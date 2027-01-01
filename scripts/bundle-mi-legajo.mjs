// Bundle regression check for AUDCR2-01: Mi Legajo's client chunks must not
// carry group E (Datos laborales) labels or field identifiers. Group E is
// Admin only; its copy and module (src/lib/copy/laborales.ts,
// src/lib/legajo/laborales.ts) are imported by the Admin routes only.
//
// Runs after `npm run build` (CI build job; locally: npm run check:bundle).
// Reads the route's client reference manifest to find every JavaScript chunk
// the browser loads for /mi-legajo (layouts included), and fails if any of
// them contains a forbidden string, raw or \u-escaped. As a control, the same
// scan must find group E in the Legajo detail route, so a scan that reads the
// wrong files (or nothing) cannot pass. Prints chunk names and strings only.
//
// CR-4 adds a second check: the .xlsx writer (write-excel-file) is server
// only. No client chunk of any route may contain its workbook paths, and,
// as a control, a server chunk must.
//
// F2-04 adds a third: the Carga de recibos copy (src/lib/copy/recibos.ts) is
// Admin only. Mi Legajo's client chunks must not carry it; as a control, the
// /recibos route's chunks must.
//
// F2-06 adds the Estado de firmas texts (same copy module): neither Mi
// Legajo's nor Mis Recibos' client chunks may carry them; as a control, the
// /recibos/estado route's chunks must.
//
// F2-05 adds two more: the employee's Mis Recibos client chunks must not
// carry the Admin receipts copy either; and the PDF libraries (unpdf,
// @cantoo/pdf-lib) are server only: no client chunk of any route may contain
// their marker strings, and, as a control, a server chunk must.

//
// F3-05 adds the Admin's leave texts (src/lib/copy/licencias-admin.ts):
// neither Mi Legajo's nor Mis licencias' client chunks (list and detail) may
// carry them; as a control, the Admin's leave detail and the Legajo detail
// must.
//
// F3-06 adds the Ausencias texts (src/lib/copy/ausencias.ts): no employee
// route's client chunks (Mi Legajo, Mis Recibos, Mis licencias) may carry
// them. As a control, the filters' texts must be in the /ausencias route's
// chunks, and the calendar's, rendered on the server only, in a server chunk.
//
// F3-08 adds the Admin's announcement texts
// (src/lib/copy/comunicados-admin.ts): no employee route's client chunks (the
// ones above and Comunicados, list and detail) may carry them. As a control,
// the form's texts must be in the chunks of the pages that publish and edit,
// and all of them in a server chunk.
//
// F3-09 closes the gaps of the checks above: every route an Empleado reaches
// (the login and the password change included) against every Admin text. The
// controls are the ones above.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

// Group E labels (src/lib/copy/laborales.ts) and field identifiers
// (CAMPOS_LABORALES and the table), kept in step by
// src/lib/legajo/bundle-mi-legajo.test.ts.
export const TEXTOS_PROHIBIDOS = ["Datos laborales", "Número de legajo", "Fecha de ingreso", "Estado laboral", "Antigüedad"];
export const IDS_PROHIBIDOS = [
  "numero_legajo",
  "area_id",
  "puesto_id",
  "fecha_ingreso",
  "estado_laboral",
  "sucursal_id",
  "tarea_id",
  "convenio_id",
  "categoria_id",
  "legajos_laborales",
];
export const PROHIBIDOS = [...TEXTOS_PROHIBIDOS, ...IDS_PROHIBIDOS];

// A string only the .xlsx writer carries: the worksheet part's path.
export const MARCA_XLSX = "xl/worksheets/";

// Carga de recibos texts (src/lib/copy/recibos.ts), kept in step by
// src/lib/legajo/bundle-mi-legajo.test.ts.
export const RECIBOS_PROHIBIDOS = ["Carga de recibos", "No encontramos el DNI", "Reemplazar recibo"];

// Estado de firmas texts (src/lib/copy/recibos.ts, F2-06): the screen's title
// and two of its detail sections, kept in step by the same test.
export const ESTADO_PROHIBIDOS = ["Estado de firmas", "Verificación de DNI", "Archivos reemplazados"];

// The Admin's leave texts (src/lib/copy/licencias-admin.ts, F3-05), kept in
// step by src/lib/licencias/admin/admin.test.ts.
export const LICENCIAS_PROHIBIDOS = ["Esperando comprobante", "Pedir un comprobante", "Esta persona no tiene licencias."];

// Ausencias texts (src/lib/copy/ausencias.ts, F3-06), kept in step by
// src/lib/ausencias/ausencias.test.ts.
export const AUSENCIAS_FILTROS = ["Filtros de ausencias", "Tipo de licencia"];
export const AUSENCIAS_CALENDARIO = ["Calendario de ausencias de {mes}", "No hay ausencias aprobadas en este mes."];
export const AUSENCIAS_PROHIBIDOS = [...AUSENCIAS_FILTROS, ...AUSENCIAS_CALENDARIO];

// The Admin's announcement texts (src/lib/copy/comunicados-admin.ts, F3-08),
// kept in step by src/lib/comunicados/comunicados.test.ts.
export const COMUNICADOS_FORMULARIO = ["Editar comunicado", "Buscar por nombre", "Personas elegidas"];
export const COMUNICADOS_PROHIBIDOS = [...COMUNICADOS_FORMULARIO, "Se va a borrar para todos", "Faltan leerlo"];

// Strings only the PDF libraries carry: pdf-lib's encrypted-input error and
// pdf.js's structure error.
export const MARCAS_PDF = ["Input document to `PDFDocument.load` is encrypted", "Invalid PDF structure"];

// CR-9: a string only the ZIP writer (src/lib/recibos/zip.ts) carries.
export const MARCAS_ZIP = ["ZIP refused: "];

const RUTA = "/(app)/mi-legajo/page";
const CONTROL = "/(app)/legajos/[id]/page";
const CONTROL_RECIBOS = "/(app)/recibos/page";
const MIS_RECIBOS = "/(app)/mis-recibos/page";
const CONTROL_ESTADO = "/(app)/recibos/estado/page";
const MIS_LICENCIAS = ["/(app)/mis-licencias/page", "/(app)/mis-licencias/[id]/page"];
const CONTROL_AUSENCIAS = "/(app)/ausencias/page";
const COMUNICADOS = ["/(app)/comunicados/page", "/(app)/comunicados/[id]/page"];
const CONTROL_COMUNICADOS = ["/(app)/comunicados/nuevo/page", "/(app)/comunicados/[id]/editar/page"];
// Every page an Empleado reaches (src/lib/auth/rutas.ts: public and
// autenticada). The bell's notifications are in the layout, so in all of them.
const RUTAS_EMPLEADO = ["/page", "/login/page", "/(app)/cambiar-password/page", RUTA, MIS_RECIBOS, ...MIS_LICENCIAS, ...COMUNICADOS];
const TEXTOS_ADMIN = [
  ...PROHIBIDOS,
  ...RECIBOS_PROHIBIDOS,
  ...ESTADO_PROHIBIDOS,
  ...LICENCIAS_PROHIBIDOS,
  ...AUSENCIAS_PROHIBIDOS,
  ...COMUNICADOS_PROHIBIDOS,
];
const CONTROL_LICENCIAS = ["/(app)/aprobaciones/licencias/[id]/page", CONTROL];

// The text and its \u-escaped form (a minifier may escape non-ASCII).
function variantes(texto) {
  const escapado = texto.replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return escapado === texto ? [texto] : [texto, escapado];
}

// Pure: which forbidden strings each chunk contains. chunks: [name, content].
export function buscarProhibidos(chunks, prohibidos = PROHIBIDOS) {
  const hallazgos = [];
  for (const [nombre, contenido] of chunks) {
    for (const texto of prohibidos) {
      if (variantes(texto).some((v) => contenido.includes(v))) hallazgos.push({ chunk: nombre, texto });
    }
  }
  return hallazgos;
}

// The JavaScript chunks of a route, from its client reference manifest.
export function chunksDeRuta(nextDir, ruta) {
  const manifest = path.join(nextDir, "server", "app", `${ruta}_client-reference-manifest.js`);
  if (!existsSync(manifest)) throw new Error(`No client manifest for ${ruta}: run npm run build first.`);
  const sandbox = { globalThis: {} };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(readFileSync(manifest, "utf8"), sandbox);
  const datos = sandbox.__RSC_MANIFEST?.[ruta];
  if (!datos) throw new Error(`The manifest has no entry for ${ruta}.`);

  const nombres = new Set();
  for (const modulo of Object.values(datos.clientModules ?? {})) {
    for (const chunk of modulo.chunks ?? []) nombres.add(chunk.replace(/^\/_next\//, ""));
  }
  for (const lista of Object.values(datos.entryJSFiles ?? {})) {
    for (const chunk of lista) nombres.add(chunk.replace(/^\/_next\//, ""));
  }
  const chunks = [...nombres].filter((nombre) => nombre.endsWith(".js"));
  if (chunks.length === 0) throw new Error(`No JavaScript chunks found for ${ruta}.`);
  return chunks.map((nombre) => [nombre, readFileSync(path.join(nextDir, nombre), "utf8")]);
}

// Every .js file under a directory, as [name, content].
function archivosJs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((nombre) => nombre.endsWith(".js"))
    .map((nombre) => [nombre, readFileSync(path.join(dir, nombre), "utf8")]);
}

function main() {
  const nextDir = path.join(process.cwd(), ".next");
  const miLegajo = chunksDeRuta(nextDir, RUTA);
  const hallazgos = buscarProhibidos(miLegajo);

  const control = buscarProhibidos(chunksDeRuta(nextDir, CONTROL), ["Datos laborales", "numero_legajo"]);
  const controlOk = new Set(control.map((h) => h.texto)).size === 2;

  console.log(`Mi Legajo client chunks scanned: ${miLegajo.length}; forbidden strings checked: ${PROHIBIDOS.length}.`);
  for (const { chunk, texto } of hallazgos) console.log(`  found "${texto}" in ${chunk}`);
  if (!controlOk) console.log("  control failed: group E not found in the Legajo detail chunks; the scan is not reading the bundle.");
  const clientes = archivosJs(path.join(nextDir, "static", "chunks"));
  const xlsxCliente = buscarProhibidos(clientes, [MARCA_XLSX]);
  const xlsxServidor = buscarProhibidos(archivosJs(path.join(nextDir, "server")), [MARCA_XLSX]).length > 0;
  console.log(`Client chunks scanned for the .xlsx writer: ${clientes.length}.`);
  for (const { chunk } of xlsxCliente) console.log(`  .xlsx writer found in client chunk ${chunk}`);
  if (!xlsxServidor) console.log("  control failed: the .xlsx writer was not found in any server chunk.");

  const recibosMiLegajo = buscarProhibidos(miLegajo, RECIBOS_PROHIBIDOS);
  const recibosControl = new Set(buscarProhibidos(chunksDeRuta(nextDir, CONTROL_RECIBOS), RECIBOS_PROHIBIDOS).map((h) => h.texto));
  const recibosControlOk = recibosControl.size === RECIBOS_PROHIBIDOS.length;
  for (const { chunk, texto } of recibosMiLegajo) console.log(`  found receipts Admin text "${texto}" in ${chunk}`);
  if (!recibosControlOk) console.log("  control failed: the Carga de recibos texts were not found in the /recibos chunks.");

  const misRecibos = chunksDeRuta(nextDir, MIS_RECIBOS);
  const recibosEnMisRecibos = buscarProhibidos(misRecibos, RECIBOS_PROHIBIDOS);
  for (const { chunk, texto } of recibosEnMisRecibos) console.log(`  found receipts Admin text "${texto}" in Mis Recibos chunk ${chunk}`);
  const estadoProhibidos = [
    ...buscarProhibidos(miLegajo, ESTADO_PROHIBIDOS).map((h) => ({ ...h, ruta: "Mi Legajo" })),
    ...buscarProhibidos(misRecibos, ESTADO_PROHIBIDOS).map((h) => ({ ...h, ruta: "Mis Recibos" })),
  ];
  for (const { chunk, texto, ruta } of estadoProhibidos) console.log(`  found Estado de firmas text "${texto}" in ${ruta} chunk ${chunk}`);
  const estadoControl = new Set(buscarProhibidos(chunksDeRuta(nextDir, CONTROL_ESTADO), ESTADO_PROHIBIDOS).map((h) => h.texto));
  const estadoControlOk = estadoControl.size === ESTADO_PROHIBIDOS.length;
  if (!estadoControlOk) console.log("  control failed: the Estado de firmas texts were not found in the /recibos/estado chunks.");
  const licenciasProhibidos = [RUTA, ...MIS_LICENCIAS].flatMap((ruta) =>
    buscarProhibidos(chunksDeRuta(nextDir, ruta), LICENCIAS_PROHIBIDOS).map((h) => ({ ...h, ruta })),
  );
  for (const { chunk, texto, ruta } of licenciasProhibidos) console.log(`  found leave Admin text "${texto}" in ${ruta} chunk ${chunk}`);
  const licenciasControlOk = CONTROL_LICENCIAS.every(
    (ruta) => new Set(buscarProhibidos(chunksDeRuta(nextDir, ruta), LICENCIAS_PROHIBIDOS).map((h) => h.texto)).size === LICENCIAS_PROHIBIDOS.length,
  );
  if (!licenciasControlOk) console.log("  control failed: the Admin's leave texts were not found in the Admin's chunks.");
  const ausenciasProhibidos = [RUTA, MIS_RECIBOS, ...MIS_LICENCIAS].flatMap((ruta) =>
    buscarProhibidos(chunksDeRuta(nextDir, ruta), AUSENCIAS_PROHIBIDOS).map((h) => ({ ...h, ruta })),
  );
  for (const { chunk, texto, ruta } of ausenciasProhibidos) console.log(`  found Ausencias text "${texto}" in ${ruta} chunk ${chunk}`);
  const encontrados = (chunks, textos) => new Set(buscarProhibidos(chunks, textos).map((h) => h.texto)).size;
  const ausenciasControlOk =
    encontrados(chunksDeRuta(nextDir, CONTROL_AUSENCIAS), AUSENCIAS_FILTROS) === AUSENCIAS_FILTROS.length &&
    encontrados(archivosJs(path.join(nextDir, "server")), AUSENCIAS_CALENDARIO) === AUSENCIAS_CALENDARIO.length;
  if (!ausenciasControlOk) console.log("  control failed: the Ausencias texts were not found in the /ausencias or the server chunks.");
  const comunicadosProhibidos = [RUTA, MIS_RECIBOS, ...MIS_LICENCIAS, ...COMUNICADOS].flatMap((ruta) =>
    buscarProhibidos(chunksDeRuta(nextDir, ruta), COMUNICADOS_PROHIBIDOS).map((h) => ({ ...h, ruta })),
  );
  for (const { chunk, texto, ruta } of comunicadosProhibidos) console.log(`  found announcements Admin text "${texto}" in ${ruta} chunk ${chunk}`);
  const comunicadosControlOk =
    CONTROL_COMUNICADOS.every((ruta) => encontrados(chunksDeRuta(nextDir, ruta), COMUNICADOS_FORMULARIO) === COMUNICADOS_FORMULARIO.length) &&
    encontrados(archivosJs(path.join(nextDir, "server")), COMUNICADOS_PROHIBIDOS) === COMUNICADOS_PROHIBIDOS.length;
  if (!comunicadosControlOk) console.log("  control failed: the announcements Admin texts were not found in the Admin's or the server chunks.");
  const enEmpleado = RUTAS_EMPLEADO.flatMap((ruta) => buscarProhibidos(chunksDeRuta(nextDir, ruta), TEXTOS_ADMIN).map((h) => ({ ...h, ruta })));
  for (const { chunk, texto, ruta } of enEmpleado) console.log(`  found Admin text "${texto}" in ${ruta} chunk ${chunk}`);
  const pdfCliente = buscarProhibidos(clientes, MARCAS_PDF);
  const pdfServidor = new Set(buscarProhibidos(archivosJs(path.join(nextDir, "server")), MARCAS_PDF).map((h) => h.texto)).size === MARCAS_PDF.length;
  for (const { chunk, texto } of pdfCliente) console.log(`  PDF library marker "${texto}" found in client chunk ${chunk}`);
  if (!pdfServidor) console.log("  control failed: the PDF library markers were not found in the server chunks.");
  const zipCliente = buscarProhibidos(clientes, MARCAS_ZIP);
  const zipServidor = new Set(buscarProhibidos(archivosJs(path.join(nextDir, "server")), MARCAS_ZIP).map((h) => h.texto)).size === MARCAS_ZIP.length;
  for (const { chunk, texto } of zipCliente) console.log(`  ZIP writer marker "${texto}" found in client chunk ${chunk}`);
  if (!zipServidor) console.log("  control failed: the ZIP writer marker was not found in the server chunks.");

  if (
    hallazgos.length > 0 ||
    !controlOk ||
    clientes.length === 0 ||
    xlsxCliente.length > 0 ||
    !xlsxServidor ||
    recibosMiLegajo.length > 0 ||
    !recibosControlOk ||
    misRecibos.length === 0 ||
    recibosEnMisRecibos.length > 0 ||
    estadoProhibidos.length > 0 ||
    !estadoControlOk ||
    licenciasProhibidos.length > 0 ||
    !licenciasControlOk ||
    ausenciasProhibidos.length > 0 ||
    !ausenciasControlOk ||
    comunicadosProhibidos.length > 0 ||
    !comunicadosControlOk ||
    enEmpleado.length > 0 ||
    pdfCliente.length > 0 ||
    !pdfServidor ||
    zipCliente.length > 0 ||
    !zipServidor
  ) {
    console.log("Bundle check failed.");
    process.exit(1);
  }
  console.log("Bundle check passed: no group E strings in Mi Legajo's client chunks (control found them in Legajo detail).");
  console.log("Bundle check passed: the .xlsx writer is in no client chunk (control found it server side).");
  console.log("Bundle check passed: no Carga de recibos texts in Mi Legajo's client chunks (control found them in /recibos).");
  console.log("Bundle check passed: no Carga de recibos texts in Mis Recibos' client chunks.");
  console.log("Bundle check passed: no Estado de firmas texts in Mi Legajo's or Mis Recibos' client chunks (control found them in /recibos/estado).");
  console.log("Bundle check passed: no Admin leave texts in Mi Legajo's or Mis licencias' client chunks (control found them in the Admin's).");
  console.log("Bundle check passed: no Ausencias texts in Mi Legajo's, Mis Recibos' or Mis licencias' client chunks (control found them in /ausencias and server side).");
  console.log("Bundle check passed: no announcements Admin texts in the employee routes' client chunks, Comunicados included (control found them in the Admin's and server side).");
  console.log(`Bundle check passed: none of the ${TEXTOS_ADMIN.length} Admin texts in the client chunks of the ${RUTAS_EMPLEADO.length} routes an Empleado reaches.`);
  console.log("Bundle check passed: the PDF libraries are in no client chunk (control found them server side).");
  console.log("Bundle check passed: the ZIP writer is in no client chunk (control found it server side).");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
