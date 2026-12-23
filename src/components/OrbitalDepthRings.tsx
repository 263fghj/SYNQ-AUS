import React, { useEffect, useRef } from 'react';

interface OrbitalDepthRingsProps {
  theme: 'dark' | 'light';
}

/**
 * Lightweight CSS 3D preserve-3d orbital rings that respond to live mouse parallax.
 * Pure compositor transforms — zero WebGL overhead on top of Vanta BIRDS.
 */
export const OrbitalDepthRings: React.FC<OrbitalDepthRingsProps> = ({ theme }) => {
  const rigRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isFine = window.matchMedia('(pointer: fine)').matches;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!isFine || prefersReduced) return;

    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let rafId = 0;

    const handleMove = (e: MouseEvent) => {
      targetX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetY = (e.clientY / window.innerHeight - 0.5) * 2;
    };

    const tick = () => {
      currentX += (targetX - currentX) * 0.06;
      currentY += (targetY - currentY) * 0.06;
      if (rigRef.current) {
        const rx = -currentY * 14;
        const ry = currentX * 18;
        const tx = currentX * 16;
        const ty = currentY * 12;
        rigRef.current.style.transform = `perspective(1200px) translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      }
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', handleMove, { passive: true });
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMove);
    };
  }, []);

  const ringBorder =
    theme === 'dark' ? 'border-sky-400/20' : 'border-sky-600/20';
  const ringBorderAlt =
    theme === 'dark' ? 'border-cyan-300/15' : 'border-cyan-700/15';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
    >
      <div
        ref={rigRef}
        data-gsap-orbit-rig
        style={{ transformStyle: 'preserve-3d' }}
        className="relative flex h-[480px] w-[480px] items-center justify-center will-change-transform sm:h-[640px] sm:w-[640px]"
      >
        {/* Outer tilted orbital plane */}
        <div
          data-gsap-orbit="outer"
          className={`absolute inset-0 rounded-full border ${ringBorder}`}
          style={{ transform: 'rotateX(68deg) rotateY(14deg) translateZ(-60px)' }}
        />
        {/* Secondary counter-tilted plane */}
        <div
          data-gsap-orbit="middle"
          className={`absolute inset-12 rounded-full border ${ringBorderAlt}`}
          style={{ transform: 'rotateX(62deg) rotateY(-24deg) translateZ(10px)' }}
        />
        {/* Inner precision ring */}
        <div
          data-gsap-orbit="inner"
          className={`absolute inset-28 rounded-full border ${ringBorder}`}
          style={{ transform: 'rotateX(76deg) rotateY(6deg) translateZ(48px)' }}
        />
      </div>
    </div>
  );
};
