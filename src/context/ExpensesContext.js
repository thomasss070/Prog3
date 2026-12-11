import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db, ensureAnonymousUser } from '../services/firebase';
import { uploadReceipt } from '../services/cloudinary';
import { persistReceiptFile } from '../services/receiptFileStorage';
import {
  enqueuePendingReceipt,
  flushReceiptUploadQueue,
  getPendingReceiptQueue,
  removePendingReceipt,
} from '../services/receiptUploadQueue';

const ExpensesContext = createContext(null);

function withTimeout(promise, ms = 3500) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Timeout de red')), ms)
    ),
  ]);
}

// Convierte Timestamp de Firestore (o cualquier formato previo) a string ISO válido
function normalizeCreatedAt(value) {
  if (!value) return new Date().toISOString();

  // Timestamp nativo de Firestore
  if (typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }

  // Objeto plano con segundos (por ejemplo, estimación pendiente o serialización)
  if (typeof value === 'object' && typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000).toISOString();
  }

  // String ISO, Date o número
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();
}

export function ExpensesProvider({ children }) {
  // Estado de gastos sincronizado desde Firestore, uid actual y bandera de primera carga
  const [expenses, setExpenses] = useState([]);
  const [queuedReceiptExpenses, setQueuedReceiptExpenses] = useState([]);
  const [userId, setUserId] = useState(null);
  const [isLoaded, setIsLoaded] = useState(false);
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
    const activeUid = userIdRef.current || auth.currentUser?.uid || null;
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

  // Resuelve comprobante: si hay conexión intenta subir a Cloudinary; si no hay o falla/tarda, lo deja pendiente
  const resolveReceiptWithOfflineFallback = async ({
    receiptLocalUri,
    existingReceiptUrl = null,
  }) => {
    if (!receiptLocalUri) {
      return {
        receiptUrl: existingReceiptUrl ?? null,
        pendingReceiptLocalUri: null,
        queuedForLater: false,
      };
    }

    try {
      const netState = await withTimeout(NetInfo.fetch(), 2000);
      const hasInternet =
        Boolean(netState.isConnected) && netState.isInternetReachable !== false;

      if (!hasInternet) {
        return {
          receiptUrl: null,
          pendingReceiptLocalUri: receiptLocalUri,
          queuedForLater: true,
        };
      }

      const uploadedUrl = await withTimeout(uploadReceipt(receiptLocalUri), 4500);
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
  };

  // Autenticación anónima + suscripción en tiempo real a users/{uid}/expenses
  useEffect(() => {
    let isCancelled = false;
    let unsubscribeSnapshot = null;
    let isInitializing = false;

    const subscribeToExpenses = (uid) => {
      if (isCancelled || unsubscribeSnapshot) return;

      setUserId(uid);
      userIdRef.current = uid;

      const expensesRef = collection(db, 'users', uid, 'expenses');
      const q = query(expensesRef, orderBy('createdAt', 'desc'));

      unsubscribeSnapshot = onSnapshot(
        q,
        (snapshot) => {
          const items = snapshot.docs.map((document) => {
            const data = document.data({ serverTimestamps: 'estimate' });
            return {
              id: document.id,
              ...data,
              createdAt: normalizeCreatedAt(data.createdAt),
              hasPendingWrites: document.metadata.hasPendingWrites,
            };
          });

          setExpenses(items);
          const itemIds = new Set(items.map((item) => item.id));
          setQueuedReceiptExpenses((previous) =>
            previous.filter((item) => !itemIds.has(item.id))
          );
          setIsLoaded(true);
        },
        (error) => {
          console.error('Error al escuchar gastos en Firestore:', error);
          setIsLoaded(true);
        }
      );
    };

    const initializeAuthAndExpenses = async () => {
      if (isCancelled || isInitializing || unsubscribeSnapshot) return;
      isInitializing = true;

      try {
        const user =
          auth.currentUser || (await withTimeout(ensureAnonymousUser(), 2500));
        if (user?.uid) {
          subscribeToExpenses(user.uid);
        }
      } catch (error) {
        console.error('Error al iniciar sesión anónima:', error);
        if (!isCancelled) setIsLoaded(true);
      } finally {
        isInitializing = false;
      }
    };

    initializeAuthAndExpenses();

    const unsubscribeNetwork = NetInfo.addEventListener((state) => {
      const hasInternet =
        Boolean(state.isConnected) && state.isInternetReachable !== false;
      if (hasInternet) {
        initializeAuthAndExpenses();
      }
    });

    return () => {
      isCancelled = true;
      unsubscribeNetwork();
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
      }
    };
  }, []);

  // Reintenta subir comprobantes pendientes al montar, al volver internet y al activar la app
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

        const netState = await withTimeout(NetInfo.fetch(), 2000).catch(() => null);
        const hasInternet =
          Boolean(netState?.isConnected) && netState?.isInternetReachable !== false;
        if (!hasInternet) return;

        const res = await syncPendingReceipts();
        if (res && res.remaining > 0) {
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

    const unsubscribeNetInfo = NetInfo.addEventListener((state) => {
      const hasInternet =
        Boolean(state.isConnected) && state.isInternetReachable !== false;
      if (hasInternet) {
        triggerSyncWithRetry();
      }
    });

    const appStateSubscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        triggerSyncWithRetry();
      }
    });

    return () => {
      isActive = false;
      if (retryTimer) {
        clearTimeout(retryTimer);
      }
      unsubscribeNetInfo();
      appStateSubscription.remove();
    };
  }, [refreshQueueCount, syncPendingReceipts]);

  // Helper para obtener uid y colección del usuario actual (asegurando uid si aún no cargó)
  const getUserAndCollection = async () => {
    const currentUid = userIdRef.current || auth.currentUser?.uid;
    if (currentUid) {
      if (!userIdRef.current) {
        setUserId(currentUid);
        userIdRef.current = currentUid;
      }
      return {
        uid: currentUid,
        colRef: collection(db, 'users', currentUid, 'expenses'),
      };
    }

    try {
      const user = await withTimeout(ensureAnonymousUser(), 2500);
      if (user?.uid) {
        setUserId(user.uid);
        userIdRef.current = user.uid;
        return {
          uid: user.uid,
          colRef: collection(db, 'users', user.uid, 'expenses'),
        };
      }
    } catch {
      // Sin conexión o auth demorada
    }

    const fallbackUid = 'offline-local-user';
    return {
      uid: fallbackUid,
      colRef: collection(db, 'users', fallbackUid, 'expenses'),
    };
  };

  // Alta en Firestore: sube a Cloudinary si hay conexión; si no, guarda con comprobante pendiente y encola
  const addExpense = async (data) => {
    const { receiptLocalUri, voiceNoteUri, ...rest } = data;

    try {
      const { receiptUrl, pendingReceiptLocalUri, queuedForLater } =
        await resolveReceiptWithOfflineFallback({
          receiptLocalUri,
          existingReceiptUrl: null,
        });

      const { uid, colRef } = await getUserAndCollection();
      const docRef = doc(colRef);
      const queuedReceiptUri =
        queuedForLater && pendingReceiptLocalUri
          ? await persistReceiptFile(pendingReceiptLocalUri, docRef.id)
          : null;

      const newExpense = {
        title: typeof rest.title === 'string' ? rest.title.trim() : '',
        amount: Number(rest.amount),
        category: rest.category ?? '',
        notes: typeof rest.notes === 'string' ? rest.notes.trim() : '',
        receiptUrl,
        pendingReceiptLocalUri: queuedReceiptUri,
        receiptUploadStatus: queuedForLater ? 'pending_upload' : 'uploaded',
        voiceNoteUri: voiceNoteUri ?? null,
        createdAt: serverTimestamp(),
      };

      const savePromise = setDoc(docRef, newExpense);
      savePromise.catch((error) => {
        console.error('Error al guardar el gasto en Firestore:', error);
      });

      if (queuedReceiptUri) {
        await enqueuePendingReceipt({
          userId: uid,
          expenseId: docRef.id,
          localUri: queuedReceiptUri,
          expenseData: {
            ...newExpense,
            createdAt: new Date().toISOString(),
          },
        });
        await refreshQueueCount();
      }

      const netState = await withTimeout(NetInfo.fetch(), 2000).catch(() => null);
      const isOnline =
        Boolean(netState?.isConnected) && netState?.isInternetReachable !== false;

      if (isOnline) {
        try {
          await withTimeout(savePromise, 3500);
        } catch (error) {
          const latestNetState = await withTimeout(NetInfo.fetch(), 2000).catch(
            () => null
          );
          const isStillOnline =
            Boolean(latestNetState?.isConnected) &&
            latestNetState?.isInternetReachable !== false;

          if (isStillOnline && error?.message !== 'Timeout de red') {
            throw error;
          }
        }

        if (queuedForLater) {
          syncPendingReceipts().catch((error) => {
            console.error('Error al reintentar comprobantes pendientes:', error);
          });
        }
      }

      return { id: docRef.id, queuedForLater };
    } catch (error) {
      console.error('Error al guardar el gasto en Firestore:', error);
      throw error;
    }
  };

  // Edición en Firestore con updateDoc(): no pisa createdAt original y soporta cola offline
  const updateExpense = async (id, data, existingReceiptUrl = null) => {
    const { receiptLocalUri, voiceNoteUri, ...rest } = data;

    try {
      const { receiptUrl, pendingReceiptLocalUri, queuedForLater } =
        await resolveReceiptWithOfflineFallback({
          receiptLocalUri,
          existingReceiptUrl,
        });

      const { uid, colRef } = await getUserAndCollection();
      const expenseRef = doc(colRef, id);
      const queuedReceiptUri =
        queuedForLater && pendingReceiptLocalUri
          ? await persistReceiptFile(pendingReceiptLocalUri, id)
          : null;

      const updatedExpense = {
        title: typeof rest.title === 'string' ? rest.title.trim() : '',
        amount: Number(rest.amount),
        category: rest.category ?? '',
        notes: typeof rest.notes === 'string' ? rest.notes.trim() : '',
        receiptUrl,
        pendingReceiptLocalUri: queuedReceiptUri,
        receiptUploadStatus: queuedForLater ? 'pending_upload' : 'uploaded',
        ...(voiceNoteUri !== undefined ? { voiceNoteUri: voiceNoteUri ?? null } : {}),
      };

      const updatePromise = updateDoc(expenseRef, updatedExpense);
      updatePromise.catch((error) => {
        console.error('Error al actualizar el gasto en Firestore:', error);
      });

      if (queuedReceiptUri) {
        await enqueuePendingReceipt({
          userId: uid,
          expenseId: id,
          localUri: queuedReceiptUri,
          expenseData: updatedExpense,
        });
      } else {
        await updatePromise;
        await removePendingReceipt(id);
      }

      if (queuedReceiptUri) {
        const netState = await withTimeout(NetInfo.fetch(), 2000).catch(
          () => null
        );
        const isOnline =
          Boolean(netState?.isConnected) &&
          netState?.isInternetReachable !== false;

        if (isOnline) {
          try {
            await withTimeout(updatePromise, 3500);
          } catch (error) {
            const latestNetState = await withTimeout(NetInfo.fetch(), 2000).catch(
              () => null
            );
            const isStillOnline =
              Boolean(latestNetState?.isConnected) &&
              latestNetState?.isInternetReachable !== false;
            if (isStillOnline && error?.message !== 'Timeout de red') {
              throw error;
            }
          }

          syncPendingReceipts().catch((error) => {
            console.error('Error al reintentar comprobantes pendientes:', error);
          });
        }
      }

      await refreshQueueCount();
      return { id, queuedForLater };
    } catch (error) {
      console.error('Error al actualizar el gasto en Firestore:', error);
      throw error;
    }
  };

  // Baja en Firestore por ID de documento; limpia también la cola si estaba pendiente
  const removeExpense = async (id) => {
    try {
      const { colRef } = await getUserAndCollection();
      await deleteDoc(doc(colRef, id));
      await removePendingReceipt(id);
      setQueuedReceiptExpenses((previous) =>
        previous.filter((expense) => expense.id !== id)
      );
      await refreshQueueCount();
    } catch (error) {
      console.error('Error al eliminar el gasto en Firestore:', error);
      throw error;
    }
  };

  const visibleExpenses = [
    ...expenses,
    ...queuedReceiptExpenses.filter(
      (queuedExpense) => !expenses.some((expense) => expense.id === queuedExpense.id)
    ),
  ].sort(
    (first, second) =>
      new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime()
  );

  return (
    <ExpensesContext.Provider
      value={{
        expenses: visibleExpenses,
        isLoaded,
        pendingQueueCount,
        isSyncingQueue,
        lastSyncResult,
        syncPendingReceipts,
        addExpense,
        updateExpense,
        removeExpense,
      }}
    >
      {children}
    </ExpensesContext.Provider>
  );
}

export function useExpenses() {
  const context = useContext(ExpensesContext);
  if (!context) {
    throw new Error('useExpenses debe usarse dentro de ExpensesProvider.');
  }
  return context;
}