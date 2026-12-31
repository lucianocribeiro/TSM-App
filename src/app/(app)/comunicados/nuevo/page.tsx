import { PageHeader } from "@/components/ui/PageHeader";
import { requireRole } from "@/lib/auth/require-role";
import { cargarOpciones } from "@/lib/comunicados/admin/datos";
import { copyComunicadosAdmin } from "@/lib/copy/comunicados-admin";
import { ComunicadoForm } from "../gestion/ComunicadoForm";
import { Contenido, Fallo } from "../partes";

const t = copyComunicadosAdmin;

export default async function NuevoComunicadoPage() {
  await requireRole("admin");
  const opciones = await cargarOpciones();
  return (
    <>
      <PageHeader kicker={t.gestion.title} title={t.formulario.nuevo} />
      <Contenido>{opciones ? <ComunicadoForm opciones={opciones} comunicado={null} /> : <Fallo>{t.formulario.fallo}</Fallo>}</Contenido>
    </>
  );
}
