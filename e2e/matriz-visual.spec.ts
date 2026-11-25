import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { copy } from "../src/lib/copy/es-AR";
import { copyMisRecibos } from "../src/lib/copy/mis-recibos";
import { copyRecibos } from "../src/lib/copy/recibos";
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
  MESES_AGUINALDO,
  mesAleatorio,
  periodoPublicado,
  reciboEnPeriodo,
  reciboPublicado,
} from "./recibos-datos";
import { createE2EUser, fillLaboral, fillLegajo, itemIdE2E, localServiceClient } from "./service";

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
test.afterAll(async () => {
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

async function comprobarYCapturar(page: Page, nombre: string, ancho: number, tema: Theme) {
  const combinacion = `${nombre} ${ancho}px ${tema}`;
  await expect(page.locator("html"), combinacion).toHaveAttribute("data-theme", tema);
  const aplicado = await page.evaluate(() => ({
    token: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim().toLowerCase(),
    body: getComputedStyle(document.body).backgroundColor,
  }));
  expect(aplicado, combinacion).toEqual(FONDO[tema]);
  await assertNoSecretOnPage(page);
  await page.addStyleTag({ content: "*, *::before, *::after, *::backdrop { transition: none !important; }" });
  await page.screenshot({ path: `${VISUAL_DIR}/${nombre}-${ancho}-${tema}.png`, fullPage: true });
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
};

// F2-04: an Admin on a draft receipts period with one named employee row.
// aguinaldo (CR-7): a June or December period, two slots per row.
async function abrirRecibos(page: Page, etiqueta: string, { aguinaldo = false } = {}): Promise<string> {
  const admin = await adminNuevo(`visual-${etiqueta}`, cuentas.add);
  const empleado = await createE2EUser(`visual-${etiqueta}-empleado`);
  cuentas.add(empleado.id);
  const nombre = `Visual ${randomUUID().slice(0, 6)}`;
  await fillLegajo(empleado.id, { nombres: nombre, apellido: "Recibos", dni: "27333444" });
  const service = localServiceClient();
  let periodoId = "";
  for (let intento = 0; intento < 50 && !periodoId; intento++) {
    const { data } = await service
      .from("recibo_periodos")
      .insert({
        anio: 2030 + Math.floor(Math.random() * 70),
        mes: aguinaldo ? mesAleatorio(MESES_AGUINALDO) : mesAleatorio(),
        created_by: admin.id,
      })
      .select("id")
      .single();
    periodoId = data?.id ?? "";
  }
  expect(periodoId).not.toBe("");
  await loginAs(page, admin);
  await page.goto(`/recibos?periodo=${periodoId}`);
  return `${nombre} Recibos`;
}
let filaVisual = "";

// F2-05: an Empleado on Mis Recibos with one pending receipt, and a
// registered signature when asked.
// aguinaldo (CR-7): a June or December period with both receipts. Returns
// the aguinaldo item's label when there is one.
async function abrirMisRecibos(page: Page, etiqueta: string, { conRecibo = true, conFirma = false, aguinaldo = false } = {}) {
  const admin = await adminNuevo(`visual-${etiqueta}-admin`, cuentas.add);
  const empleado = await createE2EUser(`visual-${etiqueta}`);
  cuentas.add(empleado.id);
  await fillLegajo(empleado.id, { nombres: "Visual", apellido: "Mis Recibos" });
  let etiquetaAguinaldo = "";
  if (aguinaldo) {
    const periodo = await periodoPublicado(admin.id, MESES_AGUINALDO);
    await reciboEnPeriodo(periodo, empleado.id, admin.id, "sueldo");
    const recibo = await reciboEnPeriodo(periodo, empleado.id, admin.id, "aguinaldo");
    etiquetaAguinaldo = formatCopy(copyMisRecibos.lista.periodoAguinaldo, { periodo: recibo.etiqueta });
  } else if (conRecibo) await reciboPublicado(empleado.id, admin.id);
  if (conFirma) await firmaRegistrada(empleado.id);
  await loginAs(page, empleado);
  await page.goto("/mis-recibos");
  return etiquetaAguinaldo;
}
let misRecibosAguinaldo = "";
const misRecibos = copyMisRecibos;

// F2-06: an Admin on Estado de firmas for a published period with a signed
// receipt (with a replaced file and a DNI override) and a pending one; with
// detalle, the signed receipt's detail is open (from the URL, so it survives
// every reload).
async function abrirEstado(page: Page, etiqueta: string, { detalle = false, aguinaldo = false } = {}): Promise<string> {
  const admin = await adminNuevo(`visual-${etiqueta}`, cuentas.add);
  await fillLegajo(admin.id, { nombres: "Visual", apellido: "Admin Estado" });
  const sufijo = randomUUID().slice(0, 6);
  const firmante = await createE2EUser(`visual-${etiqueta}-firmante`);
  const pendiente = await createE2EUser(`visual-${etiqueta}-pendiente`);
  cuentas.add(firmante.id);
  cuentas.add(pendiente.id);
  await fillLegajo(firmante.id, { nombres: `Visual ${sufijo}`, apellido: "Firmado" });
  await fillLegajo(pendiente.id, { nombres: `Visual ${sufijo}`, apellido: "Pendiente" });
  const periodo = await periodoPublicado(admin.id, aguinaldo ? MESES_AGUINALDO : undefined);
  const recibo = await reciboEnPeriodo(periodo, firmante.id, admin.id);
  // CR-7: the signer also has a pending aguinaldo; the other one has none.
  if (aguinaldo) await reciboEnPeriodo(periodo, firmante.id, admin.id, "aguinaldo");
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
    // F2-06: with the "Recibos sin firmar" card.
    lista: (page) => page.locator('[data-kpi="recibos-sin-firmar"]'),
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
      await page.getByRole("button", { name: copyRecibos.periodos.nuevo }).click();
    },
    lista: (page) => page.getByRole("dialog", { name: copyRecibos.nuevoPeriodo.title }),
  },
  {
    // The DNI question after an upload whose file has another DNI.
    nombre: "recibos-dialogo-dni",
    abrir: async (page) => {
      filaVisual = await abrirRecibos(page, "recibos-dni");
    },
    trasCargar: async (page) => {
      await page
        .getByRole("listitem", { name: filaVisual })
        .locator('input[type="file"]')
        .setInputFiles({ name: "recibo.pdf", mimeType: "application/pdf", buffer: pdfConTexto(["RECIBO DE PRUEBA", "DNI 11222333"]) });
    },
    lista: (page) => page.getByRole("dialog", { name: copyRecibos.dialogos.dniNoEncontrado.title }),
  },
  {
    // CR-6: a registered file without the "Firma Empleado" spot.
    nombre: "recibos-sin-lugar-firma",
    abrir: async (page) => {
      filaVisual = await abrirRecibos(page, "recibos-lugar");
    },
    trasCargar: async (page) => {
      await page
        .getByRole("listitem", { name: filaVisual })
        .locator('input[type="file"]')
        .setInputFiles({ name: "recibo.pdf", mimeType: "application/pdf", buffer: pdfConTexto(["RECIBO DE PRUEBA", "DNI 27333444"]) });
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
    // CR-7: Carga in June or December, two slots per row.
    nombre: "recibos-aguinaldo",
    abrir: async (page) => {
      filaVisual = await abrirRecibos(page, "recibos-aguinaldo", { aguinaldo: true });
    },
    lista: (page) => page.getByRole("listitem", { name: filaVisual }).getByRole("group", { name: copyRecibos.tipos.aguinaldo }),
  },
  {
    // CR-7: Estado de firmas in June or December, both types and their counts.
    nombre: "recibos-estado-aguinaldo",
    abrir: async (page) => {
      estadoVisual = await abrirEstado(page, "recibos-estado-aguinaldo", { aguinaldo: true });
    },
    lista: (page) => page.getByTestId("conteo-estado-aguinaldo"),
  },
  {
    // CR-7: Mis Recibos with the sueldo and the aguinaldo of one period.
    nombre: "mis-recibos-aguinaldo",
    abrir: async (page) => {
      misRecibosAguinaldo = await abrirMisRecibos(page, "mis-recibos-aguinaldo", { aguinaldo: true });
    },
    lista: (page) => page.getByRole("listitem", { name: misRecibosAguinaldo }),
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
        await comprobarYCapturar(page, pantalla.nombre, ancho, tema);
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
