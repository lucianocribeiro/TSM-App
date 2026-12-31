// Route map (PRD session rules): every page and route handler under src/app,
// classified. Anything not in the map is denied by default. A unit test
// (rutas.test.ts) fails when a page or route handler exists without an entry,
// or an entry without a page. Static assets (/_next, favicon, images) never
// reach the proxy (see the matcher in src/proxy.ts).

// CR-8: Mis Recibos is for any signed-in account (Empleados and Admins have
// receipts, each only their own), so the Empleado-only class is gone.
export type ClaseRuta = "publica" | "autenticada" | "admin";

export type EntradaRuta = {
  // The route as the app defines it; [param] matches one path segment.
  patron: string;
  clase: ClaseRuta;
};

export const RUTAS = [
  // Public: sign-in and the sign-out handler (it decides on its own).
  { patron: "/login", clase: "publica" },
  { patron: "/auth/salir", clase: "publica" },
  // Any signed-in user.
  { patron: "/", clase: "autenticada" },
  { patron: "/mi-legajo", clase: "autenticada" },
  { patron: "/cambiar-password", clase: "autenticada" },
  // Own data only (owner-scoped reads and actions).
  { patron: "/mis-recibos", clase: "autenticada" },
  { patron: "/mis-licencias", clase: "autenticada" },
  { patron: "/mis-licencias/[id]", clase: "autenticada" },
  // F3-08: the announcements. The Admin's fixed paths go before [id]: the
  // first match decides.
  { patron: "/comunicados/gestion", clase: "admin" },
  { patron: "/comunicados/nuevo", clase: "admin" },
  { patron: "/comunicados/[id]/editar", clase: "admin" },
  { patron: "/comunicados/[id]/lecturas", clase: "admin" },
  { patron: "/comunicados", clase: "autenticada" },
  { patron: "/comunicados/[id]", clase: "autenticada" },
  // Admin only.
  { patron: "/legajos", clase: "admin" },
  { patron: "/legajos/exportaciones", clase: "admin" },
  { patron: "/legajos/[id]", clase: "admin" },
  // F3-06: the calendar of approved leaves.
  { patron: "/ausencias", clase: "admin" },
  { patron: "/usuarios", clase: "admin" },
  { patron: "/usuarios/[id]", clase: "admin" },
  { patron: "/aprobaciones", clase: "admin" },
  { patron: "/aprobaciones/solicitudes/[id]", clase: "admin" },
  { patron: "/aprobaciones/documentos/[id]", clase: "admin" },
  { patron: "/aprobaciones/licencias/[id]", clase: "admin" },
  { patron: "/configuracion", clase: "admin" },
  { patron: "/configuracion/historial", clase: "admin" },
  // CR-10: who receives payslips.
  { patron: "/configuracion/recibos", clase: "admin" },
  { patron: "/recibos", clase: "admin" },
  { patron: "/recibos/estado", clase: "admin" },
  // CR-9: the period's ZIP (route handler, "Descargar todos").
  { patron: "/recibos/descargar/[periodoId]", clase: "admin" },
] as const satisfies readonly EntradaRuta[];

// Admin sections: anything below them is Admin only as well, even a path
// with no page (it then gets the not-found page, but only for an Admin).
const SECCIONES_ADMIN = ["/legajos", "/ausencias", "/usuarios", "/aprobaciones", "/configuracion", "/recibos", "/comunicados/gestion", "/comunicados/nuevo"];

function coincide(patron: string, pathname: string): boolean {
  const a = patron.split("/");
  const b = pathname.split("/");
  if (a.length !== b.length) return false;
  return a.every((segmento, i) => (/^\[[^\]]+\]$/.test(segmento) ? b[i] !== "" : segmento === b[i]));
}

// The class of a path, or null when it is not in the map (denied).
export function clasificarRuta(pathname: string): ClaseRuta | null {
  const entrada = RUTAS.find((ruta) => coincide(ruta.patron, pathname));
  if (entrada) return entrada.clase;
  if (SECCIONES_ADMIN.some((seccion) => pathname.startsWith(`${seccion}/`))) return "admin";
  return null;
}
