import { describe, expect, it, vi } from "vitest";
import { degrees, PDFDocument, rgb, StandardFonts } from "@cantoo/pdf-lib";

vi.mock("server-only", () => ({}));

const {
  DISTANCIA_MAX_LINEA_PT,
  dnisDePagina,
  extraerTextoPdf,
  MAX_LUGARES_FIRMA,
  MAX_PAGINAS_DNI,
  patronDni,
  resultadoDniDePaginas,
  ubicarLugaresFirma,
  verificarDniEnPdf,
} = await import("./pdf-texto");

// Invented values only: no real DNI, CUIL or name.
const DNI = "12345678";
const DNI_7 = "7654321";

// A PDF whose pages carry the given lines (an empty list leaves a page blank).
async function pdfConTexto(paginas: string[][]): Promise<Uint8Array> {
  const documento = await PDFDocument.create();
  const font = await documento.embedFont(StandardFonts.Helvetica);
  for (const lineas of paginas) {
    const pagina = documento.addPage([595, 842]);
    lineas.forEach((linea, i) => pagina.drawText(linea, { x: 50, y: 780 - i * 20, size: 11, font }));
  }
  return documento.save();
}

async function pdfSinTexto(): Promise<Uint8Array> {
  const documento = await PDFDocument.create();
  documento.addPage([595, 842]).drawRectangle({ x: 50, y: 50, width: 200, height: 100, color: rgb(0.2, 0.2, 0.2) });
  return documento.save();
}

const recibo = (linea: string) => pdfConTexto([["RECIBO DE HABERES - EMPRESA DE PRUEBA", "Empleado: Persona Inventada", linea]]);

describe("verificarDniEnPdf: found", () => {
  it.each([
    ["plain", `DNI ${DNI}`],
    ["with dots", "DNI 12.345.678"],
    ["with spaces", "DNI 12 345 678"],
    ["inside a CUIL with hyphens", "CUIL 20-12345678-3"],
    ["at the start of the line", `${DNI} legajo 9`],
  ])("%s", async (_caso, linea) => {
    expect(await verificarDniEnPdf(await recibo(linea), DNI)).toEqual({ estado: "encontrado" });
  });

  it("a 7-digit DNI, plain and with dots", async () => {
    expect(await verificarDniEnPdf(await recibo(`DNI ${DNI_7}`), DNI_7)).toEqual({ estado: "encontrado" });
    expect(await verificarDniEnPdf(await recibo("DNI 7.654.321"), DNI_7)).toEqual({ estado: "encontrado" });
  });

  it("on page 2 of 3", async () => {
    const pdf = await pdfConTexto([["Hoja 1 de 3"], ["Hoja 2 de 3", `DNI ${DNI}`], ["Hoja 3 de 3"]]);
    expect(await verificarDniEnPdf(pdf, DNI)).toEqual({ estado: "encontrado" });
  });

  it("trims the stored DNI", async () => {
    expect(await verificarDniEnPdf(await recibo(`DNI ${DNI}`), ` ${DNI} `)).toEqual({ estado: "encontrado" });
  });
});

describe("verificarDniEnPdf: not found", () => {
  it.each([
    ["digits embedded after another digit", "Cuenta 112345678"],
    ["digits embedded before another digit", "Cuenta 123456789"],
    ["dotted, followed by a digit", "Ref 12.345.6789"],
    ["two separators between digits", "DNI 12..345.678"],
    ["a hyphen inside the number", "DNI 12-345-678"],
  ])("%s", async (_caso, linea) => {
    expect(await verificarDniEnPdf(await recibo(linea), DNI)).toEqual({ estado: "no_encontrado" });
  });

  it("does not join digits across two pages", async () => {
    const pdf = await pdfConTexto([["Total 1234"], ["5678 pesos"]]);
    expect(await verificarDniEnPdf(pdf, DNI)).toEqual({ estado: "no_encontrado" });
  });
});

