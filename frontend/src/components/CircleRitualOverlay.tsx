import React, { useEffect, useMemo, useRef } from 'react';
import { soundEngine } from '../utils/soundEngine';

export interface CircleRitualEvent {
  id: number;
  mode: 'create' | 'dissolve';
  variant: 'pareja' | 'grupal';
  title: string;
  subtitle?: string;
}

interface CircleRitualOverlayProps {
  event: CircleRitualEvent | null;
  onComplete: () => void;
}

// 16 lightweight GPU-accelerated stardust particles (dots & mini-diamonds) for dissolve mode
const DISSOLVE_PARTICLES = [
  { sx: 50, sy: 48, dx: -34, dy: 52, size: 5, diamond: true, gold: true, delay: 260 },
  { sx: 46, sy: 54, dx: -22, dy: 72, size: 4, diamond: false, gold: false, delay: 290 },
  { sx: 54, sy: 44, dx: 18, dy: 64, size: 4.5, diamond: true, gold: false, delay: 275 },
  { sx: 42, sy: 42, dx: -44, dy: 48, size: 3.5, diamond: false, gold: true, delay: 310 },
  { sx: 58, sy: 56, dx: 28, dy: 78, size: 5, diamond: false, gold: false, delay: 285 },
  { sx: 112, sy: 110, dx: 36, dy: 56, size: 5, diamond: true, gold: true, delay: 265 },
  { sx: 106, sy: 118, dx: 14, dy: 82, size: 4, diamond: false, gold: false, delay: 300 },
  { sx: 118, sy: 104, dx: 42, dy: 46, size: 4, diamond: true, gold: false, delay: 280 },
  { sx: 100, sy: 108, dx: -16, dy: 68, size: 3.5, diamond: false, gold: true, delay: 320 },
  { sx: 80, sy: 42, dx: 0, dy: 76, size: 4.5, diamond: true, gold: true, delay: 270 },
  { sx: 76, sy: 48, dx: -26, dy: 62, size: 3.5, diamond: false, gold: false, delay: 305 },
  { sx: 84, sy: 46, dx: 24, dy: 58, size: 4, diamond: false, gold: false, delay: 295 },
  { sx: 44, sy: 104, dx: -38, dy: 64, size: 4.5, diamond: true, gold: false, delay: 275 },
  { sx: 116, sy: 54, dx: 34, dy: 72, size: 4, diamond: false, gold: true, delay: 315 },
  { sx: 80, sy: 122, dx: -8, dy: 86, size: 4, diamond: true, gold: false, delay: 290 },
  { sx: 70, sy: 84, dx: 12, dy: 66, size: 3.5, diamond: false, gold: false, delay: 330 },
];

/** Official 8-point Dorulet Star vector paths centered at (0, 0), radius ~24 */
const DoruStarGlyph: React.FC<{
  frontGradId: string;
  backGradId: string;
  scale?: number;
}> = ({ frontGradId, backGradId, scale = 0.25 }) => (
  <g transform={`scale(${scale}) translate(-100, -100)`}>
    <path
      d="M 100 74 L 144 56 L 126 100 L 144 144 L 100 126 L 56 144 L 74 100 L 56 56 Z"
      fill={`url(#${backGradId})`}
    />
    <path
      d="M 98.5 22 Q 100 18.5 101.5 22 C 107 73 127 93 178 98.5 Q 181.5 100 178 101.5 C 127 107 107 127 101.5 178 Q 100 181.5 98.5 178 C 93 127 73 107 22 101.5 Q 18.5 100 22 98.5 C 73 93 93 73 98.5 22 Z"
      fill={`url(#${frontGradId})`}
    />
  </g>
);

