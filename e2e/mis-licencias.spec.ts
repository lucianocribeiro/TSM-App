import { expect, test, type Page } from "@playwright/test";
import { copyLicencias } from "../src/lib/copy/licencias";
import { formatCopy } from "../src/lib/copy/format";
import { copyNotificaciones } from "../src/lib/copy/notificaciones";
import { adminNuevo, registro } from "./datos";
import { loginAs } from "./helpers";
import { createE2EUser, localServiceClient, seedAdminClient } from "./service";

// F3-04: Mis licencias, from the request to the detail. The Admin's steps
// (F3-05) are set up with the seed Admin's session and the real functions.
// Leaves cannot be deleted by any role: these accounts stay in the local
// database.

const t = copyLicencias;
const cuentas = registro();
test.afterAll(cuentas.limpiar);

const archivo = (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 prueba e2e") });
const filas = (page: Page) => page.getByTestId("mi-licencia");
const estado = (page: Page) => page.getByTestId("estado-licencia").first();

async function empleado(page: Page, label: string) {
  const user = await createE2EUser(label);
  cuentas.add(user.id);
  await loginAs(page, user);
  return user;
}

async function abrirFormulario(page: Page) {
  await page.getByRole("button", { name: t.pedir }).click();
  await expect(page.getByRole("heading", { level: 2, name: t.formulario.title })).toBeFocused();
}

async function completar(page: Page, desde: string, hasta: string) {
  await page.getByLabel(t.formulario.tipo, { exact: true }).selectOption("salud");
  await page.getByLabel(t.formulario.desde, { exact: true }).fill(desde);
  await page.getByLabel(t.formulario.hasta, { exact: true }).fill(hasta);
}

const enviar = (page: Page) => page.getByRole("button", { name: t.formulario.enviar }).click();

// A pending leave of the account, asked for without notifying anyone.
async function sembrar(empleadoId: string, desde: string, hasta: string): Promise<string> {
  const service = localServiceClient();
  const { data, error } = await service.from("licencias").insert({ empleado_id: empleadoId, tipo: "examen", desde, hasta }).select("id").single();
  expect(error).toBeNull();
  const linea = await service.from("licencia_historial").insert({ licencia_id: data!.id, actor_id: empleadoId, estado_nuevo: "pendiente" });
  expect(linea.error).toBeNull();
  return data!.id;
}

test("asks for a leave without proofs, then an overlapping one is refused with its message", async ({ page }) => {
  await empleado(page, "lic-pedir");
  await page.getByRole("link", { name: "Licencias", exact: true }).click();
  await expect(page).toHaveURL(/\/mis-licencias$/);
  await expect(page.getByTestId("mis-licencias-vacio")).toHaveText(t.vacio);

  await abrirFormulario(page);
  await enviar(page);
  for (const mensaje of [t.errors.tipoRequerido, t.errors.desdeRequerida, t.errors.hastaRequerida]) {
    await expect(page.getByText(mensaje, { exact: true })).toBeVisible();
  }
  await completar(page, "2027-03-10", "2027-03-09");
  await enviar(page);
  await expect(page.getByText(t.errors.fechasInvalidas, { exact: true })).toBeVisible();
  await page.getByLabel(t.formulario.hasta, { exact: true }).fill("2027-03-12");
  await page.getByLabel(t.formulario.nota, { exact: true }).fill("Turno médico");
  await expect(page.getByText(formatCopy(t.formulario.notaHint, { n: "12", max: "500" }))).toBeVisible();
  await enviar(page);

  await expect(page.getByTestId("aviso-licencias")).toHaveText(t.exito.pedida);
  await expect(filas(page)).toHaveCount(1);
  await expect(filas(page)).toContainText("10/03/2027 – 12/03/2027 · 3 días");
  await expect(filas(page)).toContainText(t.sinComprobantes);
  await expect(filas(page)).toContainText(t.estados.pendiente);

  await abrirFormulario(page);
  await completar(page, "2027-03-12", "2027-03-20");
  await enviar(page);
  await expect(page.getByTestId("error-pedido")).toHaveText(t.errors.superpuesta);
  await page.getByRole("button", { name: t.formulario.cancelar }).click();
  await expect(filas(page)).toHaveCount(1);
});

test("asks with 2 proofs; the detail shows them, attaches another, opens one, and cancels", async ({ page, context }) => {
  await empleado(page, "lic-archivos");
  await page.goto("/mis-licencias");
  await abrirFormulario(page);
  await completar(page, "2027-04-01", "2027-04-01");
  const elegir = page.getByLabel(t.formulario.archivosLabel);
  await elegir.setInputFiles({ name: "nota.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(page.getByTestId("archivo-elegido")).toHaveCount(0);
  await expect(page.locator("form").getByRole("alert")).toContainText("nota.txt");
  await elegir.setInputFiles([archivo("uno.pdf"), archivo("dos.pdf"), archivo("tres.pdf")]);
  await page.getByRole("button", { name: formatCopy(t.formulario.quitarLabel, { archivo: "tres.pdf" }) }).click();
  await expect(page.getByTestId("archivo-elegido")).toHaveText([/uno\.pdf/, /dos\.pdf/]);
  await enviar(page);
  await expect(page.getByTestId("aviso-licencias")).toHaveText(t.exito.pedida);
  await expect(filas(page)).toContainText("1 día");
  await expect(filas(page)).toContainText("2 comprobantes");

  await filas(page).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: t.tipos.salud })).toBeVisible();
  await expect(page.getByTestId("comprobante")).toHaveCount(2);
  await expect(page.getByTestId("historial-licencia")).toHaveCount(1);

  await page.getByLabel(t.detalle.adjuntarLabel).setInputFiles(archivo("tres.pdf"));
  await expect(page.getByTestId("aviso-licencia")).toHaveText(t.exito.adjuntado);
  await expect(page.getByTestId("comprobante")).toHaveCount(3);

  // Ver: a new tab, on a signed URL of the bucket.
  const pedida = context.waitForEvent("request", (request) => request.url().includes("/object/sign/licencias/"));
  const pestana = context.waitForEvent("page");
  await page.getByRole("button", { name: formatCopy(t.detalle.verLabel, { n: "1" }) }).click();
  expect(new URL((await pedida).url()).searchParams.get("token")).toBeTruthy();
  await (await pestana).close();

  await page.getByRole("button", { name: t.detalle.cancelar }).click();
  const dialogo = page.getByRole("dialog", { name: t.cancelarDialogo.title });
  await dialogo.getByRole("button", { name: t.cancelarDialogo.volver }).click();
  await expect(estado(page)).toHaveText(t.estados.pendiente);
  await page.getByRole("button", { name: t.detalle.cancelar }).click();
  await dialogo.getByRole("button", { name: t.cancelarDialogo.confirmar }).click();
  await expect(page.getByTestId("aviso-licencia")).toHaveText(t.exito.cancelada);
  await expect(estado(page)).toHaveText(t.estados.cancelada);
  await expect(page.getByTestId("historial-licencia")).toHaveCount(2);
  await expect(page.getByRole("button", { name: t.detalle.adjuntar })).toHaveCount(0);
  await expect(page.getByRole("button", { name: t.detalle.cancelar })).toHaveCount(0);
  await expect(page.getByTestId("comprobante")).toHaveCount(3);
});

