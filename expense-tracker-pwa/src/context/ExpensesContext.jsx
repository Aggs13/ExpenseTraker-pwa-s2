import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { CATEGORIES } from '../data/categories';
import { uploadReceipt } from '../services/cloudinary';
import { db } from '../services/firebase';
import {
  enqueuePendingReceipt,
  getAllPendingReceipts,
  markPendingReceiptError,
  removePendingReceipt,
  subscribeReceiptQueue,
} from '../services/receiptUploadQueue';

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
  const [rawExpenses, setRawExpenses] = useState([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [pendingReceipts, setPendingReceipts] = useState([]);
  const [uploadingIds, setUploadingIds] = useState({});
  const inFlightUploadsRef = useRef(new Set());

  useEffect(() => {
    const q = query(collection(db, 'expenses'), orderBy('createdAt', 'desc'));

    const unsubscribe = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items = snapshot.docs.map((snapshotDoc) => {
          const data = snapshotDoc.data({ serverTimestamps: 'estimate' });
          return {
            id: snapshotDoc.id,
            ...data,
            receiptUrl: normalizeReceiptUrl(data.receiptUrl),
            hasPendingWrites: snapshotDoc.metadata.hasPendingWrites,
            createdAt: data.createdAt?.toDate
              ? data.createdAt.toDate().toISOString()
              : data.createdAt ?? new Date().toISOString(),
          };
        });

        setRawExpenses(items);
        setIsLoaded(true);
      },
      (error) => {
        console.error('Error al escuchar gastos en Firestore:', error);
        setIsLoaded(true);
      }
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const unsubscribeQueue = subscribeReceiptQueue((items) => {
      setPendingReceipts(items);
    });

    return () => unsubscribeQueue();
  }, []);

  const flushPendingReceipts = useCallback(async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }

    const queuedItems = await getAllPendingReceipts();
    if (queuedItems.length === 0) {
      return;
    }

    for (const item of queuedItems) {
      const expenseId = String(item.expenseId);
      if (inFlightUploadsRef.current.has(expenseId)) {
        continue;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        break;
      }

      inFlightUploadsRef.current.add(expenseId);
      setUploadingIds((prev) => ({ ...prev, [expenseId]: true }));

      try {
        const secureUrl = await uploadReceipt(item.blob);
        await updateDoc(doc(db, 'expenses', expenseId), {
          receiptUrl: normalizeReceiptUrl(secureUrl),
        });
        await removePendingReceipt(expenseId);
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'No se pudo sincronizar el comprobante pendiente.';
        await markPendingReceiptError(expenseId, message);
      } finally {
        inFlightUploadsRef.current.delete(expenseId);
        setUploadingIds((prev) => {
          const next = { ...prev };
          delete next[expenseId];
          return next;
        });
      }
    }
  }, []);

  useEffect(() => {
    flushPendingReceipts();

    const handleOnline = () => {
      flushPendingReceipts();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        flushPendingReceipts();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [flushPendingReceipts]);

  const addExpense = (data) => {
    const title = String(data?.title ?? data?.name ?? data?.nombre ?? '').trim();
    const amount = Number(data?.amount);
    if (!title || Number.isNaN(amount) || amount <= 0) {
      return null;
    }

    // Generamos el id del documento localmente con doc() para conocerlo de inmediato
    // incluso sin conexión y poder asociarle un Blob en la cola de IndexedDB.
    const expenseRef = doc(collection(db, 'expenses'));

    const newExpense = {
      title,
      amount,
      category: data?.category ?? data?.categoria ?? CATEGORIES[0],
      notes: String(data?.notes ?? '').trim(),
      receiptUrl: normalizeReceiptUrl(data?.receiptUrl),
      createdAt: serverTimestamp(),
    };

    setDoc(expenseRef, newExpense).catch((error) => {
      console.error('Error al guardar el gasto en Firestore:', error);
    });

    return {
      id: expenseRef.id,
      ...newExpense,
    };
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

    return { id: String(id), ...updates };
  };

  const updateExpenseReceipt = useCallback(async (id, receiptUrl) => {
    if (!id) return;
    const normalized = normalizeReceiptUrl(receiptUrl);
    await removePendingReceipt(String(id));
    await updateDoc(doc(db, 'expenses', String(id)), {
      receiptUrl: normalized,
    });
  }, []);

  const enqueueReceiptUpload = useCallback(
    async (expenseId, blob, fileName) => {
      if (!expenseId || !blob) return;
      await enqueuePendingReceipt(String(expenseId), blob, { fileName });
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        flushPendingReceipts();
      }
    },
    [flushPendingReceipts]
  );

  const cancelPendingReceiptUpload = useCallback(async (expenseId) => {
    if (!expenseId) return;
    await removePendingReceipt(String(expenseId));
  }, []);

  const removeExpense = (id) => {
    const targetId = String(id);
    removePendingReceipt(targetId);
    deleteDoc(doc(db, 'expenses', targetId)).catch((error) => {
      console.error('Error al eliminar el gasto en Firestore:', error);
    });
  };

  const pendingReceiptsById = useMemo(() => {
    const map = {};
    for (const item of pendingReceipts) {
      map[String(item.expenseId)] = item;
    }
    return map;
  }, [pendingReceipts]);

  const expenses = useMemo(
    () =>
      rawExpenses.map((expense) => {
        const pendingItem = pendingReceiptsById[String(expense.id)];
        return {
          ...expense,
          hasPendingReceiptUpload: Boolean(pendingItem),
          isUploadingQueuedReceipt: Boolean(uploadingIds[String(expense.id)]),
          pendingReceiptBlob: pendingItem?.blob ?? null,
          pendingReceiptError: pendingItem?.lastError ?? null,
        };
      }),
    [rawExpenses, pendingReceiptsById, uploadingIds]
  );

  return (
    <ExpensesContext.Provider
      value={{
        expenses,
        isLoaded,
        addExpense,
        updateExpense,
        updateExpenseReceipt,
        removeExpense,
        enqueueReceiptUpload,
        cancelPendingReceiptUpload,
        retryPendingReceipts: flushPendingReceipts,
        pendingReceiptCount: pendingReceipts.length,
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
