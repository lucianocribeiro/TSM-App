import { readFileSync } from "node:fs";
import { describe, expect, it, vi, type Mock } from "vitest";
import { clasificarRuta } from "@/lib/auth/rutas";
import { copy } from "@/lib/copy/es-AR";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { destinoDe } from "@/lib/notificaciones/tipos";
import type { SupabaseClient } from "@supabase/supabase-js";
import { COMUNICADOS_FORMULARIO, COMUNICADOS_PROHIBIDOS } from "../../../scripts/bundle-mi-legajo.mjs";
import { alcanza, textoAudiencia, textoLeidoPor, type Audiencia, type Cuenta } from "./admin/alcance";
import { enviarComunicado, type EnvioPasos } from "./admin/envio";
import { comunicadoError } from "./admin/errores";
import { nombreDeArchivo, nombreValido } from "./admin/nombre";
import { buildAdjuntoPath, parseAdjuntoPath } from "./admin/paths";
import type { ComunicadoCampos } from "./admin/tipos";
import { validarAdjuntos, validarComunicado } from "./admin/validacion";
import { leerTodo } from "./paginas";
import { textoAdjuntos, textosFechas } from "./vista";

// F3-08, the pure parts. The reads, the actions and the sweep run against the
// local stack in tests/integration/comunicados-app.test.ts.

vi.mock("server-only", () => ({}));
const { eliminarArchivos } = await import("./admin/adjuntos");

const e = copyComunicadosAdmin.errors;
const ID = "33333333-3333-4333-8333-333333333333";
const FILE = "44444444-4444-4444-8444-444444444444";

describe("validarComunicado", () => {
  const base: ComunicadoCampos = { titulo: " Aviso ", cuerpo: "Uno\n\n  Dos\n", audiencia: "todas", area: "", sucursal: "", personas: [] };
  const errores = (cambios: Partial<ComunicadoCampos>) => {
    const r = validarComunicado({ ...base, ...cambios });
    return r.ok ? null : r.errores;
  };

  it("trims, keeps the inner line breaks and drops what is not of the audience", () => {
    expect(validarComunicado({ ...base, area: ID, sucursal: ID, personas: [ID] })).toEqual({
      ok: true,
      data: { titulo: "Aviso", cuerpo: "Uno\n\n  Dos", audiencia: "todas", area: "", sucursal: "", personas: [] },
    });
    expect(validarComunicado({ ...base, audiencia: "area", area: ID, sucursal: ID })).toMatchObject({ ok: true, data: { area: ID, sucursal: "" } });
  });

  it("asks for the title, the text and the audience's value", () => {
    expect(errores({ titulo: "  ", cuerpo: "\n" })).toEqual({ titulo: e.tituloRequerido, cuerpo: e.cuerpoRequerido });
    expect(errores({ audiencia: "area" })).toEqual({ area: e.areaRequerida });
    expect(errores({ audiencia: "sucursal" })).toEqual({ sucursal: e.sucursalRequerida });
    expect(errores({ audiencia: "personas" })).toEqual({ personas: e.destinatariosRequeridos });
  });

  it("limits: 150 and 10.000 characters", () => {
    expect(errores({ titulo: "x".repeat(150), cuerpo: "x".repeat(10_000) })).toBeNull();
    expect(errores({ titulo: "x".repeat(151), cuerpo: "x".repeat(10_001) })).toEqual({
      titulo: "El título puede tener hasta 150 caracteres.",
      cuerpo: "El texto puede tener hasta 10.000 caracteres.",
    });
  });
});

