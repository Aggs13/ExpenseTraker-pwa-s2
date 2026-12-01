import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { IoAttachOutline, IoCloudUploadOutline, IoTimeOutline } from 'react-icons/io5';
import CategoryBadge from './CategoryBadge';
import CategoryIcon from './CategoryIcon';
import { getCategoryMeta } from '../data/categories';
import { getReceiptThumbnail } from '../services/cloudinary';
import { formatCurrency } from '../utils/format';
import './ExpenseCard.css';

// Tarjeta reutilizable de un gasto. Navega al detalle usando el id en la URL.
export default function ExpenseCard({ expense }) {
  const [failedThumbnailUrl, setFailedThumbnailUrl] = useState(null);
  const [localBlobUrl, setLocalBlobUrl] = useState(null);

  useEffect(() => {
    if (!expense?.pendingReceiptBlob) {
      setLocalBlobUrl(null);
      return undefined;
    }

    const objectUrl = URL.createObjectURL(expense.pendingReceiptBlob);
    setLocalBlobUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [expense?.pendingReceiptBlob]);

  if (!expense) return null;

  const { variant } = getCategoryMeta(expense.category);
  const title = expense.title ?? expense.name ?? expense.nombre;
  const cloudThumbnailUrl = getReceiptThumbnail(expense.receiptUrl, 200);
  const displayThumbUrl = localBlobUrl || cloudThumbnailUrl;
  const showThumbnailImage =
    Boolean(displayThumbUrl) && failedThumbnailUrl !== displayThumbUrl;

  return (
    <article className={`expense-card expense-card--${variant}`}>
      <Link className="expense-card__link" to={`/expenses/${expense.id}`}>
        <span className="expense-card__icon" aria-hidden="true">
          <CategoryIcon category={expense.category} size={20} />
        </span>

        <div className="expense-card__info">
          <div className="expense-card__title-row">
            <p className="expense-card__name">{title}</p>
            {expense.hasPendingWrites && (
              <span
                className="expense-card__pending-badge"
                title="Pendiente de sincronizar con Firestore"
                aria-label="Pendiente de sincronizar"
              >
                <IoCloudUploadOutline aria-hidden="true" />
                <span>Pendiente</span>
              </span>
            )}
            {expense.hasPendingReceiptUpload && (
              <span
                className="expense-card__pending-badge"
                title="Comprobante en cola para subir a Cloudinary cuando vuelva la conexión"
                aria-label="Comprobante pendiente de subida"
              >
                <IoTimeOutline aria-hidden="true" />
                <span>
                  {expense.isUploadingQueuedReceipt ? 'Subiendo foto…' : 'Foto en cola'}
                </span>
              </span>
            )}
          </div>
          <CategoryBadge category={expense.category} />
        </div>

        {displayThumbUrl && (
          <div
            className="expense-card__receipt"
            title={
              expense.hasPendingReceiptUpload
                ? 'Comprobante pendiente de subida a la nube'
                : 'Tiene comprobante adjunto'
            }
          >
            {showThumbnailImage ? (
              <img
                src={displayThumbUrl}
                alt={`Comprobante de ${title}`}
                className="expense-card__receipt-thumb"
                loading="lazy"
                decoding="async"
                onError={() => setFailedThumbnailUrl(displayThumbUrl)}
              />
            ) : (
              <span
                className="expense-card__receipt-fallback"
                aria-label="Tiene comprobante adjunto"
              >
                <IoAttachOutline aria-hidden="true" />
              </span>
            )}
          </div>
        )}

        <p className="expense-card__amount">{formatCurrency(expense.amount)}</p>
      </Link>
    </article>
  );
}
