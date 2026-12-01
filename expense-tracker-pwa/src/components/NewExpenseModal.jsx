import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useExpenses } from '../context/ExpensesContext';
import { CATEGORIES } from '../data/categories';
import { getReceiptThumbnail, uploadReceipt } from '../services/cloudinary';
import './NewExpenseModal.css';

const MAX_RECEIPT_WIDTH = 1200;
const RECEIPT_JPEG_QUALITY = 0.6;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen seleccionada.'));
    };
    image.src = url;
  });
}

async function optimizeReceiptImage(file) {
  const image = await loadImage(file);
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  const targetWidth = Math.min(sourceWidth, MAX_RECEIPT_WIDTH);
  const scale = targetWidth / sourceWidth;
  const targetHeight = Math.round(sourceHeight * scale);

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('No se pudo procesar la imagen.');
  }

  context.drawImage(image, 0, 0, targetWidth, targetHeight);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('No se pudo optimizar la imagen.'));
      },
      'image/jpeg',
      RECEIPT_JPEG_QUALITY,
    );
  });

  return {
    blob,
    originalSize: file.size,
    optimizedSize: blob.size,
    width: targetWidth,
    height: targetHeight,
    wasResized: targetWidth !== sourceWidth,
  };
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export default function NewExpenseModal({
  open = false,
  onClose = () => {},
  expense = null,
}) {
  const { addExpense, updateExpense } = useExpenses();
  const isEditing = Boolean(expense);
  const dialogRef = useRef(null);
  const feedbackTimerRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const receiptPreviewUrlRef = useRef('');

  const [name, setName] = useState(() => expense?.title ?? expense?.name ?? expense?.nombre ?? '');
  const [amount, setAmount] = useState(() =>
    expense?.amount != null ? String(expense.amount) : '',
  );
  const [category, setCategory] = useState(
    () => expense?.category ?? expense?.categoria ?? CATEGORIES[0],
  );
  const [notes, setNotes] = useState(() => expense?.notes ?? '');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [savedReceiptUrl, setSavedReceiptUrl] = useState(
    () => expense?.receiptUrl ?? expense?.receipt?.url ?? null,
  );
  const [receiptError, setReceiptError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [isProcessingReceipt, setIsProcessingReceipt] = useState(false);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Mantiene una referencia estable al callback del padre.
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Sincroniza el estado real del <dialog> con la prop `open`.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Notifica al padre cuando el modal se cierra (botón, backdrop o Esc).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleNotifyClose = () => {
      setFeedback('');
      setError('');
      setReceiptError('');
      setUploadError('');
      onCloseRef.current();
    };

    dialog.addEventListener('close', handleNotifyClose);
    return () => dialog.removeEventListener('close', handleNotifyClose);
  }, []);

  // Evita cerrar el modal con Esc mientras se está subiendo un comprobante.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleDialogCancel = (event) => {
      if (isSubmitting) {
        event.preventDefault();
      }
    };

    dialog.addEventListener('cancel', handleDialogCancel);
    return () => dialog.removeEventListener('cancel', handleDialogCancel);
  }, [isSubmitting]);

  useEffect(() => () => window.clearTimeout(feedbackTimerRef.current), []);

  useEffect(() => {
    return () => {
      if (receiptPreviewUrlRef.current) {
        URL.revokeObjectURL(receiptPreviewUrlRef.current);
      }
    };
  }, []);

  const clearReceipt = () => {
    if (receiptPreviewUrlRef.current) {
      URL.revokeObjectURL(receiptPreviewUrlRef.current);
      receiptPreviewUrlRef.current = '';
    }
    setReceipt(null);
    setSavedReceiptUrl(null);
    setReceiptError('');
    setUploadError('');
  };

  const handleReceiptSelection = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setReceiptError('El archivo seleccionado no es una imagen válida.');
      return;
    }

    setIsProcessingReceipt(true);
    setReceiptError('');
    setUploadError('');

    try {
      const optimized = await optimizeReceiptImage(file);
      if (receiptPreviewUrlRef.current) {
        URL.revokeObjectURL(receiptPreviewUrlRef.current);
      }

      const previewUrl = URL.createObjectURL(optimized.blob);
      receiptPreviewUrlRef.current = previewUrl;

      setReceipt({
        blob: optimized.blob,
        previewUrl,
        originalSize: optimized.originalSize,
        optimizedSize: optimized.optimizedSize,
        width: optimized.width,
        height: optimized.height,
        wasResized: optimized.wasResized,
        fileName: file.name || 'comprobante.jpg',
      });
    } catch (err) {
      setReceiptError(err instanceof Error ? err.message : 'No se pudo procesar la imagen.');
    } finally {
      setIsProcessingReceipt(false);
    }
  };

  const validateForm = () => {
    const trimmedTitle = name.trim();
    const numericAmount = Number(String(amount).trim().replace(',', '.'));

    if (!trimmedTitle || !String(amount).trim() || Number.isNaN(numericAmount) || numericAmount <= 0) {
      setFeedback('');
      setError('Ingresa un nombre válido y un monto mayor a cero.');
      return null;
    }

    return {
      title: trimmedTitle,
      amount: numericAmount,
      category,
      notes: notes.trim(),
    };
  };

  const persistExpense = (basePayload, receiptUrl) => {
    const payload = {
      ...basePayload,
      receiptUrl: receiptUrl || null,
    };

    if (isEditing) {
      updateExpense(expense.id, payload);
      const dialog = dialogRef.current;
      if (dialog && dialog.open) dialog.close();
      return;
    }

    addExpense(payload);

    setFeedback(
      payload.receiptUrl
        ? `Gasto "${basePayload.title}" registrado con comprobante.`
        : `Gasto "${basePayload.title}" registrado sin comprobante.`,
    );

    setName('');
    setAmount('');
    setCategory(CATEGORIES[0]);
    setNotes('');
    clearReceipt();

    window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setFeedback(''), 3000);
  };

  const submitExpense = async ({ skipReceiptUpload = false } = {}) => {
    if (isSubmitting) return;

    const basePayload = validateForm();
    if (!basePayload) return;

    setError('');
    setReceiptError('');
    setUploadError('');

    const shouldUploadNewReceipt = Boolean(receipt?.blob) && !skipReceiptUpload;

    if (!shouldUploadNewReceipt) {
      const finalReceiptUrl = skipReceiptUpload ? null : savedReceiptUrl;
      persistExpense(basePayload, finalReceiptUrl);
      return;
    }

    setIsSubmitting(true);
    setIsUploadingReceipt(true);

    try {
      const uploadedReceiptUrl = await uploadReceipt(receipt.blob);
      persistExpense(basePayload, uploadedReceiptUrl);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'No se pudo subir el comprobante a Cloudinary.';
      setUploadError(message);
    } finally {
      setIsUploadingReceipt(false);
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    submitExpense();
  };

  const handleRetryUpload = () => {
    submitExpense({ skipReceiptUpload: false });
  };

  const handleSaveWithoutReceipt = () => {
    submitExpense({ skipReceiptUpload: true });
  };

  const handleCancel = () => {
    if (isSubmitting) return;
    const dialog = dialogRef.current;
    if (dialog && dialog.open) dialog.close();
  };

  const handleBackdropClick = (event) => {
    if (isSubmitting) return;
    if (event.target === dialogRef.current) handleCancel();
  };

  const previewUrl = receipt?.previewUrl || getReceiptThumbnail(savedReceiptUrl, 800);

  return createPortal(
    <dialog
      ref={dialogRef}
      className="expense-modal"
      aria-labelledby="expense-modal-title"
      onClick={handleBackdropClick}
    >
      <form className="expense-modal__sheet" onSubmit={handleSubmit}>
        <span className="expense-modal__grabber" aria-hidden="true" />
        <h2 id="expense-modal-title" className="expense-modal__title">
          {isEditing ? 'Editar gasto' : 'Nuevo gasto'}
        </h2>

        <div className="expense-modal__field">
          <label htmlFor="expense-name">Nombre del gasto</label>
          <input
            id="expense-name"
            type="text"
            placeholder="Ej: Supermercado"
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div className="expense-modal__field">
          <label htmlFor="expense-amount">Monto</label>
          <input
            id="expense-amount"
            type="text"
            inputMode="decimal"
            placeholder="Ej: 1500"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>

        <div className="expense-modal__field">
          <span className="expense-modal__label" id="expense-category-label">
            Categoría
          </span>
          <div
            className="expense-modal__chips"
            role="group"
            aria-labelledby="expense-category-label"
          >
            {CATEGORIES.map((item) => (
              <button
                key={item}
                type="button"
                className="expense-modal__chip"
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="expense-modal__field">
          <label htmlFor="expense-notes">Notas (opcional)</label>
          <input
            id="expense-notes"
            type="text"
            placeholder="Ej: Compra semanal"
            autoComplete="off"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>

        <div className="expense-modal__field">
          <span className="expense-modal__label">Comprobante (opcional)</span>

          <input
            ref={cameraInputRef}
            className="expense-modal__file-input"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleReceiptSelection}
            aria-hidden="true"
            tabIndex={-1}
          />
          <input
            ref={galleryInputRef}
            className="expense-modal__file-input"
            type="file"
            accept="image/*"
            onChange={handleReceiptSelection}
            aria-hidden="true"
            tabIndex={-1}
          />

          <div className="expense-modal__receipt-actions">
            <button
              type="button"
              className="expense-modal__receipt-button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={isProcessingReceipt || isSubmitting}
            >
              📷 Fotografiar comprobante
            </button>
            <button
              type="button"
              className="expense-modal__receipt-button expense-modal__receipt-button--secondary"
              onClick={() => galleryInputRef.current?.click()}
              disabled={isProcessingReceipt || isSubmitting}
            >
              Elegir de la galería
            </button>
          </div>

          {isProcessingReceipt && (
            <p className="expense-modal__receipt-status" role="status">
              Optimizando imagen...
            </p>
          )}

          {receiptError && (
            <p className="expense-modal__receipt-error" role="alert">
              {receiptError}
            </p>
          )}

          {previewUrl && (
            <div className="expense-modal__receipt-preview">
              <img
                src={previewUrl}
                alt="Vista previa del comprobante"
                className="expense-modal__receipt-image"
              />
              {receipt && (
                <p className="expense-modal__receipt-meta">
                  Original: {formatBytes(receipt.originalSize)} · Optimizada:{' '}
                  {formatBytes(receipt.optimizedSize)}
                  {receipt.wasResized ? ` · ${receipt.width}px ancho máx.` : ' · sin agrandar'}
                </p>
              )}
              <div className="expense-modal__receipt-preview-actions">
                <button
                  type="button"
                  className="expense-modal__receipt-link"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={isProcessingReceipt || isSubmitting}
                >
                  Volver a tomar
                </button>
                <button
                  type="button"
                  className="expense-modal__receipt-link expense-modal__receipt-link--danger"
                  onClick={clearReceipt}
                  disabled={isProcessingReceipt || isSubmitting}
                >
                  Quitar foto
                </button>
              </div>
            </div>
          )}
        </div>

        {isUploadingReceipt && (
          <div className="expense-modal__upload-status" role="status" aria-live="polite">
            <span className="expense-modal__spinner" aria-hidden="true" />
            <span>Subiendo comprobante…</span>
          </div>
        )}

        {uploadError && (
          <div className="expense-modal__upload-error" role="alert">
            <p className="expense-modal__upload-error-title">
              No se pudo subir el comprobante
            </p>
            <p className="expense-modal__upload-error-text">{uploadError}</p>
            <div className="expense-modal__upload-error-actions">
              <button
                type="button"
                className="expense-modal__upload-retry"
                onClick={handleRetryUpload}
                disabled={isSubmitting || isProcessingReceipt}
              >
                Reintentar
              </button>
              <button
                type="button"
                className="expense-modal__upload-fallback"
                onClick={handleSaveWithoutReceipt}
                disabled={isSubmitting || isProcessingReceipt}
              >
                Guardar sin comprobante
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="expense-modal__error" role="alert">
            {error}
          </p>
        )}

        {feedback && (
          <p className="expense-modal__feedback" role="status">
            {feedback}
          </p>
        )}

        <div className="expense-modal__actions">
          <button
            type="button"
            className="expense-modal__cancel"
            onClick={handleCancel}
            disabled={isSubmitting}
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="expense-modal__submit"
            disabled={isSubmitting || isProcessingReceipt}
          >
            {isUploadingReceipt
              ? 'Subiendo comprobante…'
              : isSubmitting
                ? 'Guardando…'
                : isEditing
                  ? 'Guardar cambios'
                  : 'Guardar'}
          </button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
