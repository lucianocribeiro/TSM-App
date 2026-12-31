import "server-only";
import Link from "next/link";
import { buttonClassName } from "@/components/ui/Button";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { GESTION_PATH } from "@/lib/comunicados/admin/tipos";
import { COMUNICADOS_PATH } from "@/lib/comunicados/tipos";
import { BorrarComunicado } from "./BorrarComunicado";
import { borrarComunicado } from "./gestion/actions";

// What the shared pages (/comunicados and its detail) show only to an Admin.
// Rendered on the server and only for one: the Admin texts and the delete
// action reach the browser as props, never in the route's client chunks (the
// ESLint exception and the bundle check, as DatosLaboralesPropios).

const t = copyComunicadosAdmin;

export function EnlaceGestionar() {
  return (
    <Link href={GESTION_PATH} className={buttonClassName()}>
      {t.gestionar}
    </Link>
  );
}

export function BotonBorrar({ id, titulo }: { id: string; titulo?: string }) {
  return (
    <BorrarComunicado
      comunicadoId={id}
      label={titulo}
      textos={{ ...t.borrar, fallo: t.errors.borrarFallo }}
      borrar={borrarComunicado}
      destino={`${GESTION_PATH}?aviso=borrado`}
    />
  );
}

export function AccionesDetalle({ id }: { id: string }) {
  return (
    <>
      <Link href={`${COMUNICADOS_PATH}/${id}/lecturas`} prefetch={false} className={buttonClassName("secondary")}>
        {t.lecturas.title}
      </Link>
      <Link href={`${COMUNICADOS_PATH}/${id}/editar`} prefetch={false} className={buttonClassName("secondary")}>
        {t.gestion.editar}
      </Link>
      <BotonBorrar id={id} />
    </>
  );
}
