// Licencias copy of the Admin screens (F3-05): the Aprobaciones inbox and
// detail, and the Licencias section of an employee's legajo. Admin only: no
// employee screen imports it (scripts/bundle-mi-legajo.mjs checks it). What
// both sides show (types, states, dates) is in src/lib/copy/licencias.ts.

export type CopyLicenciasAdmin = {
  // The state comprobante_pedido, as the Admin reads it.
  esperandoComprobante: string;
  bandeja: {
    filtroLabel: string;
    filtros: { todas: string; legajo: string; licencias: string };
    // {tipo}: the leave's type.
    tipo: string;
    // {rango}, {dias}.
    fechas: string;
    tuPedido: string;
    tuPedidoNota: string;
  };
  detalle: {
    title: string;
    propio: string;
    cuentaInactiva: string;
    pedida: string;
    cargadaPor: string;
    nota: string;
    // {fecha}, {nombre}: a history line.
    linea: string;
    aprobar: string;
    rechazar: string;
    pedirComprobante: string;
  };
  aprobarDialogo: { title: string; body: string; confirmar: string; enviando: string };
  rechazarDialogo: { title: string; body: string; confirmar: string; enviando: string };
  comprobanteDialogo: { title: string; body: string; confirmar: string; enviando: string };
  motivo: { label: string; hint: string; volver: string };
  legajo: {
    title: string;
    vacio: string;
    propio: string;
    lista: string;
    cargar: string;
  };
  formulario: { title: string; nota: string; archivosHint: string; enviar: string };
  exito: {
    aprobada: string;
    rechazada: string;
    comprobantePedido: string;
    cargada: string;
    cargadaSinUno: string;
    cargadaSinVarios: string;
  };
  errors: {
    propia: string;
    cargarPropia: string;
    superpuesta: string;
    motivoLargo: string;
    noEncontrada: string;
    detalleFallo: string;
    listaFallo: string;
    aprobarFallo: string;
    rechazarFallo: string;
    pedirComprobanteFallo: string;
    cargarFallo: string;
    cargarSinRespuesta: string;
  };
};

export const copyLicenciasAdmin: CopyLicenciasAdmin = {
  esperandoComprobante: "Esperando comprobante",
  bandeja: {
    filtroLabel: "Filtrar por tipo",
    filtros: { todas: "Todas", legajo: "Cambios de legajo", licencias: "Licencias" },
    tipo: "Licencia: {tipo}",
    fechas: "{rango} · {dias}",
    tuPedido: "Tu pedido",
    tuPedidoNota: "Lo resuelve otro administrador.",
  },
  detalle: {
    title: "Pedido de licencia",
    propio: "Este pedido es tuyo. No podés resolverlo: tiene que hacerlo otro administrador.",
    cuentaInactiva: "La cuenta de esta persona está dada de baja. No va a recibir la notificación.",
    pedida: "Pedida el {fecha}",
    cargadaPor: "Cargada por {nombre} el {fecha}",
    nota: "Nota",
    linea: "{fecha} · {nombre}",
    aprobar: "Aprobar",
    rechazar: "Rechazar",
    pedirComprobante: "Pedir comprobante",
  },
  aprobarDialogo: {
    title: "Aprobar licencia",
    body: "Vas a aprobar la licencia de {nombre}: {tipo}, {rango}. No se puede deshacer.",
    confirmar: "Aprobar",
    enviando: "Aprobando…",
  },
  rechazarDialogo: {
    title: "Rechazar licencia",
    body: "La persona va a ver este motivo tal como lo escribas. No se puede deshacer.",
    confirmar: "Rechazar",
    enviando: "Rechazando…",
  },
  comprobanteDialogo: {
    title: "Pedir un comprobante",
    body: "La persona va a ver este motivo tal como lo escribas. Cuando adjunte el comprobante, el pedido vuelve a quedar pendiente.",
    confirmar: "Pedir comprobante",
    enviando: "Enviando…",
  },
  motivo: { label: "Motivo", hint: "Obligatorio. {n} de {max} caracteres.", volver: "Volver" },
  legajo: {
    title: "Licencias",
    vacio: "Esta persona no tiene licencias.",
    propio: "Tus licencias las pedís desde «Licencias», en el menú.",
    lista: "Licencias de esta persona",
    cargar: "Cargar licencia",
  },
  formulario: {
    title: "Cargar licencia",
    nota: "Nota (opcional). La persona la va a ver.",
    archivosHint: "Hasta {max} archivos PDF, JPG o PNG, de 10 MB como máximo cada uno. También podés adjuntarlos después.",
    enviar: "Cargar licencia",
  },
  exito: {
    aprobada: "Aprobaste la licencia.",
    rechazada: "Rechazaste la licencia. La persona va a ver el motivo.",
    comprobantePedido: "Pediste un comprobante. La persona va a ver el motivo.",
    cargada: "Cargaste la licencia. Quedó aprobada.",
    cargadaSinUno: "La licencia quedó cargada y aprobada, pero no pudimos subir 1 comprobante. Podés adjuntarlo desde el detalle.",
    cargadaSinVarios: "La licencia quedó cargada y aprobada, pero no pudimos subir {n} comprobantes. Podés adjuntarlos desde el detalle.",
  },
  errors: {
    propia: "No podés resolver tu propio pedido.",
    cargarPropia: "No podés cargarte una licencia. Pedila desde «Licencias», en el menú.",
    superpuesta: "Esta persona ya tiene una licencia pendiente o aprobada en esas fechas.",
    motivoLargo: "El motivo puede tener hasta {max} caracteres.",
    noEncontrada: "No encontramos esta licencia.",
    detalleFallo: "No pudimos cargar esta licencia. Actualizá la página para volver a intentar.",
    listaFallo: "No pudimos cargar las licencias. Actualizá la página para volver a intentar.",
    aprobarFallo: "No pudimos aprobar la licencia. Actualizá la página y fijate cómo quedó antes de volver a intentar.",
    rechazarFallo: "No pudimos rechazar la licencia. Actualizá la página y fijate cómo quedó antes de volver a intentar.",
    pedirComprobanteFallo: "No pudimos pedir el comprobante. Actualizá la página y fijate cómo quedó antes de volver a intentar.",
    cargarFallo: "No pudimos cargar la licencia. Volvé a intentar en unos minutos.",
    cargarSinRespuesta: "No pudimos confirmar la carga. Actualizá la página y fijate si quedó en la lista antes de volver a intentar.",
  },
};
