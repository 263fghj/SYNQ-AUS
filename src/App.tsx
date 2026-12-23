import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import {
  Ban,
  Check,
  ClipboardCopy,
  Clock,
  Code2,
  Copy,
  Download,
  FileText,
  LogOut,
  Menu,
  Minus,
  Moon,
  Paperclip,
  Plus,
  QrCode,
  Send,
  Shield,
  Sun,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_DEVICE_LIMIT,
  MAX_DEVICE_LIMIT,
  MAX_FILE_BYTES,
  MAX_TEXT_LENGTH,
  MIN_DEVICE_LIMIT,
  USER_COLORS,
  type AppView,
  type ConnectionState,
  type FileAttachment,
  type MsgType,
  type Participant,
  type RoomSnapshot,
  type SynqMessage,
} from './types';
import {
  detectPlatform,
  formatBytes,
  formatRemaining,
  formatTime,
  getOrCreateClientId,
  getSavedDeviceName,
  getSavedTheme,
  getWsUrl,
  parseJoinPayload,
  platformLabel,
  saveDeviceName,
  saveTheme,
} from './utils/clientHelpers';
import { QrScannerModal } from './components/QrScannerModal';
import { HostQrModal } from './components/HostQrModal';
import { VantaBirdsHero } from './components/VantaBirdsHero';
import { MouseTrackerLayer } from './components/MouseTrackerLayer';
import { TiltCard3D } from './components/TiltCard3D';
import { OrbitalDepthRings } from './components/OrbitalDepthRings';

gsap.registerPlugin(ScrollTrigger);

interface ToastNotice {
  id: number;
  text: string;
  tone: 'info' | 'error' | 'success';
}

