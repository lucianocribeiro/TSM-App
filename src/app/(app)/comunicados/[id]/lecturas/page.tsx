import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { buttonClassName } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { requireRole } from "@/lib/auth/require-role";
import { textoLeidoPor } from "@/lib/comunicados/admin/alcance";
import { cargarLecturas } from "@/lib/comunicados/admin/datos";
import { GESTION_PATH } from "@/lib/comunicados/admin/tipos";
import { copyComunicados } from "@/lib/copy/comunicados";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { formatCopy } from "@/lib/copy/format";
import { formatearFechaHora } from "@/lib/format/fecha";
import { Contenido, Fallo } from "../../partes";

const t = copyComunicadosAdmin;
const FILA = "flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-line-soft py-2 last:border-b-0";

// Who read the current version and who is missing, of the active accounts
// that see it today.
export default async function LecturasPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const lecturas = await cargarLecturas(id);
  if (lecturas === "no-encontrado") notFound();
  return (
    <>
      <PageHeader
        kicker={t.gestion.title}
        title={t.lecturas.title}
        actions={
          <Link href={GESTION_PATH} className={buttonClassName("secondary")}>
            {copyComunicados.detalle.volver}
          </Link>
        }
      />
      <Contenido>
        {lecturas === null ? (
          <Fallo>{t.lecturas.fallo}</Fallo>
        ) : (
          <>
            <Panel className="flex flex-col gap-1.5">
              <h2 className="text-[26px] font-normal leading-[1.15] [overflow-wrap:anywhere]">{lecturas.titulo}</h2>
              <p data-testid="leido-por" className="tabular-nums text-ink-soft">
                {textoLeidoPor(lecturas.leyeron.length, lecturas.leyeron.length + lecturas.faltan.length)}
              </p>
            </Panel>
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <Panel data-testid="leyeron" className="flex flex-col gap-3">
                <h3 className="text-[24px] font-normal leading-[1.1]">{t.lecturas.leyeron}</h3>
                {lecturas.leyeron.length === 0 ? <p className="text-ink-soft">{t.lecturas.nadieLeyo}</p> : null}
                <ul>
                  {lecturas.leyeron.map(({ nombre, leidoEn }, i) => (
                    <li key={i} className={FILA}>
                      <span className="[overflow-wrap:anywhere]">{nombre}</span>
                      <span className="text-[13px] tabular-nums text-ink-soft">
                        {formatCopy(t.lecturas.leido, { fecha: formatearFechaHora(leidoEn) })}
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
              <Panel data-testid="faltan" className="flex flex-col gap-3">
                <h3 className="text-[24px] font-normal leading-[1.1]">{t.lecturas.faltan}</h3>
                {lecturas.faltan.length === 0 ? <p className="text-ink-soft">{t.lecturas.nadieFalta}</p> : null}
                <ul>
                  {lecturas.faltan.map((nombre, i) => (
                    <li key={i} className={FILA}>
                      <span className="[overflow-wrap:anywhere]">{nombre}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>
          </>
        )}
      </Contenido>
    </>
  );
}
