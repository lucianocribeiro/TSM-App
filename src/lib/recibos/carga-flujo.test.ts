import { describe, expect, it } from "vitest";
import { MOTIVOS_DNI, pasoSiguiente, responder, type Paso } from "./carga-flujo";

describe("pasoSiguiente", () => {
  it("maps each registration outcome to the next step", () => {
    expect(pasoSiguiente({ estado: "registrado", reciboId: "r", lugarFirma: "encontrado", lugares: 2 })).toEqual({
      tipo: "listo",
      reciboId: "r",
      avisoLugarFirma: false,
    });
    expect(pasoSiguiente({ estado: "confirmar_dni", motivo: "dni_no_encontrado" })).toEqual({ tipo: "dialogo_dni", motivo: "dni_no_encontrado" });
    expect(pasoSiguiente({ estado: "confirmar_dni", motivo: "no_verificable", detalle: "sin_texto" })).toEqual({
      tipo: "dialogo_dni",
      motivo: "no_verificable",
      detalle: "sin_texto",
    });
    expect(pasoSiguiente({ estado: "confirmar_reemplazo", firmado: true })).toEqual({ tipo: "dialogo_reemplazo", firmado: true });
  });
});

describe("pasoSiguiente: another DNI on some page (CR-8)", () => {
  it("keeps the page numbers for the warning; the confirmation is the same motivo", () => {
    const paso = pasoSiguiente({ estado: "confirmar_dni", motivo: "dni_no_encontrado", paginas: [2] });
    expect(paso).toEqual({ tipo: "dialogo_dni", motivo: "dni_no_encontrado", paginas: [2] });
    expect(responder({}, paso, true)).toEqual({ confirmarDni: "dni_no_encontrado" });
    expect(responder({}, paso, false)).toBe("descartar");
    // An empty list is no page warning.
    expect(pasoSiguiente({ estado: "confirmar_dni", motivo: "dni_no_encontrado", paginas: [] })).toEqual({ tipo: "dialogo_dni", motivo: "dni_no_encontrado" });
  });
});

describe("pasoSiguiente: the signature spot notice (CR-6)", () => {
  it("asks for the notice when the spot was not found or the text could not be read", () => {
    expect(pasoSiguiente({ estado: "registrado", reciboId: "r", lugarFirma: "no_encontrado" })).toEqual({ tipo: "listo", reciboId: "r", avisoLugarFirma: true });
    expect(pasoSiguiente({ estado: "registrado", reciboId: "r", lugarFirma: "no_verificable" })).toEqual({ tipo: "listo", reciboId: "r", avisoLugarFirma: true });
  });
});

describe("responder", () => {
  const dni: Paso = { tipo: "dialogo_dni", motivo: "sin_dni" };
  const reemplazo: Paso = { tipo: "dialogo_reemplazo", firmado: false };

  it("Aceptar confirms the DNI motivo shown, and only that one", () => {
    expect(responder({}, dni, true)).toEqual({ confirmarDni: "sin_dni" });
  });

  it("Reemplazar keeps the earlier DNI answer: the DNI comes first, then the replacement", () => {
    const tras = responder({}, dni, true);
    expect(tras).not.toBe("descartar");
    expect(responder(tras as Exclude<typeof tras, "descartar">, reemplazo, true)).toEqual({ confirmarDni: "sin_dni", confirmarReemplazo: true });
  });

  it("Rechazar and Cancelar discard the uploaded file", () => {
    expect(responder({}, dni, false)).toBe("descartar");
    expect(responder({ confirmarDni: "sin_dni" }, reemplazo, false)).toBe("descartar");
  });

  it("a finished step changes nothing", () => {
    expect(responder({ confirmarReemplazo: true }, { tipo: "listo", reciboId: "r", avisoLugarFirma: false }, true)).toEqual({ confirmarReemplazo: true });
  });

  it("the motivos are the database override reasons", () => {
    expect(MOTIVOS_DNI).toEqual(["dni_no_encontrado", "no_verificable", "sin_dni"]);
  });
});
