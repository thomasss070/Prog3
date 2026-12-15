// Almacenamiento local persistente para guardar la cola entre reinicios de la app.
import AsyncStorage from '@react-native-async-storage/async-storage';
// Métodos de Firestore para crear o actualizar el gasto en la nube al sincronizar.
import { doc, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
// Instancias y helper de autenticación anónima.
import { auth, db, ensureAnonymousUser } from './firebase';
// Servicio que sube la imagen a Cloudinary y devuelve la secure_url.
import { uploadReceipt } from './cloudinary';
// Helpers para copiar o borrar el archivo de imagen en una carpeta persistente del dispositivo.
import {
  deletePersistedReceiptFile,
  persistReceiptFile,
} from './receiptFileStorage';

// Clave única en AsyncStorage donde se serializa el array de comprobantes pendientes.
const QUEUE_STORAGE_KEY = '@expense_tracker_pending_receipt_queue_v1';

// Bloqueo en memoria para evitar que dos sincronizaciones procesen la cola al mismo tiempo.
let isFlushing = false;

// Lee la cola desde AsyncStorage y valida que el resultado sea un arreglo.
export async function getPendingReceiptQueue() {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error('La cola de comprobantes tiene un formato inválido.');
    }
    return parsed;
  } catch (error) {
    console.error('No se pudo leer la cola de comprobantes pendientes:', error);
    throw error;
  }
}

// Sobrescribe la cola completa en AsyncStorage.
async function savePendingReceiptQueue(queue) {
  await AsyncStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
}

// Actualiza un ítem puntual dentro de la cola (por ejemplo, su estado de error o URL subida).
async function updateQueuedReceipt(expenseId, localUri, update) {
  const current = await getPendingReceiptQueue();
  const next = current.map((item) =>
    item.expenseId === expenseId && item.localUri === localUri
      ? update(item)
      : item
  );
  await savePendingReceiptQueue(next);
}

// Agrega o reemplaza el comprobante pendiente para un gasto específico.
export async function enqueuePendingReceipt({
  userId,
  expenseId,
  localUri,
  expenseData,
}) {
  if (!expenseId || !localUri) return;

  const current = await getPendingReceiptQueue();
  // Si ese gasto ya tenía un comprobante en cola, conserva sus datos previos si hace falta.
  const existingItem = current.find((item) => item.expenseId === expenseId);
  const resolvedUserId =
    (userId && userId !== 'offline-local-user' ? userId : null) ||
    auth.currentUser?.uid ||
    existingItem?.userId ||
    null;
  const preservedExpenseData = expenseData || existingItem?.expenseData;
  // Filtra el ítem anterior del mismo gasto para no duplicarlo en la cola.
  const filtered = current.filter((item) => item.expenseId !== expenseId);

  filtered.push({
    userId: resolvedUserId,
    expenseId,
    localUri,
    ...(preservedExpenseData ? { expenseData: preservedExpenseData } : {}),
    createdAt: Date.now(),
    attempts: 0,
  });

  await savePendingReceiptQueue(filtered);

  // Si se reemplazó la foto por otra distinta, borra el archivo local viejo.
  if (existingItem?.localUri && existingItem.localUri !== localUri) {
    try {
      deletePersistedReceiptFile(existingItem.localUri);
    } catch (error) {
      console.error('No se pudo borrar un comprobante reemplazado:', error);
    }
  }
}

// Quita un comprobante de la cola y elimina su copia local persistida en disco.
export async function removePendingReceipt(expenseId, expectedLocalUri = null) {
  const current = await getPendingReceiptQueue();
  const removedItems = current.filter(
    (item) =>
      item.expenseId === expenseId &&
      (!expectedLocalUri || item.localUri === expectedLocalUri)
  );
  const next = current.filter((item) => !removedItems.includes(item));
  await savePendingReceiptQueue(next);

  for (const item of removedItems) {
    try {
      deletePersistedReceiptFile(item.localUri);
    } catch (error) {
      console.error('No se pudo borrar un comprobante sincronizado:', error);
    }
  }
}

/**
 * Procesa toda la cola pendiente:
 * 1. Asegura que exista el gasto en `users/{uid}/expenses/{expenseId}`.
 * 2. Sube la URI local a Cloudinary y actualiza el gasto con la URL.
 * 3. Quita el ítem de la cola si tuvo éxito.
 */
