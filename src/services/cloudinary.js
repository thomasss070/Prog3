// Nueva API de archivos de Expo: File representa el archivo local y UploadType
// define el formato de envío (en este caso multipart/form-data para subir archivos).
import { File, UploadType } from 'expo-file-system';

// Credenciales públicas leídas desde variables de entorno (.env) con prefijo EXPO_PUBLIC_.
const CLOUD_NAME = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
const UPLOAD_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

/**
 * Inserta transformaciones de Cloudinary justo después de /upload/.
 * Ejemplo: w_200,q_auto para miniaturas o w_800,q_auto para detalle.
 * @param {string | null | undefined} url
 * @param {number} width
 * @returns {string | null}
 */

// Devuelve la URL de la imagen con transformación de ancho y calidad automática.
export function getReceiptImageUrl(url, width = 800) {
  // Si no hay URL o no es un string válido, no devuelve imagen.
  if (!url || typeof url !== 'string') return null;

  // Busca '/upload/' dentro de la URL de Cloudinary para inyectar parámetros ahí.
  const marker = '/upload/';
  const index = url.indexOf(marker);
  // Si la URL no tiene ese formato (por ejemplo, una URI local o de otro servicio), la deja igual.
  if (index === -1) return url;

  // Arma la transformación: ancho máximo (w_<width>) y calidad automática (q_auto).
  const transformation = `w_${width},q_auto`;
  // Inserta "<transformación>/" justo después de "/upload/" manteniendo el resto de la ruta.
  return `${url.slice(0, index + marker.length)}${transformation}/${url.slice(index + marker.length)}`;
}



// Sube un comprobante a Cloudinary y devuelve la URL segura (HTTPS) para guardarla en Firestore.
export async function uploadReceipt(imageUri) {
  // Verifica que exista una URI local de imagen antes de intentar subirla.
  if (!imageUri) {
    throw new Error('No se proporcionó ninguna imagen para subir.');
  }

  // Verifica que estén cargadas las variables de entorno necesarias para hablar con Cloudinary.
  if (!CLOUD_NAME || !UPLOAD_PRESET) {
    throw new Error(
      'Faltan configurar EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME o EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET en el entorno.'
    );
  }

  // Endpoint oficial de subida de imágenes de Cloudinary usando el cloud_name configurado.
  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`;

  // Instancia el archivo local y lo sube como multipart/form-data con el upload_preset sin firmar.
  const response = await new File(imageUri).upload(endpoint, {
    uploadType: UploadType.MULTIPART,
    fieldName: 'file',
    mimeType: 'image/jpeg',
    parameters: { upload_preset: UPLOAD_PRESET },
  });

  // Intenta parsear el cuerpo JSON devuelto por Cloudinary; si no es JSON válido, lanza error.
  let data;
  try {
    data = JSON.parse(response.body);
  } catch {
    throw new Error(
      `Cloudinary devolvió una respuesta inválida (HTTP ${response.status}).`
    );
  }

  // Si el código HTTP no es 2xx, extrae el mensaje de error de Cloudinary o arma uno genérico.
  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      data?.error?.message ||
        `Error ${response.status} al subir el comprobante a Cloudinary.`
    );
  }

  // Asegura que venga la URL segura (HTTPS) antes de devolverla al contexto/Firestore.
  if (!data?.secure_url) {
    throw new Error('Cloudinary no devolvió una URL segura (secure_url).');
  }

  // Retorna la URL pública segura para guardarla en el documento del gasto en Firestore.
  return data.secure_url;
}