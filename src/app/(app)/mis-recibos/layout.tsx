import type { ReactNode } from "react";
import { requireActivo } from "@/lib/auth/require-role";

// Any active account (CR-8, D4: Empleados and Admins have receipts, each
// only their own). The check runs here, outside the segment's loading
// boundary, so a refused session gets a plain redirect before anything is
// streamed. The page checks again before reading data, and every action
// checks on its own.
export default async function MisRecibosLayout({ children }: { children: ReactNode }) {
  await requireActivo();
  return children;
}
