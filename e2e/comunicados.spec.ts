import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { copyComunicados } from "../src/lib/copy/comunicados";
import { copyComunicadosAdmin } from "../src/lib/copy/comunicados-admin";
import { copy } from "../src/lib/copy/es-AR";
import { formatCopy } from "../src/lib/copy/format";
import { copyNotificaciones } from "../src/lib/copy/notificaciones";
import { adminNuevo, empleadoCompleto, pdf, registro, sesionDe } from "./datos";
import { loginAs, mainNav } from "./helpers";
import { fillLaboral, localServiceClient, seedAdminClient } from "./service";

// F3-08: announcements for an Área of this file or for chosen people, so no
// other test's account gets them. "Todas" is in comunicados.serial.spec.ts.
// Every announcement is deleted at the end; the Admins stay in the local
// database (comunicados_borrados names them).

const t = copyComunicados;
const a = copyComunicadosAdmin;
const f = a.formulario;
const cuentas = registro();
const MARCA = `E2E comunicados ${randomUUID().slice(0, 8)}`;
const titulos: string[] = [];
const nuevoTitulo = (texto: string) => {
  const titulo = `${texto} ${randomUUID().slice(0, 8)}`;
  titulos.push(titulo);
  return titulo;
};

test.afterAll(async () => {
  const service = localServiceClient();
  const { data } = await service.from("comunicados").select("id").in("titulo", titulos);
  const admin = await seedAdminClient();
  for (const { id } of data ?? []) {
    const { data: paths } = await admin.rpc("comunicado_borrar", { p_id: id });
    if (paths?.length) await service.storage.from("comunicados").remove(paths);
  }
  await cuentas.limpiar();
  await service.from("catalogo_items").delete().like("nombre", `${MARCA}%`).eq("lista", "puesto");
  await service.from("catalogo_items").delete().like("nombre", `${MARCA}%`);
});

// Another person, in their own browser.
async function abrirComo(browser: Browser, user: { email: string; password: string }): Promise<Page> {
  const page = await (await browser.newContext({ baseURL: test.info().project.use.baseURL })).newPage();
  await loginAs(page, user);
  return page;
}
async function idDe(titulo: string): Promise<string> {
  const { data, error } = await localServiceClient().from("comunicados").select("id").eq("titulo", titulo).single();
  expect(error).toBeNull();
  return data!.id;
}
async function publicado(admin: { email: string; password: string }, titulo: string, personas: string[]): Promise<string> {
  const { data, error } = await (await sesionDe(admin)).rpc("comunicado_publicar", {
    p_id: randomUUID(),
    p_titulo: titulo,
    p_cuerpo: "Texto de prueba",
    p_audiencia: "personas",
    p_personas: personas,
  });
  expect(error).toBeNull();
  return data!;
}
const recibido = (page: Page, titulo: string) => page.getByTestId("comunicado").filter({ hasText: titulo });
const gestionado = (page: Page, titulo: string) => page.getByTestId("comunicado-gestion").filter({ hasText: titulo });
const aviso = (page: Page) => page.getByTestId("aviso-comunicados");
async function completar(page: Page, titulo: string, cuerpo: string, audiencia: string) {
  await page.getByLabel(f.titulo, { exact: true }).fill(titulo);
  await page.getByLabel(f.cuerpo, { exact: true }).fill(cuerpo);
  await page.getByLabel(f.audiencia, { exact: true }).selectOption(audiencia);
}
async function elegir(page: Page, persona: { apellido: string; nombre: string }) {
  await page.getByLabel(f.buscar, { exact: true }).fill(persona.apellido);
  await page.getByRole("button", { name: formatCopy(f.agregarLabel, { nombre: persona.nombre }), exact: true }).click();
  await expect(page.getByTestId("persona-elegida").filter({ hasText: persona.nombre })).toHaveCount(1);
}

