import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/session";

// The layout path of the account gate. The proxy normally acts first; here
// the layout is exercised on its own, with the session read forced.

const state = vi.hoisted(() => ({
  user: null as SessionUser | null,
  pathname: "/mi-legajo" as string | null,
  contarPendientes: vi.fn(async (): Promise<number | null> => 3),
  contarMisPendientes: vi.fn(async (): Promise<number> => 2),
  // CR-10: whether the caller is excluded from payslips (null: read failed).
  excluida: vi.fn(async (): Promise<boolean | null> => false),
  // F3-02: the caller's own notifications (null: read failed).
  // F3-08: the caller's own unread announcements (null: read failed).
  sinLeer: vi.fn<(yo: string) => Promise<number | null>>(async () => 5),
  notificaciones: vi.fn(async (yo: string): Promise<{ items: unknown[]; noLeidas: number; yo: string } | null> => ({ items: [], noLeidas: 4, yo })),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => state.user }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(state.pathname ? { "x-tsm-pathname": state.pathname } : {}),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  },
}));
vi.mock("./AppShell", () => ({ AppShell: () => null }));
vi.mock("@/lib/aprobaciones/bandeja-datos", () => ({ contarPendientes: () => state.contarPendientes() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/recibos/mis-recibos-datos", () => ({ contarMisPendientes: () => state.contarMisPendientes() }));
vi.mock("@/lib/notificaciones/datos", () => ({ cargarNotificaciones: (_client: unknown, yo: string) => state.notificaciones(yo) }));
vi.mock("@/lib/comunicados/datos", () => ({ contarSinLeer: (_client: unknown, yo: string) => state.sinLeer(yo) }));
vi.mock("@/lib/recibos/exclusiones", () => ({ cuentaExcluida: () => state.excluida() }));

const { default: AppLayout } = await import("./layout");

function user(cuenta: SessionUser["cuenta"], role: SessionUser["role"] = "empleado"): SessionUser {
  return { id: "user-1", email: "ana@mitsm.test", role, cuenta };
}

async function render() {
  return AppLayout({ children: null });
}

beforeEach(() => {
  state.pathname = "/mi-legajo";
});

describe("app layout account gate", () => {
  it("sends a user without a session to /login", async () => {
    state.user = null;
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/login");
  });

  it("fails closed: an account that cannot be verified goes to /auth/salir, on any page", async () => {
    state.user = user(null);
    for (const pathname of ["/mi-legajo", "/cambiar-password", null]) {
      state.pathname = pathname;
      await expect(render(), String(pathname)).rejects.toThrow("NEXT_REDIRECT:/auth/salir");
    }
  });

  it("sends an inactive account to /auth/salir", async () => {
    state.user = user({ estadoCuenta: "inactiva", debeCambiarPassword: false });
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/auth/salir");
  });

  it("does not let a pending password change be bypassed", async () => {
    state.user = user({ estadoCuenta: "activa", debeCambiarPassword: true });
    for (const pathname of ["/mi-legajo", "/legajos", "/usuarios"]) {
      state.pathname = pathname;
      await expect(render(), pathname).rejects.toThrow("NEXT_REDIRECT:/cambiar-password");
    }
    state.pathname = "/cambiar-password";
    await expect(render()).resolves.toBeTruthy();
  });

  it("renders for an active account", async () => {
    state.user = user({ estadoCuenta: "activa", debeCambiarPassword: false });
    await expect(render()).resolves.toBeTruthy();
  });
});

describe("approvals bell", () => {
  const activa = { estadoCuenta: "activa" as const, debeCambiarPassword: false };
  const pendientesDe = async () => ((await render()) as { props: { pendientes: number | null } }).props.pendientes;

  beforeEach(() => {
    state.contarPendientes.mockClear();
    state.contarPendientes.mockImplementation(async () => 3);
  });

  it("gives an active Admin the pending count", async () => {
    state.user = user(activa, "admin");
    expect(await pendientesDe()).toBe(3);
  });

  it("shows a neutral bell when the count cannot be read", async () => {
    state.user = user(activa, "admin");
    state.contarPendientes.mockImplementation(async () => null);
    expect(await pendientesDe()).toBe(0);
  });

  it("never reads the count for an Empleado or during the forced password change", async () => {
    state.user = user(activa);
    expect(await pendientesDe()).toBeNull();
    state.user = user({ estadoCuenta: "activa", debeCambiarPassword: true }, "admin");
    state.pathname = "/cambiar-password";
    expect(await pendientesDe()).toBeNull();
    expect(state.contarPendientes).not.toHaveBeenCalled();
  });
});

// F3-02: the bell of every active account.
describe("notifications bell", () => {
  const activa = { estadoCuenta: "activa" as const, debeCambiarPassword: false };
  const campanaDe = async () => {
    const { conCampana, notificaciones } = ((await render()) as { props: { conCampana: boolean; notificaciones: unknown } }).props;
    return { conCampana, notificaciones };
  };

  beforeEach(() => state.notificaciones.mockClear());

  it("gives an active Empleado and an active Admin the bell, with their own notifications", async () => {
    for (const rol of ["empleado", "admin"] as const) {
      state.user = user(activa, rol);
      expect(await campanaDe(), rol).toEqual({ conCampana: true, notificaciones: { items: [], noLeidas: 4, yo: "user-1" } });
    }
  });

  it("keeps the bell when the notifications cannot be read", async () => {
    state.user = user(activa);
    state.notificaciones.mockImplementationOnce(async () => null);
    expect(await campanaDe()).toEqual({ conCampana: true, notificaciones: null });
  });

  it("a failed notifications read, returned or thrown, does not stop the page or hide an Admin's approvals", async () => {
    state.user = user(activa, "admin");
    state.contarPendientes.mockImplementation(async () => 3);
    const fallas = [
      async () => null,
      async () => {
        throw new Error("network");
      },
    ];
    for (const falla of fallas) {
      state.notificaciones.mockImplementationOnce(falla);
      const { props } = (await render()) as { props: Record<string, unknown> };
      expect(props).toMatchObject({ conCampana: true, notificaciones: null, pendientes: 3 });
      expect(props.navItems).toContainEqual(expect.objectContaining({ href: "/aprobaciones" }));
    }
  });

  it("does not wait for the approvals or the receipts to read the notifications (AUD-F3-02-01)", async () => {
    state.user = user(activa, "admin");
    let soltar = () => {};
    const espera = new Promise<void>((listo) => (soltar = listo));
    state.contarPendientes.mockImplementationOnce(() => espera.then(() => 3));
    state.excluida.mockImplementationOnce(() => espera.then(() => false));
    const pagina = render();
    try {
      await vi.waitFor(() => expect(state.notificaciones).toHaveBeenCalledTimes(1));
    } finally {
      soltar();
    }
    await expect(pagina).resolves.toBeTruthy();
  });

  it("shows no bell and reads nothing during the forced password change", async () => {
    state.user = user({ estadoCuenta: "activa", debeCambiarPassword: true });
    state.pathname = "/cambiar-password";
    expect(await campanaDe()).toEqual({ conCampana: false, notificaciones: null });
    expect(state.notificaciones).not.toHaveBeenCalled();
  });
});

// F2-05: the Mis Recibos counter on the menu (RF-23).
describe("Mis Recibos counter", () => {
  const activa = { estadoCuenta: "activa" as const, debeCambiarPassword: false };
  type Item = { href: string; badge?: string; ariaLabel?: string };
  const itemDe = async () =>
    ((await render()) as { props: { navItems: Item[] } }).props.navItems.find((item) => item.href === "/mis-recibos");

  beforeEach(() => {
    state.contarMisPendientes.mockClear();
    state.contarMisPendientes.mockImplementation(async () => 2);
  });

  it("gives an active Empleado their count, with the accessible name", async () => {
    state.user = user(activa);
    expect(await itemDe()).toMatchObject({ badge: "2", ariaLabel: expect.stringContaining("2") });
  });

  it("shows no badge at zero", async () => {
    state.user = user(activa);
    state.contarMisPendientes.mockImplementation(async () => 0);
    const item = await itemDe();
    expect(item?.badge).toBeUndefined();
  });

  it("gives an active Admin their own count too (CR-8)", async () => {
    state.user = user(activa, "admin");
    expect(await itemDe()).toMatchObject({ badge: "2", ariaLabel: expect.stringContaining("2") });
    expect(state.contarMisPendientes).toHaveBeenCalledTimes(1);
  });

  it("CR-10: an account excluded from payslips has no Mis Recibos item and no count", async () => {
    state.user = user(activa);
    state.excluida.mockImplementation(async () => true);
    try {
      expect(await itemDe()).toBeUndefined();
      expect(state.contarMisPendientes).not.toHaveBeenCalled();
    } finally {
      state.excluida.mockImplementation(async () => false);
    }
  });

  it("CR-10: a failed exclusion read keeps the item (it only hides a menu link)", async () => {
    state.user = user(activa);
    state.excluida.mockImplementation(async () => null);
    try {
      expect(await itemDe()).toMatchObject({ badge: "2" });
    } finally {
      state.excluida.mockImplementation(async () => false);
    }
  });

  it("never reads it during the forced password change", async () => {
    state.user = user({ estadoCuenta: "activa", debeCambiarPassword: true });
    state.pathname = "/cambiar-password";
    await render();
    expect(state.contarMisPendientes).not.toHaveBeenCalled();
  });
});

// F3-08: the Comunicados counter.
describe("Comunicados counter", () => {
  const activa = { estadoCuenta: "activa" as const, debeCambiarPassword: false };
  const contadorDe = async () => {
    const { navItems } = ((await render()) as { props: { navItems: { href: string; badge?: string }[] } }).props;
    const item = navItems.find(({ href }) => href === "/comunicados");
    return item && (item.badge ?? null);
  };

  beforeEach(() => state.sinLeer.mockClear());

  it("shows an active Empleado and an active Admin their own unread count", async () => {
    for (const rol of ["empleado", "admin"] as const) {
      state.user = user(activa, rol);
      expect(await contadorDe(), rol).toBe("5");
    }
    expect(state.sinLeer.mock.calls).toEqual([["user-1"], ["user-1"]]);
  });

  it("a failed read, returned or thrown, leaves the item without a count", async () => {
    state.user = user(activa);
    state.sinLeer.mockImplementationOnce(async () => null);
    expect(await contadorDe()).toBeNull();
    state.sinLeer.mockImplementationOnce(async () => Promise.reject(new Error("network")));
    expect(await contadorDe()).toBeNull();
  });

  it("is not read during the forced password change", async () => {
    state.user = user({ estadoCuenta: "activa", debeCambiarPassword: true });
    state.pathname = "/cambiar-password";
    expect(await contadorDe()).toBeUndefined();
    expect(state.sinLeer).not.toHaveBeenCalled();
  });
});
