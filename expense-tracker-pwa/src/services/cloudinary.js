const UPLOAD_TIMEOUT_MS = 20000;

/**
 * Obtiene y valida la configuración de Cloudinary desde las variables de entorno.
 * @returns {{ cloudName: string, uploadPreset: string }}
 */
export function getCloudinaryConfig() {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) {
    throw new Error(
      'Faltan configurar VITE_CLOUDINARY_CLOUD_NAME o VITE_CLOUDINARY_UPLOAD_PRESET en el entorno.'
    );
  }

  return { cloudName, uploadPreset };
}

/**
 * Genera una URL de Cloudinary con transformación de ancho y calidad automática.
 * Inserta `w_<width>,q_auto` justo después de `/upload/`.
 * @param {string | null | undefined} url URL original del comprobante (`secure_url`).
 * @param {number} [width=200] Ancho máximo en píxeles.
 * @returns {string | null}
 */
export function getReceiptThumbnail(url, width = 200) {
  if (!url || typeof url !== 'string') {
    return null;
  }

  const uploadSegment = '/upload/';
  const uploadIndex = url.indexOf(uploadSegment);
  if (uploadIndex === -1) {
    return url;
  }

  const numericWidth = Number(width);
  const safeWidth =
    Number.isFinite(numericWidth) && numericWidth > 0 ? Math.round(numericWidth) : 200;

  const before = url.slice(0, uploadIndex + uploadSegment.length);
  const after = url.slice(uploadIndex + uploadSegment.length);

  return `${before}w_${safeWidth},q_auto/${after}`;
}

/**
 * Sube una imagen de comprobante a Cloudinary usando un upload preset unsigned.
 * @param {File|Blob} file Archivo de imagen seleccionado por el usuario.
 * @returns {Promise<string>} URL pública segura (`secure_url`) de la imagen subida.
 */
export async function uploadReceipt(file) {
  if (!file) {
    throw new Error('Se requiere un archivo de imagen para subir.');
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Sin conexión a internet. No se puede subir el comprobante en este momento.');
  }

  const { cloudName, uploadPreset } = getCloudinaryConfig();

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', uploadPreset);

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
      {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      }
    );
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error(
        'La subida del comprobante tardó demasiado. Verificá tu conexión e intentá nuevamente.'
      );
    }
    throw new Error(
      'No se pudo conectar con Cloudinary. Verificá tu conexión a internet e intentá nuevamente.'
    );
  } finally {
    globalThis.clearTimeout(timeoutId);
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message = data?.error?.message || `Error al subir la imagen (${response.status})`;
    throw new Error(message);
  }

  if (!data?.secure_url || typeof data.secure_url !== 'string') {
    throw new Error('Cloudinary no devolvió una URL válida para el comprobante.');
  }

  return data.secure_url;
}
