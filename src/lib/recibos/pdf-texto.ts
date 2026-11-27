import "server-only";
import { extractText, getResolvedPDFJS } from "unpdf";

// Text reads of a receipt with unpdf (pdf.js built for serverless: no
// worker file, no canvas, no filesystem): the DNI check of an upload (PRD
// Fase 2 RF-08, F2-07) and the "Firma Empleado" spots the signature goes on
// (RF-17, CR-6). Both share the same page and time limits.
//
// Never log the file content or the DNI: results carry state codes and
// positions only.

export const MAX_PAGINAS_DNI = 20;
export const TIEMPO_MAXIMO_DNI_MS = 5_000;

// CR-8: every page is read. dni_distinto: at least one page shows a DNI
// that is not the account's (paginas: those page numbers, from 1, and never
// the DNI values).
export type ResultadoDni =
  | { estado: "encontrado" }
  | { estado: "no_encontrado" }
  | { estado: "dni_distinto"; paginas: number[] }
  | { estado: "no_verificable"; motivo: "sin_texto" | "ilegible" | "demasiado_grande" | "tiempo_agotado" }
  | { estado: "sin_dni" };

// The stored DNI (digits only, 7 or 8) as a pattern: an optional single "."
// or whitespace between consecutive digits, and no digit right before or
// after the match. So 12.345.678, 12345678, 12 345 678 and the DNI inside a
// CUIL 20-12345678-3 match; 112345678 and 123456789 do not. Anything else
// (null, empty, wrong length) is not a usable DNI: null.
export function patronDni(dni: string | null): RegExp | null {
  const digitos = dni?.trim() ?? "";
  if (!/^\d{7,8}$/.test(digitos)) return null;
  return new RegExp(`(?<!\\d)${digitos.split("").join("[.\\s]?")}(?!\\d)`, "u");
}

// A DNI printed as such on a page (CR-8): a "DNI", "D.N.I.", "Documento" or
// "CUIL" label, then within a few non-digit characters (": ", " Nro. ") the
// number: a CUIL (2 digits, the DNI, 1 digit, with optional "-" or spaces)
// or a DNI (7 or 8 digits, with optional single "." or spaces between
// groups). Unlabelled numbers (amounts, the employer's CUIT, dates) are not
// DNIs here, so they never count as a different DNI.
const DNI_ROTULADO =
  /(?<![\p{L}\d])(?:d\.?\s?n\.?\s?i\.?|documento|c\.?\s?u\.?\s?i\.?\s?l\.?)(?!\p{L})[^\d]{0,15}?(\d{2}[-\s]?\d{7,8}[-\s]?\d|\d{1,2}[.\s]?\d{3}[.\s]?\d{3})(?!\d)/giu;

// The DNI digits of a labelled number, without leading zeros (a CUIL keeps
// its middle part), or null when it is not one.
function digitosDni(numero: string): string | null {
  const digitos = numero.replace(/\D/gu, "");
  const dni = digitos.length === 11 ? digitos.slice(2, 10) : digitos.length === 7 || digitos.length === 8 ? digitos : null;
  return dni === null ? null : dni.replace(/^0+/u, "");
}

// The labelled DNIs of a page (digits, no leading zeros).
export function dnisDePagina(texto: string): string[] {
  return [...texto.matchAll(DNI_ROTULADO)].map((m) => digitosDni(m[1])).filter((d): d is string => d !== null && d !== "");
}

// Pure (CR-8): the check over the text of every page, for a usable DNI.
// - dni_distinto: a page shows a labelled DNI that is not the account's;
// - encontrado: no such page, and the account's DNI is on at least one page;
// - no_encontrado: neither (today's behaviour when no DNI is found at all).
export function resultadoDniDePaginas(paginas: readonly string[], patron: RegExp, dni: string): ResultadoDni {
  const propio = dni.trim().replace(/^0+/u, "");
  const distintas = paginas.flatMap((pagina, i) => (dnisDePagina(pagina).some((d) => d !== propio) ? [i + 1] : []));
  if (distintas.length > 0) return { estado: "dni_distinto", paginas: distintas };
  // Page by page, so no match is made of digits from two pages.
  return paginas.some((pagina) => patron.test(pagina)) ? { estado: "encontrado" } : { estado: "no_encontrado" };
}

