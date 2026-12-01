import { savePushReminderState } from '../utils/storage';

const SW_READY_TIMEOUT_MS = 5000;

function isAppleMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  const isIPadOS =
    navigator.platform === 'MacIntel' &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  return isIOS || isIPadOS;
}

export function isStandalonePWA() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    window.navigator.standalone === true
  );
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function getTodayLocalIsoDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function checkPushSupport() {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      pushApiSupported: false,
      permission: 'default',
      reason: 'Entorno sin navegador disponible.',
      platformNote: null,
    };
  }

  const standalone = isStandalonePWA();
  const appleMobile = isAppleMobileDevice();

  if (!window.isSecureContext) {
    return {
      supported: false,
      pushApiSupported: false,
      permission: 'default',
      reason: 'Las notificaciones Web Push requieren HTTPS o localhost.',
      platformNote: null,
    };
  }

  if (appleMobile && !standalone) {
    return {
      supported: false,
      pushApiSupported: false,
      permission: 'default',
      reason:
        'En iPhone/iPad (iOS 16.4+), primero debés instalar la PWA en la pantalla de inicio (Compartir → Agregar a inicio) para recibir notificaciones.',
      platformNote:
        'Limitación de WebKit en iOS: Notification y PushManager solo se habilitan dentro de PWAs instaladas en modo standalone.',
    };
  }

  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    return {
      supported: false,
      pushApiSupported: false,
      permission: 'default',
      reason: 'Este navegador no soporta notificaciones con Service Worker.',
      platformNote: null,
    };
  }

  const pushApiSupported = 'PushManager' in window;
  const vapidPublicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();

  return {
    supported: true,
    pushApiSupported,
    hasVapidKey: Boolean(vapidPublicKey),
    permission: Notification.permission,
    reason: null,
    platformNote: null,
  };
}

export async function ensureServiceWorkerRegistration() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  let registration = await navigator.serviceWorker.getRegistration();
  if (!registration) {
    registration = await navigator.serviceWorker.register('/push-sw.js', {
      scope: '/',
    });
  }

  const readyPromise = navigator.serviceWorker.ready;
  const timeoutPromise = new Promise((resolve) =>
    window.setTimeout(() => resolve(registration), SW_READY_TIMEOUT_MS)
  );

  return Promise.race([readyPromise, timeoutPromise]);
}

export async function enableDailyNotifications() {
  const support = checkPushSupport();
  if (!support.supported) {
    return {
      ok: false,
      error: support.reason || 'Las notificaciones no están disponibles en este dispositivo.',
    };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return {
      ok: false,
      permission,
      error:
        'Permiso de notificaciones denegado. Habilitalo desde la configuración del navegador o del sistema operativo.',
    };
  }

  const registration = await ensureServiceWorkerRegistration();
  if (!registration) {
    return {
      ok: false,
      permission,
      error: 'No se pudo obtener el Service Worker para registrar las notificaciones.',
    };
  }

  const vapidPublicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();

  if (support.pushApiSupported && vapidPublicKey) {
    try {
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const serialized = subscription.toJSON();
      savePushReminderState({
        subscriptionEndpoint: serialized?.endpoint || null,
      });

      return {
        ok: true,
        permission,
        mode: 'push-api',
        subscription: serialized,
      };
    } catch (error) {
      return {
        ok: false,
        permission,
        error:
          error instanceof Error
            ? `No se pudo crear la suscripción Push: ${error.message}`
            : 'No se pudo suscribir a PushManager.',
      };
    }
  }

  savePushReminderState({ subscriptionEndpoint: null });

  return {
    ok: true,
    permission,
    mode: 'service-worker',
    warning: support.platformNote,
  };
}

export async function disableDailyNotifications() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (subscription) {
      await subscription.unsubscribe();
    }
  } catch (error) {
    console.warn('Error al cancelar suscripción Push:', error);
  } finally {
    savePushReminderState({ subscriptionEndpoint: null });
  }
}

export async function triggerDailyReminderNotification(customPayload = {}) {
  const support = checkPushSupport();
  if (!support.supported || Notification.permission !== 'granted') {
    return {
      ok: false,
      error:
        support.reason ||
        'Debés activar y permitir las notificaciones antes de enviar un recordatorio.',
    };
  }

  const payload = {
    title: customPayload.title || 'ExpenseTracker · Recordatorio diario',
    body:
      customPayload.body ||
      '¿Ya registraste tus gastos de hoy? Cargalos en segundos para llevar tus cuentas al día.',
    url: customPayload.url || '/',
    tag: customPayload.tag || 'daily-expense-reminder',
  };

  try {
    const registration = await ensureServiceWorkerRegistration();
    if (registration?.showNotification) {
      await registration.showNotification(payload.title, {
        body: payload.body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: payload.tag,
        renotify: true,
        data: { url: payload.url },
        actions: [
          { action: 'register', title: 'Registrar gasto' },
          { action: 'expenses', title: 'Ver listado' },
        ],
      });
      return { ok: true };
    }

    if (registration?.active) {
      registration.active.postMessage({
        type: 'SHOW_DAILY_REMINDER',
        payload,
      });
      return { ok: true };
    }

    // Fallback directo a la API Notification si el SW aún se está activando.
    new Notification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      tag: payload.tag,
    });
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'No se pudo mostrar la notificación del recordatorio.',
    };
  }
}
