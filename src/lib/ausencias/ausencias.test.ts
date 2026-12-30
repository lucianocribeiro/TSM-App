import { describe, expect, it } from "vitest";
import { AUSENCIAS_PROHIBIDOS } from "../../../scripts/bundle-mi-legajo.mjs";
import { clasificarRuta } from "@/lib/auth/rutas";
import { copyAusencias } from "@/lib/copy/ausencias";
import { hoyEnArgentina } from "@/lib/legajo/fechas";
import type { LicenciaEstado } from "@/lib/licencias/tipos";
import { itemDesdeFila } from "@/lib/legajo/listado";
import { armarCalendario, contarEnLicencia, nombreBarra, ordenDeLegajos, type LicenciaLeida, type PersonaLeida } from "./calendario";
import { filtrosPedidos, hayFiltros, mesPedido, SIN_FILTROS, urlAusencias } from "./filtros";
import { diasDe, diasDelMes, esMes, limitesDelMes, mesDe, mesVecino, tituloMes, tramoEnMes } from "./mes";

const entero = { sigueAntes: false, sigueDespues: false };

describe("the days of a leave in the month", () => {
  it.each([
    ["inside the month", "2027-01-05", "2027-01-08", { inicio: 5, fin: 8, ...entero }],
    ["a single day", "2027-01-15", "2027-01-15", { inicio: 15, fin: 15, ...entero }],
    ["exactly the month", "2027-01-01", "2027-01-31", { inicio: 1, fin: 31, ...entero }],
    ["from the month before", "2026-12-28", "2027-01-03", { inicio: 1, fin: 3, sigueAntes: true, sigueDespues: false }],
    ["from the month before, ending on the first", "2026-12-28", "2027-01-01", { inicio: 1, fin: 1, sigueAntes: true, sigueDespues: false }],
    ["into the next month", "2027-01-30", "2027-02-02", { inicio: 30, fin: 31, sigueAntes: false, sigueDespues: true }],
    ["starting on the last day", "2027-01-31", "2027-02-02", { inicio: 31, fin: 31, sigueAntes: false, sigueDespues: true }],
    ["several months", "2026-11-10", "2027-03-10", { inicio: 1, fin: 31, sigueAntes: true, sigueDespues: true }],
  ])("%s", (_caso, desde, hasta, tramo) => {
    expect(tramoEnMes({ desde, hasta }, "2027-01")).toEqual(tramo);
  });

  it("none when it ends the day before or starts the day after", () => {
    expect(tramoEnMes({ desde: "2026-12-20", hasta: "2026-12-31" }, "2027-01")).toBeNull();
    expect(tramoEnMes({ desde: "2027-02-01", hasta: "2027-02-05" }, "2027-01")).toBeNull();
  });

  it("leap years: February has its 29th", () => {
    expect([diasDelMes("2028-02"), diasDelMes("2027-02"), diasDelMes("2000-02"), diasDelMes("2100-02")]).toEqual([29, 28, 29, 28]);
    expect(limitesDelMes("2028-02")).toEqual({ primero: "2028-02-01", ultimo: "2028-02-29" });
    expect(tramoEnMes({ desde: "2028-02-29", hasta: "2028-03-01" }, "2028-02")).toEqual({ inicio: 29, fin: 29, sigueAntes: false, sigueDespues: true });
    expect(tramoEnMes({ desde: "2028-02-29", hasta: "2028-02-29" }, "2028-03")).toBeNull();
  });
});

describe("months", () => {
  it("titles and neighbours, across the year", () => {
    expect(tituloMes("2027-01")).toBe("Enero de 2027");
    expect(tituloMes("2026-12")).toBe("Diciembre de 2026");
    expect(mesVecino("2027-01", -1)).toBe("2026-12");
    expect(mesVecino("2026-12", 1)).toBe("2027-01");
    expect(mesVecino("2000-01", -1)).toBeNull();
    expect(mesVecino("2100-12", 1)).toBeNull();
  });

  it("marks weekends and today", () => {
    const dias = diasDe("2027-01", "2027-01-05");
    expect(dias).toHaveLength(31);
    expect(dias[0]).toMatchObject({ numero: 1, nombre: "viernes", finDeSemana: false });
    expect(dias.filter((dia) => dia.finDeSemana).map((dia) => dia.numero)).toEqual([2, 3, 9, 10, 16, 17, 23, 24, 30, 31]);
    expect(dias.filter((dia) => dia.hoy).map((dia) => dia.numero)).toEqual([5]);
    expect(diasDe("2027-02", "2027-01-05").some((dia) => dia.hoy)).toBe(false);
  });

  it("the current month is Argentina's near midnight", () => {
    // 02:59 UTC is 23:59 of the day before in Argentina; 03:00 is midnight.
    expect(mesPedido({}, hoyEnArgentina(new Date("2027-01-01T02:59:00Z")))).toBe("2026-12");
    expect(mesPedido({}, hoyEnArgentina(new Date("2027-01-01T03:00:00Z")))).toBe("2027-01");
  });
});

