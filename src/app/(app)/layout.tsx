import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { contarPendientes } from "@/lib/aprobaciones/bandeja-datos";
import { decideAccountGate, PATHNAME_HEADER, SALIR_PATH } from "@/lib/auth/gate";
import { getSessionUser } from "@/lib/auth/session";
import { contarSinLeer } from "@/lib/comunicados/datos";
import { copy } from "@/lib/copy/es-AR";
import { MENU_COOKIE, parseEstadoMenu } from "@/lib/nav/menu";
import { getNavItems } from "@/lib/nav/nav";
import { cargarNotificaciones } from "@/lib/notificaciones/datos";
import { cuentaExcluida } from "@/lib/recibos/exclusiones";
import { contarMisPendientes } from "@/lib/recibos/mis-recibos-datos";
import { createClient } from "@/lib/supabase/server";
import { parseTheme, THEME_COOKIE } from "@/lib/theme/theme";
import { AppShell } from "./AppShell";

// Session-based access only. The menu depends on the role for presentation;
// roles are enforced by the route guard in the proxy and by each page
// (requireRole) and action.
// The account gate runs in the proxy on every request; the layout repeats it
// on every full render, for the path the proxy forwards. A session that must
// end (account inactive or not verifiable) goes to /auth/salir, which clears
// the cookies: a layout cannot.
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  const pathname = (await headers()).get(PATHNAME_HEADER);
  const decision = decideAccountGate({
    pathname: pathname ?? "",
    searchParams: new URLSearchParams(),
    method: "GET",
    cuenta: user.cuenta,
  });
  const cuenta = user.cuenta;
  if (decision.action === "signOut" || cuenta === null) {
    redirect(SALIR_PATH);
  }
  // Without the forwarded path the layout cannot tell which page this is (and
  // would loop on /cambiar-password); the proxy has redirected already.
  if (decision.action === "redirect" && pathname) {
    redirect(decision.to);
  }

  const cookieStore = await cookies();
  const theme = parseTheme(cookieStore.get(THEME_COOKIE)?.value);
  const menu = parseEstadoMenu(cookieStore.get(MENU_COOKIE)?.value);
  // Active and past the forced password change: nothing below is read for
  // anyone else.
  const activaSinCambio = cuenta.estadoCuenta === "activa" && !cuenta.debeCambiarPassword;
  const supabase = await createClient();
  // The Mis Recibos counter (RF-23): CR-8, Admins have receipts too; the
  // count is the caller's own (the function filters by auth.uid()).
  // CR-10: an account excluded from payslips has no Mis Recibos item and no
  // count (its own exclusion row, under RLS; a failed read keeps the item), so
  // the count waits for the exclusion.
  async function leerMisRecibos(yo: string): Promise<{ excluida: boolean; misRecibosPendientes: number }> {
    if (!activaSinCambio) return { excluida: false, misRecibosPendientes: 0 };
    if ((await cuentaExcluida(supabase, yo)) === true) return { excluida: true, misRecibosPendientes: 0 };
    return { excluida: false, misRecibosPendientes: await contarMisPendientes(supabase) };
  }
  // The four reads do not depend on each other and run together.
  const [pendientes, { excluida, misRecibosPendientes }, notificaciones, comunicadosSinLeer] = await Promise.all([
    // The approvals count of the bell, for an Admin. pendientes_admin()
    // refuses anyone else, so the count never reaches them.
    activaSinCambio && user.role === "admin" ? contarPendientes(user.id).then((total) => total ?? 0) : null,
    leerMisRecibos(user.id),
    // The bell (F3-02): the caller's own notifications. A failed read, thrown
    // or not, leaves the bell without them and never stops the page.
    activaSinCambio ? cargarNotificaciones(supabase, user.id).catch(() => null) : null,
    // The Comunicados counter (F3-08): the caller's own. A failed read leaves
    // the item without it.
    activaSinCambio ? contarSinLeer(supabase, user.id).catch(() => null) : null,
  ]);

  return (
    <AppShell
      // No navigation until the temporary password is changed.
      navItems={cuenta.debeCambiarPassword ? [] : getNavItems(user.role, { misRecibosPendientes, misRecibos: !excluida, comunicadosSinLeer: comunicadosSinLeer ?? 0 })}
      showCambiarPassword={!cuenta.debeCambiarPassword}
      userEmail={user.email}
      roleLabel={copy.auth.roles[user.role]}
      initialTheme={theme}
      initialMenu={menu}
      conCampana={activaSinCambio}
      notificaciones={notificaciones}
      pendientes={pendientes}
      cambioPendiente={cuenta.debeCambiarPassword}
    >
      {children}
    </AppShell>
  );
}
