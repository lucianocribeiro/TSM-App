import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { copyComunicados } from "../src/lib/copy/comunicados";
import { copyComunicadosAdmin } from "../src/lib/copy/comunicados-admin";
import { copy } from "../src/lib/copy/es-AR";
import { formatCopy } from "../src/lib/copy/format";
import { copyLicencias } from "../src/lib/copy/licencias";
import { copyMisRecibos } from "../src/lib/copy/mis-recibos";
import { CSP_IMAGENES } from "../src/lib/seguridad/cabeceras";
import { THEME_COOKIE } from "../src/lib/theme/theme";
import { adminNuevo, documentoPendiente, empleadoCompleto, pdf, registro } from "./datos";
import { loginAs } from "./helpers";
import { firmadoConServicio, reciboPublicado } from "./recibos-datos";
import { localServiceClient, seedAdminClient } from "./service";

// F3-09: the security headers, and the main screens of both roles under the
// enforced Content-Security-Policy with no violation. Receipts, leaves and
// announcements keep their accounts in the local database.

const cuentas = registro();
const comunicados: string[] = [];
test.afterAll(async () => {
  for (const id of comunicados) {
    const admin = await seedAdminClient();
    const { data: paths } = await admin.rpc("comunicado_borrar", { p_id: id });
    if (paths?.length) await localServiceClient().storage.from("comunicados").remove(paths);
  }
  await cuentas.limpiar();
});

const FIJAS = {
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
  "cross-origin-opener-policy": "same-origin",
};

// Every violation the browser reports, in any page of the context (the blank
// tab of "Ver" included), by the event and by the console.
async function vigilar(context: BrowserContext): Promise<string[]> {
  const violaciones: string[] = [];
  await context.exposeBinding("__violacion", (_, texto: string) => void violaciones.push(texto));
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      const avisar = (window as unknown as { __violacion: (texto: string) => void }).__violacion;
      avisar(`${location.pathname}: ${e.effectiveDirective} ${e.blockedURI}`);
    });
  });
  context.on("console", (mensaje) => {
    if (/content security policy|permissions.policy/i.test(mensaje.text())) violaciones.push(`console: ${mensaje.text()}`);
  });
  return violaciones;
}

async function visitar(page: Page, ruta: string) {
  const response = await page.goto(ruta);
  expect(response!.status(), ruta).toBe(200);
  await expect(page.getByRole("heading", { level: 1 }).first(), ruta).toBeVisible();
}

test("the headers, on the login, a signed-in page, a redirect and a static file", async ({ page, request }) => {
  const nonces = new Set<string>();
  const comprobar = (headers: Record<string, string>) => {
    expect(headers).toMatchObject(FIJAS);
    expect(headers["permissions-policy"]).toContain("camera=()");
    expect(headers["x-powered-by"]).toBeUndefined();
    const scripts = /script-src ([^;]+)/.exec(headers["content-security-policy"])![1];
    expect(scripts).not.toContain("unsafe");
    return /'nonce-([^']+)'/.exec(scripts)?.[1];
  };

  for (let i = 0; i < 2; i += 1) {
    const login = await request.get("/login");
    const nonce = comprobar(login.headers())!;
    nonces.add(nonce);
    // Every script of the page carries the nonce of its own response.
    const scripts = (await login.text()).match(/<script[^>]*>/g)!;
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) expect(script).toContain(`nonce="${nonce}"`);
  }
  expect(nonces.size).toBe(2);

  const redireccion = await request.get("/mi-legajo", { maxRedirects: 0 });
  expect(redireccion.status()).toBe(307);
  expect(comprobar(redireccion.headers())).toBeTruthy();
  expect(comprobar((await request.get("/logotsm.png")).headers())).toBeUndefined();

  await loginAs(page, await empleadoCompleto("seguridad-cabeceras", cuentas.add));
  expect(comprobar((await page.goto("/mi-legajo"))!.headers())).toBeTruthy();
});