describe("the URL's parameters", () => {
  const AREA = "11111111-1111-4111-8111-111111111111";
  const SUCURSAL = "22222222-2222-4222-8222-222222222222";
  const opciones = { area: [{ value: AREA }], sucursal: [{ value: SUCURSAL }] };

  it("takes a well-formed month, else the current one", () => {
    expect(mesPedido({ mes: "2028-02" }, "2027-01-05")).toBe("2028-02");
    for (const mes of ["", "2027-13", "2027-00", "2027-1", "27-01", "0000-01", "1999-12", "2101-01", "2027-01-05", "2027-01\n", "x", ["2027-02", "2027-03"], undefined]) {
      expect(mesPedido({ mes }, "2027-01-05"), JSON.stringify(mes)).toBe("2027-01");
    }
    expect(esMes(null)).toBe(false);
    expect(mesDe("2027-01-05")).toBe("2027-01");
  });

  it("takes only values the filters offer", () => {
    expect(filtrosPedidos({ area: AREA, sucursal: SUCURSAL, tipo: "salud" }, opciones)).toEqual({ area: AREA, sucursal: SUCURSAL, tipo: "salud" });
    expect(filtrosPedidos({}, opciones)).toEqual(SIN_FILTROS);
    // An Área is not a Sucursal; nor are arrays or anything else values.
    for (const raro of [SUCURSAL, "x", "'; drop table", "toString", [AREA], undefined]) {
      expect(filtrosPedidos({ area: raro, sucursal: AREA, tipo: raro }, opciones)).toEqual(SIN_FILTROS);
    }
    // The name it does not have.
    expect(filtrosPedidos({ sede: SUCURSAL }, opciones)).toEqual(SIN_FILTROS);
    expect(filtrosPedidos({ area: "x", tipo: "examen" }, opciones)).toEqual({ area: "", sucursal: "", tipo: "examen" });
  });

  it("writes the month and only the filters in use", () => {
    expect(urlAusencias("2027-01")).toBe("/ausencias?mes=2027-01");
    expect(urlAusencias("2027-01", { area: AREA, sucursal: "", tipo: "salud" })).toBe(`/ausencias?mes=2027-01&area=${AREA}&tipo=salud`);
    expect([hayFiltros(SIN_FILTROS), hayFiltros({ ...SIN_FILTROS, tipo: "salud" })]).toEqual([false, true]);
  });
});

describe("the calendar's rows", () => {
  const persona = (nombre: string, extra: Partial<PersonaLeida> = {}): PersonaLeida => ({
    nombre,
    areaId: "ventas",
    area: "Ventas",
    sucursalId: "central",
    sucursal: "Casa Central",
    desactivada: false,
    orden: null,
    ...extra,
  });
  const personas = new Map([
    ["1", persona("Zoe Prueba")],
    ["2", persona("Ágata Prueba", { sucursalId: "oeste", desactivada: true })],
    ["3", persona("Bruno Prueba", { areaId: "taller" })],
  ]);
  const licencia = (id: string, empleadoId: string, extra: Partial<LicenciaLeida> = {}): LicenciaLeida => ({
    id,
    empleadoId,
    tipo: "vacaciones",
    desde: "2027-01-04",
    hasta: "2027-01-08",
    estado: "aprobada",
    ...extra,
  });
  const ids = (licencias: LicenciaLeida[], filtros = SIN_FILTROS) =>
    armarCalendario("2027-01", licencias, personas, filtros).map((fila) => [fila.nombre, fila.licencias.map((l) => l.id)]);

  it("one row per person, deactivated ones included, each one's leaves by date", () => {
    const filas = [
      licencia("b", "1", { desde: "2027-01-20", hasta: "2027-01-21", tipo: "examen" }),
      licencia("a", "1"),
      licencia("c", "2"),
      licencia("d", "3"),
      licencia("fuera", "3", { desde: "2027-02-01", hasta: "2027-02-02" }),
    ];
    expect(ids(filas)).toEqual([
      ["Ágata Prueba", ["c"]],
      ["Bruno Prueba", ["d"]],
      ["Zoe Prueba", ["a", "b"]],
    ]);
  });

  it("in the order of Legajos: surname, then name; without a name last, by what is shown", () => {
    const legajo = (profile_id: string, nombres: string | null, apellido: string | null, estado_cuenta: "activa" | "inactiva" = "activa") =>
      itemDesdeFila({ profile_id, nombres, apellido, dni: null, cuil: null, laboral: null, estado_cuenta }, []);
    const legajos = [
      legajo("p1", "Ana", "Zárate"),
      legajo("p2", "Zoe", "Álvarez", "inactiva"),
      legajo("p3", "Bruno", "Álvarez"),
      legajo("p4", "Carla", "Benítez"),
      legajo("p5", null, null),
    ];
    const orden = ordenDeLegajos(legajos);
    expect(orden.has("p5")).toBe(false);
    const todas = new Map(legajos.map((l) => [l.profileId, persona(l.nombre ?? "b@mitsm.test", { orden: orden.get(l.profileId) ?? null })]));
    todas.set("p6", persona("a@mitsm.test"));
    const filas = armarCalendario("2027-01", [...todas.keys()].map((id) => licencia(id, id)), todas, SIN_FILTROS);
    expect(filas.map((fila) => fila.nombre)).toEqual(["Bruno Álvarez", "Zoe Álvarez", "Carla Benítez", "Ana Zárate", "a@mitsm.test", "b@mitsm.test"]);
  });

  it("only approved leaves", () => {
    const estados: LicenciaEstado[] = ["pendiente", "comprobante_pedido", "rechazada", "cancelada"];
    expect(ids(estados.map((estado) => licencia(estado, "1", { estado })))).toEqual([]);
  });

  it("each filter and all together", () => {
    const filas = [licencia("a", "1"), licencia("b", "1", { desde: "2027-01-20", hasta: "2027-01-21", tipo: "examen" }), licencia("c", "2"), licencia("d", "3")];
    expect(ids(filas, { ...SIN_FILTROS, area: "taller" })).toEqual([["Bruno Prueba", ["d"]]]);
    expect(ids(filas, { ...SIN_FILTROS, sucursal: "oeste" })).toEqual([["Ágata Prueba", ["c"]]]);
    expect(ids(filas, { ...SIN_FILTROS, tipo: "examen" })).toEqual([["Zoe Prueba", ["b"]]]);
    expect(ids(filas, { area: "ventas", sucursal: "central", tipo: "examen" })).toEqual([["Zoe Prueba", ["b"]]]);
    expect(ids(filas, { area: "taller", sucursal: "central", tipo: "examen" })).toEqual([]);
  });

  it("a bar's accessible name", () => {
    expect(nombreBarra("Ana Prueba", licencia("a", "1"))).toBe("Ana Prueba, Vacaciones, del 04/01/2027 al 08/01/2027");
    expect(nombreBarra("Ana Prueba", licencia("a", "1", { hasta: "2027-01-04" }))).toBe("Ana Prueba, Vacaciones, el 04/01/2027");
  });
});

