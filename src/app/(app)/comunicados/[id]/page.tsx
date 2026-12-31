import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { buttonClassName } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { requireActivo } from "@/lib/auth/require-role";
import { cargarComunicado } from "@/lib/comunicados/datos";
import { COMUNICADOS_PATH } from "@/lib/comunicados/tipos";
import { textosFechas } from "@/lib/comunicados/vista";
import { copyComunicados } from "@/lib/copy/comunicados";
import { DESDE_AVISO } from "@/lib/notificaciones/tipos";
import { createClient } from "@/lib/supabase/server";
import { Contenido, Fallo } from "../partes";
import { AccionesDetalle } from "../SoloAdmin";
import { Adjuntos } from "./Adjuntos";
import { MarcarLeido } from "./MarcarLeido";

const t = copyComunicados;

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

// One announcement: its text as written (plain text) and its attachments.
// Opening it marks it read. An Admin opens any, from the management page;
// anyone else, only the ones addressed to them. The rest are the same 404,
// except from a notification, which leads to the list instead.
export default async function ComunicadoPage({ params, searchParams }: Props) {
  const yo = await requireActivo();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const comunicado = await cargarComunicado(await createClient(), yo.id, id);
  if (comunicado === "no-encontrado") {
    if ((await searchParams)[DESDE_AVISO] !== undefined) redirect(COMUNICADOS_PATH);
    notFound();
  }
  return (
    <>
      <PageHeader
        kicker={t.title}
        title={t.detalle.title}
        actions={
          <>
            <Link href={COMUNICADOS_PATH} className={buttonClassName("secondary")}>
              {t.detalle.volver}
            </Link>
            {comunicado && yo.role === "admin" ? <AccionesDetalle id={comunicado.id} /> : null}
          </>
        }
      />
      <Contenido>
        {comunicado === null ? (
          <Fallo>{t.errors.detalleFallo}</Fallo>
        ) : (
          <>
            {comunicado.porLeer ? <MarcarLeido comunicadoId={comunicado.id} /> : null}
            <Panel className="flex max-w-[860px] flex-col gap-[18px]">
              <div className="flex flex-col gap-1.5">
                <h2 className="text-[26px] font-normal leading-[1.15] [overflow-wrap:anywhere]">{comunicado.titulo}</h2>
                <p className="flex flex-wrap gap-x-4 text-[13px] tabular-nums text-ink-soft">
                  {textosFechas(comunicado).map((texto) => (
                    <span key={texto}>{texto}</span>
                  ))}
                </p>
              </div>
              <p data-testid="comunicado-cuerpo" className="whitespace-pre-wrap text-[15px] leading-relaxed [overflow-wrap:anywhere]">
                {comunicado.cuerpo}
              </p>
            </Panel>
            {comunicado.adjuntos.length > 0 ? <Adjuntos adjuntos={comunicado.adjuntos} /> : null}
          </>
        )}
      </Contenido>
    </>
  );
}