test("for an Área: who has it sees the announcement, who does not gets the 404; the text is shown as written", async ({ page, browser }) => {
  const service = localServiceClient();
  const { data: area, error } = await service.from("catalogo_items").insert({ lista: "area", nombre: MARCA }).select("id").single();
  expect(error).toBeNull();
  expect((await service.from("catalogo_items").insert({ lista: "puesto", area_id: area!.id, nombre: `${MARCA} puesto` })).error).toBeNull();
  const dentro = await empleadoCompleto("com-dentro", cuentas.add);
  const fuera = await empleadoCompleto("com-fuera", cuentas.add);
  await fillLaboral(dentro.id, { numero_legajo: `CO-${dentro.id.slice(0, 8)}`, area: MARCA, puesto: `${MARCA} puesto` });

  await loginAs(page, await adminNuevo("com-area-admin", cuentas.add));
  await mainNav(page).getByRole("link", { name: copy.nav.comunicados }).click();
  await page.getByRole("link", { name: a.gestionar, exact: true }).click();
  await page.getByRole("link", { name: a.gestion.nuevo, exact: true }).click();
  await expect(page).toHaveURL(/\/comunicados\/nuevo$/);
  const titulo = nuevoTitulo("Inventario");
  await completar(page, titulo, "Primera línea\n\n<b>Segunda</b> https://example.test", "area");
  await page.getByLabel(f.area, { exact: true }).selectOption({ label: MARCA });
  await page.getByRole("button", { name: f.publicar, exact: true }).click();
  await expect(aviso(page)).toContainText(a.exito.publicado);
  await expect(gestionado(page, titulo)).toContainText(`Área: ${MARCA}`);
  await expect(gestionado(page, titulo)).toContainText("Leído por 0 de 1");
  // It is not for this Admin.
  await page.goto("/comunicados");
  await expect(recibido(page, titulo)).toHaveCount(0);

  const deDentro = await abrirComo(browser, dentro);
  await deDentro.goto("/comunicados");
  await recibido(deDentro, titulo).getByRole("link").click();
  const cuerpo = deDentro.getByTestId("comunicado-cuerpo");
  await expect(cuerpo).toHaveText("Primera línea\n\n<b>Segunda</b> https://example.test");
  await expect(cuerpo.locator("*")).toHaveCount(0);
  await expect(deDentro.locator("main")).not.toContainText(MARCA);
  await expect(deDentro.getByRole("button", { name: a.borrar.abrir })).toHaveCount(0);

  const deFuera = await abrirComo(browser, fuera);
  await deFuera.goto("/comunicados");
  await expect(recibido(deFuera, titulo)).toHaveCount(0);
  expect((await deFuera.goto(`/comunicados/${await idDe(titulo)}`))?.status()).toBe(404);
  expect((await deFuera.goto(`/comunicados/${randomUUID()}`))?.status()).toBe(404);
});

