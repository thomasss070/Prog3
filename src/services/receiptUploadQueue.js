import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { auth, db, ensureAnonymousUser } from './firebase';
import { uploadReceipt } from './cloudinary';
import {
  deletePersistedReceiptFile,
  persistReceiptFile,
} from './receiptFileStorage';

const QUEUE_STORAGE_KEY = '@expense_tracker_pending_receipt_queue_v1';

let isFlushing = false;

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

async function savePendingReceiptQueue(queue) {
  await AsyncStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
}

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
  const existingItem = current.find((item) => item.expenseId === expenseId);
  const resolvedUserId =
    (userId && userId !== 'offline-local-user' ? userId : null) ||
    auth.currentUser?.uid ||
    existingItem?.userId ||
    null;
  const preservedExpenseData = expenseData || existingItem?.expenseData;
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
  if (existingItem?.localUri && existingItem.localUri !== localUri) {
    try {
      deletePersistedReceiptFile(existingItem.localUri);
    } catch (error) {
      console.error('No se pudo borrar un comprobante reemplazado:', error);
    }
  }
}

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

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      if (onProgress) {
        onProgress({ current: i + 1, total: queue.length, item });
      }

      let targetUserId = item.userId;
      let localUri = item.localUri;
      let uploadedUrl = item.uploadedUrl || null;
      try {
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

        // Asegura que el gasto exista en la cuenta válida antes de asociar la foto.
        if (item.expenseData) {
          const expenseData = {
            ...item.expenseData,
            ...(typeof item.expenseData.createdAt === 'string'
              ? { createdAt: Timestamp.fromDate(new Date(item.expenseData.createdAt)) }
              : {}),
          };
          await setDoc(expenseRef, expenseData, { merge: true });
        }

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

        await updateDoc(expenseRef, {
          receiptUrl: uploadedUrl,
          pendingReceiptLocalUri: null,
          receiptUploadStatus: 'uploaded',
        });

        await removePendingReceipt(item.expenseId, localUri);
        processed += 1;
      } catch (error) {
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
    isFlushing = false;
  }
}