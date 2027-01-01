import type { NextRequest } from "next/server";
import { getPublicEnv } from "@/lib/env";
import { crearNonce, CSP, NONCE, politicaDePagina } from "@/lib/seguridad/cabeceras";
import { updateSession } from "@/lib/supabase/middleware";

// Next.js 16 Proxy (formerly Middleware): the central route guard, the
// Supabase session refresh and the Content-Security-Policy (F3-09), for every
// request the matcher lets in.
export async function proxy(request: NextRequest) {
  const nonce = crearNonce();
  const politica = politicaDePagina({
    nonce,
    supabaseUrl: getPublicEnv().supabaseUrl,
    desarrollo: process.env.NODE_ENV === "development",
  });
  // Next.js reads the nonce from the request's policy and puts it on every
  // script it renders; the root layout reads it for its own. Set here, they
  // replace the ones a client may send.
  request.headers.set(CSP, politica);
  request.headers.set(NONCE, nonce);
  const response = await updateSession(request);
  response.headers.set(CSP, politica);
  return response;
}

export const config = {
  matcher: [
    // Skip static assets (build output, fonts, images) and image optimization
    // files: they are public and need no session.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
