export const MAX_RECEIPT_WIDTH = 1200;
export const RECEIPT_JPEG_QUALITY = 0.6;

function loadImage(fileOrBlob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fileOrBlob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen seleccionada.'));
    };
    image.src = url;
  });
}

export async function optimizeReceiptImage(fileOrBlob) {
  const image = await loadImage(fileOrBlob);
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  const targetWidth = Math.min(sourceWidth, MAX_RECEIPT_WIDTH);
  const scale = targetWidth / sourceWidth;
  const targetHeight = Math.round(sourceHeight * scale);

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('No se pudo procesar la imagen.');
  }

  context.drawImage(image, 0, 0, targetWidth, targetHeight);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('No se pudo optimizar la imagen.'));
      },
      'image/jpeg',
      RECEIPT_JPEG_QUALITY
    );
  });

  return {
    blob,
    originalSize: fileOrBlob.size,
    optimizedSize: blob.size,
    width: targetWidth,
    height: targetHeight,
    wasResized: targetWidth !== sourceWidth,
  };
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}
