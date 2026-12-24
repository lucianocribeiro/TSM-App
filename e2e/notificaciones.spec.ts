import { expect, test, type Page } from "@playwright/test";
import { copy } from "../src/lib/copy/es-AR";
import { formatCopy } from "../src/lib/copy/format";
import { copyNotificaciones } from "../src/lib/copy/notificaciones";
import type { Database } from "../src/lib/supabase/database.types";
import { THEME_COOKIE } from "../src/lib/theme/theme";
import { empleadoCompleto, registro, solicitudPendiente } from "./datos";
import { loginAs, mainNav, SCREENSHOT_DIR } from "./helpers";
import { assertNoSecretOnPage } from "./secrets";
import { createE2EUser, deleteE2EUser, localServiceClient, seedAdminClient } from "./service";

// F3-02: the bell and its panel, for an Empleado and an Admin. No module
// creates notifications yet, so they are seeded with the service role. No
// role can delete one: the accounts are removed through the purge.

type Tipo = Database["public"]["Enums"]["notificacion_tipo"];
type Cuenta = { id: string; email: string; password: string };

const t = copyNotificaciones;
const MINUTO = 60_000;
const cuentas: Cuenta[] = [];
const solicitantes = registro();

test.afterAll(async () => {
  await solicitantes.limpiar();
  if (cuentas.length === 0) return;
  const admin = await seedAdminClient();
  for (const cuenta of cuentas) {
    await admin.rpc("purgar_cuenta", { p_profile_id: cuenta.id, p_email_confirmacion: cuenta.email });
    await deleteE2EUser(cuenta.id);
  }
});

async function cuenta(label: string, rol: "empleado" | "admin" = "empleado"): Promise<Cuenta> {
  const user = await createE2EUser(label, rol);
  cuentas.push(user);
  return user;
}

// [type, minutes ago, read]
async function sembrar(destinatario: string, filas: [Tipo, number, boolean][]) {
  const { error } = await localServiceClient()
    .from("notificaciones")
    .insert(
      filas.map(([tipo, hace, leida]) => ({
        destinatario_id: destinatario,
        tipo,
        creada_en: new Date(Date.now() - hace * MINUTO).toISOString(),
        leida_en: leida ? new Date().toISOString() : null,
      })),
    );
  expect(error).toBeNull();
}

async function sinLeer(destinatario: string) {
  const { count } = await localServiceClient()
    .from("notificaciones")
    .select("id", { count: "exact", head: true })
    .eq("destinatario_id", destinatario)
    .is("leida_en", null);
  return count;
}

const campana = (page: Page) => page.getByTestId("campana");
const conteo = (page: Page) => page.getByTestId("campana-conteo");
const panel = (page: Page) => page.getByRole("dialog", { name: t.titulo });
const items = (page: Page) => panel(page).getByTestId("notificacion");
const nombre = (n: number) => formatCopy(t.sinLeer, { n: String(n) });

const VARIADAS: [Tipo, number, boolean][] = [
  ["licencia_aprobada", 5, false],
  ["licencia_comprobante_pedido", 3 * 60, false],
  ["comunicado_nuevo", 2 * 24 * 60, true],
];

test("an Empleado: the count, the list newest first, and a click marks one read and goes to its page", async ({ page }) => {
  const user = await cuenta("notif-click");
  await sembrar(user.id, VARIADAS);
  await loginAs(page, user);
  await expect(conteo(page)).toHaveText("2");
  await expect(campana(page)).toHaveAccessibleName(nombre(2));

  await campana(page).click();
  await expect(items(page)).toHaveCount(3);
  await expect(items(page).nth(0)).toContainText(t.tipos.licencia_aprobada);
  await expect(items(page).nth(0)).toContainText("hace 5 minutos");
  await expect(items(page).nth(1)).toContainText(t.tipos.licencia_comprobante_pedido);
  await expect(items(page).nth(1)).toContainText("hace 3 horas");
  await expect(items(page).nth(2)).toContainText(t.tipos.comunicado_nuevo);
  await expect(items(page).nth(2)).toContainText("hace 2 días");
  await expect(items(page).nth(0)).toHaveAccessibleName(new RegExp(`^${t.marcaNoLeida}`));
  await expect(items(page).nth(2)).not.toHaveAccessibleName(new RegExp(t.marcaNoLeida));
  // Nothing of the Admin's.
  await expect(page.getByTestId("campana-aprobaciones")).toHaveCount(0);

  // Seeded with no leave: its page is the list (F3-04).
  await items(page).nth(0).click();
  await expect(page).toHaveURL(/\/mis-licencias$/);
  await expect(panel(page)).toHaveCount(0);
  await expect(conteo(page)).toHaveText("1");
  await expect(campana(page)).toHaveAccessibleName(nombre(1));
  expect(await sinLeer(user.id)).toBe(1);

  await campana(page).click();
  await expect(items(page).nth(0)).toHaveAttribute("data-leida", "true");
  await expect(items(page).nth(1)).toHaveAttribute("data-leida", "false");
});

