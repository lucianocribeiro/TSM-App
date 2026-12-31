export type Copy = {
  app: {
    name: string;
    logoAlt: string;
  };
  common: {
    comingSoon: string;
    openMenu: string;
    closeMenu: string;
    // Wide screens: hide or show the side menu.
    ocultarMenu: string;
    mostrarMenu: string;
  };
  auth: {
    login: {
      title: string;
      emailLabel: string;
      passwordLabel: string;
      submit: string;
      submitting: string;
    };
    errors: {
      invalidCredentials: string;
      logoutFailed: string;
      cuentaInactiva: string;
      cuentaNoVerificada: string;
      sesionInactividad: string;
    };
    logout: string;
    // The signed-in account (top right corner), for screen readers.
    cuenta: string;
    roles: {
      empleado: string;
      admin: string;
    };
  };
  nav: {
    label: string;
    miLegajo: string;
    legajos: string;
    usuarios: string;
    aprobaciones: string;
    configuracion: string;
    recibos: string;
    misRecibos: string;
    misLicencias: string;
    comunicados: string;
    ausencias: string;
    // {label}: the item's name, {n}: the count.
    comunicadosSinLeer: string;
    misRecibosPendiente: string;
    misRecibosPendientes: string;
    cambiarPassword: string;
  };
  sesion: {
    avisoTitulo: string;
    avisoCuerpo: string;
    seguirConectado: string;
    cerrarSesion: string;
  };
  campana: {
    sinPendientes: string;
    pendientes: string;
    tope: string;
  };
  theme: {
    toDark: string;
    toLight: string;
  };
  miLegajo: {
    kicker: string;
    title: string;
    vacio: {
      title: string;
      body: string;
    };
    grupos: {
      A: string;
      B: string;
      C: string;
      D: string;
    };
    estadosCiviles: {
      soltero: string;
      casado: string;
      divorciado: string;
      viudo: string;
      union_convivencial: string;
    };
    siNo: {
      si: string;
      no: string;
    };
    antiguedad: {
      menosDeUnMes: string;
      anio: string;
      anios: string;
      mes: string;
      meses: string;
      separador: string;
    };
    sinDato: string;
    elegir: string;
    cuilPlaceholder: string;
    editar: string;
    guardar: string;
    guardando: string;
    cancelar: string;
    hijos: {
      agregar: string;
      quitar: string;
      nombre: string;
      fecha: string;
      ninguno: string;
      hijoN: string;
    };
    pendiente: {
      banner: string;
      valor: string;
      cancelar: string;
      confirmTitle: string;
      confirmBody: string;
      confirmar: string;
      volver: string;
    };
    rechazada: {
      banner: string;
    };
    admin: {
      nota: string;
    };
    exito: {
      enviada: string;
      guardado: string;
      cancelada: string;
    };
    errors: {
      revisarCampos: string;
      soloEmpleados: string;
      soloAdmin: string;
    };
    documentos: {
      title: string;
      intro: string;
      columnas: {
        documento: string;
        estado: string;
        fecha: string;
        acciones: string;
      };
      estados: {
        aprobado: string;
        pendiente: string;
        rechazado: string;
        faltante: string;
      };
      // Admin-only types (Alta de AFIP): the owner only downloads them.
      soloAdmin: {
        aprobado: string;
        faltante: string;
      };
      requerido: string;
      opcional: string;
      archivoLabel: string;
      subir: string;
      subirNuevo: string;
      subiendo: string;
      descargar: string;
      descargarPendiente: string;
      eliminar: string;
      eliminarTitle: string;
      eliminarBody: string;
      motivoRechazo: string;
      vigenteNota: string;
      exito: {
        subido: string;
        subidoAdmin: string;
        eliminado: string;
      };
      errors: {
        subirFallo: string;
        eliminarFallo: string;
        limpiezaFallo: string;
        // An Admin-only type (Alta de AFIP) from Mi Legajo.
        soloAdmin: string;
      };
    };
  };
  legajos: {
    kicker: string;
    title: string;
    loading: string;
    listaFallo: string;
    vacio: string;
    sinResultados: string;
    total: string;
    busqueda: {
      label: string;
    };
    filtros: {
      label: string;
      todos: string;
      todas: string;
      mostrarBajas: string;
      limpiar: string;
    };
    columnas: {
      empleado: string;
      cuil: string;
    };
    sinNombre: string;
    sinDato: string;
    dadoDeBaja: string;
    // The KPI cards of the list: "Recibos sin firmar" (PRD Fase 2 RF-22,
    // F2-06) and "En licencia" (F3-06).
    kpi: { label: string; recibosSinFirmar: string; verEstado: string; cargando: string; fallo: string };
    kpiLicencia: { label: string; enLicencia: string; ver: string; cargando: string; fallo: string };
    detalle: {
      kicker: string;
      volver: string;
      verCuenta: string;
      nota: string;
      propio: string;
      cuentaInactiva: string;
      solicitudPendiente: string;
      revisarSolicitud: string;
      cargaFallo: string;
    };
    documentos: {
      intro: string;
      eliminarVigenteBody: string;
      reemplazar: string;
      reemplazarTitle: string;
      reemplazarBody: string;
      conservar: {
        label: string;
        descripcion: string;
      };
      definitivo: {
        label: string;
        descripcion: string;
      };
      elegirArchivo: string;
      confirmarTitle: string;
      confirmarBody: string;
      confirmar: string;
      volver: string;
      reemplazado: string;
      historial: {
        title: string;
        intro: string;
        columnas: {
          archivo: string;
          cargado: string;
          reemplazado: string;
          quien: string;
          acciones: string;
        };
        sinDato: string;
      };
      errors: {
        modoRequerido: string;
        limpiezaFallo: string;
      };
    };
    errors: {
      solicitudPendiente: string;
      documentoPendiente: string;
      noEncontrado: string;
    };
  };
  usuarios: {
    kicker: string;
    title: string;
    nuevoUsuario: string;
    loading: string;
    filtro: {
      label: string;
      activas: string;
      todas: string;
    };
    busqueda: {
      label: string;
      placeholder: string;
    };
    columnas: {
      cuenta: string;
      nombre: string;
      email: string;
      rol: string;
      estado: string;
      acciones: string;
    };
    passwordPendiente: string;
    sinNombre: string;
    tuCuenta: string;
    vacio: string;
    sinResultados: string;
    listaFallo: string;
    acciones: {
      restablecer: string;
      desactivar: string;
      reactivar: string;
      purgar: string;
      cancelar: string;
      cerrar: string;
      verHistorial: string;
    };
    crear: {
      title: string;
      intro: string;
      emailLabel: string;
      rolLabel: string;
      passwordLabel: string;
      passwordHint: string;
      generar: string;
      submit: string;
      submitting: string;
    };
    passwordUnaVez: {
      title: string;
      creada: string;
      restablecida: string;
      note: string;
      copiar: string;
      copiada: string;
      listo: string;
    };
    restablecer: {
      title: string;
      body: string;
      confirm: string;
    };
    desactivar: {
      title: string;
      body: string;
      motivoLabel: string;
      confirm: string;
    };
    reactivar: {
      title: string;
      body: string;
      confirm: string;
    };
    purgar: {
      title: string;
      body: string;
      emailLabel: string;
      confirm: string;
    };
    exito: {
      creada: string;
      restablecida: string;
      desactivada: string;
      reactivada: string;
      purgada: string;
    };
    detalle: {
      kicker: string;
      volver: string;
      datos: string;
      historial: string;
      sinEventos: string;
      historialFallo: string;
      columnas: {
        evento: string;
        fecha: string;
        quien: string;
        motivo: string;
      };
    };
  };
  legajo: {
    validation: {
      required: string;
      dniDigits: string;
      emailInvalid: string;
      dateInvalid: string;
      optionInvalid: string;
      partidoOtroRequired: string;
      partidoOtroNotAllowed: string;
      hijosRequired: string;
      hijosNotAllowed: string;
      puestoFueraDeArea: string;
      itemInactivo: string;
      cuilInvalid: string;
      cuilPrefijo: string;
      cuilDigito: string;
      telefonoInvalid: string;
      fechaFutura: string;
    };
  };
  documentos: {
    tipos: {
      dni_frente: string;
      dni_dorso: string;
      licencia_conducir: string;
      alta_afip: string;
    };
    validation: {
      fileRequired: string;
      fileNameTooLong: string;
      fileEmpty: string;
      fileTooLarge: string;
      fileTypeNotAllowed: string;
      fileTypeMismatch: string;
      tipoInvalid: string;
    };
    errors: {
      downloadFailed: string;
    };
  };
  aprobaciones: {
    campos: {
      nombres: string;
      apellido: string;
      dni: string;
      nacionalidad: string;
      cuil: string;
      fecha_nacimiento: string;
      calle_altura: string;
      piso_depto: string;
      localidad: string;
      partido: string;
      partido_otro: string;
      telefono_celular: string;
      email_personal: string;
      estado_civil: string;
      nombre_conyuge: string;
      tiene_hijos: string;
      hijos: string;
      grupo_sanguineo: string;
      alergias: string;
      medicacion_habitual: string;
      obra_social: string;
      numero_afiliado: string;
      emergencia_nombre: string;
      emergencia_parentesco: string;
      emergencia_domicilio: string;
      emergencia_telefono: string;
    };
    solicitudEstados: {
      pendiente: string;
      aprobada: string;
      rechazada: string;
      cancelada: string;
    };
    documentoEstados: {
      pendiente: string;
      aprobado: string;
      rechazado: string;
      reemplazado: string;
    };
    pendienteHint: string;
    motivoRechazoLabel: string;
    bandeja: {
      kicker: string;
      title: string;
      intro: string;
      loading: string;
      vacio: string;
      listaFallo: string;
      total: string;
      columnas: {
        empleado: string;
        enviado: string;
        pendiente: string;
        acciones: string;
      };
      tipoSolicitud: string;
      tipoDocumento: string;
      sinNombre: string;
      numeroLegajo: string;
      dadoDeBaja: string;
      propio: string;
      revisar: string;
    };
    detalle: {
      kicker: string;
      volver: string;
      verLegajo: string;
      solicitudTitle: string;
      documentoTitle: string;
      enviado: string;
      nota: string;
      notaDocumento: string;
      columnas: {
        campo: string;
        actual: string;
        propuesto: string;
      };
      sinDiferencias: string;
      hijos: {
        title: string;
        agregado: string;
        quitado: string;
        modificado: string;
        antes: string;
      };
      propio: string;
      cuentaInactiva: string;
      aprobar: string;
      aprobando: string;
      rechazar: string;
      rechazarTitle: string;
      rechazarDocumentoTitle: string;
      rechazarBody: string;
      motivoHint: string;
      confirmarRechazo: string;
      rechazando: string;
      cancelar: string;
      noEncontrado: string;
      cargaFallo: string;
      documento: {
        enviado: string;
        vigente: string;
        sinVigente: string;
        descargar: string;
        vistaPrevia: string;
        sinVistaPrevia: string;
      };
    };
    exito: {
      solicitudAprobada: string;
      solicitudRechazada: string;
      documentoAprobado: string;
      documentoRechazado: string;
    };
    errors: {
      solicitudPendiente: string;
      documentoPendiente: string;
      sinCambios: string;
      motivoRequerido: string;
      motivoLargo: string;
      noPendiente: string;
      yaDecidido: string;
      cuentaPropia: string;
      revalidacion: string;
      guardarFallo: string;
      valorInvalido: string;
    };
  };
  password: {
    kicker: string;
    title: string;
    intro: string;
    introVoluntaria: string;
    actualLabel: string;
    nuevaLabel: string;
    confirmacionLabel: string;
    hint: string;
    submit: string;
    submitting: string;
    errors: {
      actualRequerida: string;
      actualIncorrecta: string;
      demasiadoCorta: string;
      demasiadoLarga: string;
      noCoinciden: string;
      igualActual: string;
      guardarFallo: string;
    };
  };
  cuentas: {
    estados: {
      activa: string;
      inactiva: string;
    };
    eventos: {
      creacion: string;
      desactivacion: string;
      reactivacion: string;
      password_temporal: string;
      password_cambiada: string;
    };
    errors: {
      noAutorizado: string;
      emailInvalido: string;
      emailExistente: string;
      rolInvalido: string;
      cuentaNoEncontrada: string;
      cuentaPropia: string;
      ultimoAdmin: string;
      yaInactiva: string;
      yaActiva: string;
      motivoRequerido: string;
      emailConfirmacionNoCoincide: string;
      historialEnOtrasCuentas: string;
      tieneRecibos: string;
      // TSM-CR10-FIX-01: named in the receipts history (exclusions, removed receipts).
      historialRecibos: string;
      // F3-03: named in licencias, their proofs or their history.
      tieneLicencias: string;
      publicoComunicados: string;
      accionFallo: string;
    };
  };
  configuracion: {
    kicker: string;
    title: string;
    intro: string;
    loading: string;
    listaFallo: string;
    selectorLabel: string;
    // Singular: a list's name (history).
    listas: Record<"area" | "puesto" | "sucursal" | "convenio" | "tarea" | "categoria", string>;
    // Plural: the selector and the panel heading.
    titulos: Record<"area" | "puesto" | "sucursal" | "convenio" | "tarea" | "categoria", string>;
    puestoHint: string;
    estados: {
      activo: string;
      inactivo: string;
    };
    vacio: string;
    areaVacia: string;
    areaInactiva: string;
    sinAreas: string;
    nombreHint: string;
    // A system item (the "No" convenio, CR-5): badge and note.
    sistema: string;
    sistemaHint: string;
    // A Puesto's Sucursal por defecto (CR-5).
    sucursalDefecto: {
      valor: string;
      ninguna: string;
      inactiva: string;
      accion: string;
      title: string;
      label: string;
      hint: string;
      confirm: string;
      saving: string;
    };
    agregar: {
      label: string;
      labelPuesto: string;
      submit: string;
      submitting: string;
    };
    acciones: {
      grupo: string;
      subir: string;
      bajar: string;
      renombrar: string;
      desactivar: string;
      reactivar: string;
      eliminar: string;
      cancelar: string;
      verHistorial: string;
      volver: string;
    };
    renombrar: {
      title: string;
      label: string;
      hint: string;
      confirm: string;
      saving: string;
    };
    desactivar: {
      title: string;
      body: string;
      bodyArea: string;
      confirm: string;
    };
    eliminar: {
      title: string;
      body: string;
      confirm: string;
    };
    exito: {
      agregado: string;
      renombrado: string;
      desactivado: string;
      reactivado: string;
      movido: string;
      eliminado: string;
      sucursalDefecto: string;
    };
    errors: {
      nombreVacio: string;
      nombreLargo: string;
      nombreDuplicado: string;
      nombreDuplicadoPuesto: string;
      enUso: string;
      cambioConcurrente: string;
      noEncontrado: string;
      extremo: string;
      areaInvalida: string;
      itemSistema: string;
      sucursalInvalida: string;
      accionFallo: string;
    };
    historial: {
      kicker: string;
      title: string;
      intro: string;
      loading: string;
      vacio: string;
      fallo: string;
      limite: string;
      columnas: {
        fecha: string;
        usuario: string;
        lista: string;
        item: string;
        accion: string;
        antes: string;
        despues: string;
      };
      acciones: Record<"alta" | "renombre" | "reorden" | "desactivacion" | "reactivacion" | "baja" | "sucursal_defecto", string>;
      listaConArea: string;
      posicion: string;
      sinValor: string;
      // An actor who cannot be named (never an internal id).
      usuarioNoDisponible: string;
    };
  };
  exportacion: {
    boton: string;
    historialLink: string;
    dialogo: {
      title: string;
      intro: string;
      cantidad: string;
      cantidadUno: string;
      seleccionarTodos: string;
      grupoTodo: string;
      grupoNinguno: string;
      hijos: string;
      hijosNota: string;
      requerido: string;
      exportar: string;
      exportando: string;
      cancelar: string;
    };
    hojas: {
      legajos: string;
      hijos: string;
    };
    exito: string;
    errors: {
      fallo: string;
      seleccion: string;
      sinEmpleados: string;
      demasiadoGrande: string;
    };
    historial: {
      kicker: string;
      title: string;
      intro: string;
      volver: string;
      vacio: string;
      fallo: string;
      limite: string;
      columnas: {
        fecha: string;
        usuario: string;
        cantidad: string;
        campos: string;
        hijos: string;
        filtros: string;
      };
      grupoCompleto: string;
      separador: string;
      si: string;
      no: string;
      sinFiltros: string;
      filtro: string;
      busqueda: string;
      conBajas: string;
      itemNoDisponible: string;
      noCompletada: string;
      usuarioNoDisponible: string;
    };
  };
};

