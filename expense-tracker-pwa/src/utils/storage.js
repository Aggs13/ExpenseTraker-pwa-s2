export const EXPENSES_STORAGE_KEY = '@expensetracker/expenses';
export const SETTINGS_STORAGE_KEY = '@expensetracker/settings';
export const BIOMETRIC_STORAGE_KEY = '@expensetracker/biometric';
export const PUSH_REMINDER_STORAGE_KEY = '@expensetracker/push-reminder';
export const SETTINGS_UPDATED_EVENT = 'expensetracker:settings-updated';

const DEFAULT_PUSH_REMINDER_STATE = {
  reminderTime: '20:00',
  lastNotifiedDate: null,
  subscriptionEndpoint: null,
};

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

export function loadPushReminderState() {
  const stored = loadFromStorage(
    PUSH_REMINDER_STORAGE_KEY,
    DEFAULT_PUSH_REMINDER_STATE,
    (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
  );

  const reminderTime =
    typeof stored.reminderTime === 'string' && /^\d{2}:\d{2}$/.test(stored.reminderTime)
      ? stored.reminderTime
      : DEFAULT_PUSH_REMINDER_STATE.reminderTime;

  return {
    reminderTime,
    lastNotifiedDate:
      typeof stored.lastNotifiedDate === 'string' ? stored.lastNotifiedDate : null,
    subscriptionEndpoint:
      typeof stored.subscriptionEndpoint === 'string' ? stored.subscriptionEndpoint : null,
  };
}

export function savePushReminderState(partial) {
  const current = loadPushReminderState();
  const next = {
    ...current,
    ...partial,
  };
  saveToStorage(PUSH_REMINDER_STORAGE_KEY, next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SETTINGS_UPDATED_EVENT));
  }
  return next;
}
