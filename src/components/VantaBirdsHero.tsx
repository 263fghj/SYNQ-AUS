import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import BIRDS, { type VantaEffect } from 'vanta/dist/vanta.birds.min';

interface VantaBirdsHeroProps {
  theme: 'dark' | 'light';
  className?: string;
  children: React.ReactNode;
}

function getBrandPalette(theme: 'dark' | 'light') {
  return theme === 'dark'
    ? {
        backgroundColor: 0x020617, // slate-950
        color1: 0x0ea5e9, // sky-500
        color2: 0x06b6d4, // cyan-500
      }
    : {
        backgroundColor: 0xf8fafc, // slate-50
        color1: 0x0284c7, // sky-600
        color2: 0x0891b2, // cyan-600
      };
}

export const VantaBirdsHero: React.FC<VantaBirdsHeroProps> = ({
  theme,
  className = '',
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const vantaCanvasRef = useRef<HTMLDivElement | null>(null);
  const effectRef = useRef<VantaEffect | null>(null);

  useEffect(() => {
    const targetEl = vantaCanvasRef.current;
    if (!targetEl) return;

    // Respect user reduced-motion preference
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    // Avoid initializing if already mounted
    if (effectRef.current) return;

    const palette = getBrandPalette(theme);
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;

    try {
      (window as typeof window & { THREE?: typeof THREE }).THREE = THREE;
      effectRef.current = BIRDS({
        el: targetEl,
        THREE,
        mouseControls: !isMobile,
        touchControls: true,
        gyroControls: false,
        minHeight: 200,
        minWidth: 200,
        scale: 1.0,
        scaleMobile: 1.0,
        backgroundColor: palette.backgroundColor,
        backgroundAlpha: 1,
        color1: palette.color1,
        color2: palette.color2,
        colorMode: 'lerpGradient',
        birdSize: isMobile ? 0.95 : 1.15,
        wingSpan: isMobile ? 18 : 22,
        speedLimit: 3.5,
        separation: 55,
        alignment: 38,
        cohesion: 36,
        quantity: isMobile ? 2.5 : 3.5,
      });
    } catch {
      // Gracefully fall back to solid background when WebGL is unavailable
      effectRef.current = null;
    }

    const handleResize = () => {
      try {
        effectRef.current?.resize();
      } catch {
        // ignore resize errors on torn-down contexts
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (effectRef.current) {
        try {
          effectRef.current.destroy();
        } catch {
          // ignore
        }
        effectRef.current = null;
      }
    };
    // Initialize once; theme updates flow through setOptions below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!effectRef.current) return;
    const palette = getBrandPalette(theme);
    try {
      effectRef.current.setOptions({
        backgroundColor: palette.backgroundColor,
        color1: palette.color1,
        color2: palette.color2,
      });
    } catch {
      // ignore if WebGL context lost
    }
  }, [theme]);

  return (
    <section
      ref={containerRef}
      id="overview"
      className={`relative overflow-hidden ${className}`}
    >
      {/* Isolated Vanta WebGL mount */}
      <div
        ref={vantaCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
      />
      {/* Readability scrim so hero text stays crisp over moving birds */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-[1] ${
          theme === 'dark'
            ? 'bg-gradient-to-b from-slate-950/65 via-slate-950/45 to-slate-950/75'
            : 'bg-gradient-to-b from-slate-50/70 via-slate-50/50 to-slate-50/80'
        }`}
      />
      <div className="relative z-10">{children}</div>
    </section>
  );
};
