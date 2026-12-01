import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useExpenses } from '../context/ExpensesContext';
import { CATEGORIES } from '../data/categories';
import { getReceiptThumbnail, uploadReceipt } from '../services/cloudinary';
import { formatBytes, optimizeReceiptImage } from '../utils/receiptImage';
import CameraCaptureModal from './CameraCaptureModal';
import './NewExpenseModal.css';

export default function NewExpenseModal({
  open = false,
  onClose = () => {},
  expense = null,
}) {
  const {
    addExpense,
    updateExpense,
    enqueueReceiptUpload,
    cancelPendingReceiptUpload,
  } = useExpenses();
  const isEditing = Boolean(expense);
  const dialogRef = useRef(null);
  const feedbackTimerRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const receiptPreviewUrlRef = useRef('');

  const [name, setName] = useState(
    () => expense?.title ?? expense?.name ?? expense?.nombre ?? ''
  );
  const [amount, setAmount] = useState(() =>
    expense?.amount != null ? String(expense.amount) : ''
  );
  const [category, setCategory] = useState(
    () => expense?.category ?? expense?.categoria ?? CATEGORIES[0]
  );
  const [notes, setNotes] = useState(() => expense?.notes ?? '');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [savedReceiptUrl, setSavedReceiptUrl] = useState(
    () => expense?.receiptUrl ?? expense?.receipt?.url ?? null
  );
  const [hadQueuedReceipt, setHadQueuedReceipt] = useState(() =>
    Boolean(expense?.hasPendingReceiptUpload)
  );
  const [existingQueuedPreviewUrl, setExistingQueuedPreviewUrl] = useState(null);
  const [isCustomCameraOpen, setIsCustomCameraOpen] = useState(false);
  const [receiptError, setReceiptError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [isProcessingReceipt, setIsProcessingReceipt] = useState(false);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!hadQueuedReceipt || !expense?.pendingReceiptBlob) {
      setExistingQueuedPreviewUrl(null);
      return undefined;
    }

    const url = URL.createObjectURL(expense.pendingReceiptBlob);
    setExistingQueuedPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [hadQueuedReceipt, expense?.pendingReceiptBlob]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleNotifyClose = () => {
      setFeedback('');
      setError('');
      setReceiptError('');
      setUploadError('');
      setIsCustomCameraOpen(false);
      onCloseRef.current();
    };

    dialog.addEventListener('close', handleNotifyClose);
    return () => dialog.removeEventListener('close', handleNotifyClose);
  }, []);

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
    setHadQueuedReceipt(false);
    setReceiptError('');
    setUploadError('');
  };

  const processIncomingFile = async (file) => {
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
      setReceiptError(
        err instanceof Error ? err.message : 'No se pudo procesar la imagen.'
      );
    } finally {
      setIsProcessingReceipt(false);
    }
  };

  const handleReceiptSelection = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    await processIncomingFile(file);
  };

  const validateForm = () => {
    const trimmedTitle = name.trim();
    const numericAmount = Number(String(amount).trim().replace(',', '.'));

    if (
      !trimmedTitle ||
      !String(amount).trim() ||
      Number.isNaN(numericAmount) ||
      numericAmount <= 0
    ) {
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

  const resetCreateForm = (feedbackText) => {
    setFeedback(feedbackText);
    setName('');
    setAmount('');
    setCategory(CATEGORIES[0]);
    setNotes('');
    clearReceipt();

    window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setFeedback(''), 4000);
  };

  const persistExpense = async (basePayload, receiptUrl, queuedBlob = null, fileName = '') => {
    const payload = {
      ...basePayload,
      receiptUrl: receiptUrl || null,
    };

    if (isEditing) {
      updateExpense(expense.id, payload);
      if (queuedBlob) {
        await enqueueReceiptUpload(expense.id, queuedBlob, fileName);
      } else if (!hadQueuedReceipt || receiptUrl) {
        await cancelPendingReceiptUpload(expense.id);
      }
      const dialog = dialogRef.current;
      if (dialog && dialog.open) dialog.close();
      return;
    }

    const created = addExpense(payload);
    if (created?.id && queuedBlob) {
      await enqueueReceiptUpload(created.id, queuedBlob, fileName);
      resetCreateForm(
        `Gasto "${basePayload.title}" guardado. El comprobante quedó en cola offline y se subirá automáticamente al conectar.`
      );
      return;
    }

    resetCreateForm(
      payload.receiptUrl
        ? `Gasto "${basePayload.title}" registrado con comprobante.`
        : `Gasto "${basePayload.title}" registrado sin comprobante.`
    );
  };

  const submitExpense = async ({
    skipReceiptUpload = false,
    forceQueueOffline = false,
  } = {}) => {
    if (isSubmitting) return;

    const basePayload = validateForm();
    if (!basePayload) return;

    setError('');
    setReceiptError('');
    setUploadError('');

    const hasNewBlob = Boolean(receipt?.blob) && !skipReceiptUpload;

    if (!hasNewBlob) {
      const finalReceiptUrl = skipReceiptUpload ? null : savedReceiptUrl;
      await persistExpense(basePayload, finalReceiptUrl);
      return;
    }

    const isOfflineNow =
      forceQueueOffline ||
      (typeof navigator !== 'undefined' && navigator.onLine === false);

    if (isOfflineNow) {
      setIsSubmitting(true);
      try {
        await persistExpense(
          basePayload,
          isEditing ? savedReceiptUrl : null,
          receipt.blob,
          receipt.fileName
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    setIsSubmitting(true);
    setIsUploadingReceipt(true);

    try {
      const uploadedReceiptUrl = await uploadReceipt(receipt.blob);
      await persistExpense(basePayload, uploadedReceiptUrl);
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

  const handleQueueOffline = () => {
    submitExpense({ forceQueueOffline: true });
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

  const previewUrl =
    receipt?.previewUrl ||
    existingQueuedPreviewUrl ||
    getReceiptThumbnail(savedReceiptUrl, 800);

  return createPortal(
    <>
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
                className="expense-modal__receipt-button expense-modal__receipt-button--secondary"
                onClick={() => setIsCustomCameraOpen(true)}
                disabled={isProcessingReceipt || isSubmitting}
              >
                📸 Cámara con recuadro guía
              </button>
              <button
                type="button"
                className="expense-modal__receipt-button expense-modal__receipt-button--secondary"
                onClick={() => cameraInputRef.current?.click()}
                disabled={isProcessingReceipt || isSubmitting}
              >
                📷 Cámara del sistema
              </button>
              <button
                type="button"
                className="expense-modal__receipt-button expense-modal__receipt-button--secondary"
                onClick={() => galleryInputRef.current?.click()}
                disabled={isProcessingReceipt || isSubmitting}
              >
                🖼️ Elegir de la galería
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
                    {receipt.wasResized
                      ? ` · ${receipt.width}px ancho máx.`
                      : ' · sin agrandar'}
                  </p>
                )}
                {!receipt && hadQueuedReceipt && (
                  <p className="expense-modal__receipt-meta">
                    Comprobante actualmente en cola offline (IndexedDB).
                  </p>
                )}
                <div className="expense-modal__receipt-preview-actions">
                  <button
                    type="button"
                    className="expense-modal__receipt-link"
                    onClick={() => setIsCustomCameraOpen(true)}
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
            <div
              className="expense-modal__upload-status"
              role="status"
              aria-live="polite"
            >
              <span className="expense-modal__spinner" aria-hidden="true" />
              <span>Subiendo comprobante…</span>
            </div>
          )}

          {uploadError && (
            <div className="expense-modal__upload-error" role="alert">
              <p className="expense-modal__upload-error-title">
                No se pudo subir el comprobante ahora
              </p>
              <p className="expense-modal__upload-error-text">{uploadError}</p>
              <div className="expense-modal__upload-error-actions">
                <button
                  type="button"
                  className="expense-modal__upload-retry"
                  onClick={handleQueueOffline}
                  disabled={isSubmitting || isProcessingReceipt}
                >
                  Guardar en cola offline
                </button>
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
      </dialog>

      <CameraCaptureModal
        open={isCustomCameraOpen}
        onClose={() => setIsCustomCameraOpen(false)}
        onCapture={processIncomingFile}
        onFallbackSystemCamera={() => cameraInputRef.current?.click()}
      />
    </>,
    document.body
  );
}
