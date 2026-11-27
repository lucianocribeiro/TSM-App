// Carga de recibos texts, Admin only (F2-04). Kept out of the shared copy
// (./es-AR.ts), which every route ships: only the /recibos route and the
// receipts Admin modules import this file. ESLint refuses the import from Mi
// Legajo and the shared modules, and scripts/bundle-mi-legajo.mjs checks the
// built chunks.

import type { Database } from "@/lib/supabase/database.types";

type PeriodoEstado = Database["public"]["Enums"]["recibo_periodo_estado"];

export type MotivoNoVerificableCopy = "sin_texto" | "ilegible" | "demasiado_grande" | "tiempo_agotado";
export type EstadoFilaRecibo = "sin_recibo" | "cargado" | "firmado";
// Estado de firmas (F2-06): the state of an employee in a period.
export type EstadoFirmaFila = "sin_recibo" | "pendiente" | "firmado";
export type FiltroEstadoFirma = "todos" | EstadoFirmaFila;
type MotivoOverride = Database["public"]["Enums"]["recibo_override_motivo"];

type Confirmacion = { title: string; body: string; confirmar: string };
type DialogoDni = { title: string; body: string };

export type CopyRecibos = {
  kicker: string;
  title: string;
  intro: string;
  periodos: {
    label: string;
    vacio: string;
    // {periodo} MM/AAAA, {estado} the state label.
    opcion: string;
    nuevo: string;
    estados: Record<PeriodoEstado, string>;
  };
  nuevoPeriodo: {
    title: string;
    intro: string;
    mes: string;
    anio: string;
    crear: string;
    creando: string;
    meses: readonly string[];
    // CR-8: only the current month and earlier ones can be created.
    soloHastaHoy: string;
  };
  acciones: { publicar: string; cerrar: string; reabrir: string; procesando: string };
  confirmaciones: { publicar: Confirmacion; cerrar: Confirmacion; reabrir: Confirmacion };
  avisos: { creado: string; publicado: string; cerrado: string; reabierto: string };
  banners: { borrador: string; cerrado: string };
  // {con} with a receipt, {sin} without.
  conteo: string;
  tabla: { label: string; empleado: string; estado: string; archivo: string; sinEmpleados: string };
  estadosFila: Record<EstadoFilaRecibo, string>;
  fila: {
    // The drop zone's accessible name. {tipo}: the full type name, {nombre}.
    zona: string;
    // The accessible name of a receipt line's group. {tipo}, {nombre}.
    linea: string;
    soltar: string;
    elegir: string;
    reemplazar: string;
    ver: string;
    // {tipo}, {nombre}: the accessible names of a line's buttons.
    verDe: string;
    reemplazarDe: string;
    quitarDe: string;
    quitar: string;
    // CR-8: "Agregar recibo" and its type dropdown.
    agregar: string;
    tipo: string;
    // Every type already has a receipt in the period.
    completo: string;
    // An account without a DNI in its legajo: no upload (D4).
    sinDni: string;
    // Why Quitar is disabled (D2).
    noQuitable: { firmado: string; conFirma: string; cerrado: string };
    subiendo: string;
    verificando: string;
    cargado: string;
    descartado: string;
    quitado: string;
  };
  dialogos: {
    dniNoEncontrado: DialogoDni;
    // {motivo}: one of motivosNoVerificable.
    noVerificable: DialogoDni;
    motivosNoVerificable: Record<MotivoNoVerificableCopy, string>;
    sinDni: DialogoDni;
    // CR-8: a page shows another DNI. {nombre}, {paginas}: paginasUna or
    // paginasVarias, with the page numbers joined by ", " and paginasY.
    dniDistinto: DialogoDni;
    paginasUna: string;
    paginasVarias: string;
    paginasY: string;
    aceptar: string;
    rechazar: string;
    // {nombre}, {periodo}, {tipo}: the short type name.
    reemplazo: { title: string; body: string; firmado: string; confirmar: string };
    // CR-8 (D2). {tipo}, {nombre}, {periodo}.
    quitar: { title: string; body: string; detalle: string; confirmar: string; quitando: string };
    // CR-6: shown after a registration whose file has no "Firma Empleado"
    // spot (or whose text could not be read). {nombre}.
    sinLugarFirma: { title: string; body: string; entendido: string };
    // Added to the DNI questions, saying which receipt it is. {tipo}.
    tipoRecibo: string;
  };
  // The two views of /recibos (F2-06, decision 5).
  vistas: { label: string; carga: string; estado: string };
  // CR-10: Configuración → Recibos de sueldo (who receives payslips).
  inclusion: {
    kicker: string;
    title: string;
    intro: string;
    // The two views of Configuración.
    vistas: { label: string; listas: string; recibos: string };
    tabla: { label: string; nombre: string; rol: string; switch: string; vacio: string };
    roles: { empleado: string; admin: string };
    // {nombre}: the switch's accessible name.
    switchDe: string;
    estados: { incluida: string; excluida: string };
    confirmarExcluir: { title: string; body: string; confirmar: string };
    avisos: { incluida: string; excluida: string; sinCambio: string };
    guardando: string;
    errors: {
      cuentaConRecibos: string;
      cuentaInexistente: string;
      cuentaExcluida: string;
      cambioFallo: string;
      listaFallo: string;
    };
  };
  // CR-9: "Descargar todos" in Estado de firmas (the period's ZIP).
  descargarTodos: {
    boton: string;
    preparando: string;
    // Why the button is disabled.
    soloPublicado: string;
    sinRecibos: string;
    listo: string;
    // ASCII parts of the file names (Recibos-MM-AAAA.zip, …-sin-firmar.pdf).
    archivo: { prefijoZip: string; sinFirmar: string };
    errors: {
      borrador: string;
      sinRecibos: string;
      inexistente: string;
      invalido: string;
      lectura: string;
      demasiadoGrande: string;
      fallo: string;
    };
  };
  estado: EstadoFirmasCopy;
  common: { cancelar: string };
  usuarioNoDisponible: string;
  errors: {
    tipo: string;
    muyGrande: string;
    vacio: string;
    contenido: string;
    periodoCerrado: string;
    empleadoNoElegible: string;
    sinDni: string;
    subidaFallo: string;
    registroFallo: string;
    limpiezaFallo: string;
    descarteFallo: string;
    dniCambio: string;
    conflicto: string;
    periodoFuturo: string;
    periodoExistente: string;
    periodoInvalido: string;
    periodoInexistente: string;
    transicionInvalida: string;
    accionFallo: string;
    verFallo: string;
    listaFallo: string;
    reciboInexistente: string;
    quitarFirmado: string;
    quitarFallo: string;
    // The receipt is gone but some file is left for the sweep.
    quitarParcial: string;
  };
};

