// Encapsula la suscripción en tiempo real y las operaciones CRUD de gastos en Firestore.
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
// Instancia compartida de Firestore configurada en el módulo firebase.
import { db } from './firebase';
// Helper para convertir marcas de tiempo de Firestore o fechas a un formato normalizado.
import { normalizeCreatedAt } from '../utils/date';

// Devuelve la referencia a la subcolección "expenses" del usuario indicado (users/{userId}/expenses).
function expensesCollection(userId) {
  return collection(db, 'users', userId, 'expenses');
}

// Suscribe a los cambios en tiempo real de los gastos del usuario ordenados del más reciente al más antiguo.
export function subscribeToExpenses(userId, onExpenses, onError) {
  // Construye la consulta ordenada descendentemente por fecha de creación.
  const expensesQuery = query(
    expensesCollection(userId),
    orderBy('createdAt', 'desc')
  );

  // Abre el listener en tiempo real y devuelve su función unsubscribe.
  return onSnapshot(
    expensesQuery,
    (snapshot) => {
      // Transforma cada documento del snapshot en un objeto plano listo para la UI.
      const expenses = snapshot.docs.map((document) => {
        // Estima timestamps pendientes de servidor para que el ítem aparezca al instante en la lista.
        const data = document.data({ serverTimestamps: 'estimate' });
        return {
          id: document.id,
          ...data,
          createdAt: normalizeCreatedAt(data.createdAt),
          // Indica si este documento tiene escrituras locales aún no confirmadas por el servidor.
          hasPendingWrites: document.metadata.hasPendingWrites,
        };
      });

      // Entrega el arreglo actualizado de gastos al callback de la vista/hook.
      onExpenses(expenses);
    },
    // Propaga errores de lectura o permisos al manejador externo.
    onError
  );
}

// Genera un ID único de documento dentro de la subcolección de gastos del usuario sin escribir aún en Firestore.
export function createExpenseId(userId) {
  return doc(expensesCollection(userId)).id;
}

// Crea un nuevo documento de gasto con un ID pregenerado y asigna la fecha de servidor automática.
export function createExpenseDocument(userId, expenseId, expenseData) {
  const writePromise = setDoc(
    doc(expensesCollection(userId), expenseId),
    {
      ...expenseData,
      // Sobrescribe o establece createdAt con la marca de tiempo del servidor de Firestore.
      createdAt: serverTimestamp(),
    }
  );

  return writePromise;
}

// Actualiza los campos indicados de un gasto existente del usuario.
export function updateExpenseDocument(userId, expenseId, expenseData) {
  return updateDoc(
    doc(expensesCollection(userId), expenseId),
    expenseData
  );
}

// Elimina definitivamente el documento de un gasto del usuario.
export function deleteExpenseDocument(userId, expenseId) {
  return deleteDoc(doc(expensesCollection(userId), expenseId));
}