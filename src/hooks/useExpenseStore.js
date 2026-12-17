// Coordina autenticación, datos de gastos y sincronización para el context.
import { useEffect, useState } from 'react';
// Funciones para encolar o quitar comprobantes pendientes de subida offline.
import {
  enqueuePendingReceipt,
  removePendingReceipt,
} from '../services/receiptUploadQueue';
// Operaciones CRUD y suscripción en tiempo real sobre la colección de gastos en Firestore.
import {
  createExpenseId,
  createExpenseDocument,
  deleteExpenseDocument,
  subscribeToExpenses,
  updateExpenseDocument,
} from '../services/expenseService';
// Utilidad para limitar el tiempo de espera de promesas de red.
import { withTimeout } from '../utils/async';
// Verifica si existe conectividad a internet disponible.
import { isInternetAvailable } from '../utils/network';
// Hooks de autenticación y sincronización de comprobantes.
import { useAuth } from './useAuth';
import { useReceiptSync } from './useReceiptSync';

// Hook principal que centraliza el estado de gastos y las acciones de crear, editar, borrar y sincronizar.
export function useExpenseStore() {
  // Obtiene el UID activo, el estado de carga inicial de auth y el helper para asegurar sesión.
  const { userId, isLoaded: isAuthLoaded, ensureUser } = useAuth();
  // Lista de gastos recibidos desde Firestore.
  const [expenses, setExpenses] = useState([]);
  // Indica si ya terminó la carga inicial de gastos o autenticación.
  const [isLoaded, setIsLoaded] = useState(false);

  // Coordina resolución de recibos, cola offline y sincronización de pendientes.
  const receiptSync = useReceiptSync(userId, expenses);

  // Suscribe en tiempo real a los gastos del usuario cuando hay userId disponible.
  useEffect(() => {
    // Si aún no hay usuario autenticado, limpia la lista y refleja el estado de carga de auth.
    if (!userId) {
      setExpenses([]);
      setIsLoaded(isAuthLoaded);
      return undefined;
    }

    setIsLoaded(false);

    // Abre el listener de Firestore y devuelve su función de limpieza al desmontar o cambiar userId.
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

  // Devuelve el UID actual o intenta obtener/crear sesión; cae en ID offline si no hay sesión aún.
  const getCurrentUserId = async () => {
    if (userId) return userId;

    try {
      return (await ensureUser()) || 'offline-local-user';
    } catch {
      return 'offline-local-user';
    }
  };
 
  // Agrega un nuevo gasto a Firestore y maneja la subida de comprobantes pendientes si es necesario. 
  const addExpense = async (data) => {
    // 1. Extrae las rutas de archivos adjuntos (foto y audio) separándolas del resto de los campos
    const { receiptLocalUri, voiceNoteUri, ...rest } = data;

    try {
      // 2. Resuelve el estado del comprobante según haya conexión o modo offline
      const { receiptUrl, pendingReceiptLocalUri, queuedForLater } =
        await receiptSync.resolveReceiptWithOfflineFallback({
          receiptLocalUri,
        });

      // 3. Obtiene el ID del usuario actual y genera un ID único para el gasto
      const currentUserId = await getCurrentUserId();
      const id = createExpenseId(currentUserId);

      // 4. Si el comprobante quedó pendiente para subir después, lo guarda en almacenamiento local persistente
      const queuedReceiptUri =
        queuedForLater && pendingReceiptLocalUri
          ? await receiptSync.persistReceiptFile(
              pendingReceiptLocalUri,
              id
            )
          : null;

      // 5. Normaliza y arma el objeto final que se va a guardar en Firestore
      const expenseData = {
        title: typeof rest.title === 'string' ? rest.title.trim() : '',
        amount: Number(rest.amount),
        category: rest.category ?? '',
        notes: typeof rest.notes === 'string' ? rest.notes.trim() : '',
        receiptUrl,
        pendingReceiptLocalUri: queuedReceiptUri, \
        receiptUploadStatus: queuedForLater // si quedó pendiente, marca como 'pending_upload'; si no, 'uploaded'
          ? 'pending_upload'
          : 'uploaded',
        voiceNoteUri: voiceNoteUri ?? null,
      };

      // 6. Dispara la escritura en Firestore y captura errores tardíos para evitar unhandled rejections
      const writePromise = createExpenseDocument(
        currentUserId,
        id,
        expenseData
      );
      writePromise.catch((error) => {
        console.error('Error al guardar el gasto en Firestore:', error);
      });

      // 7. Si hay un comprobante persistido localmente, lo agrega a la cola de pendientes y actualiza el contador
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

      // 8. Si hay internet, espera hasta 3.5s la escritura y reintenta subir comprobantes pendientes en segundo plano
      if (await isInternetAvailable()) {
        try {
          await withTimeout(writePromise, 3500);
        } catch (error) {
          const isStillOnline = await isInternetAvailable(); //
          // Solo relanza el error si sigue habiendo conexión y no fue simplemente un timeout de red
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

      // 9. Retorna el ID creado y si el comprobante quedó en cola
      return { id, queuedForLater };
    } catch (error) {
      // 10. Registra y propaga cualquier error inesperado en el flujo
      console.error('Error al guardar el gasto en Firestore:', error);
      throw error;
    }
  };

  const updateExpense = async (
    id,
    data,
    existingReceiptUrl = null
  ) => {
    // 1. Separa los archivos adjuntos (recibo y nota de voz) del resto de los campos editados
    const { receiptLocalUri, voiceNoteUri, ...rest } = data;

    try {
      // 2. Resuelve el comprobante considerando si hay una foto nueva, si se conserva la anterior o si va a cola offline
      const { receiptUrl, pendingReceiptLocalUri, queuedForLater } =
        await receiptSync.resolveReceiptWithOfflineFallback({
          receiptLocalUri,
          existingReceiptUrl,
        });

      // 3. Obtiene el ID del usuario actual y, si el recibo quedó en cola, lo copia a almacenamiento persistente con el ID del gasto
      const currentUserId = await getCurrentUserId();
      const queuedReceiptUri =
        queuedForLater && pendingReceiptLocalUri
          ? await receiptSync.persistReceiptFile(
              pendingReceiptLocalUri,
              id
            )
          : null;

      // 4. Normaliza los datos del gasto; solo incluye voiceNoteUri si vino definido en data para no pisarlo sin querer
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

      // 5. Dispara la actualización en Firestore y adjunta un catch preventivo para evitar unhandled rejections
      const updatePromise = updateExpenseDocument(
        currentUserId,
        id,
        updatedExpense
      );
      updatePromise.catch((error) => {
        console.error('Error al actualizar el gasto en Firestore:', error);
      });

      // 6. Si hay recibo en cola, lo registra como pendiente; si no, espera el update y limpia cualquier pendiente previo de este ID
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

      // 7. Si quedó un recibo en cola y hay internet, espera hasta 3.5s el update y lanza la sincronización en segundo plano
      if (queuedReceiptUri && (await isInternetAvailable())) {
        try {
          await withTimeout(updatePromise, 3500);
        } catch (error) {
          const isStillOnline = await isInternetAvailable();
          // Solo relanza el error si sigue habiendo conexión y no fue simplemente un timeout de red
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

      // 8. Refresca el contador de la cola de pendientes y devuelve el resultado de la operación
      await receiptSync.refreshQueueCount();
      return { id, queuedForLater };
    } catch (error) {
      // 9. Registra y propaga cualquier error inesperado durante la actualización
      console.error('Error al actualizar el gasto en Firestore:', error);
      throw error;
    }
  };

  // Elimina un gasto de Firestore y de la cola pendiente, actualizando estado local y contador.
  const removeExpense = async (id) => {
    try {
      const currentUserId = await getCurrentUserId();
      // Borra el documento remoto y limpia cualquier comprobante pendiente asociado al ID.
      await deleteExpenseDocument(currentUserId, id);
      await removePendingReceipt(id);

      // Quita el gasto del estado local y refresca el contador de pendientes.
      setExpenses((previous) =>
        previous.filter((expense) => expense.id !== id)
      );
      await receiptSync.refreshQueueCount();
    } catch (error) {
      console.error('Error al eliminar el gasto en Firestore:', error);
      throw error;
    }
  };

  // Combina gastos de Firestore con ítems encolados offline (sin duplicar IDs) y ordena por fecha descendente.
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

  // Expone la lista combinada, estados de carga/sincronización y acciones CRUD.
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
};