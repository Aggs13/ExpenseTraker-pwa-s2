import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { IoClose, IoExpandOutline } from 'react-icons/io5';
import { useExpenses } from '../src/context/ExpensesContext';
import CategoryBadge from '../src/components/CategoryBadge';
import NewExpenseModal from '../src/components/NewExpenseModal';
import { getReceiptThumbnail } from '../src/services/cloudinary';
import { formatCurrency, formatDate } from '../src/utils/format';
import './ExpenseDetailScreen.css';

export default function ExpenseDetailScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { expenses, removeExpense } = useExpenses();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isReceiptViewerOpen, setIsReceiptViewerOpen] = useState(false);
  const [failedDetailUrl, setFailedDetailUrl] = useState(null);
  const lightboxRef = useRef(null);

  // La URL es la fuente de verdad: el gasto se busca en el Context a partir del id de la ruta.
  const expense = expenses.find((item) => String(item.id) === String(id));
  const receiptUrl = expense?.receiptUrl ?? null;

  // Sincroniza el estado del <dialog> visor de comprobante en pantalla completa.
  useEffect(() => {
    const dialog = lightboxRef.current;
    if (!dialog) return;

    if (isReceiptViewerOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isReceiptViewerOpen && dialog.open) {
      dialog.close();
    }
  }, [isReceiptViewerOpen, receiptUrl]);

  useEffect(() => {
    const dialog = lightboxRef.current;
    if (!dialog) return;

    const handleClose = () => setIsReceiptViewerOpen(false);
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [receiptUrl]);

  // Si se entró directo por URL no hay historial previo: vuelve al listado.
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
  const detailReceiptUrl = getReceiptThumbnail(receiptUrl, 800);
  const hasDetailImageError = Boolean(detailReceiptUrl) && failedDetailUrl === detailReceiptUrl;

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
                {detailReceiptUrl ? (
                  hasDetailImageError ? (
                    <div className="expense-detail__receipt-fallback">
                      <p>No se pudo cargar la imagen del comprobante. Verificá tu conexión.</p>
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
                  'Sin comprobante.'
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
              Editar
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

      {receiptUrl &&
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
                  src={receiptUrl}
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
