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
import { db, ensureAnonymousUser } from '../services/firebase';
import { uploadReceipt } from '../services/cloudinary';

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

  // Resuelve receiptUrl: sube a Cloudinary si hay URI local nueva; si no, conserva la existente o null
  const resolveReceiptUrl = async ({ receiptLocalUri, existingReceiptUrl = null }) => {
    if (receiptLocalUri) {
      // Se espera a Cloudinary antes de escribir en Firestore porque requiere conexión
      return await uploadReceipt(receiptLocalUri);
    }
    return existingReceiptUrl ?? null;
  };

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

  // Alta en Firestore: espera subida a Cloudinary si hay comprobante y guarda receiptUrl
  const addExpense = async (data) => {
    const { receiptLocalUri, ...rest } = data;

    try {
      const receiptUrl = await resolveReceiptUrl({
        receiptLocalUri,
        existingReceiptUrl: null,
      });

      const newExpense = {
        title: typeof rest.title === 'string' ? rest.title.trim() : '',
        amount: Number(rest.amount),
        category: rest.category ?? '',
        notes: typeof rest.notes === 'string' ? rest.notes.trim() : '',
        receiptUrl,
        createdAt: serverTimestamp(),
      };

      const colRef = await getExpensesCollection();
      return await addDoc(colRef, newExpense);
    } catch (error) {
      console.error('Error al subir el comprobante o guardar el gasto en Firestore:', error);
      throw error; // Propaga el error para que la UI ofrezca reintentar o guardar sin comprobante
    }
  };

  // Edición en Firestore con updateDoc(): no pisa createdAt original
  const updateExpense = async (id, data, existingReceiptUrl = null) => {
    const { receiptLocalUri, ...rest } = data;

    try {
      const receiptUrl = await resolveReceiptUrl({
        receiptLocalUri,
        existingReceiptUrl,
      });

      const updatedExpense = {
        title: typeof rest.title === 'string' ? rest.title.trim() : '',
        amount: Number(rest.amount),
        category: rest.category ?? '',
        notes: typeof rest.notes === 'string' ? rest.notes.trim() : '',
        receiptUrl,
      };

      const colRef = await getExpensesCollection();
      await updateDoc(doc(colRef, id), updatedExpense);
    } catch (error) {
      console.error('Error al subir el comprobante o actualizar el gasto en Firestore:', error);
      throw error; // Propaga el error para que la UI ofrezca reintentar o guardar sin comprobante
    }
  };

  // Baja en Firestore por ID de documento; onSnapshot actualiza al instante
  const removeExpense = async (id) => {
    try {
      const colRef = await getExpensesCollection();
      await deleteDoc(doc(colRef, id));
    } catch (error) {
      console.error('Error al eliminar el gasto en Firestore:', error);
      throw error;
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