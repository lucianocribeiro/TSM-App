import { describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/copy/es-AR";
import { copyLicencias } from "@/lib/copy/licencias";
import { licenciaError } from "./errores";
import { buildComprobantePath, parseComprobantePath } from "./paths";
import { subirComprobante, subirComprobantes, type SubidaPasos } from "./subida";
import { estaAbierta } from "./tipos";
import { validarArchivo, validarArchivos, validarPedido } from "./validacion";
import { diasCorridos, textoComprobantes, textoDias, textoPedida, textoRango } from "./vista";

const e = copyLicencias.errors;
const YO = "11111111-1111-4111-8111-111111111111";
const LICENCIA = "22222222-2222-4222-8222-222222222222";
const ARCHIVO = "33333333-3333-4333-8333-333333333333";
const PEDIDO = { tipo: "salud", desde: "2027-01-04", hasta: "2027-01-05", nota: "" };
const PDF = { name: "certificado.pdf", type: "application/pdf", size: 100 };

describe("request", () => {
  it("takes past, future and one-day dates, and trims the note", () => {
    expect(validarPedido({ ...PEDIDO, desde: "2001-02-03", hasta: "2001-02-03", nota: "  Turno  " })).toEqual({
      ok: true,
      data: { tipo: "salud", desde: "2001-02-03", hasta: "2001-02-03", nota: "Turno" },
    });
    expect(validarPedido(PEDIDO).ok).toBe(true);
    expect(validarPedido({ ...PEDIDO, nota: "x".repeat(500) }).ok).toBe(true);
  });

  it.each([
    [{ tipo: "" }, { tipo: e.tipoRequerido }],
    [{ tipo: "otra" }, { tipo: e.tipoRequerido }],
    [{ desde: "" }, { desde: e.desdeRequerida }],
    [{ hasta: "2027-02-30" }, { hasta: e.hastaRequerida }],
    [{ hasta: "infinity" }, { hasta: e.hastaRequerida }],
    [{ hasta: "2027-01-03" }, { hasta: e.fechasInvalidas }],
    [{ nota: "x".repeat(501) }, { nota: e.notaLarga }],
  ])("refuses %j", (cambio, errores) => {
    expect(validarPedido({ ...PEDIDO, ...cambio })).toEqual({ ok: false, errores });
  });
});

describe("files", () => {
  const v = copy.documentos.validation;
  it.each([
    [PDF, null],
    [{ ...PDF, name: "foto.JPEG", type: "image/jpeg" }, null],
    [{ ...PDF, size: 10 * 1024 * 1024 }, null],
    [{ ...PDF, size: 10 * 1024 * 1024 + 1 }, v.fileTooLarge],
    [{ ...PDF, size: 0 }, v.fileEmpty],
    [{ ...PDF, name: "a.txt", type: "text/plain" }, v.fileTypeNotAllowed],
    [{ ...PDF, name: "a.png" }, v.fileTypeMismatch],
    [{ ...PDF, name: "sin-extension" }, v.fileTypeMismatch],
  ])("%j: %s", (archivo, error) => {
    const resultado = validarArchivo(archivo);
    expect(resultado.ok ? null : resultado.error).toBe(error);
  });

  it("up to 5, and names the wrong one", () => {
    expect(validarArchivos(Array(5).fill(PDF))).toBeNull();
    expect(validarArchivos(Array(6).fill(PDF))).toBe(e.demasiadosArchivos);
    expect(validarArchivos([PDF, { ...PDF, name: "vacio.pdf", size: 0 }])).toBe(`vacio.pdf: ${v.fileEmpty}`);
  });

  it("paths: owner first, then the leave", () => {
    const path = `${YO}/${LICENCIA}/${ARCHIVO}.jpg`;
    expect(buildComprobantePath({ empleadoId: YO, licenciaId: LICENCIA, fileId: ARCHIVO, mimeType: "image/jpeg" })).toBe(path);
    expect(parseComprobantePath(path)).toEqual({ empleadoId: YO, licenciaId: LICENCIA, archivo: `${ARCHIVO}.jpg`, mimeType: "image/jpeg" });
    for (const malo of ["", `${YO}/${ARCHIVO}.pdf`, `${path}/x`, `${YO}/../${ARCHIVO}.pdf`, `${YO}/${LICENCIA}/${ARCHIVO}.jpeg`, `${YO}/${LICENCIA}/a.pdf`]) {
      expect(parseComprobantePath(malo), malo).toBeNull();
    }
  });
});

describe("refusals", () => {
  it("each hint of the leave functions has its own message", () => {
    const hints = [
      "fechas_invalidas",
      "licencia_superpuesta",
      "limite_comprobantes",
      "licencia_propia",
      "motivo_requerido",
      "empleado_invalido",
      "estado_invalido",
      "licencia_no_encontrada",
      "licencia_inmutable",
      "archivo_inexistente",
    ];
    const mensajes = hints.map((hint) => licenciaError({ code: "55000", hint }, "x"));
    expect(new Set(mensajes).size).toBe(hints.length);
    expect(mensajes).not.toContain("x");
    expect(licenciaError({ hint: "licencia_superpuesta" }, "x")).toBe("Ya tenés una licencia pendiente o aprobada en esas fechas.");
    expect(licenciaError({ code: "42501", hint: null }, "x")).toBe(copy.cuentas.errors.noAutorizado);
    expect(licenciaError({ code: "XX000", hint: "toString" }, "x")).toBe("x");
  });
});

describe("texts", () => {
  it("counts calendar days with both ends, across months and leap years", () => {
    expect(diasCorridos("2027-01-04", "2027-01-04")).toBe(1);
    expect(diasCorridos("2028-02-28", "2028-03-01")).toBe(3);
    expect(textoDias("2027-01-04", "2027-01-04")).toBe("1 día");
    expect(textoDias("2027-01-04", "2027-01-17")).toBe("14 días");
    expect(textoRango("2027-01-04", "2027-01-17")).toBe("04/01/2027 – 17/01/2027");
  });

  it("proofs and the outcome of a request", () => {
    expect([0, 1, 2].map(textoComprobantes)).toEqual(["Sin comprobantes", "1 comprobante", "2 comprobantes"]);
    expect(textoPedida(0)).toBe(copyLicencias.exito.pedida);
    expect(textoPedida(1)).toBe("La licencia se pidió, pero no pudimos subir 1 comprobante. Podés adjuntarlo desde el detalle.");
    expect(textoPedida(2)).toBe("La licencia se pidió, pero no pudimos subir 2 comprobantes. Podés adjuntarlos desde el detalle.");
  });

  it("only an open leave takes proofs and can be cancelled", () => {
    expect((["pendiente", "comprobante_pedido", "aprobada", "rechazada", "cancelada"] as const).filter(estaAbierta)).toEqual(["pendiente", "comprobante_pedido"]);
  });
});

describe("browser upload", () => {
  function pasos(cambios: Partial<SubidaPasos<typeof PDF>> = {}) {
    return {
      preparar: vi.fn(async () => ({ ok: true as const, data: { path: "p" } })),
      subirArchivo: vi.fn(async () => ({ error: null })),
      registrar: vi.fn(async () => ({ ok: true as const })),
      descartar: vi.fn(async () => ({ ok: true as const })),
      ...cambios,
    };
  }
  const falla = async () => ({ ok: false as const, error: "no" });
  const lanza = async () => {
    throw new Error("network");
  };

  it("prepares, uploads and registers", async () => {
    const p = pasos();
    expect(await subirComprobante(p, LICENCIA, PDF)).toBeNull();
    expect(p.preparar).toHaveBeenCalledWith({ licenciaId: LICENCIA, fileName: PDF.name, mimeType: PDF.type, sizeBytes: PDF.size });
    expect(p.registrar).toHaveBeenCalledWith({ licenciaId: LICENCIA, path: "p" });
    expect(p.descartar).not.toHaveBeenCalled();
  });

  it("never reports a success that did not happen, and discards what was stored", async () => {
    expect(await subirComprobante(pasos({ preparar: falla }), LICENCIA, PDF)).toBe("no");
    expect(await subirComprobante(pasos({ preparar: lanza }), LICENCIA, PDF)).toBe(e.subirFallo);
    expect(await subirComprobante(pasos({ subirArchivo: async () => ({ error: "x" }) }), LICENCIA, PDF)).toBe(e.subirFallo);
    const rechazada = pasos({ registrar: falla });
    expect(await subirComprobante(rechazada, LICENCIA, PDF)).toBe("no");
    expect(rechazada.descartar).toHaveBeenCalledWith({ path: "p" });
    // No answer: it may have been recorded.
    expect(await subirComprobante(pasos({ registrar: lanza }), LICENCIA, PDF)).toBe(e.limpiezaFallo);
    expect(await subirComprobante(pasos({ registrar: falla, descartar: lanza }), LICENCIA, PDF)).toBe(e.limpiezaFallo);
  });

  it("counts the files that failed and goes on with the rest", async () => {
    const registrar = vi.fn(async () => ({ ok: true }) as const).mockImplementationOnce(falla as never);
    expect(await subirComprobantes(pasos({ registrar }), LICENCIA, [PDF, PDF, PDF])).toBe(1);
    expect(registrar).toHaveBeenCalledTimes(3);
    expect(await subirComprobantes(pasos(), LICENCIA, [])).toBe(0);
  });
});
