import type { NextConfig } from "next";
import { CABECERAS_FIJAS, CSP, CSP_ESTATICOS } from "./src/lib/seguridad/cabeceras";

const nextConfig: NextConfig = {
  // Stop `next dev` from writing a managed agent-rules block into CLAUDE.md / AGENTS.md.
  agentRules: false,
  poweredByHeader: false,
  // F3-09: the security headers of every response. The pages' policy carries
  // a nonce and comes from src/proxy.ts; here, the one of the files its
  // matcher leaves out. /_next/image sends a stricter one of its own.
  async headers() {
    const estaticos = [{ key: CSP, value: CSP_ESTATICOS }];
    return [
      { source: "/:path*", headers: CABECERAS_FIJAS },
      { source: "/_next/static/:path*", headers: estaticos },
      { source: "/:archivo((?!_next/).*\\.(?:svg|png|jpg|jpeg|gif|webp|ico))", headers: estaticos },
    ];
  },
};

export default nextConfig;
