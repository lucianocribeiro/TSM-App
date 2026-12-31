import { describe, expect, it, vi } from "vitest";
import { clasificarRuta } from "@/lib/auth/rutas";
import { copy } from "@/lib/copy/es-AR";
import { copyNotificaciones } from "@/lib/copy/notificaciones";
import { Constants } from "@/lib/supabase/database.types";
import { notificacionError } from "./errores";
import { destinoDe, MAXIMO_LISTADO } from "./tipos";
import { etiquetaNotificaciones, fechaRelativa } from "./vista";

vi.mock("server-only", () => ({}));
const { cargarNotificaciones } = await import("./datos");

const TIPOS = Constants.public.Enums.notificacion_tipo;
const YO = "11111111-1111-4111-8111-111111111111";

describe("bell label", () => {
  it("an Empleado's: the unread count only", () => {
    expect(etiquetaNotificaciones(0, null)).toBe("Notificaciones: 0 sin leer");
    expect(etiquetaNotificaciones(3, null)).toBe("Notificaciones: 3 sin leer");
  });

  it("an Admin's: the pending approvals, then the unread count", () => {
    expect(etiquetaNotificaciones(3, 12)).toBe("Aprobaciones: 12 para resolver. Notificaciones: 3 sin leer");
    expect(etiquetaNotificaciones(1, 0)).toBe(`${copy.campana.sinPendientes}. Notificaciones: 1 sin leer`);
  });
});

describe("relative date", () => {
  const ahora = Date.parse("2026-12-23T15:00:00Z");
  const hace = (ms: number) => fechaRelativa(new Date(ahora - ms).toISOString(), ahora);
  const MIN = 60_000;
  const HORA = 60 * MIN;
  const DIA = 24 * HORA;

  it.each([
    [0, "ahora"],
    [59_999, "ahora"],
    [-5_000, "ahora"],
    [MIN, "hace 1 minuto"],
    [59 * MIN, "hace 59 minutos"],
    [HORA, "hace 1 hora"],
    [23 * HORA, "hace 23 horas"],
    [DIA, "hace 1 día"],
    [29 * DIA, "hace 29 días"],
    [30 * DIA, "hace 1 mes"],
    [365 * DIA, "hace 1 año"],
  ])("%i ms ago: %s", (ms, texto) => expect(hace(ms)).toBe(texto));

  it("is empty for a value that is not a date", () => expect(fechaRelativa("x", ahora)).toBe(""));
});

describe("types", () => {
  it("each has its text and a page its recipient can open", () => {
    for (const tipo of TIPOS) {
      expect(copyNotificaciones.tipos[tipo].trim(), tipo).not.toBe("");
      // licencia_pendiente goes to Admins only; the rest to any account.
      for (const entidadId of [YO, null]) {
        expect(clasificarRuta(destinoDe({ tipo, entidadId }).split("?")[0]), tipo).toBe(tipo === "licencia_pendiente" ? "admin" : "autenticada");
      }
    }
  });

  it("the leave types for its owner lead to the leave (F3-04)", () => {
    for (const tipo of ["licencia_aprobada", "licencia_rechazada", "licencia_comprobante_pedido"] as const) {
      expect(destinoDe({ tipo, entidadId: YO })).toBe(`/mis-licencias/${YO}`);
      expect(destinoDe({ tipo, entidadId: null })).toBe("/mis-licencias");
    }
    expect(destinoDe({ tipo: "licencia_pendiente", entidadId: YO })).toBe(`/aprobaciones/licencias/${YO}`);
    expect(destinoDe({ tipo: "licencia_pendiente", entidadId: null })).toBe("/aprobaciones?tipo=licencias");
    expect(destinoDe({ tipo: "comunicado_nuevo", entidadId: YO })).toBe(`/comunicados/${YO}?aviso=1`);
    expect(destinoDe({ tipo: "comunicado_editado", entidadId: YO })).toBe(`/comunicados/${YO}?aviso=1`);
  });
});

describe("refusals", () => {
  it("map to es-AR messages", () => {
    expect(notificacionError({ code: "P0002", hint: "notificacion_no_encontrada" })).toBe(copyNotificaciones.errors.noEncontrada);
    expect(notificacionError({ code: "42501" })).toBe(copy.cuentas.errors.noAutorizado);
    expect(notificacionError({ code: "XX000", hint: null })).toBe(copyNotificaciones.errors.marcarFallo);
  });
});

describe("read", () => {
  type Llamada = [string, ...unknown[]];
  // A client double: records each query's calls and answers in order.
  function cliente(respuestas: unknown[]) {
    const consultas: Llamada[][] = [];
    const from = (tabla: string) => {
      const llamadas: Llamada[] = [["from", tabla]];
      const respuesta = respuestas[consultas.length];
      consultas.push(llamadas);
      const cadena: unknown = new Proxy(
        {},
        {
          get: (_t, prop) =>
            prop === "then"
              ? (listo: (valor: unknown) => unknown) => Promise.resolve(respuesta).then(listo)
              : (...args: unknown[]) => {
                  llamadas.push([String(prop), ...args]);
                  return cadena;
                },
        },
      );
      return cadena;
    };
    return { client: { from } as unknown as Parameters<typeof cargarNotificaciones>[0], consultas };
  }
  const fila = { id: "n1", tipo: "comunicado_nuevo", entidad_id: "e1", creada_en: "2026-12-23T15:00:00Z", leida_en: null };

  it("asks for the caller's latest 20, newest first, and their unread count, filtered by owner", async () => {
    const { client, consultas } = cliente([
      { data: [fila, { ...fila, id: "n2", leida_en: "2026-12-23T16:00:00Z" }], error: null },
      { count: 25, error: null },
    ]);
    expect(await cargarNotificaciones(client, YO)).toEqual({
      items: [
        { id: "n1", tipo: "comunicado_nuevo", entidadId: "e1", creadaEn: fila.creada_en, leida: false },
        { id: "n2", tipo: "comunicado_nuevo", entidadId: "e1", creadaEn: fila.creada_en, leida: true },
      ],
      noLeidas: 25,
    });
    expect(consultas).toHaveLength(2);
    for (const consulta of consultas) expect(consulta).toContainEqual(["eq", "destinatario_id", YO]);
    expect(consultas[0]).toContainEqual(["limit", MAXIMO_LISTADO]);
    expect(MAXIMO_LISTADO).toBe(20);
    expect(consultas[0]).toContainEqual(["order", "creada_en", { ascending: false }]);
    expect(consultas[1]).toContainEqual(["is", "leida_en", null]);
  });

  it("answers null when either read fails", async () => {
    const error = { message: "x" };
    expect(await cargarNotificaciones(cliente([{ data: null, error }, { count: 0, error: null }]).client, YO)).toBeNull();
    expect(await cargarNotificaciones(cliente([{ data: [], error: null }, { count: null, error }]).client, YO)).toBeNull();
  });
});
