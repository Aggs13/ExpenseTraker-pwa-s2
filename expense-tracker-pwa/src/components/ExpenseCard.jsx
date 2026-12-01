import { useState } from 'react';
import { Link } from 'react-router-dom';
import { IoAttachOutline, IoCloudUploadOutline } from 'react-icons/io5';
import CategoryBadge from './CategoryBadge';
import CategoryIcon from './CategoryIcon';
import { getCategoryMeta } from '../data/categories';
import { getReceiptThumbnail } from '../services/cloudinary';
import { formatCurrency } from '../utils/format';
import './ExpenseCard.css';

// Tarjeta reutilizable de un gasto. Navega al detalle usando el id en la URL.
export default function ExpenseCard({ expense }) {
  const [failedThumbnailUrl, setFailedThumbnailUrl] = useState(null);

  if (!expense) return null;

  const { variant } = getCategoryMeta(expense.category);
  const title = expense.title ?? expense.name ?? expense.nombre;
  const thumbnailUrl = getReceiptThumbnail(expense.receiptUrl, 200);
  const showThumbnailImage = Boolean(thumbnailUrl) && failedThumbnailUrl !== thumbnailUrl;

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
          </div>
          <CategoryBadge category={expense.category} />
        </div>

        {thumbnailUrl && (
          <div className="expense-card__receipt" title="Tiene comprobante adjunto">
            {showThumbnailImage ? (
              <img
                src={thumbnailUrl}
                alt={`Comprobante de ${title}`}
                className="expense-card__receipt-thumb"
                loading="lazy"
                decoding="async"
                onError={() => setFailedThumbnailUrl(thumbnailUrl)}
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
