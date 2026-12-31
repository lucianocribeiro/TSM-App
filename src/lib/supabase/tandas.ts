// Reads with an "in" filter over a list that grows (CR-12). The whole list
// travels in the request's address, and the API refuses one over 8 KB: about
// 207 UUIDs. So the list goes in batches, one query each, always with the
// caller's own client, and the rows come back together.

// A UUID takes 39 characters of the address (36 and an encoded comma): 100
// make about 4 KB, half the limit, which leaves room for the other filters.
export const TANDA_IDS = 100;
// A storage path takes up to about 120: 50 make about 6 KB.
export const TANDA_RUTAS = 50;

type Respuesta<T> = { data: T[] | null; error: unknown };

// All or nothing: if a batch fails, the read fails with its error and no
// rows, and the next ones are not asked for. Repeated values are asked for
// once; an empty list asks for nothing.
export async function leerPorTandas<T>(
  valores: readonly string[],
  consulta: (tanda: string[]) => PromiseLike<Respuesta<T>>,
  tamano: number = TANDA_IDS,
): Promise<{ data: T[]; error: null } | { data: null; error: unknown }> {
  const unicos = [...new Set(valores)];
  const filas: T[] = [];
  for (let desde = 0; desde < unicos.length; desde += tamano) {
    const { data, error } = await consulta(unicos.slice(desde, desde + tamano));
    if (error || !data) return { data: null, error: error ?? new Error("batch without data") };
    filas.push(...data);
  }
  return { data: filas, error: null };
}
