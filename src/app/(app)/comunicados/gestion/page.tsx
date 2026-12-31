import Link from "next/link";
import { Banner } from "@/components/ui/Banner";
import { buttonClassName } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { requireRole } from "@/lib/auth/require-role";
import { textoLeidoPor } from "@/lib/comunicados/admin/alcance";
import { cargarGestion } from "@/lib/comunicados/admin/datos";
import { barrerAlEntrar } from "@/lib/comunicados/admin/limpieza";
import type { ComunicadoGestion } from "@/lib/comunicados/admin/tipos";
import { COMUNICADOS_PATH } from "@/lib/comunicados/tipos";
import { textosFechas } from "@/lib/comunicados/vista";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { formatCopy } from "@/lib/copy/format";
import { createClient } from "@/lib/supabase/server";
import { ListaAdjuntos } from "../ListaAdjuntos";
import { Contenido, Fallo } from "../partes";
import { BotonBorrar } from "../SoloAdmin";

const t = copyComunicadosAdmin;

// Every announcement, for the Admin. Opening it also sweeps the files no
// announcement names; that never stops the page.
export default async function GestionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole("admin");
  const { aviso } = await searchParams;
  const [comunicados] = await Promise.all([cargarGestion(), barrerAlEntrar(await createClient())]);
  const exito = typeof aviso === "string" && Object.hasOwn(t.exito, aviso) ? t.exito[aviso as keyof typeof t.exito] : null;
  return (
    <>
      <PageHeader
        kicker={t.kicker}
        title={t.gestion.title}
        actions={
          <>
            <Link href={COMUNICADOS_PATH} className={buttonClassName("secondary")}>
              {t.recibidos}
            </Link>
            <Link href={`${COMUNICADOS_PATH}/nuevo`} className={buttonClassName()}>
              {t.gestion.nuevo}
            </Link>
          </>
        }
      />
      <Contenido>
        {exito ? (
          <div data-testid="aviso-comunicados">
            <Banner>{exito}</Banner>
          </div>
        ) : null}
        {comunicados === null ? (
          <Fallo>{t.gestion.fallo}</Fallo>
        ) : comunicados.length === 0 ? (
          <Panel data-testid="gestion-vacio">
            <p className="text-ink-soft">{t.gestion.vacio}</p>
          </Panel>
        ) : (
          <ul aria-label={t.gestion.lista} className="rounded-md border border-line bg-surface">
            {comunicados.map((comunicado) => (
              <Fila key={comunicado.id} comunicado={comunicado} />
            ))}
          </ul>
        )}
      </Contenido>
    </>
  );
}

function Fila({ comunicado }: { comunicado: ComunicadoGestion }) {
  const ruta = `${COMUNICADOS_PATH}/${comunicado.id}`;
  return (
    <li
      data-testid="comunicado-gestion"
      className="flex flex-col gap-3 border-b border-line-soft px-[18px] py-[14px] last:border-b-0 lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <Link href={ruta} prefetch={false} className="text-[15px] [overflow-wrap:anywhere]">
          {comunicado.titulo}
        </Link>
        <p className="text-[14px] [overflow-wrap:anywhere]">{comunicado.audiencia}</p>
        <p className="flex flex-wrap gap-x-4 text-[13px] tabular-nums text-ink-soft">
          {textosFechas(comunicado).map((texto) => (
            <span key={texto}>{texto}</span>
          ))}
        </p>
        {comunicado.adjuntos.length > 0 ? <ListaAdjuntos adjuntos={comunicado.adjuntos} compacta /> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Link href={`${ruta}/lecturas`} prefetch={false} className="basis-full text-[14px] tabular-nums lg:mr-2 lg:basis-auto">
          {textoLeidoPor(comunicado.leyeron, comunicado.alcance)}
        </Link>
        <Link
          href={`${ruta}/editar`}
          prefetch={false}
          aria-label={formatCopy(t.gestion.editarLabel, { titulo: comunicado.titulo })}
          className={buttonClassName("secondary")}
        >
          {t.gestion.editar}
        </Link>
        <BotonBorrar id={comunicado.id} titulo={formatCopy(t.gestion.borrarLabel, { titulo: comunicado.titulo })} />
      </div>
    </li>
  );
}
