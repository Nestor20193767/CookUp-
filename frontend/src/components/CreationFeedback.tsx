import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { soundEngine } from '../utils/soundEngine';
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

// 20 gravitational particles born along the left & right vertical edges of the viewport
// converging smoothly toward the center to ignite the 8-point Doru star.
const DORU_EDGE_PARTICLES = [
  { x: '-50vw', y: '-36vh', midX: '-22vw', midY: '-24vh', size: 5, color: '#F2B84B', delay: 0, dur: 560 },
  { x: '50vw', y: '-34vh', midX: '24vw', midY: '-20vh', size: 6, color: '#E87A5D', delay: 20, dur: 580 },
  { x: '-50vw', y: '-24vh', midX: '-18vw', midY: '-16vh', size: 4, color: '#F0944D', delay: 55, dur: 520 },
  { x: '50vw', y: '-22vh', midX: '20vw', midY: '-14vh', size: 5, color: '#F2B84B', delay: 40, dur: 540 },
  { x: '-50vw', y: '-12vh', midX: '-25vw', midY: '-8vh', size: 6, color: '#E87A5D', delay: 80, dur: 500 },
  { x: '50vw', y: '-10vh', midX: '22vw', midY: '-6vh', size: 4, color: '#F0944D', delay: 65, dur: 515 },
  { x: '-50vw', y: '0vh', midX: '-20vw', midY: '-4vh', size: 5, color: '#F2B84B', delay: 30, dur: 540 },
  { x: '50vw', y: '2vh', midX: '20vw', midY: '5vh', size: 6, color: '#F2B84B', delay: 50, dur: 530 },
  { x: '-50vw', y: '12vh', midX: '-22vw', midY: '9vh', size: 4, color: '#F0944D', delay: 95, dur: 495 },
  { x: '50vw', y: '14vh', midX: '24vw', midY: '10vh', size: 5, color: '#E87A5D', delay: 75, dur: 510 },
  { x: '-50vw', y: '24vh', midX: '-19vw', midY: '16vh', size: 6, color: '#F2B84B', delay: 35, dur: 560 },
  { x: '50vw', y: '26vh', midX: '21vw', midY: '18vh', size: 4, color: '#F2B84B', delay: 60, dur: 545 },
  { x: '-50vw', y: '36vh', midX: '-23vw', midY: '24vh', size: 5, color: '#E87A5D', delay: 15, dur: 585 },
  { x: '50vw', y: '38vh', midX: '22vw', midY: '25vh', size: 5, color: '#F0944D', delay: 45, dur: 570 },
  { x: '-50vw', y: '-29vh', midX: '-26vw', midY: '-14vh', size: 3.5, color: '#F6CE7C', delay: 110, dur: 480 },
  { x: '50vw', y: '-28vh', midX: '26vw', midY: '-12vh', size: 3.5, color: '#F6CE7C', delay: 120, dur: 475 },
  { x: '-50vw', y: '-5vh', midX: '-16vw', midY: '3vh', size: 4.5, color: '#F6CE7C', delay: 105, dur: 470 },
  { x: '50vw', y: '7vh', midX: '16vw', midY: '-3vh', size: 4.5, color: '#E87A5D', delay: 90, dur: 485 },
  { x: '-50vw', y: '19vh', midX: '-25vw', midY: '11vh', size: 3.5, color: '#F2B84B', delay: 130, dur: 460 },
  { x: '50vw', y: '31vh', midX: '25vw', midY: '15vh', size: 3.5, color: '#F6CE7C', delay: 115, dur: 475 },
];

// 4 micro-particles converging cleanly inside the Recuerdo (< 9.0) floating pill
const RECUERDO_MINI_PARTICLES = [
  { x: '-22px', y: '-10px', delay: 0, color: '#F2B84B' },
  { x: '22px', y: '-10px', delay: 35, color: '#E87A5D' },
  { x: '-22px', y: '10px', delay: 55, color: '#E87A5D' },
  { x: '22px', y: '10px', delay: 20, color: '#F2B84B' },
];

