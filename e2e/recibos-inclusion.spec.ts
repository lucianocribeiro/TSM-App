import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { copy } from "../src/lib/copy/es-AR";
import { formatCopy } from "../src/lib/copy/format";
import { copyRecibos } from "../src/lib/copy/recibos";
import { adminNuevo, dniAleatorio, registro } from "./datos";
import { loginAs, mainNav } from "./helpers";
import { periodoPublicado, reciboEnPeriodo } from "./recibos-datos";
import { createE2EUser, fillLegajo, localServiceClient } from "./service";

// CR-10 end to end: Configuración → Recibos de sueldo (PRD Fase 2 RF-33).
// An Admin excludes a test employee without receipts (with the confirmation)
// and its Carga row disappears; that employee's menu has no Mis Recibos and
// /mis-recibos still shows the empty state; including it again (no
// confirmation) brings the row back; an account with a receipt keeps its
// switch on and disabled, with the message. Invented names and DNIs only.
// Accounts that got an exclusion history or a receipt stay in the local e2e
// database (rows restrict deletion), as in the other receipt specs.

const t = copyRecibos.inclusion;
const cuentas = registro();
test.afterAll(cuentas.limpiar);

const filaInclusion = (page: Page, nombre: string) =>
  page.getByRole("list", { name: t.tabla.label }).getByRole("listitem", { name: nombre, exact: true });
const switchDe = (page: Page, nombre: string) =>
  filaInclusion(page, nombre).getByRole("switch", { name: formatCopy(t.switchDe, { nombre }) });
const filaCarga = (page: Page, nombre: string) =>
  page.getByRole("list", { name: copyRecibos.tabla.label }).getByRole("listitem", { name: nombre, exact: true });

async function excluidaEnBase(cuentaId: string): Promise<boolean> {
  const { data } = await localServiceClient().from("recibo_exclusiones").select("cuenta_id").eq("cuenta_id", cuentaId).maybeSingle();
  return data !== null;
}

