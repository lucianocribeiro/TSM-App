import Link from "next/link";
import { cx } from "@/components/ui/cx";
import { nombreBarra, type FilaCalendario, type LicenciaMes } from "@/lib/ausencias/calendario";
import type { Dia } from "@/lib/ausencias/mes";
import { copyAusencias } from "@/lib/copy/ausencias";
import { formatCopy } from "@/lib/copy/format";
import { copyLicencias } from "@/lib/copy/licencias";
import { FONDO_TIPO, MarcaTipo } from "./MarcaTipo";
import { DatosPersona, rutaLicencia } from "./partes";

const t = copyAusencias;

// A 31-day month at these widths fits beside the menu on a 1280px screen;
// on narrower ones the box scrolls and the names stay in view.
const ANCHO_NOMBRE = 190;
const ANCHO_DIA = 25;

const fondoDia = (dia: Dia) => (dia.hoy ? "bg-accent-soft" : dia.finDeSemana ? "bg-line-soft" : undefined);
const CELDA_NOMBRE = "sticky left-0 z-[2] border-r border-line bg-surface text-left font-normal";

// The month on wide screens: a table with a row per person and a column per
// day. A leave is one link, placed in the cell of its first day and as wide
// as its days.
export function CalendarioMes({ label, mes, dias, filas }: { label: string; mes: string; dias: Dia[]; filas: FilaCalendario[] }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      data-testid="calendario"
      style={{ scrollPaddingLeft: ANCHO_NOMBRE }}
      className="hidden overflow-x-auto rounded-md border border-line bg-surface nav:block"
    >
      <table
        style={{ minWidth: ANCHO_NOMBRE + ANCHO_DIA * dias.length }}
        className="w-full table-fixed border-separate border-spacing-0 text-[13px]"
      >
        <colgroup>
          <col style={{ width: ANCHO_NOMBRE }} />
          {dias.map((dia) => (
            <col key={dia.numero} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={cx(CELDA_NOMBRE, "border-b px-3 py-2 text-[10.5px] uppercase tracking-[.16em] text-ink-soft")}>
              {t.persona}
            </th>
            {dias.map((dia) => (
              <th
                key={dia.numero}
                scope="col"
                data-testid={dia.hoy ? "dia-hoy" : undefined}
                aria-current={dia.hoy ? "date" : undefined}
                className={cx(
                  "relative border-b border-line p-0 py-1.5 text-center text-[11px] leading-tight lining-nums tabular-nums",
                  dia.hoy ? "font-semibold text-ink shadow-[inset_0_2px_0_var(--accent)]" : "font-normal text-ink-soft",
                  fondoDia(dia),
                )}
              >
                <span className="sr-only">
                  {dia.hoy ? formatCopy(t.diaHoy, { dia: `${dia.nombre} ${dia.numero}` }) : `${dia.nombre} ${dia.numero}`}
                </span>
                <span aria-hidden="true" className="block text-[9.5px] uppercase">
                  {dia.nombre.charAt(0)}
                </span>
                <span aria-hidden="true">{dia.numero}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila) => (
            <tr key={fila.empleadoId} data-testid="ausencia-fila">
              <th scope="row" className={cx(CELDA_NOMBRE, "border-b border-b-line-soft px-3 py-2 align-middle")}>
                <span className="flex flex-col items-start gap-0.5">
                  <span className="w-full break-words leading-snug">{fila.nombre}</span>
                  <DatosPersona fila={fila} />
                </span>
              </th>
              {dias.map((dia) => {
                const licencia = fila.licencias.find((candidata) => candidata.tramo.inicio === dia.numero);
                return (
                  <td
                    key={dia.numero}
                    className={cx("border-b border-l border-line-soft p-0", fondoDia(dia), licencia && "relative z-[1]")}
                  >
                    {licencia ? <Barra key={`${mes}-${licencia.id}`} persona={fila.nombre} licencia={licencia} /> : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// The full name when it fits, else the short form: beside the mark, or under
// it on a single day. An end that goes on in another month is left open.
function Barra({ persona, licencia }: { persona: string; licencia: LicenciaMes }) {
  const { inicio, fin, sigueAntes, sigueDespues } = licencia.tramo;
  const dias = fin - inicio + 1;
  const tipo = copyLicencias.tipos[licencia.tipo];
  const entra = tipo.length * 6.5 + 28 <= dias * ANCHO_DIA;
  const nombre = nombreBarra(persona, licencia);
  return (
    <Link
      href={rutaLicencia(licencia.id)}
      prefetch={false}
      aria-label={nombre}
      title={nombre}
      data-testid="barra"
      data-tipo={licencia.tipo}
      // Its cells, plus the 1px lines between them, less a small margin.
      style={{ width: `calc(${dias * 100}% + ${dias - 1}px - 2px)` }}
      className={cx(
        "absolute left-px top-1/2 flex h-[36px] -translate-y-1/2 items-center gap-1 overflow-hidden border text-[11px] leading-none text-ink no-underline hover:underline",
        dias === 1 ? "flex-col justify-center gap-0.5 text-[9.5px]" : "px-1.5",
        !sigueAntes && "rounded-l-md",
        !sigueDespues && "rounded-r-md",
        FONDO_TIPO[licencia.tipo],
        sigueAntes && "border-l-0",
        sigueDespues && "border-r-0",
      )}
    >
      <MarcaTipo tipo={licencia.tipo} />
      <span className="whitespace-nowrap">{entra ? tipo : t.abreviaturas[licencia.tipo]}</span>
    </Link>
  );
}
