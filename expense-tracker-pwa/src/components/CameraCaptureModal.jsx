import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IoCameraOutline,
  IoCameraReverseOutline,
  IoClose,
  IoFolderOpenOutline,
} from 'react-icons/io5';
import './CameraCaptureModal.css';

function mapCameraError(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Permiso de cámara denegado. Habilitalo en el navegador o usá la cámara del sistema.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No encontramos una cámara disponible en este dispositivo.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'La cámara está siendo usada por otra aplicación.';
  }
  return 'No se pudo iniciar la cámara en vivo. Podés usar la captura del sistema como alternativa.';
}

function computeGuideCropRect(videoEl, guideEl) {
  const vw = videoEl.videoWidth;
  const vh = videoEl.videoHeight;
  if (!vw || !vh) {
    return null;
  }

  const videoRect = videoEl.getBoundingClientRect();
  const guideRect = guideEl?.getBoundingClientRect();
  if (!guideRect || !videoRect.width || !videoRect.height) {
    return { sx: 0, sy: 0, sw: vw, sh: vh };
  }

  // Con object-fit: cover el video se escala uniformemente con el factor mayor.
  const scale = Math.max(videoRect.width / vw, videoRect.height / vh);
  const renderedWidth = vw * scale;
  const renderedHeight = vh * scale;
  const offsetX = (renderedWidth - videoRect.width) / 2;
  const offsetY = (renderedHeight - videoRect.height) / 2;

  const relLeft = guideRect.left - videoRect.left + offsetX;
  const relTop = guideRect.top - videoRect.top + offsetY;

  const sx = Math.max(0, Math.round(relLeft / scale));
  const sy = Math.max(0, Math.round(relTop / scale));
  const sw = Math.min(vw - sx, Math.round(guideRect.width / scale));
  const sh = Math.min(vh - sy, Math.round(guideRect.height / scale));

  if (sw <= 64 || sh <= 64) {
    return { sx: 0, sy: 0, sw: vw, sh: vh };
  }

  return { sx, sy, sw, sh };
}

