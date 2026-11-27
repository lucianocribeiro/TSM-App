import "server-only";
import { crc32 as crc32Zlib } from "node:zlib";

// A minimal ZIP writer (CR-9, "Descargar todos"), server only. STORE method
// (no compression: PDFs are compressed already), CRC-32, one local header per
// entry, the central directory and the end record; file names in UTF-8 (flag
// bit 11); DOS date and time from the given server time. No ZIP64: more than
// 65 535 entries, or an archive or entry of 4 GiB or more, is refused with
// ZipError before anything is written. No library: ZIP is a small, fixed
// format, and the receipts module adds no dependency (CR-9).

export const MAX_ENTRADAS_ZIP = 0xffff;
// Every size and offset is a 32-bit field.
export const MAX_BYTES_ZIP = 0xffffffff;

export class ZipError extends Error {
  constructor(readonly motivo: "vacio" | "demasiadas_entradas" | "demasiado_grande" | "nombre_invalido") {
    super(`ZIP refused: ${motivo}`);
    this.name = "ZipError";
  }
}

export type EntradaZip = { nombre: string; bytes: Uint8Array };

// CRC-32 (IEEE): node:zlib's when the runtime has it (Node 22.2+), else a table.
let tabla: Uint32Array | null = null;
export function crc32(bytes: Uint8Array): number {
  if (typeof crc32Zlib === "function") return crc32Zlib(bytes) >>> 0;
  if (!tabla) {
    tabla = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      tabla[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of bytes) crc = tabla[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// MS-DOS date and time of the given server time, in Argentina's time zone
// (ZIP times carry no zone; the server runs in UTC). 2-second steps.
const PARTES_ARGENTINA = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Argentina/Buenos_Aires",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
  hourCycle: "h23",
});

export function fechaDos(fecha: Date): { hora: number; dia: number } {
  const partes = PARTES_ARGENTINA.formatToParts(fecha);
  const valor = (tipo: Intl.DateTimeFormatPartTypes) => Number(partes.find((p) => p.type === tipo)?.value ?? 0);
  const anio = Math.min(Math.max(valor("year"), 1980), 2107);
  return {
    hora: (valor("hour") << 11) | (valor("minute") << 5) | Math.floor(valor("second") / 2),
    dia: ((anio - 1980) << 9) | (valor("month") << 5) | valor("day"),
  };
}

const UTF8 = 0x0800;
const VERSION = 20;

// The archive as a list of chunks (headers and file bytes, never copied) and
// its total size. Throws ZipError when it cannot be a plain ZIP.
export function armarZip(entradas: readonly EntradaZip[], ahora: Date): { partes: Uint8Array[]; tamano: number } {
  if (entradas.length === 0) throw new ZipError("vacio");
  if (entradas.length > MAX_ENTRADAS_ZIP) throw new ZipError("demasiadas_entradas");
  const { hora, dia } = fechaDos(ahora);
  const codificador = new TextEncoder();
  const partes: Uint8Array[] = [];
  const centrales: Uint8Array[] = [];
  let desplazamiento = 0;

  for (const entrada of entradas) {
    const nombre = codificador.encode(entrada.nombre);
    if (nombre.length === 0 || nombre.length > 0xffff || entrada.nombre.includes("/") || entrada.nombre.includes("\\")) {
      throw new ZipError("nombre_invalido");
    }
    const tamano = entrada.bytes.byteLength;
    if (tamano >= MAX_BYTES_ZIP || desplazamiento + 30 + nombre.length + tamano >= MAX_BYTES_ZIP) throw new ZipError("demasiado_grande");
    const crc = crc32(entrada.bytes);

    const local = new Uint8Array(30 + nombre.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, VERSION, true);
    l.setUint16(6, UTF8, true);
    l.setUint16(8, 0, true); // STORE
    l.setUint16(10, hora, true);
    l.setUint16(12, dia, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, tamano, true);
    l.setUint32(22, tamano, true);
    l.setUint16(26, nombre.length, true);
    l.setUint16(28, 0, true);
    local.set(nombre, 30);

    const central = new Uint8Array(46 + nombre.length);
    const c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, VERSION, true);
    c.setUint16(6, VERSION, true);
    c.setUint16(8, UTF8, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, hora, true);
    c.setUint16(14, dia, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, tamano, true);
    c.setUint32(24, tamano, true);
    c.setUint16(28, nombre.length, true);
    // Extra field, comment, disk number, internal and external attributes: 0.
    c.setUint32(42, desplazamiento, true);
    central.set(nombre, 46);

    partes.push(local, entrada.bytes);
    centrales.push(central);
    desplazamiento += local.length + tamano;
  }

  const inicioCentral = desplazamiento;
  const tamanoCentral = centrales.reduce((total, central) => total + central.length, 0);
  if (inicioCentral + tamanoCentral + 22 >= MAX_BYTES_ZIP) throw new ZipError("demasiado_grande");
  const fin = new Uint8Array(22);
  const f = new DataView(fin.buffer);
  f.setUint32(0, 0x06054b50, true);
  f.setUint16(8, entradas.length, true);
  f.setUint16(10, entradas.length, true);
  f.setUint32(12, tamanoCentral, true);
  f.setUint32(16, inicioCentral, true);
  partes.push(...centrales, fin);
  return { partes, tamano: inicioCentral + tamanoCentral + 22 };
}

// The archive as a stream of its chunks (the response body).
export function flujoZip(partes: readonly Uint8Array[]): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controlador) {
      if (i < partes.length) controlador.enqueue(partes[i++]);
      else controlador.close();
    },
  });
}
