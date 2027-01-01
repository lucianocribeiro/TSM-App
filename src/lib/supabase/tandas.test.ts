import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { leerPorTandas, TANDA_IDS, TANDA_RUTAS } from "./tandas";

const lista = (n: number) => Array.from({ length: n }, (_, i) => `v${i}`);
const eco = () => vi.fn(async (tanda: string[]) => ({ data: tanda.map((id) => ({ id })), error: null as unknown }));

describe("leerPorTandas", () => {
  it("an empty list asks for nothing", async () => {
    const consulta = eco();
    expect(await leerPorTandas([], consulta)).toEqual({ data: [], error: null });
    expect(consulta).not.toHaveBeenCalled();
  });

  it.each([
    ["less than a batch", 3, [3]],
    ["exactly one batch", TANDA_IDS, [100]],
    ["one more than a batch", TANDA_IDS + 1, [100, 1]],
    ["several batches", 250, [100, 100, 50]],
  ])("%s: every row, in order, none twice", async (_nombre, n, tamanos) => {
    const consulta = eco();
    expect(await leerPorTandas(lista(n), consulta)).toEqual({ data: lista(n).map((id) => ({ id })), error: null });
    expect(consulta.mock.calls.map(([tanda]) => tanda.length)).toEqual(tamanos);
  });

  it("takes another size, and asks for a repeated value once", async () => {
    const consulta = eco();
    expect((await leerPorTandas(["a", "b", "a", "c"], consulta, 2)).data).toEqual([{ id: "a" }, { id: "b" }, { id: "c" }]);
    expect(consulta.mock.calls).toEqual([[["a", "b"]], [["c"]]]);
  });

  it("a batch that fails, or answers without data, fails the whole read: no partial rows, no more queries", async () => {
    for (const mala of [{ data: null, error: "x" }, { data: null, error: null }]) {
      const consulta = vi.fn(async (tanda: string[]) => (tanda.includes("v100") ? mala : { data: tanda, error: null }));
      const resultado = await leerPorTandas<string>(lista(300), consulta);
      expect(resultado.data).toBeNull();
      expect(resultado.error).toBeTruthy();
      expect(consulta).toHaveBeenCalledTimes(2);
    }
  });

  it("the address of a full batch stays well under 8 KB, with real ids and the longest paths", async () => {
    const largos: number[] = [];
    const client = createClient("https://aaaaaaaaaaaaaaaaaaaa.supabase.co", "k", {
      global: {
        fetch: async (url) => {
          largos.push(String(url).length);
          return new Response("[]", { headers: { "content-type": "application/json" } });
        },
      },
    });
    const ruta = () => `${randomUUID()}/${randomUUID()}/${randomUUID()}.pdf`;
    await leerPorTandas(Array.from({ length: TANDA_IDS }, () => randomUUID()), (tanda) => client.from("legajos").select("profile_id, nombres, apellido, dni").in("profile_id", tanda));
    await leerPorTandas(Array.from({ length: TANDA_RUTAS }, ruta), (tanda) => client.from("recibo_overrides").select("archivo_path").in("archivo_path", tanda), TANDA_RUTAS);
    expect(largos).toHaveLength(2);
    for (const largo of largos) expect(largo).toBeLessThan(6500);
  });
});