test("Admin: exclude an employee from payslips and include them again; an account with receipts cannot be excluded", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const m = randomUUID().slice(0, 6);
  const admin = await adminNuevo("inclusion-admin", cuentas.add);

  const empleado = await createE2EUser("inclusion-empleado");
  cuentas.add(empleado.id);
  const nombre = `Elsa ${m} Inclusión`;
  await fillLegajo(empleado.id, { nombres: `Elsa ${m}`, apellido: "Inclusión", dni: dniAleatorio() });

  const conRecibo = await createE2EUser("inclusion-con-recibo");
  cuentas.add(conRecibo.id);
  const nombreConRecibo = `Rita ${m} Conrecibo`;
  await fillLegajo(conRecibo.id, { nombres: `Rita ${m}`, apellido: "Conrecibo", dni: dniAleatorio() });

  const periodo = await periodoPublicado(admin.id);
  await reciboEnPeriodo(periodo, conRecibo.id, admin.id);

  try {
    await loginAs(page, admin);
    // Configuración → the "Recibos de sueldo" view.
    await mainNav(page).getByRole("link", { name: copy.nav.configuracion }).click();
    await expect(page).toHaveURL(/\/configuracion$/);
    await page.getByRole("navigation", { name: t.vistas.label }).getByRole("link", { name: t.vistas.recibos }).click();
    await expect(page).toHaveURL(/\/configuracion\/recibos$/);
    await expect(page.getByRole("heading", { level: 1, name: t.title })).toBeVisible();
    await expect(page.getByText(t.intro)).toBeVisible();

    // Included by default.
    await expect(switchDe(page, nombre)).toHaveAttribute("aria-checked", "true");
    await expect(switchDe(page, nombre)).toBeEnabled();
    await expect(filaInclusion(page, nombre)).toHaveAttribute("data-incluida", "true");

    // The account with a receipt: on, disabled, with the message linked.
    const bloqueado = switchDe(page, nombreConRecibo);
    await expect(bloqueado).toHaveAttribute("aria-checked", "true");
    await expect(bloqueado).toBeDisabled();
    const motivo = filaInclusion(page, nombreConRecibo).getByTestId("inclusion-motivo");
    await expect(motivo).toHaveText("Esta cuenta tiene recibos y no puede ser excluida.");
    await expect(bloqueado).toHaveAttribute("aria-describedby", (await motivo.getAttribute("id"))!);

    // Its Carga row exists before the exclusion.
    await page.goto(`/recibos?periodo=${periodo.id}`);
    await expect(filaCarga(page, nombre)).toBeVisible();

    // Exclude: the confirmation first.
    await page.goto("/configuracion/recibos");
    await switchDe(page, nombre).click();
    const dialogo = page.getByRole("dialog", { name: t.confirmarExcluir.title });
    await expect(dialogo.getByTestId("confirmar-excluir")).toHaveText(formatCopy(t.confirmarExcluir.body, { nombre }));
    await dialogo.getByRole("button", { name: t.confirmarExcluir.confirmar }).click();
    await expect(filaInclusion(page, nombre).getByRole("status")).toHaveText(formatCopy(t.avisos.excluida, { nombre }));
    await expect(switchDe(page, nombre)).toHaveAttribute("aria-checked", "false");
    await expect(filaInclusion(page, nombre)).toHaveAttribute("data-incluida", "false");
    expect(await excluidaEnBase(empleado.id)).toBe(true);

    // Its Carga row is gone; the account with a receipt is still there.
    await page.goto(`/recibos?periodo=${periodo.id}`);
    await expect(filaCarga(page, nombreConRecibo)).toBeVisible();
    await expect(filaCarga(page, nombre)).toHaveCount(0);

    // The excluded employee: no Mis Recibos in the menu; the page itself
    // still loads, with the empty state.
    const contexto = await browser.newContext();
    try {
      const suya = await contexto.newPage();
      await loginAs(suya, empleado);
      await expect(mainNav(suya).getByRole("link", { name: copy.nav.miLegajo })).toBeVisible();
      await expect(mainNav(suya).getByRole("link", { name: copy.nav.misRecibos })).toHaveCount(0);
      await suya.goto("/mis-recibos");
      await expect(suya).toHaveURL(/\/mis-recibos$/);
      await expect(suya.getByTestId("mis-recibos-vacio")).toBeVisible();
    } finally {
      await contexto.close();
    }

    // Include again: no confirmation.
    await page.goto("/configuracion/recibos");
    await switchDe(page, nombre).click();
    await expect(page.getByRole("dialog", { name: t.confirmarExcluir.title })).toHaveCount(0);
    await expect(filaInclusion(page, nombre).getByRole("status")).toHaveText(formatCopy(t.avisos.incluida, { nombre }));
    await expect(switchDe(page, nombre)).toHaveAttribute("aria-checked", "true");
    expect(await excluidaEnBase(empleado.id)).toBe(false);

    await page.goto(`/recibos?periodo=${periodo.id}`);
    await expect(filaCarga(page, nombre)).toBeVisible();
  } finally {
    // Never leave a test account excluded (another spec could count rows).
    await localServiceClient().from("recibo_exclusiones").delete().eq("cuenta_id", empleado.id);
  }
});

test("Configuración shows both views to an Admin; an Empleado cannot open Recibos de sueldo", async ({ page }) => {
  const admin = await adminNuevo("inclusion-vistas", cuentas.add);
  await loginAs(page, admin);
  await page.goto("/configuracion");
  const vistas = page.getByRole("navigation", { name: t.vistas.label });
  await expect(vistas.getByRole("link", { name: t.vistas.listas })).toHaveAttribute("aria-current", "page");
  await expect(vistas.getByRole("link", { name: t.vistas.recibos })).toBeVisible();

  const empleado = await createE2EUser("inclusion-empleado-ajeno");
  cuentas.add(empleado.id);
  await page.context().clearCookies();
  await loginAs(page, empleado);
  await page.goto("/configuracion/recibos");
  await expect(page).toHaveURL(/\/mi-legajo$/);
  await expect(page.getByRole("heading", { level: 1, name: t.title })).toHaveCount(0);
});
