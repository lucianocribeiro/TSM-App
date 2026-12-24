import { cx } from "@/components/ui/cx";
import { copyLicencias } from "@/lib/copy/licencias";
import type { LicenciaEstado } from "@/lib/licencias/tipos";

// The mark of each state (10x10), told apart by its shape and not only by
// its color: ring, exclamation, check, cross and dash.
const MARCAS: Record<LicenciaEstado, string> = {
  pendiente: "M5 1.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7",
  comprobante_pedido: "M5 1v5M5 8.6v.2",
  aprobada: "M1.2 5.4l2.6 2.6l5-6",
  rechazada: "M1.8 1.8l6.4 6.4M8.2 1.8l-6.4 6.4",
  cancelada: "M1.5 5h7",
};

const ATENUADOS: readonly LicenciaEstado[] = ["rechazada", "cancelada"];

// Looks like StatusBadge, with the state's own mark instead of the dot.
// etiqueta: other words for the state (the Admin's screens).
export function EstadoLicencia({ estado, etiqueta }: { estado: LicenciaEstado; etiqueta?: string }) {
  return (
    <span
      data-testid="estado-licencia"
      data-estado={estado}
      className={cx(
        "inline-flex items-center gap-[7px] whitespace-nowrap rounded-md border px-[9px] py-[3px] text-[11.5px] text-ink",
        estado === "comprobante_pedido" ? "border-accent bg-accent-soft" : "border-line",
      )}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 10 10"
        className={cx("size-2.5 shrink-0", ATENUADOS.includes(estado) ? "text-ink-soft" : "text-accent-deep")}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={MARCAS[estado]} />
      </svg>
      {etiqueta ?? copyLicencias.estados[estado]}
    </span>
  );
}
