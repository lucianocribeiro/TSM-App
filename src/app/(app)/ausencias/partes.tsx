import { StatusBadge } from "@/components/ui/StatusBadge";
import type { FilaCalendario } from "@/lib/ausencias/calendario";
import { copyAusencias } from "@/lib/copy/ausencias";
import { copy } from "@/lib/copy/es-AR";
import { formatCopy } from "@/lib/copy/format";

// What the calendar and the narrow list share.

const t = copyAusencias;

// The Admin's detail of a leave.
export const rutaLicencia = (id: string) => `/aprobaciones/licencias/${id}`;

// Área and Sucursal of a person, and whether the account is deactivated.
export function DatosPersona({ fila }: { fila: FilaCalendario }) {
  const sinDato = copy.legajos.sinDato;
  return (
    <>
      <span className="text-[12px] text-ink-soft">{formatCopy(t.ubicacion, { area: fila.area ?? sinDato, sucursal: fila.sucursal ?? sinDato })}</span>
      {fila.desactivada ? <StatusBadge label={t.desactivada} tone="secondary" /> : null}
    </>
  );
}
