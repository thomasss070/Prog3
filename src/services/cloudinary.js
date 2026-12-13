import { File, UploadType } from 'expo-file-system';

const CLOUD_NAME = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
const UPLOAD_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

/**
 * Inserta transformaciones de Cloudinary justo después de /upload/.
 * Ejemplo: w_200,q_auto para miniaturas o w_800,q_auto para detalle.
 * @param {string | null | undefined} url
 * @param {number} width
 * @returns {string | null}
 */
export function getReceiptImageUrl(url, width = 800) {
  if (!url || typeof url !== 'string') return null;

  const marker = '/upload/';
  const index = url.indexOf(marker);
  if (index === -1) return url;

  const transformation = `w_${width},q_auto`;
  return `${url.slice(0, index + marker.length)}${transformation}/${url.slice(index + marker.length)}`;
}


export async function uploadReceipt(imageUri) {
  // Valida la configuración y envía la imagen mediante una carga multipart.
  if (!imageUri) {
    throw new Error('No se proporcionó ninguna imagen para subir.');
  }

  if (!CLOUD_NAME || !UPLOAD_PRESET) {
    throw new Error(
      'Faltan configurar EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME o EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET en el entorno.'
    );
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`;
  const response = await new File(imageUri).upload(endpoint, {
    uploadType: UploadType.MULTIPART,
    fieldName: 'file',
    mimeType: 'image/jpeg',
    parameters: { upload_preset: UPLOAD_PRESET },
  });

  let data;
  try {
    data = JSON.parse(response.body);
  } catch {
    throw new Error(
      `Cloudinary devolvió una respuesta inválida (HTTP ${response.status}).`
    );
  }

  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      data?.error?.message ||
        `Error ${response.status} al subir el comprobante a Cloudinary.`
    );
  }

  if (!data?.secure_url) {
    throw new Error('Cloudinary no devolvió una URL segura (secure_url).');
  }

  return data.secure_url;
}