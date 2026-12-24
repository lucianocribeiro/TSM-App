import type { Empleado } from "@/lib/aprobaciones/bandeja-datos";
import type { LicenciaDetalle, LicenciaResumen } from "../tipos";

// What the Admin's screens show (F3-05). No storage path goes to the
// browser: a proof is opened by its id.

export type LicenciaAdminDetalle = Omit<LicenciaDetalle, "historial" | "cargadaPorAdmin" | "motivoPedido"> & {
  creadaEn: string;
  empleado: Empleado;
  // The signed-in Admin's own leave: shown, never decided by them.
  propia: boolean;
  // Who entered it, when an Admin did.
  cargadaPor: string | null;
  historial: (LicenciaDetalle["historial"][number] & { actor: string })[];
};

export type LicenciaLegajo = Omit<LicenciaResumen, "motivoPedido">;
