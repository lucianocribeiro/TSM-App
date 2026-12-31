import { expect, test } from "@playwright/test";
import { copy } from "../src/lib/copy/es-AR";
import {
  ADMIN,
  EMPLEADO_A,
  expectNavLinks,
  fillLogin,
  loginError,
  loginAs,
  mainNav,
  SCREENSHOT_DIR,
  setThemeCookie,
} from "./helpers";
import { createE2EUser, deleteE2EUser } from "./service";

test.describe("login page", () => {
  test("renders in light and dark", async ({ page }) => {
    await page.goto("/login");
    const html = page.locator("html");
    const title = page.getByRole("heading", { level: 1, name: copy.auth.login.title });

    await expect(html).toHaveAttribute("data-theme", "light");
    await expect(title).toBeVisible();
    await expect(page.getByLabel(copy.auth.login.emailLabel, { exact: true })).toBeVisible();
    await expect(page.getByLabel(copy.auth.login.passwordLabel, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: copy.auth.login.submit })).toBeVisible();
    await expect(page.getByRole("img", { name: copy.app.logoAlt })).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/login-light.png`, fullPage: true });

    await setThemeCookie(page, "dark");
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "dark");
    await expect(title).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/login-dark.png`, fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${SCREENSHOT_DIR}/login-dark-390.png`, fullPage: true });
    await setThemeCookie(page, "light");
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "light");
    await page.screenshot({ path: `${SCREENSHOT_DIR}/login-light-390.png`, fullPage: true });
  });

  test("wrong password shows the generic error", async ({ page }) => {
    await fillLogin(page, EMPLEADO_A.email, "wrong-password");
    await expect(loginError(page)).toHaveText(copy.auth.errors.invalidCredentials);
    await expect(page).toHaveURL(/\/login$/);
  });

  test("empty fields submitted without native validation show the generic error", async ({ page }) => {
    await page.goto("/login");
    // Bypass the inputs' `required` attributes to exercise the server response.
    await page.locator("form").evaluate((form) => {
      (form as HTMLFormElement).noValidate = true;
    });
    await page.getByRole("button", { name: copy.auth.login.submit }).click();
    await expect(loginError(page)).toHaveText(copy.auth.errors.invalidCredentials);
    await expect(page).toHaveURL(/\/login$/);
  });

  test("unknown email shows the same generic error", async ({ page }) => {
    await fillLogin(page, "nobody@mitsm.test", "wrong-password");
    await expect(loginError(page)).toHaveText(copy.auth.errors.invalidCredentials);
  });
});

test.describe("session and menu", () => {
  test("unauthenticated visit to /mi-legajo redirects to /login, keeping where to return", async ({ page }) => {
    await page.goto("/mi-legajo");
    await expect(page).toHaveURL(/\/login\?volver=%2Fmi-legajo$/);
  });

  test("empleado lands on /mi-legajo and sees Mi Legajo and Mis Recibos", async ({ page }) => {
    await loginAs(page, EMPLEADO_A);
    await expect(
      page.getByRole("heading", { level: 1, name: copy.miLegajo.title }),
    ).toBeVisible();

    await expectNavLinks(page, [copy.nav.miLegajo, copy.nav.misRecibos, copy.nav.misLicencias, copy.nav.comunicados]);
    const links = mainNav(page).getByRole("link");
    await expect(links.first()).toHaveAttribute("aria-current", "page");
    await expect(page.getByText(copy.auth.roles.empleado, { exact: true })).toBeVisible();
    await expect(page.getByTestId("user-email")).toHaveText(EMPLEADO_A.email);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/shell-empleado-light.png`, fullPage: true });

    await setThemeCookie(page, "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.screenshot({ path: `${SCREENSHOT_DIR}/shell-empleado-dark.png`, fullPage: true });
  });

  test("admin sees Mi Legajo, Mis Recibos, Licencias, Comunicados, Legajos, Ausencias, Aprobaciones, Recibos, Usuarios and Configuración", async ({ page }) => {
    await loginAs(page, ADMIN);

    await expectNavLinks(page, [copy.nav.miLegajo, copy.nav.misRecibos, copy.nav.misLicencias, copy.nav.comunicados, copy.nav.legajos, copy.nav.ausencias, copy.nav.aprobaciones, copy.nav.recibos, copy.nav.usuarios, copy.nav.configuracion]);
    const links = mainNav(page).getByRole("link");
    await expect(page.getByText(copy.auth.roles.admin, { exact: true })).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/shell-admin-light.png`, fullPage: true });

    // Mis Recibos (CR-8), Licencias (F3-04) and Comunicados (F3-08) come before
    // Legajos, the fifth.
    await links.nth(4).click();
    await expect(page).toHaveURL(/\/legajos$/);
    await expect(page.getByRole("heading", { level: 1, name: copy.legajos.title })).toBeVisible();
    await expect(links.nth(4)).toHaveAttribute("aria-current", "page");

    await setThemeCookie(page, "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.screenshot({ path: `${SCREENSHOT_DIR}/shell-admin-dark.png`, fullPage: true });
  });

  test("below 900px the menu opens from the top bar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, ADMIN);

    const nav = mainNav(page);
    await expect(nav).toBeHidden();
    await page.getByRole("button", { name: copy.common.openMenu }).click();
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link")).toHaveCount(10);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/shell-admin-mobile-menu.png` });

    await setThemeCookie(page, "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: copy.common.openMenu }).click();
    await expect(nav).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/shell-admin-mobile-menu-dark.png` });

    await nav.getByRole("link", { name: copy.nav.usuarios }).click();
    await expect(page).toHaveURL(/\/usuarios$/);
    await expect(nav).toBeHidden();
  });
});

test.describe("theme and logout", () => {
  test("theme toggle switches data-theme and persists after reload", async ({ page }) => {
    await loginAs(page, EMPLEADO_A);
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-theme", "light");

    await page.getByRole("button", { name: copy.theme.toDark }).click();
    await expect(html).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("button", { name: copy.theme.toLight })).toBeVisible();

    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("button", { name: copy.theme.toLight })).toBeVisible();

    await page.getByRole("button", { name: copy.theme.toLight }).click();
    await expect(html).toHaveAttribute("data-theme", "light");
  });

  test("logout returns to /login and /mi-legajo is no longer reachable", async ({ page }) => {
    // Dedicated user: signing out ends this user's sessions, so no other test
    // uses it. (It was seed Empleado B until F1-07A gave B a temporary password.)
    const user = await createE2EUser("logout");
    try {
      await loginAs(page, user);
      await page.getByRole("button", { name: copy.auth.logout }).click();
      await expect(page).toHaveURL(/\/login$/);

      await page.goto("/mi-legajo");
      await expect(page).toHaveURL(/\/login\?volver=%2Fmi-legajo$/);
    } finally {
      await deleteE2EUser(user.id);
    }
  });

  test("/ and /login redirect to /mi-legajo when a session exists", async ({ page }) => {
    await loginAs(page, ADMIN);
    await page.goto("/");
    await expect(page).toHaveURL(/\/mi-legajo$/);
    await page.goto("/login");
    await expect(page).toHaveURL(/\/mi-legajo$/);
  });
});