test("mark all as read: 9+ with the exact count in the name, 20 listed, then no badge", async ({ page }) => {
  const user = await cuenta("notif-todas");
  await sembrar(
    user.id,
    Array.from({ length: 22 }, (_, i): [Tipo, number, boolean] => ["comunicado_nuevo", i + 1, false]),
  );
  await loginAs(page, user);
  await expect(conteo(page)).toHaveText(copy.campana.tope);
  await expect(campana(page)).toHaveAccessibleName(nombre(22));

  await campana(page).click();
  await expect(items(page)).toHaveCount(20);
  await panel(page).getByRole("button", { name: t.marcarTodas }).click();
  await expect(conteo(page)).toHaveCount(0);
  await expect(campana(page)).toHaveAccessibleName(nombre(0));
  await expect(panel(page).getByRole("button", { name: t.marcarTodas })).toHaveCount(0);
  await expect(panel(page).locator('[data-leida="false"]')).toHaveCount(0);
  expect(await sinLeer(user.id)).toBe(0);
});

test("the empty state, the keyboard, and closing the panel", async ({ page }) => {
  const user = await cuenta("notif-vacio");
  await loginAs(page, user);
  await expect(conteo(page)).toHaveCount(0);
  await campana(page).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeFocused();
  await expect(campana(page)).toHaveAttribute("aria-expanded", "true");
  await expect(panel(page)).toContainText(t.vacio);
  await expect(panel(page).getByRole("button", { name: t.marcarTodas })).toHaveCount(0);

  // Escape closes it and gives the focus back.
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(campana(page)).toBeFocused();
  await expect(campana(page)).toHaveAttribute("aria-expanded", "false");

  // One arrives: opening the panel shows it, with no page load.
  await sembrar(user.id, [["comunicado_nuevo", 0, false]]);
  await page.keyboard.press("Enter");
  await expect(items(page)).toHaveCount(1);
  await expect(conteo(page)).toHaveText("1");

  // Tab goes through the panel: mark all, the notification, then out.
  await page.keyboard.press("Tab");
  await expect(panel(page).getByRole("button", { name: t.marcarTodas })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(items(page)).toBeFocused();

  // A click outside closes it.
  await page.getByRole("heading", { level: 1 }).click();
  await expect(panel(page)).toHaveCount(0);
});

test("the count follows the navigation, without opening the panel (F3-05)", async ({ page }) => {
  const user = await cuenta("notif-navegar");
  await loginAs(page, user);
  await expect(conteo(page)).toHaveCount(0);
  const ir = (nombreLink: string) => mainNav(page).getByRole("link", { name: nombreLink, exact: true }).click();

  await sembrar(user.id, [["comunicado_nuevo", 0, false], ["licencia_aprobada", 0, false]]);
  await ir(copy.nav.misLicencias);
  await expect(page).toHaveURL(/\/mis-licencias$/);
  await expect(conteo(page)).toHaveText("2");
  await expect(campana(page)).toHaveAccessibleName(nombre(2));

  // Read somewhere else.
  const leidas = await localServiceClient().from("notificaciones").update({ leida_en: new Date().toISOString() }).eq("destinatario_id", user.id);
  expect(leidas.error).toBeNull();
  await ir(copy.nav.miLegajo);
  await expect(page).toHaveURL(/\/mi-legajo$/);
  await expect(conteo(page)).toHaveCount(0);
  await expect(panel(page)).toHaveCount(0);
});

test("an Admin: the approvals as before, plus their own notifications only", async ({ page }) => {
  const admin = await cuenta("notif-admin", "admin");
  const otro = await cuenta("notif-ajeno");
  await sembrar(otro.id, [["comunicado_nuevo", 1, false]]);
  await sembrar(admin.id, [["licencia_pendiente", 10, false]]);
  const emp = await empleadoCompleto("notif-solicitante", solicitantes.add);
  await solicitudPendiente(emp, [{ campo: "alergias", valor_propuesto: "Polen" }]);

  await loginAs(page, admin);
  await expect(conteo(page)).toHaveText(/^([2-9]|9\+)$/);
  await expect(campana(page)).toHaveAccessibleName(/^Aprobaciones: \d+ para resolver\. Notificaciones: 1 sin leer$/);
  await campana(page).click();
  await expect(items(page)).toHaveCount(1);
  await expect(page.getByTestId("campana-aprobaciones")).toHaveText(/^Aprobaciones: \d+ para resolver$/);

  // Seeded with no leave: its page is the inbox, on its leaves (F3-05).
  await items(page).click();
  await expect(page).toHaveURL(/\/aprobaciones\?tipo=licencias$/);
  await expect(campana(page)).toHaveAccessibleName(/Notificaciones: 0 sin leer$/);
  expect(await sinLeer(admin.id)).toBe(0);
  expect(await sinLeer(otro.id)).toBe(1);

  await page.goto("/mi-legajo");
  await campana(page).click();
  await page.getByTestId("campana-aprobaciones").click();
  await expect(page).toHaveURL(/\/aprobaciones$/);
});

// The review captures: header and panel, light and dark, 1280px and 390px,
// with no horizontal scroll and the panel inside the window.
for (const { ancho, alto } of [
  { ancho: 1280, alto: 800 },
  { ancho: 390, alto: 844 },
]) {
  test(`captures at ${ancho}px: header, panel, empty panel, Admin`, async ({ browser }) => {
    test.slow();
    const empleado = await cuenta(`notif-captura-${ancho}`);
    await sembrar(empleado.id, VARIADAS);
    const vacio = await cuenta(`notif-captura-vacio-${ancho}`);
    const admin = await cuenta(`notif-captura-admin-${ancho}`, "admin");
    await sembrar(admin.id, [["licencia_pendiente", 10, false], ["comunicado_nuevo", 60, false], ["licencia_aprobada", 26 * 60, true]]);
    const emp = await empleadoCompleto(`notif-captura-solicitante-${ancho}`, solicitantes.add);
    await solicitudPendiente(emp, [{ campo: "alergias", valor_propuesto: "Polen" }]);

    for (const { user, nombre: pantalla, conHeader } of [
      { user: empleado, nombre: "empleado", conHeader: true },
      { user: vacio, nombre: "vacio", conHeader: false },
      { user: admin, nombre: "admin", conHeader: true },
    ]) {
      const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: ancho, height: alto } });
      const page = await context.newPage();
      await loginAs(page, user);
      for (const tema of ["light", "dark"] as const) {
        await context.addCookies([{ name: THEME_COOKIE, value: tema, url: new URL(page.url()).origin }]);
        await page.reload();
        await expect(page.locator("html")).toHaveAttribute("data-theme", tema);
        await expect(campana(page)).toBeVisible();
        const capturar = async (parte: string) => {
          await assertNoSecretOnPage(page);
          const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(sobra, `${pantalla} ${parte} ${ancho}px ${tema}`).toBeLessThanOrEqual(0);
          await page.screenshot({ path: `${SCREENSHOT_DIR}/notificaciones-${pantalla}-${parte}-${ancho}-${tema}.png` });
        };
        if (conHeader) await capturar("header");
        await campana(page).click();
        await expect(panel(page)).toBeVisible();
        const caja = (await panel(page).boundingBox())!;
        expect(caja.x).toBeGreaterThanOrEqual(0);
        expect(caja.x + caja.width).toBeLessThanOrEqual(ancho);
        expect(caja.y + caja.height).toBeLessThanOrEqual(alto);
        await capturar("panel");
      }
      await context.close();
    }
  });
}
