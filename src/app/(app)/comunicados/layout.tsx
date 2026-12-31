import type { ReactNode } from "react";
import { requireActivo } from "@/lib/auth/require-role";

// Any active account; the Admin pages below also require the role. The pages
// check again before reading data, and every action checks on its own. No
// loading.tsx here: it would stream the detail before its not-found answer.
export default async function ComunicadosLayout({ children }: { children: ReactNode }) {
  await requireActivo();
  return children;
}