describe("attachments", () => {
  const pdf = { name: "a.pdf", type: "application/pdf", size: 10 };

  it("up to 5 counting the current ones, each PDF, JPG or PNG up to 10 MB", () => {
    expect(validarAdjuntos(Array(5).fill(pdf))).toBeNull();
    expect(validarAdjuntos(Array(6).fill(pdf))).toBe(e.limiteAdjuntos);
    expect(validarAdjuntos([pdf, pdf], 3)).toBeNull();
    expect(validarAdjuntos([pdf, pdf], 4)).toBe(e.limiteAdjuntos);
    expect(validarAdjuntos([{ ...pdf, name: "a.txt", type: "text/plain" }])).toBe(`«a.txt»: ${copy.documentos.validation.fileTypeNotAllowed}`);
    expect(validarAdjuntos([{ ...pdf, size: 10 * 1024 * 1024 + 1 }])).toBe(`«a.pdf»: ${copy.documentos.validation.fileTooLarge}`);
  });

  it("paths: only <comunicado>/<uuid>.<ext>", () => {
    const path = buildAdjuntoPath(ID, FILE, "image/jpeg");
    expect(path).toBe(`${ID}/${FILE}.jpg`);
    expect(parseAdjuntoPath(path)).toEqual({ comunicadoId: ID, archivo: `${FILE}.jpg`, mimeType: "image/jpeg" });
    for (const malo of ["", `${ID}/x.pdf`, `../${ID}/${FILE}.pdf`, `${ID}/${FILE}.exe`, `${ID}/${ID}/${FILE}.pdf`]) expect(parseAdjuntoPath(malo), malo).toBeNull();
  });

  it("names: the file's alone, without control characters, cut to 200 keeping the extension", () => {
    expect(nombreDeArchivo("Guía de guardias.pdf")).toBe("Guía de guardias.pdf");
    expect(nombreDeArchivo("C:\\fakepath\\a.pdf")).toBe("a.pdf");
    expect(nombreDeArchivo("../carpeta/a.pdf")).toBe("a.pdf");
    expect(nombreDeArchivo(" a\u0000\n\u0085b.pdf ")).toBe("ab.pdf");
    // As macOS gives it: decomposed.
    expect(nombreDeArchivo("Gui\u0301a.pdf")).toBe("Guía.pdf");
    expect(nombreDeArchivo(`${"x".repeat(196)}.pdf`)).toBe(`${"x".repeat(196)}.pdf`);
    expect(nombreDeArchivo(`${"x".repeat(300)}.jpeg`)).toBe(`${"x".repeat(195)}.jpeg`);
    expect(nombreDeArchivo(`${"😀".repeat(250)}.pdf`)).toBe(`${"😀".repeat(196)}.pdf`);
    for (const nombre of ["a/b.pdf", "a\\b.pdf", "a\tb.pdf", "a\u007f.pdf", "", "  ", "x".repeat(201)]) expect(nombreValido(nombre), nombre).toBe(false);
    for (const nombre of ["a.pdf", "<b>a.pdf", "ñ".repeat(200), "😀".repeat(200)]) expect(nombreValido(nombre), nombre).toBe(true);
  });

  it("texts", () => {
    expect([0, 1, 2].map(textoAdjuntos)).toEqual([null, "1 adjunto", "2 adjuntos"]);
    expect(textosFechas({ publicadoEn: "2027-01-05T03:00:00Z", editadoEn: null })).toEqual(["Publicado el 05/01/2027, 00:00"]);
    expect(textosFechas({ publicadoEn: "2027-01-05T03:00:00Z", editadoEn: "2027-01-06T02:59:00Z" })[1]).toBe("Editado el 05/01/2027, 23:59");
  });
});

describe("eliminarArchivos", () => {
  it("one file per request; a failure does not stop the rest, and the log names no path", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const remove = vi.fn(async ([path]: string[]) => {
      if (path === "b") throw new Error("network");
      return { error: path === "a" ? "x" : null };
    });
    const client = { storage: { from: () => ({ remove }) } } as unknown as SupabaseClient;
    expect(await eliminarArchivos(client, ["a", "b", "c"])).toBe(2);
    expect(remove.mock.calls).toEqual([[["a"]], [["b"]], [["c"]]]);
    expect(log.mock.calls).toEqual([["[comunicados] attachments cleanup failed: 2"]]);
    log.mockRestore();
  });
});

