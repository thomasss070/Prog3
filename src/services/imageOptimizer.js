import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const MAX_WIDTH = 1200;

/**
 * Optimiza una imagen local sin agrandar imágenes de ancho <= 1200 px.
 * @param {string} uri - URI local de la imagen
 * @param {number} [width] - Ancho original reportado por el picker
 * @returns {Promise<{ uri: string, width: number, height: number }>}
 */
export async function optimizeReceiptImage(uri, width) {
  if (!uri) {
    throw new Error('URI de imagen inválida para optimizar.');
  }

  const context = ImageManipulator.manipulate(uri);

  // Redimensiona únicamente las imágenes mayores al límite.
  if (typeof width === 'number' && width > MAX_WIDTH) {
    context.resize({ width: MAX_WIDTH });
  }

  const image = await context.renderAsync();

  return image.saveAsync({
    compress: 0.6,
    format: SaveFormat.JPEG,
  });
}