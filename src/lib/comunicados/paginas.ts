// Rows per request: the API returns at most 1000.
const PAGINA = 1000;

type Respuesta<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

// Every row of a query, page by page; the query must have a fixed order.
// Null when a page fails.
export async function leerTodo<T>(consulta: (desde: number, hasta: number) => Respuesta<T>): Promise<T[] | null> {
  const filas: T[] = [];
  for (let inicio = 0; ; inicio += PAGINA) {
    const { data, error } = await consulta(inicio, inicio + PAGINA - 1);
    if (error || !data) return null;
    filas.push(...data);
    if (data.length < PAGINA) return filas;
  }
}
