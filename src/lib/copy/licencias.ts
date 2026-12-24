// Licencias copy (F3-04): Mis licencias, the request form, a leave's detail
// and the refusals of the leave functions (F3-03).

import type { Database } from "@/lib/supabase/database.types";

type LicenciaTipo = Database["public"]["Enums"]["licencia_tipo"];
type LicenciaEstado = Database["public"]["Enums"]["licencia_estado"];

export type CopyLicencias = {
  kicker: string;
  title: string;
  intro: string;
  tipos: Record<LicenciaTipo, string>;
  estados: Record<LicenciaEstado, string>;
  // {desde}, {hasta}: dd/mm/aaaa.
  rango: string;
  dia: string;
  dias: string;
  sinComprobantes: string;
  comprobante: string;
  comprobantes: string;
  pedir: string;
  vacio: string;
  lista: { label: string };
  aviso: { title: string; motivo: string; adjuntar: string };
  formulario: {
    title: string;
    tipo: string;
    tipoPlaceholder: string;
    desde: string;
    hasta: string;
    nota: string;
    notaHint: string;
    archivos: string;
    archivosHint: string;
    archivosLabel: string;
    agregar: string;
    quitar: string;
    quitarLabel: string;
    cancelar: string;
    enviar: string;
    enviando: string;
    subiendo: string;
  };
  exito: {
    pedida: string;
    pedidaSinUno: string;
    pedidaSinVarios: string;
    adjuntado: string;
    cancelada: string;
  };
  detalle: {
    volver: string;
    fechas: string;
    duracion: string;
    estado: string;
    nota: string;
    // The note of a leave an Admin entered.
    notaAdmin: string;
    cargadaPorAdmin: string;
    motivoPedido: string;
    historial: string;
    motivo: string;
    comprobantes: string;
    comprobanteN: string;
    ver: string;
    verLabel: string;
    adjuntar: string;
    adjuntarLabel: string;
    subiendo: string;
    cancelar: string;
  };
  cancelarDialogo: { title: string; body: string; volver: string; confirmar: string; cancelando: string };
  errors: {
    listaFallo: string;
    detalleFallo: string;
    tipoRequerido: string;
    desdeRequerida: string;
    hastaRequerida: string;
    fechasInvalidas: string;
    notaLarga: string;
    demasiadosArchivos: string;
    // {archivo}: the file's name; {error}: what is wrong with it.
    archivo: string;
    superpuesta: string;
    limiteComprobantes: string;
    propia: string;
    motivoRequerido: string;
    empleadoInvalido: string;
    estadoInvalido: string;
    noEncontrada: string;
    inmutable: string;
    archivoInexistente: string;
    pedirFallo: string;
    pedirSinRespuesta: string;
    subirFallo: string;
    limpiezaFallo: string;
    cancelarFallo: string;
    verFallo: string;
  };
};

