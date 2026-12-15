import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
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

// ---------------------------------------------------------------------------
// Configuracion del contexto
// ---------------------------------------------------------------------------

const ExpensesContext = createContext(null);

// Convierte Timestamp de Firestore, fechas y otros formatos a una fecha ISO.
function normalizeCreatedAt(value) {
  if (!value) return new Date().toISOString();

  if (typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }

  if (typeof value === 'object' && typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000).toISOString();
  }

  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();
}

function withTimeout(promise, ms = 3500) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Timeout de red')), ms)
    ),
  ]);
}

// ---------------------------------------------------------------------------
// Provider y estado compartido
// ---------------------------------------------------------------------------

export function ExpensesProvider({ children }) {
  const [expenses, setExpenses] = useState([]);
  const [queuedReceiptExpenses, setQueuedReceiptExpenses] = useState([]);
  const [userId, setUserId] = useState(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState(null);

  // Las referencias permiten leer el estado actual dentro de callbacks asincronos.
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const expensesRef = useRef(expenses);
  expensesRef.current = expenses;

  // -------------------------------------------------------------------------
  // Cola local y comprobantes pendientes
  // -------------------------------------------------------------------------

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

      // Los gastos ya confirmados por Firestore reemplazan a la copia offline.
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

  // Decide si puede subir el comprobante o si debe quedar pendiente.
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
        Boolean(netState.isConnected) &&
        netState.isInternetReachable !== false;

      if (!hasInternet) {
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
  };

  // -------------------------------------------------------------------------
  // Usuario, autenticacion y suscripcion a Firestore
  // -------------------------------------------------------------------------

  useEffect(() => { 
    // Banderas para evitar ejecutar lógica si el componente ya se desmontó,
    // duplicar la suscripción a Firestore o iniciar auth dos veces a la vez.
    let isCancelled = false;
    let unsubscribeSnapshot = null;
    let isInitializing = false;

    const subscribeToExpenses = (uid) => {
      // Si el efecto se canceló o ya existe un listener activo, no hace nada.
      if (isCancelled || unsubscribeSnapshot) return;

      // Guarda el uid del usuario actual en estado y en ref.
      setUserId(uid);
      userIdRef.current = uid;

      // Apunta a la subcolección de gastos privada de ese usuario: users/{uid}/expenses
      const expensesCollection = collection(
        db,
        'users',
        uid,
        'expenses'
      );
      // Ordena los gastos del más reciente al más antiguo por createdAt.
      const expensesQuery = query(
        expensesCollection,
        orderBy('createdAt', 'desc')
      );

      // Abre una escucha en tiempo real: se ejecuta al inicio y cada vez que cambia algún doc.
      unsubscribeSnapshot = onSnapshot(
        expensesQuery,
        (snapshot) => {
          // Transforma cada documento de Firestore en un objeto limpio para la UI.
          const items = snapshot.docs.map((document) => {
            // Usa fecha estimada si el servidor aún no confirmó serverTimestamp().
            const data = document.data({ serverTimestamps: 'estimate' });

            return {
              id: document.id,
              ...data,
              // Normaliza createdAt para que siempre tenga un formato consistente (Date/timestamp).
              createdAt: normalizeCreatedAt(data.createdAt),
              // Marca si el cambio todavía está pendiente de confirmarse en el servidor.
              hasPendingWrites: document.metadata.hasPendingWrites,
            };
          });

          // Actualiza el estado global que luego consumen pantallas como HomeScreen.
          setExpenses(items);

          // Elimina de la cola temporal los gastos que ya figuran confirmados en el snapshot.
          const itemIds = new Set(items.map((item) => item.id));
          setQueuedReceiptExpenses((previous) =>
            previous.filter((item) => !itemIds.has(item.id))
          );

          // Indica que la carga inicial ya terminó.
          setIsLoaded(true);
        },
        (error) => {
          // Si falla la lectura (por permisos o red), registra el error y libera isLoaded.
          console.error('Error al escuchar gastos en Firestore:', error);
          setIsLoaded(true);
        }
      );
    };

    const initializeAuthAndExpenses = async () => {
      // Evita ejecuciones paralelas o si ya se suscribió o desmontó.
      if (isCancelled || isInitializing || unsubscribeSnapshot) return;

      isInitializing = true;

      try {
        // Reutiliza el usuario actual o inicia sesión anónima con un límite de 2.5 segundos.
        const user =
          auth.currentUser ||
          (await withTimeout(ensureAnonymousUser(), 2500));

        // Si se obtuvo un uid válido, inicia la suscripción a Firestore.
        if (user?.uid) {
          subscribeToExpenses(user.uid);
        }
      } catch (error) {
        console.error('Error al iniciar sesion anonima:', error);
        if (!isCancelled) setIsLoaded(true);
      } finally {
        // Libera el bloqueo de inicialización haya ido bien o mal.
        isInitializing = false;
      }
    };

    // Intenta autenticar y suscribirse apenas se monta el componente.
    initializeAuthAndExpenses();

    // Escucha cambios de red: si recupera conexión y antes falló el auth, reintenta.
    const unsubscribeNetwork = NetInfo.addEventListener((state) => {
      const hasInternet =
        Boolean(state.isConnected) &&
        state.isInternetReachable !== false;

      if (hasInternet) {
        initializeAuthAndExpenses();
      }
    });

    // Limpieza al desmontar el componente: corta listeners y marca como cancelado.
    return () => {
      isCancelled = true;
      unsubscribeNetwork();

      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
      }
    };
  }, []);

  // Reintenta la cola al montar, al recuperar internet y al volver a la app.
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

        const netState =
          await withTimeout(NetInfo.fetch(), 2000).catch(() => null);
        const hasInternet =
          Boolean(netState?.isConnected) &&
          netState?.isInternetReachable !== false;

        if (!hasInternet) return;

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

    const unsubscribeNetInfo = NetInfo.addEventListener((state) => {
      const hasInternet =
        Boolean(state.isConnected) &&
        state.isInternetReachable !== false;

      if (hasInternet) {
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

      if (retryTimer) {
        clearTimeout(retryTimer);
      }

      unsubscribeNetInfo();
      appStateSubscription.remove();
    };
  }, [refreshQueueCount, syncPendingReceipts]);

  // -------------------------------------------------------------------------
  // Usuario y referencia a la coleccion
  // -------------------------------------------------------------------------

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
      // Sin conexion o autenticacion demorada: usa el usuario local offline.
    }

    const fallbackUid = 'offline-local-user';

    return {
      uid: fallbackUid,
      colRef: collection(db, 'users', fallbackUid, 'expenses'),
    };
  };

  // -------------------------------------------------------------------------
  // Operaciones CRUD
  // -------------------------------------------------------------------------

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
          ? await persistReceiptFile(
              pendingReceiptLocalUri,
              docRef.id
            )
          : null;

      const newExpense = {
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

      const netState =
        await withTimeout(NetInfo.fetch(), 2000).catch(() => null);
      const isOnline =
        Boolean(netState?.isConnected) &&
        netState?.isInternetReachable !== false;

      if (isOnline) {
        try {
          await withTimeout(savePromise, 3500);
        } catch (error) {
          const latestNetState =
            await withTimeout(NetInfo.fetch(), 2000).catch(() => null);
          const isStillOnline =
            Boolean(latestNetState?.isConnected) &&
            latestNetState?.isInternetReachable !== false;

          if (isStillOnline && error?.message !== 'Timeout de red') {
            throw error;
          }
        }

        if (queuedForLater) {
          syncPendingReceipts().catch((error) => {
            console.error(
              'Error al reintentar comprobantes pendientes:',
              error
            );
          });
        }
      }

      return { id: docRef.id, queuedForLater };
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
        receiptUploadStatus: queuedForLater
          ? 'pending_upload'
          : 'uploaded',
        ...(voiceNoteUri !== undefined
          ? { voiceNoteUri: voiceNoteUri ?? null }
          : {}),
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
        const netState =
          await withTimeout(NetInfo.fetch(), 2000).catch(() => null);
        const isOnline =
          Boolean(netState?.isConnected) &&
          netState?.isInternetReachable !== false;

        if (isOnline) {
          try {
            await withTimeout(updatePromise, 3500);
          } catch (error) {
            const latestNetState =
              await withTimeout(NetInfo.fetch(), 2000).catch(() => null);
            const isStillOnline =
              Boolean(latestNetState?.isConnected) &&
              latestNetState?.isInternetReachable !== false;

            if (isStillOnline && error?.message !== 'Timeout de red') {
              throw error;
            }
          }

          syncPendingReceipts().catch((error) => {
            console.error(
              'Error al reintentar comprobantes pendientes:',
              error
            );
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

  // -------------------------------------------------------------------------
  // Datos visibles y valor expuesto por el contexto
  // -------------------------------------------------------------------------

  const visibleExpenses = [
    ...expenses,
    ...queuedReceiptExpenses.filter(
      (queuedExpense) =>
        !expenses.some((expense) => expense.id === queuedExpense.id)
    ),
  ].sort(
    (first, second) =>
      new Date(second.createdAt).getTime() -
      new Date(first.createdAt).getTime()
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

// ---------------------------------------------------------------------------
// Hook de acceso
// ---------------------------------------------------------------------------

export function useExpenses() {
  const context = useContext(ExpensesContext);

  if (!context) {
    throw new Error(
      'useExpenses debe usarse dentro de ExpensesProvider.'
    );
  }

  return context;
}