// CR-8 (D3): every page is read; a labelled DNI that is not the account's,
// on any page, is a mismatch with its page numbers.
describe("DNI on every page (CR-8)", () => {
  const patron = patronDni(DNI)!;

  it("finds the labelled DNIs of a page: DNI, D.N.I., Documento and CUIL; never an unlabelled number", () => {
    expect(dnisDePagina("DNI 87654321")).toEqual(["87654321"]);
    expect(dnisDePagina("D.N.I.: 23.456.789")).toEqual(["23456789"]);
    expect(dnisDePagina("Documento Nro. 7.654.321")).toEqual(["7654321"]);
    expect(dnisDePagina("C.U.I.L. 27-07654321-4")).toEqual(["7654321"]);
    expect(dnisDePagina("CUIL 20 12345678 3")).toEqual(["12345678"]);
    // The employer's CUIT, amounts, dates and account numbers are not DNIs.
    expect(dnisDePagina("CUIT 30-71234567-8 Total 1.234.567,89 Fecha 01/11/2026 Cuenta 87654321")).toEqual([]);
    expect(dnisDePagina("DNI 12..345.678")).toEqual([]);
  });

  it("matching DNI on every page: found", () => {
    expect(resultadoDniDePaginas([`Hoja 1 DNI ${DNI}`, "Hoja 2 CUIL 20-12345678-3", "Hoja 3 sin datos"], patron, DNI)).toEqual({ estado: "encontrado" });
  });

  it("a different DNI on page 2: dni_distinto with that page (no DNI value)", () => {
    expect(resultadoDniDePaginas([`DNI ${DNI}`, "DNI 87654321"], patron, DNI)).toEqual({ estado: "dni_distinto", paginas: [2] });
    expect(resultadoDniDePaginas(["DNI 23456789", `DNI ${DNI}`, "CUIL 20-87654321-3"], patron, DNI)).toEqual({
      estado: "dni_distinto",
      paginas: [1, 3],
    });
  });

  it("no DNI found at all: no_encontrado, as before", () => {
    expect(resultadoDniDePaginas(["Recibo de haberes", "Total 1.234.567,89"], patron, DNI)).toEqual({ estado: "no_encontrado" });
  });

  it("leading zeros of a 7-digit DNI inside a CUIL still match", () => {
    expect(resultadoDniDePaginas(["CUIL 20-07654321-3", `DNI ${DNI_7}`], patronDni(DNI_7)!, DNI_7)).toEqual({ estado: "encontrado" });
  });

  it("reads a real PDF: page 1 matches, page 2 has another DNI", async () => {
    const pdf = await pdfConTexto([["RECIBO DE HABERES", `DNI ${DNI}`], ["RECIBO DE HABERES", "DNI 87654321"]]);
    expect(await verificarDniEnPdf(pdf, DNI)).toEqual({ estado: "dni_distinto", paginas: [2] });
    expect(await verificarDniEnPdf(await recibo("DNI 87654321"), DNI)).toEqual({ estado: "dni_distinto", paginas: [1] });
  });
});

describe("verificarDniEnPdf: sin_dni", () => {
  it.each([
    ["null", null],
    ["empty", ""],
    ["blank", "   "],
    ["too short", "123456"],
    ["too long", "123456789"],
    ["not digits", "12.345.678"],
  ])("%s, without reading the file", async (_caso, dni) => {
    // Not a PDF: proves the file is not parsed.
    expect(await verificarDniEnPdf(new Uint8Array([1, 2, 3]), dni)).toEqual({ estado: "sin_dni" });
  });
});

describe("verificarDniEnPdf: no_verificable", () => {
  it("sin_texto for a PDF with only a drawn rectangle", async () => {
    expect(await verificarDniEnPdf(await pdfSinTexto(), DNI)).toEqual({ estado: "no_verificable", motivo: "sin_texto" });
  });

  it("sin_texto for blank pages", async () => {
    expect(await verificarDniEnPdf(await pdfConTexto([[], []]), DNI)).toEqual({ estado: "no_verificable", motivo: "sin_texto" });
  });

  it("ilegible for random bytes", async () => {
    const bytes = new Uint8Array(4096).map((_, i) => (i * 7919 + 13) % 256);
    expect(await verificarDniEnPdf(bytes, DNI)).toEqual({ estado: "no_verificable", motivo: "ilegible" });
  });

  it("ilegible for a truncated PDF", async () => {
    const pdf = await recibo(`DNI ${DNI}`);
    expect(await verificarDniEnPdf(pdf.slice(0, 40), DNI)).toEqual({ estado: "no_verificable", motivo: "ilegible" });
  });

  it("ilegible for an encrypted PDF", async () => {
    const documento = await PDFDocument.create();
    documento.addPage().drawText(`DNI ${DNI}`);
    documento.encrypt({ userPassword: "clave-de-prueba", ownerPassword: "otra-clave-de-prueba" });
    expect(await verificarDniEnPdf(await documento.save(), DNI)).toEqual({ estado: "no_verificable", motivo: "ilegible" });
  });

  it(`demasiado_grande for ${MAX_PAGINAS_DNI + 1} pages, and ${MAX_PAGINAS_DNI} pages are read`, async () => {
    const paginas = (n: number) => Array.from({ length: n }, (_, i) => [`Hoja ${i + 1}`, `DNI ${DNI}`]);
    expect(await verificarDniEnPdf(await pdfConTexto(paginas(MAX_PAGINAS_DNI + 1)), DNI)).toEqual({
      estado: "no_verificable",
      motivo: "demasiado_grande",
    });
    expect(await verificarDniEnPdf(await pdfConTexto(paginas(MAX_PAGINAS_DNI)), DNI)).toEqual({ estado: "encontrado" });
  });
});