export type MotivoNoVerificable = Extract<ResultadoDni, { estado: "no_verificable" }>["motivo"];

// The text of every page, within the page and time limits. "sin_texto" is
// left to the caller: an empty page list or empty pages come back as is.
export type TextoPdf = { ok: true; paginas: string[] } | { ok: false; motivo: Exclude<MotivoNoVerificable, "sin_texto"> };

const TIEMPO_AGOTADO = Symbol("tiempo_agotado");

type PdfJs = Awaited<ReturnType<typeof getResolvedPDFJS>>;
type DocumentoPdf = Awaited<ReturnType<PdfJs["getDocument"]>["promise"]>;
type Lectura<T> = { ok: true; valor: T } | { ok: false; motivo: Exclude<MotivoNoVerificable, "sin_texto"> };

// Opens the PDF with pdf.js and runs `leer` on it, within the page and time
// limits (the same bounds for the DNI check and the signature spots).
async function leerAcotado<T>(bytes: Uint8Array, leer: (documento: DocumentoPdf) => Promise<T>): Promise<Lectura<T>> {
  const { getDocument } = await getResolvedPDFJS();
  // pdf.js may take over the buffer it is given: it gets a copy.
  const tarea = getDocument({
    data: bytes.slice(),
    verbosity: 0,
    useSystemFonts: false,
    disableFontFace: true,
    stopAtErrors: false,
  });

  let reloj: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<typeof TIEMPO_AGOTADO>((resolve) => {
    reloj = setTimeout(() => resolve(TIEMPO_AGOTADO), TIEMPO_MAXIMO_DNI_MS);
  });

  const extraccion = (async (): Promise<Lectura<T>> => {
    const documento = await tarea.promise;
    if (documento.numPages > MAX_PAGINAS_DNI) return { ok: false, motivo: "demasiado_grande" };
    return { ok: true, valor: await leer(documento) };
  })();
  // A late rejection after the time limit must not surface as unhandled.
  extraccion.catch(() => undefined);

  try {
    const resultado = await Promise.race([extraccion, limite]);
    return resultado === TIEMPO_AGOTADO ? { ok: false, motivo: "tiempo_agotado" } : resultado;
  } catch {
    // Encrypted, corrupt or not a PDF.
    return { ok: false, motivo: "ilegible" };
  } finally {
    clearTimeout(reloj);
    // Stops any work still running (time limit) and frees the document.
    await tarea.destroy().catch(() => undefined);
  }
}

export async function extraerTextoPdf(bytes: Uint8Array): Promise<TextoPdf> {
  const lectura = await leerAcotado(bytes, async (documento) => (await extractText(documento, { mergePages: false })).text);
  return lectura.ok ? { ok: true, paginas: lectura.valor } : lectura;
}

export async function verificarDniEnPdf(bytes: Uint8Array, dni: string | null): Promise<ResultadoDni> {
  const patron = patronDni(dni);
  if (!patron) return { estado: "sin_dni" };
  const texto = await extraerTextoPdf(bytes);
  if (!texto.ok) return { estado: "no_verificable", motivo: texto.motivo };
  if (texto.paginas.every((pagina) => pagina.trim() === "")) return { estado: "no_verificable", motivo: "sin_texto" };
  return resultadoDniDePaginas(texto.paginas, patron, dni ?? "");
}

// ---------------------------------------------------------------------------
// Signature spots (CR-6)
// ---------------------------------------------------------------------------
// TSM's receipts print "Firma Empleado" under a dotted line, once per copy.
// ubicarLugaresFirma finds every such label so the stamp can put the
// signature just above its line. Coordinates are in points, on the page as
// displayed: origin at the bottom left of the crop box, after the page's
// rotation (the space the stamp draws in, pdf-firma.ts). `y` is a text
// baseline; `alto` the font size.

export const MAX_LUGARES_FIRMA = 10;
// A dotted line counts when its baseline is above the label's, by at most this.
export const DISTANCIA_MAX_LINEA_PT = 36;
// At least this many dot-like characters make a dotted line.
export const MIN_PUNTOS_LINEA = 5;

