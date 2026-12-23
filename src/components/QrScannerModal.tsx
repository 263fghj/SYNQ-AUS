import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  ImageUp,
  RefreshCw,
  SwitchCamera,
  X,
} from 'lucide-react';
import { parseJoinPayload } from '../utils/clientHelpers';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (otp: string) => void;
}

type CameraStatus = 'initializing' | 'ready' | 'error';

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  open,
  onClose,
  onDetected,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<number>(0);
  const handledRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [status, setStatus] = useState<CameraStatus>('initializing');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [scanFeedback, setScanFeedback] = useState<string>('');

  const stopStream = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const handleDecodedValue = useCallback(
    (rawValue: string) => {
      if (handledRef.current) return;
      const parsed = parseJoinPayload(rawValue);
      if (!parsed) {
        setScanFeedback('QR detected, but it is not a Synq room code.');
        return;
      }
      handledRef.current = true;
      stopStream();
      onDetected(parsed.otp);
    },
    [onDetected, stopStream]
  );

  const scanFrame = useCallback(() => {
    if (!open || handledRef.current) return;
    const now = performance.now();
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (video && canvas && video.readyState >= 2 && video.videoWidth > 0 && now - lastScanRef.current > 150) {
      lastScanRef.current = now;
      const targetWidth = Math.min(video.videoWidth, 640);
      const scale = targetWidth / video.videoWidth;
      const targetHeight = Math.round(video.videoHeight * scale);
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
        const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (code?.data) {
          handleDecodedValue(code.data);
          if (handledRef.current) return;
        }
      }
    }

    rafRef.current = requestAnimationFrame(scanFrame);
  }, [handleDecodedValue, open]);

  const startCamera = useCallback(
    async (preferredFacing: 'environment' | 'user') => {
      stopStream();
      handledRef.current = false;
      setScanFeedback('');
      setStatus('initializing');
      setErrorMessage('');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStatus('error');
        setErrorMessage(
          'Camera access requires HTTPS or a supported mobile browser. You can upload a QR screenshot instead.'
        );
        return;
      }

      // Progressive constraints prevent black screens on phones where exact facingMode fails
      const constraintCandidates: MediaStreamConstraints[] = [
        {
          audio: false,
          video: {
            facingMode: { exact: preferredFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        {
          audio: false,
          video: {
            facingMode: { ideal: preferredFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        { audio: false, video: true },
      ];

      let acquiredStream: MediaStream | null = null;
      let lastError: unknown = null;

      for (const constraints of constraintCandidates) {
        try {
          acquiredStream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          lastError = err;
          if (
            err instanceof DOMException &&
            (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
          ) {
            break;
          }
        }
      }

      if (!acquiredStream) {
        const message =
          lastError instanceof DOMException &&
          (lastError.name === 'NotAllowedError' || lastError.name === 'PermissionDeniedError')
            ? 'Camera permission was denied. Allow camera access in your browser settings, then tap Retry.'
            : 'Unable to open a camera stream on this device. Try switching camera or uploading a QR image.';
        setStatus('error');
        setErrorMessage(message);
        return;
      }

      streamRef.current = acquiredStream;

      const videoTrack = acquiredStream.getVideoTracks()[0];
      if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
        try {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          setTorchSupported(Boolean(caps.torch));
        } catch {
          setTorchSupported(false);
        }
      }

      const video = videoRef.current;
      if (!video) {
        stopStream();
        return;
      }

      // Mobile-safe attributes are critical to avoid black screen on iOS Safari & Android WebView
      video.muted = true;
      video.playsInline = true;
      video.setAttribute('playsinline', 'true');
      video.setAttribute('webkit-playsinline', 'true');
      video.srcObject = acquiredStream;

      try {
        await new Promise<void>((resolve, reject) => {
          const timeoutId = window.setTimeout(() => {
            if (video.readyState >= 2) resolve();
            else reject(new Error('Camera stream timed out before delivering video frames.'));
          }, 4500);

          const onLoaded = () => {
            window.clearTimeout(timeoutId);
            resolve();
          };

          if (video.readyState >= 2) {
            onLoaded();
          } else {
            video.onloadedmetadata = onLoaded;
            video.oncanplay = onLoaded;
          }
        });

        await video.play();
        // Confirm real non-zero dimensions before hiding the loading overlay
        if (video.videoWidth === 0 || video.videoHeight === 0) {
          await new Promise((r) => window.setTimeout(r, 250));
        }
        if (video.videoWidth === 0) {
          throw new Error('Camera opened without video frames.');
        }

        setStatus('ready');
        rafRef.current = requestAnimationFrame(scanFrame);
      } catch {
        stopStream();
        setStatus('error');
        setErrorMessage(
          'Camera opened but returned a blank feed. Tap Retry Camera or upload a QR image below.'
        );
      }
    },
    [scanFrame, stopStream]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      return;
    }

    startCamera(facing);

    const handleVisibility = () => {
      if (document.hidden) {
        stopStream();
      } else if (open && !handledRef.current) {
        startCamera(facing);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      stopStream();
    };
  }, [open, facing, startCamera, stopStream]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setScanFeedback('Torch is unavailable on this camera lens.');
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const imgUrl = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image load failed'));
        img.src = imgUrl;
      });
      const canvas = canvasRef.current || document.createElement('canvas');
      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(data.data, data.width, data.height, { inversionAttempts: 'attemptBoth' });
      if (code?.data) {
        handleDecodedValue(code.data);
      } else {
        setScanFeedback('No readable QR code found in that image.');
      }
    } catch {
      setScanFeedback('Could not read the selected image.');
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Scan QR code"
    >
      <div className="relative flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Camera className="h-4 w-4 text-sky-400" />
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Scan Room QR Code
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {torchSupported && status === 'ready' && (
              <button
                type="button"
                onClick={toggleTorch}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                aria-label={torchOn ? 'Turn flash off' : 'Turn flash on'}
              >
                {torchOn ? <FlashlightOff className="h-4 w-4" /> : <Flashlight className="h-4 w-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFacing((prev) => (prev === 'environment' ? 'user' : 'environment'))}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
              aria-label="Switch camera"
            >
              <SwitchCamera className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
              }}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
              aria-label="Close scanner"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Camera viewport */}
        <div className="relative aspect-[3/4] max-h-[60vh] w-full overflow-hidden bg-slate-950">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`h-full w-full object-cover transition-opacity duration-200 ${
              status === 'ready' ? 'opacity-100' : 'opacity-0'
            }`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {status === 'ready' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-56 w-56 rounded-2xl border-2 border-sky-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
            </div>
          )}

          {status === 'initializing' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <RefreshCw className="h-6 w-6 animate-spin text-sky-400" />
              <p className="text-sm font-medium text-slate-200">Starting mobile camera...</p>
              <p className="text-xs text-slate-400">
                Using rear camera with automatic fallback to prevent blank feeds.
              </p>
            </div>
          )}

          {status === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-700 bg-slate-800">
                <CameraOff className="h-5 w-5 text-rose-400" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-100">Camera unavailable</p>
                <p className="text-xs leading-relaxed text-slate-400">{errorMessage}</p>
              </div>
              <button
                type="button"
                onClick={() => startCamera(facing)}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Camera
              </button>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="space-y-3 border-t border-slate-800 px-5 py-4">
          <p className="text-center text-xs text-slate-400">
            {scanFeedback || 'Point at a Synq web QR code or a v2.0.0 synq://join QR code.'}
          </p>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700"
            >
              <ImageUp className="h-4 w-4 text-sky-400" />
              Upload QR Image
            </button>
            <button
              type="button"
              onClick={() => startCamera(facing)}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Restart
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