export type EstadoFirmasCopy = {
  title: string;
  intro: string;
  // The Sueldo receipts: {firmados}, {pendientes}, {sinRecibo}.
  conteo: string;
  // CR-8: one line per other type present in the period: {tipo} (short),
  // {firmados}, {pendientes}.
  conteoTipo: string;
  filtros: { label: string; opciones: Record<FiltroEstadoFirma, string> };
  banners: { borrador: string };
  tabla: {
    label: string;
    empleado: string;
    estado: string;
    firmado: string;
    acciones: string;
    sinEmpleados: string;
    sinResultados: string;
  };
  estados: Record<EstadoFirmaFila, string>;
  // {fecha}: dd/mm/aaaa HH:mm.
  firmadoEl: string;
  inactiva: string;
  detalle: string;
  // {tipo} (full name), {nombre}: the accessible name of a Detalle button.
  detalleDe: string;
  dialogo: {
    // {tipo} (full name), {nombre}, {periodo}.
    title: string;
    cargando: string;
    cerrar: string;
    ver: string;
    descargar: string;
    actual: {
      title: string;
      estado: string;
      cargado: string;
      cargadoPor: string;
    };
    firma: {
      title: string;
      sinFirma: string;
      firmadoAt: string;
      version: string;
      // {version}.
      versionValor: string;
      imagen: string;
      imagenFallo: string;
    };
    dni: {
      title: string;
      vacio: string;
      motivo: string;
      quien: string;
      cuando: string;
      motivos: Record<MotivoOverride, string>;
    };
    reemplazos: {
      title: string;
      vacio: string;
      // {n}: the replaced file's number, oldest first.
      item: string;
      quien: string;
      cuando: string;
      estadoAlReemplazo: string;
      firmadoAt: string;
      cargado: string;
      estados: Record<"pendiente" | "firmado", string>;
    };
  };
  errors: { listaFallo: string; detalleFallo: string; verFallo: string; firmaFallo: string };
};

