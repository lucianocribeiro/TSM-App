import { expect, test, type Page } from "@playwright/test";
import { copy } from "../src/lib/copy/es-AR";
import { formatCopy } from "../src/lib/copy/format";
import { copyLicencias } from "../src/lib/copy/licencias";
import { copyLicenciasAdmin } from "../src/lib/copy/licencias-admin";
import { copyNotificaciones } from "../src/lib/copy/notificaciones";
import { adminNuevo, empleadoCompleto, registro, solicitudPendiente } from "./datos";
import { loginAs, mainNav } from "./helpers";
import { localServiceClient } from "./service";

// F3-05: the Admin's side of leaves, from the inbox, the detail and the
// legajo. Leaves cannot be deleted by any role: these accounts stay in the
// local database.

const t = copyLicenciasAdmin;
const l = copyLicencias;
const cuentas = registro();
test.afterAll(cuentas.limpiar);

const archivo = (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 prueba e2e") });
const itemDe = (page: Page, texto: string) => page.getByTestId("bandeja-item").filter({ hasText: texto });
const estado = (page: Page) => page.getByTestId("estado-licencia").first();
const boton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

// A pending leave of the account, asked for without notifying anyone.
async function sembrar(empleadoId: string, desde: string, hasta: string): Promise<string> {
  const service = localServiceClient();
  const { data, error } = await service.from("licencias").insert({ empleado_id: empleadoId, tipo: "examen", desde, hasta }).select("id").single();
  expect(error).toBeNull();
  const linea = await service.from("licencia_historial").insert({ licencia_id: data!.id, actor_id: empleadoId, estado_nuevo: "pendiente" });
  expect(linea.error).toBeNull();
  return data!.id;
}

async function abrirComo(page: Page, label: string) {
  const empleado = await empleadoCompleto(label, cuentas.add);
  const admin = await adminNuevo(`${label}-admin`, cuentas.add);
  await loginAs(page, admin);
  return { empleado, admin };
}

test("the inbox: the filter by type, and the Admin's own request without actions", async ({ page }) => {
  const { empleado, admin } = await abrirComo(page, "licadm-bandeja");
  await solicitudPendiente(empleado, [{ campo: "alergias", valor_propuesto: "Polen" }]);
  await sembrar(empleado.id, "2027-03-10", "2027-03-12");
  const propia = await sembrar(admin.id, "2027-03-10", "2027-03-10");

  await page.goto("/aprobaciones");
  const filtro = page.getByRole("navigation", { name: t.bandeja.filtroLabel });
  await expect(filtro.getByRole("link", { name: t.bandeja.filtros.todas })).toHaveAttribute("aria-current", "page");
  await expect(itemDe(page, empleado.apellido)).toHaveCount(2);

  await filtro.getByRole("link", { name: t.bandeja.filtros.legajo }).click();
  await expect(page).toHaveURL(/\?tipo=legajo$/);
  await expect(itemDe(page, empleado.apellido)).toHaveCount(1);
  await expect(itemDe(page, empleado.apellido)).toHaveAttribute("data-clase", "solicitud");
  await expect(page.locator('[data-testid="bandeja-item"][data-clase="licencia"]')).toHaveCount(0);

  await filtro.getByRole("link", { name: t.bandeja.filtros.licencias }).click();
  await expect(page).toHaveURL(/\?tipo=licencias$/);
  const fila = itemDe(page, empleado.apellido);
  await expect(fila).toHaveCount(1);
  await expect(fila).toContainText("Licencia: Examen");
  await expect(fila).toContainText("10/03/2027 – 12/03/2027 · 3 días");
  await expect(fila).toContainText(l.estados.pendiente);
  await expect(fila).toContainText(l.sinComprobantes);

  const mia = itemDe(page, t.bandeja.tuPedido);
  await expect(mia).toHaveCount(1);
  await expect(mia.getByRole("link")).toHaveCount(0);
  await page.goto(`/aprobaciones/licencias/${propia}`);
  await expect(page.getByTestId("banner-propio")).toHaveText(t.detalle.propio);
  await expect(page.getByTestId("acciones-licencia")).toHaveCount(0);
});

test("attaches a proof, opens it and approves; the inbox no longer lists it", async ({ page, context }) => {
  const { empleado } = await abrirComo(page, "licadm-aprobar");
  await sembrar(empleado.id, "2027-04-01", "2027-04-02");
  await page.goto("/aprobaciones?tipo=licencias");
  await itemDe(page, empleado.apellido).getByRole("link", { name: copy.aprobaciones.bandeja.revisar }).click();
  await expect(page.getByRole("heading", { level: 1, name: empleado.nombre })).toBeVisible();
  await expect(page.getByTestId("historial-licencia")).toContainText(empleado.nombre);

  await page.getByLabel(l.detalle.adjuntarLabel).setInputFiles(archivo("nota.pdf"));
  await expect(page.getByTestId("aviso-licencia")).toHaveText(l.exito.adjuntado);
  await expect(page.getByTestId("comprobante")).toHaveCount(1);
  await expect(estado(page)).toHaveText(l.estados.pendiente);
  const pedida = context.waitForEvent("request", (request) => request.url().includes("/object/sign/licencias/"));
  const pestana = context.waitForEvent("page");
  await page.getByRole("button", { name: formatCopy(l.detalle.verLabel, { n: "1" }) }).click();
  expect(new URL((await pedida).url()).searchParams.get("token")).toBeTruthy();
  await (await pestana).close();

  await boton(page, t.detalle.aprobar).click();
  const dialogo = page.getByRole("dialog", { name: t.aprobarDialogo.title });
  await expect(dialogo).toContainText(empleado.nombre);
  await dialogo.getByRole("button", { name: t.aprobarDialogo.confirmar }).click();
  await expect(page.getByTestId("aviso-licencia")).toHaveText(t.exito.aprobada);
  await expect(estado(page)).toHaveText(l.estados.aprobada);
  await expect(boton(page, t.detalle.aprobar)).toHaveCount(0);
  await expect(boton(page, t.detalle.rechazar)).toHaveCount(0);
  await expect(boton(page, l.detalle.adjuntar)).toBeVisible();

  await page.goto("/aprobaciones?tipo=licencias");
  await expect(page.getByRole("heading", { level: 1, name: copy.aprobaciones.bandeja.title })).toBeVisible();
  await expect(itemDe(page, empleado.apellido)).toHaveCount(0);
});

test("asks for a proof, which the employee sees; then rejects, only with a reason", async ({ page, browser }) => {
  const { empleado } = await abrirComo(page, "licadm-rechazar");
  const id = await sembrar(empleado.id, "2027-05-03", "2027-05-04");
  const motivo = "Falta el certificado del examen";
  await page.goto(`/aprobaciones/licencias/${id}`);

  await boton(page, t.detalle.pedirComprobante).click();
  const pedir = page.getByRole("dialog", { name: t.comprobanteDialogo.title });
  await pedir.getByLabel(t.motivo.label, { exact: true }).fill(motivo);
  await expect(pedir.getByText(formatCopy(t.motivo.hint, { n: String(motivo.length), max: "500" }))).toBeVisible();
  await pedir.getByRole("button", { name: t.comprobanteDialogo.confirmar }).click();
  await expect(page.getByTestId("aviso-licencia")).toHaveText(t.exito.comprobantePedido);
  await expect(estado(page)).toHaveText(t.esperandoComprobante);
  await expect(boton(page, t.detalle.pedirComprobante)).toHaveCount(0);

  const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const suya = await contexto.newPage();
  await loginAs(suya, empleado);
  await suya.goto(`/mis-licencias/${id}`);
  await expect(suya.getByTestId("motivo-comprobante")).toContainText(motivo);
  await contexto.close();

  await boton(page, t.detalle.rechazar).click();
  const rechazar = page.getByRole("dialog", { name: t.rechazarDialogo.title });
  await rechazar.getByRole("button", { name: t.rechazarDialogo.confirmar }).click();
  await expect(rechazar.getByText(l.errors.motivoRequerido, { exact: true })).toBeVisible();
  await rechazar.getByLabel(t.motivo.label, { exact: true }).fill("No llegó a tiempo");
  await rechazar.getByRole("button", { name: t.rechazarDialogo.confirmar }).click();
  await expect(page.getByTestId("aviso-licencia")).toHaveText(t.exito.rechazada);
  await expect(estado(page)).toHaveText(l.estados.rechazada);
  await expect(page.getByTestId("historial-licencia")).toHaveCount(3);
  await expect(page.getByTestId("historial-licencia").nth(2)).toContainText("No llegó a tiempo");
  await expect(page.getByTestId("acciones-licencia")).toHaveCount(0);
});

test("enters a leave from the legajo with a proof: approved and notified; not from the Admin's own", async ({ page }) => {
  const { empleado, admin } = await abrirComo(page, "licadm-cargar");
  await page.goto(`/legajos/${empleado.id}`);
  const seccion = page.getByTestId("licencias-legajo");
  await expect(seccion).toContainText(t.legajo.vacio);
  await boton(page, t.legajo.cargar).click();
  await expect(page.getByRole("heading", { level: 2, name: t.formulario.title })).toBeFocused();
  const f = l.formulario;
  await page.getByLabel(f.tipo, { exact: true }).selectOption("vacaciones");
  await page.getByLabel(f.desde, { exact: true }).fill("2027-06-01");
  await page.getByLabel(f.hasta, { exact: true }).fill("2027-06-14");
  await page.getByLabel(f.archivosLabel).setInputFiles(archivo("nota.pdf"));
  await boton(page, t.formulario.enviar).click();
  await expect(page.getByTestId("aviso-licencias")).toHaveText(t.exito.cargada);
  const fila = page.getByTestId("licencia-legajo");
  await expect(fila).toHaveCount(1);
  await expect(fila).toContainText("01/06/2027 – 14/06/2027 · 14 días");
  await expect(fila).toContainText(l.estados.aprobada);

  const { data } = await localServiceClient().from("notificaciones").select("tipo").eq("destinatario_id", empleado.id);
  expect(data).toEqual([{ tipo: "licencia_aprobada" }]);

  await fila.getByRole("link").click();
  await expect(page).toHaveURL(/\/aprobaciones\/licencias\//);
  await expect(page.getByTestId("comprobante")).toHaveCount(1);
  await expect(page.getByText(/^Cargada por /)).toBeVisible();

  await page.goto(`/legajos/${admin.id}`);
  await expect(seccion).toContainText(t.legajo.propio);
  await expect(boton(page, t.legajo.cargar)).toHaveCount(0);
});

test("the notification of a new request leads to it; the badge shows it on navigation", async ({ page }) => {
  const { empleado, admin } = await abrirComo(page, "licadm-notificacion");
  await expect(page.getByTestId("campana")).toHaveAccessibleName(/Notificaciones: 0 sin leer$/);
  const id = await sembrar(empleado.id, "2027-07-01", "2027-07-02");
  const creada = await localServiceClient().rpc("notificacion_crear", { p_destinatario: admin.id, p_tipo: "licencia_pendiente", p_entidad: id });
  expect(creada.error).toBeNull();

  await mainNav(page).getByRole("link", { name: copy.nav.legajos, exact: true }).click();
  await expect(page).toHaveURL(/\/legajos$/);
  await expect(page.getByTestId("campana")).toHaveAccessibleName(/^Aprobaciones: \d+ pendientes\. Notificaciones: 1 sin leer$/);
  await page.getByTestId("campana").click();
  const notificacion = page.getByTestId("notificacion");
  await expect(notificacion).toContainText(copyNotificaciones.tipos.licencia_pendiente);
  await notificacion.click();
  await expect(page).toHaveURL(new RegExp(`/aprobaciones/licencias/${id}$`));
  await expect(page.getByTestId("acciones-licencia")).toBeVisible();
  await expect(page.getByTestId("campana")).toHaveAccessibleName(/Notificaciones: 0 sin leer$/);
});
