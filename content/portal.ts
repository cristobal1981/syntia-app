import type { PortalRole } from '@/src/modules/auth/domain/types'

export const portal = {
  offline: {
    message: 'Sin conexión. Lo que envíes ahora puede no llegar: revisa tu red.',
  },
  viewAs: {
    bannerPrefix: 'Estás viendo el portal de',
    exit: 'Salir de la vista',
    exitShort: 'Salir',
  },
  login: {
    title: 'Acceso a la plataforma',
    description:
      'Tu espacio seguro para documentos, trámites y comunicación con tu asesoría.',
    emailLabel: 'Correo electrónico',
    passwordLabel: 'Contraseña',
    submitLabel: 'Entrar',
    googleLabel: 'Continuar con Google',
    orDivider: 'o',
    forgotPasswordLabel: '¿Olvidaste tu contraseña?',
    showPasswordLabel: 'Mostrar contraseña',
    hidePasswordLabel: 'Ocultar contraseña',
    backToSiteLabel: 'Volver al sitio',
    errors: {
      invalid_credentials: 'Correo o contraseña incorrectos.',
      not_configured:
        'El acceso al portal requiere Supabase. Configura las variables de entorno.',
      unknown: 'No pudimos iniciar sesión. Inténtalo de nuevo.',
      oauth_not_configured:
        'El acceso con Google aún no está configurado. Contacta con tu administrador.',
      oauth_failed: 'No pudimos conectar con Google. Inténtalo de nuevo.',
      auth_callback: 'No pudimos completar el acceso. Vuelve a intentarlo.',
      worker_access_disabled:
        'Tu acceso como colaborador ha sido desactivado. Contacta con el titular de la cuenta.',
      account_disabled:
        'Esta cuenta no tiene acceso a la plataforma. Contacta con tu asesoría.',
    },
  },
  recovery: {
    title: 'Recuperar contraseña',
    description:
      'Te enviaremos un enlace seguro a tu correo para restablecer el acceso.',
    emailLabel: 'Correo electrónico',
    submitLabel: 'Enviar enlace',
    backToLoginLabel: 'Volver al inicio de sesión',
    successMessage:
      'Si existe una cuenta con ese correo, recibirás un enlace en unos minutos. Revisa también la carpeta de spam.',
    errors: {
      not_configured:
        'La recuperación requiere Supabase, Resend y SUPABASE_SERVICE_ROLE_KEY configurados.',
      invalid_email: 'Introduce un correo electrónico válido.',
      unknown: 'No pudimos enviar el enlace. Inténtalo de nuevo.',
    },
  },
  reset: {
    title: 'Nueva contraseña',
    description: 'Elige una contraseña segura para volver a acceder a tu cuenta.',
    passwordLabel: 'Nueva contraseña',
    passwordRequirements: {
      intro: 'La nueva contraseña debe contener:',
      minLength: 'Al menos 8 caracteres',
      uppercase: 'Una letra mayúscula',
      lowercase: 'Una letra minúscula',
      digit: 'Un número',
      symbol: 'Un símbolo (!, @, #…)',
    },
    confirmPasswordLabel: 'Confirmar contraseña',
    submitLabel: 'Guardar contraseña',
    backToLoginLabel: 'Volver al inicio de sesión',
    requestNewLinkLabel: 'Solicitar un nuevo enlace',
    verifyingLink: 'Verificando enlace…',
    unavailable: {
      eyebrow: 'Restablecer contraseña',
      title: 'Este enlace no está disponible',
      description:
        'El enlace que has abierto no es válido, ha caducado o ya no está activo.',
      ctaLabel: 'Solicitar un nuevo enlace',
    },
    errors: {
      not_configured:
        'El restablecimiento requiere Supabase. Configura las variables de entorno.',
      invalid_link: 'Este enlace no es válido o ha caducado.',
      weak_password:
        'La contraseña debe tener al menos 8 caracteres, con mayúscula, minúscula, número y símbolo.',
      weak_password_short: 'Usa al menos 8 caracteres.',
      weak_password_uppercase: 'Incluye al menos una letra mayúscula.',
      weak_password_lowercase: 'Incluye al menos una letra minúscula.',
      weak_password_digit: 'Incluye al menos un número.',
      weak_password_symbol: 'Incluye al menos un símbolo.',
      mismatch: 'Las contraseñas no coinciden.',
      same_password: 'La nueva contraseña debe ser distinta a la actual.',
      unknown: 'No pudimos actualizar la contraseña. Inténtalo de nuevo.',
      account_disabled:
        'Esta cuenta no tiene acceso a la plataforma. Contacta con tu asesoría.',
      password_updated_login:
        'Tu contraseña se ha cambiado, pero no pudimos abrir la sesión. Entra con la contraseña nueva.',
    },
  },
  search: {
    suggestionsTitle: 'Ir a',
    resultsTitle: 'Resultados',
    actionsTitle: 'Buscar en',
    emptyTitle: 'Sin resultados',
    emptyDescription:
      'Prueba con otra palabra o navega desde el menú lateral.',
    dialogTitle: 'Buscar en el portal',
    dialogDescription:
      'Escribe para buscar páginas y acciones del portal.',
    actionCreateConsulta: 'Nueva consulta',
    actions: {
      tramites: 'Buscar trámites: «{query}»',
      obligaciones: 'Buscar obligaciones: «{query}»',
      documentos: 'Buscar documentos: «{query}»',
      clientes: 'Buscar clientes: «{query}»',
    },
    extras: {
      client: [
        {
          id: 'extra:guias',
          label: 'Guías',
          description: 'Guías prácticas y plazos fiscales',
          href: '/guias',
          icon: 'guides' as const,
          keywords: ['guías', 'guias', 'plazos', 'calendario fiscal', 'ayuda'],
        },
        {
          id: 'extra:guia-modelos',
          label: 'Guía de modelos tributarios',
          description: 'Para qué sirve cada modelo fiscal',
          href: '/guias/modelos-aeat',
          icon: 'guides' as const,
          keywords: ['modelos', 'iva', 'irpf', 'guía', 'fiscal', 'tributario'],
        },
      ],
      worker: [
        {
          id: 'extra:guias',
          label: 'Guías',
          description: 'Guías prácticas y plazos fiscales',
          href: '/guias',
          icon: 'guides' as const,
          keywords: ['guías', 'guias', 'plazos', 'calendario fiscal', 'ayuda'],
        },
      ],
      admin: [],
      advisor: [],
    },
  },
  shell: {
    signOutLabel: 'Cerrar sesión',
    profileMenu: {
      triggerLabel: 'Abrir menú de perfil',
      settings: 'Configurar perfil',
    },
    dashboardTitle: 'Inicio',
    searchPlaceholder: 'Buscar…',
    sidebarExpandLabel: 'Mostrar menú',
    sidebarCollapseLabel: 'Ocultar menú',
    mobileNavOpenLabel: 'Abrir menú',
    mobileNavCloseLabel: 'Cerrar menú',
    theme: {
      label: 'Tema',
      light: 'Claro',
      dark: 'Oscuro',
      system: 'Sistema',
      currentPrefix: 'Tema:',
      switchToPrefix: 'Cambiar a',
    },
    accessibility: {
      label: 'Opciones de accesibilidad',
      title: 'Accesibilidad',
      fontSize: {
        label: 'Tamaño del texto',
        options: {
          sm: 'Pequeño',
          md: 'Normal',
          lg: 'Grande',
          xl: 'Muy grande',
        },
      },
      highContrast: 'Alto contraste',
      underlineLinks: 'Subrayar enlaces',
    },
    quickInvoice: {
      label: 'Factura de compra',
      shortLabel: 'Factura',
      subtitle: 'Subida rápida',
      busy: 'Subiendo…',
      hint: 'Subir una factura de compra a «{folder}»',
      notice: {
        title: 'Subir factura de compra',
        intro: 'Elige tus facturas y se guardarán directamente en esta carpeta de Documentos:',
        pathRoot: 'Documentos',
        limits: 'PDF, imágenes u Office. Hasta 10 archivos y 10 MB en total.',
        dontShowAgain: 'No volver a mostrar este aviso',
        confirm: 'Elegir archivos',
        cancel: 'Cancelar',
      },
    },
    reportProblem: {
      label: 'Reportar un problema',
      title: 'Reportar un problema',
      description:
        'Cuéntanos qué no está funcionando. Cuanto más contexto nos des, antes lo solucionaremos.',
      areaLabel: 'Apartado afectado',
      areaPlaceholder: 'Selecciona un apartado',
      areas: {
        inicio: 'Inicio',
        obligaciones: 'Obligaciones',
        tramites: 'Trámites',
        documentos: 'Documentos',
        firmas: 'Firmas',
        guias: 'Guías',
        perfil: 'Perfil',
        otro: 'Otro / no lo sé',
      },
      problemLabel: 'Descripción del problema',
      problemPlaceholder: 'Qué esperabas que pasara y qué pasó en realidad…',
      stepsLabel: 'Pasos para reproducirlo (opcional)',
      stepsHelp: 'Ej. 1. Entro en Trámites 2. Busco "303" 3. No aparece nada…',
      errorLabel: 'Error mostrado, si lo hubo (opcional)',
      errorHelp: 'Copia aquí el mensaje de error tal cual lo viste.',
      submit: 'Enviar reporte',
      creating: 'Enviando…',
      successToast: 'Gracias por reportar el problema. Lo revisaremos en breve.',
      cancel: 'Cancelar',
      unsavedTitle: '¿Descartar el reporte?',
      unsavedDescription:
        'Tienes cambios sin enviar. Si cierras ahora, se perderá lo que has escrito.',
      discard: 'Descartar',
      keepEditing: 'Seguir editando',
      errors: {
        areaRequired: 'Selecciona el apartado afectado.',
        problemRequired: 'La descripción es obligatoria.',
        problemTooLong: 'La descripción no puede superar 2000 caracteres.',
        stepsTooLong: 'Los pasos no pueden superar 1000 caracteres.',
        errorShownTooLong: 'El error no puede superar 1000 caracteres.',
        forbidden: 'No tienes permiso para reportar problemas.',
        odoo_unavailable: 'No pudimos enviar tu reporte. Inténtalo de nuevo.',
        create_failed:
          'No pudimos enviar tu reporte. Inténtalo de nuevo o contacta con tu asesor.',
        unknown: 'No pudimos enviar tu reporte. Inténtalo de nuevo.',
      },
    },
    invite: {
      label: 'Invitar a alguien',
      title: 'Invita a alguien a conocer Syntia',
      description:
        'Le enviaremos un correo con el enlace a la web y le diremos que alguien le ha invitado. Si le interesa, nos escribirá para darse de alta con nosotros.',
      emailLabel: 'Correo de la persona invitada',
      emailPlaceholder: 'nombre@ejemplo.com',
      quotaMany: 'Te quedan {remaining} de {max} invitaciones.',
      quotaOne: 'Te queda 1 de {max} invitaciones.',
      quotaNone: 'Has usado las {max} invitaciones disponibles.',
      quotaLoading: 'Comprobando tus invitaciones…',
      submit: 'Enviar invitación',
      sending: 'Enviando…',
      cancel: 'Cerrar',
      successToast: 'Listo. Si esa persona aún no usa Syntia, recibirá tu invitación.',
      errors: {
        required: 'Escribe el correo de la persona a la que quieres invitar.',
        invalid: 'Ese correo no parece válido.',
        too_long: 'Ese correo es demasiado largo.',
        own_email: 'No puedes invitarte a ti mismo.',
        forbidden: 'No tienes permiso para enviar invitaciones.',
        rate_limited: 'Has enviado varias invitaciones seguidas. Inténtalo de nuevo en un rato.',
        limit_reached: 'Has usado todas tus invitaciones.',
        already_invited: 'Ya has invitado a esa persona.',
        send_failed: 'No pudimos enviar la invitación. Inténtalo de nuevo.',
        unavailable: 'No pudimos enviar la invitación. Inténtalo de nuevo en unos minutos.',
      },
    },
  },
  onboardingChecklist: {
    title: 'Primeros pasos',
    progressLabel: '{completed} de {total}',
    minimizeLabel: 'Minimizar guía',
    finishLabel: 'Finalizar guía',
    dismissedToast: 'Guía finalizada. Puedes volver a abrirla desde el menú de tu perfil.',
    reopenLabel: 'Ver primeros pasos',
    tipDismissLabel: 'Cerrar aviso',
    steps: {
      tramites: {
        title: 'Trámites',
        description:
          'Aquí sigues cada trámite y consulta que gestionamos por ti, con su estado siempre actualizado.',
      },
      firmas: {
        title: 'Firmas',
        description: 'Si te llega una solicitud de firma, la encontrarás aquí.',
      },
      documentos: {
        title: 'Documentos',
        description:
          'Tu carpeta compartida con la asesoría: consulta, descarga y sube tus documentos desde aquí.',
      },
      facturaCompra: {
        title: 'Factura de compra',
        description:
          'Sube una factura de compra en un clic desde este botón: se guarda sola en la carpeta del año en curso.',
      },
      guias: {
        title: 'Guías',
        description:
          'Si tienes dudas sobre modelos o plazos fiscales, consulta las guías antes de preguntar.',
      },
      buscador: {
        title: 'Buscador',
        description:
          'Busca cualquier trámite, documento o guía desde aquí, en cualquier momento.',
      },
      nuevaConsulta: {
        title: 'Nueva consulta',
        description:
          '¿No encuentras la respuesta? Envía una consulta directa a tu asesor asignado.',
      },
    },
  },
  authLoading: {
    signOutMessage: '¡Hasta pronto! Vuelve cuando quieras.',
    signOutMinDisplayMs: 500,
    entryMinDisplayMs: 2000,
    entryPhrases: [
      'Preparando su portal personalizado',
      'Cargando tus trámites y documentos',
      'Sincronizando tu espacio de trabajo',
      'Casi listo…',
    ],
  },
  odoo: {
    rateLimited: {
      title: 'Demanda elevada',
      description:
        'El servidor está recibiendo mucha demanda en este momento. Vuelve a intentarlo en unos minutos.',
    },
    inlineMessage:
      'El servidor está recibiendo mucha demanda. Vuelve a intentarlo en unos minutos.',
  },
  notifications: {
    label: 'Notificaciones',
    emptyTitle: 'Sin novedades',
    emptyDescription:
      'Cuando haya novedades en tus trámites, consultas, obligaciones o firmas, lo verás aquí.',
    openConversation: 'Ver conversación',
    openDocuments: 'Ver documentos',
    openFirmas: 'Ver firmas',
    dismiss: 'Descartar notificación',
    dismissAll: 'Descartar todas',
    unreadBadge: 'Mensajes sin leer',
    tooltipUnread: '{count} novedades',
    typeTramite: 'Trámite',
    typeConsulta: 'Consulta',
    typeNewTramite: 'Nuevo trámite',
    typeUnreadMessage: 'Mensaje sin leer',
    typeStatusChange: 'Cambio de estado',
    typeStatusClosed: 'Trámite cerrado',
    typeNewFirma: 'Nueva firma pendiente',
    typeAssigneeChange: 'Nuevo responsable',
  },
  confirm: {
    cancel: 'Cancelar',
    confirm: 'Confirmar',
  },
  shortcuts: {
    overlayHint: 'Mantén {modifier} · Pulsa la tecla resaltada en cada botón',
    refresh: {
      label: 'Alt+R',
      buttonHintIdle: '{action}. Mantén {modifier} para ver atajos.',
      buttonHintActive: '{action} ({shortcut})',
      description:
        'Actualiza los datos de esta página sin recargarla por completo.',
    },
    createConsulta: {
      label: 'Alt+N',
      buttonHintIdle: '{action}. Mantén {modifier} para ver atajos.',
      buttonHintActive: '{action} ({shortcut})',
    },
  },
  roles: {
    advisor: 'Asesor Syntia',
    admin: 'Administrador',
    client: 'Cliente',
    worker: 'Colaborador',
  } satisfies Record<PortalRole, string>,
  nav: {
    client: [
      { label: 'Inicio', href: '/dashboard', implemented: true, icon: 'home' },
      {
        label: 'Obligaciones',
        href: '/obligaciones',
        implemented: true,
        icon: 'obligations',
      },
      { label: 'Trámites', href: '/tramites', implemented: true, icon: 'procedures' },
      { label: 'Documentos', href: '/documentos', implemented: true, icon: 'documents' },
      { label: 'Firmas', href: '/firmas', implemented: true, icon: 'signatures' },
      { label: 'Guías', href: '/guias', implemented: true, icon: 'guides' },
      { label: 'Perfil', href: '/perfil', implemented: true, icon: 'profile' },
    ],
    worker: [
      { label: 'Inicio', href: '/dashboard', implemented: true, icon: 'home' },
      {
        label: 'Obligaciones',
        href: '/obligaciones',
        implemented: true,
        icon: 'obligations',
      },
      { label: 'Trámites', href: '/tramites', implemented: true, icon: 'procedures' },
      { label: 'Documentos', href: '/documentos', implemented: true, icon: 'documents' },
      { label: 'Firmas', href: '/firmas', implemented: true, icon: 'signatures' },
      { label: 'Guías', href: '/guias', implemented: true, icon: 'guides' },
    ],
    admin: [
      { label: 'Inicio', href: '/dashboard', implemented: true, icon: 'home' },
      {
        label: 'Usuarios',
        implemented: true,
        icon: 'team',
        children: [
          {
            label: 'Asesores',
            href: '/equipo/gestores',
            implemented: true,
            icon: 'advisors',
          },
          {
            label: 'Clientes',
            href: '/equipo/clientes',
            implemented: true,
            icon: 'clients',
          },
          {
            label: 'Colaboradores',
            href: '/equipo/colaboradores',
            implemented: true,
            icon: 'collaborators',
          },
        ],
      },
      { label: 'Solicitudes', href: '/solicitudes', implemented: true, icon: 'requests' },
      { label: 'Oportunidades', href: '/oportunidades', implemented: true, icon: 'leads' },
      {
        label: 'Automatizaciones',
        href: '/automatizaciones',
        implemented: true,
        icon: 'automations',
      },
    ],
    advisor: [
      { label: 'Inicio', href: '/dashboard', implemented: true, icon: 'home' },
      { label: 'Clientes', href: '/clientes', implemented: true, icon: 'clients' },
      {
        label: 'Colaboradores',
        href: '/colaboradores',
        implemented: true,
        icon: 'collaborators',
      },
      {
        label: 'Automatizaciones',
        href: '/automatizaciones',
        implemented: true,
        icon: 'automations',
      },
    ],
  },
  home: {
    client: {
      greeting: 'Hola,',
      statsTitle: 'Resumen',
      stats: {
        activeTramitesAndConsultas: 'Trámites y consultas activos',
        obligacionesInProgress: 'Obligaciones en curso',
        pendingSignatures: 'Solicitudes de firma',
      },
      headline: {
        deadlineOne: '{name}, con plazo el {date}',
        signaturesOne: 'Tienes una firma pendiente',
        signaturesMany: 'Tienes {count} firmas pendientes',
        obligacionesOne: 'Tienes una obligación en curso',
        obligacionesMany: 'Tienes {count} obligaciones en curso',
        tramitesOne: 'Tienes un trámite o consulta activo',
        tramitesMany: 'Tienes {count} trámites y consultas activos',
        allClear: 'Todo al día. No tienes trámites, obligaciones ni firmas pendientes.',
        deadlineLabel: 'Tu próximo plazo',
      },
      unreadLoading: 'Comprobando novedades…',
      unreadTitle: 'Novedades',
      unreadEmpty: 'No hay novedades de tu asesoría por ahora. Todo está al día — cualquier cosa, aquí estamos para ayudarte.',
      unreadViewAll: 'Ver trámites',
      unreadMore: 'Ver {count} novedades más',
      unreadMorePending:
        'Tienes {count} notificaciones más pendientes. Ábrelas desde la campana del menú.',
      statsUnavailable:
        'No pudimos cargar el resumen ahora mismo. Puedes seguir usando el menú lateral.',
      statsRateLimited:
        'El servidor está recibiendo mucha demanda y no pudimos cargar el resumen. Vuelve a intentarlo en unos minutos.',
      quickLinksTitle: 'Accesos rápidos',
    },
    solicitudesStats: {
      total: 'Pendientes',
      empty: 'Sin solicitudes pendientes',
      clicked: 'Clicadas',
      received: 'Recibidas',
      failed: 'Fallidas',
    },
    admin: {
      greeting: 'Panel de administración',
      clientsStat: 'Clientes',
      advisorsStat: 'Asesores',
      teamTitle: 'Asesores',
      viewTeamLink: 'Ver todos',
      requestsTitle: 'Solicitudes abiertas',
      integrationsTitle: 'Integraciones',
    },
    advisor: {
      greeting: 'Buenos días,',
      requestsTitle: 'Solicitudes abiertas',
      clientsStat: 'Clientes asignados',
      clientsTitle: 'Clientes recientes',
      queueTitle: 'Cola de automatización',
      integrationsTitle: 'Integraciones',
    },
  },
  integrations: {
    title: 'Integraciones',
    refreshLabel: 'Comprobar conexión',
    refreshingLabel: 'Comprobando…',
  },
  pagination: {
    previous: 'Anterior',
    next: 'Siguiente',
    pageLabel: 'Página',
    ofLabel: 'de',
  },
} as const
