export const EXPENSES_STORAGE_KEY = '@expensetracker/expenses';
export const SETTINGS_STORAGE_KEY = '@expensetracker/settings';
export const BIOMETRIC_STORAGE_KEY = '@expensetracker/biometric';

const DEFAULT_BIOMETRIC_CONFIG = {
  enabled: false,
  credentialId: null,
  fallbackPin: null,
};

export function loadFromStorage(key, fallback, isValid = () => true) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;

    const parsed = JSON.parse(raw);
    if (!isValid(parsed)) return fallback;

    return parsed;
  } catch (error) {
    console.error(`Error al leer "${key}" desde localStorage:`, error);
    return fallback;
  }
}

export function saveToStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error(`Error al guardar "${key}" en localStorage:`, error);
  }
}


function isValidBiometricConfig(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const validEnabled = typeof value.enabled === 'boolean';
  const validCredentialId =
    value.credentialId === null || typeof value.credentialId === 'string';
  const validFallbackPin =
    value.fallbackPin === null ||
    value.fallbackPin === undefined ||
    typeof value.fallbackPin === 'string';

  return validEnabled && validCredentialId && validFallbackPin;
}

export function loadBiometricConfig() {
  const stored = loadFromStorage(
    BIOMETRIC_STORAGE_KEY,
    DEFAULT_BIOMETRIC_CONFIG,
    isValidBiometricConfig
  );

  return {
    enabled: Boolean(stored.enabled && stored.credentialId),
    credentialId: stored.credentialId ?? null,
    fallbackPin: stored.fallbackPin ?? null,
  };
}

export function saveBiometricConfig(config) {
  const normalized = {
    enabled: Boolean(config?.enabled && config?.credentialId),
    credentialId: config?.credentialId ?? null,
    fallbackPin: config?.fallbackPin ? String(config.fallbackPin) : null,
  };

  saveToStorage(BIOMETRIC_STORAGE_KEY, normalized);
  return normalized;
}

export function clearBiometricConfig() {
  try {
    window.localStorage.removeItem(BIOMETRIC_STORAGE_KEY);
  } catch (error) {
    console.error(
      `Error al limpiar "${BIOMETRIC_STORAGE_KEY}" en localStorage:`,
      error
    );
  }
}
