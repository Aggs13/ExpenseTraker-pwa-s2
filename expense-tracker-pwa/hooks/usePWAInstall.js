import { useEffect, useState, useCallback } from 'react';

function getIsStandalone() {
  if (typeof window === 'undefined') return false;

  const standaloneByMedia =
    window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;

  return Boolean(standaloneByMedia || navigator.standalone === true);
}

// Estado compartido a nivel de módulo para no perder `beforeinstallprompt`
// aunque `InstallBanner` se monte recién al navegar a Ajustes.
let sharedInstallPrompt = null;
let sharedIsInstalled = getIsStandalone();
let listenersInitialized = false;
const subscribers = new Set();

function notifySubscribers() {
  subscribers.forEach((notify) => notify());
}

function initInstallListeners() {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // Evita el banner automático del navegador
    sharedInstallPrompt = event;
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    sharedIsInstalled = true;
    sharedInstallPrompt = null;
    notifySubscribers();
  });
}

initInstallListeners();

export function usePWAInstall() {
  const [, setVersion] = useState(0);

  useEffect(() => {
    initInstallListeners();
    const triggerUpdate = () => setVersion((v) => v + 1);
    subscribers.add(triggerUpdate);
    return () => {
      subscribers.delete(triggerUpdate);
    };
  }, []);

  // Función para disparar el prompt de instalación
  const promptInstall = useCallback(async () => {
    if (!sharedInstallPrompt) return false;
    sharedInstallPrompt.prompt();
    const { outcome } = await sharedInstallPrompt.userChoice;
    if (outcome === 'accepted') sharedIsInstalled = true;
    sharedInstallPrompt = null;
    notifySubscribers();
    return outcome === 'accepted';
  }, []);

  // Detecta iOS (Safari no dispara beforeinstallprompt)
  const isIOS =
    typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);

  const isInstalled = sharedIsInstalled;
  // Solo se puede instalar si hay prompt disponible y no está instalada
  const canInstall = Boolean(sharedInstallPrompt) && !isInstalled;

  return {
    installPrompt: sharedInstallPrompt,
    promptInstall,
    isIOS,
    isInstalled,
    canInstall,
  };
}

export default usePWAInstall;
