import { useEffect, useState } from 'react';
import {
  IoAlertCircleOutline,
  IoCheckmarkCircleOutline,
  IoFingerPrintOutline,
  IoInformationCircleOutline,
} from 'react-icons/io5';
import InstallBanner from '../src/components/InstallBanner';
import { useBiometricAuth } from '../src/context/BiometricAuthContext';
import { useTheme } from '../src/context/ThemeContext';
import {
  SETTINGS_STORAGE_KEY,
  loadFromStorage,
  saveToStorage,
} from '../src/utils/storage';
import './SettingsScreen.css';

const PIN_PATTERN = /^\d{4,6}$/;

const DEFAULT_SETTINGS = {
  notifications: true,
};

function loadSettings() {
  const stored = loadFromStorage(
    SETTINGS_STORAGE_KEY,
    DEFAULT_SETTINGS,
    (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
  );

  return {
    notifications:
      typeof stored.notifications === 'boolean'
        ? stored.notifications
        : DEFAULT_SETTINGS.notifications,
  };
}

export default function SettingsScreen() {
  const [settings, setSettings] = useState(loadSettings);
  const { isDarkMode, toggleDarkMode } = useTheme();
  const [fallbackPinInput, setFallbackPinInput] = useState('');
  const [pinError, setPinError] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null);

  const {
    isCheckingSupport,
    isSupported,
    supportReason,
    supportWarning,
    isEnabled,
    isAuthenticating,
    error: biometricError,
    hasFallbackPin,
    enableBiometric,
    disableBiometric,
    clearError,
  } = useBiometricAuth();

  const isUnsupported = !isCheckingSupport && !isSupported;
  const isSwitchDisabled =
    isAuthenticating || isCheckingSupport || (isUnsupported && !isEnabled);

  useEffect(() => {
    saveToStorage(SETTINGS_STORAGE_KEY, {
      ...settings,
      darkMode: isDarkMode,
    });
  }, [settings, isDarkMode]);

  useEffect(() => {
    return () => {
      clearError();
    };
  }, [clearError]);

  const toggleSetting = (key) => {
    setSettings((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handlePinChange = (event) => {
    const digitsOnly = event.target.value.replace(/\D/g, '').slice(0, 6);
    setFallbackPinInput(digitsOnly);
    if (pinError) setPinError(null);
    if (biometricError) clearError();
    if (statusMessage) setStatusMessage(null);
  };

  const handleBiometricToggle = async () => {
    setPinError(null);
    setStatusMessage(null);
    clearError();

    if (isEnabled) {
      const result = await disableBiometric({ requireAuth: isSupported });
      if (result.ok) {
        setStatusMessage('Bloqueo biométrico desactivado.');
      }
      return;
    }

    const trimmedPin = fallbackPinInput.trim();
    if (trimmedPin.length > 0 && !PIN_PATTERN.test(trimmedPin)) {
      setPinError('El PIN alternativo debe tener entre 4 y 6 dígitos numéricos.');
      return;
    }

    const result = await enableBiometric(trimmedPin || null);
    if (result.ok) {
      setFallbackPinInput('');
      setStatusMessage(
        trimmedPin
          ? 'Bloqueo biométrico activado con PIN alternativo.'
          : 'Bloqueo biométrico activado correctamente.'
      );
    }
  };

  const feedbackError = pinError || biometricError;

  return (
    <div className="settings">
      <header className="settings__header">
        <h1>Ajustes</h1>
      </header>

      <main id="main-content" tabIndex={-1} className="settings__main">
        <section className="settings__card" aria-label="Seguridad">
          <div className="settings__card-header">
            <IoFingerPrintOutline
              className="settings__card-icon"
              aria-hidden="true"
            />
            <h2 className="settings__card-title">Seguridad</h2>
          </div>

          <div className="settings__row">
            <label
              className={`settings__row-info${
                isSwitchDisabled ? ' settings__row-info--disabled' : ''
              }`}
              htmlFor="setting-biometric"
            >
              <span className="settings__row-label">Bloqueo biométrico</span>
              <span className="settings__row-description">
                Pedir huella, rostro o desbloqueo del dispositivo al abrir o volver
                a la aplicación.
              </span>
            </label>
            <input
              id="setting-biometric"
              type="checkbox"
              role="switch"
              className="settings__switch"
              checked={isEnabled}
              disabled={isSwitchDisabled}
              aria-describedby={
                isUnsupported ? 'biometric-support-notice' : undefined
              }
              onChange={handleBiometricToggle}
            />
          </div>

          {isCheckingSupport && (
            <p className="settings__notice settings__notice--info" role="status">
              <IoInformationCircleOutline
                className="settings__notice-icon"
                aria-hidden="true"
              />
              <span>Comprobando disponibilidad del sensor biométrico…</span>
            </p>
          )}

          {isUnsupported && supportReason && (
            <p
              id="biometric-support-notice"
              className="settings__notice settings__notice--warning"
              role="status"
            >
              <IoInformationCircleOutline
                className="settings__notice-icon"
                aria-hidden="true"
              />
              <span>{supportReason}</span>
            </p>
          )}

          {isSupported && !isEnabled && supportWarning && (
            <p className="settings__notice settings__notice--info" role="status">
              <IoInformationCircleOutline
                className="settings__notice-icon"
                aria-hidden="true"
              />
              <span>{supportWarning}</span>
            </p>
          )}

          {isSupported && !isEnabled && (
            <div className="settings__pin-field">
              <label className="settings__pin-label" htmlFor="setting-fallback-pin">
                PIN alternativo (opcional)
              </label>
              <input
                id="setting-fallback-pin"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="new-password"
                maxLength={6}
                className="settings__pin-input"
                placeholder="4 a 6 dígitos"
                value={fallbackPinInput}
                disabled={isAuthenticating}
                onChange={handlePinChange}
              />
              <span className="settings__pin-hint">
                Si lo completás antes de activar el switch, podrás usarlo para
                desbloquear la app si el sensor falla.
              </span>
            </div>
          )}

          {isAuthenticating && (
            <p
              className="settings__notice settings__notice--info"
              role="status"
              aria-live="polite"
            >
              <IoInformationCircleOutline
                className="settings__notice-icon"
                aria-hidden="true"
              />
              <span>Verificando identidad biométrica…</span>
            </p>
          )}

          {!isAuthenticating && !feedbackError && (statusMessage || isEnabled) && (
            <p
              className="settings__notice settings__notice--success"
              role="status"
              aria-live="polite"
            >
              <IoCheckmarkCircleOutline
                className="settings__notice-icon"
                aria-hidden="true"
              />
              <span>
                {statusMessage ||
                  `Bloqueo activo${
                    hasFallbackPin ? ' · PIN alternativo configurado' : ''
                  }`}
              </span>
            </p>
          )}

          {feedbackError && (
            <p
              className="settings__notice settings__notice--error"
              role="alert"
            >
              <IoAlertCircleOutline
                className="settings__notice-icon"
                aria-hidden="true"
              />
              <span>{feedbackError}</span>
            </p>
          )}
        </section>

        <section className="settings__card" aria-label="Preferencias">
          <h2 className="settings__card-title">Preferencias</h2>

          <div className="settings__row">
            <label className="settings__row-info" htmlFor="setting-notifications">
              <span className="settings__row-label">Notificaciones</span>
              <span className="settings__row-description">
                Recibir recordatorios para registrar tus gastos diarios.
              </span>
            </label>
            <input
              id="setting-notifications"
              type="checkbox"
              role="switch"
              className="settings__switch"
              checked={settings.notifications}
              onChange={() => toggleSetting('notifications')}
            />
          </div>

          <div className="settings__divider" aria-hidden="true" />

          <div className="settings__row">
            <label className="settings__row-info" htmlFor="setting-dark-mode">
              <span className="settings__row-label">Modo oscuro</span>
              <span className="settings__row-description">
                Usar apariencia oscura en la aplicación.
              </span>
            </label>
            <input
              id="setting-dark-mode"
              type="checkbox"
              role="switch"
              className="settings__switch"
              checked={isDarkMode}
              onChange={toggleDarkMode}
            />
          </div>
        </section>

        <section className="settings__card" aria-label="Instalación">
          <h2 className="settings__card-title">Instalar la aplicación</h2>
          <p className="settings__card-text">
            Instalá ExpenseTracker en tu dispositivo para usarla como una app
            más, a pantalla completa.
          </p>
          <InstallBanner />
        </section>

        <section className="settings__card" aria-label="Acerca de">
          <h2 className="settings__card-title">Acerca de</h2>
          <p className="settings__card-text">ExpenseTracker · versión demo</p>
        </section>
      </main>
    </div>
  );
}
