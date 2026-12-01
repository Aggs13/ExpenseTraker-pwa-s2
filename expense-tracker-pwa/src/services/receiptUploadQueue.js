const DB_NAME = 'expensetracker-receipt-queue';
const DB_VERSION = 1;
const STORE_NAME = 'pendingReceipts';

const listeners = new Set();
let dbPromise = null;

function openQueueDb() {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(new Error('IndexedDB no está disponible en este navegador.'));
  }

  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'expenseId' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('No se pudo abrir IndexedDB para comprobantes.'));
    };
  });

  return dbPromise;
}

async function notifyListeners() {
  const items = await getAllPendingReceipts();
  listeners.forEach((listener) => {
    try {
      listener(items);
    } catch (error) {
      console.error('Error en suscriptor de la cola de comprobantes:', error);
    }
  });
}

export async function getAllPendingReceipts() {
  try {
    const database = await openQueueDb();
    return await new Promise((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();

      request.onsuccess = () => {
        const result = Array.isArray(request.result) ? request.result : [];
        result.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
        resolve(result);
      };
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.warn('No se pudo leer la cola de comprobantes en IndexedDB:', error);
    return [];
  }
}

export async function enqueuePendingReceipt(expenseId, blob, options = {}) {
  if (!expenseId || !blob) {
    throw new Error('Se requieren el id del gasto y el Blob del comprobante.');
  }

  const database = await openQueueDb();
  const record = {
    expenseId: String(expenseId),
    blob,
    fileName: options.fileName || 'comprobante.jpg',
    mimeType: blob.type || 'image/jpeg',
    createdAt: new Date().toISOString(),
    attempts: 0,
    lastError: null,
  };

  await new Promise((resolve, reject) => {
    const tx = database.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  await notifyListeners();
  return record;
}

export async function removePendingReceipt(expenseId) {
  if (!expenseId) return;

  try {
    const database = await openQueueDb();
    await new Promise((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(String(expenseId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await notifyListeners();
  } catch (error) {
    console.warn('No se pudo eliminar el comprobante pendiente de IndexedDB:', error);
  }
}

export async function markPendingReceiptError(expenseId, errorMessage) {
  if (!expenseId) return;

  try {
    const database = await openQueueDb();
    await new Promise((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(String(expenseId));

      getReq.onsuccess = () => {
        const existing = getReq.result;
        if (!existing) return;
        store.put({
          ...existing,
          attempts: Number(existing.attempts || 0) + 1,
          lastError: errorMessage || 'Error al subir comprobante pendiente.',
        });
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await notifyListeners();
  } catch (error) {
    console.warn('No se pudo actualizar el estado de error en IndexedDB:', error);
  }
}

export function subscribeReceiptQueue(listener) {
  listeners.add(listener);
  getAllPendingReceipts().then((items) => {
    if (listeners.has(listener)) {
      listener(items);
    }
  });

  return () => {
    listeners.delete(listener);
  };
}