export async function flushReceiptUploadQueue(fallbackUserId = null, onProgress) {
  // Evita ejecuciones paralelas si ya hay un flush activo.
  if (isFlushing) {
    const current = await getPendingReceiptQueue();
    return { processed: 0, remaining: current.length };
  }

  isFlushing = true;
  let processed = 0;

  try {
    const queue = await getPendingReceiptQueue();
    if (queue.length === 0) {
      return { processed: 0, remaining: 0 };
    }

    // Recorre secuencialmente cada comprobante pendiente de la cola.
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      if (onProgress) {
        onProgress({ current: i + 1, total: queue.length, item });
      }

      let targetUserId = item.userId;
      let localUri = item.localUri;
      // Si en un intento previo ya se había subido a Cloudinary, reutiliza esa URL.
      let uploadedUrl = item.uploadedUrl || null;

      try {
        // Resuelve un uid válido de Firebase Auth (descarta el placeholder offline).
        if (targetUserId === 'offline-local-user') {
          targetUserId = null;
        }
        targetUserId =
          targetUserId ||
          (fallbackUserId !== 'offline-local-user' ? fallbackUserId : null) ||
          auth.currentUser?.uid ||
          (await ensureAnonymousUser())?.uid;

        if (!targetUserId || !item.expenseId || !item.localUri) {
          throw new Error('No se pudo resolver el usuario del comprobante.');
        }

        // Asegura que el archivo exista en almacenamiento persistente y actualiza la ruta si cambió.
        localUri = await persistReceiptFile(item.localUri, item.expenseId);
        if (localUri !== item.localUri) {
          await updateQueuedReceipt(item.expenseId, item.localUri, (queuedItem) => ({
            ...queuedItem,
            localUri,
            ...(queuedItem.expenseData
              ? {
                  expenseData: {
                    ...queuedItem.expenseData,
                    pendingReceiptLocalUri: localUri,
                  },
                }
              : {}),
          }));
        }

        const expenseRef = doc(
          db,
          'users',
          targetUserId,
          'expenses',
          item.expenseId
        );

        // Crea o fusiona el documento del gasto en Firestore antes de asociar la URL de la foto.
        if (item.expenseData) {
          const expenseData = {
            ...item.expenseData,
            ...(typeof item.expenseData.createdAt === 'string'
              ? { createdAt: Timestamp.fromDate(new Date(item.expenseData.createdAt)) }
              : {}),
          };
          await setDoc(expenseRef, expenseData, { merge: true });
        }

        // Sube la imagen a Cloudinary si aún no tenía URL y la guarda en la cola como checkpoint.
        if (!uploadedUrl) {
          uploadedUrl = await uploadReceipt(localUri);
          if (!uploadedUrl) {
            throw new Error('Cloudinary no devolvió una URL válida.');
          }
          await updateQueuedReceipt(item.expenseId, localUri, (queuedItem) => ({
            ...queuedItem,
            uploadedUrl,
          }));
        }

        // Actualiza el gasto en Firestore con la URL remota y limpia el estado pendiente.
        await updateDoc(expenseRef, {
          receiptUrl: uploadedUrl,
          pendingReceiptLocalUri: null,
          receiptUploadStatus: 'uploaded',
        });

        // Quita el ítem sincronizado de la cola y borra la imagen local.
        await removePendingReceipt(item.expenseId, localUri);
        processed += 1;
      } catch (error) {
        // Si falla este ítem, guarda el error y suma un intento sin detener el resto de la cola.
        console.error(
          `No se pudo sincronizar el comprobante del gasto ${item.expenseId}:`,
          error
        );
        await updateQueuedReceipt(item.expenseId, localUri, (queuedItem) => ({
          ...queuedItem,
          userId: targetUserId,
          uploadedUrl,
          attempts: (queuedItem.attempts ?? 0) + 1,
          lastError: error?.message || 'Error de red',
        }));
      }
    }

    const remaining = await getPendingReceiptQueue();
    return { processed, remaining: remaining.length };
  } finally {
    // Libera el bloqueo al terminar toda la pasada.
    isFlushing = false;
  }
}