export type CajaEtiqueta = { x: number; y: number; ancho: number; alto: number };
export type LineaFirma = { x: number; y: number; ancho: number };
export type LugarFirma = { pagina: number; etiqueta: CajaEtiqueta; linea: LineaFirma | null };
export type ResultadoLugares =
  | { estado: "encontrado"; lugares: LugarFirma[] }
  | { estado: "no_encontrado" }
  | { estado: "no_verificable"; motivo: MotivoNoVerificable };

// One text item of a page, upright on the displayed page.
type Pieza = { texto: string; x: number; y: number; ancho: number; alto: number };
// The pieces that share a baseline and follow each other.
type Renglon = { piezas: Pieza[]; y: number; alto: number };

// Same line: baselines within max(2 pt, a quarter of the font size).
const tolerancia = (alto: number) => Math.max(2, alto / 4);
// Pieces on one line belong together when the gap is at most one font size.
const huecoMaximo = (alto: number) => Math.max(3, alto);

const PATRON_ETIQUETA = /(?<![a-z0-9])firma (?:del )?empleado(?![a-z0-9])/g;
// Dots, hyphens, dashes, underscores, middle dots, ellipses and box lines.
const CARACTER_LINEA = /[.\-_\u2010-\u2015\u00b7\u2022\u2024-\u2027\u2500\u2501\u22ef]/u;

// Lowercase, no accents, any run of spaces as one.
function normalizar(caracter: string): string {
  return caracter.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s/gu, " ");
}

type Item = { str?: unknown; transform?: unknown; width?: unknown; height?: unknown };
type Vista = { width: number; height: number; convertToViewportPoint: (x: number, y: number) => number[] };

// The item on the displayed page, or null when it is empty or not upright
// (vertical or upside-down text never holds the label).
function pieza(item: Item, vista: Vista): Pieza | null {
  if (typeof item.str !== "string" || item.str.trim() === "" || !Array.isArray(item.transform)) return null;
  const [a, b, c, d, e, f] = item.transform as number[];
  const escala = Math.hypot(a, b);
  const ancho = typeof item.width === "number" ? item.width : 0;
  if (!(escala > 0)) return null;
  const [x0, y0] = vista.convertToViewportPoint(e, f);
  const [x1, y1] = vista.convertToViewportPoint(e + (ancho * a) / escala, f + (ancho * b) / escala);
  const [xa, ya] = vista.convertToViewportPoint(e + c, f + d);
  // Upright: the text runs left to right and its up vector points up.
  if (Math.abs(y1 - y0) > 0.5 || x1 < x0 || ya >= y0) return null;
  const alto = typeof item.height === "number" && item.height > 0 ? item.height : Math.hypot(xa - x0, ya - y0);
  return { texto: item.str, x: x0, y: vista.height - y0, ancho: x1 - x0, alto };
}

function renglones(piezas: Pieza[]): Renglon[] {
  const ordenadas = [...piezas].sort((p, q) => q.y - p.y || p.x - q.x);
  const lineas: Pieza[][] = [];
  for (const p of ordenadas) {
    const linea = lineas.find((l) => Math.abs(l[0].y - p.y) <= tolerancia(Math.max(l[0].alto, p.alto)));
    if (linea) linea.push(p);
    else lineas.push([p]);
  }
  const resultado: Renglon[] = [];
  for (const linea of lineas) {
    linea.sort((p, q) => p.x - q.x);
    let actual: Pieza[] = [];
    for (const p of linea) {
      const previa = actual.at(-1);
      if (previa && p.x - (previa.x + previa.ancho) > huecoMaximo(Math.max(previa.alto, p.alto))) {
        resultado.push(renglon(actual));
        actual = [];
      }
      actual.push(p);
    }
    if (actual.length > 0) resultado.push(renglon(actual));
  }
  return resultado;
}

function renglon(piezas: Pieza[]): Renglon {
  return { piezas, y: piezas[0].y, alto: Math.max(...piezas.map((p) => p.alto)) };
}

