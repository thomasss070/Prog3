import { Directory, File, Paths } from 'expo-file-system';

const pendingReceiptDirectory = new Directory(Paths.document, 'pending-receipts');

export async function persistReceiptFile(sourceUri, expenseId) {
  // Copia la imagen a una ubicación persistente mientras espera sincronización.
  if (!sourceUri || !expenseId) {
    throw new Error('Falta la imagen o el identificador del gasto.');
  }

  if (!pendingReceiptDirectory.exists) {
    pendingReceiptDirectory.create({ idempotent: true, intermediates: true });
  }

  const destination = new File(pendingReceiptDirectory, `${expenseId}.jpg`);
  if (sourceUri !== destination.uri) {
    await new File(sourceUri).copy(destination, { overwrite: true });
  }

  if (!destination.exists) {
    throw new Error('No se pudo conservar el comprobante en el dispositivo.');
  }

  return destination.uri;
}

export function deletePersistedReceiptFile(uri) {
  if (!uri) return;

  const directoryUri = pendingReceiptDirectory.uri.endsWith('/')
    ? pendingReceiptDirectory.uri
    : `${pendingReceiptDirectory.uri}/`;

  if (!uri.startsWith(directoryUri)) return;

  const file = new File(uri);
  if (file.exists) {
    file.delete();
  }
}
