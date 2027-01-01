// The name of an attachment: the one of the file the Admin chose. Shown as
// text, never part of a path. As interno.comunicado_nombre_valido.

export const MAX_NOMBRE = 200;

// The name alone (no folder, no control characters), cut to the limit
// keeping its extension. Characters, not UTF-16 units, as the database counts.
export function nombreDeArchivo(original: string): string {
  const nombre = (original.split(/[/\\]/).pop() ?? "").replace(/\p{Cc}/gu, "").normalize("NFC").trim();
  const letras = Array.from(nombre);
  if (letras.length <= MAX_NOMBRE) return nombre;
  const extension = Array.from(/\.[^.]{1,10}$/.exec(nombre)?.[0] ?? "");
  return letras.slice(0, MAX_NOMBRE - extension.length).join("").trimEnd() + extension.join("");
}

export function nombreValido(nombre: string): boolean {
  return nombre.trim() !== "" && Array.from(nombre).length <= MAX_NOMBRE && !/[/\\\p{Cc}]/u.test(nombre);
}
