export const obligaciones = {
  title: 'Obligaciones fiscales',
  description:
    'Consulta el estado de tus modelos tributarios por periodo y descarga la documentación asociada.',
  refreshButton: 'Actualizar',
  refreshing: 'Actualizando…',
  yearFallbackLabel: 'Ejercicio fiscal',
  emptyTitle: 'Sin obligaciones registradas',
  emptyDescription:
    'Todavía no hay obligaciones fiscales visibles en tu cuenta. Si acabas de incorporarte, tu asesor las activará pronto.',
  list: {
    viewDocuments: 'Ver documentos',
    downloadZip: 'Descargar todo',
    noDeadline: 'Sin fecha',
    documentsOne: '1 documento',
    documentsMany: '{count} documentos',
  },
  open: {
    title: 'Por presentar',
    description: 'Ordenado por fecha límite: lo atrasado y lo que vence antes, arriba.',
    allClear: 'Todo al día: no tienes modelos por presentar.',
  },
  closed: {
    title: 'Presentados',
    yearsLabel: 'Ejercicio',
    countOne: '1 modelo',
    countMany: '{count} modelos',
    totalOne: '1 modelo presentado',
    totalMany: '{count} modelos presentados',
  },
  guideLink: '¿Para qué sirve cada modelo?',
  taskStates: {
    inProgress: 'En curso',
    changesRequested: 'Cambios solicitados',
    done: 'Presentado',
    canceled: 'Cancelado',
  },
  viewDetail: 'Ver detalle',
  detail: {
    deadlineOn: 'Vence el {date}',
    deadlinePastOn: 'Venció el {date}',
    daysToday: 'Hoy',
    daysOne: 'Mañana',
    daysMany: 'En {count} días',
    daysOverdueOne: 'Atrasado 1 día',
    daysOverdueMany: 'Atrasado {count} días',
    aboutTitle: 'Sobre este modelo',
    whoFiles: 'Quién lo presenta',
    guideDeadline: 'Plazo habitual',
    openGuide: 'Ver en la guía de modelos',
  },
  states: {
    notLinked: {
      title: 'Cuenta sin vincular',
      description:
        'Tu perfil aún no está vinculado con Odoo. Contacta con tu asesor para activar tus obligaciones en el portal.',
    },
    odooUnavailable: {
      title: 'No pudimos cargar tus obligaciones',
      description:
        'El servicio de Odoo no está disponible en este momento. Inténtalo de nuevo en unos minutos.',
    },
    odooRateLimited: {
      title: 'Demanda elevada',
      description:
        'El servidor está recibiendo mucha demanda en este momento. Vuelve a intentarlo en unos minutos.',
    },
    forbidden: {
      title: 'Sin acceso',
      description: 'Esta sección está disponible solo para clientes del portal.',
    },
  },
} as const
