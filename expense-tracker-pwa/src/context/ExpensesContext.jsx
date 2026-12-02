import { createContext, useContext, useEffect, useState } from 'react';
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import { getFirestore } from 'firebase/firestore';
import { db, ensureAnonymousUser } from '../services/firebase';

const ExpensesContext = createContext(null);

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
  const [userId, setUserId] = useState(null);
  const [isLoaded, setIsLoaded] = useState(false);

  // Autenticación anónima + suscripción en tiempo real a users/{uid}/expenses
  useEffect(() => {
    let isCancelled = false;
    let unsubscribeSnapshot = null;

    ensureAnonymousUser()
      .then((user) => {
        if (isCancelled || !user?.uid) return;

        setUserId(user.uid);

        const expensesRef = collection(db, 'users', user.uid, 'expenses');
        const q = query(expensesRef, orderBy('createdAt', 'desc'));

        unsubscribeSnapshot = onSnapshot(
          q,
          (snapshot) => {
            const items = snapshot.docs.map((document) => {
              // estimate evita que createdAt sea null mientras la escritura está pendiente offline
              const data = document.data({ serverTimestamps: 'estimate' });
              return {
                id: document.id,
                ...data,
                createdAt: normalizeCreatedAt(data.createdAt),
                hasPendingWrites: document.metadata.hasPendingWrites,
              };
            });

            setExpenses(items);
            setIsLoaded(true);
          },
          (error) => {
            console.error('Error al escuchar gastos en Firestore:', error);
            setIsLoaded(true);
          }
        );
      })
      .catch((error) => {
        console.error('Error al iniciar sesión anónima:', error);
        if (!isCancelled) {
          setIsLoaded(true);
        }
      });

    return () => {
      isCancelled = true;
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
      }
    };
  }, []);

  // Helper para obtener la colección del usuario actual (asegurando uid si aún no cargó)
  const getExpensesCollection = async () => {
    if (userId) {
      return collection(db, 'users', userId, 'expenses');
    }
    const user = await ensureAnonymousUser();
    setUserId(user.uid);
    return collection(db, 'users', user.uid, 'expenses');
  };

  // Alta en Firestore: no bloquea con await para que el modal cierre al instante (Optimistic UI)
  const addExpense = (data) => {
    const newExpense = {
      title: typeof data.title === 'string' ? data.title.trim() : '',
      amount: Number(data.amount),
      category: data.category ?? '',
      notes: typeof data.notes === 'string' ? data.notes.trim() : '',
      createdAt: serverTimestamp(),
    };

    getExpensesCollection()
      .then((colRef) => addDoc(colRef, newExpense))
      .catch((error) => {
        console.error('Error al guardar el gasto en Firestore:', error);
      });
  };

  // Edición en Firestore con updateDoc() (Optimistic UI; no pisa createdAt original)
  const updateExpense = (id, data) => {
    const updatedExpense = {
      title: typeof data.title === 'string' ? data.title.trim() : '',
      amount: Number(data.amount),
      category: data.category ?? '',
      notes: typeof data.notes === 'string' ? data.notes.trim() : '',
    };

    getExpensesCollection()
      .then((colRef) => updateDoc(doc(colRef, id), updatedExpense))
      .catch((error) => {
        console.error('Error al actualizar el gasto en Firestore:', error);
      });
  };

  // Baja en Firestore por ID de documento; onSnapshot actualiza al instante
  const removeExpense = async (id) => {
    try {
      const colRef = await getExpensesCollection();
      await deleteDoc(doc(colRef, id));
    } catch (error) {
      console.error('Error al eliminar el gasto en Firestore:', error);
    }
  };

  return (
    <ExpensesContext.Provider
      value={{ expenses, isLoaded, addExpense, updateExpense, removeExpense }}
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