export const copy = {
  app: {
    name: "Mi TSM",
    logoAlt: "Tecno San Martín",
  },
  common: {
    comingSoon: "Esta sección va a estar disponible próximamente.",
    openMenu: "Abrir menú",
    closeMenu: "Cerrar menú",
    ocultarMenu: "Ocultar menú",
    mostrarMenu: "Mostrar menú",
  },
  auth: {
    login: {
      title: "Ingresá a Mi TSM",
      emailLabel: "Email",
      passwordLabel: "Contraseña",
      submit: "Ingresar",
      submitting: "Ingresando…",
    },
    errors: {
      invalidCredentials: "Email o contraseña incorrectos.",
      logoutFailed: "No pudimos cerrar la sesión. Intentá de nuevo.",
      cuentaInactiva: "Tu cuenta está inactiva. Contactá a Recursos Humanos.",
      cuentaNoVerificada:
        "No pudimos verificar tu cuenta. Ingresá de nuevo y, si el problema sigue, contactá a Recursos Humanos.",
      sesionInactividad: "Tu sesión se cerró por inactividad. Ingresá de nuevo para seguir.",
    },
    logout: "Cerrar sesión",
    cuenta: "Cuenta: {email} ({rol})",
    roles: {
      empleado: "Empleado",
      admin: "Administrador",
    },
  },
  nav: {
    label: "Navegación principal",
    miLegajo: "Mi Legajo",
    legajos: "Legajos",
    usuarios: "Usuarios",
    aprobaciones: "Aprobaciones",
    configuracion: "Configuración",
    recibos: "Recibos",
    misRecibos: "Mis Recibos",
    misLicencias: "Licencias",
    comunicados: "Comunicados",
    ausencias: "Ausencias",
    comunicadosSinLeer: "{label}, {n} sin leer",
    misRecibosPendiente: "{label}, 1 pendiente de firma",
    misRecibosPendientes: "{label}, {n} pendientes de firma",
    cambiarPassword: "Cambiar contraseña",
  },
  sesion: {
    avisoTitulo: "¿Seguís ahí?",
    avisoCuerpo:
      "Por inactividad, tu sesión se va a cerrar en {tiempo}. Si tenés cambios sin guardar, se van a perder.",
    seguirConectado: "Seguir conectado",
    cerrarSesion: "Cerrar sesión",
  },
  campana: {
    sinPendientes: "Aprobaciones: no hay nada para resolver",
    pendientes: "Aprobaciones: {n} para resolver",
    tope: "9+",
  },
  theme: {
    toDark: "Modo oscuro",
    toLight: "Modo claro",
  },
  miLegajo: {
    kicker: "Tu información",
    title: "Mi Legajo",
    vacio: {
      title: "Completá tu legajo",
      body: "Todavía no cargaste tus datos. Usá “Editar” en cada sección para completarlos.",
    },
    grupos: {
      A: "Datos personales",
      B: "Domicilio y contacto",
      C: "Datos familiares",
      D: "Datos de emergencia",
    },
    estadosCiviles: {
      soltero: "Soltero",
      casado: "Casado",
      divorciado: "Divorciado",
      viudo: "Viudo",
      union_convivencial: "Unión Convivencial",
    },
    siNo: {
      si: "Sí",
      no: "No",
    },
    antiguedad: {
      menosDeUnMes: "Menos de un mes",
      anio: "{n} año",
      anios: "{n} años",
      mes: "{n} mes",
      meses: "{n} meses",
      separador: " y ",
    },
    sinDato: "Sin completar",
    elegir: "Elegí una opción",
    cuilPlaceholder: "XX-XXXXXXXX-X",
    editar: "Editar",
    guardar: "Guardar",
    guardando: "Guardando…",
    cancelar: "Cancelar",
    hijos: {
      agregar: "Agregar hijo",
      quitar: "Quitar",
      nombre: "Nombre completo",
      fecha: "Fecha de nacimiento",
      ninguno: "No hay hijos cargados.",
      hijoN: "Hijo {n}",
    },
    pendiente: {
      banner:
        "Enviaste cambios que están pendientes de aprobación. Vas a poder editar de nuevo cuando Recursos Humanos los revise.",
      valor: "Pendiente de aprobación: {valor}",
      cancelar: "Cancelar solicitud",
      confirmTitle: "Cancelar solicitud",
      confirmBody: "Vamos a retirar los cambios que enviaste. Tus datos actuales no cambian.",
      confirmar: "Cancelar solicitud",
      volver: "Volver",
    },
    rechazada: {
      banner: "Tu última solicitud fue rechazada. Motivo: «{motivo}». Podés corregir los datos y enviarlos de nuevo.",
    },
    admin: {
      nota: "Como administrador, tus cambios se guardan directamente, sin pasar por aprobación. Tus datos laborales se editan desde Legajos.",
    },
    exito: {
      enviada: "Enviamos tus cambios. Quedan pendientes hasta que Recursos Humanos los revise.",
      guardado: "Guardamos los cambios.",
      cancelada: "Cancelamos la solicitud.",
    },
    errors: {
      revisarCampos: "Revisá los datos marcados.",
      soloEmpleados: "Como administrador, guardá tus cambios directamente.",
      soloAdmin: "No tenés permiso para guardar cambios directamente.",
    },
    documentos: {
      title: "Documentos",
      intro: "Subí archivos PDF, JPG o PNG de hasta 10 MB.",
      columnas: {
        documento: "Documento",
        estado: "Estado",
        fecha: "Fecha de carga",
        acciones: "Acciones",
      },
      estados: {
        aprobado: "Aprobado",
        pendiente: "Pendiente de aprobación",
        rechazado: "Rechazado",
        faltante: "Sin cargar",
      },
      soloAdmin: {
        aprobado: "Cargado por Recursos Humanos",
        faltante: "Lo carga Recursos Humanos",
      },
      requerido: "Obligatorio",
      opcional: "Opcional",
      archivoLabel: "Archivo para {documento}",
      subir: "Subir",
      subirNuevo: "Subir otro",
      subiendo: "Subiendo…",
      descargar: "Descargar",
      descargarPendiente: "Descargar el enviado",
      eliminar: "Eliminar",
      eliminarTitle: "Eliminar documento",
      eliminarBody: "Vamos a eliminar el archivo que subiste y que todavía no fue revisado.",
      motivoRechazo: "Motivo del rechazo: {motivo}",
      vigenteNota: "El documento aprobado sigue vigente hasta que se apruebe el nuevo.",
      exito: {
        subido: "Subimos el documento. Queda pendiente de aprobación.",
        subidoAdmin: "Subimos el documento.",
        eliminado: "Eliminamos el documento.",
      },
      errors: {
        subirFallo: "No pudimos subir el archivo. Intentá de nuevo.",
        eliminarFallo: "No pudimos eliminar el documento. Intentá de nuevo.",
        limpiezaFallo:
          "No pudimos completar la subida. Volvé a intentar en unos minutos y, si sigue pasando, avisá a Recursos Humanos.",
        soloAdmin: "Este documento lo carga Recursos Humanos.",
      },
    },
  },
  legajos: {
    kicker: "Administración",
    title: "Legajos",
    loading: "Cargando legajos…",
    listaFallo: "No pudimos cargar los legajos. Intentá de nuevo.",
    vacio: "Todavía no hay empleados con legajo.",
    sinResultados: "No encontramos empleados con esa búsqueda o esos filtros.",
    total: "{n} de {total} empleados",
    busqueda: {
      label: "Buscar",
    },
    filtros: {
      label: "Filtros",
      todos: "Todos",
      todas: "Todas",
      mostrarBajas: "Mostrar dados de baja",
      limpiar: "Limpiar filtros",
    },
    columnas: {
      empleado: "Empleado",
      cuil: "CUIL",
    },
    sinNombre: "Sin nombre cargado",
    sinDato: "—",
    dadoDeBaja: "Dado de baja",
    kpi: {
      label: "Indicadores de legajos",
      recibosSinFirmar: "Empleados con recibos sin firmar",
      verEstado: "Ver estado de firmas",
      cargando: "Contando recibos sin firmar…",
      fallo: "No pudimos contar los recibos sin firmar. Actualizá la página para volver a intentar.",
    },
    kpiLicencia: {
      label: "Indicador de licencias",
      enLicencia: "En licencia",
      ver: "Ver ausencias del mes",
      cargando: "Contando personas en licencia…",
      fallo: "No pudimos contar las personas en licencia. Actualizá la página para volver a intentar.",
    },
    detalle: {
      kicker: "Legajo",
      volver: "Volver a Legajos",
      verCuenta: "Ver cuenta en Usuarios",
      nota: "Los cambios que hagas acá se guardan directamente, sin pasar por aprobación.",
      propio: "Este es tu propio legajo. Desde acá también podés editar tus datos laborales.",
      cuentaInactiva: "La cuenta de este empleado está dada de baja. Su legajo se puede consultar y corregir.",
      solicitudPendiente:
        "Este empleado tiene una solicitud de cambios pendiente. Sus datos personales, de contacto, familiares y de emergencia no se pueden editar hasta que se resuelva. Los datos laborales y los documentos se pueden editar igual.",
      revisarSolicitud: "Revisar solicitud",
      cargaFallo: "No pudimos cargar este legajo. Intentá de nuevo.",
    },
    documentos: {
      intro: "Subí archivos PDF, JPG o PNG de hasta 10 MB. Los documentos que subas quedan aprobados.",
      eliminarVigenteBody: "Vamos a eliminar el documento vigente. Esta acción no se puede deshacer.",
      reemplazar: "Reemplazar",
      reemplazarTitle: "Reemplazar {documento}",
      reemplazarBody: "Elegí qué hacer con el documento actual ({archivo}) y después elegí el archivo nuevo.",
      conservar: {
        label: "Conservar historial",
        descripcion: "El documento actual queda en el historial del legajo y lo vas a poder descargar.",
      },
      definitivo: {
        label: "Reemplazar definitivamente",
        descripcion: "El documento actual se borra para siempre, con su archivo.",
      },
      elegirArchivo: "Elegir archivo",
      confirmarTitle: "Reemplazar definitivamente",
      confirmarBody:
        "Vamos a borrar para siempre el documento actual ({archivo}) cuando subas el nuevo. Esta acción no se puede deshacer.",
      confirmar: "Sí, reemplazar definitivamente",
      volver: "Volver",
      reemplazado: "Reemplazamos el documento.",
      historial: {
        title: "Historial de {documento}",
        intro: "Versiones anteriores que se reemplazaron conservando el historial. Solo las ven los administradores.",
        columnas: {
          archivo: "Archivo",
          cargado: "Cargado",
          reemplazado: "Reemplazado",
          quien: "Reemplazado por",
          acciones: "Acciones",
        },
        sinDato: "—",
      },
      errors: {
        modoRequerido: "Elegí si querés conservar el documento actual en el historial o reemplazarlo definitivamente.",
        limpiezaFallo:
          "Reemplazamos el documento, pero no pudimos borrar el archivo anterior. Se va a borrar automáticamente más tarde.",
      },
    },
    errors: {
      solicitudPendiente:
        "Este empleado tiene una solicitud de cambios pendiente. Tiene que resolverse antes de editar estos datos.",
      documentoPendiente:
        "Este empleado tiene un documento de este tipo pendiente de aprobación. Tiene que resolverse antes de subir otro.",
      noEncontrado: "No encontramos este legajo.",
    },
  },
  usuarios: {
    kicker: "Administración",
    title: "Usuarios",
    nuevoUsuario: "Nuevo usuario",
    loading: "Cargando cuentas…",
    filtro: {
      label: "Estado de la cuenta",
      activas: "Activas",
      todas: "Todas",
    },
    busqueda: {
      label: "Buscar",
      placeholder: "Email o nombre",
    },
    columnas: {
      cuenta: "Cuenta",
      nombre: "Nombre",
      email: "Email",
      rol: "Rol",
      estado: "Estado de la cuenta",
      acciones: "Acciones",
    },
    passwordPendiente: "Cambio de contraseña pendiente",
    sinNombre: "Sin nombre en el legajo",
    tuCuenta: "Tu cuenta",
    vacio: "Todavía no hay cuentas.",
    sinResultados: "No hay cuentas que coincidan con la búsqueda.",
    listaFallo: "No pudimos cargar las cuentas. Actualizá la página para intentar de nuevo.",
    acciones: {
      restablecer: "Restablecer contraseña",
      desactivar: "Desactivar",
      reactivar: "Reactivar",
      purgar: "Purgar",
      cancelar: "Cancelar",
      cerrar: "Cerrar",
      verHistorial: "Ver historial",
    },
    crear: {
      title: "Nuevo usuario",
      intro:
        "La cuenta se crea con una contraseña temporal. La persona tiene que cambiarla la primera vez que ingresa.",
      emailLabel: "Email",
      rolLabel: "Rol",
      passwordLabel: "Contraseña temporal",
      passwordHint: "Al menos 8 caracteres. Podés escribirla o generar una.",
      generar: "Generar",
      submit: "Crear usuario",
      submitting: "Creando…",
    },
    passwordUnaVez: {
      title: "Contraseña temporal",
      creada: "Creamos la cuenta de {email}.",
      restablecida: "Restablecimos la contraseña de {email}.",
      note:
        "Pasale esta contraseña a la persona. No la vamos a volver a mostrar: copiala antes de cerrar.",
      copiar: "Copiar",
      copiada: "Copiada",
      listo: "Listo, ya la copié",
    },
    restablecer: {
      title: "Restablecer contraseña",
      body:
        "Vamos a asignarle a {email} una contraseña temporal. Sus sesiones abiertas se cierran y tiene que cambiarla la próxima vez que ingrese.",
      confirm: "Restablecer",
    },
    desactivar: {
      title: "Desactivar cuenta",
      body:
        "{email} no va a poder ingresar a Mi TSM y sus sesiones abiertas se cierran. Sus datos y su historial se conservan, y podés reactivarla cuando quieras.",
      motivoLabel: "Motivo",
      confirm: "Desactivar",
    },
    reactivar: {
      title: "Reactivar cuenta",
      body: "{email} va a poder volver a ingresar a Mi TSM.",
      confirm: "Reactivar",
    },
    purgar: {
      title: "Purgar cuenta",
      body:
        "Esto borra para siempre la cuenta de {email}: su legajo, sus documentos, sus solicitudes y su historial. No se puede deshacer. Usalo solo con cuentas de prueba; para una baja real, desactivá la cuenta.",
      emailLabel: "Escribí el email de la cuenta para confirmar",
      confirm: "Purgar para siempre",
    },
    exito: {
      creada: "Creamos la cuenta.",
      restablecida: "Restablecimos la contraseña.",
      desactivada: "Desactivamos la cuenta.",
      reactivada: "Reactivamos la cuenta.",
      purgada: "Purgamos la cuenta.",
    },
    detalle: {
      kicker: "Usuarios",
      volver: "Volver a Usuarios",
      datos: "Datos de la cuenta",
      historial: "Historial de la cuenta",
      sinEventos: "Todavía no hay eventos para esta cuenta.",
      historialFallo: "No pudimos cargar el historial. Actualizá la página para intentar de nuevo.",
      columnas: {
        evento: "Evento",
        fecha: "Fecha",
        quien: "Quién",
        motivo: "Motivo",
      },
    },
  },
  legajo: {
    validation: {
      required: "Completá este dato.",
      dniDigits: "Ingresá el DNI solo con números, sin puntos ni espacios.",
      emailInvalid: "Ingresá un correo electrónico válido.",
      dateInvalid: "Ingresá una fecha válida.",
      optionInvalid: "Elegí una de las opciones.",
      partidoOtroRequired: "Indicá el partido.",
      partidoOtroNotAllowed: "Completá este dato solo si elegiste «Otro».",
      hijosRequired: "Agregá al menos un hijo o elegí «No».",
      hijosNotAllowed: "Si elegiste «No», no agregues hijos.",
      puestoFueraDeArea: "Elegí un puesto del área seleccionada.",
      itemInactivo: "Esa opción está inactiva. Elegí otra.",
      cuilInvalid: "Ingresá un CUIL válido, con el formato XX-XXXXXXXX-X.",
      cuilPrefijo: "El CUIL tiene que empezar con 20, 23, 24 o 27.",
      cuilDigito: "El dígito verificador del CUIL no es correcto. Revisalo y volvé a intentar.",
      telefonoInvalid:
        "Ingresá un teléfono de 8 a 20 caracteres: números y, si hace falta, espacios, guiones, paréntesis y un + al principio.",
      fechaFutura: "La fecha no puede ser posterior a hoy.",
    },
  },
  documentos: {
    tipos: {
      dni_frente: "DNI (frente)",
      dni_dorso: "DNI (dorso)",
      licencia_conducir: "Licencia de conducir",
      alta_afip: "Alta de AFIP",
    },
    validation: {
      fileRequired: "Elegí un archivo para subir.",
      fileNameTooLong: "El nombre del archivo es demasiado largo. Renombralo y volvé a intentar.",
      fileEmpty: "El archivo está vacío. Elegí otro.",
      fileTooLarge: "El archivo supera los 10 MB. Elegí uno más liviano.",
      fileTypeNotAllowed: "Subí un archivo PDF, JPG o PNG.",
      fileTypeMismatch:
        "La extensión del archivo no coincide con su formato. Revisalo y volvé a intentar.",
      tipoInvalid: "Elegí un tipo de documento válido.",
    },
    errors: {
      downloadFailed: "No pudimos abrir el documento. Intentá de nuevo.",
    },
  },
  aprobaciones: {
    campos: {
      nombres: "Nombres",
      apellido: "Apellido",
      dni: "DNI",
      nacionalidad: "Nacionalidad",
      cuil: "CUIL",
      fecha_nacimiento: "Fecha de nacimiento",
      calle_altura: "Calle y altura",
      piso_depto: "Piso y departamento",
      localidad: "Localidad",
      partido: "Partido",
      partido_otro: "Partido (otro)",
      telefono_celular: "Teléfono celular personal",
      email_personal: "Correo electrónico personal",
      estado_civil: "Estado civil",
      nombre_conyuge: "Nombre completo cónyuge / concubino",
      tiene_hijos: "Tiene hijos",
      hijos: "Hijos",
      grupo_sanguineo: "Grupo sanguíneo",
      alergias: "Alergias",
      medicacion_habitual: "Medicación habitual",
      obra_social: "Obra social / prepaga",
      numero_afiliado: "Número de afiliado",
      emergencia_nombre: "Nombre completo",
      emergencia_parentesco: "Relación de parentesco",
      emergencia_domicilio: "Domicilio completo",
      emergencia_telefono: "Teléfono",
    },
    solicitudEstados: {
      pendiente: "Pendiente de aprobación",
      aprobada: "Aprobada",
      rechazada: "Rechazada",
      cancelada: "Cancelada",
    },
    documentoEstados: {
      pendiente: "Pendiente de aprobación",
      aprobado: "Aprobado",
      rechazado: "Rechazado",
      reemplazado: "Reemplazado",
    },
    pendienteHint: "Enviaste un cambio. Se va a aplicar cuando lo apruebe un administrador.",
    motivoRechazoLabel: "Motivo del rechazo",
    bandeja: {
      kicker: "Administración",
      title: "Aprobaciones",
      intro: "Cambios de datos, documentos y pedidos de licencia, del más antiguo al más reciente.",
      loading: "Cargando aprobaciones…",
      vacio: "No hay nada para resolver.",
      listaFallo: "No pudimos cargar las aprobaciones. Actualizá la página para intentar de nuevo.",
      total: "{n} para resolver",
      columnas: {
        empleado: "Empleado",
        enviado: "Enviado",
        pendiente: "Pendiente",
        acciones: "Acciones",
      },
      tipoSolicitud: "Cambio de datos: {grupos}",
      tipoDocumento: "Documento: {documento}",
      sinNombre: "Sin nombre cargado",
      numeroLegajo: "Legajo {numero}",
      dadoDeBaja: "Dado de baja",
      propio: "Tu legajo",
      revisar: "Revisar",
    },
    detalle: {
      kicker: "Aprobaciones",
      volver: "Volver a Aprobaciones",
      verLegajo: "Ver legajo",
      solicitudTitle: "Solicitud de cambios",
      documentoTitle: "Documento enviado",
      enviado: "Enviado el {fecha}",
      nota:
        "Aprobás o rechazás la solicitud completa, tal como la envió el empleado. Si hay que corregir algo, rechazala indicando el motivo, o aprobala y después editá el legajo.",
      notaDocumento: "Al aprobarlo, este archivo pasa a ser el documento vigente. El anterior queda en el historial.",
      columnas: {
        campo: "Dato",
        actual: "Valor actual",
        propuesto: "Valor enviado",
      },
      sinDiferencias: "Los valores enviados en este grupo ya coinciden con los actuales.",
      hijos: {
        title: "Cambios en hijos",
        agregado: "Se agrega",
        quitado: "Se quita",
        modificado: "Cambia la fecha de nacimiento",
        antes: "(antes: {fecha})",
      },
      propio:
        "Este pedido es sobre tu propio legajo. No podés aprobarlo ni rechazarlo: tiene que decidirlo otro administrador.",
      cuentaInactiva: "La cuenta de este empleado está dada de baja.",
      aprobar: "Aprobar",
      aprobando: "Aprobando…",
      rechazar: "Rechazar",
      rechazarTitle: "Rechazar solicitud",
      rechazarDocumentoTitle: "Rechazar documento",
      rechazarBody: "El empleado va a ver este motivo tal como lo escribas.",
      motivoHint: "Obligatorio. Hasta {max} caracteres.",
      confirmarRechazo: "Rechazar",
      rechazando: "Rechazando…",
      cancelar: "Cancelar",
      noEncontrado: "No encontramos este pedido. Puede que el empleado lo haya cancelado.",
      cargaFallo: "No pudimos cargar este pedido. Intentá de nuevo.",
      documento: {
        enviado: "Archivo enviado",
        vigente: "Documento vigente",
        sinVigente: "No hay un documento aprobado de este tipo.",
        descargar: "Descargar",
        vistaPrevia: "Vista previa de {documento}",
        sinVistaPrevia: "No hay vista previa. Descargá el archivo para verlo.",
      },
    },
    exito: {
      solicitudAprobada: "Aprobamos la solicitud. El empleado ya ve los datos nuevos.",
      solicitudRechazada: "Rechazamos la solicitud. El empleado va a ver el motivo.",
      documentoAprobado: "Aprobamos el documento.",
      documentoRechazado: "Rechazamos el documento. El empleado va a ver el motivo.",
    },
    errors: {
      solicitudPendiente:
        "Ya tenés una solicitud pendiente. Esperá a que la revisen o cancelala antes de enviar otra.",
      documentoPendiente:
        "Ya hay un documento de este tipo pendiente de aprobación. Esperá a que lo revisen o eliminalo antes de subir otro.",
      sinCambios: "No hay cambios para enviar.",
      motivoRequerido: "Indicá el motivo del rechazo.",
      motivoLargo: "El motivo puede tener hasta {max} caracteres.",
      noPendiente: "Esta solicitud ya fue revisada o cancelada.",
      yaDecidido: "Este pedido ya fue revisado o cancelado. Actualizamos la lista.",
      cuentaPropia: "No podés decidir sobre tu propio legajo. Tiene que hacerlo otro administrador.",
      revalidacion:
        "Algunos datos enviados ya no son válidos ({campos}). No se puede aprobar: rechazá la solicitud indicando el motivo.",
      guardarFallo: "No pudimos guardar los cambios. Intentá de nuevo.",
      valorInvalido: "Alguno de los datos no es válido. Revisalo y volvé a intentar.",
    },
  },
  password: {
    kicker: "Tu cuenta",
    title: "Cambiá tu contraseña",
    intro:
      "Estás usando una contraseña temporal. Elegí una nueva para seguir usando Mi TSM.",
    introVoluntaria: "Elegí una nueva contraseña para tu cuenta.",
    actualLabel: "Contraseña actual",
    nuevaLabel: "Nueva contraseña",
    confirmacionLabel: "Repetí la nueva contraseña",
    hint: "Usá al menos 8 caracteres.",
    submit: "Guardar contraseña",
    submitting: "Guardando…",
    errors: {
      actualRequerida: "Ingresá tu contraseña actual.",
      actualIncorrecta: "La contraseña actual no es correcta. Revisala y volvé a intentar.",
      demasiadoCorta: "La contraseña tiene que tener al menos 8 caracteres.",
      demasiadoLarga: "La contraseña puede tener hasta 72 caracteres.",
      noCoinciden: "Las contraseñas no coinciden. Revisalas y volvé a intentar.",
      igualActual: "La nueva contraseña tiene que ser distinta de la actual.",
      guardarFallo: "No pudimos cambiar la contraseña. Intentá de nuevo.",
    },
  },
  cuentas: {
    estados: {
      activa: "Activa",
      inactiva: "Inactiva",
    },
    eventos: {
      creacion: "Cuenta creada",
      desactivacion: "Cuenta desactivada",
      reactivacion: "Cuenta reactivada",
      password_temporal: "Contraseña temporal asignada",
      password_cambiada: "Contraseña cambiada",
    },
    errors: {
      noAutorizado: "No tenés permiso para realizar esta acción.",
      emailInvalido: "Ingresá un email válido.",
      emailExistente: "Ya existe una cuenta con ese email.",
      rolInvalido: "Elegí un rol válido.",
      cuentaNoEncontrada: "No encontramos la cuenta. Actualizá la página y volvé a intentar.",
      cuentaPropia: "No podés realizar esta acción sobre tu propia cuenta.",
      ultimoAdmin: "No podés desactivar ni purgar al último administrador activo.",
      yaInactiva: "La cuenta ya está inactiva.",
      yaActiva: "La cuenta ya está activa.",
      motivoRequerido: "Indicá el motivo de la desactivación.",
      emailConfirmacionNoCoincide:
        "El email no coincide con el de la cuenta. Revisalo y volvé a intentar.",
      historialEnOtrasCuentas:
        "Esta cuenta figura en el historial de otras cuentas y no se puede purgar. Desactivala en su lugar.",
      tieneRecibos:
        "No se puede purgar la cuenta porque tiene recibos de sueldo cargados. Desactivala en su lugar.",
      historialRecibos: "Esta cuenta tiene historial en Recibos y no se puede purgar.",
      tieneLicencias: "Esta cuenta tiene licencias y no se puede purgar.",
      publicoComunicados: "Esta cuenta publicó comunicados y no se puede purgar.",
      accionFallo: "No pudimos completar la acción. Intentá de nuevo.",
    },
  },
  configuracion: {
    kicker: "Administración",
    title: "Configuración",
    intro:
      "Mantené las listas que se usan en los legajos. Cada cambio queda registrado en el historial.",
    loading: "Cargando las listas…",
    listaFallo: "No pudimos cargar las listas. Actualizá la página para volver a intentar.",
    selectorLabel: "Lista",
    listas: {
      area: "Área",
      puesto: "Puesto",
      sucursal: "Sucursal",
      convenio: "Convenio",
      tarea: "Tarea",
      categoria: "Categoría",
    },
    titulos: {
      area: "Áreas",
      puesto: "Puestos",
      sucursal: "Sucursales",
      convenio: "Convenios",
      tarea: "Tareas",
      categoria: "Categorías",
    },
    puestoHint: "Cada puesto pertenece a un área.",
    estados: {
      activo: "Activo",
      inactivo: "Inactivo",
    },
    vacio: "Esta lista todavía no tiene ítems.",
    areaVacia: "Esta área todavía no tiene puestos.",
    areaInactiva: "Área inactiva: sus puestos no aparecen en nuevas selecciones.",
    sinAreas: "Primero agregá un área para poder cargar puestos.",
    nombreHint: "Hasta 60 caracteres.",
    sistema: "Sistema",
    sistemaHint: "Ítem del sistema: podés cambiarlo de orden, pero no renombrarlo, desactivarlo ni eliminarlo.",
    sucursalDefecto: {
      valor: "Sucursal por defecto: {nombre}",
      ninguna: "Sin sucursal por defecto",
      inactiva: "{nombre} (inactiva)",
      accion: "Sucursal por defecto",
      title: "Sucursal por defecto de «{nombre}»",
      label: "Sucursal por defecto",
      hint: "Cuando elijas este puesto en un legajo, la sucursal se va a completar con esta. Siempre la podés cambiar en el legajo.",
      confirm: "Guardar",
      saving: "Guardando…",
    },
    agregar: {
      label: "Nuevo ítem",
      labelPuesto: "Nuevo puesto en {area}",
      submit: "Agregar",
      submitting: "Agregando…",
    },
    acciones: {
      grupo: "Acciones para {nombre}",
      subir: "Subir {nombre}",
      bajar: "Bajar {nombre}",
      renombrar: "Renombrar",
      desactivar: "Desactivar",
      reactivar: "Reactivar",
      eliminar: "Eliminar",
      cancelar: "Cancelar",
      verHistorial: "Ver historial",
      volver: "Volver a Configuración",
    },
    renombrar: {
      title: "Renombrar «{nombre}»",
      label: "Nuevo nombre",
      hint: "El nuevo nombre se va a ver en todos los registros que usan este ítem.",
      confirm: "Guardar",
      saving: "Guardando…",
    },
    desactivar: {
      title: "Desactivar «{nombre}»",
      body: "No va a aparecer en nuevas selecciones. Los registros que ya lo tienen lo conservan. Podés reactivarlo cuando quieras.",
      bodyArea:
        "No va a aparecer en nuevas selecciones, y sus puestos tampoco, sin que cambie su estado. Los registros que ya los tienen los conservan. Podés reactivarla cuando quieras.",
      confirm: "Desactivar",
    },
    eliminar: {
      title: "Eliminar «{nombre}»",
      body: "Nunca se usó, así que podés eliminarlo. Esta acción no se puede deshacer.",
      confirm: "Eliminar",
    },
    exito: {
      agregado: "Agregaste «{nombre}».",
      renombrado: "Renombraste el ítem a «{nombre}».",
      desactivado: "Desactivaste «{nombre}».",
      reactivado: "Reactivaste «{nombre}».",
      movido: "Cambiaste el orden de «{nombre}».",
      eliminado: "Eliminaste «{nombre}».",
      sucursalDefecto: "Guardaste la sucursal por defecto de «{nombre}».",
    },
    errors: {
      nombreVacio: "Ingresá un nombre.",
      nombreLargo: "El nombre puede tener hasta 60 caracteres.",
      nombreDuplicado: "Ya existe un ítem con ese nombre en esta lista. Revisá mayúsculas, acentos y espacios.",
      nombreDuplicadoPuesto: "Ya existe un puesto con ese nombre en esta área. Revisá mayúsculas, acentos y espacios.",
      enUso: "Este ítem está en uso y no se puede eliminar. Desactivalo para que no aparezca en nuevas selecciones.",
      cambioConcurrente: "Alguien cambió esta lista mientras la editabas. Actualizamos la lista: revisala y volvé a intentar.",
      noEncontrado: "El ítem ya no existe. Actualizamos la lista.",
      extremo: "El ítem ya está en esa punta de la lista.",
      areaInvalida: "Elegí un área válida.",
      itemSistema: "Este ítem es del sistema: no se puede renombrar, desactivar ni eliminar.",
      sucursalInvalida: "Elegí una sucursal activa de la lista.",
      accionFallo: "No pudimos guardar el cambio. Intentá de nuevo.",
    },
    historial: {
      kicker: "Configuración",
      title: "Historial de cambios",
      intro: "Todos los cambios en las listas, del más reciente al más antiguo.",
      loading: "Cargando el historial…",
      vacio: "Todavía no hay cambios registrados.",
      fallo: "No pudimos cargar el historial. Actualizá la página para volver a intentar.",
      limite: "Se muestran los últimos {n} cambios.",
      columnas: {
        fecha: "Fecha",
        usuario: "Usuario",
        lista: "Lista",
        item: "Ítem",
        accion: "Acción",
        antes: "Antes",
        despues: "Después",
      },
      acciones: {
        alta: "Alta",
        renombre: "Cambio de nombre",
        reorden: "Cambio de orden",
        desactivacion: "Desactivación",
        reactivacion: "Reactivación",
        baja: "Eliminación",
        sucursal_defecto: "Cambio de sucursal por defecto",
      },
      listaConArea: "{lista} ({area})",
      posicion: "Posición {n}",
      sinValor: "—",
      usuarioNoDisponible: "Usuario no disponible",
    },
  },
  exportacion: {
    boton: "Exportar a Excel",
    historialLink: "Historial de exportaciones",
    dialogo: {
      title: "Exportar a Excel",
      intro: "Elegí qué datos incluir. Se exportan los empleados que muestra la lista con los filtros y la búsqueda actuales.",
      cantidad: "Se van a exportar {n} empleados.",
      cantidadUno: "Se va a exportar 1 empleado.",
      seleccionarTodos: "Seleccionar todos",
      grupoTodo: "Todo",
      grupoNinguno: "Ninguno",
      hijos: "Hijos",
      hijosNota: "En una hoja aparte, una fila por hijo.",
      requerido: "Elegí al menos un dato.",
      exportar: "Exportar",
      exportando: "Exportando…",
      cancelar: "Cancelar",
    },
    hojas: {
      legajos: "Legajos",
      hijos: "Hijos",
    },
    exito: "Descargamos el archivo.",
    errors: {
      fallo: "No pudimos generar el archivo. Intentá de nuevo.",
      seleccion: "Revisá los datos elegidos e intentá de nuevo.",
      sinEmpleados: "No hay empleados para exportar con estos filtros.",
      demasiadoGrande: "La exportación es demasiado grande. Elegí menos datos o aplicá filtros para exportar menos empleados.",
    },
    historial: {
      kicker: "Legajos",
      title: "Historial de exportaciones",
      intro: "Cada exportación a Excel queda registrada: quién la hizo, cuándo, qué datos incluyó, cuántos empleados y con qué filtros.",
      volver: "Volver a Legajos",
      vacio: "Todavía no hay exportaciones.",
      fallo: "No pudimos cargar el historial. Intentá de nuevo.",
      limite: "Se muestran las últimas {n} exportaciones.",
      columnas: {
        fecha: "Fecha y hora",
        usuario: "Usuario",
        cantidad: "Empleados",
        campos: "Datos",
        hijos: "Hijos",
        filtros: "Filtros",
      },
      grupoCompleto: "{grupo} (todos)",
      separador: " · ",
      si: "Sí",
      no: "No",
      sinFiltros: "Sin filtros",
      filtro: "{filtro}: {valor}",
      busqueda: "Búsqueda: «{texto}»",
      conBajas: "Con dados de baja",
      itemNoDisponible: "Ítem no disponible",
      noCompletada: "No se completó",
      usuarioNoDisponible: "Usuario no disponible",
    },
  },
} as const satisfies Copy;
