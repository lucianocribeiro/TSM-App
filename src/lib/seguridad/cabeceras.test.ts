import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../../../next.config";
import { config as configProxy, proxy } from "@/proxy";
import { CABECERAS_FIJAS, CSP, CSP_ESTATICOS, CSP_IMAGENES, crearNonce, NONCE, politicaDePagina, SCRIPT_SIN_EVAL } from "./cabeceras";

const updateSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/middleware", () => ({ updateSession }));

const SUPABASE = "https://proyecto.supabase.co";

function directivas(politica: string): Record<string, string[]> {
  return Object.fromEntries(
    politica.split("; ").map((directiva) => {
      const [nombre, ...valores] = directiva.split(" ");
      return [nombre, valores];
    }),
  );
}
const pagina = (desarrollo = false) => directivas(politicaDePagina({ nonce: "abc", supabaseUrl: `${SUPABASE}/`, desarrollo }));

describe("the pages' policy", () => {
  it("lets in scripts only by nonce in production", () => {
    expect(pagina()["script-src"]).toEqual(["'self'", "'nonce-abc'", "'strict-dynamic'"]);
  });

  it("adds only what the development server needs, and only in development", () => {
    expect(pagina(true)["script-src"]).toContain("'unsafe-eval'");
    expect(pagina(true)["script-src"]).not.toContain("'unsafe-inline'");
    expect(pagina(true)["connect-src"]).toContain("ws:");
    expect(pagina()["connect-src"]).not.toContain("ws:");
  });

  it("names the Supabase project, as an origin, where the browser uses it, and no other host", () => {
    expect(pagina()["connect-src"]).toEqual(["'self'", SUPABASE]);
    expect(pagina()["img-src"]).toEqual(["'self'", SUPABASE]);
    expect(pagina()["frame-src"]).toEqual([SUPABASE]);
    const hosts = Object.values(pagina()).flat().filter((valor) => !valor.startsWith("'"));
    expect(new Set(hosts)).toEqual(new Set([SUPABASE]));
  });

  it("closes the rest, and allows inline code for styles only", () => {
    const politica = pagina();
    expect(politica["default-src"]).toEqual(["'self'"]);
    expect(politica["object-src"]).toEqual(["'none'"]);
    expect(politica["base-uri"]).toEqual(["'self'"]);
    expect(politica["form-action"]).toEqual(["'self'"]);
    expect(politica["frame-ancestors"]).toEqual(["'none'"]);
    const conInline = Object.entries(politica).filter(([, valores]) => valores.includes("'unsafe-inline'"));
    expect(conInline.map(([nombre]) => nombre)).toEqual(["style-src"]);
  });
});

describe("the static files' policy", () => {
  it("has no inline script, no eval and no other origin", () => {
    expect(directivas(CSP_ESTATICOS)["script-src"]).toEqual(["'self'"]);
    expect(CSP_ESTATICOS).not.toContain("http");
  });
});

describe("crearNonce", () => {
  it("is 128 bits in base64, different each time", () => {
    const nonces = Array.from({ length: 100 }, crearNonce);
    expect(new Set(nonces).size).toBe(100);
    for (const nonce of nonces) expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });
});

describe("proxy", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "clave");
    updateSession.mockReset();
  });
  const pedir = (headers?: HeadersInit) => proxy(new NextRequest("https://app.test/login", { headers }));

  it("gives the render and the browser the same policy, new on every request", async () => {
    updateSession.mockImplementation(async () => NextResponse.next());
    const politicas = [(await pedir()).headers.get(CSP), (await pedir()).headers.get(CSP)];
    expect(updateSession.mock.calls.map(([request]) => request.headers.get(CSP))).toEqual(politicas);
    expect(politicas[0]).toContain("'nonce-");
    expect(politicas[0]).not.toBe(politicas[1]);
  });

  it("does not take a policy or a nonce sent by the client", async () => {
    updateSession.mockImplementation(async () => NextResponse.next());
    const response = await pedir({ [CSP]: "script-src 'nonce-deafuera'", [NONCE]: "deafuera" });
    expect(response.headers.get(CSP)).toContain(`'nonce-${updateSession.mock.calls[0][0].headers.get(NONCE)}'`);
    expect(updateSession.mock.calls[0][0].headers.get(NONCE)).not.toBe("deafuera");
    expect(updateSession.mock.calls[0][0].headers.get(CSP)).not.toContain("deafuera");
    expect(response.headers.get(CSP)).not.toContain("deafuera");
  });

  it("also covers the guard's redirects", async () => {
    updateSession.mockImplementation(async () => NextResponse.redirect("https://app.test/login"));
    expect((await pedir()).headers.get(CSP)).toContain("frame-ancestors 'none'");
  });
});

describe("the root layout's script", () => {
  it("is the setting zod reads, so its update cannot drop it unnoticed", async () => {
    const { z } = await import("zod");
    const global = globalThis as unknown as { __zod_globalConfig?: object };
    expect(z.config()).toBe(global.__zod_globalConfig);
    expect(SCRIPT_SIN_EVAL).toBe("globalThis.__zod_globalConfig={jitless:true}");
  });
});

describe("next.config", () => {
  it("sends the fixed headers with every response, and not the framework's name", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    expect(nextConfig.productionBrowserSourceMaps).toBeFalsy();
    const reglas = await nextConfig.headers!();
    expect(reglas[0]).toEqual({ source: "/:path*", headers: CABECERAS_FIJAS });
    expect(Object.fromEntries(CABECERAS_FIJAS.map(({ key, value }) => [key, value]))).toMatchObject({
      "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": expect.stringMatching(/camera=\(\).*geolocation=\(\).*microphone=\(\)/),
      "Cross-Origin-Opener-Policy": "same-origin",
    });
  });

  it("gives the static policy to the image extensions the proxy leaves out", async () => {
    const extensiones = (texto: string) => /\(\?:([a-z|]+)\)/.exec(texto)![1];
    const reglas = (await nextConfig.headers!()).slice(1).filter(({ source }) => source !== "/_next/image");
    expect(reglas.every(({ headers }) => headers[0].value === CSP_ESTATICOS)).toBe(true);
    expect(extensiones(reglas[1].source)).toBe(extensiones(configProxy.matcher[0]));
  });

  it("gives /_next/image its own policy, by rule and through the optimizer", async () => {
    const regla = (await nextConfig.headers!()).find(({ source }) => source === "/_next/image");
    expect(regla!.headers).toEqual([{ key: CSP, value: CSP_IMAGENES }]);
    expect(nextConfig.images!.contentSecurityPolicy).toBe(CSP_IMAGENES);
    expect(CSP_IMAGENES).not.toMatch(/nonce|unsafe-inline|unsafe-eval|http/);

    const imagenes = directivas(CSP_IMAGENES);
    expect(imagenes).toMatchObject({ "script-src": ["'none'"], "frame-src": ["'none'"], sandbox: [] });
    // As strict as the static files' policy: each of its directives is the
    // same, stricter, or falls back to default-src 'self'.
    for (const [nombre, valores] of Object.entries(directivas(CSP_ESTATICOS))) {
      if (nombre === "script-src") continue;
      const propios = imagenes[nombre] ?? imagenes["default-src"];
      expect(valores, nombre).toEqual(expect.arrayContaining(propios));
    }
  });
});
