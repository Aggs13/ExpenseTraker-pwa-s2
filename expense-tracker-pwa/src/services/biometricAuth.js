const WEBAUTHN_TIMEOUT_MS = 60000;

export function bufferToBase64Url(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window
    .btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function base64UrlToBuffer(base64Url) {
  const padded = String(base64Url)
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(String(base64Url).length / 4) * 4, '=');

  const binary = window.atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function generateChallenge(length = 32) {
  const challenge = new Uint8Array(length);
  window.crypto.getRandomValues(challenge);
  return challenge;
}

export function mapWebAuthnError(error) {
  const name = error?.name ?? '';

  switch (name) {
    case 'NotAllowedError':
      return 'La verificación biométrica fue cancelada o expiró el tiempo de espera.';
    case 'AbortError':
      return 'La operación biométrica fue cancelada.';
    case 'NotSupportedError':
      return 'Este dispositivo o navegador no soporta autenticación biométrica local.';
    case 'SecurityError':
      return 'La biometría requiere un contexto seguro (HTTPS o localhost).';
    case 'InvalidStateError':
      return 'Ya existe una credencial registrada para este dispositivo.';
    default:
      return 'No se pudo completar la verificación biométrica. Intentá nuevamente.';
  }
}

export async function checkBiometricSupport() {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      reason: 'La biometría solo está disponible en el navegador.',
    };
  }

  if (!window.isSecureContext) {
    return {
      supported: false,
      reason: 'La biometría requiere un contexto seguro (HTTPS o localhost).',
    };
  }

  if (
    !window.PublicKeyCredential ||
    !navigator.credentials ||
    typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !==
      'function'
  ) {
    return {
      supported: false,
      reason: 'Este navegador no soporta WebAuthn ni autenticadores de plataforma.',
    };
  }

  try {
    const available =
      await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();

    if (!available) {
      return {
        supported: false,
        reason:
          'No se detectó un sensor biométrico o bloqueo de dispositivo compatible.',
      };
    }

    return { supported: true, reason: null };
  } catch (error) {
    console.error('Error al verificar soporte biométrico:', error);
    return {
      supported: false,
      reason: 'No se pudo comprobar la disponibilidad del sensor biométrico.',
    };
  }
}

export async function registerBiometricCredential() {
  const support = await checkBiometricSupport();
  if (!support.supported) {
    return { ok: false, error: support.reason, code: 'NotSupportedError' };
  }

  try {
    const userId = generateChallenge(16);
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: generateChallenge(32),
        rp: {
          name: 'ExpenseTracker',
          id: window.location.hostname,
        },
        user: {
          id: userId,
          name: 'usuario@expensetracker.local',
          displayName: 'Usuario ExpenseTracker',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: WEBAUTHN_TIMEOUT_MS,
        attestation: 'none',
      },
    });

    if (!credential?.rawId) {
      return {
        ok: false,
        error: 'No se recibió una credencial válida del dispositivo.',
        code: 'UnknownError',
      };
    }

    return {
      ok: true,
      credentialId: bufferToBase64Url(credential.rawId),
    };
  } catch (error) {
    return {
      ok: false,
      error: mapWebAuthnError(error),
      code: error?.name ?? 'UnknownError',
    };
  }
}

export async function verifyBiometricCredential(credentialId) {
  const support = await checkBiometricSupport();
  if (!support.supported) {
    return { ok: false, error: support.reason, code: 'NotSupportedError' };
  }

  if (!credentialId) {
    return {
      ok: false,
      error: 'No hay una credencial biométrica registrada.',
      code: 'MissingCredential',
    };
  }

  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: generateChallenge(32),
        rpId: window.location.hostname,
        allowCredentials: [
          {
            type: 'public-key',
            id: base64UrlToBuffer(credentialId),
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: WEBAUTHN_TIMEOUT_MS,
      },
    });

    if (!assertion) {
      return {
        ok: false,
        error: 'No se pudo verificar la identidad biométrica.',
        code: 'UnknownError',
      };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: mapWebAuthnError(error),
      code: error?.name ?? 'UnknownError',
    };
  }
}
