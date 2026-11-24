import { inflateSync } from "node:zlib";

// F2-08: a minimal reader of a stamped receipt for e2e assertions, with no
// PDF library (those are confined to the two server-only wrappers, F2-07).
// It inflates every Flate stream with a direct /Length and returns:
// - textos: the strings shown with Tj, literal or hex (WinAnsi read as
//   latin1, which matches it for es-AR letters), in file order;
// - conMascara: whether an image XObject carries an /SMask (the signature's
//   alpha channel, PRD Fase 2 RF-17).
// Test-only and deliberately small: it reads what the stamp writes, not any PDF.

export function leerPdfCrudo(bytes: Buffer): { textos: string[]; conMascara: boolean } {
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
  const textos: string[] = [];
  const mostrado = /(?:<([0-9A-Fa-f\s]*)>|\(((?:\\.|[^\\)])*)\))\s*Tj/g;
  for (let m = mostrado.exec(todo); m; m = mostrado.exec(todo)) {
    if (m[1] !== undefined) textos.push(Buffer.from(m[1].replace(/\s+/g, ""), "hex").toString("latin1"));
    else textos.push(m[2].replace(/\\([\\()])/g, "$1"));
  }
  const conMascara = /\/Subtype\s*\/Image[\s\S]{0,2000}?\/SMask/.test(todo) || /\/SMask[\s\S]{0,2000}?\/Subtype\s*\/Image/.test(todo);
  return { textos, conMascara };
}