export default function CameraCaptureModal({
  open = false,
  onClose = () => {},
  onCapture = () => {},
  onFallbackSystemCamera,
}) {
  const dialogRef = useRef(null);
  const videoRef = useRef(null);
  const guideRef = useRef(null);
  const streamRef = useRef(null);
  const onCloseRef = useRef(onClose);

  const [facingMode, setFacingMode] = useState('environment');
  const [isStarting, setIsStarting] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [cameraError, setCameraError] = useState('');

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsReady(false);
  }, []);

  const startCameraStream = useCallback(
    async (preferredFacingMode) => {
      stopCameraStream();
      setCameraError('');

      if (
        typeof window === 'undefined' ||
        !window.isSecureContext ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError(
          'getUserMedia() requiere HTTPS (o localhost) y un navegador compatible.'
        );
        return;
      }

      setIsStarting(true);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: preferredFacingMode },
            width: { ideal: 1920 },
            height: { ideal: 1440 },
          },
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setIsReady(true);
      } catch (error) {
        setCameraError(mapCameraError(error));
      } finally {
        setIsStarting(false);
      }
    },
    [stopCameraStream]
  );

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
    if (!open) {
      stopCameraStream();
      return undefined;
    }

    startCameraStream(facingMode);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopCameraStream();
      } else if (document.visibilityState === 'visible' && open) {
        startCameraStream(facingMode);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      stopCameraStream();
    };
  }, [open, facingMode, startCameraStream, stopCameraStream]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const handleDialogClose = () => {
      stopCameraStream();
      onCloseRef.current();
    };

    dialog.addEventListener('close', handleDialogClose);
    return () => dialog.removeEventListener('close', handleDialogClose);
  }, [stopCameraStream]);

  const handleClose = () => {
    stopCameraStream();
    const dialog = dialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    } else {
      onCloseRef.current();
    }
  };

  const handleToggleFacingMode = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleCaptureFrame = async () => {
    const videoEl = videoRef.current;
    if (!videoEl || !isReady || isCapturing) return;

    const crop = computeGuideCropRect(videoEl, guideRef.current);
    if (!crop) {
      setCameraError('La cámara todavía no está lista para capturar.');
      return;
    }

    setIsCapturing(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = crop.sw;
      canvas.height = crop.sh;

      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('No se pudo capturar el fotograma del comprobante.');
      }

      context.drawImage(
        videoEl,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        0,
        0,
        crop.sw,
        crop.sh
      );

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (result) resolve(result);
            else reject(new Error('Error al codificar la captura de cámara.'));
          },
          'image/jpeg',
          0.92
        );
      });

      const capturedFile = new File([blob], `comprobante-${Date.now()}.jpg`, {
        type: 'image/jpeg',
      });

      stopCameraStream();
      onCapture(capturedFile);
      const dialog = dialogRef.current;
      if (dialog && dialog.open) {
        dialog.close();
      }
    } catch (error) {
      setCameraError(
        error instanceof Error ? error.message : 'No se pudo capturar la imagen.'
      );
    } finally {
      setIsCapturing(false);
    }
  };

  const handleSystemFallback = () => {
    handleClose();
    if (onFallbackSystemCamera) {
      onFallbackSystemCamera();
    }
  };

  if (!open) return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      className="camera-modal"
      aria-label="Capturar comprobante con recuadro guía"
    >
      <div className="camera-modal__viewport">
        <video
          ref={videoRef}
          className="camera-modal__video"
          autoPlay
          playsInline
          muted
        />

        <header className="camera-modal__topbar">
          <button
            type="button"
            className="camera-modal__icon-btn"
            onClick={handleClose}
            aria-label="Cerrar cámara"
          >
            <IoClose aria-hidden="true" />
          </button>
          <span className="camera-modal__badge">Encuadre de ticket</span>
          <button
            type="button"
            className="camera-modal__icon-btn"
            onClick={handleToggleFacingMode}
            disabled={isStarting || Boolean(cameraError)}
            aria-label="Cambiar entre cámara trasera y frontal"
          >
            <IoCameraReverseOutline aria-hidden="true" />
          </button>
        </header>

        <div className="camera-modal__overlay" aria-hidden="true">
          <div ref={guideRef} className="camera-modal__guide">
            <span className="camera-modal__corner camera-modal__corner--tl" />
            <span className="camera-modal__corner camera-modal__corner--tr" />
            <span className="camera-modal__corner camera-modal__corner--bl" />
            <span className="camera-modal__corner camera-modal__corner--br" />
          </div>
          <p className="camera-modal__hint">
            Alineá los bordes del ticket dentro del recuadro guía
          </p>
        </div>

        {(isStarting || cameraError) && (
          <div className="camera-modal__status-panel" role="status" aria-live="polite">
            {isStarting ? (
              <p className="camera-modal__status-text">Iniciando cámara…</p>
            ) : (
              <>
                <p className="camera-modal__error-text">{cameraError}</p>
                {onFallbackSystemCamera && (
                  <button
                    type="button"
                    className="camera-modal__fallback-btn"
                    onClick={handleSystemFallback}
                  >
                    <IoFolderOpenOutline aria-hidden="true" />
                    <span>Usar cámara del sistema / galería</span>
                  </button>
                )}
              </>
            )}
          </div>
        )}

        <footer className="camera-modal__controls">
          {onFallbackSystemCamera ? (
            <button
              type="button"
              className="camera-modal__secondary-btn"
              onClick={handleSystemFallback}
            >
              Sistema
            </button>
          ) : (
            <span className="camera-modal__spacer" />
          )}

          <button
            type="button"
            className="camera-modal__shutter"
            onClick={handleCaptureFrame}
            disabled={!isReady || isStarting || isCapturing || Boolean(cameraError)}
            aria-label="Capturar comprobante"
          >
            <span className="camera-modal__shutter-inner">
              <IoCameraOutline aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            className="camera-modal__secondary-btn"
            onClick={handleClose}
          >
            Cancelar
          </button>
        </footer>
      </div>
    </dialog>,
    document.body
  );
}
