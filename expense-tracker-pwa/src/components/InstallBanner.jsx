import { usePWAInstall } from '../../hooks/usePWAInstall';

export default function InstallBanner() {
  const { canInstall, promptInstall, isIOS, isInstalled } = usePWAInstall();

  if (isInstalled) {
    return (
      <p className="settings__card-text">
        La aplicación ya está instalada en este dispositivo.
      </p>
    );
  }

  if (canInstall) {
    return (
      <button type="button" onClick={promptInstall}>
        Instalar App
      </button>
    );
  }

  if (isIOS) {
    return (
      <p className="settings__card-text">
        Para instalar: tocá <strong>Compartir</strong> y luego{' '}
        <strong>Agregar a pantalla de inicio</strong>.
      </p>
    );
  }

  return (
    <p className="settings__card-text">
      Podés instalarla desde el menú del navegador (<strong>Instalar aplicación</strong> o{' '}
      <strong>Agregar a pantalla de inicio</strong>).
    </p>
  );
}