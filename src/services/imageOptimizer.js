import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

const MAX_WIDTH = 1200;

/**
 * Optimiza una imagen local sin agrandar imágenes de ancho <= 1200 px.
 * @param {string} uri - URI local de la imagen
 * @param {number} [width] - Ancho original reportado por el picker
 * @returns {Promise<{ uri: string, width: number, height: number }>}
 */
export async function optimizeReceiptImage(uri, width) {
  // Redimensiona únicamente imágenes mayores al límite y comprime el resultado.
  if (!uri) {
    throw new Error('URI de imagen inválida para optimizar.');
  }

  const actions = [];
  if (typeof width === 'number' && width > MAX_WIDTH) {
    actions.push({ resize: { width: MAX_WIDTH } });
  }

  return manipulateAsync(uri, actions, {
    compress: 0.6,
    format: SaveFormat.JPEG,
  });
}