// The normalized text of a line, with the displayed x where each character
// starts and ends (pieces split evenly among their characters).
function textoUbicado(r: Renglon): { texto: string; desde: number[]; hasta: number[] } {
  let texto = "";
  const desde: number[] = [];
  const hasta: number[] = [];
  const agregar = (caracter: string, x0: number, x1: number) => {
    if (caracter === " " && (texto === "" || texto.endsWith(" "))) return;
    texto += caracter;
    desde.push(x0);
    hasta.push(x1);
  };
  r.piezas.forEach((p, i) => {
    const previa = r.piezas[i - 1];
    // A visible gap between pieces is a space.
    if (previa && p.x - (previa.x + previa.ancho) > p.alto * 0.15) agregar(" ", previa.x + previa.ancho, p.x);
    const caracteres = Array.from(p.texto);
    const paso = caracteres.length > 0 ? p.ancho / caracteres.length : 0;
    caracteres.forEach((caracter, j) => {
      const x0 = p.x + paso * j;
      for (const n of normalizar(caracter)) agregar(n, x0, x0 + paso);
    });
  });
  return { texto, desde, hasta };
}

function esLineaPunteada(r: Renglon): boolean {
  const caracteres = Array.from(r.piezas.map((p) => p.texto).join("")).filter((c) => !/\s/u.test(c));
  return caracteres.length >= MIN_PUNTOS_LINEA && caracteres.every((c) => CARACTER_LINEA.test(c));
}

// The labels of one page, each with the nearest dotted line above it.
function lugaresDePagina(pagina: number, piezas: Pieza[]): LugarFirma[] {
  const todos = renglones(piezas);
  const punteadas = todos.filter(esLineaPunteada).map((r) => {
    const x = Math.min(...r.piezas.map((p) => p.x));
    return { x, y: r.y, ancho: Math.max(...r.piezas.map((p) => p.x + p.ancho)) - x };
  });
  const lugares: LugarFirma[] = [];
  for (const r of todos) {
    const { texto, desde, hasta } = textoUbicado(r);
    for (const m of texto.matchAll(PATRON_ETIQUETA)) {
      const inicio = m.index;
      const fin = inicio + m[0].length - 1;
      const etiqueta = { x: desde[inicio], y: r.y, ancho: hasta[fin] - desde[inicio], alto: r.alto };
      const encima = punteadas
        .filter((l) => l.y > etiqueta.y && l.y - etiqueta.y <= DISTANCIA_MAX_LINEA_PT)
        .filter((l) => l.x < etiqueta.x + etiqueta.ancho && l.x + l.ancho > etiqueta.x)
        .sort((l, k) => l.y - k.y);
      lugares.push({ pagina, etiqueta, linea: encima[0] ?? null });
    }
  }
  return lugares;
}

// Page, then top to bottom (same row within 2 pt), then left to right.
function ordenLugares(a: LugarFirma, b: LugarFirma): number {
  if (a.pagina !== b.pagina) return a.pagina - b.pagina;
  if (Math.abs(a.etiqueta.y - b.etiqueta.y) > 2) return b.etiqueta.y - a.etiqueta.y;
  return a.etiqueta.x - b.etiqueta.x;
}

export async function ubicarLugaresFirma(bytes: Uint8Array): Promise<ResultadoLugares> {
  let lectura: Lectura<{ conTexto: boolean; lugares: LugarFirma[] }>;
  try {
    lectura = await leerAcotado(bytes, async (documento) => {
      let conTexto = false;
      const lugares: LugarFirma[] = [];
      for (let numero = 1; numero <= documento.numPages; numero++) {
        const pagina = await documento.getPage(numero);
        const vista = pagina.getViewport({ scale: 1 });
        const { items } = await pagina.getTextContent();
        const piezas = (items as Item[]).map((item) => pieza(item, vista)).filter((p): p is Pieza => p !== null);
        if (items.some((item) => "str" in item && item.str.trim() !== "")) conTexto = true;
        lugares.push(...lugaresDePagina(numero, piezas));
      }
      return { conTexto, lugares };
    });
  } catch {
    return { estado: "no_verificable", motivo: "ilegible" };
  }
  if (!lectura.ok) return { estado: "no_verificable", motivo: lectura.motivo };
  if (!lectura.valor.conTexto) return { estado: "no_verificable", motivo: "sin_texto" };
  const lugares = lectura.valor.lugares.sort(ordenLugares).slice(0, MAX_LUGARES_FIRMA);
  return lugares.length > 0 ? { estado: "encontrado", lugares } : { estado: "no_encontrado" };
}