describe("who sees it, for the Admin's counts", () => {
  const cuenta: Cuenta = { profileId: "ana", areaId: "ventas", sucursalId: "central", estadoCuenta: "activa" };
  const de = (extra: Partial<Audiencia>): Audiencia => ({ audiencia: "todas", areaId: null, sucursalId: null, destinatarios: new Set(), ...extra });

  it("by audience, and never a deactivated account", () => {
    const casos: [Audiencia, boolean][] = [
      [de({}), true],
      [de({ audiencia: "area", areaId: "ventas" }), true],
      [de({ audiencia: "area", areaId: "taller" }), false],
      [de({ audiencia: "sucursal", sucursalId: "central" }), true],
      [de({ audiencia: "sucursal", sucursalId: "oeste" }), false],
      [de({ audiencia: "personas", destinatarios: new Set(["ana"]) }), true],
      [de({ audiencia: "personas", destinatarios: new Set(["beto"]) }), false],
    ];
    for (const [audiencia, esperado] of casos) {
      expect(alcanza(audiencia, cuenta), JSON.stringify(audiencia)).toBe(esperado);
      expect(alcanza(audiencia, { ...cuenta, estadoCuenta: "inactiva" })).toBe(false);
    }
    // Without group E, no Área matches, not even an unreadable one.
    expect(alcanza(de({ audiencia: "area" }), { ...cuenta, areaId: null })).toBe(false);
  });

  it("the texts", () => {
    const nombre = (id: string) => ({ ventas: "Ventas", central: "Casa Central" })[id];
    expect(textoAudiencia(de({}), nombre)).toBe("Todas las cuentas");
    expect(textoAudiencia(de({ audiencia: "area", areaId: "ventas" }), nombre)).toBe("Área: Ventas");
    expect(textoAudiencia(de({ audiencia: "sucursal", sucursalId: "central" }), nombre)).toBe("Sucursal: Casa Central");
    expect(textoAudiencia(de({ audiencia: "personas", destinatarios: new Set(["a"]) }), nombre)).toBe("1 persona");
    expect(textoAudiencia(de({ audiencia: "personas", destinatarios: new Set(["a", "b"]) }), nombre)).toBe("2 personas");
    expect(textoAudiencia(de({ audiencia: "area", areaId: "x" }), nombre)).not.toContain("x");
    expect(textoLeidoPor(3, 12)).toBe("Leído por 3 de 12");
  });
});

describe("enviarComunicado", () => {
  const archivos = ["uno.pdf", "dos.pdf"].map((name) => ({ name, type: "application/pdf", size: 10 }));
  const TEXTOS = { subir: e.subirPublicar, sinRespuesta: e.publicarSinRespuesta };
  type Archivo = (typeof archivos)[number];
  type Dobles = { [K in keyof EnvioPasos<Archivo>]: Mock<EnvioPasos<Archivo>[K]> };
  function pasos(cambios: Partial<Dobles> = {}): Dobles {
    return {
      preparar: vi.fn<EnvioPasos<Archivo>["preparar"]>(async ({ archivos: a }) => ({ ok: true, data: { id: ID, paths: a.map((_, i) => `p${i}`) } })),
      subirArchivo: vi.fn<EnvioPasos<Archivo>["subirArchivo"]>(async () => ({ error: null })),
      descartar: vi.fn<EnvioPasos<Archivo>["descartar"]>(async () => ({ ok: true })),
      guardar: vi.fn<EnvioPasos<Archivo>["guardar"]>(async () => ({ ok: true })),
      ...cambios,
    };
  }

  it("uploads every file and then saves once, with the server's id", async () => {
    const p = pasos();
    expect(await enviarComunicado(p, null, archivos, TEXTOS)).toEqual({ ok: true });
    expect(p.preparar).toHaveBeenCalledWith(expect.objectContaining({ comunicadoId: null }));
    expect(p.subirArchivo.mock.calls.map(([path]) => path)).toEqual(["p0", "p1"]);
    expect(p.guardar.mock.calls).toEqual([[ID, [{ path: "p0", nombre: "uno.pdf" }, { path: "p1", nombre: "dos.pdf" }]]]);
    expect(p.descartar).not.toHaveBeenCalled();
  });

  it("a file that does not upload: nothing is saved, it is named, and the uploaded ones are discarded", async () => {
    for (const falla of [async () => ({ error: "x" }), async () => Promise.reject(new Error("network"))]) {
      const p = pasos({ subirArchivo: vi.fn(async (path: string) => (path === "p1" ? falla() : { error: null })) });
      expect(await enviarComunicado(p, null, archivos, TEXTOS)).toEqual({
        ok: false,
        id: ID,
        error: "No pudimos subir «dos.pdf». No se publicó el comunicado. Volvé a intentar.",
      });
      expect(p.guardar).not.toHaveBeenCalled();
      expect(p.descartar.mock.calls).toEqual([[{ paths: ["p0", "p1"] }]]);
    }
  });

  it("a refusal or no answer: the error, the files discarded, and the id kept for the retry", async () => {
    const rechazado = pasos({ guardar: vi.fn(async () => ({ ok: false as const, error: "no", fieldErrors: { titulo: "x" } })) });
    expect(await enviarComunicado(rechazado, null, archivos, TEXTOS)).toEqual({ ok: false, id: ID, error: "no", fieldErrors: { titulo: "x" } });
    expect(rechazado.descartar).toHaveBeenCalledTimes(1);

    const mudo = pasos({ guardar: vi.fn(async () => Promise.reject(new Error("network"))), descartar: vi.fn(async () => Promise.reject(new Error("network"))) });
    expect(await enviarComunicado(mudo, ID, archivos, TEXTOS)).toEqual({ ok: false, id: ID, error: e.publicarSinRespuesta });
    expect(mudo.preparar).toHaveBeenCalledWith(expect.objectContaining({ comunicadoId: ID }));
  });

  it("no paths: nothing is uploaded or saved", async () => {
    const p = pasos({ preparar: vi.fn(async () => Promise.reject(new Error("network"))) });
    expect(await enviarComunicado(p, null, archivos, TEXTOS)).toEqual({ ok: false, id: null, error: e.prepararFallo });
    expect(p.subirArchivo).not.toHaveBeenCalled();
    expect(p.guardar).not.toHaveBeenCalled();
  });
});

