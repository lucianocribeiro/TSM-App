import { describe, expect, it } from "vitest";
import { copy } from "@/lib/copy/es-AR";
import { getNavItems, isActivePath } from "./nav";

describe("getNavItems", () => {
  it("shows Mi Legajo, Mis Recibos, Licencias and Comunicados (F3-08) to an empleado", () => {
    expect(getNavItems("empleado")).toEqual([
      { href: "/mi-legajo", label: copy.nav.miLegajo, number: "01" },
      { href: "/mis-recibos", label: copy.nav.misRecibos, number: "02" },
      { href: "/mis-licencias", label: copy.nav.misLicencias, number: "03" },
      { href: "/comunicados", label: copy.nav.comunicados, number: "04" },
    ]);
  });

  it("adds the pending receipts count to Mis Recibos only, with its accessible name (F2-05)", () => {
    const [miLegajo, misRecibos] = getNavItems("empleado", { misRecibosPendientes: 3 });
    expect(miLegajo.badge).toBeUndefined();
    expect(misRecibos).toMatchObject({ badge: "3", ariaLabel: "Mis Recibos, 3 pendientes de firma" });
    expect(getNavItems("empleado", { misRecibosPendientes: 1 })[1].ariaLabel).toBe("Mis Recibos, 1 pendiente de firma");
    expect(getNavItems("empleado", { misRecibosPendientes: 0 })[1].badge).toBeUndefined();
    // CR-8: an Admin's own receipts, the same counter.
    const delAdmin = getNavItems("admin", { misRecibosPendientes: 3 });
    expect(delAdmin.filter((item) => item.badge).map((item) => [item.href, item.badge])).toEqual([["/mis-recibos", "3"]]);
  });

  it("shows Mi Legajo, Mis Recibos (CR-8), Licencias (F3-04), Comunicados (F3-08), Legajos, Ausencias (F3-06), Aprobaciones, Recibos, Usuarios and Configuración to an admin, numbered in order", () => {
    expect(getNavItems("admin")).toEqual([
      { href: "/mi-legajo", label: copy.nav.miLegajo, number: "01" },
      { href: "/mis-recibos", label: copy.nav.misRecibos, number: "02" },
      { href: "/mis-licencias", label: copy.nav.misLicencias, number: "03" },
      { href: "/comunicados", label: copy.nav.comunicados, number: "04" },
      { href: "/legajos", label: copy.nav.legajos, number: "05" },
      { href: "/ausencias", label: copy.nav.ausencias, number: "06" },
      { href: "/aprobaciones", label: copy.nav.aprobaciones, number: "07" },
      { href: "/recibos", label: copy.nav.recibos, number: "08" },
      { href: "/usuarios", label: copy.nav.usuarios, number: "09" },
      { href: "/configuracion", label: copy.nav.configuracion, number: "10" },
    ]);
  });
});

describe("getNavItems: accounts excluded from payslips (CR-10)", () => {
  it("hides Mis Recibos (and its count) for an excluded account, Empleado or Admin; the rest is unchanged", () => {
    for (const rol of ["empleado", "admin"] as const) {
      const items = getNavItems(rol, { misRecibosPendientes: 3, misRecibos: false });
      expect(items.map((item) => item.href)).not.toContain("/mis-recibos");
      expect(items.some((item) => item.badge)).toBe(false);
      expect(items[0]).toMatchObject({ href: "/mi-legajo", number: "01" });
      // Licencias takes its place (F3-04).
      expect(items[1]).toMatchObject({ href: "/mis-licencias", number: "02" });
    }
    expect(getNavItems("empleado", { misRecibos: true }).map((item) => item.href)).toContain("/mis-recibos");
  });

  it("Configuración (and so Recibos de sueldo) is in the Admin menu only", () => {
    expect(getNavItems("empleado").map((item) => item.href)).not.toContain("/configuracion");
    expect(getNavItems("admin").map((item) => item.href)).toContain("/configuracion");
  });
});

describe("getNavItems: Ausencias (F3-06)", () => {
  it("is in the Admin menu only, after Legajos", () => {
    expect(getNavItems("empleado").map((item) => item.href)).not.toContain("/ausencias");
    const hrefs = getNavItems("admin").map((item) => item.href);
    expect(hrefs.indexOf("/ausencias")).toBe(hrefs.indexOf("/legajos") + 1);
  });
});

describe("getNavItems: Comunicados (F3-08)", () => {
  it("adds the unread count to Comunicados only, with its accessible name; nothing at zero", () => {
    for (const rol of ["empleado", "admin"] as const) {
      const conConteo = getNavItems(rol, { comunicadosSinLeer: 2 }).filter((item) => item.badge);
      expect(conConteo.map((item) => [item.href, item.badge, item.ariaLabel])).toEqual([["/comunicados", "2", "Comunicados, 2 sin leer"]]);
      expect(getNavItems(rol, { comunicadosSinLeer: 0 }).some((item) => item.badge || item.ariaLabel)).toBe(false);
    }
  });
});

describe("isActivePath", () => {
  it("matches the route and its children only", () => {
    expect(isActivePath("/legajos", "/legajos")).toBe(true);
    expect(isActivePath("/legajos/123", "/legajos")).toBe(true);
    expect(isActivePath("/legajos-x", "/legajos")).toBe(false);
    expect(isActivePath("/mi-legajo", "/legajos")).toBe(false);
  });
});
