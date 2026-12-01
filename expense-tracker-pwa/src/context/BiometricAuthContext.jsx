import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  checkBiometricSupport,
  registerBiometricCredential,
  verifyBiometricCredential,
} from '../services/biometricAuth';
import {
  clearBiometricConfig,
  loadBiometricConfig,
  saveBiometricConfig,
} from '../utils/storage';

const BiometricAuthContext = createContext(null);

export function BiometricAuthProvider({ children }) {
  const [config, setConfig] = useState(loadBiometricConfig);
  const [isCheckingSupport, setIsCheckingSupport] = useState(true);
  const [isSupported, setIsSupported] = useState(false);
  const [supportReason, setSupportReason] = useState(null);
  const [supportWarning, setSupportWarning] = useState(null);
  // Si la biometría está activa, la PWA arranca bloqueada hasta autenticar.
  const [isLocked, setIsLocked] = useState(() =>
    Boolean(config.enabled && config.credentialId)
  );
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [error, setError] = useState(null);

  const isEnabled = Boolean(config.enabled && config.credentialId);
  const { credentialId, fallbackPin } = config;

  const isAuthenticatingRef = useRef(false);
  const wentBackgroundRef = useRef(false);

  const setAuthenticatingState = useCallback((value) => {
    isAuthenticatingRef.current = value;
    setIsAuthenticating(value);
  }, []);

  useEffect(() => {
    let active = true;

    checkBiometricSupport().then((result) => {
      if (!active) return;
      setIsSupported(result.supported);
      setSupportReason(result.reason);
      setSupportWarning(result.warning ?? null);
      setIsCheckingSupport(false);
    });

    return () => {
      active = false;
    };
  }, []);

  // Re-bloquea la PWA al pasar a segundo plano y volver a primer plano.
  useEffect(() => {
    if (!isEnabled || !credentialId) return undefined;

    const handleVisibilityChange = () => {
      if (isAuthenticatingRef.current) return;

      if (document.visibilityState === 'hidden') {
        wentBackgroundRef.current = true;
        setIsLocked(true);
        setError(null);
      } else if (
        document.visibilityState === 'visible' &&
        wentBackgroundRef.current
      ) {
        wentBackgroundRef.current = false;
        setIsLocked(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isEnabled, credentialId]);

  const enableBiometric = useCallback(
    async (pin = null) => {
      if (isAuthenticatingRef.current) {
        return { ok: false, error: 'Ya hay una verificación en curso.' };
      }

      setAuthenticatingState(true);
      setError(null);

      try {
        const result = await registerBiometricCredential();
        if (!result.ok) {
          setError(result.error);
          return result;
        }

        const saved = saveBiometricConfig({
          enabled: true,
          credentialId: result.credentialId,
          fallbackPin: pin ? String(pin).trim() : fallbackPin,
        });

        setConfig(saved);
        setIsLocked(false);
        return { ok: true };
      } finally {
        setAuthenticatingState(false);
      }
    },
    [fallbackPin, setAuthenticatingState]
  );

  const disableBiometric = useCallback(
    async ({ requireAuth = true } = {}) => {
      if (isAuthenticatingRef.current) {
        return { ok: false, error: 'Ya hay una verificación en curso.' };
      }

      setError(null);

      if (requireAuth && isEnabled && credentialId && isSupported) {
        setAuthenticatingState(true);
        try {
          const verification = await verifyBiometricCredential(credentialId);
          if (!verification.ok) {
            setError(verification.error);
            return verification;
          }
        } finally {
          setAuthenticatingState(false);
        }
      }

      clearBiometricConfig();
      setConfig({ enabled: false, credentialId: null, fallbackPin: null });
      setIsLocked(false);
      return { ok: true };
    },
    [credentialId, isEnabled, isSupported, setAuthenticatingState]
  );

  const authenticate = useCallback(async () => {
    if (isAuthenticatingRef.current) {
      return { ok: false, error: 'Ya hay una verificación en curso.' };
    }

    if (!isEnabled || !credentialId) {
      setIsLocked(false);
      return { ok: true };
    }

    setAuthenticatingState(true);
    setError(null);

    try {
      const result = await verifyBiometricCredential(credentialId);
      if (!result.ok) {
        setError(result.error);
        return result;
      }

      setIsLocked(false);
      return { ok: true };
    } finally {
      setAuthenticatingState(false);
    }
  }, [credentialId, isEnabled, setAuthenticatingState]);

  const unlockWithFallback = useCallback(
    (pin) => {
      setError(null);

      if (!fallbackPin) {
        const message = 'No hay un PIN alternativo configurado.';
        setError(message);
        return { ok: false, error: message };
      }

      if (String(pin ?? '').trim() !== fallbackPin) {
        const message = 'El PIN alternativo es incorrecto.';
        setError(message);
        return { ok: false, error: message };
      }

      setIsLocked(false);
      return { ok: true };
    },
    [fallbackPin]
  );

  const clearError = useCallback(() => setError(null), []);

  return (
    <BiometricAuthContext.Provider
      value={{
        isCheckingSupport,
        isSupported,
        supportReason,
        supportWarning,
        isEnabled,
        isLocked,
        isAuthenticating,
        error,
        hasFallbackPin: Boolean(fallbackPin),
        enableBiometric,
        disableBiometric,
        authenticate,
        unlockWithFallback,
        clearError,
      }}
    >
      {children}
    </BiometricAuthContext.Provider>
  );
}

export function useBiometricAuth() {
  const context = useContext(BiometricAuthContext);
  if (!context) {
    throw new Error(
      'useBiometricAuth debe usarse dentro de un BiometricAuthProvider'
    );
  }
  return context;
}

export default BiometricAuthContext;
