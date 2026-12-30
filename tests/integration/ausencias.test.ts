import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { HOME_PATH } from "@/lib/auth/gate";
import type { ParametrosUrl } from "@/lib/ausencias/filtros";
import { hoyEnArgentina } from "@/lib/legajo/fechas";
import type { LicenciaEstado, LicenciaTipo } from "@/lib/licencias/tipos";
import { legajoIdDe } from "./actores";
import { createTestUser, deleteTestUsers, serviceClient, type TestUser } from "./helpers";
import { escribirLaboral, itemId, laboralCompleto } from "./laborales";

// F3-06 against the local stack: the calendar's reads and the "En licencia"
// count, with each account's own session. Leaves cannot be deleted, so these
// accounts stay in the local database.

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  },
  useRouter: () => ({}),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const { cargarAusencias, contarEnLicenciaHoy } = await import("@/lib/ausencias/datos");
const { default: AusenciasPage } = await import("@/app/(app)/ausencias/page");
const { default: AusenciasLayout } = await import("@/app/(app)/ausencias/layout");

const service = serviceClient();
// A month no other test uses.
const MES = "2041-03";
let admin: TestUser;
let adminInactivo: TestUser;
let ana: TestUser;
let beto: TestUser;
let sinNombre: TestUser;
let ventas: string;
let central: string;

async function licencia(user: TestUser, desde: string, hasta: string, estado: LicenciaEstado = "aprobada", tipo: LicenciaTipo = "vacaciones"): Promise<string> {
  const { data, error } = await service.from("licencias").insert({ empleado_id: user.id, tipo, desde, hasta, estado }).select("id").single();
  if (error) throw new Error(`leave setup failed: ${error.message}`);
  return data.id;
}

beforeAll(async () => {
  admin = await createTestUser(service, "ausencias-admin", "admin");
  adminInactivo = await createTestUser(service, "ausencias-admin-inactivo", "admin");
  ana = await createTestUser(service, "ausencias-ana");
  beto = await createTestUser(service, "ausencias-beto");
  sinNombre = await createTestUser(service, "ausencias-sin-nombre");
  for (const [user, nombres, apellido] of [[ana, "Ana", "Bermúdez"], [beto, "Beto", "Ausencias"]] as const) {
    expect((await service.from("legajos").update({ nombres, apellido }).eq("profile_id", user.id)).error).toBeNull();
  }
  await escribirLaboral(service, await legajoIdDe(service, ana.id), await laboralCompleto(service, "AUS"));
  ventas = await itemId(service, "area", "Ventas");
  central = await itemId(service, "sucursal", "Casa Central");
  for (const user of [beto, adminInactivo]) {
    expect((await service.from("profiles").update({ estado_cuenta: "inactiva" }).eq("id", user.id)).error).toBeNull();
  }
}, 120_000);

afterAll(async () => {
  session.client = null;
  await deleteTestUsers(service, [admin.id, adminInactivo.id, ana.id, beto.id, sinNombre.id]);
});

// The caller's client, noting every table it reads.
function como(user: TestUser): string[] {
  const tablas: string[] = [];
  session.client = new Proxy(user.client, {
    get(cliente, clave) {
      if (clave === "from") {
        return (tabla: "licencias") => {
          tablas.push(tabla);
          return cliente.from(tabla);
        };
      }
      const valor = Reflect.get(cliente, clave, cliente);
      return typeof valor === "function" ? valor.bind(cliente) : valor;
    },
  });
  return tablas;
}

const nombres = async (params: ParametrosUrl) => {
  const datos = await cargarAusencias(params);
  if (!datos) throw new Error("the calendar could not be read");
  return datos.filas.map((fila) => fila.nombre);
};