export const copyLicencias: CopyLicencias = {
  kicker: "Portal del empleado",
  title: "Mis licencias",
  intro: "Pedí una licencia y seguí el estado de las que ya pediste.",
  tipos: {
    vacaciones: "Vacaciones",
    salud: "Salud",
    examen: "Examen",
    matrimonio: "Matrimonio",
    maternidad_paternidad: "Maternidad/Paternidad",
    fallecimiento_familiar: "Fallecimiento de familiar",
  },
  estados: {
    pendiente: "Pendiente",
    comprobante_pedido: "Comprobante pedido",
    aprobada: "Aprobada",
    rechazada: "Rechazada",
    cancelada: "Cancelada",
  },
  rango: "{desde} – {hasta}",
  dia: "1 día",
  dias: "{n} días",
  sinComprobantes: "Sin comprobantes",
  comprobante: "1 comprobante",
  comprobantes: "{n} comprobantes",
  pedir: "Pedir licencia",
  vacio: "Todavía no pediste ninguna licencia.",
  lista: { label: "Tus licencias" },
  aviso: {
    title: "Te pidieron un comprobante",
    motivo: "Motivo: {motivo}",
    adjuntar: "Ver y adjuntar",
  },
  formulario: {
    title: "Pedir licencia",
    tipo: "Tipo",
    tipoPlaceholder: "Elegí un tipo",
    desde: "Desde",
    hasta: "Hasta",
    nota: "Nota (opcional)",
    notaHint: "{n} de {max} caracteres",
    archivos: "Comprobantes (opcional)",
    archivosHint: "Hasta {max} archivos PDF, JPG o PNG, de 10 MB como máximo cada uno. También podés adjuntarlos después.",
    archivosLabel: "Elegir comprobantes",
    agregar: "Agregar comprobantes",
    quitar: "Quitar",
    quitarLabel: "Quitar {archivo}",
    cancelar: "Volver",
    enviar: "Pedir licencia",
    enviando: "Enviando…",
    subiendo: "Subiendo comprobantes…",
  },
  exito: {
    pedida: "Pediste la licencia. Te avisamos cuando haya una respuesta.",
    pedidaSinUno: "La licencia se pidió, pero no pudimos subir 1 comprobante. Podés adjuntarlo desde el detalle.",
    pedidaSinVarios: "La licencia se pidió, pero no pudimos subir {n} comprobantes. Podés adjuntarlos desde el detalle.",
    adjuntado: "Adjuntaste el comprobante.",
    cancelada: "Cancelaste la licencia.",
  },
  detalle: {
    volver: "Volver a Mis licencias",
    fechas: "Fechas",
    duracion: "Duración",
    estado: "Estado",
    nota: "Tu nota",
    notaAdmin: "Nota",
    cargadaPorAdmin: "Cargada por RR.HH.",
    motivoPedido: "Te pidieron un comprobante: {motivo}",
    historial: "Historial",
    motivo: "Motivo: {motivo}",
    comprobantes: "Comprobantes",
    comprobanteN: "Comprobante {n}",
    ver: "Ver",
    verLabel: "Ver comprobante {n}",
    adjuntar: "Adjuntar comprobante",
    adjuntarLabel: "Elegir un comprobante",
    subiendo: "Subiendo…",
    cancelar: "Cancelar licencia",
  },
  cancelarDialogo: {
    title: "Cancelar licencia",
    body: "Vas a cancelar este pedido. No se puede deshacer, pero podés pedir otra licencia para las mismas fechas.",
    volver: "Volver",
    confirmar: "Cancelar licencia",
    cancelando: "Cancelando…",
  },
  errors: {
    listaFallo: "No pudimos cargar tus licencias. Actualizá la página para volver a intentar.",
    detalleFallo: "No pudimos cargar esta licencia. Actualizá la página para volver a intentar.",
    tipoRequerido: "Elegí el tipo de licencia.",
    desdeRequerida: "Ingresá la fecha de inicio.",
    hastaRequerida: "Ingresá la fecha de fin.",
    fechasInvalidas: "La fecha de fin no puede ser anterior a la de inicio. Revisá las fechas.",
    notaLarga: "La nota puede tener hasta 500 caracteres. Acortala y volvé a intentar.",
    demasiadosArchivos: "Podés adjuntar hasta 5 comprobantes. Quitá alguno y volvé a intentar.",
    archivo: "{archivo}: {error}",
    superpuesta: "Ya tenés una licencia pendiente o aprobada en esas fechas.",
    limiteComprobantes: "Esta licencia ya tiene 5 comprobantes. No se pueden adjuntar más.",
    propia: "No podés decidir sobre tu propia licencia. Tiene que hacerlo otro administrador.",
    motivoRequerido: "Escribí el motivo.",
    empleadoInvalido: "Esa cuenta no existe o está desactivada.",
    estadoInvalido: "El estado de esta licencia cambió y ya no permite esa acción. Actualizá la página.",
    noEncontrada: "No encontramos esa licencia. Actualizá la página.",
    inmutable: "Los datos de una licencia no se pueden modificar.",
    archivoInexistente: "El archivo no llegó a subirse. Volvé a adjuntarlo.",
    pedirFallo: "No pudimos pedir la licencia. Volvé a intentar en unos minutos.",
    pedirSinRespuesta: "No pudimos confirmar el pedido. Actualizá la página y fijate si quedó en la lista antes de volver a intentar.",
    subirFallo: "No pudimos subir el comprobante. Volvé a intentar en unos minutos.",
    limpiezaFallo: "No pudimos completar la subida del comprobante. Actualizá la página y fijate si quedó adjunto.",
    cancelarFallo: "No pudimos cancelar la licencia. Volvé a intentar en unos minutos.",
    verFallo: "No pudimos abrir el comprobante. Volvé a intentar en unos minutos.",
  },
};
