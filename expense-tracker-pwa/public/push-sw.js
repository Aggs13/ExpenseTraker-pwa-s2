/* global self, clients */

const DEFAULT_REMINDER_PAYLOAD = {
  title: 'ExpenseTracker · Recordatorio diario',
  body: '¿Ya registraste tus gastos de hoy? Cargalos en segundos para llevar tus cuentas al día.',
  url: '/',
  tag: 'daily-expense-reminder',
};

function parsePushData(event) {
  if (!event.data) {
    return DEFAULT_REMINDER_PAYLOAD;
  }

  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === 'object') {
      return {
        title: parsed.title || DEFAULT_REMINDER_PAYLOAD.title,
        body: parsed.body || DEFAULT_REMINDER_PAYLOAD.body,
        url: parsed.url || DEFAULT_REMINDER_PAYLOAD.url,
        tag: parsed.tag || DEFAULT_REMINDER_PAYLOAD.tag,
      };
    }
  } catch {
    const text = event.data.text();
    if (text) {
      return {
        ...DEFAULT_REMINDER_PAYLOAD,
        body: text,
      };
    }
  }

  return DEFAULT_REMINDER_PAYLOAD;
}

function buildNotificationOptions(payload) {
  return {
    body: payload.body || DEFAULT_REMINDER_PAYLOAD.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: payload.tag || DEFAULT_REMINDER_PAYLOAD.tag,
    renotify: true,
    data: {
      url: payload.url || '/',
    },
    actions: [
      { action: 'register', title: 'Registrar gasto' },
      { action: 'expenses', title: 'Ver listado' },
    ],
  };
}

// Recepción de eventos Web Push reales enviados por un servidor VAPID o desde DevTools.
self.addEventListener('push', (event) => {
  const payload = parsePushData(event);
  event.waitUntil(
    self.registration.showNotification(
      payload.title || DEFAULT_REMINDER_PAYLOAD.title,
      buildNotificationOptions(payload)
    )
  );
});

// Permite disparar notificaciones de recordatorio o prueba desde la propia PWA a través del SW.
self.addEventListener('message', (event) => {
  const message = event.data;
  if (!message || message.type !== 'SHOW_DAILY_REMINDER') {
    return;
  }

  const payload = {
    ...DEFAULT_REMINDER_PAYLOAD,
    ...(message.payload || {}),
  };

  event.waitUntil(
    self.registration.showNotification(payload.title, buildNotificationOptions(payload))
  );
});

// Al tocar la notificación se enfoca la ventana abierta de la PWA o se abre una nueva.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetPath =
    event.action === 'expenses'
      ? '/expenses'
      : event.action === 'register'
        ? '/new'
        : event.notification.data?.url || '/';

  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            if ('navigate' in client) {
              return client.navigate(targetUrl).then((navigated) =>
                navigated ? navigated.focus() : client.focus()
              );
            }
            return client.focus();
          }
        }

        if (clients.openWindow) {
          return clients.openWindow(targetUrl);
        }

        return undefined;
      })
  );
});
