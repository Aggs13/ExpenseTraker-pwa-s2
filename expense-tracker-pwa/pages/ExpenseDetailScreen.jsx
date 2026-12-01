import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  IoCameraOutline,
  IoClose,
  IoExpandOutline,
  IoImagesOutline,
  IoRefreshOutline,
  IoTrashOutline,
} from 'react-icons/io5';
import { useExpenses } from '../src/context/ExpensesContext';
import CameraCaptureModal from '../src/components/CameraCaptureModal';
import CategoryBadge from '../src/components/CategoryBadge';
import NewExpenseModal from '../src/components/NewExpenseModal';
import { useNetworkStatus } from '../src/hooks/useNetworkStatus';
import { getReceiptThumbnail, uploadReceipt } from '../src/services/cloudinary';
import { formatCurrency, formatDate } from '../src/utils/format';
import { optimizeReceiptImage } from '../src/utils/receiptImage';
import './ExpenseDetailScreen.css';

export default function ExpenseDetailScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isOnline = useNetworkStatus();
  const {
    expenses,
    removeExpense,
    updateExpenseReceipt,
    enqueueReceiptUpload,
    retryPendingReceipts,
  } = useExpenses();

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isCustomCameraOpen, setIsCustomCameraOpen] = useState(false);
  const [isReceiptViewerOpen, setIsReceiptViewerOpen] = useState(false);
  const [failedDetailUrl, setFailedDetailUrl] = useState(null);
  const [localPendingUrl, setLocalPendingUrl] = useState(null);
  const [isUpdatingReceipt, setIsUpdatingReceipt] = useState(false);
  const [receiptActionFeedback, setReceiptActionFeedback] = useState('');
  const [receiptActionError, setReceiptActionError] = useState('');

  const lightboxRef = useRef(null);
  const fileInputRef = useRef(null);

  // La URL es la fuente de verdad: el gasto se busca en el Context a partir del id de la ruta.
  const expense = expenses.find((item) => String(item.id) === String(id));
  const receiptUrl = expense?.receiptUrl ?? null;

  useEffect(() => {
    if (!expense?.pendingReceiptBlob) {
      setLocalPendingUrl(null);
      return undefined;
    }

    const objectUrl = URL.createObjectURL(expense.pendingReceiptBlob);
    setLocalPendingUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [expense?.pendingReceiptBlob]);

  const fullScreenImageUrl = localPendingUrl || receiptUrl;

  // Sincroniza el estado del <dialog> visor de comprobante en pantalla completa.
  useEffect(() => {
    const dialog = lightboxRef.current;
    if (!dialog) return;

    if (isReceiptViewerOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isReceiptViewerOpen && dialog.open) {
      dialog.close();
    }
  }, [isReceiptViewerOpen, fullScreenImageUrl]);

  useEffect(() => {
    const dialog = lightboxRef.current;
    if (!dialog) return;

    const handleClose = () => setIsReceiptViewerOpen(false);
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [fullScreenImageUrl]);

  const handleBack = () =>
    location.key === 'default' ? navigate('/expenses') : navigate(-1);

  const handleDelete = () => {
    if (!expense) return;
    const title = expense.title ?? expense.name ?? expense.nombre;
    const confirmed = window.confirm(
      `¿Estás seguro de que quieres eliminar "${title}"?`
    );
    if (confirmed) {
      removeExpense(expense.id);
      navigate('/expenses');
    }
  };

  const handleReplaceReceiptFile = async (file) => {
    if (!file || !expense) return;

    if (!file.type.startsWith('image/')) {
      setReceiptActionError('El archivo elegido no es una imagen válida.');
      return;
    }

    setIsUpdatingReceipt(true);
    setReceiptActionError('');
    setReceiptActionFeedback('');

    try {
      const optimized = await optimizeReceiptImage(file);

      if (!navigator.onLine) {
        await enqueueReceiptUpload(
          expense.id,
          optimized.blob,
          file.name || 'comprobante.jpg'
        );
        setReceiptActionFeedback(
          'Sin conexión: el nuevo comprobante quedó en cola (IndexedDB) y se subirá automáticamente al volver internet.'
        );
        return;
      }

      try {
        const uploadedUrl = await uploadReceipt(optimized.blob);
        await updateExpenseReceipt(expense.id, uploadedUrl);
        setFailedDetailUrl(null);
        setReceiptActionFeedback('Comprobante actualizado correctamente.');
      } catch (uploadErr) {
        // Si la red falla en medio de la subida, lo encolamos en IndexedDB para no perderlo.
        await enqueueReceiptUpload(
          expense.id,
          optimized.blob,
          file.name || 'comprobante.jpg'
        );
        setReceiptActionFeedback(
          `No hubo conexión estable (${
            uploadErr instanceof Error ? uploadErr.message : 'error de red'
          }). El comprobante quedó en cola y se subirá solo al reconectar.`
        );
      }
    } catch (err) {
      setReceiptActionError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar el nuevo comprobante.'
      );
    } finally {
      setIsUpdatingReceipt(false);
    }
  };

  const handleFileInputChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    await handleReplaceReceiptFile(file);
  };

  const handleRemoveReceipt = async () => {
    if (!expense || isUpdatingReceipt) return;
    const confirmed = window.confirm(
      '¿Querés quitar el comprobante adjunto de este gasto?'
    );
    if (!confirmed) return;

    setIsUpdatingReceipt(true);
    setReceiptActionError('');
    setReceiptActionFeedback('');

    try {
      await updateExpenseReceipt(expense.id, null);
      setIsReceiptViewerOpen(false);
      setReceiptActionFeedback('Comprobante eliminado del gasto.');
    } catch (err) {
      setReceiptActionError(
        err instanceof Error ? err.message : 'No se pudo quitar el comprobante.'
      );
    } finally {
      setIsUpdatingReceipt(false);
    }
  };

  if (!expense) {
    return (
      <div className="expense-detail">
        <header className="expense-detail__header">
          <h1>Detalle del Gasto</h1>
        </header>

        <main id="main-content" tabIndex={-1} className="expense-detail__main">
          <section className="expense-detail__card expense-detail__card--empty">
            <p className="expense-detail__not-found">
              No encontramos un gasto con el id «{id}».
            </p>
            <button
              type="button"
              className="expense-detail__back"
              onClick={handleBack}
            >
              Volver
            </button>
          </section>
        </main>
      </div>
    );
  }

  const title = expense.title ?? expense.name ?? expense.nombre;
  const createdAt = expense.createdAt ?? expense.date;
  const detailReceiptUrl =
    localPendingUrl || getReceiptThumbnail(receiptUrl, 800);
  const hasAnyReceipt = Boolean(
    detailReceiptUrl || expense.hasPendingReceiptUpload
  );
  const hasDetailImageError =
    Boolean(detailReceiptUrl) &&
    !localPendingUrl &&
    failedDetailUrl === detailReceiptUrl;

  const handleCloseLightbox = () => {
    const dialog = lightboxRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    } else {
      setIsReceiptViewerOpen(false);
    }
  };

  const handleLightboxBackdropClick = (event) => {
    if (event.target === lightboxRef.current) {
      handleCloseLightbox();
    }
  };

  return (
    <div className="expense-detail">
      <header className="expense-detail__header">
        <h1>Detalle del Gasto</h1>
      </header>

      <main id="main-content" tabIndex={-1} className="expense-detail__main">
        <section className="expense-detail__card" aria-label="Detalle del gasto">
          <p className="expense-detail__amount">{formatCurrency(expense.amount)}</p>
          <p className="expense-detail__name">{title}</p>
          <CategoryBadge category={expense.category} showIcon />

          <dl className="expense-detail__fields">
            <div className="expense-detail__field">
              <dt>Descripción</dt>
              <dd>{title}</dd>
            </div>
            <div className="expense-detail__field">
              <dt>Monto</dt>
              <dd>{formatCurrency(expense.amount)}</dd>
            </div>
            <div className="expense-detail__field">
              <dt>Categoría</dt>
              <dd>{expense.category}</dd>
            </div>
            <div className="expense-detail__field">
              <dt>Fecha</dt>
              <dd>{formatDate(createdAt)}</dd>
            </div>
            <div className="expense-detail__field">
              <dt>Sincronización</dt>
              <dd>
                {expense.hasPendingWrites ? (
                  <span className="expense-detail__sync-status expense-detail__sync-status--pending">
                    ⏳ Pendiente de sincronizar (Offline)
                  </span>
                ) : (
                  <span className="expense-detail__sync-status expense-detail__sync-status--synced">
                    ✓ Sincronizado en la nube
                  </span>
                )}
              </dd>
            </div>
            <div className="expense-detail__field">
              <dt>Notas</dt>
              <dd>{expense.notes || 'Sin notas.'}</dd>
            </div>
            <div className="expense-detail__field">
              <dt>Comprobante</dt>
              <dd>
                {expense.hasPendingReceiptUpload && (
                  <div className="expense-detail__queue-banner" role="status">
                    <span>
                      {expense.isUploadingQueuedReceipt
                        ? '☁️ Subiendo comprobante pendiente a Cloudinary…'
                        : '⏳ Comprobante guardado en cola offline (IndexedDB). Se subirá automáticamente al conectar.'}
                    </span>
                    {isOnline && !expense.isUploadingQueuedReceipt && (
                      <button
                        type="button"
                        className="expense-detail__receipt-retry"
                        onClick={retryPendingReceipts}
                      >
                        <IoRefreshOutline aria-hidden="true" />
                        <span>Subir ahora</span>
                      </button>
                    )}
                  </div>
                )}

                {detailReceiptUrl ? (
                  hasDetailImageError ? (
                    <div className="expense-detail__receipt-fallback">
                      <p>
                        No se pudo cargar la imagen del comprobante. Verificá tu
                        conexión.
                      </p>
                      <button
                        type="button"
                        className="expense-detail__receipt-retry"
                        onClick={() => setFailedDetailUrl(null)}
                      >
                        Reintentar carga
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="expense-detail__receipt-button"
                      onClick={() => setIsReceiptViewerOpen(true)}
                      aria-label={`Ver comprobante completo de ${title}`}
                    >
                      <img
                        src={detailReceiptUrl}
                        alt={`Comprobante de ${title}`}
                        className="expense-detail__receipt-image"
                        loading="lazy"
                        decoding="async"
                        onError={() => setFailedDetailUrl(detailReceiptUrl)}
                      />
                      <span className="expense-detail__receipt-hint">
                        <IoExpandOutline aria-hidden="true" />
                        <span>Tocar para ver completo</span>
                      </span>
                    </button>
                  )
                ) : (
                  <p className="expense-detail__no-receipt">Sin comprobante.</p>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="expense-detail__hidden-input"
                  onChange={handleFileInputChange}
                  tabIndex={-1}
                  aria-hidden="true"
                />

                <div className="expense-detail__receipt-tools">
                  <button
                    type="button"
                    className="expense-detail__receipt-tool-btn expense-detail__receipt-tool-btn--secondary"
                    onClick={() => setIsCustomCameraOpen(true)}
                    disabled={isUpdatingReceipt}
                  >
                    <IoCameraOutline aria-hidden="true" />
                    <span>
                      {hasAnyReceipt ? 'Cambiar con cámara guía' : 'Tomar con cámara guía'}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="expense-detail__receipt-tool-btn expense-detail__receipt-tool-btn--secondary"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUpdatingReceipt}
                  >
                    <IoImagesOutline aria-hidden="true" />
                    <span>{hasAnyReceipt ? 'Cambiar de galería' : 'Adjuntar de galería'}</span>
                  </button>

                  {hasAnyReceipt && (
                    <button
                      type="button"
                      className="expense-detail__receipt-tool-btn expense-detail__receipt-tool-btn--danger"
                      onClick={handleRemoveReceipt}
                      disabled={isUpdatingReceipt}
                    >
                      <IoTrashOutline aria-hidden="true" />
                      <span>Quitar comprobante</span>
                    </button>
                  )}
                </div>

                {isUpdatingReceipt && (
                  <p className="expense-detail__receipt-feedback" role="status">
                    Procesando comprobante…
                  </p>
                )}

                {receiptActionFeedback && (
                  <p className="expense-detail__receipt-feedback" role="status">
                    {receiptActionFeedback}
                  </p>
                )}

                {receiptActionError && (
                  <p className="expense-detail__receipt-error" role="alert">
                    {receiptActionError}
                  </p>
                )}
              </dd>
            </div>
          </dl>

          <div className="expense-detail__actions">
            <button
              type="button"
              className="expense-detail__edit"
              onClick={() => setIsEditOpen(true)}
            >
              Editar gasto
            </button>
            <button
              type="button"
              className="expense-detail__delete"
              onClick={handleDelete}
            >
              Eliminar
            </button>
            <button
              type="button"
              className="expense-detail__back"
              onClick={handleBack}
            >
              Volver
            </button>
          </div>
        </section>
      </main>

      {isEditOpen && (
        <NewExpenseModal
          key={expense.id}
          open={isEditOpen}
          onClose={() => setIsEditOpen(false)}
          expense={expense}
        />
      )}

      <CameraCaptureModal
        open={isCustomCameraOpen}
        onClose={() => setIsCustomCameraOpen(false)}
        onCapture={handleReplaceReceiptFile}
        onFallbackSystemCamera={() => fileInputRef.current?.click()}
      />

      {fullScreenImageUrl &&
        createPortal(
          <dialog
            ref={lightboxRef}
            className="expense-detail__lightbox"
            aria-label={`Comprobante completo de ${title}`}
            onClick={handleLightboxBackdropClick}
          >
            <div className="expense-detail__lightbox-content">
              <button
                type="button"
                className="expense-detail__lightbox-close"
                onClick={handleCloseLightbox}
                aria-label="Cerrar vista completa del comprobante"
              >
                <IoClose aria-hidden="true" />
              </button>
              {isReceiptViewerOpen && (
                <img
                  src={fullScreenImageUrl}
                  alt={`Comprobante completo de ${title}`}
                  className="expense-detail__lightbox-image"
                />
              )}
            </div>
          </dialog>,
          document.body
        )}
    </div>
  );
}
