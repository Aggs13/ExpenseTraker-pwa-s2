import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CameraCaptureModal from '../src/components/CameraCaptureModal';
import { useExpenses } from '../src/context/ExpensesContext';
import { CATEGORIES } from '../src/data/categories';
import { uploadReceipt } from '../src/services/cloudinary';
import { formatBytes, optimizeReceiptImage } from '../src/utils/receiptImage';
import './NewExpenseScreen.css';

export default function NewExpenseScreen() {
  const { addExpense, enqueueReceiptUpload } = useExpenses();
  const navigate = useNavigate();
  const galleryInputRef = useRef(null);
  const previewUrlRef = useRef('');

  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [notes, setNotes] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const handleIncomingFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('El archivo seleccionado no es una imagen válida.');
      return;
    }

    setIsProcessing(true);
    setError('');
    try {
      const optimized = await optimizeReceiptImage(file);
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      const previewUrl = URL.createObjectURL(optimized.blob);
      previewUrlRef.current = previewUrl;
      setReceipt({
        blob: optimized.blob,
        previewUrl,
        originalSize: optimized.originalSize,
        optimizedSize: optimized.optimizedSize,
        fileName: file.name || 'comprobante.jpg',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al optimizar el comprobante.');
    } finally {
      setIsProcessing(false);
    }
  };

  const clearReceipt = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = '';
    }
    setReceipt(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmedTitle = name.trim();
    const numericAmount = Number(String(amount).trim().replace(',', '.'));

    if (
      !trimmedTitle ||
      !String(amount).trim() ||
      Number.isNaN(numericAmount) ||
      numericAmount <= 0
    ) {
      setError('Ingresa un nombre válido y un monto mayor a cero.');
      return;
    }

    setError('');
    setIsSubmitting(true);

    try {
      let receiptUrl = null;
      let shouldQueueOffline = false;

      if (receipt?.blob) {
        if (navigator.onLine === false) {
          shouldQueueOffline = true;
        } else {
          try {
            receiptUrl = await uploadReceipt(receipt.blob);
          } catch {
            shouldQueueOffline = true;
          }
        }
      }

      const created = addExpense({
        title: trimmedTitle,
        amount: numericAmount,
        category,
        notes: notes.trim(),
        receiptUrl,
      });

      if (created?.id && shouldQueueOffline && receipt?.blob) {
        await enqueueReceiptUpload(created.id, receipt.blob, receipt.fileName);
      }

      navigate('/expenses');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="new-expense">
      <header className="new-expense__header">
        <h1>Nuevo Gasto</h1>
      </header>

      <main id="main-content" tabIndex={-1} className="new-expense__main">
        <form className="new-expense__card new-expense__form" onSubmit={handleSubmit}>
          <div className="new-expense__field">
            <label htmlFor="page-expense-name">Nombre del gasto</label>
            <input
              id="page-expense-name"
              type="text"
              placeholder="Ej: Supermercado"
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="new-expense__field">
            <label htmlFor="page-expense-amount">Monto</label>
            <input
              id="page-expense-amount"
              type="text"
              inputMode="decimal"
              placeholder="Ej: 1500"
              autoComplete="off"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>

          <div className="new-expense__field">
            <span className="new-expense__label" id="page-expense-category-label">
              Categoría
            </span>
            <div
              className="new-expense__chips"
              role="group"
              aria-labelledby="page-expense-category-label"
            >
              {CATEGORIES.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="new-expense__chip"
                  aria-pressed={category === item}
                  onClick={() => setCategory(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="new-expense__field">
            <label htmlFor="page-expense-notes">Notas (opcional)</label>
            <input
              id="page-expense-notes"
              type="text"
              placeholder="Ej: Compra semanal"
              autoComplete="off"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>

          <div className="new-expense__field">
            <span className="new-expense__label">Comprobante (opcional)</span>
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              className="new-expense__hidden-file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                handleIncomingFile(file);
              }}
            />
            <div className="new-expense__receipt-buttons">
              <button
                type="button"
                className="new-expense__receipt-btn new-expense__receipt-btn--secondary"
                onClick={() => setIsCameraOpen(true)}
                disabled={isProcessing || isSubmitting}
              >
                📸 Cámara con guía
              </button>
              <button
                type="button"
                className="new-expense__receipt-btn new-expense__receipt-btn--secondary"
                onClick={() => galleryInputRef.current?.click()}
                disabled={isProcessing || isSubmitting}
              >
                🖼️ Galería / Sistema
              </button>
            </div>

            {receipt && (
              <div className="new-expense__preview">
                <img
                  src={receipt.previewUrl}
                  alt="Vista previa del comprobante"
                  className="new-expense__preview-img"
                />
                <p className="new-expense__preview-meta">
                  Original: {formatBytes(receipt.originalSize)} · Optimizada:{' '}
                  {formatBytes(receipt.optimizedSize)}
                </p>
                <button
                  type="button"
                  className="new-expense__remove-receipt"
                  onClick={clearReceipt}
                >
                  Quitar comprobante
                </button>
              </div>
            )}
          </div>

          {error && (
            <p className="new-expense__error" role="alert">
              {error}
            </p>
          )}

          <div className="new-expense__actions">
            <Link to="/" className="new-expense__cancel">
              Cancelar
            </Link>
            <button
              type="submit"
              className="new-expense__back"
              disabled={isProcessing || isSubmitting}
            >
              {isSubmitting ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      </main>

      <CameraCaptureModal
        open={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={handleIncomingFile}
        onFallbackSystemCamera={() => galleryInputRef.current?.click()}
      />
    </div>
  );
}
