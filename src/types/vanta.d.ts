declare module 'vanta/dist/vanta.birds.min' {
  import type * as THREE from 'three';

  export interface VantaBirdsOptions {
    el: HTMLElement | string;
    THREE?: typeof THREE;
    mouseControls?: boolean;
    touchControls?: boolean;
    gyroControls?: boolean;
    minHeight?: number;
    minWidth?: number;
    scale?: number;
    scaleMobile?: number;
    backgroundColor?: number;
    backgroundAlpha?: number;
    color1?: number;
    color2?: number;
    colorMode?: 'variance' | 'lerp' | 'varianceGradient' | 'lerpGradient';
    birdSize?: number;
    wingSpan?: number;
    speedLimit?: number;
    separation?: number;
    alignment?: number;
    cohesion?: number;
    quantity?: number;
  }

  export interface VantaEffect {
    setOptions: (options: Partial<VantaBirdsOptions>) => void;
    resize: () => void;
    destroy: () => void;
  }

  export default function BIRDS(options: VantaBirdsOptions): VantaEffect;
}
