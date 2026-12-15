// Gestiona la cola local, la subida de comprobantes y sus reintentos automáticos.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { uploadReceipt } from '../services/cloudinary';
import {
  flushReceiptUploadQueue,
  getPendingReceiptQueue,
} from '../services/receiptUploadQueue';
import { persistReceiptFile } from '../services/receiptFileStorage';
import { auth } from '../services/firebase';
import { withTimeout } from '../utils/async';
import { normalizeCreatedAt } from '../utils/date';
import { isInternetAvailable } from '../utils/network';

export function useReceiptSync(userId, expenses) {
  const [queuedReceiptExpenses, setQueuedReceiptExpenses] = useState([]);
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState(null);

  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const expensesRef = useRef(expenses);
  expensesRef.current = expenses;

  const refreshQueueCount = useCallback(async () => {
    const queue = await getPendingReceiptQueue();
    setPendingQueueCount(queue.length);

    setQueuedReceiptExpenses((previous) => {
      const byId = new Map(previous.map((expense) => [expense.id, expense]));

      for (const item of queue) {
        if (item.expenseId && item.expenseData) {
          byId.set(item.expenseId, {
            id: item.expenseId,
            ...item.expenseData,
            createdAt: normalizeCreatedAt(item.expenseData.createdAt),
            hasPendingWrites: true,
          });
        }
      }

      for (const expense of expensesRef.current) {
        byId.delete(expense.id);
      }

      return [...byId.values()];
    });

    return queue.length;
  }, []);

  const syncPendingReceipts = useCallback(async () => {
    const activeUid =
      userIdRef.current || auth.currentUser?.uid || null;

    setIsSyncingQueue(true);
    try {
      const result = await flushReceiptUploadQueue(activeUid);
      setLastSyncResult({
        ...result,
        timestamp: Date.now(),
      });
      return result;
    } finally {
      await refreshQueueCount();
      setIsSyncingQueue(false);
    }
  }, [refreshQueueCount]);

  const resolveReceiptWithOfflineFallback = useCallback(
    async ({ receiptLocalUri, existingReceiptUrl = null }) => {
      if (!receiptLocalUri) {
        return {
          receiptUrl: existingReceiptUrl ?? null,
          pendingReceiptLocalUri: null,
          queuedForLater: false,
        };
      }

      try {
        if (!(await isInternetAvailable())) {
          return {
            receiptUrl: null,
            pendingReceiptLocalUri: receiptLocalUri,
            queuedForLater: true,
          };
        }

        const uploadedUrl = await withTimeout(
          uploadReceipt(receiptLocalUri),
          4500
        );

        return {
          receiptUrl: uploadedUrl,
          pendingReceiptLocalUri: null,
          queuedForLater: false,
        };
      } catch {
        return {
          receiptUrl: null,
          pendingReceiptLocalUri: receiptLocalUri,
          queuedForLater: true,
        };
      }
    },
    []
  );

  useEffect(() => {
    let retryTimer = null;
    let isActive = true;
    let isSyncing = false;
    let retryDelay = 2500;

    const scheduleRetry = () => {
      if (!isActive || retryTimer) return;

      retryTimer = setTimeout(() => {
        retryTimer = null;
        triggerSyncWithRetry();
      }, retryDelay);

      retryDelay = Math.min(retryDelay * 2, 30000);
    };

    const triggerSyncWithRetry = async () => {
      if (isSyncing) return;

      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }

      isSyncing = true;

      try {
        const count = await refreshQueueCount();
        if (count === 0) {
          retryDelay = 2500;
          return;
        }

        if (!(await isInternetAvailable())) return;

        const result = await syncPendingReceipts();
        if (result && result.remaining > 0) {
          scheduleRetry();
        } else {
          retryDelay = 2500;
        }
      } catch (error) {
        console.error('Error al sincronizar comprobantes pendientes:', error);
        scheduleRetry();
      } finally {
        isSyncing = false;
      }
    };

    triggerSyncWithRetry();

    const unsubscribeNetInfo = NetInfo.addEventListener(async (state) => {
      if (await isInternetAvailable(state)) {
        triggerSyncWithRetry();
      }
    });

    const appStateSubscription = AppState.addEventListener(
      'change',
      (nextAppState) => {
        if (nextAppState === 'active') {
          triggerSyncWithRetry();
        }
      }
    );

    return () => {
      isActive = false;
      if (retryTimer) clearTimeout(retryTimer);
      unsubscribeNetInfo();
      appStateSubscription.remove();
    };
  }, [refreshQueueCount, syncPendingReceipts]);

  return {
    queuedReceiptExpenses,
    pendingQueueCount,
    isSyncingQueue,
    lastSyncResult,
    refreshQueueCount,
    syncPendingReceipts,
    resolveReceiptWithOfflineFallback,
    persistReceiptFile,
  };
}
