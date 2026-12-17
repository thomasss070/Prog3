// Clases de expo-file-system para manipular directorios, archivos y rutas base del dispositivo.
import { Directory, File, Paths } from 'expo-file-system';

// Carpeta dentro del directorio de documentos de la app para guardar comprobantes pendientes de subida.
const pendingReceiptDirectory = new Directory(Paths.document, 'pending-receipts');

// Copia la imagen a una ubicación persistente mientras espera sincronización.
export async function persistReceiptFile(sourceUri, expenseId) {
  // Valida que existan tanto la ruta de origen como el ID del gasto antes de copiar.
  if (!sourceUri || !expenseId) {
    throw new Error('Falta la imagen o el identificador del gasto.');
  }

  // Crea el directorio destino (y carpetas intermedias si hiciera falta) si aún no existe.
  if (!pendingReceiptDirectory.exists) {
    pendingReceiptDirectory.create({ idempotent: true, intermediates: true });
  }

  // Define el archivo destino con el ID del gasto y copia el archivo solo si la ruta de origen es distinta.
  const destination = new File(pendingReceiptDirectory, `${expenseId}.jpg`);
  if (sourceUri !== destination.uri) {
    await new File(sourceUri).copy(destination, { overwrite: true });
  }

  // Verifica que el archivo quedó efectivamente creado en destino antes de devolver su URI.
  if (!destination.exists) {
    throw new Error('No se pudo conservar el comprobante en el dispositivo.');
  }

  return destination.uri;
}

// Elimina un archivo local persistido únicamente si pertenece a la carpeta de comprobantes pendientes.
export function deletePersistedReceiptFile(uri) {
  if (!uri) return;

  // Asegura que el prefijo del directorio termine en '/' para evitar falsos positivos en startsWith.
  const directoryUri = pendingReceiptDirectory.uri.endsWith('/')
    ? pendingReceiptDirectory.uri
    : `${pendingReceiptDirectory.uri}/`;

  // Protege contra borrado accidental de archivos fuera de `pending-receipts`.
  if (!uri.startsWith(directoryUri)) return;

  // Borra el archivo si existe en el sistema de archivos.
  const file = new File(uri);
  if (file.exists) {
    file.delete();
  }
}