export const CircleRitualOverlay: React.FC<CircleRitualOverlayProps> = ({
  event,
  onComplete,
}) => {
  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    []
  );

  // Keep latest onComplete in a ref and guard by event.id so parent re-renders
  // (e.g., refreshMe/refreshAll) NEVER cancel the timer or replay audio/animation!
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const playedIdRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);

  const eventId = event?.id ?? null;
  const eventMode = event?.mode ?? null;
  const eventVariant = event?.variant ?? null;

  useEffect(() => {
    if (eventId === null || !eventMode || !eventVariant) {
      playedIdRef.current = null;
      return;
    }
    if (playedIdRef.current === eventId) return;
    playedIdRef.current = eventId;
    startedAtRef.current = performance.now();

    if (eventMode === 'create') {
      soundEngine.playCircleCreate(eventVariant);
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([12, 70, 20]);
        }
      } catch {
        // ignore
      }
    } else {
      soundEngine.playCircleDissolve();
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([18, 50, 10]);
        }
      } catch {
        // ignore
      }
    }

    // Generous readable window: ~2.35s for Create, ~2.05s for Dissolve (tappable after 750ms)
    const totalMs = reducedMotion ? 1100 : eventMode === 'create' ? 2350 : 2050;
    const timer = window.setTimeout(() => {
      onCompleteRef.current();
    }, totalMs);

    return () => window.clearTimeout(timer);
  }, [eventId, eventMode, eventVariant, reducedMotion]);

  if (!event) return null;

  const isCouple = event.variant === 'pareja';
  const isCreate = event.mode === 'create';
  const frontGradId = `ritual-front-${event.id}`;
  const backGradId = `ritual-back-${event.id}`;
  const arcGradId = `ritual-arc-${event.id}`;

  // Star orbital positions inside 160x160 viewBox:
  // - Pareja: 2 diagonal stars at 135deg (top-left: 47,47) & 315deg (bottom-right: 113,113)
  //   matching the user's hand-drawn sketch!
  // - Grupal: 3 equidistant stars at 0deg (80,32), 120deg (122,105), 240deg (38,105)
  const stars = isCouple
    ? [
        { x: 47, y: 47, fromX: -140, fromY: -120, scale: 0.27 },
        { x: 113, y: 113, fromX: 140, fromY: 120, scale: 0.27 },
      ]
    : [
        { x: 80, y: 32, fromX: 0, fromY: -155, scale: 0.24 },
        { x: 122, y: 105, fromX: 150, fromY: 95, scale: 0.24 },
        { x: 38, y: 105, fromX: -150, fromY: 95, scale: 0.24 },
      ];

  return (
    <div
      key={event.id}
      className={`orbit-ritual-overlay ${isCreate ? 'ritual-create' : 'ritual-dissolve'} ${
        reducedMotion ? 'ritual-reduced' : ''
      }`}
      role="status"
      aria-live="polite"
      onClick={() => {
        if (performance.now() - startedAtRef.current >= 750) {
          onCompleteRef.current();
        }
      }}
    >
      <div className="orbit-ritual-stage">
        {/* Golden Radial Aura behind emblem on creation lock-in */}
        {isCreate && <div className="orbit-ritual-pulse" aria-hidden="true" />}

        <svg
          className="orbit-ritual-svg"
          viewBox="0 0 160 160"
          width="160"
          height="160"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={frontGradId} x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#F2B84B" />
              <stop offset="55%" stopColor="#F0944D" />
              <stop offset="100%" stopColor="#E87A5D" />
            </linearGradient>
            <radialGradient id={backGradId} cx="50%" cy="50%" r="50%">
              <stop offset="35%" stopColor="#A83E32" />
              <stop offset="72%" stopColor="#DE6B4F" />
              <stop offset="100%" stopColor="#EC8261" />
            </radialGradient>
            <linearGradient id={arcGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F2B84B" />
              <stop offset="100%" stopColor="#E87A5D" />
            </linearGradient>
          </defs>

          <g className="orbit-ritual-ring-group">
            {/* Orbital Curved Arcs (inspired by hand-drawn sketch: graceful curved arcs with spark gap) */}
            {isCouple ? (
              <>
                {/* Upper-right sweeping arc from top-left star toward bottom-right star */}
                <path
                  className="orbit-ritual-arc arc-1"
                  d="M 74 34 A 49 49 0 0 1 124 68"
                  fill="none"
                  stroke={`url(#${arcGradId})`}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                {/* Short expressive tail dash before bottom-right star (exact sketch detail!) */}
                <path
                  className="orbit-ritual-arc arc-2"
                  d="M 127 77 A 49 49 0 0 1 125 90"
                  fill="none"
                  stroke={`url(#${arcGradId})`}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                {/* Lower-left sweeping arc closing the orbital loop */}
                <path
                  className="orbit-ritual-arc arc-3"
                  d="M 86 126 A 49 49 0 0 1 35 84"
                  fill="none"
                  stroke={`url(#${arcGradId})`}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <>
                {/* 3 equidistant curved arcs connecting the 3 group stars */}
                <path
                  className="orbit-ritual-arc arc-1"
                  d="M 103 38 A 48 48 0 0 1 126 81"
                  fill="none"
                  stroke={`url(#${arcGradId})`}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <path
                  className="orbit-ritual-arc arc-2"
                  d="M 104 122 A 48 48 0 0 1 56 122"
                  fill="none"
                  stroke={`url(#${arcGradId})`}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <path
                  className="orbit-ritual-arc arc-3"
                  d="M 34 81 A 48 48 0 0 1 57 38"
                  fill="none"
                  stroke={`url(#${arcGradId})`}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              </>
            )}

            {/* 2 or 3 Official 8-Point Dorulet Stars */}
            {stars.map((s, idx) => (
              <g key={idx} transform={`translate(${s.x}, ${s.y})`}>
                <g
                  className={`orbit-ritual-star star-idx-${idx}`}
                  style={
                    {
                      '--from-x': `${s.fromX}px`,
                      '--from-y': `${s.fromY}px`,
                    } as React.CSSProperties
                  }
                >
                  <DoruStarGlyph
                    frontGradId={frontGradId}
                    backGradId={backGradId}
                    scale={s.scale}
                  />
                </g>
              </g>
            ))}
          </g>
        </svg>

        {/* Falling Stardust Particles on Dissolve (280ms - 900ms) */}
        {!isCreate && !reducedMotion && (
          <div className="orbit-dissolve-particles" aria-hidden="true">
            {DISSOLVE_PARTICLES.map((p, idx) => (
              <span
                key={idx}
                className={`orbit-dust-piece ${p.diamond ? 'is-diamond' : ''} ${
                  p.gold ? 'is-gold' : ''
                }`}
                style={
                  {
                    left: `${(p.sx / 160) * 100}%`,
                    top: `${(p.sy / 160) * 100}%`,
                    width: `${p.size}px`,
                    height: `${p.size}px`,
                    '--dx': `${p.dx}px`,
                    '--dy': `${p.dy}px`,
                    '--dd': `${p.delay}ms`,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}

        <div className="orbit-ritual-copy">
          <strong>{event.title}</strong>
          {event.subtitle && <span>{event.subtitle}</span>}
        </div>
      </div>
    </div>
  );
};