test("a failed upload does not hide that the leave exists", async ({ page }) => {
  await empleado(page, "lic-subida-falla");
  await page.goto("/mis-licencias");
  await page.route("**/storage/v1/object/licencias/**", (route) => route.abort());
  await abrirFormulario(page);
  await completar(page, "2027-05-03", "2027-05-04");
  await page.getByLabel(t.formulario.archivosLabel).setInputFiles([archivo("uno.pdf"), archivo("dos.pdf")]);
  await enviar(page);
  await expect(page.getByTestId("aviso-licencias")).toHaveText(formatCopy(t.exito.pedidaSinVarios, { n: "2" }));
  await expect(filas(page)).toContainText(t.sinComprobantes);
});

test("a requested proof: the notification leads to the detail, with the reason; attaching it goes back to pending", async ({ page }) => {
  const user = await createE2EUser("lic-comprobante");
  cuentas.add(user.id);
  const id = await sembrar(user.id, "2027-06-01", "2027-06-02");
  const motivo = "Falta el certificado del examen";
  const admin = await seedAdminClient();
  expect((await admin.rpc("licencia_pedir_comprobante", { p_licencia: id, p_motivo: motivo })).error).toBeNull();

  await loginAs(page, user);
  await page.goto("/mis-licencias");
  await expect(page.getByTestId("aviso-comprobante")).toContainText(t.aviso.title);
  await expect(page.getByTestId("aviso-comprobante")).toContainText(motivo);

  await page.getByTestId("campana").click();
  const notificacion = page.getByTestId("notificacion");
  await expect(notificacion).toContainText(copyNotificaciones.tipos.licencia_comprobante_pedido);
  await notificacion.click();
  await expect(page).toHaveURL(new RegExp(`/mis-licencias/${id}$`));
  await expect(page.getByTestId("motivo-comprobante")).toContainText(motivo);
  await expect(estado(page)).toHaveText(t.estados.comprobante_pedido);

  await page.getByLabel(t.detalle.adjuntarLabel).setInputFiles(archivo("certificado.pdf"));
  await expect(page.getByTestId("aviso-licencia")).toHaveText(t.exito.adjuntado);
  await expect(estado(page)).toHaveText(t.estados.pendiente);
  await expect(page.getByTestId("motivo-comprobante")).toHaveCount(0);
  // The reason stays in the history.
  await expect(page.getByTestId("historial-licencia")).toHaveCount(3);
  await expect(page.getByTestId("historial-licencia").nth(1)).toContainText(motivo);
});

test("someone else's leave is not found, for an Empleado and for an Admin, as one that does not exist", async ({ page, browser }) => {
  const otro = await createE2EUser("lic-ajena");
  cuentas.add(otro.id);
  const ajena = await sembrar(otro.id, "2027-07-01", "2027-07-02");
  await empleado(page, "lic-curioso");
  const admin = await adminNuevo("lic-admin", cuentas.add);
  const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const deAdmin = await contexto.newPage();
  await loginAs(deAdmin, admin);
  for (const p of [page, deAdmin]) {
    for (const id of [ajena, "00000000-0000-4000-8000-00000000dead", "x"]) {
      expect((await p.goto(`/mis-licencias/${id}`))?.status(), id).toBe(404);
    }
    await p.goto("/mis-licencias");
    await expect(p.getByTestId("mis-licencias-vacio")).toBeVisible();
  }
  await contexto.close();
});
