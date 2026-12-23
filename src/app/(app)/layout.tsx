import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { contarPendientes } from "@/lib/aprobaciones/bandeja-datos";
import { decideAccountGate, PATHNAME_HEADER, SALIR_PATH } from "@/lib/auth/gate";
import { getSessionUser } from "@/lib/auth/session";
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
  // The approvals count of the bell: an active Admin past the forced password change only.
  // pendientes_admin() refuses anyone else, so the count never reaches them.
  const conPendientes = user.role === "admin" && cuenta.estadoCuenta === "activa" && !cuenta.debeCambiarPassword;
  const pendientes = conPendientes ? ((await contarPendientes()) ?? 0) : null;
  // The Mis Recibos counter (RF-23): any active account past the forced
  // password change (CR-8: Admins have receipts too); the count is the
  // caller's own (the function filters by auth.uid()).
  // CR-10: an account excluded from payslips has no Mis Recibos item and no
  // count (its own exclusion row, under RLS; a failed read keeps the item).
  const activaSinCambio = cuenta.estadoCuenta === "activa" && !cuenta.debeCambiarPassword;
  const excluida = activaSinCambio ? (await cuentaExcluida(await createClient(), user.id)) === true : false;
  const conRecibos = activaSinCambio && !excluida;
  const misRecibosPendientes = conRecibos ? await contarMisPendientes(await createClient()) : 0;
  // The bell (F3-02): the caller's own notifications, for any active account
  // past the forced password change (its actions refuse anyone else).
  const notificaciones = activaSinCambio ? await cargarNotificaciones(await createClient(), user.id) : null;

  return (
    <AppShell
      // No navigation until the temporary password is changed.
      navItems={cuenta.debeCambiarPassword ? [] : getNavItems(user.role, { misRecibosPendientes, misRecibos: !excluida })}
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
