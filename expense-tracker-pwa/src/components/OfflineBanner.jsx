import { IoCloudOfflineOutline, IoCloudUploadOutline } from 'react-icons/io5';
import { useExpenses } from '../context/ExpensesContext';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import './OfflineBanner.css';

export default function OfflineBanner() {
  const isOnline = useNetworkStatus();
  const { pendingReceiptCount } = useExpenses();

  if (!isOnline) {
    return (
      <div className="offline-banner" role="status" aria-live="polite">
        <IoCloudOfflineOutline className="offline-banner__icon" aria-hidden="true" />
        <span>
          Sin conexión — Los cambios
          {pendingReceiptCount > 0
            ? ` y ${pendingReceiptCount} comprobante(s) en cola`
            : ''}{' '}
          se sincronizarán al volver internet
        </span>
      </div>
    );
  }

  if (pendingReceiptCount > 0) {
    return (
      <div
        className="offline-banner offline-banner--syncing"
        role="status"
        aria-live="polite"
      >
        <IoCloudUploadOutline className="offline-banner__icon" aria-hidden="true" />
        <span>
          Sincronizando {pendingReceiptCount} comprobante(s) pendiente(s) con Cloudinary…
        </span>
      </div>
    );
  }

  return null;
}