test("for chosen people: read, edited (unread and told again), who read it, and deleted", async ({ page, browser }) => {
  const ana = await empleadoCompleto("com-ana", cuentas.add);
  const beto = await empleadoCompleto("com-beto", cuentas.add);
  await loginAs(page, await adminNuevo("com-personas-admin", cuentas.add));
  await page.goto("/comunicados/nuevo");
  const titulo = nuevoTitulo("Capacitación");
  await completar(page, titulo, "Los esperamos.", "personas");
  await elegir(page, ana);
  await elegir(page, beto);
  await page.getByLabel(f.adjuntosLabel).setInputFiles([pdf("programa <i>2027")]);
  await page.getByRole("button", { name: f.publicar, exact: true }).click();
  await expect(aviso(page)).toContainText(a.exito.publicado);
  await expect(gestionado(page, titulo)).toContainText("2 personas");
  await expect(gestionado(page, titulo).getByTestId("adjunto")).toHaveText([/^programa <i>2027\.pdf/]);
  const id = await idDe(titulo);

  // Ana opens it: read.
  const deAna = await abrirComo(browser, ana);
  await expect(mainNav(deAna).getByRole("link", { name: "Comunicados, 1 sin leer" })).toBeVisible();
  await deAna.goto(`/comunicados/${id}`);
  await expect(deAna.getByTestId("adjunto")).toHaveText([/^programa <i>2027\.pdf/]);
  await expect(deAna.getByTestId("adjunto").locator("i, a")).toHaveCount(0);
  await expect(mainNav(deAna).getByRole("link", { name: copy.nav.comunicados, exact: true })).toBeVisible();
  await deAna.goto("/comunicados");
  await expect(recibido(deAna, titulo)).toHaveAttribute("data-leido", "true");
  await expect(deAna.getByTestId("comunicados-sin-leer")).toHaveText("0 sin leer");

  await page.reload();
  await gestionado(page, titulo).getByRole("link", { name: "Leído por 1 de 2" }).click();
  await expect(page.getByTestId("leido-por")).toHaveText("Leído por 1 de 2");
  await expect(page.getByTestId("leyeron").getByRole("listitem")).toHaveText([new RegExp(`^${ana.nombre}Leído el `)]);
  await expect(page.getByTestId("faltan").getByRole("listitem")).toHaveText([beto.nombre]);

  // Edited: asks first; without its file; unread and told again.
  await page.goto(`/comunicados/${id}/editar`);
  const editado = nuevoTitulo("Capacitación editada");
  await page.getByLabel(f.titulo, { exact: true }).fill(editado);
  await expect(page.getByTestId("adjunto-actual")).toContainText("programa <i>2027.pdf");
  await page.getByRole("button", { name: formatCopy(f.quitarLabel, { nombre: "programa <i>2027.pdf" }), exact: true }).click();
  await page.getByRole("button", { name: f.guardar, exact: true }).click();
  const confirmacion = page.getByRole("dialog", { name: a.confirmarEdicion.title });
  await expect(confirmacion).toContainText("Al guardar, el comunicado vuelve a quedar sin leer para todos y se avisa de nuevo.");
  await confirmacion.getByRole("button", { name: a.confirmarEdicion.confirmar }).click();
  await expect(aviso(page)).toContainText(a.exito.editado);
  await expect(gestionado(page, editado)).toContainText("Editado el ");
  await expect(gestionado(page, editado)).toContainText("Leído por 0 de 2");

  await deAna.goto("/comunicados");
  await expect(recibido(deAna, editado)).toHaveAttribute("data-leido", "false");
  await expect(recibido(deAna, editado)).toContainText(t.sinLeer);
  await expect(recibido(deAna, editado)).not.toContainText("adjunto");
  await deAna.getByTestId("campana").click();
  const avisos = deAna.getByTestId("notificacion");
  await expect(avisos).toHaveText([new RegExp(copyNotificaciones.tipos.comunicado_editado), new RegExp(copyNotificaciones.tipos.comunicado_nuevo)]);
  await avisos.first().click();
  await expect(deAna).toHaveURL(new RegExp(`/comunicados/${id}\\?`));
  await expect(deAna.getByRole("heading", { level: 2, name: editado })).toBeVisible();

  // Deleted from its detail: gone for everyone, with its notifications.
  await page.goto(`/comunicados/${id}`);
  await page.getByRole("button", { name: a.borrar.abrir, exact: true }).click();
  const borrar = page.getByRole("dialog", { name: a.borrar.title });
  await expect(borrar).toContainText("Se va a borrar para todos, con sus adjuntos. No se puede deshacer.");
  await borrar.getByRole("button", { name: a.borrar.confirmar }).click();
  await expect(aviso(page)).toContainText(a.exito.borrado);
  await expect(gestionado(page, editado)).toHaveCount(0);
  // Where a notification already on someone's screen leads.
  await deAna.goto(`/comunicados/${id}?aviso=1`);
  await expect(deAna).toHaveURL(/\/comunicados$/);
  await expect(recibido(deAna, editado)).toHaveCount(0);
  await deAna.getByTestId("campana").click();
  await expect(deAna.getByTestId("campana-panel")).toContainText(copyNotificaciones.vacio);
});

test("an edit that leaves someone out: their old notification leads to the list", async ({ page }) => {
  const ana = await empleadoCompleto("com-sale", cuentas.add);
  const beto = await empleadoCompleto("com-queda", cuentas.add);
  const admin = await adminNuevo("com-sale-admin", cuentas.add);
  const titulo = nuevoTitulo("Cambio de turno");
  const id = await publicado(admin, titulo, [ana.id, beto.id]);
  const { error } = await (await sesionDe(admin)).rpc("comunicado_editar", { p_id: id, p_titulo: titulo, p_cuerpo: "Otro", p_audiencia: "personas", p_personas: [beto.id] });
  expect(error).toBeNull();
  await loginAs(page, ana);
  await page.getByTestId("campana").click();
  await page.getByTestId("notificacion").click();
  await expect(page).toHaveURL(/\/comunicados$/);
  await expect(page.getByTestId("comunicados-vacio")).toHaveText("No tenés comunicados.");
});

