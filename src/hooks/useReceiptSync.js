// Gestiona la cola local, la subida de comprobantes y sus reintentos automáticos.
import { useCallback, useEffect, useRef, useState } from 'react';
// Detecta cuando la aplicación vuelve a primer plano (active) o pasa a segundo plano.
import { AppState } from 'react-native';
// Escucha cambios en el estado de conectividad de red del dispositivo.
import NetInfo from '@react-native-community/netinfo';
// Servicio encargado de subir la imagen del comprobante a Cloudinary y devolver su URL.
import { uploadReceipt } from '../services/cloudinary';
// Funciones para leer la cola local de comprobantes pendientes y vaciarla/procesarla.
import {
  flushReceiptUploadQueue,
  getPendingReceiptQueue,
} from '../services/receiptUploadQueue';
// Copia el archivo local del recibo a una ruta persistente para evitar pérdidas temporales.
import { persistReceiptFile } from '../services/receiptFileStorage';
// Instancia de Firebase Auth para obtener el UID activo si aún no llegó por prop.
import { auth } from '../services/firebase';
// Limita el tiempo máximo de espera de una promesa.
import { withTimeout } from '../utils/async';
// Normaliza fechas/timestamps para ordenar y mostrar gastos de forma consistente.
import { normalizeCreatedAt } from '../utils/date';
// Comprueba si hay acceso real a internet.
import { isInternetAvailable } from '../utils/network';

// Hook que administra los gastos encolados offline, el estado de la cola y la sincronización con reintentos.
export function useReceiptSync(userId, expenses) {
  // Gastos creados/editados con comprobante pendiente que todavía no aparecen confirmados en `expenses`.
  const [queuedReceiptExpenses, setQueuedReceiptExpenses] = useState([]);
  // Cantidad total de comprobantes en espera de subida.
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  // Indica si se está ejecutando una sincronización de la cola en este momento.
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  // Guarda el resultado de la última sincronización junto con su marca de tiempo.
  const [lastSyncResult, setLastSyncResult] = useState(null);

  // Refs para acceder siempre al userId y a la lista de expenses más recientes dentro de callbacks asíncronos.
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const expensesRef = useRef(expenses);
  expensesRef.current = expenses;

  // Lee la cola persistida, actualiza el contador y arma la lista temporal de gastos encolados sin duplicar.
  const refreshQueueCount = useCallback(async () => {
    const queue = await getPendingReceiptQueue();
    setPendingQueueCount(queue.length);

    setQueuedReceiptExpenses((previous) => {
      // Mantiene entradas previas por ID y las actualiza con los datos actuales de la cola.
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

      // Quita de la lista temporal los gastos que ya figuran en la lista principal (`expenses`).
      for (const expense of expensesRef.current) {
        byId.delete(expense.id);
      }

      return [...byId.values()];
    });

    return queue.length;
  }, []);

  // Procesa los comprobantes pendientes en la cola y actualiza el estado de sincronización y el contador.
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
      // Refresca la cola y libera el indicador de sincronización al terminar (con éxito o error).
      await refreshQueueCount();
      setIsSyncingQueue(false);
    }
  }, [refreshQueueCount]);

  // Decide si sube el recibo ahora, conserva uno existente o lo deja en cola si no hay red / tarda demasiado.
  const resolveReceiptWithOfflineFallback = useCallback(
    async ({ receiptLocalUri, existingReceiptUrl = null }) => {
      // Si no hay archivo local nuevo, conserva la URL existente (o null).
      if (!receiptLocalUri) {
        return {
          receiptUrl: existingReceiptUrl ?? null,
          pendingReceiptLocalUri: null,
          queuedForLater: false,
        };
      }

      try {
        // Sin internet, marca el recibo para encolarlo y subirlo luego.
        if (!(await isInternetAvailable())) {
          return {
            receiptUrl: null,
            pendingReceiptLocalUri: receiptLocalUri,
            queuedForLater: true,
          };
        }

        // Intenta subir a Cloudinary con un límite de 4.5 segundos para no bloquear el guardado del gasto.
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
        // Ante timeout o fallo de red/subida, cae en modo diferido para encolar el comprobante.
        return {
          receiptUrl: null,
          pendingReceiptLocalUri: receiptLocalUri,
          queuedForLater: true,
        };
      }
    },
    []
  );

  // Dispara sincronizaciones al montar, al recuperar internet o al volver la app a primer plano, con backoff exponencial.
  useEffect(() => {
    let retryTimer = null;
    let isActive = true;
    let isSyncing = false;
    // Espera inicial de 2.5 s; se duplica tras cada reintento hasta un tope de 30 s.
    let retryDelay = 2500;

    // Programa un reintento futuro con backoff exponencial acotado a 30 segundos.
    const scheduleRetry = () => {
      if (!isActive || retryTimer) return;

      retryTimer = setTimeout(() => {
        retryTimer = null;
        triggerSyncWithRetry();
      }, retryDelay);

      retryDelay = Math.min(retryDelay * 2, 30000);
    };

    // Ejecuta una pasada de sincronización evitando solapamientos y reprogramando si quedan pendientes.
    const triggerSyncWithRetry = async () => {
      if (isSyncing) return;

      // Cancela cualquier temporizador pendiente previo antes de intentar sincronizar ya.
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }

      isSyncing = true;

      try {
        const count = await refreshQueueCount();
        // Si no hay nada en cola, reinicia el backoff y termina.
        if (count === 0) {
          retryDelay = 2500;
          return;
        }

        // Si sigue sin internet, sale y esperará al próximo evento de red/AppState o temporizador.
        if (!(await isInternetAvailable())) return;

        const result = await syncPendingReceipts();
        // Si aún quedan comprobantes sin subir, agenda el próximo reintento; si no, resetea el delay.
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

    // Intento inicial al montar el hook.
    triggerSyncWithRetry();

    // Reintenta sincronizar cuando cambia el estado de red y hay internet disponible.
    const unsubscribeNetInfo = NetInfo.addEventListener(async (state) => {
      if (await isInternetAvailable(state)) {
        triggerSyncWithRetry();
      }
    });

    // Reintenta sincronizar cuando el usuario regresa a la app ('active').
    const appStateSubscription = AppState.addEventListener(
      'change',
      (nextAppState) => {
        if (nextAppState === 'active') {
          triggerSyncWithRetry();
        }
      }
    );

    // Limpia temporizadores y suscripciones al desmontar el hook.
    return () => {
      isActive = false;
      if (retryTimer) clearTimeout(retryTimer);
      unsubscribeNetInfo();
      appStateSubscription.remove();
    };
  }, [refreshQueueCount, syncPendingReceipts]);

  // Expone los datos de la cola, estados de sincronización y helpers para el resto del store.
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