export default function App() {
  const clientId = useMemo(() => getOrCreateClientId(), []);
  const myPlatform = useMemo(() => detectPlatform(), []);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => getSavedTheme());
  const [view, setView] = useState<AppView>('entry');
  const [deviceName, setDeviceName] = useState<string>(() => getSavedDeviceName());

  // Setup forms
  const [roomNameInput, setRoomNameInput] = useState<string>('Project Sync');
  const [setupLimit, setSetupLimit] = useState<number>(DEFAULT_DEVICE_LIMIT);
  const [otpInput, setOtpInput] = useState<string>('');
  const [setupError, setSetupError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Live WebSocket & Room state
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());

  // Composer & Workspace controls
  const [composerMode, setComposerMode] = useState<'text' | 'code'>('text');
  const [draftText, setDraftText] = useState<string>('');
  const [recipientIds, setRecipientIds] = useState<string[]>([]);
  const [clipboardDraft, setClipboardDraft] = useState<string>('');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [qrOpen, setQrOpen] = useState<boolean>(false);
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const activeOtpRef = useRef<string | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const deviceNameRef = useRef<string>(deviceName);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const toastCounterRef = useRef<number>(1);
  const autoJoinedFromUrlRef = useRef<boolean>(false);
  const lenisRef = useRef<Lenis | null>(null);
  const pageContainerRef = useRef<HTMLDivElement | null>(null);

  deviceNameRef.current = deviceName;
  activeOtpRef.current = room?.otp ?? null;

  // Initialize Lenis smooth scrolling synced with GSAP ScrollTrigger outside locked workspace view
  useEffect(() => {
    if (view === 'workspace') {
      lenisRef.current?.destroy();
      lenisRef.current = null;
      return;
    }

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.25,
    });
    lenisRef.current = lenis;

    lenis.on('scroll', ScrollTrigger.update);

    const updateLenis = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(updateLenis);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(updateLenis);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [view]);

  // Smooth scroll helper so navigation links always land cleanly on sections
  const scrollToSection = useCallback((sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (!el) return;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(el, { offset: -64, duration: 0.95 });
    } else {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const navigateAndScrollTop = useCallback((nextView: AppView) => {
    setSetupError('');
    setView(nextView);
    window.requestAnimationFrame(() => {
      if (lenisRef.current) {
        lenisRef.current.scrollTo(0, { immediate: true });
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
      ScrollTrigger.refresh();
    });
  }, []);

  // GSAP load animation for main heading + ScrollTrigger reveal for sections
  useEffect(() => {
    if (view === 'workspace') return;
    const scope = pageContainerRef.current;
    if (!scope) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();

      mm.add(
        {
          isDesktop: '(min-width: 768px)',
          isMobile: '(max-width: 767px)',
        },
        (context) => {
          const { isMobile } = context.conditions as { isDesktop: boolean; isMobile: boolean };
          const headingY = isMobile ? 16 : 26;
          const sectionY = isMobile ? 18 : 30;

          const heroHeading = scope.querySelector('[data-gsap-hero-heading]');
          if (heroHeading) {
            gsap.fromTo(
              heroHeading,
              { opacity: 0, y: headingY },
              {
                opacity: 1,
                y: 0,
                duration: isMobile ? 0.55 : 0.72,
                ease: 'power3.out',
                clearProps: 'transform,opacity',
              }
            );
          }

          const heroItems = scope.querySelectorAll('[data-gsap-hero-item]');
          if (heroItems.length > 0) {
            gsap.fromTo(
              heroItems,
              { opacity: 0, y: isMobile ? 12 : 18 },
              {
                opacity: 1,
                y: 0,
                duration: isMobile ? 0.45 : 0.6,
                stagger: 0.08,
                delay: 0.12,
                ease: 'power2.out',
                clearProps: 'transform,opacity',
              }
            );
          }

          const revealSections = gsap.utils.toArray<HTMLElement>(
            scope.querySelectorAll('[data-gsap-reveal]')
          );
          revealSections.forEach((section) => {
            gsap.fromTo(
              section,
              { opacity: 0, y: sectionY },
              {
                opacity: 1,
                y: 0,
                duration: isMobile ? 0.5 : 0.68,
                ease: 'power2.out',
                clearProps: 'transform,opacity',
                scrollTrigger: {
                  trigger: section,
                  start: 'top 88%',
                  once: true,
                },
              }
            );
          });

          // Scroll-scrubbed 3D depth parallax & progress bar on the entry stage
          const scrollTrack = scope.querySelector('[data-gsap-scroll-track]');
          const scrollBar = scope.querySelector('[data-gsap-scroll-bar]');
          if (scrollTrack && scrollBar) {
            gsap.fromTo(
              scrollBar,
              { scaleX: 0 },
              {
                scaleX: 1,
                ease: 'none',
                scrollTrigger: {
                  trigger: scrollTrack,
                  start: 'top top',
                  end: 'bottom bottom',
                  scrub: 0.25,
                },
              }
            );
          }

          if (scrollTrack) {
            const stageHeadline = scope.querySelector('[data-gsap-scroll-headline]');
            if (stageHeadline) {
              gsap.to(stageHeadline, {
                y: isMobile ? -22 : -42,
                scale: 1.06,
                rotateX: isMobile ? 6 : 12,
                transformPerspective: 900,
                ease: 'none',
                scrollTrigger: {
                  trigger: scrollTrack,
                  start: 'top top',
                  end: 'bottom bottom',
                  scrub: 0.6,
                },
              });
            }

            const stageCards = scope.querySelector('[data-gsap-scroll-cards]');
            if (stageCards) {
              gsap.to(stageCards, {
                y: isMobile ? -12 : -28,
                scale: 1.045,
                ease: 'none',
                scrollTrigger: {
                  trigger: scrollTrack,
                  start: 'top top',
                  end: 'bottom bottom',
                  scrub: 0.6,
                },
              });
            }

            const outerRing = scope.querySelector('[data-gsap-orbit="outer"]');
            const midRing = scope.querySelector('[data-gsap-orbit="middle"]');
            const innerRing = scope.querySelector('[data-gsap-orbit="inner"]');
            if (outerRing) {
              gsap.to(outerRing, {
                rotateZ: 120,
                rotateX: 54,
                ease: 'none',
                scrollTrigger: {
                  trigger: scrollTrack,
                  start: 'top top',
                  end: 'bottom bottom',
                  scrub: 0.8,
                },
              });
            }
            if (midRing) {
              gsap.to(midRing, {
                rotateZ: -150,
                rotateY: 32,
                ease: 'none',
                scrollTrigger: {
                  trigger: scrollTrack,
                  start: 'top top',
                  end: 'bottom bottom',
                  scrub: 0.8,
                },
              });
            }
            if (innerRing) {
              gsap.to(innerRing, {
                rotateZ: 180,
                scale: 1.18,
                ease: 'none',
                scrollTrigger: {
                  trigger: scrollTrack,
                  start: 'top top',
                  end: 'bottom bottom',
                  scrub: 0.7,
                },
              });
            }
          }
        }
      );

      ScrollTrigger.refresh();
    }, scope);

    return () => {
      ctx.revert();
    };
  }, [view]);

  const pushToast = useCallback((text: string, tone: ToastNotice['tone'] = 'info') => {
    const id = toastCounterRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  // Apply dual-theme class cleanly on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  // 1-second timer tick for session countdown
  useEffect(() => {
    if (!room) return;
    const id = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [room]);

  // Sync incoming room clipboard into draft input when updated remotely
  useEffect(() => {
    if (room && room.clipboardUpdatedAt > 0) {
      setClipboardDraft(room.clipboardText);
    }
  }, [room?.clipboardUpdatedAt, room?.clipboardText]);

  // Scroll feed to latest message
  useEffect(() => {
    if (view === 'workspace') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [room?.messages.length, view]);

  const sendSocket = useCallback((payload: Record<string, unknown>): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    ws.send(JSON.stringify(payload));
    return true;
  }, []);

  const connectWebSocket = useCallback(() => {
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    setConnectionState(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');
    const ws = new WebSocket(getWsUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      reconnectAttemptRef.current = 0;
      setConnectionState('connected');

      // Rejoin automatically after network switch or transient disconnect
      if (activeOtpRef.current) {
        ws.send(
          JSON.stringify({
            type: 'room:join',
            otp: activeOtpRef.current,
            clientId,
            name: deviceNameRef.current.trim() || 'Device',
            platform: myPlatform,
          })
        );
      }
    };

    ws.onmessage = (event) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(event.data));
      } catch {
        return;
      }

      const type = String(data.type || '');

      if (type === 'room:joined') {
        const snapshot = data.room as RoomSnapshot;
        setRoom(snapshot);
        setClipboardDraft(snapshot.clipboardText || '');
        setIsSubmitting(false);
        setSetupError('');
        setView('workspace');
        return;
      }

      if (type === 'participants:updated') {
        const participants = data.participants as Participant[];
        const maxParticipants = Number(data.maxParticipants) || DEFAULT_DEVICE_LIMIT;
        const hostClientId = String(data.hostClientId || '');
        setRoom((prev) =>
          prev ? { ...prev, participants, maxParticipants, hostClientId } : prev
        );
        setRecipientIds((prev) =>
          prev.filter((id) => participants.some((p) => p.clientId === id && p.clientId !== clientId))
        );
        return;
      }

      if (type === 'room:limit_updated') {
        const nextLimit = Number(data.maxParticipants) || DEFAULT_DEVICE_LIMIT;
        setRoom((prev) => (prev ? { ...prev, maxParticipants: nextLimit } : prev));
        pushToast(`Room limit updated to ${nextLimit} devices.`, 'info');
        return;
      }

      if (type === 'room:extended') {
        const expiresAt = Number(data.expiresAt);
        setRoom((prev) => (prev && Number.isFinite(expiresAt) ? { ...prev, expiresAt } : prev));
        pushToast('Room extended by 10 minutes.', 'success');
        return;
      }

      if (type === 'message:created') {
        const message = data.message as SynqMessage;
        setRoom((prev) => {
          if (!prev) return prev;
          // Idempotent guard against duplicate delivery
          if (prev.messages.some((m) => m.id === message.id)) return prev;
          return { ...prev, messages: [...prev.messages, message] };
        });
        return;
      }

      if (type === 'message:deleted') {
        const messageId = String(data.messageId || '');
        setRoom((prev) =>
          prev
            ? { ...prev, messages: prev.messages.filter((m) => m.id !== messageId) }
            : prev
        );
        return;
      }

      if (type === 'clipboard:updated') {
        const text = String(data.text || '');
        const updatedBy = String(data.updatedBy || '');
        const updatedAt = Number(data.updatedAt) || Date.now();
        setRoom((prev) =>
          prev
            ? {
                ...prev,
                clipboardText: text,
                clipboardUpdatedBy: updatedBy,
                clipboardUpdatedAt: updatedAt,
              }
            : prev
        );
        setClipboardDraft(text);
        if (updatedBy && updatedBy !== deviceNameRef.current) {
          pushToast(`Clipboard synced from ${updatedBy}.`, 'info');
        }
        return;
      }

      if (type === 'room:kicked' || type === 'room:blocked' || type === 'room:ended') {
        const msg = String(data.message || 'Disconnected from room.');
        setRoom(null);
        setRecipientIds([]);
        setQrOpen(false);
        setSidebarOpen(false);
        setView('entry');
        pushToast(msg, 'error');
        return;
      }

      if (type === 'error') {
        const msg = String(data.message || 'Request failed.');
        setIsSubmitting(false);
        if (activeOtpRef.current) {
          pushToast(msg, 'error');
        } else {
          setSetupError(msg);
        }
      }
    };

    ws.onclose = () => {
      wsRef.current = null;
      setConnectionState('disconnected');
      const delay = Math.min(8000, 1000 * Math.pow(1.6, reconnectAttemptRef.current));
      reconnectAttemptRef.current += 1;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      reconnectTimerRef.current = window.setTimeout(() => {
        connectWebSocket();
      }, delay);
    };

    ws.onerror = () => {
      // onclose handles retry
    };
  }, [clientId, myPlatform, pushToast]);

  // Connect WebSocket immediately on mount + heartbeat keepalive every 15s
  useEffect(() => {
    connectWebSocket();
    const pingId = window.setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping' }));
      }
    }, 15_000);

    return () => {
      window.clearInterval(pingId);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [connectWebSocket]);

  const joinRoomWithOtp = useCallback(
    (rawOtp: string) => {
      const cleaned = rawOtp.replace(/\D/g, '').slice(0, 6);
      if (cleaned.length !== 6) {
        setSetupError('Enter a valid 6-digit room OTP.');
        return;
      }
      const trimmedName = deviceName.trim() || 'Device';
      saveDeviceName(trimmedName);
      setSetupError('');
      setIsSubmitting(true);

      const sent = sendSocket({
        type: 'room:join',
        otp: cleaned,
        clientId,
        name: trimmedName,
        platform: myPlatform,
      });

      if (!sent) {
        setIsSubmitting(false);
        setSetupError('Still connecting to sync server. Please try again in a moment.');
        connectWebSocket();
      }
    },
    [clientId, connectWebSocket, deviceName, myPlatform, sendSocket]
  );

  // Auto-fill and join if opened via cross-network QR link (/?otp=123456)
  useEffect(() => {
    if (autoJoinedFromUrlRef.current || connectionState !== 'connected' || room) return;
    const params = new URLSearchParams(window.location.search);
    const urlOtp = params.get('otp')?.replace(/\D/g, '');
    if (urlOtp && urlOtp.length === 6) {
      autoJoinedFromUrlRef.current = true;
      setOtpInput(urlOtp);
      setView('joinSetup');
      // Preflight status check before joining
      fetch(`/api/rooms/${urlOtp}/status`)
        .then((res) => (res.ok ? res.json() : null))
        .then((status) => {
          if (status?.exists) {
            joinRoomWithOtp(urlOtp);
          } else {
            setSetupError('The room in this link has ended or does not exist.');
          }
        })
        .catch(() => {
          setSetupError('Unable to check room status. Try entering the OTP manually.');
        });
    }
  }, [connectionState, joinRoomWithOtp, room]);

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = deviceName.trim() || 'Device';
    const trimmedRoom = roomNameInput.trim() || 'Synq Room';
    saveDeviceName(trimmedName);
    setSetupError('');
    setIsSubmitting(true);

    const sent = sendSocket({
      type: 'room:create',
      clientId,
      name: trimmedName,
      roomName: trimmedRoom,
      platform: myPlatform,
      maxParticipants: setupLimit,
    });

    if (!sent) {
      setIsSubmitting(false);
      setSetupError('Still connecting to sync server. Please retry in a moment.');
      connectWebSocket();
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    joinRoomWithOtp(otpInput);
  };

  const handleQrDetected = useCallback(
    (detectedOtp: string) => {
      setScannerOpen(false);
      setOtpInput(detectedOtp);
      setView('joinSetup');
      joinRoomWithOtp(detectedOtp);
    },
    [joinRoomWithOtp]
  );

  const handleUpdateLimit = (nextLimit: number) => {
    if (!room) return;
    const clamped = Math.max(MIN_DEVICE_LIMIT, Math.min(MAX_DEVICE_LIMIT, nextLimit));
    if (clamped < room.participants.length) {
      pushToast(
        `Cannot lower limit to ${clamped} while ${room.participants.length} devices are connected.`,
        'error'
      );
      return;
    }
    sendSocket({ type: 'room:update_limit', maxParticipants: clamped });
  };

  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!room) return;
    const trimmed = draftText.trim();
    if (!trimmed) return;
    const msgId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const ok = sendSocket({
      type: 'message:send',
      id: msgId,
      msgType: composerMode as MsgType,
      content: draftText.slice(0, MAX_TEXT_LENGTH),
      recipientIds,
    });
    if (ok) {
      setDraftText('');
    } else {
      pushToast('Offline — waiting to reconnect.', 'error');
    }
  };

  const sendFileObject = async (file: File) => {
    if (!room) return;
    if (file.size > MAX_FILE_BYTES) {
      pushToast(`"${file.name}" exceeds the 10 MB cross-network limit.`, 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const attachment: FileAttachment = {
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        dataUrl,
      };
      const ok = sendSocket({
        type: 'message:send',
        id:
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        msgType: 'file',
        content: file.name,
        recipientIds,
        file: attachment,
      });
      if (ok) {
        pushToast(`Sent ${file.name} (${formatBytes(file.size)}).`, 'success');
      } else {
        pushToast('Offline — could not send file.', 'error');
      }
    };
    reader.onerror = () => pushToast('Could not read selected file.', 'error');
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    files.forEach((f) => {
      void sendFileObject(f);
    });
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const files = Array.from(e.dataTransfer.files || []);
    files.forEach((f) => {
      void sendFileObject(f);
    });
  };

  const handleSyncClipboard = () => {
    if (!room) return;
    const ok = sendSocket({ type: 'clipboard:update', text: clipboardDraft.slice(0, MAX_TEXT_LENGTH) });
    if (ok) {
      pushToast('Shared clipboard synced across all devices.', 'success');
    }
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      pushToast('Clipboard access was blocked by browser.', 'error');
    }
  };

  const handleLeaveRoom = () => {
    sendSocket({ type: 'room:leave' });
    setRoom(null);
    setRecipientIds([]);
    setQrOpen(false);
    setSidebarOpen(false);
    setView('entry');
    if (window.location.search.includes('otp=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const isHost = Boolean(room && room.hostClientId === clientId);
  const msRemaining = room ? Math.max(0, room.expiresAt - nowTs) : 0;

  // Toggle recipient for private message targeting
  const toggleRecipient = (id: string) => {
    setRecipientIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // --- Shared Sidebar Content (used on desktop & mobile drawer) ---
  const renderSidebarContent = () => {
    if (!room) return null;
    return (
      <div className="flex h-full flex-col">
        {/* Room summary */}
        <div className="border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {room.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                OTP <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-sky-400">{room.otp}</span> ·{' '}
                <span className="font-mono tabular-nums">{formatRemaining(msRemaining)}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              aria-label="Show QR code"
            >
              <QrCode className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="flex-1 rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
            >
              Invite Device
            </button>
            {isHost && (
              <button
                type="button"
                onClick={() => sendSocket({ type: 'room:extend' })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Clock className="h-3.5 w-3.5" />
                +10m
              </button>
            )}
          </div>
        </div>

        {/* Host-adjustable Device Limit (5 to 10) */}
        <div className="border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Room Capacity
            </span>
            <span className="font-mono text-xs font-semibold text-sky-600 tabular-nums dark:text-sky-400">
              {room.participants.length}/{room.maxParticipants}
            </span>
          </div>

          {isHost ? (
            <div className="mt-3 space-y-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={room.maxParticipants <= Math.max(MIN_DEVICE_LIMIT, room.participants.length)}
                  onClick={() => handleUpdateLimit(room.maxParticipants - 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  aria-label="Decrease room limit"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <input
                  type="range"
                  min={MIN_DEVICE_LIMIT}
                  max={MAX_DEVICE_LIMIT}
                  step={1}
                  value={room.maxParticipants}
                  onChange={(e) => handleUpdateLimit(Number(e.target.value))}
                  className="h-1.5 flex-1 cursor-pointer accent-sky-500"
                  aria-label="Adjust maximum devices from 5 to 10"
                />
                <button
                  type="button"
                  disabled={room.maxParticipants >= MAX_DEVICE_LIMIT}
                  onClick={() => handleUpdateLimit(room.maxParticipants + 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  aria-label="Increase room limit"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex justify-between font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                <span>Min {MIN_DEVICE_LIMIT}</span>
                <span>Host limit: {room.maxParticipants}</span>
                <span>Max {MAX_DEVICE_LIMIT}</span>
              </div>
            </div>
          ) : (
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Host can adjust between 5 and 10 devices.
            </p>
          )}
        </div>

        {/* Participant list */}
        <div data-lenis-prevent className="flex-1 overflow-y-auto p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Connected Devices
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Click to DM
            </span>
          </div>
          <div className="space-y-1">
            {room.participants.map((p) => {
              const color = USER_COLORS[p.colorIndex % USER_COLORS.length];
              const isMe = p.clientId === clientId;
              const isSelected = recipientIds.includes(p.clientId);
              return (
                <div
                  key={p.clientId}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors ${
                    isSelected
                      ? 'bg-sky-500/15 ring-1 ring-sky-500/40'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <button
                    type="button"
                    disabled={isMe}
                    onClick={() => toggleRecipient(p.clientId)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left disabled:cursor-default"
                  >
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-semibold text-slate-950"
                      style={{ backgroundColor: color }}
                    >
                      {p.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {p.name}
                        {isMe ? ' (You)' : ''}
                      </p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {platformLabel(p.platform)}
                        {p.isHost ? ' · Host' : ''}
                      </p>
                    </div>
                  </button>
                  {isHost && !isMe && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          sendSocket({ type: 'room:kick', targetClientId: p.clientId })
                        }
                        className="flex h-7 w-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-200 hover:text-amber-500 dark:hover:bg-slate-700"
                        title="Remove device"
                        aria-label={`Remove ${p.name}`}
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          sendSocket({ type: 'room:block', targetClientId: p.clientId })
                        }
                        className="flex h-7 w-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-200 hover:text-rose-500 dark:hover:bg-slate-700"
                        title="Block device"
                        aria-label={`Block ${p.name}`}
                      >
                        <Ban className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Shared Clipboard */}
        <div className="border-t border-slate-200 p-4 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Shared Clipboard
            </span>
            {room.clipboardText && (
              <button
                type="button"
                onClick={() => handleCopy(room.clipboardText, 'clipboard')}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 hover:text-sky-500 dark:text-sky-400"
              >
                {copiedId === 'clipboard' ? (
                  <>
                    <Check className="h-3 w-3" />
                    Copied
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="h-3 w-3" />
                    Copy
                  </>
                )}
              </button>
            )}
          </div>
          <textarea
            value={clipboardDraft}
            onChange={(e) => setClipboardDraft(e.target.value)}
            rows={2}
            placeholder="Paste text to sync across networks..."
            className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-xs text-slate-800 outline-none transition-colors focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          />
          <button
            type="button"
            onClick={handleSyncClipboard}
            className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Sync Clipboard
          </button>
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          <button
            type="button"
            onClick={isHost ? () => sendSocket({ type: 'room:end' }) : handleLeaveRoom}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            {isHost ? 'End Room' : 'Leave'}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={pageContainerRef}
      className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100"
    >
      {/* Global live mouse-tracking glow and damped precision ring */}
      <MouseTrackerLayer theme={theme} />

      {/* Minimal Header (no extra options) */}
      {view !== 'workspace' && (
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 dark:border-slate-800 dark:bg-slate-950/95">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
            <button
              type="button"
              onClick={() => {
                if (view === 'entry') scrollToSection('overview');
                else navigateAndScrollTop('entry');
              }}
              className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-100"
            >
              Synq Workspace
            </button>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle light or dark mode"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
          {/* Scroll-linked progress hairline */}
          {view === 'entry' && (
            <div
              aria-hidden="true"
              data-gsap-scroll-bar
              className="h-[2px] w-full origin-left bg-gradient-to-r from-sky-500 to-cyan-400"
              style={{ transform: 'scaleX(0)' }}
            />
          )}
        </header>
      )}

      {/* ENTRY VIEW: ONLY CREATE ROOM & JOIN ROOM WITH 3D SCROLL + MOUSE TRACKING */}
      {view === 'entry' && (
        <main data-gsap-scroll-track className="relative min-h-[155vh]">
          <div className="sticky top-16 h-[calc(100svh-4rem)] w-full">
            <VantaBirdsHero
              theme={theme}
              className="flex h-full w-full items-center justify-center"
            >
              <OrbitalDepthRings theme={theme} />

              <div
                style={{ perspective: '1200px' }}
                className="relative z-10 mx-auto w-full max-w-2xl px-4 py-12 text-center sm:px-6"
              >
                <div data-gsap-scroll-headline className="will-change-transform">
                  <h1
                    data-gsap-hero-heading
                    className="font-display text-[clamp(2.4rem,5.5vw,4rem)] font-bold leading-[1.06] tracking-tight text-slate-900 [text-wrap:balance] dark:text-slate-100"
                  >
                    Synq Workspace
                  </h1>
                </div>

                <div
                  data-gsap-hero-item
                  data-gsap-scroll-cards
                  className="mt-10 grid grid-cols-1 gap-5 will-change-transform sm:grid-cols-2"
                >
                  <TiltCard3D
                    asButton
                    maxTilt={12}
                    magneticStrength={12}
                    glareColor="rgba(255, 255, 255, 0.34)"
                    onClick={() => navigateAndScrollTop('hostSetup')}
                    ariaLabel="Create Room"
                    className="flex min-h-[138px] flex-col items-center justify-center gap-2.5 rounded-2xl bg-sky-500 px-8 py-7 text-slate-950 shadow-xl shadow-sky-500/20"
                  >
                    <Plus className="h-7 w-7" />
                    <span className="font-display text-lg font-bold whitespace-nowrap">
                      Create Room
                    </span>
                  </TiltCard3D>

                  <TiltCard3D
                    asButton
                    maxTilt={12}
                    magneticStrength={12}
                    glareColor={
                      theme === 'dark'
                        ? 'rgba(56, 189, 248, 0.25)'
                        : 'rgba(2, 132, 199, 0.16)'
                    }
                    onClick={() => navigateAndScrollTop('joinSetup')}
                    ariaLabel="Join Room"
                    className="flex min-h-[138px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-slate-300 bg-white/95 px-8 py-7 text-slate-900 shadow-xl shadow-slate-950/10 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100 dark:shadow-slate-950/40"
                  >
                    <Users className="h-7 w-7 text-sky-500" />
                    <span className="font-display text-lg font-bold whitespace-nowrap">
                      Join Room
                    </span>
                  </TiltCard3D>
                </div>
              </div>
            </VantaBirdsHero>
          </div>
        </main>
      )}

      {/* HOST SETUP VIEW */}
      {view === 'hostSetup' && (
        <main data-gsap-reveal className="mx-auto flex max-w-lg flex-col px-4 py-12 sm:px-6">
          <TiltCard3D
            maxTilt={3}
            magneticStrength={0}
            glareColor={theme === 'dark' ? 'rgba(56, 189, 248, 0.10)' : 'rgba(2, 132, 199, 0.06)'}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900"
          >
            <h1 data-gsap-hero-heading className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Create Sync Room
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Devices on any Wi-Fi, Ethernet, or hotspot network can join automatically.
            </p>

            <form onSubmit={handleCreateRoom} className="mt-6 space-y-5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Your device name
                </label>
                <input
                  type="text"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  maxLength={40}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Room name
                </label>
                <input
                  type="text"
                  value={roomNameInput}
                  onChange={(e) => setRoomNameInput(e.target.value)}
                  maxLength={50}
                  required
                  placeholder="Project Sync"
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {/* Host-adjustable 5 to 10 device limit */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Maximum Devices (Host Adjustable)
                  </span>
                  <span className="font-mono text-sm font-semibold text-sky-600 tabular-nums dark:text-sky-400">
                    {setupLimit} devices
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <button
                    type="button"
                    disabled={setupLimit <= MIN_DEVICE_LIMIT}
                    onClick={() => setSetupLimit((n) => Math.max(MIN_DEVICE_LIMIT, n - 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    aria-label="Decrease max devices"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    type="range"
                    min={MIN_DEVICE_LIMIT}
                    max={MAX_DEVICE_LIMIT}
                    step={1}
                    value={setupLimit}
                    onChange={(e) => setSetupLimit(Number(e.target.value))}
                    className="h-1.5 flex-1 cursor-pointer accent-sky-500"
                  />
                  <button
                    type="button"
                    disabled={setupLimit >= MAX_DEVICE_LIMIT}
                    onClick={() => setSetupLimit((n) => Math.min(MAX_DEVICE_LIMIT, n + 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    aria-label="Increase max devices"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Choose between 5 and 10 devices. You can change this anytime while the room is live.
                </p>
              </div>

              {setupError && <p className="text-xs text-rose-500">{setupError}</p>}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setView('entry')}
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-50"
                >
                  {isSubmitting ? 'Creating Room...' : 'Start Room'}
                </button>
              </div>
            </form>
          </TiltCard3D>
        </main>
      )}

      {/* JOIN SETUP VIEW */}
      {view === 'joinSetup' && (
        <main data-gsap-reveal className="mx-auto flex max-w-lg flex-col px-4 py-12 sm:px-6">
          <TiltCard3D
            maxTilt={3}
            magneticStrength={0}
            glareColor={theme === 'dark' ? 'rgba(56, 189, 248, 0.10)' : 'rgba(2, 132, 199, 0.06)'}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900"
          >
            <h1 data-gsap-hero-heading className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Join Sync Room
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Enter the 6-digit OTP or scan the host QR code from any network.
            </p>

            <form onSubmit={handleJoinSubmit} className="mt-6 space-y-5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Your device name
                </label>
                <input
                  type="text"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  maxLength={40}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  6-digit OTP or join link
                </label>
                <input
                  type="text"
                  value={otpInput}
                  onChange={(e) => {
                    const parsed = parseJoinPayload(e.target.value);
                    if (parsed) setOtpInput(parsed.otp);
                    else setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                  }}
                  placeholder="123456"
                  required
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.28em] text-slate-900 tabular-nums outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-sky-400"
                />
              </div>

              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <QrCode className="h-4 w-4 text-sky-500" />
                Open Camera QR Scanner
              </button>

              {setupError && <p className="text-xs text-rose-500">{setupError}</p>}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setView('entry')}
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || otpInput.length !== 6}
                  className="flex-1 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-50"
                >
                  {isSubmitting ? 'Joining...' : 'Join Room'}
                </button>
              </div>
            </form>
          </TiltCard3D>
        </main>
      )}


      {/* ACTIVE WORKSPACE VIEW */}
      {view === 'workspace' && room && (
        <div
          className="relative flex h-screen w-full overflow-hidden bg-slate-50 dark:bg-slate-950"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setIsDraggingFile(false);
          }}
          onDrop={handleDrop}
        >
          {/* Desktop Sidebar */}
          <aside className="hidden w-72 shrink-0 border-r border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
            {renderSidebarContent()}
          </aside>

          {/* Mobile Sidebar Drawer */}
          {sidebarOpen && (
            <div className="fixed inset-0 z-40 flex lg:hidden">
              <div
                className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
                onClick={() => setSidebarOpen(false)}
              />
              <aside className="relative z-10 h-full w-72 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  className="absolute right-2 top-2 z-20 flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  aria-label="Close sidebar"
                >
                  <X className="h-4 w-4" />
                </button>
                {renderSidebarContent()}
              </aside>
            </div>
          )}

          {/* Main Sync Column */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* Compact Workspace Toolbar */}
            <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200"
                  aria-label="Open room sidebar"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {room.name}
                    </h1>
                    <span className="hidden text-xs text-slate-500 sm:inline dark:text-slate-400">
                      · OTP <span className="font-mono tabular-nums">{room.otp}</span>
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono tabular-nums">
                      {room.participants.length}/{room.maxParticipants}
                    </span>{' '}
                    devices ·{' '}
                    {connectionState === 'connected'
                      ? 'Synced'
                      : connectionState === 'reconnecting'
                        ? 'Reconnecting'
                        : 'Offline'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
                >
                  <Users className="h-3.5 w-3.5" />
                  <span className="font-mono tabular-nums">
                    {room.participants.length}/{room.maxParticipants}
                  </span>
                </button>
              </div>
            </header>

            {connectionState !== 'connected' && (
              <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs font-medium text-amber-700 dark:text-amber-300">
                Connection interrupted — reconnecting automatically and preserving your room seat...
              </div>
            )}

            {/* Message Feed */}
            <div data-lenis-prevent className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
              {room.messages.length === 0 ? (
                <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center text-center">
                  <Shield className="h-7 w-7 text-sky-500" />
                  <h2 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Room is live across networks
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                    Share OTP{' '}
                    <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-sky-400">
                      {room.otp}
                    </span>{' '}
                    or show the QR code so up to {room.maxParticipants} devices can sync messages,
                    code snippets, files, and clipboard instantly.
                  </p>
                  <button
                    type="button"
                    onClick={() => setQrOpen(true)}
                    className="mt-5 inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
                  >
                    <QrCode className="h-4 w-4" />
                    Show Invite QR
                  </button>
                </div>
              ) : (
                <div className="mx-auto max-w-3xl space-y-3">
                  {room.messages.map((msg) => {
                    if (msg.type === 'system') {
                      return (
                        <p
                          key={msg.id}
                          className="py-1 text-center text-xs text-slate-500 dark:text-slate-400"
                        >
                          {msg.content} · <span className="font-mono tabular-nums">{formatTime(msg.timestamp)}</span>
                        </p>
                      );
                    }

                    const isMine = msg.senderId === clientId;
                    const senderColor = USER_COLORS[msg.senderColorIndex % USER_COLORS.length];
                    const isPrivate = msg.recipientIds.length > 0;
                    const canDelete = isMine || isHost;

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div className="mb-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-semibold" style={{ color: senderColor }}>
                            {isMine ? 'You' : msg.senderName}
                          </span>
                          {isPrivate && <span>· Private</span>}
                          <span>·</span>
                          <span className="font-mono tabular-nums">{formatTime(msg.timestamp)}</span>
                        </div>

                        <div
                          className={`group relative max-w-[90%] rounded-xl border px-3.5 py-2.5 sm:max-w-[78%] ${
                            isMine
                              ? 'border-sky-500/30 bg-sky-500/10 text-slate-900 dark:bg-sky-500/15 dark:text-slate-100'
                              : 'border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {msg.type === 'file' && msg.file ? (
                            <div className="flex items-center gap-3">
                              <FileText className="h-5 w-5 shrink-0 text-sky-500" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium">{msg.file.name}</p>
                                <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                  {formatBytes(msg.file.size)}
                                </p>
                              </div>
                              <a
                                href={msg.file.dataUrl}
                                download={msg.file.name}
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                                title="Download file"
                                aria-label={`Download ${msg.file.name}`}
                              >
                                <Download className="h-4 w-4" />
                              </a>
                            </div>
                          ) : msg.type === 'code' ? (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-1.5 dark:border-slate-700">
                                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                  Code snippet
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(msg.content, msg.id)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 hover:text-sky-500 dark:text-sky-400"
                                >
                                  {copiedId === msg.id ? (
                                    <>
                                      <Check className="h-3 w-3" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      Copy
                                    </>
                                  )}
                                </button>
                              </div>
                              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-200">
                                <code>{msg.content}</code>
                              </pre>
                            </div>
                          ) : (
                            <div className="flex items-start gap-2.5">
                              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                                {msg.content}
                              </p>
                              <button
                                type="button"
                                onClick={() => handleCopy(msg.content, msg.id)}
                                className="mt-0.5 shrink-0 text-slate-400 opacity-0 transition-opacity hover:text-sky-500 group-hover:opacity-100"
                                title="Copy text"
                                aria-label="Copy message text"
                              >
                                {copiedId === msg.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() =>
                                sendSocket({ type: 'message:delete', messageId: msg.id })
                              }
                              className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-slate-400 transition-colors hover:text-rose-500"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* Composer */}
            <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="mx-auto max-w-3xl space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setComposerMode('text')}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        composerMode === 'text'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Text
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposerMode('code')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        composerMode === 'code'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Code2 className="h-3 w-3" />
                      Code
                    </button>
                  </div>

                  {recipientIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setRecipientIds([])}
                      className="inline-flex items-center gap-1 text-xs text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Sending privately to {recipientIds.length}{' '}
                      {recipientIds.length === 1 ? 'device' : 'devices'} · Reset to All
                    </button>
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="flex items-end gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    title="Attach file (up to 10 MB)"
                    aria-label="Attach file"
                  >
                    <Paperclip className="h-4 w-4" />
                  </button>
                  <textarea
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    onKeyDown={(e) => {
                      if (composerMode === 'text' && e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    rows={composerMode === 'code' ? 4 : 1}
                    maxLength={MAX_TEXT_LENGTH}
                    placeholder={
                      composerMode === 'code'
                        ? 'Paste up to 50,000 characters of code...'
                        : 'Message connected devices across any network...'
                    }
                    className={`min-h-[40px] max-h-48 flex-1 resize-y rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none transition-colors focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 ${
                      composerMode === 'code' ? 'font-mono text-xs' : ''
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={!draftText.trim() || connectionState !== 'connected'}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-sky-500 px-4 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send
                  </button>
                </form>
              </div>
            </div>
          </div>

          {/* Drag-and-drop file overlay */}
          {isDraggingFile && (
            <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs">
              <div className="rounded-2xl border-2 border-dashed border-sky-400 bg-slate-900 px-8 py-6 text-center">
                <p className="font-display text-base font-semibold text-slate-100">
                  Drop files to send across networks
                </p>
                <p className="mt-1 text-xs text-slate-400">Up to 10 MB per file via WebSocket relay</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleQrDetected}
      />

      {room && (
        <HostQrModal
          open={qrOpen}
          onClose={() => setQrOpen(false)}
          roomName={room.name}
          otp={room.otp}
          currentCount={room.participants.length}
          maxParticipants={room.maxParticipants}
          isHost={isHost}
          onUpdateLimit={handleUpdateLimit}
        />
      )}

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-lg border px-4 py-2.5 text-xs font-medium shadow-lg ${
                t.tone === 'error'
                  ? 'border-rose-500/40 bg-rose-950 text-rose-100'
                  : t.tone === 'success'
                    ? 'border-emerald-500/40 bg-emerald-950 text-emerald-100'
                    : 'border-slate-700 bg-slate-900 text-slate-100'
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