test("the form says what is wrong, and a file that does not upload publishes nothing", async ({ page }) => {
  await loginAs(page, await adminNuevo("com-valida-admin", cuentas.add));
  const ana = await empleadoCompleto("com-valida", cuentas.add);
  await page.goto("/comunicados/nuevo");
  const publicar = page.getByRole("button", { name: f.publicar, exact: true });
  await publicar.click();
  for (const mensaje of [a.errors.tituloRequerido, a.errors.cuerpoRequerido]) await expect(page.getByText(mensaje)).toBeVisible();
  for (const [audiencia, mensaje] of [["area", a.errors.areaRequerida], ["sucursal", a.errors.sucursalRequerida], ["personas", a.errors.destinatariosRequeridos]] as const) {
    await page.getByLabel(f.audiencia, { exact: true }).selectOption(audiencia);
    await publicar.click();
    await expect(page.getByText(mensaje)).toBeVisible();
  }
  const titulo = nuevoTitulo("Con archivos");
  await completar(page, titulo, "Texto", "personas");
  await expect(page.getByText(`${titulo.length} de 150 caracteres`)).toBeVisible();
  await expect(page.getByText("5 de 10.000 caracteres")).toBeVisible();
  await elegir(page, ana);

  const elegidos = page.getByTestId("archivo-elegido");
  const adjuntar = page.getByLabel(f.adjuntosLabel);
  await adjuntar.setInputFiles({ name: "nota.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(page.getByText(copy.documentos.validation.fileTypeNotAllowed)).toBeVisible();
  await adjuntar.setInputFiles(["1", "2", "3", "4", "5", "6"].map(pdf));
  await expect(page.getByText(a.errors.limiteAdjuntos)).toBeVisible();
  await expect(elegidos).toHaveCount(0);

  await adjuntar.setInputFiles([pdf("uno")]);
  await page.route("**/storage/v1/object/comunicados/**", (route) => route.abort());
  await publicar.click();
  await expect(page.getByTestId("error-comunicado")).toHaveText(formatCopy(a.errors.subirPublicar, { archivo: "uno.pdf" }));
  expect((await localServiceClient().from("comunicados").select("id").eq("titulo", titulo)).data).toEqual([]);
  // Nothing was lost: the retry publishes.
  await page.unroute("**/storage/v1/object/comunicados/**");
  await expect(elegidos).toHaveCount(1);
  await publicar.click();
  await expect(aviso(page)).toContainText(a.exito.publicado);
});

test("a deactivated person is marked in the edition and has to be taken out", async ({ page }) => {
  const queda = await empleadoCompleto("com-activa", cuentas.add);
  const baja = await empleadoCompleto("com-baja", cuentas.add);
  const admin = await adminNuevo("com-baja-admin", cuentas.add);
  const titulo = nuevoTitulo("Con una baja");
  const id = await publicado(admin, titulo, [queda.id, baja.id]);
  expect((await localServiceClient().from("profiles").update({ estado_cuenta: "inactiva" }).eq("id", baja.id)).error).toBeNull();
  await loginAs(page, admin);
  await page.goto(`/comunicados/${id}/editar`);
  const elegida = (nombre: string) => page.getByTestId("persona-elegida").filter({ hasText: nombre });
  await expect(elegida(baja.nombre)).toContainText(f.desactivada);
  await expect(elegida(queda.nombre)).not.toContainText(f.desactivada);
  await page.getByRole("button", { name: f.guardar, exact: true }).click();
  await expect(page.getByText(a.errors.personasDesactivadas)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: formatCopy(f.quitarLabel, { nombre: baja.nombre }), exact: true }).click();
  await page.getByRole("button", { name: f.guardar, exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: a.confirmarEdicion.confirmar }).click();
  await expect(aviso(page)).toContainText(a.exito.editado);
  await expect(gestionado(page, titulo)).toContainText("1 persona");
});

test("an Empleado does not reach the management pages, not even of an announcement of theirs", async ({ page }) => {
  const ana = await empleadoCompleto("com-acceso", cuentas.add);
  const id = await publicado(await adminNuevo("com-acceso-admin", cuentas.add), nuevoTitulo("Acceso"), [ana.id]);
  await loginAs(page, ana);
  for (const path of ["/comunicados/gestion", "/comunicados/nuevo", `/comunicados/${id}/editar`, `/comunicados/${id}/lecturas`]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/mi-legajo$/);
  }
  await page.goto("/comunicados");
  await expect(page.getByTestId("comunicado")).toHaveCount(1);
  await expect(page.getByRole("link", { name: a.gestionar })).toHaveCount(0);
});
