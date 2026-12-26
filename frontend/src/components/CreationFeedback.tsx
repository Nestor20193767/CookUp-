import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { DoruletLogo } from './DoruletLogo';

export interface CreationFeedbackEvent {
  id: number;
  kind: 'recuerdo' | 'doru';
  title: string;
  categoryName: string;
  score: number;
}

interface CreationFeedbackProps {
  event: CreationFeedbackEvent | null;
  onDismiss: () => void;
}

// 8 radial micro-sparks aligned to the exact 8 compass axes of Dorulet
const EIGHT_AXIS_SPARKS = [
  { tx: 0, ty: -82, color: '#F2B84B', size: 10, delay: 220 },    // N
  { tx: 60, ty: -60, color: '#E87A5D', size: 8, delay: 250 },    // NE
  { tx: 84, ty: 0, color: '#F2B84B', size: 10, delay: 230 },     // E
  { tx: 60, ty: 60, color: '#E87A5D', size: 8, delay: 260 },     // SE
  { tx: 0, ty: 82, color: '#F2B84B', size: 10, delay: 240 },     // S
  { tx: -60, ty: 60, color: '#E87A5D', size: 8, delay: 270 },    // SW
  { tx: -84, ty: 0, color: '#F2B84B', size: 10, delay: 235 },    // W
  { tx: -60, ty: -60, color: '#E87A5D', size: 8, delay: 255 },   // NW
];

export const CreationFeedback: React.FC<CreationFeedbackProps> = ({ event, onDismiss }) => {
  const [exiting, setExiting] = useState(false);
  const [canTapDismiss, setCanTapDismiss] = useState(false);

  useEffect(() => {
    if (!event) {
      setExiting(false);
      setCanTapDismiss(false);
      return;
    }

    setExiting(false);
    setCanTapDismiss(false);

    // Subtle haptics on supported mobile browsers
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        if (event.kind === 'doru') {
          navigator.vibrate([15, 50, 30]);
        } else {
          navigator.vibrate(12);
        }
      }
    } catch {
      // ignore if browser restricts vibration
    }

    const tapTimer =
      event.kind === 'doru'
        ? window.setTimeout(() => setCanTapDismiss(true), 600)
        : undefined;

    const exitStartMs = event.kind === 'doru' ? 1400 : 900;
    const totalMs = event.kind === 'doru' ? 1700 : 1180;

    const exitTimer = window.setTimeout(() => setExiting(true), exitStartMs);
    const doneTimer = window.setTimeout(() => onDismiss(), totalMs);

    return () => {
      if (tapTimer) window.clearTimeout(tapTimer);
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [event, onDismiss]);

  if (!event) return null;

  // 1. NUEVO RECUERDO (< 9.0): Lightweight non-blocking floating pill
  if (event.kind === 'recuerdo') {
    return (
      <div
        key={event.id}
        className={`recuerdo-pill-wrap ${exiting ? 'is-exiting' : ''}`}
        role="status"
        aria-live="polite"
      >
        <div className="recuerdo-pill">
          <div className="recuerdo-logo-stage">
            <span className="recuerdo-ring" aria-hidden="true" />
            <DoruletLogo size={30} mode="static" className="recuerdo-logo-anim" />
          </div>
          <div className="recuerdo-pill-copy">
            <strong>Recuerdo guardado</strong>
            <span>{event.categoryName || event.title}</span>
          </div>
        </div>
      </div>
    );
  }

  // 2. NUEVO DORU (9.0 - 10.0): Refined full-screen prestige seal overlay
  return (
    <div
      key={event.id}
      className={`doru-celebrate-overlay ${exiting ? 'is-exiting' : ''}`}
      role="status"
      aria-live="polite"
      onClick={() => {
        if (canTapDismiss) {
          setExiting(true);
          window.setTimeout(onDismiss, 240);
        }
      }}
    >
      <div className="doru-celebrate-stage">
        <div className="doru-halo" aria-hidden="true" />

        {/* Logo + Double Waves + 8-Axis Vector Sparks + Diagonal Sheen */}
        <div className="doru-emblem-arena">
          <span className="doru-wave doru-wave-1" aria-hidden="true" />
          <span className="doru-wave doru-wave-2" aria-hidden="true" />

          {EIGHT_AXIS_SPARKS.map((sp, i) => (
            <svg
              key={i}
              className="doru-axis-spark"
              viewBox="0 0 16 16"
              width={sp.size}
              height={sp.size}
              aria-hidden="true"
              style={
                {
                  '--tx': `${sp.tx}px`,
                  '--ty': `${sp.ty}px`,
                  '--sp-delay': `${sp.delay}ms`,
                } as React.CSSProperties
              }
            >
              <path
                d="M8 0 L10.2 5.8 L16 8 L10.2 10.2 L8 16 L5.8 10.2 L0 8 L5.8 5.8 Z"
                fill={sp.color}
              />
            </svg>
          ))}

          <div className="doru-logo-sheen-wrap">
            <DoruletLogo size={104} mode="static" className="doru-seal-anim" />
            <span className="doru-sheen-band" aria-hidden="true" />
          </div>
        </div>

        {/* Typographic Seal */}
        <div className="doru-seal-copy">
          <div className="doru-score-badge tabular">
            <Star size={14} strokeWidth={1.75} fill="currentColor" />
            <span>{event.score.toFixed(1)} / 10</span>
          </div>
          <h2>¡Nuevo Doru!</h2>
          <p>{event.title ? `${event.title} · Un momento digno de repetir` : 'Un momento digno de repetir'}</p>
        </div>
      </div>
    </div>
  );
};
