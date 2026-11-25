import { inflateSync } from "node:zlib";

// F2-08: a minimal reader of a stamped receipt for e2e assertions, with no
// PDF library (those are confined to the two server-only wrappers, F2-07).
// It inflates every Flate stream with a direct /Length and returns:
// - textos: the strings shown with Tj, literal or hex (WinAnsi read as
//   latin1, which matches it for es-AR letters), in file order;
// - conMascara: whether an image XObject carries an /SMask (the signature's
//   alpha channel, PRD Fase 2 RF-17);
// - imagenes: every image drawn by a compressed content stream, as a box in
//   page space (CR-6: where the signature went), from the cm matrices of
//   its q ... Do ... Q block;
// - textosUbicados: the strings shown after a Tm, with the Tm position (the
//   stamp line).
// Test-only and deliberately small: it reads what the stamp writes, not any PDF.

export type CajaCruda = { x: number; y: number; ancho: number; alto: number };
export type TextoUbicadoCrudo = { texto: string; x: number; y: number };

export function leerPdfCrudo(bytes: Buffer): {
  textos: string[];
  conMascara: boolean;
  imagenes: CajaCruda[];
  textosUbicados: TextoUbicadoCrudo[];
} {
  const crudo = bytes.toString("latin1");
  const contenidos: string[] = [crudo];
  const encabezado = /<<((?:(?!stream)[\s\S]){0,4000}?)>>\s*stream\r?\n/g;
  for (let m = encabezado.exec(crudo); m; m = encabezado.exec(crudo)) {
    const dict = m[1];
    const largo = /\/Length (\d+)(?! \d+ R)/.exec(dict);
    if (!largo || !dict.includes("/FlateDecode")) continue;
    const inicio = m.index + m[0].length;
    try {
      contenidos.push(inflateSync(bytes.subarray(inicio, inicio + Number(largo[1]))).toString("latin1"));
    } catch {
      // Not a stream this reader needs.
    }
  }
  const todo = contenidos.join("\n");
  const { imagenes, textosUbicados } = operaciones(contenidos.slice(1));
  const textos: string[] = [];
  const mostrado = /(?:<([0-9A-Fa-f\s]*)>|\(((?:\\.|[^\\)])*)\))\s*Tj/g;
  for (let m = mostrado.exec(todo); m; m = mostrado.exec(todo)) {
    if (m[1] !== undefined) textos.push(Buffer.from(m[1].replace(/\s+/g, ""), "hex").toString("latin1"));
    else textos.push(m[2].replace(/\\([\\()])/g, "$1"));
  }
  const conMascara = /\/Subtype\s*\/Image[\s\S]{0,2000}?\/SMask/.test(todo) || /\/SMask[\s\S]{0,2000}?\/Subtype\s*\/Image/.test(todo);
  return { textos, conMascara, imagenes, textosUbicados };
}

// A shown string, hex or literal (WinAnsi read as latin1).
const literal = (g: Record<string, string | undefined>) =>
  g.hex !== undefined ? Buffer.from(g.hex.replace(/\s+/g, ""), "hex").toString("latin1") : (g.lit ?? "").replace(/\\([\\()])/g, "$1");

// q / Q / cm / Do and Tm / Tj of the inflated streams (not the raw file).
function operaciones(flujos: string[]): { imagenes: CajaCruda[]; textosUbicados: TextoUbicadoCrudo[] } {
  const imagenes: CajaCruda[] = [];
  const textosUbicados: TextoUbicadoCrudo[] = [];
  const num = String.raw`-?\d*\.?\d+`;
  const token = new RegExp(
    String.raw`(?<q>\bq\b)|(?<Q>\bQ\b)|(?<cm>(?:${num}\s+){6}cm\b)|(?<Do>/[^\s/]+\s+Do\b)|(?<Tm>(?:${num}\s+){6}Tm\b)|(?:<(?<hex>[0-9A-Fa-f\s]*)>|\((?<lit>(?:\\.|[^\\)])*)\))\s*Tj`,
    "g",
  );
  for (const flujo of flujos) {
    let ctm = [1, 0, 0, 1, 0, 0];
    const pila: number[][] = [];
    let tm: [number, number] | null = null;
    for (let m = token.exec(flujo); m; m = token.exec(flujo)) {
      const g = m.groups!;
      if (g.q) pila.push(ctm);
      else if (g.Q) ctm = pila.pop() ?? [1, 0, 0, 1, 0, 0];
      else if (g.cm) {
        const [a, b, c, d, e, f] = g.cm.trim().split(/\s+/).slice(0, 6).map(Number);
        ctm = [
          a * ctm[0] + b * ctm[2],
          a * ctm[1] + b * ctm[3],
          c * ctm[0] + d * ctm[2],
          c * ctm[1] + d * ctm[3],
          e * ctm[0] + f * ctm[2] + ctm[4],
          e * ctm[1] + f * ctm[3] + ctm[5],
        ];
      } else if (g.Do) {
        const puntos = [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ].map(([u, v]) => [ctm[0] * u + ctm[2] * v + ctm[4], ctm[1] * u + ctm[3] * v + ctm[5]]);
        const xs = puntos.map((p) => p[0]);
        const ys = puntos.map((p) => p[1]);
        imagenes.push({ x: Math.min(...xs), y: Math.min(...ys), ancho: Math.max(...xs) - Math.min(...xs), alto: Math.max(...ys) - Math.min(...ys) });
      } else if (g.Tm) {
        const partes = g.Tm.trim().split(/\s+/).map(Number);
        tm = [partes[4], partes[5]];
      } else if (tm) {
        textosUbicados.push({ texto: literal(g), x: tm[0], y: tm[1] });
      }
    }
  }
  return { imagenes, textosUbicados };
}
