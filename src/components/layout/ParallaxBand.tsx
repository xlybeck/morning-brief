'use client';

import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode } from 'react';

interface ParallaxBandProps {
  id?: string;
  backdropSrc: string;
  backdropOpacity?: number;
  midgroundSrc?: string;
  midgroundClassName?: string;
  midgroundOpacity?: number;
  veilVariant?: 'masthead' | 'dusk' | 'forest';
  className?: string;
  children: ReactNode;
}

/**
 * Bespoke 3-plane Nano-Banana parallax band:
 *   Plane 0 (z-scene): Overscanned atmospheric backdrop plate (scroll + micro pointer drift)
 *   Plane 1 (z-mid):   Transparent RGBA silhouette cutout (differential scroll + opposing pointer depth)
 *   Plane 2 (z-atmo):  Subtle warm/cool horizon shimmer + editorial film grain
 *   Plane 3 (z-content): Crisp matte charcoal foreground editorial layout
 *
 * Strictly respects prefers-reduced-motion and coarse pointers.
 */
export function ParallaxBand({
  id,
  backdropSrc,
  backdropOpacity = 0.52,
  midgroundSrc,
  midgroundClassName = 'object-cover object-bottom',
  midgroundOpacity = 0.88,
  veilVariant = 'masthead',
  className = '',
  children,
}: ParallaxBandProps) {
  const containerRef = useRef<HTMLElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const [finePointer, setFinePointer] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(pointer: fine)');
    const update = () => setFinePointer(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });

  // Differential scroll-driven vertical depth (GPU-composited translate3d)
  const sceneY = useTransform(scrollYProgress, [0, 1], ['-6%', '8%']);
  const midY = useTransform(scrollYProgress, [0, 1], ['4%', '-9%']);
  const midScale = useTransform(scrollYProgress, [0, 0.5, 1], [1.06, 1.09, 1.12]);

  // Gentle damped opposing fine-pointer 2.5D parallax
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothX = useSpring(pointerX, { stiffness: 120, damping: 24, mass: 0.6 });
  const smoothY = useSpring(pointerY, { stiffness: 120, damping: 24, mass: 0.6 });

  const scenePointerX = useTransform(smoothX, [-1, 1], [-7, 7]);
  const scenePointerY = useTransform(smoothY, [-1, 1], [-4, 4]);
  const midPointerX = useTransform(smoothX, [-1, 1], [14, -14]);
  const midPointerY = useTransform(smoothY, [-1, 1], [7, -7]);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (prefersReducedMotion || !finePointer || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    pointerX.set(Math.max(-1, Math.min(1, nx)));
    pointerY.set(Math.max(-1, Math.min(1, ny)));
  };

  const handlePointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  const veilGradient =
    veilVariant === 'masthead'
      ? 'bg-gradient-to-b from-surface/72 via-surface/52 to-surface'
      : veilVariant === 'dusk'
        ? 'bg-gradient-to-b from-surface via-surface/68 to-surface'
        : 'bg-gradient-to-b from-surface via-surface/66 to-surface';

  const ambientGlow =
    veilVariant === 'forest'
      ? 'radial-gradient(60% 45% at 50% 85%, rgba(161, 202, 251, 0.08) 0%, transparent 72%)'
      : 'radial-gradient(58% 42% at 62% 76%, rgba(242, 190, 113, 0.09) 0%, transparent 70%)';

  return (
    <section
      id={id}
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`mb-parallax-band relative overflow-x-clip overflow-y-hidden ${className}`.trim()}
    >
      {/* Plane 0: Overscanned Atmospheric Backdrop (z-scene) */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-[3%] -inset-y-[10%] z-0 will-change-transform"
        style={prefersReducedMotion ? undefined : { y: sceneY }}
      >
        <motion.div
          className="mb-parallax-pointer-layer w-full h-full will-change-transform"
          style={
            prefersReducedMotion
              ? undefined
              : { x: scenePointerX, y: scenePointerY }
          }
        >
          <img
            src={backdropSrc}
            alt=""
            className="w-full h-full object-cover scale-[1.06]"
            style={{ opacity: backdropOpacity }}
          />
        </motion.div>
      </motion.div>

      {/* Atmospheric contrast veil ensuring crisp WCAG AA ink readability */}
      <div aria-hidden="true" className={`pointer-events-none absolute inset-0 z-[1] ${veilGradient}`} />

      {/* Plane 1: Bespoke Nano-Banana Alpha-Transparent Midground Silhouette (z-mid) */}
      {midgroundSrc ? (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-[4%] -bottom-[6%] top-0 z-[2] will-change-transform"
          style={
            prefersReducedMotion
              ? undefined
              : { y: midY, scale: midScale }
          }
        >
          <motion.div
            className="mb-parallax-pointer-layer w-full h-full will-change-transform"
            style={
              prefersReducedMotion
                ? undefined
                : { x: midPointerX, y: midPointerY }
            }
          >
            <img
              src={midgroundSrc}
              alt=""
              className={`w-full h-full ${midgroundClassName}`}
              style={{ opacity: midgroundOpacity }}
            />
          </motion.div>
        </motion.div>
      ) : null}

      {/* Plane 2: Subtle Horizon Ambient Glow & Film Grain */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[3]"
        style={{ background: ambientGlow }}
      />
      <div
        aria-hidden="true"
        className="mb-film-grain pointer-events-none absolute inset-0 z-[3] opacity-40"
      />

      {/* Plane 3: Foreground Editorial Content */}
      <div className="relative z-10">{children}</div>
    </section>
  );
}