export const CreationFeedback: React.FC<CreationFeedbackProps> = ({ event, onDismiss }) => {
  const [phase, setPhase] = useState<'active' | 'landing'>('active');
  const [canTapDismiss, setCanTapDismiss] = useState(false);

  useEffect(() => {
    if (!event) {
      setPhase('active');
      setCanTapDismiss(false);
      return;
    }

    setPhase('active');
    setCanTapDismiss(false);

    // Synchronized UI Micro-Sounds: Doru sweep (0-520ms) + Cmaj9 chord at ignition vs. clean 2-note Recuerdo chime
    if (event.kind === 'doru') {
      soundEngine.playSaveDoru();
    } else {
      soundEngine.playSaveRecuerdo();
    }

    // Haptics: Crescendo (3 building soft pulses -> heavy ignition) for Doru; 1 light tap for Recuerdo
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        if (event.kind === 'doru') {
          // 100ms (10ms) -> 280ms (14ms) -> 430ms (18ms) -> 560ms ignition (40ms)
          navigator.vibrate([10, 165, 14, 135, 18, 112, 40]);
        } else {
          navigator.vibrate(12);
        }
      }
    } catch {
      // ignore if browser restricts vibration
    }

    const tapTimer =
      event.kind === 'doru'
        ? window.setTimeout(() => setCanTapDismiss(true), 700)
        : undefined;

    // Doru: 0-600ms convergence -> 550-1150ms ignition -> 1180-1700ms fly-to-list landing
    // Recuerdo: 0-600ms subtle pulse -> 600-840ms smooth exit
    const landingStartMs = event.kind === 'doru' ? 1180 : 620;
    const totalMs = event.kind === 'doru' ? 1720 : 880;

    const landTimer = window.setTimeout(() => setPhase('landing'), landingStartMs);
    const doneTimer = window.setTimeout(() => onDismiss(), totalMs);

    return () => {
      if (tapTimer) window.clearTimeout(tapTimer);
      window.clearTimeout(landTimer);
      window.clearTimeout(doneTimer);
    };
  }, [event, onDismiss]);

  if (!event) return null;

  // 1. NUEVO RECUERDO (< 9.0) — "Pulso Sutil" (~750ms, sin overlay bloqueante)
  if (event.kind === 'recuerdo') {
    return (
      <>
        {/* Brief warm linear glint along left & right edges (non-blocking) */}
        <div className="recuerdo-edge-glint" aria-hidden="true">
          <span className="edge-glint-line edge-glint-left" />
          <span className="edge-glint-line edge-glint-right" />
        </div>

        <div
          key={event.id}
          className={`recuerdo-pill-wrap ${phase === 'landing' ? 'is-exiting' : ''}`}
          role="status"
          aria-live="polite"
        >
          <div className="recuerdo-pill">
            <div className="recuerdo-logo-stage">
              <span className="recuerdo-ring" aria-hidden="true" />
              {RECUERDO_MINI_PARTICLES.map((p, i) => (
                <span
                  key={i}
                  className="recuerdo-micro-dot"
                  aria-hidden="true"
                  style={
                    {
                      '--px': p.x,
                      '--py': p.y,
                      '--p-delay': `${p.delay}ms`,
                      background: p.color,
                    } as React.CSSProperties
                  }
                />
              ))}
              <DoruletLogo size={26} mode="static" className="recuerdo-logo-anim" />
            </div>
            <div className="recuerdo-pill-copy">
              <strong>Recuerdo guardado</strong>
              <span>{event.categoryName || event.title}</span>
            </div>
          </div>
        </div>
      </>
    );
  }

  // 2. NUEVO DORU (9.0 - 10.0) — "Nacimiento de Estrella" (Convergencia -> Ignición -> Aterrizaje)
  return (
    <div
      key={event.id}
      className={`doru-celebrate-overlay ${phase === 'landing' ? 'is-landing' : ''}`}
      role="status"
      aria-live="polite"
      onClick={() => {
        if (canTapDismiss && phase !== 'landing') {
          setPhase('landing');
          window.setTimeout(onDismiss, 420);
        }
      }}
    >
      {/* 20 Gravitational Particles converging from left & right vertical viewport edges */}
      <div className="doru-gravity-field" aria-hidden="true">
        {DORU_EDGE_PARTICLES.map((p, i) => (
          <span
            key={i}
            className="doru-edge-particle"
            style={
              {
                '--ex': p.x,
                '--ey': p.y,
                '--mx': p.midX,
                '--my': p.midY,
                '--p-size': `${p.size}px`,
                '--p-color': p.color,
                '--p-delay': `${p.delay}ms`,
                '--p-dur': `${p.dur}ms`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <div className="doru-celebrate-stage">
        <div className="doru-halo" aria-hidden="true" />

        {/* Central Star Ignition Arena (flies upward toward the new card during landing phase) */}
        <div className="doru-emblem-arena">
          <span className="doru-ignition-ring" aria-hidden="true" />
          <div className="doru-logo-sheen-wrap">
            <DoruletLogo size={104} mode="static" className="doru-birth-star" />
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
          <p>
            {event.title
              ? `${event.title} · Un momento digno de repetir`
              : 'Un momento digno de repetir'}
          </p>
        </div>
      </div>
    </div>
  );
};