describe("extraerTextoPdf", () => {
  it("returns the text of each page and leaves the input untouched", async () => {
    const pdf = await pdfConTexto([["Primera hoja"], ["Segunda hoja, con ñ y acentos: áéíóú"]]);
    const copia = pdf.slice();
    const texto = await extraerTextoPdf(pdf);
    expect(texto.ok).toBe(true);
    if (!texto.ok) return;
    expect(texto.paginas).toHaveLength(2);
    expect(texto.paginas[0]).toContain("Primera hoja");
    expect(texto.paginas[1]).toContain("Segunda hoja, con ñ y acentos: áéíóú");
    expect(pdf).toEqual(copia);
  });
});

describe("patronDni", () => {
  it("allows one optional dot or whitespace between digits, and no digit around", () => {
    const patron = patronDni(DNI)!;
    for (const texto of ["12345678", "12.345.678", "12 345 678", "1 2 3 4 5 6 7 8", "20-12345678-3", "x12345678x"]) {
      expect(patron.test(texto), texto).toBe(true);
    }
    for (const texto of ["112345678", "123456789", "1234567", "12-345-678", "12. 345.678"]) {
      expect(patron.test(texto), texto).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Signature spots (CR-6)
// ---------------------------------------------------------------------------
type Texto = { texto: string; x: number; y: number; size?: number };

// Pages of 595 x 842 with text at the given places (one text item each).
async function pdfUbicado(paginas: Texto[][], giro = 0): Promise<Uint8Array> {
  const documento = await PDFDocument.create();
  const font = await documento.embedFont(StandardFonts.Helvetica);
  for (const textos of paginas) {
    const pagina = documento.addPage([595, 842]);
    if (giro) pagina.setRotation(degrees(giro));
    for (const t of textos) pagina.drawText(t.texto, { x: t.x, y: t.y, size: t.size ?? 10, font });
  }
  return documento.save();
}

// A dashed text line and the label under it, 14 pt apart.
const lugar = (x: number, y: number, etiqueta = "Firma Empleado"): Texto[] => [
  { texto: "------------------------------", x, y: y + 14 },
  { texto: etiqueta, x: x + 20, y },
];

async function lugares(pdf: Uint8Array) {
  const resultado = await ubicarLugaresFirma(pdf);
  if (resultado.estado !== "encontrado") throw new Error(`no spots: ${JSON.stringify(resultado)}`);
  return resultado.lugares;
}

describe("ubicarLugaresFirma", () => {
  it("finds the label under a dashed text line, with both positions", async () => {
    const [l, ...resto] = await lugares(await pdfUbicado([[{ texto: "RECIBO DE HABERES", x: 50, y: 780 }, ...lugar(300, 100)]]));
    expect(resto).toEqual([]);
    expect(l.pagina).toBe(1);
    expect(l.etiqueta.x).toBeCloseTo(320, 0);
    expect(l.etiqueta.y).toBeCloseTo(100, 0);
    expect(l.etiqueta.ancho).toBeGreaterThan(50);
    expect(l.etiqueta.alto).toBeCloseTo(10, 0);
    expect(l.linea).not.toBeNull();
    expect(l.linea!.x).toBeCloseTo(300, 0);
    expect(l.linea!.y).toBeCloseTo(114, 0);
    expect(l.linea!.ancho).toBeGreaterThan(l.etiqueta.ancho);
  });

  it.each(["FIRMA DEL EMPLEADO", "firma del empleado", "Firma Empléado", "Firma  del   Empleado", "Lugar y fecha Firma Empleado"])(
    "accepts the variant %j",
    async (etiqueta) => {
      expect(await lugares(await pdfUbicado([lugar(300, 100, etiqueta)]))).toHaveLength(1);
    },
  );

  it("accepts the label split into two text items on one line, and places it over both", async () => {
    const pdf = await pdfUbicado([[{ texto: "Firma", x: 300, y: 100 }, { texto: "Empleado", x: 330, y: 100 }]]);
    const [l] = await lugares(pdf);
    expect(l.etiqueta.x).toBeCloseTo(300, 0);
    expect(l.etiqueta.x + l.etiqueta.ancho).toBeGreaterThan(360);
  });

  it.each([
    ["the words on two lines", [{ texto: "Firma", x: 300, y: 112 }, { texto: "Empleado", x: 300, y: 100 }]],
    ["the words far apart on one line", [{ texto: "Firma", x: 100, y: 100 }, { texto: "Empleado", x: 400, y: 100 }]],
    ["another word", [{ texto: "Firma Empleador", x: 300, y: 100 }]],
    ["no label", [{ texto: "RECIBO DE HABERES", x: 50, y: 780 }]],
  ])("no_encontrado with %s", async (_caso, textos) => {
    expect(await ubicarLugaresFirma(await pdfUbicado([textos]))).toEqual({ estado: "no_encontrado" });
  });

  it("orders spots by page, top to bottom, then left to right", async () => {
    const pdf = await pdfUbicado([
      [...lugar(320, 100), ...lugar(40, 100), ...lugar(40, 500)],
      [...lugar(40, 300)],
    ]);
    const orden = (await lugares(pdf)).map((l) => [l.pagina, Math.round(l.etiqueta.x), Math.round(l.etiqueta.y)]);
    expect(orden).toEqual([
      [1, 60, 500],
      [1, 60, 100],
      [1, 340, 100],
      [2, 60, 300],
    ]);
  });

  it("gives linea null without a dotted text line, or with one too far or beside the label", async () => {
    const sinLinea = await lugares(await pdfUbicado([[{ texto: "Firma Empleado", x: 300, y: 100 }]]));
    expect(sinLinea[0].linea).toBeNull();
    const lejos = await pdfUbicado([[{ texto: "..............", x: 300, y: 100 + DISTANCIA_MAX_LINEA_PT + 4 }, { texto: "Firma Empleado", x: 300, y: 100 }]]);
    expect((await lugares(lejos))[0].linea).toBeNull();
    const alLado = await pdfUbicado([[{ texto: "..............", x: 50, y: 114 }, { texto: "Firma Empleado", x: 300, y: 100 }]]);
    expect((await lugares(alLado))[0].linea).toBeNull();
    // Too few dots, or other characters, are not a line.
    const corta = await pdfUbicado([[{ texto: "....", x: 300, y: 114 }, { texto: "Firma Empleado", x: 300, y: 100 }]]);
    expect((await lugares(corta))[0].linea).toBeNull();
    const texto = await pdfUbicado([[{ texto: "Total ......... 100", x: 300, y: 114 }, { texto: "Firma Empleado", x: 300, y: 100 }]]);
    expect((await lugares(texto))[0].linea).toBeNull();
  });

  it("takes the nearest dotted line above, within the distance", async () => {
    const pdf = await pdfUbicado([
      [
        { texto: "______________________", x: 300, y: 100 + DISTANCIA_MAX_LINEA_PT - 2 },
        { texto: "......................", x: 300, y: 112 },
        { texto: "Firma Empleado", x: 310, y: 100 },
      ],
    ]);
    expect((await lugares(pdf))[0].linea!.y).toBeCloseTo(112, 0);
  });

  it(`caps at ${MAX_LUGARES_FIRMA} spots: 11 labels give the first 10`, async () => {
    const textos = Array.from({ length: 11 }, (_, i) => lugar(60, 780 - i * 60)).flat();
    const encontrados = await lugares(await pdfUbicado([textos]));
    expect(encontrados).toHaveLength(MAX_LUGARES_FIRMA);
    expect(Math.round(encontrados.at(-1)!.etiqueta.y)).toBe(780 - 9 * 60);
  });

  it("works on a rotated page, in displayed coordinates", async () => {
    // Text drawn upright on a page turned 90 degrees reads sideways: it is not a spot.
    expect(await ubicarLugaresFirma(await pdfUbicado([lugar(300, 100)], 90))).toEqual({ estado: "no_encontrado" });
  });

  it("no_verificable for a scanned-style PDF, an unreadable file and too many pages", async () => {
    expect(await ubicarLugaresFirma(await pdfSinTexto())).toEqual({ estado: "no_verificable", motivo: "sin_texto" });
    expect(await ubicarLugaresFirma(new Uint8Array([1, 2, 3]))).toEqual({ estado: "no_verificable", motivo: "ilegible" });
    const muchas = Array.from({ length: MAX_PAGINAS_DNI + 1 }, () => lugar(300, 100));
    expect(await ubicarLugaresFirma(await pdfUbicado(muchas))).toEqual({ estado: "no_verificable", motivo: "demasiado_grande" });
  });
});
