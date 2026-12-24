import type { ReactNode } from "react";
import { requireActivo } from "@/lib/auth/require-role";

// Any active account, Empleado or Admin, on its own leaves only. The pages
// check again before reading data, and every action checks on its own. No
// loading.tsx here: it would stream the detail before its not-found answer.
export default async function MisLicenciasLayout({ children }: { children: ReactNode }) {
  await requireActivo();
  return children;
}
