"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { hayFiltros, SIN_FILTROS, urlAusencias, type FiltrosAusencias as Filtros } from "@/lib/ausencias/filtros";
import { copyAusencias } from "@/lib/copy/ausencias";
import { copyLicencias } from "@/lib/copy/licencias";
import type { Opcion } from "@/lib/legajo/laborales";
import { LICENCIA_TIPOS } from "@/lib/licencias/tipos";

const t = copyAusencias.filtros;
const TIPOS = LICENCIA_TIPOS.map((tipo) => ({ value: tipo, label: copyLicencias.tipos[tipo] }));

type FiltrosAusenciasProps = { mes: string; filtros: Filtros; opciones: { area: Opcion[]; sucursal: Opcion[] } };

// The filters, like those of Legajos. Each change goes to the URL and the
// server answers with the filtered month; until then the controls already
// show the choice.
export function FiltrosAusencias({ mes, filtros, opciones }: FiltrosAusenciasProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [elegidos, setElegidos] = useOptimistic(filtros);
  const aplicar = (nuevos: Filtros) =>
    startTransition(() => {
      setElegidos(nuevos);
      router.push(urlAusencias(mes, nuevos), { scroll: false });
    });

  return (
    <div role="search" aria-label={t.label} className="flex flex-col gap-3">
      <div className="grid items-end gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
        <Select
          label={t.area}
          placeholder={t.todas}
          value={elegidos.area}
          onChange={(event) => aplicar({ ...elegidos, area: event.target.value })}
          options={opciones.area}
        />
        <Select
          label={t.sucursal}
          placeholder={t.todas}
          value={elegidos.sucursal}
          onChange={(event) => aplicar({ ...elegidos, sucursal: event.target.value })}
          options={opciones.sucursal}
        />
        <Select
          label={t.tipo}
          placeholder={t.todos}
          value={elegidos.tipo}
          onChange={(event) => aplicar({ ...elegidos, tipo: LICENCIA_TIPOS.find((tipo) => tipo === event.target.value) ?? "" })}
          options={TIPOS}
        />
      </div>
      {hayFiltros(elegidos) ? (
        <div>
          <Button variant="secondary" onClick={() => aplicar(SIN_FILTROS)}>
            {t.limpiar}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