describe("an Admin's calendar", () => {
  it("has the approved leaves that share a day with the month, and no other state", async () => {
    const cruza = await licencia(ana, "2041-02-26", "2041-03-01");
    const examen = await licencia(ana, "2041-03-10", "2041-03-10", "aprobada", "examen");
    const larga = await licencia(beto, "2041-03-31", "2041-05-02", "aprobada", "salud");
    const suya = await licencia(sinNombre, "2041-03-15", "2041-03-16");
    await licencia(ana, "2041-02-01", "2041-02-25");
    await licencia(ana, "2041-04-01", "2041-04-02");
    for (const [i, estado] of (["pendiente", "comprobante_pedido", "rechazada", "cancelada"] as const).entries()) {
      await licencia(ana, `2041-03-2${i}`, `2041-03-2${i}`, estado);
    }

    como(admin);
    const datos = await cargarAusencias({ mes: MES });
    expect(datos?.mes).toBe(MES);
    const filas = new Map(datos!.filas.map((fila) => [fila.nombre, fila]));
    // In the order of Legajos; without a name, by email and last, never an id.
    expect([...filas.keys()]).toEqual(["Beto Ausencias", "Ana Bermúdez", sinNombre.email]);
    expect(filas.get("Ana Bermúdez")).toMatchObject({ area: "Ventas", sucursal: "Casa Central", desactivada: false });
    expect(filas.get("Ana Bermúdez")!.licencias.map((l) => l.id)).toEqual([cruza, examen]);
    expect(filas.get("Ana Bermúdez")!.licencias[0].tramo).toEqual({ inicio: 1, fin: 1, sigueAntes: true, sigueDespues: false });
    expect(filas.get("Beto Ausencias")).toMatchObject({ desactivada: true, area: null, licencias: [{ id: larga }] });
    expect(filas.get(sinNombre.email)!.licencias.map((l) => l.id)).toEqual([suya]);
  });

  it("filters, together too; unknown values are ignored", async () => {
    como(admin);
    expect(await nombres({ mes: MES, area: ventas })).toEqual(["Ana Bermúdez"]);
    expect(await nombres({ mes: MES, sucursal: central, tipo: "examen" })).toEqual(["Ana Bermúdez"]);
    expect(await nombres({ mes: MES, area: ventas, tipo: "salud" })).toEqual([]);
    expect(await nombres({ mes: MES, tipo: "salud" })).toEqual(["Beto Ausencias"]);
    expect(await nombres({ mes: MES, area: "x", sucursal: ventas, tipo: "nada" })).toHaveLength(3);
    const datos = await cargarAusencias({ mes: "2041-13" }, new Date("2041-04-01T02:59:00Z"));
    expect(datos?.mes).toBe(MES);
  });

  it("the card counts active accounts on leave today", async () => {
    como(admin);
    const antes = await contarEnLicenciaHoy();
    const hoy = hoyEnArgentina();
    await licencia(ana, hoy, hoy);
    await licencia(beto, hoy, hoy);
    await licencia(sinNombre, hoy, hoy, "pendiente");
    expect(await contarEnLicenciaHoy()).toBe(antes! + 1);
  });
});

describe("anyone else", () => {
  it("an Empleado and a deactivated Admin get nothing, and no leave or legajo is read", async () => {
    for (const user of [ana, adminInactivo]) {
      const tablas = como(user);
      expect(await cargarAusencias({ mes: MES })).toBeNull();
      expect(await contarEnLicenciaHoy()).toBeNull();
      // Only the own profile, to know the role.
      expect(new Set(tablas)).toEqual(new Set(["profiles"]));
    }
  });

  it("an Empleado is sent away from /ausencias, by the page and by its layout", async () => {
    const tablas = como(ana);
    await expect(AusenciasPage({ searchParams: Promise.resolve({ mes: MES }) })).rejects.toThrow(`NEXT_REDIRECT:${HOME_PATH}`);
    await expect(AusenciasLayout({ children: null })).rejects.toThrow(`NEXT_REDIRECT:${HOME_PATH}`);
    expect(new Set(tablas)).toEqual(new Set(["profiles"]));
  });
});