test("/_next/image: its own policy and the fixed headers, and the logo is drawn", async ({ page, context, request }) => {
  const violaciones = await vigilar(context);
  await page.goto("/login");
  const logo = page.locator('img[src*="/_next/image"]').first();
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(violaciones).toEqual([]);

  const imagen = await request.get((await logo.getAttribute("src"))!);
  const error = await request.get("/_next/image?url=%2Fno-existe.png&w=96&q=75");
  expect(imagen.status()).toBe(200);
  expect(imagen.headers()["content-type"]).toContain("image/");
  expect(error.ok()).toBe(false);
  for (const respuesta of [imagen, error]) {
    expect(respuesta.headers()).toMatchObject(FIJAS);
    expect(respuesta.headers()["permissions-policy"]).toContain("camera=()");
    expect(respuesta.headers()["content-security-policy"]).toBe(CSP_IMAGENES);
  }
});

test("an injected inline handler does not run, and is reported", async ({ page, context }) => {
  const violaciones = await vigilar(context);
  await page.goto("/login");
  await page.evaluate(() => {
    const caja = document.createElement("div");
    caja.innerHTML = '<img src="/no-existe.png" onerror="document.title = \'inyectado\'">';
    document.body.append(caja);
  });
  await expect.poll(() => violaciones.join("\n")).toContain("script-src-attr inline");
  expect(await page.title()).toBe(copy.app.name);
});

test("an Empleado's screens: no violation", async ({ page, context }) => {
  const violaciones = await vigilar(context);
  const admin = await adminNuevo("seguridad-emp-admin", cuentas.add);
  const user = await empleadoCompleto("seguridad-empleado", cuentas.add);
  const recibo = await reciboPublicado(user.id, admin.id);
  await firmadoConServicio(recibo.id, user.id);

  await loginAs(page, user);
  await visitar(page, "/mi-legajo");

  await visitar(page, "/mis-recibos");
  const descarga = page.waitForEvent("download");
  await page.getByRole("button", { name: copyMisRecibos.acciones.descargar }).first().click();
  expect((await descarga).suggestedFilename()).toMatch(/^Recibo-.*\.pdf$/);

  // The proof goes from the browser straight to the Supabase project.
  await visitar(page, "/mis-licencias");
  const t = copyLicencias.formulario;
  await page.getByRole("button", { name: copyLicencias.pedir }).click();
  await page.getByLabel(t.tipo, { exact: true }).selectOption("salud");
  await page.getByLabel(t.desde, { exact: true }).fill("2027-05-03");
  await page.getByLabel(t.hasta, { exact: true }).fill("2027-05-04");
  await page.getByLabel(t.archivosLabel).setInputFiles(pdf("certificado"));
  await page.getByRole("button", { name: t.enviar }).click();
  await expect(page.getByTestId("aviso-licencias")).toHaveText(copyLicencias.exito.pedida);
  await expect(page.getByTestId("mi-licencia")).toContainText("1 comprobante");
  await page.getByTestId("mi-licencia").getByRole("link").click();
  await expect(page.getByTestId("comprobante")).toHaveCount(1);

  await visitar(page, "/comunicados");
  expect(violaciones).toEqual([]);
});

