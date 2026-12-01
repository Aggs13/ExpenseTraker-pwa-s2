import { createContext, useContext, useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { CATEGORIES } from '../data/categories';
import { db } from '../services/firebase';

const ExpensesContext = createContext(null);

function normalizeReceiptUrl(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  // Nunca guardar data URLs (base64) ni blob URLs locales en Firestore.
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function ExpensesProvider({ children }) {
  const [expenses, setExpenses] = useState([]);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'expenses'), orderBy('createdAt', 'desc')); // arma la consulta a la colección

    const unsubscribe = onSnapshot( // suscripción en tiempo real. Cada vez que cambia algo en Firestore, se ejecuta automáticamente esta función.
      q,
      { includeMetadataChanges: true },
      // transforma lo que manda Firestore en el formato exacto que entienden las pantallas
      (snapshot) => {
        const items = snapshot.docs.map((snapshotDoc) => {
          const data = snapshotDoc.data({ serverTimestamps: 'estimate' });
          return {
            id: snapshotDoc.id,
            ...data,
            receiptUrl: normalizeReceiptUrl(data.receiptUrl),
            hasPendingWrites: snapshotDoc.metadata.hasPendingWrites,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : data.createdAt ?? new Date().toISOString(),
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

    return () => unsubscribe();
  }, []);

  const addExpense = (data) => {
    const title = String(data?.title ?? data?.name ?? data?.nombre ?? '').trim();
    const amount = Number(data?.amount);
    if (!title || Number.isNaN(amount) || amount <= 0) {
      return null;
    }

    const newExpense = {
      title,
      amount,
      category: data?.category ?? data?.categoria ?? CATEGORIES[0],
      notes: String(data?.notes ?? '').trim(),
      receiptUrl: normalizeReceiptUrl(data?.receiptUrl),
      createdAt: serverTimestamp(),
    };

    // No bloqueamos el formulario esperando al servidor (Optimistic UI en offline).
    addDoc(collection(db, 'expenses'), newExpense).catch((error) => {
      console.error('Error al guardar el gasto en Firestore:', error);
    });

    return newExpense;
  };

  const updateExpense = (id, data) => {
    const title = String(data?.title ?? data?.name ?? data?.nombre ?? '').trim();
    const amount = Number(data?.amount);
    if (!id || !title || Number.isNaN(amount) || amount <= 0) {
      return null;
    }

    const updates = {
      title,
      amount,
      category: data?.category ?? data?.categoria ?? CATEGORIES[0],
      notes: String(data?.notes ?? '').trim(),
      receiptUrl: normalizeReceiptUrl(data?.receiptUrl),
    };

    updateDoc(doc(db, 'expenses', String(id)), updates).catch((error) => {
      console.error('Error al actualizar el gasto en Firestore:', error);
    });

    return updates;
  };

  const removeExpense = (id) => {
    deleteDoc(doc(db, 'expenses', String(id))).catch((error) => {
      console.error('Error al eliminar el gasto en Firestore:', error);
    });
  };

  return (
    <ExpensesContext.Provider
      value={{
        expenses,
        isLoaded,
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
    throw new Error('useExpenses debe usarse dentro de un ExpensesProvider');
  }
  return context;
}

export default ExpensesContext;
