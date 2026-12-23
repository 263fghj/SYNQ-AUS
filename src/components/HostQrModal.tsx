import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Minus, Plus, X } from 'lucide-react';
import { MAX_DEVICE_LIMIT, MIN_DEVICE_LIMIT } from '../types';

interface HostQrModalProps {
  open: boolean;
  onClose: () => void;
  roomName: string;
  otp: string;
  currentCount: number;
  maxParticipants: number;
  isHost: boolean;
  onUpdateLimit: (nextLimit: number) => void;
}

export const HostQrModal: React.FC<HostQrModalProps> = ({
  open,
  onClose,
  roomName,
  otp,
  currentCount,
  maxParticipants,
  isHost,
  onUpdateLimit,
}) => {
  const [qrMode, setQrMode] = useState<'web' | 'native'>('web');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedField, setCopiedField] = useState<'otp' | 'link' | null>(null);

  const webJoinUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?otp=${otp}` : `/?otp=${otp}`;
  const nativeJoinUrl = `synq://join?otp=${otp}&name=${encodeURIComponent(roomName)}&port=4444`;
  const activePayload = qrMode === 'web' ? webJoinUrl : nativeJoinUrl;

  useEffect(() => {
    if (!open || !otp) return;
    let cancelled = false;
    QRCode.toDataURL(activePayload, {
      width: 260,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, otp, activePayload]);

  const copyText = async (value: string, field: 'otp' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Share room"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Share Room Access
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {roomName} · {currentCount}/{maxParticipants} connected
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Close share dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* QR mode switch */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setQrMode('web')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                qrMode === 'web'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Cross-Network Link QR
            </button>
            <button
              type="button"
              onClick={() => setQrMode('native')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                qrMode === 'native'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              synq:// Deep Link QR
            </button>
          </div>

          <div className="flex flex-col items-center gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for room ${otp}`}
                  className="h-48 w-48"
                />
              ) : (
                <div className="flex h-48 w-48 items-center justify-center text-xs text-slate-500">
                  Generating QR...
                </div>
              )}
            </div>
            <p className="text-center text-xs text-slate-500 dark:text-slate-400">
              {qrMode === 'web'
                ? 'Works across separate Wi-Fi networks, Ethernet, and mobile hotspots.'
                : 'Deep-link format for the Synq mobile app scanner.'}
            </p>
          </div>

          {/* OTP + Copy */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">6-digit room OTP</p>
              <p className="font-mono text-2xl font-semibold tracking-[0.2em] text-slate-900 tabular-nums dark:text-sky-400">
                {otp}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyText(otp, 'otp')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {copiedField === 'otp' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy OTP
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => copyText(webJoinUrl, 'link')}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
          >
            {copiedField === 'link' ? (
              <>
                <Check className="h-4 w-4" />
                Join Link Copied
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copy Cross-Network Join Link
              </>
            )}
          </button>

          {/* Host-adjustable device limit right in share modal */}
          {isHost && (
            <div className="flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
              <div>
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  Max device limit (5–10)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Synced live to every connected device
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={maxParticipants <= Math.max(MIN_DEVICE_LIMIT, currentCount)}
                  onClick={() => onUpdateLimit(maxParticipants - 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  aria-label="Decrease device limit"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-8 text-center font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {maxParticipants}
                </span>
                <button
                  type="button"
                  disabled={maxParticipants >= MAX_DEVICE_LIMIT}
                  onClick={() => onUpdateLimit(maxParticipants + 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  aria-label="Increase device limit"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