test("an Admin's screens: no violation, with an attachment and a PDF preview", async ({ page, context }) => {
  const violaciones = await vigilar(context);
  // CI's Chromium has no PDF viewer: this makes the page show the frame.
  await context.addInitScript(() => Object.defineProperty(navigator, "pdfViewerEnabled", { get: () => true }));
  const admin = await adminNuevo("seguridad-admin", cuentas.add);
  const user = await empleadoCompleto("seguridad-adm-emp", cuentas.add);
  const documento = await documentoPendiente(user, "dni_frente", "frente");
  const service = localServiceClient();
  const licencia = { empleado_id: user.id, tipo: "salud", desde: "2031-03-10", hasta: "2031-03-12", estado: "aprobada" } as const;
  expect((await service.from("licencias").insert(licencia)).error).toBeNull();

  await loginAs(page, admin);
  for (const ruta of ["/mi-legajo", "/legajos", `/legajos/${user.legajoId}`, "/aprobaciones", "/configuracion", "/usuarios", "/recibos", "/recibos/estado"]) {
    await visitar(page, ruta);
  }
  await visitar(page, "/ausencias?mes=2031-03");
  await expect(page.getByText(user.apellido).first()).toBeVisible();

  const vista = page.waitForResponse((r) => r.url().includes("/object/sign/legajo-docs/"));
  await visitar(page, `/aprobaciones/documentos/${documento.id}`);
  expect((await vista).status()).toBe(200);
  await expect(page.getByTestId("archivo-enviado").locator("iframe")).toHaveCount(1);

  // Publishes with an attachment (uploaded by the browser) and opens it.
  await page.goto("/comunicados/nuevo");
  const f = copyComunicadosAdmin.formulario;
  const titulo = `Seguridad ${randomUUID().slice(0, 8)}`;
  await page.getByLabel(f.titulo, { exact: true }).fill(titulo);
  await page.getByLabel(f.cuerpo, { exact: true }).fill("Texto de prueba");
  await page.getByLabel(f.audiencia, { exact: true }).selectOption("personas");
  await page.getByLabel(f.buscar, { exact: true }).fill(user.apellido);
  await page.getByRole("button", { name: formatCopy(f.agregarLabel, { nombre: user.nombre }), exact: true }).click();
  await page.getByLabel(f.adjuntosLabel).setInputFiles(pdf("instructivo"));
  await page.getByRole("button", { name: f.publicar, exact: true }).click();
  await expect(page.getByTestId("aviso-comunicados")).toContainText(copyComunicadosAdmin.exito.publicado);
  const { data } = await service.from("comunicados").select("id").eq("titulo", titulo).single();
  comunicados.push(data!.id);

  await page.goto(`/comunicados/${data!.id}`);
  const firmada = context.waitForEvent("request", (r) => r.url().includes("/object/sign/comunicados/"));
  await page.getByRole("button", { name: formatCopy(copyComunicados.detalle.verLabel, { nombre: "instructivo.pdf" }) }).click();
  await firmada;
  expect(violaciones).toEqual([]);
});

test("a browser with no PDF viewer gets the text, and no download starts by itself", async ({ page }) => {
  const admin = await adminNuevo("seguridad-sin-visor", cuentas.add);
  const user = await empleadoCompleto("seguridad-sin-visor-emp", cuentas.add);
  const documento = await documentoPendiente(user, "dni_dorso", "dorso");
  await page.addInitScript(() => Object.defineProperty(navigator, "pdfViewerEnabled", { get: () => false }));
  const descargas: string[] = [];
  page.on("download", (descarga) => descargas.push(descarga.suggestedFilename()));
  await loginAs(page, admin);
  await page.goto(`/aprobaciones/documentos/${documento.id}`);
  await expect(page.getByTestId("archivo-enviado")).toContainText(copy.aprobaciones.detalle.documento.sinVistaPrevia);
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(descargas).toEqual([]);
});

test("the dark theme is there from the first paint", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: THEME_COOKIE, value: "dark", url: baseURL! }]);
  await page.addInitScript(() => {
    const visto = ((window as unknown as { __temas: string[] }).__temas = []) as string[];
    new MutationObserver(() => visto.push(document.documentElement.dataset.theme ?? "")).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    requestAnimationFrame(() => visto.push(`primer cuadro: ${document.documentElement.dataset.theme}`));
  });
  const response = await page.goto("/login");
  // In the HTML itself: no script sets it, so there is nothing to wait for.
  expect(await response!.text()).toMatch(/<html[^>]*data-theme="dark"/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __temas: string[] }).__temas)).toEqual(["primer cuadro: dark"]);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(0, 4, 24)");
});
