import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireRole } from "@/lib/auth/require-role";
import { cargarEdicion } from "@/lib/comunicados/admin/datos";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { ComunicadoForm } from "../../gestion/ComunicadoForm";
import { Contenido, Fallo } from "../../partes";

const t = copyComunicadosAdmin;

export default async function EditarComunicadoPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const datos = await cargarEdicion(id);
  if (datos === "no-encontrado") notFound();
  return (
    <>
      <PageHeader kicker={t.gestion.title} title={t.formulario.editar} />
      <Contenido>{datos ? <ComunicadoForm {...datos} /> : <Fallo>{t.formulario.fallo}</Fallo>}</Contenido>
    </>
  );
}
