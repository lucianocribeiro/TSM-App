// Comunicados copy (F3-08) of what every active account sees: its list, the
// detail and the attachments. What only an Admin sees is in
// src/lib/copy/comunicados-admin.ts.

export type CopyComunicados = {
  kicker: string;
  title: string;
  lista: string;
  vacio: string;
  // {n}: how many.
  sinLeerTotal: string;
  sinLeer: string;
  // {fecha}: dd/mm/aaaa, HH:mm.
  publicado: string;
  editado: string;
  adjunto: string;
  adjuntos: string;
  detalle: {
    title: string;
    volver: string;
    adjuntos: string;
    // {n}: its place in the list, {formato}: PDF, JPG or PNG.
    adjuntoN: string;
    ver: string;
    verLabel: string;
  };
  errors: { listaFallo: string; detalleFallo: string; leerFallo: string; verFallo: string; noEncontrado: string };
};

export const copyComunicados: CopyComunicados = {
  kicker: "Portal del empleado",
  title: "Comunicados",
  lista: "Tus comunicados, del más nuevo al más viejo",
  vacio: "No tenés comunicados.",
  sinLeerTotal: "{n} sin leer",
  sinLeer: "Sin leer",
  publicado: "Publicado el {fecha}",
  editado: "Editado el {fecha}",
  adjunto: "1 adjunto",
  adjuntos: "{n} adjuntos",
  detalle: {
    title: "Comunicado",
    volver: "Volver",
    adjuntos: "Adjuntos",
    adjuntoN: "Adjunto {n} ({formato})",
    ver: "Ver",
    verLabel: "Ver el adjunto {n}",
  },
  errors: {
    listaFallo: "No pudimos cargar tus comunicados. Actualizá la página para volver a intentar.",
    detalleFallo: "No pudimos cargar este comunicado. Actualizá la página para volver a intentar.",
    leerFallo: "No pudimos marcar el comunicado como leído.",
    verFallo: "No pudimos abrir el adjunto. Intentá de nuevo.",
    noEncontrado: "No encontramos este comunicado.",
  },
};
