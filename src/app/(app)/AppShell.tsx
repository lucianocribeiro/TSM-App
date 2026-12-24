"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useActionState, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Logo } from "@/components/ui/Logo";
import { MenuButton } from "@/components/ui/MenuButton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { logout } from "@/lib/auth/actions";
import { CAMBIAR_PASSWORD_PATH } from "@/lib/auth/gate";
import { copy } from "@/lib/copy/es-AR";
import { formatCopy } from "@/lib/copy/format";
import { menuCookieString, type EstadoMenu } from "@/lib/nav/menu";
import { isActivePath, type NavItem } from "@/lib/nav/nav";
import { Campana } from "@/lib/notificaciones/Campana";
import type { NotificacionesPropias } from "@/lib/notificaciones/tipos";
import type { Theme } from "@/lib/theme/theme";
import { anunciarSalida } from "@/lib/sesion/salida";
import { SesionInactividad } from "./SesionInactividad";
import { useNoLeidas, usePendientesAprobacion } from "./usePendientesAprobacion";

type AppShellProps = {
  navItems: NavItem[];
  // Hidden during the forced password change, like the navigation.
  showCambiarPassword: boolean;
  userEmail: string;
  roleLabel: string;
  initialTheme: Theme;
  // Wide screens: the side menu shown or hidden (remembered per browser).
  initialMenu: EstadoMenu;
  // The bell: every active account past the forced password change (F3-02).
  conCampana: boolean;
  // The caller's own notifications. Null: they could not be read.
  notificaciones: NotificacionesPropias | null;
  // The Admin's pending approvals, for the bell. Null: not an Admin.
  pendientes: number | null;
  // A forced password change is pending (the inactivity limit then counts
  // only page loads).
  cambioPendiente: boolean;
  children: ReactNode;
};

const SIDEBAR_ID = "app-sidebar";

