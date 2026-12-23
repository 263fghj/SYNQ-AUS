import type { DevicePlatform } from '../types';

const CLIENT_ID_KEY = 'synq_client_id';
const DEVICE_NAME_KEY = 'synq_device_name';
const THEME_KEY = 'synq_theme';

export function getOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `synq-${Math.random().toString(36).slice(2, 12)}-${Date.now()}`;
    localStorage.setItem(CLIENT_ID_KEY, generated);
    return generated;
  } catch {
    return `synq-${Math.random().toString(36).slice(2, 12)}-${Date.now()}`;
  }
}

export function detectPlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent.toLowerCase();
  if (/android/.test(ua)) return 'android';
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/windows/.test(ua)) return 'windows';
  if (/macintosh|mac os x/.test(ua)) return 'macos';
  if (/linux/.test(ua)) return 'linux';
  return 'web';
}

export function getSavedDeviceName(): string {
  try {
    const saved = localStorage.getItem(DEVICE_NAME_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // ignore storage errors
  }
  const p = detectPlatform();
  const label: Record<DevicePlatform, string> = {
    windows: 'Windows Laptop',
    macos: 'MacBook',
    linux: 'Linux Laptop',
    android: 'Android Phone',
    ios: 'iPhone',
    web: 'Browser Device',
  };
  return label[p];
}

export function saveDeviceName(name: string): void {
  try {
    localStorage.setItem(DEVICE_NAME_KEY, name.trim());
  } catch {
    // ignore
  }
}

export function getSavedTheme(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

export function saveTheme(theme: 'dark' | 'light'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function parseJoinPayload(raw: string): { otp: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Bare 6-digit OTP
  if (/^\d{6}$/.test(trimmed)) {
    return { otp: trimmed };
  }

  // Native synq://join?ip=...&port=4444&otp=123456 or https://...?otp=123456
  try {
    const normalized = trimmed.startsWith('synq://')
      ? trimmed.replace('synq://', 'https://synq.local/')
      : trimmed;
    const url = new URL(normalized);
    const otp = url.searchParams.get('otp')?.trim();
    if (otp && /^\d{6}$/.test(otp)) {
      return { otp };
    }
  } catch {
    // Regex fallback for non-standard URLs
    const match = trimmed.match(/otp=(\d{6})/);
    if (match) return { otp: match[1] };
  }

  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRemaining(msRemaining: number): string {
  const totalSeconds = Math.max(0, Math.floor(msRemaining / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function platformLabel(platform: DevicePlatform): string {
  switch (platform) {
    case 'windows':
      return 'Windows';
    case 'macos':
      return 'macOS';
    case 'linux':
      return 'Linux';
    case 'android':
      return 'Android';
    case 'ios':
      return 'iOS';
    default:
      return 'Web';
  }
}

export function getWsUrl(): string {
  const configured = import.meta.env.VITE_WS_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim();
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}
