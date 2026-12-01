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
 * Sube una imagen de comprobante a Cloudinary usando un upload preset unsigned.
 * @param {File|Blob} file Archivo de imagen seleccionado por el usuario.
 * @returns {Promise<string>} URL pública segura (`secure_url`) de la imagen subida.
 */
export async function uploadReceipt(file) {
  if (!file) {
    throw new Error('Se requiere un archivo de imagen para subir.');
  }

  const { cloudName, uploadPreset } = getCloudinaryConfig();

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', uploadPreset);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message = data?.error?.message || `Error al subir la imagen (${response.status})`;
    throw new Error(message);
  }

  return data.secure_url;
}