export function AppShell({
  navItems,
  showCambiarPassword,
  userEmail,
  roleLabel,
  initialTheme,
  initialMenu,
  conCampana,
  notificaciones,
  pendientes,
  cambioPendiente,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  // Below 900px: the menu opened from the top bar.
  const [menuOpen, setMenuOpen] = useState(false);
  // 900px and up: the side menu hidden with the hamburger.
  const [menuOculto, setMenuOculto] = useState(initialMenu === "oculto");
  function alternarMenu() {
    const oculto = !menuOculto;
    document.cookie = menuCookieString(oculto ? "oculto" : "visible");
    setMenuOculto(oculto);
  }
  const [logoutState, logoutAction, logoutPending] = useActionState(logout, null);
  const totalPendientes = usePendientesAprobacion(pendientes, notificaciones);
  const noLeidas = useNoLeidas(notificaciones);

  return (
    <div className="min-h-screen">
      {/* Top bar, below 900px only: the logo at the left; the rest of the
          bar is taken by the corner group below. */}
      <div className="sticky top-0 z-30 flex items-center border-b border-line bg-rail px-4 py-2 text-rail-ink nav:hidden">
        <Logo alt={copy.app.logoAlt} size={40} />
      </div>

      {/* Top right corner, every width, left to right: the theme switch, the
          bell, the account (email and role) and, below 900px, the
          menu button at the right end. Below 900px it fills the top bar right
          of the logo (left 64px), so a long email is truncated there. */}
      <div className="fixed left-16 right-4 top-2.5 z-40 flex items-center justify-end gap-2 nav:left-auto nav:right-3 nav:top-3 nav:z-50">
        <ThemeToggle
          initialTheme={initialTheme}
          toDarkLabel={copy.theme.toDark}
          toLightLabel={copy.theme.toLight}
        />
        {conCampana ? (
          <Campana
            notificaciones={notificaciones}
            noLeidas={noLeidas}
            pendientes={totalPendientes}
            onAbrir={() => setMenuOpen(false)}
          />
        ) : null}
        {/* Plain text, not a control. The full email is in the title and in
            the group's accessible name; it is truncated on screen. */}
        <div
          role="group"
          aria-label={formatCopy(copy.auth.cuenta, { email: userEmail, rol: roleLabel })}
          title={userEmail}
          data-testid="cuenta"
          className="flex min-w-0 flex-col leading-tight nav:max-w-[240px]"
        >
          <span className="truncate text-[12.5px] text-ink" data-testid="user-email">
            {userEmail}
          </span>
          <span className="text-[11px] text-ink-soft">{roleLabel}</span>
        </div>
        <div className="nav:hidden">
          <MenuButton
            label={menuOpen ? copy.common.closeMenu : copy.common.openMenu}
            expanded={menuOpen}
            controls={SIDEBAR_ID}
            onClick={() => setMenuOpen((open) => !open)}
          />
        </div>
      </div>

      {/* 900px and up: hides or shows the side menu. At the right of the
          menu's top row while it is shown (234px menu - 12px - 36px button);
          at the page's top left corner while it is hidden. */}
      <div className={cx("fixed top-3 z-50 hidden nav:block", menuOculto ? "left-3" : "left-[186px]")}>
        <MenuButton
          label={menuOculto ? copy.common.mostrarMenu : copy.common.ocultarMenu}
          expanded={!menuOculto}
          controls={SIDEBAR_ID}
          onClick={alternarMenu}
        />
      </div>

      {menuOpen ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-overlay nav:hidden"
          onClick={() => setMenuOpen(false)}
        />
      ) : null}

      <aside
        id={SIDEBAR_ID}
        className={cx(
          "fixed inset-y-0 left-0 z-40 w-[234px] flex-col overflow-y-auto border-r border-line bg-rail py-[26px] text-rail-ink",
          menuOpen ? "flex" : "hidden",
          menuOculto ? "nav:hidden" : "nav:flex",
        )}
      >
        <div className="px-[22px]">
          <Logo alt={copy.app.logoAlt} size={72} preload />
        </div>

        {navItems.length > 0 ? (
          <nav aria-label={copy.nav.label} className="mt-8">
            <ul>
              {navItems.map((item) => {
                const active = isActivePath(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      aria-label={item.ariaLabel}
                      onClick={() => setMenuOpen(false)}
                      className={cx(
                        "flex items-baseline gap-3 border-l-2 px-[22px] py-[11px] text-[14.5px] no-underline transition-colors hover:bg-accent-soft",
                        active
                          ? "border-accent text-accent-deep"
                          : "border-transparent text-rail-ink",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="text-[10px] tracking-[.14em] tabular-nums opacity-50"
                      >
                        {item.number}
                      </span>
                      <span>{item.label}</span>
                      {item.badge ? (
                        <span
                          aria-hidden="true"
                          data-testid="nav-badge"
                          className="ml-auto self-center rounded-md border border-accent px-[7px] py-px text-[11px] tabular-nums text-accent-deep"
                        >
                          {item.badge}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : null}

        <div className="mt-auto flex flex-col items-start gap-3 px-[22px] pt-8">
          {showCambiarPassword ? (
            <Link
              href={CAMBIAR_PASSWORD_PATH}
              onClick={() => setMenuOpen(false)}
              className="text-[13px] text-accent-deep"
            >
              {copy.nav.cambiarPassword}
            </Link>
          ) : null}
          {/* The other open tabs leave too. */}
          <form action={logoutAction} onSubmit={() => anunciarSalida("manual")}>
            <Button type="submit" variant="secondary" disabled={logoutPending}>
              {copy.auth.logout}
            </Button>
          </form>
          {logoutState && !logoutState.ok ? (
            <p role="alert" className="text-[12.5px] italic text-accent-deep">
              {logoutState.error}
            </p>
          ) : null}
        </div>
      </aside>

      {/* With the menu hidden, a gutter keeps the page clear of the button. */}
      <div className={menuOculto ? "nav:pl-[60px]" : "nav:pl-[234px]"}>
        <main>{children}</main>
      </div>
      <SesionInactividad cambioPendiente={cambioPendiente} />
    </div>
  );
}
