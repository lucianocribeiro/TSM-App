// Comunicados copy of the Admin screens (F3-08): the management list, the
// form, the reads and the delete dialog. Admin only: no employee screen
// imports it (ESLint and scripts/bundle-mi-legajo.mjs check it). What both
// sides show (dates, attachments) is in src/lib/copy/comunicados.ts.

export type CopyComunicadosAdmin = {
  kicker: string;
  gestionar: string;
  recibidos: string;
  gestion: { title: string; lista: string; vacio: string; nuevo: string; editar: string; editarLabel: string; borrarLabel: string; fallo: string };
  audiencia: { todas: string; area: string; sucursal: string; persona: string; personas: string; sinNombre: string };
  // {x}: who read it, {y}: the active accounts that see it today.
  leidoPor: string;
  formulario: {
    nuevo: string;
    editar: string;
    fallo: string;
    titulo: string;
    cuerpo: string;
    // {n} of {max}.
    contador: string;
    audiencia: string;
    opciones: { todas: string; area: string; sucursal: string; personas: string };
    area: string;
    sucursal: string;
    elegi: string;
    personas: string;
    buscar: string;
    buscarHint: string;
    sinResultados: string;
    masResultados: string;
    resultados: string;
    elegidas: string;
    numeroLegajo: string;
    agregar: string;
    agregarLabel: string;
    quitar: string;
    quitarLabel: string;
    desactivada: string;
    adjuntos: string;
    adjuntosHint: string;
    adjuntosLabel: string;
    adjuntar: string;
    adjuntosActuales: string;
    adjuntosNuevos: string;
    cancelar: string;
    publicar: string;
    guardar: string;
    subiendo: string;
    enviando: string;
  };
  confirmarEdicion: { title: string; body: string; confirmar: string };
  borrar: { abrir: string; title: string; body: string; confirmar: string; enviando: string; volver: string };
  lecturas: { title: string; leyeron: string; faltan: string; nadieLeyo: string; nadieFalta: string; leido: string; fallo: string };
  exito: { publicado: string; editado: string; borrado: string };
  errors: {
    tituloRequerido: string;
    tituloLargo: string;
    cuerpoRequerido: string;
    cuerpoLargo: string;
    audienciaInvalida: string;
    areaRequerida: string;
    sucursalRequerida: string;
    destinatariosRequeridos: string;
    destinatarioInvalido: string;
    personasDesactivadas: string;
    limiteAdjuntos: string;
    // {archivo}, {error}.
    archivo: string;
    nombreAdjuntoInvalido: string;
    archivoInexistente: string;
    // {archivo}.
    subirPublicar: string;
    subirEditar: string;
    prepararFallo: string;
    descartarFallo: string;
    noEncontrado: string;
    yaPublicado: string;
    publicarFallo: string;
    publicarSinRespuesta: string;
    editarFallo: string;
    editarSinRespuesta: string;
    borrarFallo: string;
  };
};