describe("En licencia", () => {
  const HOY = "2027-01-05";
  const fila = (empleadoId: string, extra: Partial<Parameters<typeof contarEnLicencia>[0][number]> = {}) => ({
    empleadoId,
    desde: HOY,
    hasta: HOY,
    estado: "aprobada" as const,
    estadoCuenta: "activa" as const,
    ...extra,
  });

  it("counts people with an active account and an approved leave that covers today", () => {
    expect(contarEnLicencia([], HOY)).toBe(0);
    expect(contarEnLicencia([fila("1"), fila("2", { desde: "2026-12-01", hasta: HOY }), fila("3", { hasta: "2027-02-01" })], HOY)).toBe(3);
    // A person counts once.
    expect(contarEnLicencia([fila("1"), fila("1")], HOY)).toBe(1);
  });

  it("does not count other states, deactivated accounts or other days", () => {
    const estados: LicenciaEstado[] = ["pendiente", "comprobante_pedido", "rechazada", "cancelada"];
    expect(contarEnLicencia(estados.map((estado, i) => fila(String(i), { estado })), HOY)).toBe(0);
    expect(contarEnLicencia([fila("1", { estadoCuenta: "inactiva" })], HOY)).toBe(0);
    expect(contarEnLicencia([fila("1", { desde: "2027-01-06", hasta: "2027-01-07" }), fila("2", { desde: "2027-01-01", hasta: "2027-01-04" })], HOY)).toBe(0);
  });

  it("today is Argentina's near midnight", () => {
    const una = [fila("1", { desde: "2027-01-05", hasta: "2027-01-05" })];
    expect(contarEnLicencia(una, hoyEnArgentina(new Date("2027-01-05T02:59:00Z")))).toBe(0);
    expect(contarEnLicencia(una, hoyEnArgentina(new Date("2027-01-05T03:00:00Z")))).toBe(1);
    expect(contarEnLicencia(una, hoyEnArgentina(new Date("2027-01-06T02:59:00Z")))).toBe(1);
    expect(contarEnLicencia(una, hoyEnArgentina(new Date("2027-01-06T03:00:00Z")))).toBe(0);
  });
});

describe("the route", () => {
  it("is Admin only, and so is anything below it", () => {
    expect([clasificarRuta("/ausencias"), clasificarRuta("/ausencias/x"), clasificarRuta("/ausencias-x")]).toEqual(["admin", "admin", null]);
  });
});

describe("bundle check", () => {
  it("looks for the Ausencias texts", () => {
    expect(AUSENCIAS_PROHIBIDOS).toEqual([copyAusencias.filtros.label, copyAusencias.filtros.tipo, copyAusencias.calendario, copyAusencias.vacio]);
  });
});