export const copyRecibos: CopyRecibos = {
  kicker: "Recibos de sueldo",
  title: "Carga de recibos",
  intro: "Elegí un período y cargá el recibo de cada empleado. Cada archivo se controla con el DNI del legajo.",
  periodos: {
    label: "Período",
    vacio: "Todavía no hay períodos. Creá el primero para empezar a cargar recibos.",
    opcion: "{periodo} · {estado}",
    nuevo: "Nuevo período",
    estados: { borrador: "Borrador", publicado: "Publicado", cerrado: "Cerrado" },
  },
  nuevoPeriodo: {
    title: "Nuevo período",
    intro: "El período se crea como borrador: los empleados no lo ven hasta que lo publiques.",
    mes: "Mes",
    anio: "Año",
    crear: "Crear período",
    creando: "Creando…",
    meses: [
      "Enero",
      "Febrero",
      "Marzo",
      "Abril",
      "Mayo",
      "Junio",
      "Julio",
      "Agosto",
      "Septiembre",
      "Octubre",
      "Noviembre",
      "Diciembre",
    ],
    soloHastaHoy: "Podés crear el período del mes actual o de un mes anterior.",
  },
  acciones: { publicar: "Publicar", cerrar: "Cerrar período", reabrir: "Reabrir", procesando: "Guardando…" },
  confirmaciones: {
    publicar: {
      title: "Publicar {periodo}",
      body: "Los empleados van a ver los recibos de este período y van a poder firmarlos. ¿Querés publicarlo?",
      confirmar: "Publicar",
    },
    cerrar: {
      title: "Cerrar {periodo}",
      body: "Con el período cerrado no se pueden cargar ni reemplazar recibos. Los empleados los siguen viendo. Podés reabrirlo más adelante.",
      confirmar: "Cerrar período",
    },
    reabrir: {
      title: "Reabrir {periodo}",
      body: "El período vuelve a estar publicado y vas a poder cargar y reemplazar recibos otra vez.",
      confirmar: "Reabrir",
    },
  },
  avisos: {
    creado: "Creaste el período {periodo}.",
    publicado: "Publicaste el período {periodo}.",
    cerrado: "Cerraste el período {periodo}.",
    reabierto: "Reabriste el período {periodo}.",
  },
  banners: {
    borrador: "Este período es un borrador: los empleados todavía no lo ven. Publicalo cuando termines de cargar los recibos.",
    cerrado: "Este período está cerrado: no se pueden cargar ni reemplazar recibos. Reabrilo si necesitás hacer cambios.",
  },
  conteo: "Con recibo: {con} · Sin recibo: {sin}",
  tabla: {
    label: "Recibos del período",
    empleado: "Empleado",
    estado: "Estado",
    archivo: "Archivo",
    sinEmpleados: "No hay cuentas activas para cargarles recibos.",
  },
  estadosFila: { sin_recibo: "Sin recibo", cargado: "Cargado", firmado: "Firmado" },
  fila: {
    zona: "{tipo} de {nombre}: soltá el PDF acá o elegí el archivo",
    linea: "{tipo} de {nombre}",
    soltar: "Soltá el PDF acá",
    elegir: "Elegir archivo",
    reemplazar: "Reemplazar",
    ver: "Ver",
    verDe: "Ver: {tipo} de {nombre}",
    reemplazarDe: "Reemplazar: {tipo} de {nombre}",
    quitarDe: "Quitar: {tipo} de {nombre}",
    quitar: "Quitar",
    agregar: "Agregar recibo",
    tipo: "Tipo de recibo",
    completo: "Ya tiene un recibo de cada tipo en este período.",
    sinDni: "Falta el DNI en el legajo",
    noQuitable: {
      firmado: "No se puede quitar: el recibo está firmado.",
      conFirma: "No se puede quitar: el recibo ya tuvo una firma.",
      cerrado: "No se puede quitar: el período está cerrado.",
    },
    subiendo: "Subiendo…",
    verificando: "Verificando el DNI…",
    cargado: "Recibo cargado.",
    descartado: "Descartaste el archivo.",
    quitado: "Quitaste el recibo.",
  },
  dialogos: {
    dniNoEncontrado: {
      title: "No encontramos el DNI",
      body: "No encontramos el DNI de {nombre} en el archivo. ¿Estás seguro de que es el recibo correcto?",
    },
    noVerificable: {
      title: "No pudimos verificar el DNI",
      body: "No pudimos verificar el DNI de {nombre}: {motivo}. ¿Querés cargarlo igual?",
    },
    motivosNoVerificable: {
      sin_texto: "el archivo no tiene texto para leer (por ejemplo, si es un recibo escaneado)",
      ilegible: "el archivo está protegido con contraseña o dañado",
      demasiado_grande: "el archivo tiene más de 20 páginas",
      tiempo_agotado: "el archivo tardó demasiado en leerse",
    },
    sinDni: {
      title: "Sin DNI en el legajo",
      body: "{nombre} no tiene un DNI válido cargado en su legajo, así que no pudimos verificar el recibo. ¿Querés cargarlo igual?",
    },
    dniDistinto: {
      title: "El DNI no coincide",
      body: "En {paginas} del archivo hay un DNI que no es el de {nombre}. ¿Estás seguro de que es el recibo correcto?",
    },
    paginasUna: "la página {n}",
    paginasVarias: "las páginas {n}",
    paginasY: " y ",
    aceptar: "Aceptar",
    rechazar: "Rechazar",
    reemplazo: {
      title: "Reemplazar recibo",
      body: "{nombre} ya tiene un recibo de tipo {tipo} en {periodo}. Si continuás, se reemplaza y el anterior queda en el historial.",
      firmado: "Ese recibo ya está firmado: {nombre} va a tener que firmar el nuevo.",
      confirmar: "Reemplazar",
    },
    quitar: {
      title: "Quitar recibo",
      body: "¿Quitar este recibo? Se borra el archivo y su historial. Esta acción no se puede deshacer.",
      detalle: "{tipo} de {nombre} · {periodo}",
      confirmar: "Quitar",
      quitando: "Quitando…",
    },
    sinLugarFirma: {
      title: "Sin lugar de firma",
      body: "No encontramos el lugar de firma («Firma Empleado») en el recibo de {nombre}. Si se firma así, la firma va a quedar abajo a la derecha de la última página. Podés reemplazar el archivo si hace falta.",
      entendido: "Entendido",
    },
    tipoRecibo: "Tipo de recibo: {tipo}.",
  },
  vistas: { label: "Vistas de recibos", carga: "Carga", estado: "Estado de firmas" },
  inclusion: {
    kicker: "Configuración",
    title: "Recibos de sueldo",
    intro: "Elegí qué cuentas reciben recibo de sueldo. Las cuentas nuevas lo reciben por defecto.",
    vistas: { label: "Secciones de Configuración", listas: "Listas", recibos: "Recibos de sueldo" },
    tabla: {
      label: "Cuentas que reciben recibo de sueldo",
      nombre: "Cuenta",
      rol: "Rol",
      switch: "Recibe recibo",
      vacio: "No hay cuentas activas.",
    },
    roles: { empleado: "Empleado", admin: "Admin" },
    switchDe: "Recibe recibo: {nombre}",
    estados: { incluida: "Recibe recibo", excluida: "No recibe recibo" },
    confirmarExcluir: {
      title: "Excluir de Recibos",
      body: "¿Excluir a {nombre} de Recibos? No va a tener fila en la carga de recibos.",
      confirmar: "Excluir",
    },
    avisos: {
      incluida: "{nombre} vuelve a recibir recibo de sueldo.",
      excluida: "{nombre} ya no recibe recibo de sueldo.",
      sinCambio: "No hubo cambios: la cuenta ya estaba así.",
    },
    guardando: "Guardando…",
    errors: {
      cuentaConRecibos: "Esta cuenta tiene recibos y no puede ser excluida.",
      cuentaInexistente: "No encontramos la cuenta activa. Actualizá la página.",
      cuentaExcluida: "Esta cuenta no recibe recibo de sueldo. Incluila desde Configuración → Recibos de sueldo para cargarle recibos.",
      cambioFallo: "No pudimos guardar el cambio. Probá de nuevo.",
      listaFallo: "No pudimos cargar las cuentas. Actualizá la página para volver a intentar.",
    },
  },
  descargarTodos: {
    boton: "Descargar todos",
    preparando: "Preparando el ZIP…",
    soloPublicado: "Disponible cuando el período esté publicado",
    sinRecibos: "No hay recibos en este período",
    listo: "Descargaste {archivo}.",
    archivo: { prefijoZip: "Recibos", sinFirmar: "sin-firmar" },
    errors: {
      borrador: "El período es un borrador: publicalo para descargar sus recibos.",
      sinRecibos: "No hay recibos en este período.",
      inexistente: "No encontramos el período. Actualizá la página.",
      invalido: "El período no es válido. Actualizá la página.",
      lectura: "No pudimos leer todos los archivos del período, así que no se descargó nada. Probá de nuevo.",
      demasiadoGrande: "El período tiene demasiados archivos para un solo ZIP.",
      fallo: "No pudimos preparar el ZIP. Probá de nuevo.",
    },
  },
  estado: {
    title: "Estado de firmas",
    intro: "Elegí un período para ver quién firmó sus recibos, quién los tiene pendientes y a quién le falta el recibo de sueldo.",
    conteo: "Sueldo · Firmados: {firmados} · Pendientes: {pendientes} · Sin recibo: {sinRecibo}",
    conteoTipo: "{tipo} · Firmados: {firmados} · Pendientes: {pendientes}",
    filtros: {
      label: "Filtrar por estado",
      opciones: { todos: "Todos", firmado: "Firmados", pendiente: "Pendientes", sin_recibo: "Sin recibo" },
    },
    banners: { borrador: "Los empleados todavía no ven este período. Publicalo desde Carga cuando termines." },
    tabla: {
      label: "Estado de firmas del período",
      empleado: "Empleado",
      estado: "Estado",
      firmado: "Firmado el",
      acciones: "Acciones",
      sinEmpleados: "No hay empleados para mostrar en este período.",
      sinResultados: "No hay empleados con ese estado en este período.",
    },
    estados: { sin_recibo: "Sin recibo", pendiente: "Pendiente", firmado: "Firmado" },
    firmadoEl: "Firmado el {fecha}",
    inactiva: "Inactiva",
    detalle: "Detalle",
    detalleDe: "Detalle: {tipo} de {nombre}",
    dialogo: {
      title: "{tipo} de {nombre} · {periodo}",
      cargando: "Cargando el detalle…",
      cerrar: "Cerrar",
      ver: "Ver",
      descargar: "Descargar",
      actual: {
        title: "Recibo actual",
        estado: "Estado",
        cargado: "Cargado el",
        cargadoPor: "Cargado por",
      },
      firma: {
        title: "Firma",
        sinFirma: "Todavía no firmó este recibo.",
        firmadoAt: "Firmado el",
        version: "Versión de la firma",
        versionValor: "Versión {version}",
        imagen: "Firma registrada usada en este recibo",
        imagenFallo: "No pudimos mostrar la imagen de la firma.",
      },
      dni: {
        title: "Verificación de DNI",
        vacio: "El DNI se verificó sin observaciones en cada carga.",
        motivo: "Motivo",
        quien: "Aceptado por",
        cuando: "Fecha",
        motivos: {
          dni_no_encontrado: "No se encontró el DNI en el archivo, o una página tenía otro DNI",
          no_verificable: "No se pudo verificar el DNI",
          sin_dni: "Sin DNI cargado en el legajo",
        },
      },
      reemplazos: {
        title: "Archivos reemplazados",
        vacio: "Este recibo no tuvo reemplazos.",
        item: "Archivo {n}",
        quien: "Reemplazado por",
        cuando: "Reemplazado el",
        estadoAlReemplazo: "Estado al reemplazarlo",
        firmadoAt: "Había sido firmado el",
        cargado: "Cargado el",
        estados: { pendiente: "Pendiente de firma", firmado: "Firmado" },
      },
    },
    errors: {
      listaFallo: "No pudimos cargar el estado de firmas. Actualizá la página para volver a intentar.",
      detalleFallo: "No pudimos cargar el detalle del recibo. Probá de nuevo.",
      verFallo: "No pudimos abrir el archivo. Probá de nuevo.",
      firmaFallo: "No pudimos abrir la imagen de la firma. Probá de nuevo.",
    },
  },
  common: { cancelar: "Cancelar" },
  usuarioNoDisponible: "Usuario no disponible",
  errors: {
    tipo: "El archivo tiene que ser un PDF.",
    muyGrande: "El archivo supera los 10 MB. Elegí uno más liviano.",
    vacio: "El archivo está vacío. Elegí otro.",
    contenido: "El archivo no es un PDF válido. Elegí otro.",
    periodoCerrado: "El período está cerrado. Reabrilo para cargar o reemplazar recibos.",
    empleadoNoElegible: "Esta persona no tiene una cuenta activa. Reactivá la cuenta para cargarle recibos.",
    sinDni: "Esta persona no tiene el DNI cargado en su legajo. Cargalo para poder subirle recibos.",
    subidaFallo: "No pudimos subir el archivo. Probá de nuevo.",
    registroFallo: "No pudimos guardar el recibo. Probá de nuevo.",
    limpiezaFallo:
      "No pudimos guardar el recibo, y el archivo subido no se pudo borrar ahora: se va a borrar solo más tarde. Probá de nuevo.",
    descarteFallo: "No pudimos borrar el archivo subido ahora: se va a borrar solo más tarde.",
    dniCambio: "El control del DNI dio otro resultado. Cargá el archivo de nuevo.",
    conflicto: "Se cargó otro recibo para esta persona al mismo tiempo. Actualizá la página y revisalo.",
    periodoFuturo: "No podés crear el período de un mes que todavía no llegó.",
    periodoExistente: "Ya existe un período para ese mes.",
    periodoInvalido: "Elegí un mes y un año válidos.",
    periodoInexistente: "No encontramos el período. Actualizá la página.",
    transicionInvalida: "El período cambió de estado. Actualizá la página y probá de nuevo.",
    accionFallo: "No pudimos completar la acción. Probá de nuevo.",
    verFallo: "No pudimos abrir el recibo. Probá de nuevo.",
    listaFallo: "No pudimos cargar los recibos. Actualizá la página para volver a intentar.",
    reciboInexistente: "No encontramos el recibo. Actualizá la página.",
    quitarFirmado: "No se puede quitar este recibo porque tiene o tuvo una firma.",
    quitarFallo: "No pudimos quitar el recibo. Probá de nuevo.",
    quitarParcial: "El recibo se quitó, pero quedaron archivos por borrar. Se van a borrar solos más tarde.",
  },
};
