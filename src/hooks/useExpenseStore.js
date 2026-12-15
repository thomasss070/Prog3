// Coordina autenticación, datos de gastos y sincronización para el contexto.
import { useEffect, useState } from 'react';
import {
  enqueuePendingReceipt,
  removePendingReceipt,
} from '../services/receiptUploadQueue';
import {
  createExpenseId,
  createExpenseDocument,
  deleteExpenseDocument,
  subscribeToExpenses,
  updateExpenseDocument,
} from '../services/expenseService';
import { withTimeout } from '../utils/async';
import { isInternetAvailable } from '../utils/network';
import { useAuth } from './useAuth';
import { useReceiptSync } from './useReceiptSync';

export function useExpenseStore() {
  const { userId, isLoaded: isAuthLoaded, ensureUser } = useAuth();
  const [expenses, setExpenses] = useState([]);
  const [isLoaded, setIsLoaded] = useState(false);

  const receiptSync = useReceiptSync(userId, expenses);

  useEffect(() => {
    if (!userId) {
      setExpenses([]);
      setIsLoaded(isAuthLoaded);
      return undefined;
    }

    setIsLoaded(false);

    return subscribeToExpenses(
      userId,
      (items) => {
        setExpenses(items);
        setIsLoaded(true);
      },
      (error) => {
        console.error('Error al escuchar gastos en Firestore:', error);
        setIsLoaded(true);
      }
    );
  }, [isAuthLoaded, userId]);

  const getCurrentUserId = async () => {
    if (userId) return userId;

    try {
      return (await ensureUser()) || 'offline-local-user';
    } catch {
      return 'offline-local-user';
    }
  };

  const addExpense = async (data) => {
    const { receiptLocalUri, voiceNoteUri, ...rest } = data;

    try {
      const { receiptUrl, pendingReceiptLocalUri, queuedForLater } =
        await receiptSync.resolveReceiptWithOfflineFallback({
          receiptLocalUri,
        });

      const currentUserId = await getCurrentUserId();
      const id = createExpenseId(currentUserId);
      const queuedReceiptUri =
        queuedForLater && pendingReceiptLocalUri
          ? await receiptSync.persistReceiptFile(
              pendingReceiptLocalUri,
              id
            )
          : null;
      const expenseData = {
        title: typeof rest.title === 'string' ? rest.title.trim() : '',
        amount: Number(rest.amount),
        category: rest.category ?? '',
        notes: typeof rest.notes === 'string' ? rest.notes.trim() : '',
        receiptUrl,
        pendingReceiptLocalUri: queuedReceiptUri,
        receiptUploadStatus: queuedForLater
          ? 'pending_upload'
          : 'uploaded',
        voiceNoteUri: voiceNoteUri ?? null,
      };

      const writePromise = createExpenseDocument(
        currentUserId,
        id,
        expenseData
      );
      writePromise.catch((error) => {
        console.error('Error al guardar el gasto en Firestore:', error);
      });

      if (queuedReceiptUri) {
        await enqueuePendingReceipt({
          userId: currentUserId,
          expenseId: id,
          localUri: queuedReceiptUri,
          expenseData: {
            ...expenseData,
            createdAt: new Date().toISOString(),
          },
        });
        await receiptSync.refreshQueueCount();
      }

      if (await isInternetAvailable()) {
        try {
          await withTimeout(writePromise, 3500);
        } catch (error) {
          const isStillOnline = await isInternetAvailable();
          if (isStillOnline && error?.message !== 'Timeout de red') {
            throw error;
          }
        }

        if (queuedForLater) {
          receiptSync.syncPendingReceipts().catch((error) => {
            console.error(
              'Error al reintentar comprobantes pendientes:',
              error
            );
          });
        }
      }

      return { id, queuedForLater };
    } catch (error) {
      console.error('Error al guardar el gasto en Firestore:', error);
      throw error;
    }
  };

  const updateExpense = async (
    id,
    data,
    existingReceiptUrl = null
  ) => {
    const { receiptLocalUri, voiceNoteUri, ...rest } = data;

    try {
      const { receiptUrl, pendingReceiptLocalUri, queuedForLater } =
        await receiptSync.resolveReceiptWithOfflineFallback({
          receiptLocalUri,
          existingReceiptUrl,
        });

      const currentUserId = await getCurrentUserId();
      const queuedReceiptUri =
        queuedForLater && pendingReceiptLocalUri
          ? await receiptSync.persistReceiptFile(
              pendingReceiptLocalUri,
              id
            )
          : null;

      const updatedExpense = {
        title: typeof rest.title === 'string' ? rest.title.trim() : '',
        amount: Number(rest.amount),
        category: rest.category ?? '',
        notes: typeof rest.notes === 'string' ? rest.notes.trim() : '',
        receiptUrl,
        pendingReceiptLocalUri: queuedReceiptUri,
        receiptUploadStatus: queuedForLater
          ? 'pending_upload'
          : 'uploaded',
        ...(voiceNoteUri !== undefined
          ? { voiceNoteUri: voiceNoteUri ?? null }
          : {}),
      };

      const updatePromise = updateExpenseDocument(
        currentUserId,
        id,
        updatedExpense
      );
      updatePromise.catch((error) => {
        console.error('Error al actualizar el gasto en Firestore:', error);
      });

      if (queuedReceiptUri) {
        await enqueuePendingReceipt({
          userId: currentUserId,
          expenseId: id,
          localUri: queuedReceiptUri,
          expenseData: updatedExpense,
        });
      } else {
        await updatePromise;
        await removePendingReceipt(id);
      }

      if (queuedReceiptUri && (await isInternetAvailable())) {
        try {
          await withTimeout(updatePromise, 3500);
        } catch (error) {
          const isStillOnline = await isInternetAvailable();
          if (isStillOnline && error?.message !== 'Timeout de red') {
            throw error;
          }
        }

        receiptSync.syncPendingReceipts().catch((error) => {
          console.error(
            'Error al reintentar comprobantes pendientes:',
            error
          );
        });
      }

      await receiptSync.refreshQueueCount();
      return { id, queuedForLater };
    } catch (error) {
      console.error('Error al actualizar el gasto en Firestore:', error);
      throw error;
    }
  };

  const removeExpense = async (id) => {
    try {
      const currentUserId = await getCurrentUserId();
      await deleteExpenseDocument(currentUserId, id);
      await removePendingReceipt(id);

      setExpenses((previous) =>
        previous.filter((expense) => expense.id !== id)
      );
      await receiptSync.refreshQueueCount();
    } catch (error) {
      console.error('Error al eliminar el gasto en Firestore:', error);
      throw error;
    }
  };

  const visibleExpenses = [
    ...expenses,
    ...receiptSync.queuedReceiptExpenses.filter(
      (queuedExpense) =>
        !expenses.some((expense) => expense.id === queuedExpense.id)
    ),
  ].sort(
    (first, second) =>
      new Date(second.createdAt).getTime() -
      new Date(first.createdAt).getTime()
  );

  return {
    expenses: visibleExpenses,
    isLoaded,
    pendingQueueCount: receiptSync.pendingQueueCount,
    isSyncingQueue: receiptSync.isSyncingQueue,
    lastSyncResult: receiptSync.lastSyncResult,
    syncPendingReceipts: receiptSync.syncPendingReceipts,
    addExpense,
    updateExpense,
    removeExpense,
  };
}
