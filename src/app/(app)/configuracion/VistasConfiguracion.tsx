import { SegmentedNav } from "@/components/ui/SegmentedNav";
import { copyRecibos } from "@/lib/copy/recibos";

// The views of Configuración (CR-10): the lists, and who receives payslips.
export function VistasConfiguracion({ actual }: { actual: "listas" | "recibos" }) {
  const v = copyRecibos.inclusion.vistas;
  return (
    <SegmentedNav
      label={v.label}
      actual={actual}
      items={[
        { key: "listas", href: "/configuracion", label: v.listas },
        { key: "recibos", href: "/configuracion/recibos", label: v.recibos },
      ]}
    />
  );
}
