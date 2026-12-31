import Link from "next/link";
import { cx } from "@/components/ui/cx";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { requireActivo } from "@/lib/auth/require-role";
import { listarRecibidos } from "@/lib/comunicados/datos";
import { COMUNICADOS_PATH, type ComunicadoRecibido } from "@/lib/comunicados/tipos";
import { textoAdjuntos, textosFechas } from "@/lib/comunicados/vista";
import { copyComunicados } from "@/lib/copy/comunicados";
import { formatCopy } from "@/lib/copy/format";
import { createClient } from "@/lib/supabase/server";
import { Contenido, Fallo } from "./partes";
import { EnlaceGestionar } from "./SoloAdmin";

const t = copyComunicados;

// The announcements addressed to the caller, newest first (PRD Fase 3 §4.7).
// An Admin sees here only their own too; the rest are in the management page.
export default async function ComunicadosPage() {
  const yo = await requireActivo();
  const comunicados = await listarRecibidos(await createClient(), yo.id);
  return (
    <>
      <PageHeader kicker={t.kicker} title={t.title} actions={yo.role === "admin" ? <EnlaceGestionar /> : undefined} />
      <Contenido>
        {comunicados === null ? (
          <Fallo>{t.errors.listaFallo}</Fallo>
        ) : comunicados.length === 0 ? (
          <Panel data-testid="comunicados-vacio">
            <p className="text-ink-soft">{t.vacio}</p>
          </Panel>
        ) : (
          <>
            <p data-testid="comunicados-sin-leer" className="text-ink-soft">
              {formatCopy(t.sinLeerTotal, { n: String(comunicados.filter((comunicado) => !comunicado.leido).length) })}
            </p>
            <ul aria-label={t.lista} className="rounded-md border border-line bg-surface">
              {comunicados.map((comunicado) => (
                <Fila key={comunicado.id} comunicado={comunicado} />
              ))}
            </ul>
          </>
        )}
      </Contenido>
    </>
  );
}

// Unread: a labelled badge and a heavier title, not only a color.
function Fila({ comunicado }: { comunicado: ComunicadoRecibido }) {
  const adjuntos = textoAdjuntos(comunicado.adjuntos);
  return (
    <li data-testid="comunicado" data-leido={comunicado.leido} className="border-b border-line-soft last:border-b-0">
      <Link
        href={`${COMUNICADOS_PATH}/${comunicado.id}`}
        prefetch={false}
        className="flex flex-col gap-2 px-[18px] py-[14px] text-ink no-underline transition-colors hover:bg-accent-soft sm:flex-row sm:items-center sm:justify-between"
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className={cx("text-[15px] [overflow-wrap:anywhere]", !comunicado.leido && "font-semibold")}>{comunicado.titulo}</span>
          <span className="flex flex-wrap gap-x-4 text-[13px] tabular-nums text-ink-soft">
            {textosFechas(comunicado).map((texto) => (
              <span key={texto}>{texto}</span>
            ))}
            {adjuntos ? <span>{adjuntos}</span> : null}
          </span>
        </span>
        {comunicado.leido ? null : <StatusBadge label={t.sinLeer} className="shrink-0 self-start whitespace-nowrap sm:self-center" />}
      </Link>
    </li>
  );
}
