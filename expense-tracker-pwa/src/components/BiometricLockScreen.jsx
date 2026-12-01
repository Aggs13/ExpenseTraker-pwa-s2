import { useEffect, useRef, useState } from 'react';
import {
  IoAlertCircleOutline,
  IoFingerPrintOutline,
  IoKeyOutline,
  IoLockClosedOutline,
  IoRefreshOutline,
} from 'react-icons/io5';
import { useBiometricAuth } from '../context/BiometricAuthContext';
import './BiometricLockScreen.css';

export default function BiometricLockScreen() {
  const {
    isSupported,
    supportReason,
    isAuthenticating,
    error,
    hasFallbackPin,
    authenticate,
    unlockWithFallback,
    disableBiometric,
    clearError,
  } = useBiometricAuth();

  const [showPinForm, setShowPinForm] = useState(false);
  const [pin, setPin] = useState('');
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const unlockButtonRef = useRef(null);
  const pinInputRef = useRef(null);

  const isCheckingSupport = !isSupported && supportReason === null;
  const isUnsupported = !isSupported && supportReason !== null;
  const shouldShowPinForm = hasFallbackPin && (showPinForm || isUnsupported);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    if (shouldShowPinForm) {
      pinInputRef.current?.focus();
    } else if (!isCheckingSupport && isSupported) {
      unlockButtonRef.current?.focus();
    }
  }, [shouldShowPinForm, isCheckingSupport, isSupported]);

  const handleAuthenticate = async () => {
    setShowResetConfirm(false);
    await authenticate();
  };

  const handlePinChange = (event) => {
    const digitsOnly = event.target.value.replace(/\D/g, '').slice(0, 6);
    setPin(digitsOnly);
    if (error) clearError();
  };

  const handlePinSubmit = (event) => {
    event.preventDefault();
    const result = unlockWithFallback(pin);
    if (!result.ok) {
      setPin('');
      pinInputRef.current?.focus();
    }
  };

  const handleDisableLock = async () => {
    await disableBiometric({ requireAuth: false });
  };

  const primaryButtonLabel = isAuthenticating
    ? 'Verificando identidad…'
    : error
      ? 'Reintentar con huella / rostro'
      : 'Desbloquear con huella / rostro';

  return (
    <div
      className="biometric-lock"
      role="dialog"
      aria-modal="true"
      aria-labelledby="biometric-lock-title"
      aria-describedby="biometric-lock-description"
    >
      <div className="biometric-lock__card">
        <div
          className={`biometric-lock__badge${
            isAuthenticating ? ' biometric-lock__badge--pulse' : ''
          }`}
          aria-hidden="true"
        >
          {isSupported ? (
            <IoFingerPrintOutline className="biometric-lock__badge-icon" />
          ) : (
            <IoLockClosedOutline className="biometric-lock__badge-icon" />
          )}
        </div>

        <h1 id="biometric-lock-title" className="biometric-lock__title">
          ExpenseTracker bloqueado
        </h1>

        <p
          id="biometric-lock-description"
          className="biometric-lock__description"
        >
          Verificá tu identidad con huella, rostro o bloqueo del dispositivo para
          acceder a tus gastos.
        </p>

        {isUnsupported && (
          <p className="biometric-lock__notice biometric-lock__notice--warning" role="status">
            <IoAlertCircleOutline
              className="biometric-lock__notice-icon"
              aria-hidden="true"
            />
            <span>{supportReason}</span>
          </p>
        )}

        {error && (
          <p className="biometric-lock__notice biometric-lock__notice--error" role="alert">
            <IoAlertCircleOutline
              className="biometric-lock__notice-icon"
              aria-hidden="true"
            />
            <span>{error}</span>
          </p>
        )}

        {isAuthenticating && (
          <p
            className="biometric-lock__notice biometric-lock__notice--info"
            role="status"
            aria-live="polite"
          >
            <span>Seguí las indicaciones biométricas de tu dispositivo…</span>
          </p>
        )}

        <button
          ref={unlockButtonRef}
          type="button"
          className="biometric-lock__primary-btn"
          disabled={isAuthenticating || !isSupported}
          onClick={handleAuthenticate}
        >
          {error && !isAuthenticating ? (
            <IoRefreshOutline className="biometric-lock__btn-icon" aria-hidden="true" />
          ) : (
            <IoFingerPrintOutline className="biometric-lock__btn-icon" aria-hidden="true" />
          )}
          <span>
            {isCheckingSupport ? 'Comprobando sensor…' : primaryButtonLabel}
          </span>
        </button>

        {hasFallbackPin && !shouldShowPinForm && (
          <button
            type="button"
            className="biometric-lock__secondary-btn"
            disabled={isAuthenticating}
            onClick={() => {
              clearError();
              setShowResetConfirm(false);
              setShowPinForm(true);
            }}
          >
            <IoKeyOutline className="biometric-lock__btn-icon" aria-hidden="true" />
            <span>Usar PIN alternativo</span>
          </button>
        )}

        {shouldShowPinForm && (
          <form className="biometric-lock__pin-form" onSubmit={handlePinSubmit}>
            <label className="biometric-lock__pin-label" htmlFor="biometric-fallback-pin">
              Ingresá tu PIN alternativo
            </label>
            <input
              ref={pinInputRef}
              id="biometric-fallback-pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              maxLength={6}
              className="biometric-lock__pin-input"
              placeholder="••••"
              value={pin}
              disabled={isAuthenticating}
              onChange={handlePinChange}
            />
            <div className="biometric-lock__pin-actions">
              <button
                type="submit"
                className="biometric-lock__secondary-btn biometric-lock__secondary-btn--accent"
                disabled={isAuthenticating || pin.length < 4}
              >
                Desbloquear con PIN
              </button>
              {isSupported && (
                <button
                  type="button"
                  className="biometric-lock__text-btn"
                  disabled={isAuthenticating}
                  onClick={() => {
                    clearError();
                    setPin('');
                    setShowPinForm(false);
                  }}
                >
                  Ocultar PIN
                </button>
              )}
            </div>
          </form>
        )}

        <div className="biometric-lock__recovery">
          {!showResetConfirm ? (
            <button
              type="button"
              className="biometric-lock__text-btn"
              disabled={isAuthenticating}
              onClick={() => {
                clearError();
                setShowResetConfirm(true);
              }}
            >
              ¿Problemas para desbloquear?
            </button>
          ) : (
            <div className="biometric-lock__confirm" role="region" aria-label="Desactivar bloqueo">
              <p className="biometric-lock__confirm-text">
                Podés desactivar el bloqueo biométrico en este dispositivo para
                volver a acceder a tus gastos.
              </p>
              <div className="biometric-lock__confirm-actions">
                <button
                  type="button"
                  className="biometric-lock__danger-btn"
                  disabled={isAuthenticating}
                  onClick={handleDisableLock}
                >
                  Desactivar y entrar
                </button>
                <button
                  type="button"
                  className="biometric-lock__text-btn"
                  disabled={isAuthenticating}
                  onClick={() => setShowResetConfirm(false)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
