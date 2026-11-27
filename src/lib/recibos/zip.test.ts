import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { armarZip, crc32, fechaDos, flujoZip, MAX_ENTRADAS_ZIP, ZipError } = await import("./zip");

// CR-9: the ZIP writer, read back by a small reader written here (no
// library): the end record, the central directory, and each local header and
// its stored bytes.

type Leida = { nombre: string; crc: number; tamano: number; metodo: number; flags: number; bytes: Uint8Array };

function leerZip(zip: Uint8Array): { entradas: Leida[]; total: number } {
  const vista = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const fin = zip.byteLength - 22;
  expect(vista.getUint32(fin, true)).toBe(0x06054b50);
  const total = vista.getUint16(fin + 10, true);
  expect(vista.getUint16(fin + 8, true)).toBe(total);
  const tamanoCentral = vista.getUint32(fin + 12, true);
  let p = vista.getUint32(fin + 16, true);
  expect(p + tamanoCentral).toBe(fin);
  const decodificador = new TextDecoder();
  const entradas: Leida[] = [];
  for (let i = 0; i < total; i++) {
    expect(vista.getUint32(p, true)).toBe(0x02014b50);
    const flags = vista.getUint16(p + 8, true);
    const metodo = vista.getUint16(p + 10, true);
    const crc = vista.getUint32(p + 16, true);
    const comprimido = vista.getUint32(p + 20, true);
    const tamano = vista.getUint32(p + 24, true);
    expect(comprimido).toBe(tamano);
    const largo = vista.getUint16(p + 28, true);
    const nombre = decodificador.decode(zip.subarray(p + 46, p + 46 + largo));
    const local = vista.getUint32(p + 42, true);
    // The local header agrees with the central one.
    expect(vista.getUint32(local, true)).toBe(0x04034b50);
    expect(vista.getUint32(local + 14, true)).toBe(crc);
    expect(vista.getUint32(local + 22, true)).toBe(tamano);
    const largoLocal = vista.getUint16(local + 26, true);
    expect(decodificador.decode(zip.subarray(local + 30, local + 30 + largoLocal))).toBe(nombre);
    const inicio = local + 30 + largoLocal + vista.getUint16(local + 28, true);
    entradas.push({ nombre, crc, tamano, metodo, flags, bytes: zip.slice(inicio, inicio + tamano) });
    p += 46 + largo + vista.getUint16(p + 30, true) + vista.getUint16(p + 32, true);
  }
  return { entradas, total };
}

function unir(partes: readonly Uint8Array[]): Uint8Array {
  const salida = new Uint8Array(partes.reduce((n, parte) => n + parte.byteLength, 0));
  let p = 0;
  for (const parte of partes) {
    salida.set(parte, p);
    p += parte.byteLength;
  }
  return salida;
}

const texto = (s: string) => new TextEncoder().encode(s);
const AHORA = new Date("2026-11-27T15:04:06Z");

describe("crc32", () => {
  it("is the standard CRC-32 (IEEE)", () => {
    expect(crc32(texto("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe("fechaDos", () => {
  it("is the server time in Argentina (UTC-3), 2-second steps", () => {
    const { hora, dia } = fechaDos(AHORA);
    // 15:04:06 UTC = 12:04:06 in Argentina.
    expect(hora >> 11).toBe(12);
    expect((hora >> 5) & 0x3f).toBe(4);
    expect((hora & 0x1f) * 2).toBe(6);
    expect((dia >> 9) + 1980).toBe(2026);
    expect((dia >> 5) & 0x0f).toBe(11);
    expect(dia & 0x1f).toBe(27);
  });
});

describe("armarZip", () => {
  const entradas = [
    { nombre: "Perez-Ana-Sueldo-11-2026.pdf", bytes: texto("%PDF-1.4 firmado") },
    { nombre: "Nunez-Beto-Vacaciones-11-2026-sin-firmar.pdf", bytes: texto("%PDF-1.4 original de vacaciones") },
    { nombre: "Ñandú.pdf", bytes: new Uint8Array([0, 1, 2, 255]) },
  ];

  it("writes every entry stored (no compression), with its name, CRC and size, and parses back", () => {
    const { partes, tamano } = armarZip(entradas, AHORA);
    const zip = unir(partes);
    expect(zip.byteLength).toBe(tamano);
    const { entradas: leidas, total } = leerZip(zip);
    expect(total).toBe(3);
    expect(leidas.map((l) => l.nombre)).toEqual(entradas.map((e) => e.nombre));
    for (const [i, leida] of leidas.entries()) {
      expect(leida.metodo).toBe(0);
      // UTF-8 names (bit 11).
      expect(leida.flags & 0x0800).toBe(0x0800);
      expect(leida.tamano).toBe(entradas[i].bytes.byteLength);
      expect(leida.crc).toBe(crc32(entradas[i].bytes));
      expect([...leida.bytes]).toEqual([...entradas[i].bytes]);
    }
  });

  it("streams the same bytes", async () => {
    const { partes } = armarZip(entradas, AHORA);
    const leidos: Uint8Array[] = [];
    const lector = flujoZip(partes).getReader();
    for (let r = await lector.read(); !r.done; r = await lector.read()) leidos.push(r.value);
    expect([...unir(leidos)]).toEqual([...unir(partes)]);
  });

  it("refuses an empty archive, too many entries and a name with a folder", () => {
    expect(() => armarZip([], AHORA)).toThrow(ZipError);
    const muchas = Array.from({ length: MAX_ENTRADAS_ZIP + 1 }, (_, i) => ({ nombre: `${i}.pdf`, bytes: new Uint8Array() }));
    expect(() => armarZip(muchas, AHORA)).toThrowError(expect.objectContaining({ motivo: "demasiadas_entradas" }));
    expect(() => armarZip([{ nombre: "a/b.pdf", bytes: texto("x") }], AHORA)).toThrowError(expect.objectContaining({ motivo: "nombre_invalido" }));
    expect(() => armarZip([{ nombre: "", bytes: texto("x") }], AHORA)).toThrowError(expect.objectContaining({ motivo: "nombre_invalido" }));
  });

  it("accepts exactly the entry limit", () => {
    const limite = Array.from({ length: MAX_ENTRADAS_ZIP }, (_, i) => ({ nombre: `${i}.pdf`, bytes: new Uint8Array() }));
    expect(leerZip(unir(armarZip(limite, AHORA).partes)).total).toBe(MAX_ENTRADAS_ZIP);
  });
});
