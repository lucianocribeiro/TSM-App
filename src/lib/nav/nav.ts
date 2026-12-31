import type { Database } from "@/lib/supabase/database.types";
import { copy } from "@/lib/copy/es-AR";
import { formatCopy } from "@/lib/copy/format";

type AppRole = Database["public"]["Enums"]["app_role"];

export type NavItem = {
  href: string;
  label: string;
  number: string;
  // A count shown next to the label, and the link's accessible name with it.
  badge?: string;
  ariaLabel?: string;
};

// What the menu shows beside items (F2-05: the caller's own unsigned
// receipts). CR-10: misRecibos false hides Mis Recibos (an account excluded
// from payslips). F3-08: the caller's own unread announcements.
export type NavContadores = { misRecibosPendientes?: number; misRecibos?: boolean; comunicadosSinLeer?: number };

const entries: Array<{ href: string; label: string; roles: AppRole[] }> = [
  { href: "/mi-legajo", label: copy.nav.miLegajo, roles: ["empleado", "admin"] },
  // CR-8: Admins have their own receipts too.
  { href: "/mis-recibos", label: copy.nav.misRecibos, roles: ["empleado", "admin"] },
  // F3-04: every active account asks for its own leaves.
  { href: "/mis-licencias", label: copy.nav.misLicencias, roles: ["empleado", "admin"] },
  // F3-08: every active account gets announcements.
  { href: "/comunicados", label: copy.nav.comunicados, roles: ["empleado", "admin"] },
  { href: "/legajos", label: copy.nav.legajos, roles: ["admin"] },
  // F3-06: the calendar of approved leaves.
  { href: "/ausencias", label: copy.nav.ausencias, roles: ["admin"] },
  { href: "/aprobaciones", label: copy.nav.aprobaciones, roles: ["admin"] },
  { href: "/recibos", label: copy.nav.recibos, roles: ["admin"] },
  { href: "/usuarios", label: copy.nav.usuarios, roles: ["admin"] },
  { href: "/configuracion", label: copy.nav.configuracion, roles: ["admin"] },
];

// Menu items for a role (Constitution §6). Presentation only: the route guard
// (src/lib/auth/guardia.ts) and the pages enforce the roles.
export function getNavItems(role: AppRole, contadores: NavContadores = {}): NavItem[] {
  return entries
    .filter((entry) => entry.roles.includes(role))
    .filter((entry) => entry.href !== "/mis-recibos" || contadores.misRecibos !== false)
    .map((entry, index) => {
      const item: NavItem = { href: entry.href, label: entry.label, number: String(index + 1).padStart(2, "0") };
      const pendientes = entry.href === "/mis-recibos" ? (contadores.misRecibosPendientes ?? 0) : 0;
      if (pendientes > 0) {
        item.badge = String(pendientes);
        item.ariaLabel = formatCopy(pendientes === 1 ? copy.nav.misRecibosPendiente : copy.nav.misRecibosPendientes, {
          label: entry.label,
          n: String(pendientes),
        });
      }
      const sinLeer = entry.href === "/comunicados" ? (contadores.comunicadosSinLeer ?? 0) : 0;
      if (sinLeer > 0) {
        item.badge = String(sinLeer);
        item.ariaLabel = formatCopy(copy.nav.comunicadosSinLeer, { label: entry.label, n: String(sinLeer) });
      }
      return item;
    });
}

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
