// Encapsula la suscripción y las operaciones CRUD de gastos en Firestore.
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
import { db } from './firebase';
import { normalizeCreatedAt } from '../utils/date';

function expensesCollection(userId) {
  return collection(db, 'users', userId, 'expenses');
}

export function subscribeToExpenses(userId, onExpenses, onError) {
  const expensesQuery = query(
    expensesCollection(userId),
    orderBy('createdAt', 'desc')
  );

  return onSnapshot(
    expensesQuery,
    (snapshot) => {
      const expenses = snapshot.docs.map((document) => {
        const data = document.data({ serverTimestamps: 'estimate' });
        return {
          id: document.id,
          ...data,
          createdAt: normalizeCreatedAt(data.createdAt),
          hasPendingWrites: document.metadata.hasPendingWrites,
        };
      });

      onExpenses(expenses);
    },
    onError
  );
}

export function createExpenseId(userId) {
  return doc(expensesCollection(userId)).id;
}

export function createExpenseDocument(userId, expenseId, expenseData) {
  const writePromise = setDoc(
    doc(expensesCollection(userId), expenseId),
    {
      ...expenseData,
      createdAt: serverTimestamp(),
    }
  );

  return writePromise;
}

export function updateExpenseDocument(userId, expenseId, expenseData) {
  return updateDoc(
    doc(expensesCollection(userId), expenseId),
    expenseData
  );
}

export function deleteExpenseDocument(userId, expenseId) {
  return deleteDoc(doc(expensesCollection(userId), expenseId));
}
