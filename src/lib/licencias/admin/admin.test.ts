import { describe, expect, it } from "vitest";
import { copyLicencias } from "@/lib/copy/licencias";
import { copyLicenciasAdmin } from "@/lib/copy/licencias-admin";
import { LICENCIAS_PROHIBIDOS } from "../../../../scripts/bundle-mi-legajo.mjs";
import type { LicenciaEstado } from "../tipos";
import { licenciaAdminError } from "./errores";
import { barrerComprobantesAdmin } from "./limpieza";
import { accionesDe, etiquetaEstado, MAX_MOTIVO, textoCargada, validarMotivo } from "./vista";

const t = copyLicenciasAdmin;

describe("what an Admin can do with a leave", () => {
  const de = (estado: LicenciaEstado, propia = false, comprobantes = 0) =>
    Object.entries(accionesDe({ estado, propia, comprobantes })).flatMap(([accion, puede]) => (puede ? [accion] : []));

  it.each<[LicenciaEstado, string[]]>([
    ["pendiente", ["aprobar", "rechazar", "pedirComprobante", "adjuntar"]],
    ["comprobante_pedido", ["aprobar", "rechazar", "adjuntar"]],
    ["aprobada", ["adjuntar"]],
    ["rechazada", []],
    ["cancelada", []],
  ])("%s", (estado, acciones) => {
    expect(de(estado)).toEqual(acciones);
    // Never on their own, and no proof past the fifth.
    expect(de(estado, true)).toEqual([]);
    expect(de(estado, false, 5)).toEqual(acciones.filter((accion) => accion !== "adjuntar"));
  });
});

describe("texts", () => {
  it("the state a proof is awaited in has the Admin's words; the rest are shared", () => {
    expect(etiquetaEstado("comprobante_pedido")).toBe("Esperando comprobante");
    expect(etiquetaEstado("pendiente")).toBe(copyLicencias.estados.pendiente);
  });

  it("the reason is required, trimmed and limited", () => {
    expect(validarMotivo("  \n ")).toEqual({ ok: false, error: "Escribí el motivo." });
    expect(validarMotivo("  Falta  ")).toEqual({ ok: true, motivo: "Falta" });
    expect(validarMotivo("x".repeat(MAX_MOTIVO)).ok).toBe(true);
    expect(validarMotivo("x".repeat(MAX_MOTIVO + 1))).toEqual({ ok: false, error: "El motivo puede tener hasta 500 caracteres." });
  });

  it("after entering a leave, says how many files failed", () => {
    expect(textoCargada(0)).toBe(t.exito.cargada);
    expect(textoCargada(1)).toBe(t.exito.cargadaSinUno);
    expect(textoCargada(2)).toContain("2 comprobantes");
  });

  it("refusals written for an Admin, and the shared ones", () => {
    expect(licenciaAdminError({ hint: "licencia_propia" }, "x")).toBe("No podés resolver tu propio pedido.");
    expect(licenciaAdminError({ hint: "licencia_superpuesta" }, "x")).toBe(t.errors.superpuesta);
    expect(licenciaAdminError({ hint: "motivo_requerido" }, "x")).toBe("Escribí el motivo.");
    expect(licenciaAdminError({ hint: "estado_invalido" }, "x")).toBe(copyLicencias.errors.estadoInvalido);
    expect(licenciaAdminError({ hint: "toString" }, "x")).toBe("x");
  });

  it("the bundle check looks for the Admin's leave texts", () => {
    expect(LICENCIAS_PROHIBIDOS).toEqual([t.esperandoComprobante, t.comprobanteDialogo.title, t.legajo.vacio]);
  });
});

describe("the Admin's sweep", () => {
  const AHORA = new Date("2026-12-24T12:00:00Z");
  const hace = (minutos: number) => new Date(AHORA.getTime() - minutos * 60_000).toISOString();

  function cliente({ listar = null as unknown, borrar = null as unknown } = {}) {
    const pedidos: { carpeta?: string; borrados?: string[] } = {};
    const bucket = {
      list: async (carpeta: string) => {
        pedidos.carpeta = carpeta;
        const entradas = [
          { id: "1", name: "registrado.pdf", created_at: hace(60) },
          { id: "2", name: "viejo.pdf", created_at: hace(16) },
          { id: "3", name: "reciente.pdf", created_at: hace(14) },
        ];
        return listar ? { data: null, error: listar } : { data: entradas, error: null };
      },
      remove: async (paths: string[]) => {
        pedidos.borrados = paths;
        return borrar ? { data: null, error: borrar } : { data: paths, error: null };
      },
    };
    const from = () => ({ select: () => ({ eq: async () => ({ data: [{ archivo_path: "ana/lic/registrado.pdf" }], error: null }) }) });
    return { client: { from, storage: { from: () => bucket } } as unknown as Parameters<typeof barrerComprobantesAdmin>[0], pedidos };
  }
  const LICENCIA = { empleadoId: "ana", licenciaId: "lic" };

  it("asks to remove only this leave's unregistered files older than 15 minutes", async () => {
    const { client, pedidos } = cliente();
    expect(await barrerComprobantesAdmin(client, LICENCIA, AHORA)).toEqual({ ok: true, eliminados: 1 });
    expect(pedidos).toEqual({ carpeta: "ana/lic", borrados: ["ana/lic/viejo.pdf"] });
  });

  it("reports a failure, and removes nothing when the list fails", async () => {
    const sinLista = cliente({ listar: { message: "x" } });
    expect(await barrerComprobantesAdmin(sinLista.client, LICENCIA, AHORA)).toEqual({ ok: false });
    expect(sinLista.pedidos.borrados).toBeUndefined();
    expect(await barrerComprobantesAdmin(cliente({ borrar: { message: "x" } }).client, LICENCIA, AHORA)).toEqual({ ok: false });
  });
});
