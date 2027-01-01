import type { NextConfig } from "next";
import { CABECERAS_FIJAS, CSP, CSP_ESTATICOS, CSP_IMAGENES } from "./src/lib/seguridad/cabeceras";

const nextConfig: NextConfig = {
  // Stop `next dev` from writing a managed agent-rules block into CLAUDE.md / AGENTS.md.
  agentRules: false,
  poweredByHeader: false,
  // Next's optimizer (and Vercel's) puts this policy on the images it serves;
  // the rule in headers() also covers its errors, which would have none.
  images: { contentSecurityPolicy: CSP_IMAGENES },
  // F3-09: the security headers of every response. The pages' policy carries
  // a nonce and comes from src/proxy.ts; here, the ones of what its
  // matcher leaves out.
  async headers() {
    const estaticos = [{ key: CSP, value: CSP_ESTATICOS }];
    return [
      { source: "/:path*", headers: CABECERAS_FIJAS },
      { source: "/_next/static/:path*", headers: estaticos },
      { source: "/_next/image", headers: [{ key: CSP, value: CSP_IMAGENES }] },
      { source: "/:archivo((?!_next/).*\\.(?:svg|png|jpg|jpeg|gif|webp|ico))", headers: estaticos },
    ];
  },
};

export default nextConfig;
