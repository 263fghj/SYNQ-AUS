import React, { useEffect, useRef } from 'react';

interface MouseTrackerLayerProps {
  theme: 'dark' | 'light';
}

/**
 * GPU-composited live mouse tracking ambient glow and precision cursor ring.
 * Uses direct DOM transforms inside rAF (zero React re-renders per frame).
 * Automatically hidden on touch devices and when prefers-reduced-motion is enabled.
 */
export const MouseTrackerLayer: React.FC<MouseTrackerLayerProps> = ({ theme }) => {
  const glowRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isFinePointer = window.matchMedia('(pointer: fine)').matches;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!isFinePointer || prefersReduced) return;

    const target = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const glowPos = { x: target.x, y: target.y };
    const ringPos = { x: target.x, y: target.y };
    let isVisible = false;
    let isHoveringInteractive = false;
    let isPressed = false;
    let rafId = 0;

    const handleMove = (e: MouseEvent) => {
      target.x = e.clientX;
      target.y = e.clientY;
      if (!isVisible) {
        isVisible = true;
        if (glowRef.current) glowRef.current.style.opacity = '1';
        if (ringRef.current) ringRef.current.style.opacity = '1';
        if (dotRef.current) dotRef.current.style.opacity = '1';
      }

      const el = e.target as HTMLElement | null;
      isHoveringInteractive = Boolean(
        el?.closest('button, a, input, textarea, select, [role="button"], [data-magnetic]')
      );
    };

    const handleDown = () => {
      isPressed = true;
    };

    const handleUp = () => {
      isPressed = false;
    };

    const handleLeave = () => {
      isVisible = false;
      if (glowRef.current) glowRef.current.style.opacity = '0';
      if (ringRef.current) ringRef.current.style.opacity = '0';
      if (dotRef.current) dotRef.current.style.opacity = '0';
    };

    const tick = () => {
      // Smooth exponential damping with distinct weights for layered feel
      glowPos.x += (target.x - glowPos.x) * 0.08;
      glowPos.y += (target.y - glowPos.y) * 0.08;

      ringPos.x += (target.x - ringPos.x) * 0.18;
      ringPos.y += (target.y - ringPos.y) * 0.18;

      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${glowPos.x}px, ${glowPos.y}px, 0) translate(-50%, -50%)`;
      }

      if (ringRef.current) {
        const scale = isPressed ? 0.8 : isHoveringInteractive ? 1.55 : 1;
        ringRef.current.style.transform = `translate3d(${ringPos.x}px, ${ringPos.y}px, 0) translate(-50%, -50%) scale(${scale})`;
        ringRef.current.style.borderColor = isHoveringInteractive
          ? theme === 'dark'
            ? 'rgba(56, 189, 248, 0.85)'
            : 'rgba(2, 132, 199, 0.8)'
          : theme === 'dark'
            ? 'rgba(148, 163, 184, 0.45)'
            : 'rgba(71, 85, 105, 0.35)';
      }

      if (dotRef.current) {
        const dotScale = isHoveringInteractive ? 0 : isPressed ? 1.4 : 1;
        dotRef.current.style.transform = `translate3d(${target.x}px, ${target.y}px, 0) translate(-50%, -50%) scale(${dotScale})`;
      }

      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', handleMove, { passive: true });
    window.addEventListener('mousedown', handleDown, { passive: true });
    window.addEventListener('mouseup', handleUp, { passive: true });
    document.documentElement.addEventListener('mouseleave', handleLeave);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mousedown', handleDown);
      window.removeEventListener('mouseup', handleUp);
      document.documentElement.removeEventListener('mouseleave', handleLeave);
    };
  }, [theme]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 hidden overflow-hidden md:block">
      {/* Ambient cursor-following light halo */}
      <div
        ref={glowRef}
        className="absolute left-0 top-0 h-[440px] w-[440px] rounded-full opacity-0 transition-opacity duration-300 will-change-transform"
        style={{
          background:
            theme === 'dark'
              ? 'radial-gradient(circle, rgba(14,165,233,0.14) 0%, rgba(6,182,212,0.06) 38%, rgba(2,6,23,0) 70%)'
              : 'radial-gradient(circle, rgba(2,132,199,0.11) 0%, rgba(8,145,178,0.05) 38%, rgba(248,250,252,0) 70%)',
        }}
      />

      {/* Precision trailing ring */}
      <div
        ref={ringRef}
        className="absolute left-0 top-0 h-8 w-8 rounded-full border opacity-0 transition-[opacity,border-color] duration-200 will-change-transform"
      />

      {/* Instant tracking center dot */}
      <div
        ref={dotRef}
        className={`absolute left-0 top-0 h-1.5 w-1.5 rounded-full opacity-0 transition-opacity duration-200 will-change-transform ${
          theme === 'dark' ? 'bg-sky-400' : 'bg-sky-600'
        }`}
      />
    </div>
  );
};
