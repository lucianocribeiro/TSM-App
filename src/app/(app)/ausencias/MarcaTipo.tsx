import { cx } from "@/components/ui/cx";
import type { LicenciaTipo } from "@/lib/licencias/tipos";

// The mark of each type of leave (10x10), told apart by its shape: sun,
// cross, page with lines, two rings, heart and ribbon.
const MARCAS: Record<LicenciaTipo, string> = {
  vacaciones: "M5 3a2 2 0 1 1 0 4a2 2 0 1 1 0-4M5 .7v.6M5 8.7v.6M.7 5h.6M8.7 5h.6M2 2l.4.4M7.6 7.6l.4.4M8 2l-.4.4M2.4 7.6l-.4.4",
  salud: "M5 1.2v7.6M1.2 5h7.6",
  examen: "M2 1h6v8h-6zM3.8 3.6h2.4M3.8 6h2.4",
  matrimonio: "M3.4 2.6a2.4 2.4 0 1 1 0 4.8a2.4 2.4 0 1 1 0-4.8M6.6 2.6a2.4 2.4 0 1 1 0 4.8a2.4 2.4 0 1 1 0-4.8",
  maternidad_paternidad: "M5 8.6l-3.4-3.5a2 2 0 0 1 3.4-2.3a2 2 0 0 1 3.4 2.3z",
  fallecimiento_familiar: "M2.6 9l4.2-6a1.9 1.9 0 1 0-3.6 0l4.2 6",
};

// Color comes in three looks on top of the mark; ink on all of them.
export const FONDO_TIPO: Record<LicenciaTipo, string> = {
  vacaciones: "border-accent bg-accent-soft",
  salud: "border-ink-soft bg-surface",
  examen: "border-ink-soft bg-line-soft",
  matrimonio: "border-accent bg-surface",
  maternidad_paternidad: "border-dashed border-accent bg-accent-soft",
  fallecimiento_familiar: "border-dashed border-ink-soft bg-line-soft",
};

export function MarcaTipo({ tipo, className }: { tipo: LicenciaTipo; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 10 10"
      className={cx("size-3 shrink-0", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={MARCAS[tipo]} />
    </svg>
  );
}