describe("comunicadoError", () => {
  it("has a message of its own for every hint of the announcement functions", () => {
    const sql = ["20261230190000_comunicados_esquema", "20261231160000_comunicados_nombre_adjunto"].map((nombre) => readFileSync(`supabase/migrations/${nombre}.sql`, "utf8")).join("\n");
    const nuevos = ["titulo_requerido", "cuerpo_requerido", "audiencia_invalida", "destinatarios_requeridos", "destinatario_invalido", "limite_adjuntos", "nombre_adjunto_invalido", "archivo_inexistente", "comunicado_no_encontrado"];
    for (const hint of nuevos) {
      expect(sql, hint).toContain(`hint = '${hint}'`);

      expect(comunicadoError({ code: "55000", hint }, "otro"), hint).not.toBe("otro");
    }
  });

  it("role, a repeated id and anything else", () => {
    expect(comunicadoError({ code: "42501" }, "otro")).toBe(copy.cuentas.errors.noAutorizado);
    expect(comunicadoError({ code: "23505", hint: null }, "otro")).toBe(e.yaPublicado);
    expect(comunicadoError({ code: "XX000", hint: "toString" }, "otro")).toBe("otro");
  });
});

describe("leerTodo", () => {
  it("asks for page after page, and is null when one fails", async () => {
    const total = Array.from({ length: 1000 + 3 }, (_, i) => i);
    const consulta = vi.fn(async (desde: number, hasta: number) => ({ data: total.slice(desde, hasta + 1), error: null }));
    expect(await leerTodo(consulta)).toEqual(total);
    expect(consulta.mock.calls).toEqual([[0, 999], [1000, 1999]]);
    expect(await leerTodo<number>(async (desde) => (desde === 0 ? { data: total.slice(0, 1000), error: null } : { data: null, error: "x" }))).toBeNull();
  });
});

describe("routes and notifications", () => {
  it("the list and the detail are for any account; managing is Admin only", () => {
    for (const path of ["/comunicados", `/comunicados/${ID}`]) expect(clasificarRuta(path), path).toBe("autenticada");
    for (const path of ["/comunicados/gestion", "/comunicados/nuevo", `/comunicados/${ID}/editar`, `/comunicados/${ID}/lecturas`, "/comunicados/gestion/x"]) {
      expect(clasificarRuta(path), path).toBe("admin");
    }
    expect(clasificarRuta(`/comunicados/${ID}/otra`)).toBeNull();
  });

  it("both types lead to the announcement, or to the list without one", () => {
    for (const tipo of ["comunicado_nuevo", "comunicado_editado"] as const) {
      expect(destinoDe({ tipo, entidadId: ID })).toBe(`/comunicados/${ID}?aviso=1`);
      expect(destinoDe({ tipo, entidadId: null })).toBe("/comunicados");
    }
  });
});

describe("bundle check", () => {
  it("looks for the Admin's texts", () => {
    const { formulario, borrar, lecturas } = copyComunicadosAdmin;
    expect(COMUNICADOS_FORMULARIO).toEqual([formulario.editar, formulario.buscar, formulario.elegidas]);
    expect(COMUNICADOS_PROHIBIDOS.slice(COMUNICADOS_FORMULARIO.length)).toEqual([borrar.body.slice(0, 25), lecturas.faltan]);
  });
});
