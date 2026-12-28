import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Share2,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ConstellationGraph } from '../utils/constellation';
import { formatKm } from '../utils/constellation';
import { useGyroParallax } from '../hooks/useGyroParallax';
import { getCoverPhoto } from '../utils/photos';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';

interface ConstellationFlythroughModalProps {
  isOpen: boolean;
  graph: ConstellationGraph;
  title: string;
  onClose: () => void;
  onSharePoster: () => void;
}

const SKY_BG_STARS = Array.from({ length: 34 }, (_, i) => ({
  top: `${((i * 31 + 5) % 90) + 4}%`,
  left: `${((i * 47 + 9) % 92) + 4}%`,
  size: i % 5 === 0 ? 3 : i % 3 === 0 ? 2 : 1.4,
  delay: `${(i % 7) * 0.4}s`,
}));

export const ConstellationFlythroughModal: React.FC<ConstellationFlythroughModalProps> = ({
  isOpen,
  graph,
  title,
  onClose,
  onSharePoster,
}) => {
  const [step, setStep] = useState(0); // 0 .. totalSteps-1 during flight, totalSteps = zenith finale
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => !soundEngine.isEnabled());
  const [dismissY, setDismissY] = useState(0);
  const [dismissingOut, setDismissingOut] = useState(false);
  const dragRef = useRef<{ y: number; time: number } | null>(null);
  const flyGyroRef = useGyroParallax<HTMLDivElement>(isOpen && !dismissingOut);

  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    []
  );

  const totalNodes = graph.visitOrder.length;
  const isFinale = step >= totalNodes;

  // Dynamic step cadence so the entire flythrough always lands cleanly around 8-15 seconds
  const stepDurationMs = useMemo(() => {
    if (totalNodes <= 1) return 1800;
    return Math.max(950, Math.min(1850, Math.round(11500 / totalNodes)));
  }, [totalNodes]);

  // Lock background scroll & manage ambient night audio
  useEffect(() => {
    if (!isOpen) {
      soundEngine.stopAnnualAmbience();
      return;
    }

    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';

    setStep(reducedMotion ? totalNodes : 0);
    setPaused(false);
    setDismissY(0);
    setDismissingOut(false);
    const shouldMute = !soundEngine.isEnabled();
    setMuted(shouldMute);
    if (!shouldMute) {
      soundEngine.unlock();
      soundEngine.startAnnualAmbience();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      soundEngine.stopAnnualAmbience();
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overscrollBehavior = prevOverscroll;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, graph.mode, totalNodes]);

  // Sync mute / pause with ambient pad
  useEffect(() => {
    if (!isOpen) return;
    if (muted || paused) {
      soundEngine.stopAnnualAmbience();
    } else {
      soundEngine.startAnnualAmbience();
    }
  }, [isOpen, muted, paused]);

  // Play celesta note (or full Doru ignition chime + haptic) on each star arrival + finale chord
  useEffect(() => {
    if (!isOpen) return;
    if (step < totalNodes) {
      const nodeIdx = graph.visitOrder[step];
      const node = graph.nodes[nodeIdx];
      if (node) {
        if (node.isDoru) {
          if (!muted) soundEngine.playConstellationDoruIgnite(step);
          try {
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate(14);
            }
          } catch {
            // ignore
          }
        } else if (!muted) {
          soundEngine.playConstellationStep(step, false);
        }
      }
    } else if (step === totalNodes && totalNodes > 0) {
      if (!muted) soundEngine.playWrappedReveal();
    }
  }, [isOpen, step, muted, totalNodes, graph]);

  // Auto-advance star-by-star
  useEffect(() => {
    if (!isOpen || paused || isFinale || dismissingOut) return;
    const timer = window.setTimeout(() => {
      setStep((s) => Math.min(totalNodes, s + 1));
    }, stepDurationMs);
    return () => window.clearTimeout(timer);
  }, [isOpen, paused, isFinale, dismissingOut, step, totalNodes, stepDurationMs]);

  const handleClose = () => {
    soundEngine.stopAnnualAmbience();
    soundEngine.playTap();
    onClose();
  };

  if (!isOpen || totalNodes === 0) return null;

  const activeNodeIdx = !isFinale ? graph.visitOrder[step] : -1;
  const activeNode = activeNodeIdx >= 0 ? graph.nodes[activeNodeIdx] : null;
  const activePhoto = activeNode ? getCoverPhoto(activeNode.exp.foto) : '';

  // Calculate visited node set & cumulative km up to current step
  const visitedSet = new Set<number>();
  for (let i = 0; i <= Math.min(step, totalNodes - 1); i += 1) {
    visitedSet.add(graph.visitOrder[i]);
  }

  const drawnEdgesCount = isFinale ? graph.edges.length : Math.min(step, graph.edges.length);
  const cumulativeKm = Number(
    graph.edges
      .slice(0, drawnEdgesCount)
      .reduce((acc, e) => acc + e.km, 0)
      .toFixed(1)
  );
  const latestEdgeKm =
    !isFinale && step > 0 && step - 1 < graph.edges.length ? graph.edges[step - 1].km : 0;

  // 3D Camera transform: focuses smoothly on the active star while tilted in 3D,
  // then zooms out to zenith (rotateX: 0deg) on finale to reveal the full constellation!
  const cx = graph.width / 2;
  const cy = graph.height / 2;
  const focusDx = activeNode ? (cx - activeNode.x) * 0.55 : 0;
  const focusDy = activeNode ? (cy - activeNode.y) * 0.55 : 0;
  const orbitZ = isFinale ? 0 : ((step % 5) - 2) * 3.2;

  const planeTransform = isFinale
    ? 'rotateX(0deg) rotateZ(0deg) scale(1) translate3d(0px, 0px, 0px)'
    : `rotateX(36deg) rotateZ(${orbitZ.toFixed(1)}deg) scale(1.26) translate3d(${focusDx.toFixed(
        1
      )}px, ${focusDy.toFixed(1)}px, 0px)`;

  const backdropAlpha = dismissingOut
    ? 0
    : Math.max(0.25, 0.96 - Math.min(0.65, dismissY / 420));

  return (
    <div
      className="flythrough-overlay"
      style={{
        backgroundColor: `rgba(5, 8, 18, ${backdropAlpha.toFixed(2)})`,
        transition: dismissY > 0 ? 'none' : 'background-color 0.22s ease',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Recorrido 3D de constelación"
    >
      <div
        ref={flyGyroRef}
        className={`flythrough-shell ${dismissingOut ? 'gesture-dismiss-out' : ''}`}
        style={
          dismissingOut
            ? ({
                '--dismiss-start-y': `${dismissY}px`,
                '--dismiss-start-scale': Math.max(0.92, 1 - dismissY / 1600).toFixed(3),
              } as React.CSSProperties)
            : dismissY > 0
            ? {
                transition: 'none',
                transform: `translate3d(0, ${dismissY}px, 0) scale(${Math.max(
                  0.92,
                  1 - dismissY / 1600
                ).toFixed(3)})`,
              }
            : { transition: 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)' }
        }
        onPointerDown={(e) => {
          if ((e.target as HTMLElement)?.closest?.('button')) return;
          dragRef.current = { y: e.clientY, time: performance.now() };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          setDismissY(Math.max(0, e.clientY - dragRef.current.y));
        }}
        onPointerUp={(e) => {
          if (!dragRef.current) return;
          const dy = Math.max(0, e.clientY - dragRef.current.y);
          const vy = dy / Math.max(1, performance.now() - dragRef.current.time);
          dragRef.current = null;
          if (dy > 100 || (dy > 45 && vy > 0.5)) {
            soundEngine.stopAnnualAmbience();
            soundEngine.playTap();
            setDismissingOut(true);
            window.setTimeout(() => onClose(), 220);
          } else {
            setDismissY(0);
          }
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          setDismissY(0);
        }}
      >
        {/* Starfield backdrop */}
        <div className="flythrough-sky-stars" aria-hidden="true">
          {SKY_BG_STARS.map((st, idx) => (
            <span
              key={idx}
              className="annual-star-dot"
              style={{
                top: st.top,
                left: st.left,
                width: `${st.size}px`,
                height: `${st.size}px`,
                animationDelay: st.delay,
              }}
            />
          ))}
        </div>

        {/* Top Bar: Title + Live Distance Counter + Controls */}
        <header className="flythrough-header">
          <div className="flythrough-title-group">
            <span className="flythrough-kicker">
              <DoruletLogo size={14} mode="static" /> {title}
            </span>
            <div className="flythrough-km-live tabular">
              <strong>{formatKm(cumulativeKm)}</strong>
              {!isFinale && latestEdgeKm > 0 && (
                <span key={step} className="flythrough-km-delta">
                  +{formatKm(latestEdgeKm)}
                </span>
              )}
              <small>
                · {Math.min(step + 1, totalNodes)}/{totalNodes} estrellas
              </small>
            </div>
          </div>

          <div className="flythrough-btns">
            <button
              type="button"
              className="story-icon-btn"
              onClick={() => {
                const nextMuted = !muted;
                setMuted(nextMuted);
                if (!nextMuted) {
                  soundEngine.unlock();
                  soundEngine.playTap();
                }
              }}
              aria-label={muted ? 'Activar audio' : 'Silenciar audio'}
            >
              {muted ? <VolumeX size={16} strokeWidth={1.75} /> : <Volume2 size={16} strokeWidth={1.75} />}
            </button>
            {!isFinale && (
              <button
                type="button"
                className="story-icon-btn"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Reanudar recorrido' : 'Pausar recorrido'}
              >
                {paused ? <Play size={16} strokeWidth={1.75} /> : <Pause size={16} strokeWidth={1.75} />}
              </button>
            )}
            <button
              type="button"
              className="story-icon-btn"
              onClick={handleClose}
              aria-label="Cerrar recorrido"
            >
              <X size={18} strokeWidth={1.75} />
            </button>
          </div>
        </header>

        {/* Progress Bar */}
        <div className="flythrough-progress-track">
          <div
            className="flythrough-progress-fill"
            style={{
              width: `${isFinale ? 100 : ((step + 1) / totalNodes) * 100}%`,
            }}
          />
        </div>

        {/* 3D Perspective Orbital Constellation Stage */}
        <div className="flythrough-stage">
          <div
            className={`flythrough-plane ${isFinale ? 'is-zenith' : ''}`}
            style={{ transform: planeTransform }}
          >
            <svg
              className="flythrough-svg"
              viewBox={`0 0 ${graph.width} ${graph.height}`}
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="flyGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#F2B84B" />
                  <stop offset="100%" stopColor="#E87A5D" />
                </linearGradient>
                <radialGradient id="flyStarHalo" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#F2B84B" stopOpacity="0.65" />
                  <stop offset="55%" stopColor="#E87A5D" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#F2B84B" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Subtle Astronomical Coordinate Ring (4px gyro parallax) */}
              <g className="gyro-ring-layer">
                <circle
                  cx={cx}
                  cy={cy}
                  r={Math.min(graph.width, graph.height) * 0.44}
                  fill="none"
                  stroke="rgba(248, 250, 252, 0.1)"
                  strokeWidth="1"
                  strokeDasharray="3 5"
                />
                <text x={cx} y={16} textAnchor="middle" fill="rgba(248,250,252,0.34)" fontSize="9" fontWeight="700">
                  N
                </text>
                <text x={cx} y={graph.height - 8} textAnchor="middle" fill="rgba(248,250,252,0.34)" fontSize="9" fontWeight="700">
                  S
                </text>
                <text x={14} y={cy + 3} textAnchor="middle" fill="rgba(248,250,252,0.34)" fontSize="9" fontWeight="700">
                  O
                </text>
                <text x={graph.width - 14} y={cy + 3} textAnchor="middle" fill="rgba(248,250,252,0.34)" fontSize="9" fontWeight="700">
                  E
                </text>
              </g>

              {/* Edges drawn progressively with stroke-dashoffset */}
              {graph.edges.map((ed, idx) => {
                const isVisible = idx < drawnEdgesCount;
                const isLatest = !isFinale && idx === drawnEdgesCount - 1;
                const len = Math.max(1, ed.lengthPx);
                return (
                  <line
                    key={ed.id}
                    x1={ed.x1}
                    y1={ed.y1}
                    x2={ed.x2}
                    y2={ed.y2}
                    stroke={ed.involvesDoru ? 'url(#flyGoldGrad)' : 'rgba(139, 133, 245, 0.58)'}
                    strokeWidth={ed.involvesDoru ? (isLatest ? 2.4 : 1.7) : 1.3}
                    strokeLinecap="round"
                    strokeDasharray={len}
                    strokeDashoffset={isVisible ? 0 : len}
                    style={{ '--zenith-delay': `${idx * 70}ms` } as React.CSSProperties}
                    className={`flythrough-edge ${isVisible ? 'is-drawn' : ''} ${
                      isFinale ? 'flythrough-edge-zenith-pulse' : ''
                    }`}
                  />
                );
              })}

              {/* Constellation Star Nodes */}
              {graph.nodes.map((nd, idx) => {
                const isVisited = isFinale || visitedSet.has(idx);
                const isCurrent = idx === activeNodeIdx;
                return (
                  <g
                    key={nd.id}
                    transform={`translate(${nd.x}, ${nd.y})`}
                    className={`flythrough-node ${isVisited ? 'is-lit' : ''} ${
                      isCurrent ? 'is-active' : ''
                    } ${isCurrent && nd.isDoru ? 'is-doru-igniting' : ''}`}
                  >
                    {/* Refined 1.5px concentric golden ring ignition exclusively on Doru (9.0+) arrival */}
                    {isCurrent && nd.isDoru && isVisited && (
                      <circle
                        key={`ignite-${nd.id}-${step}`}
                        cx={0}
                        cy={0}
                        r={12}
                        fill="none"
                        stroke="#F2B84B"
                        strokeWidth="1.5"
                        className="flythrough-doru-ring"
                      />
                    )}
                    {(nd.isDoru || isCurrent) && isVisited && (
                      <circle
                        cx={0}
                        cy={0}
                        r={isCurrent ? (nd.isDoru ? 26 : 18) : nd.isDoru ? 15 : 9}
                        fill="url(#flyStarHalo)"
                        className={isCurrent ? 'flythrough-active-pulse' : ''}
                      />
                    )}
                    {nd.isDoru ? (
                      <g transform={`scale(${isCurrent ? 0.13 : 0.095}) translate(-100, -100)`}>
                        <path
                          d="M 100 74 L 144 56 L 126 100 L 144 144 L 100 126 L 56 144 L 74 100 L 56 56 Z"
                          fill="#DE6B4F"
                        />
                        <path
                          d="M 98.5 22 Q 100 18.5 101.5 22 C 107 73 127 93 178 98.5 Q 181.5 100 178 101.5 C 127 107 107 127 101.5 178 Q 100 181.5 98.5 178 C 93 127 73 107 22 101.5 Q 18.5 100 22 98.5 C 73 93 93 73 98.5 22 Z"
                          fill="url(#flyGoldGrad)"
                        />
                      </g>
                    ) : (
                      <circle
                        cx={0}
                        cy={0}
                        r={isCurrent ? 5.2 : 3.5}
                        fill={isCurrent ? '#F8FAFC' : '#8B85F5'}
                        stroke="#F8FAFC"
                        strokeWidth={isCurrent ? 1.8 : 1}
                      />
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Bottom Dock: Live Star Arrival Card OR Zenith Finale CTA */}
        <footer className="flythrough-footer">
          {!isFinale && activeNode ? (
            <div
              key={activeNode.id}
              className={`flythrough-arrival-card ${activeNode.isDoru ? 'is-doru' : ''}`}
            >
              <div className="flythrough-arrival-thumb">
                {activePhoto ? (
                  <img src={activePhoto} alt={activeNode.exp.nombre} />
                ) : (
                  <DoruletLogo size={24} mode="static" />
                )}
              </div>
              <div className="flythrough-arrival-info">
                <strong>{activeNode.exp.nombre}</strong>
                <span>
                  {activeNode.exp.fecha}
                  {activeNode.exp.categoria ? ` · ${activeNode.exp.categoria}` : ''}
                </span>
              </div>
              <span
                className={`doru-map-score-badge tabular ${activeNode.isDoru ? 'is-doru' : ''}`}
              >
                {activeNode.isDoru ? (
                  <>
                    <DoruletLogo size={11} mode="static" /> {activeNode.exp.puntaje.toFixed(1)}
                  </>
                ) : (
                  <>
                    <Star size={11} strokeWidth={1.75} fill="currentColor" />{' '}
                    {activeNode.exp.puntaje.toFixed(1)}
                  </>
                )}
              </span>
            </div>
          ) : (
            <div className="flythrough-finale-box">
              <p className="flythrough-finale-summary tabular">
                <strong>{totalNodes} estrellas</strong> ·{' '}
                <span>
                  {graph.dorusCount} {graph.dorusCount === 1 ? 'Doru' : 'Dorus'}
                </span>{' '}
                · <strong>{formatKm(graph.totalKm)}</strong> trazados
              </p>
              <div className="flythrough-finale-actions">
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => {
                    soundEngine.playTap();
                    setPaused(false);
                    setStep(0);
                  }}
                >
                  <RotateCcw size={14} strokeWidth={1.85} />
                  <span>Repetir</span>
                </button>
                <button
                  type="button"
                  className="btn-gold btn-sm"
                  onClick={() => {
                    soundEngine.stopAnnualAmbience();
                    soundEngine.playTap();
                    onSharePoster();
                  }}
                >
                  <Share2 size={14} strokeWidth={1.85} />
                  <span>Compartir Constelación</span>
                </button>
              </div>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
};