export const copyComunicadosAdmin: CopyComunicadosAdmin = {
  kicker: "Administración",
  gestionar: "Gestionar",
  recibidos: "Mis comunicados",
  gestion: {
    title: "Gestión de comunicados",
    lista: "Todos los comunicados, del más nuevo al más viejo",
    vacio: "Todavía no hay comunicados publicados.",
    nuevo: "Nuevo comunicado",
    editar: "Editar",
    editarLabel: "Editar «{titulo}»",
    borrarLabel: "Borrar «{titulo}»",
    fallo: "No pudimos cargar los comunicados. Actualizá la página para volver a intentar.",
  },
  audiencia: {
    todas: "Todas las cuentas",
    area: "Área: {nombre}",
    sucursal: "Sucursal: {nombre}",
    persona: "1 persona",
    personas: "{n} personas",
    sinNombre: "Sin nombre cargado",
  },
  leidoPor: "Leído por {x} de {y}",
  formulario: {
    nuevo: "Nuevo comunicado",
    editar: "Editar comunicado",
    fallo: "No pudimos cargar el formulario. Actualizá la página para volver a intentar.",
    titulo: "Título",
    cuerpo: "Texto",
    contador: "{n} de {max} caracteres",
    audiencia: "¿Quiénes lo ven?",
    opciones: { todas: "Todas las cuentas", area: "Un Área", sucursal: "Una Sucursal", personas: "Personas elegidas" },
    area: "Área",
    sucursal: "Sucursal",
    elegi: "Elegí una opción",
    personas: "Personas",
    buscar: "Buscar por nombre",
    buscarHint: "Escribí parte del nombre para ver las cuentas activas.",
    sinResultados: "No encontramos cuentas activas con ese nombre.",
    masResultados: "Hay más resultados. Escribí más letras para acortar la lista.",
    resultados: "Resultados de la búsqueda",
    elegidas: "Personas elegidas",
    numeroLegajo: "Legajo {n}",
    agregar: "Agregar",
    agregarLabel: "Agregar a {nombre}",
    quitar: "Quitar",
    quitarLabel: "Quitar {nombre}",
    desactivada: "Desactivada",
    adjuntos: "Adjuntos",
    adjuntosHint: "Hasta {max} archivos PDF, JPG o PNG, de 10 MB como máximo cada uno.",
    adjuntosLabel: "Elegir archivos para adjuntar",
    adjuntar: "Agregar archivos",
    adjuntosActuales: "Adjuntos actuales",
    adjuntosNuevos: "Archivos para agregar",
    cancelar: "Cancelar",
    publicar: "Publicar",
    guardar: "Guardar cambios",
    subiendo: "Subiendo archivos…",
    enviando: "Guardando…",
  },
  confirmarEdicion: {
    title: "Guardar cambios",
    body: "Al guardar, el comunicado vuelve a quedar sin leer para todos y se avisa de nuevo.",
    confirmar: "Guardar y avisar",
  },
  borrar: {
    abrir: "Borrar",
    title: "Borrar comunicado",
    body: "Se va a borrar para todos, con sus adjuntos. No se puede deshacer.",
    confirmar: "Borrar para todos",
    enviando: "Borrando…",
    volver: "Volver",
  },
  lecturas: {
    title: "Lecturas",
    leyeron: "Lo leyeron",
    faltan: "Faltan leerlo",
    nadieLeyo: "Todavía no lo leyó nadie.",
    nadieFalta: "No falta nadie.",
    leido: "Leído el {fecha}",
    fallo: "No pudimos cargar las lecturas. Actualizá la página para volver a intentar.",
  },
  exito: {
    publicado: "Publicaste el comunicado.",
    editado: "Guardaste los cambios. El comunicado quedó sin leer y avisamos de nuevo.",
    borrado: "Borraste el comunicado.",
  },
  errors: {
    tituloRequerido: "Escribí un título.",
    tituloLargo: "El título puede tener hasta {max} caracteres.",
    cuerpoRequerido: "Escribí el texto del comunicado.",
    cuerpoLargo: "El texto puede tener hasta {max} caracteres.",
    audienciaInvalida: "Revisá quiénes ven el comunicado y volvé a intentar.",
    areaRequerida: "Elegí un Área.",
    sucursalRequerida: "Elegí una Sucursal.",
    destinatariosRequeridos: "Elegí al menos una persona.",
    destinatarioInvalido: "Alguna de las personas elegidas ya no tiene la cuenta activa. Actualizá la página y quitala.",
    personasDesactivadas: "Quitá a las personas desactivadas antes de guardar.",
    limiteAdjuntos: "Podés adjuntar hasta 5 archivos.",
    archivo: "«{archivo}»: {error}",
    nombreAdjuntoInvalido: "El nombre de alguno de los archivos no es válido. Cambiale el nombre y volvé a adjuntarlo.",
    archivoInexistente: "Alguno de los adjuntos ya no está disponible. Actualizá la página y volvé a intentar.",
    subirPublicar: "No pudimos subir «{archivo}». No se publicó el comunicado. Volvé a intentar.",
    subirEditar: "No pudimos subir «{archivo}». No se guardaron los cambios. Volvé a intentar.",
    prepararFallo: "No pudimos preparar los adjuntos. Volvé a intentar en unos minutos.",
    descartarFallo: "No pudimos descartar los archivos subidos. Se van a borrar solos más tarde.",
    noEncontrado: "No encontramos este comunicado. Puede que otro administrador lo haya borrado.",
    yaPublicado: "Este comunicado ya se había publicado. Fijate en «Gestión de comunicados».",
    publicarFallo: "No pudimos publicar el comunicado. Volvé a intentar en unos minutos.",
    publicarSinRespuesta: "No pudimos confirmar la publicación. Fijate en «Gestión de comunicados» si quedó antes de volver a intentar.",
    editarFallo: "No pudimos guardar los cambios. Volvé a intentar en unos minutos.",
    editarSinRespuesta: "No pudimos confirmar los cambios. Fijate cómo quedó el comunicado antes de volver a intentar.",
    borrarFallo: "No pudimos borrar el comunicado. Actualizá la página y fijate si sigue antes de volver a intentar.",
  },
};
