// F3-09: the HTTP security headers (Constitution §15). next.config.ts sends
// the fixed ones with every response; the Content-Security-Policy of the
// pages carries a nonce per request, so src/proxy.ts builds it.
// No "@/" imports: next.config.ts loads this file.

// Features the app never uses. An empty list turns the feature off for the
// page and for anything framed in it.
const FUNCIONES_APAGADAS = [
  "accelerometer",
  "autoplay",
  "camera",
  "display-capture",
  "encrypted-media",
  "geolocation",
  "gyroscope",
  "hid",
  "idle-detection",
  "magnetometer",
  "microphone",
  "midi",
  "payment",
  "picture-in-picture",
  "publickey-credentials-get",
  "screen-wake-lock",
  "serial",
  "usb",
  "xr-spatial-tracking",
];

export const CABECERAS_FIJAS: { key: string; value: string }[] = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: FUNCIONES_APAGADAS.map((funcion) => `${funcion}=()`).join(", ") },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

export const CSP = "Content-Security-Policy";

// The request header with the nonce, for the root layout's own script.
export const NONCE = "x-nonce";

// That script: zod, when it loads in the browser, tries `new Function` to
// know whether it may compile its schemas. The policy refuses it and zod goes
// on without it, but the browser reports a violation each time. This setting
// of zod (z.config({ jitless: true })) skips the try; it must be there before
// any schema is created.
export const SCRIPT_SIN_EVAL = "globalThis.__zod_globalConfig={jitless:true}";

type Directivas = Record<string, string[]>;

const serializar = (directivas: Directivas) =>
  Object.entries(directivas)
    .map(([nombre, valores]) => [nombre, ...valores].join(" "))
    .join("; ");

// What every policy shares. Inline styles are allowed (and only styles):
// React writes style attributes (the Ausencias grid, next/image) and Next's
// own 404 page a <style>, and an attribute cannot carry a nonce.
const BASE: Directivas = {
  "default-src": ["'self'"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "font-src": ["'self'"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
};

// The files the proxy does not handle (src/proxy.ts, matcher): no nonce, and
// so no inline script at all.
export const CSP_ESTATICOS = serializar({ ...BASE, "script-src": ["'self'"] });

// /_next/image: an image, or a short error text. Next's own policy for it
// (script-src 'none'; frame-src 'none'; sandbox) plus the rest of ours, with
// no exception for inline styles.
export const CSP_IMAGENES = serializar({
  "default-src": ["'self'"],
  "script-src": ["'none'"],
  "frame-src": ["'none'"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
  sandbox: [],
});

// 128 random bits, new on every request.
export function crearNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

// The pages' policy. The only other origin is the Supabase project: the
// browser signs in to and uploads files to it (connect), and shows its
// 5-minute signed URLs as images (img) and PDF previews (frame).
export function politicaDePagina({ nonce, supabaseUrl, desarrollo }: { nonce: string; supabaseUrl: string; desarrollo: boolean }): string {
  const supabase = new URL(supabaseUrl).origin;
  return serializar({
    ...BASE,
    // 'strict-dynamic': a script with the nonce may load its own chunks.
    // 'self' is for browsers that do not know it. React's development build
    // needs eval.
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(desarrollo ? ["'unsafe-eval'"] : [])],
    // In development, the hot reload socket.
    "connect-src": ["'self'", supabase, ...(desarrollo ? ["ws:"] : [])],
    "img-src": ["'self'", supabase],
    "frame-src": [supabase],
  });
}
