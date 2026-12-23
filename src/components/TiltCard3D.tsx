import React, { useEffect, useRef } from 'react';

interface TiltCard3DProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  maxTilt?: number;
  magneticStrength?: number;
  glareColor?: string;
  asButton?: boolean;
  ariaLabel?: string;
}

/**
 * Interactive 3D perspective card with live mouse-tracking tilt,
 * subtle magnetic pull, and specular surface glare.
 * Drives transforms purely via refs + rAF for zero React re-renders.
 */
export const TiltCard3D: React.FC<TiltCard3DProps> = ({
  children,
  className = '',
  onClick,
  maxTilt = 11,
  magneticStrength = 10,
  glareColor = 'rgba(56, 189, 248, 0.22)',
  asButton = false,
  ariaLabel,
}) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const glareRef = useRef<HTMLDivElement | null>(null);

  const stateRef = useRef({
    targetRx: 0,
    targetRy: 0,
    targetTx: 0,
    targetTy: 0,
    targetScale: 1,
    targetGlare: 0,
    glareX: 50,
    glareY: 50,
    rx: 0,
    ry: 0,
    tx: 0,
    ty: 0,
    scale: 1,
    glare: 0,
    active: false,
  });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const animate = () => {
      const s = stateRef.current;
      const ease = 0.14;
      s.rx += (s.targetRx - s.rx) * ease;
      s.ry += (s.targetRy - s.ry) * ease;
      s.tx += (s.targetTx - s.tx) * ease;
      s.ty += (s.targetTy - s.ty) * ease;
      s.scale += (s.targetScale - s.scale) * ease;
      s.glare += (s.targetGlare - s.glare) * ease;

      if (innerRef.current) {
        innerRef.current.style.transform = `perspective(1000px) translate3d(${s.tx.toFixed(2)}px, ${s.ty.toFixed(2)}px, 0) rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(2)}deg) scale3d(${s.scale.toFixed(3)}, ${s.scale.toFixed(3)}, 1)`;
      }

      if (glareRef.current) {
        glareRef.current.style.opacity = s.glare.toFixed(3);
        glareRef.current.style.background = `radial-gradient(280px circle at ${s.glareX}% ${s.glareY}%, ${glareColor}, transparent 70%)`;
      }

      const settled =
        !s.active &&
        Math.abs(s.rx) < 0.02 &&
        Math.abs(s.ry) < 0.02 &&
        Math.abs(s.tx) < 0.05 &&
        Math.abs(s.ty) < 0.05 &&
        Math.abs(s.scale - 1) < 0.002 &&
        s.glare < 0.01;

      if (settled) {
        rafRef.current = null;
      } else {
        rafRef.current = requestAnimationFrame(animate);
      }
    };

    const startLoop = () => {
      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(animate);
      }
    };

    const outer = outerRef.current;
    if (!outer) return;

    const handleMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rect = outer.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const cx = px - 0.5;
      const cy = py - 0.5;

      const s = stateRef.current;
      s.active = true;
      s.targetRy = cx * maxTilt * 2;
      s.targetRx = -cy * maxTilt * 2;
      s.targetTx = cx * magneticStrength;
      s.targetTy = cy * magneticStrength;
      s.targetScale = 1.025;
      s.targetGlare = 1;
      s.glareX = Math.max(0, Math.min(100, px * 100));
      s.glareY = Math.max(0, Math.min(100, py * 100));
      startLoop();
    };

    const handleLeave = () => {
      const s = stateRef.current;
      s.active = false;
      s.targetRx = 0;
      s.targetRy = 0;
      s.targetTx = 0;
      s.targetTy = 0;
      s.targetScale = 1;
      s.targetGlare = 0;
      startLoop();
    };

    const handleDown = () => {
      stateRef.current.targetScale = 0.985;
      startLoop();
    };

    const handleUp = () => {
      stateRef.current.targetScale = stateRef.current.active ? 1.025 : 1;
      startLoop();
    };

    outer.addEventListener('pointermove', handleMove);
    outer.addEventListener('pointerleave', handleLeave);
    outer.addEventListener('pointerdown', handleDown);
    outer.addEventListener('pointerup', handleUp);

    return () => {
      outer.removeEventListener('pointermove', handleMove);
      outer.removeEventListener('pointerleave', handleLeave);
      outer.removeEventListener('pointerdown', handleDown);
      outer.removeEventListener('pointerup', handleUp);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [glareColor, magneticStrength, maxTilt]);

  const innerContent = (
    <div
      ref={innerRef}
      style={{ transformStyle: 'preserve-3d' }}
      className={`relative h-full w-full overflow-hidden will-change-transform ${className}`}
    >
      {/* Dynamic cursor-tracked specular glare */}
      <div
        ref={glareRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity duration-200"
      />
      <div style={{ transform: 'translateZ(26px)', transformStyle: 'preserve-3d' }} className="relative z-20 h-full w-full">
        {children}
      </div>
    </div>
  );

  if (asButton) {
    return (
      <div ref={outerRef} className="w-full" data-magnetic>
        <button
          type="button"
          onClick={onClick}
          aria-label={ariaLabel}
          className="block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-500 rounded-2xl"
        >
          {innerContent}
        </button>
      </div>
    );
  }

  return (
    <div ref={outerRef} className="w-full">
      {innerContent}
    </div>
  );
};
