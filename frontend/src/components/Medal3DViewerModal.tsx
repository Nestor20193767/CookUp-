import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw, X } from 'lucide-react';
import type { RecapBadge } from '../types';
import { soundEngine } from '../utils/soundEngine';
import { AppIcon } from './AppIcon';
import { DoruletLogo } from './DoruletLogo';

interface Medal3DViewerModalProps {
  badge: RecapBadge | null;
  periodLabel: string;
  onClose: () => void;
}

const INDIGO_GROUPS = new Set(['Recuerdos', 'Mapa', 'Viajes', 'Productos']);

export const Medal3DViewerModal: React.FC<Medal3DViewerModalProps> = ({
  badge,
  periodLabel,
  onClose,
}) => {
  const coinRef = useRef<HTMLDivElement | null>(null);
  const frontGlareRef = useRef<HTMLSpanElement | null>(null);
  const backGlareRef = useRef<HTMLSpanElement | null>(null);

  const [dismissY, setDismissY] = useState(0);
  const [dismissingOut, setDismissingOut] = useState(false);
  const [reducedFlipped, setReducedFlipped] = useState(false);

  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    []
  );

  // Physics state kept in refs for silky 60fps rAF updates with ZERO React re-renders
  const physRef = useRef({
    rotY: 0,
    rotX: 0,
    velY: 0,
    dragging: false,
    introActive: false,
    needsSnapClick: false,
  });

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    axis: 'none' | 'spin' | 'dismiss';
  } | null>(null);

  const applyCoinTransform = (rotY: number, rotX: number, scale = 1) => {
    const coin = coinRef.current;
    if (!coin) return;
    coin.style.transform = `scale(${scale.toFixed(4)}) rotateX(${rotX.toFixed(
      2
    )}deg) rotateY(${rotY.toFixed(2)}deg)`;

    // Specular glare shifts smoothly across the metallic face with rotation angle
    const rad = (rotY * Math.PI) / 180;
    const glarePos = 50 + Math.sin(rad) * 44;
    const glareAlpha = 0.08 + Math.abs(Math.sin(rad)) * 0.24;
    if (frontGlareRef.current) {
      frontGlareRef.current.style.background = `linear-gradient(120deg, transparent ${
        glarePos - 26
      }%, rgba(255, 255, 255, ${glareAlpha.toFixed(2)}) ${glarePos}%, transparent ${
        glarePos + 26
      }%)`;
    }
    if (backGlareRef.current) {
      backGlareRef.current.style.background = `linear-gradient(120deg, transparent ${
        100 - glarePos - 26
      }%, rgba(255, 255, 255, ${glareAlpha.toFixed(2)}) ${100 - glarePos}%, transparent ${
        100 - glarePos + 26
      }%)`;
    }
  };

  useEffect(() => {
    if (!badge) return;

    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';

    setDismissY(0);
    setDismissingOut(false);
    setReducedFlipped(false);

    soundEngine.playBadgePop(0);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    if (reducedMotion) {
      physRef.current = {
        rotY: 0,
        rotX: 0,
        velY: 0,
        dragging: false,
        introActive: false,
        needsSnapClick: false,
      };
      applyCoinTransform(0, 0, 1);
      return () => {
        window.removeEventListener('keydown', onKey);
        document.body.style.overflow = prevOverflow;
        document.documentElement.style.overscrollBehavior = prevOverscroll;
      };
    }

    // Presentation intro spin: scale 0.7 -> 1, rotateY -180deg -> 0deg (480ms)
    const introStart = performance.now();
    const introDur = 480;
    physRef.current = {
      rotY: -180,
      rotX: 0,
      velY: 0,
      dragging: false,
      introActive: true,
      needsSnapClick: false,
    };

    let rafId = 0;
    const tick = (now: number) => {
      const p = physRef.current;

      if (p.introActive) {
        const t = Math.min(1, (now - introStart) / introDur);
        const eased = 1 - Math.pow(1 - t, 3);
        p.rotY = -180 * (1 - eased);
        const sc = 0.7 + 0.3 * eased;
        applyCoinTransform(p.rotY, 0, sc);
        if (t >= 1) {
          p.introActive = false;
          p.rotY = 0;
          applyCoinTransform(0, 0, 1);
        }
      } else if (!p.dragging) {
        // Apply momentum with 0.94 friction, then gently snap to nearest 0deg / 180deg face
        if (Math.abs(p.velY) > 0.22) {
          p.rotY += p.velY;
          p.velY *= 0.94;
          p.rotX *= 0.9;
        } else {
          p.velY = 0;
          const nearestFace = Math.round(p.rotY / 180) * 180;
          const diff = nearestFace - p.rotY;
          if (Math.abs(diff) > 0.08) {
            p.rotY += diff * 0.14;
          } else {
            p.rotY = nearestFace;
            if (p.needsSnapClick) {
              p.needsSnapClick = false;
              soundEngine.playMedalSnap();
            }
          }
          p.rotX *= 0.86;
          if (Math.abs(p.rotX) < 0.05) p.rotX = 0;
        }
        applyCoinTransform(p.rotY, p.rotX, 1);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overscrollBehavior = prevOverscroll;
    };
  }, [badge, reducedMotion, onClose]);

  if (!badge) return null;

  const isIndigoMetal = INDIGO_GROUPS.has(badge.group);
  const backdropAlpha = dismissingOut
    ? 0
    : Math.max(0.2, 0.86 - Math.min(0.65, dismissY / 400));

  const completeDismiss = () => {
    if (dismissingOut) return;
    soundEngine.playTap();
    setDismissingOut(true);
    window.setTimeout(() => onClose(), 220);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dismissingOut || (e.target as HTMLElement)?.closest?.('button')) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: performance.now(),
      axis: 'none',
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;

    const dxTotal = e.clientX - st.startX;
    const dyTotal = e.clientY - st.startY;

    if (st.axis === 'none' && (Math.abs(dxTotal) > 8 || Math.abs(dyTotal) > 8)) {
      if (dyTotal > 0 && Math.abs(dyTotal) > Math.abs(dxTotal) * 1.45) {
        st.axis = 'dismiss';
      } else if (!reducedMotion) {
        st.axis = 'spin';
        physRef.current.introActive = false;
        physRef.current.dragging = true;
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    if (st.axis === 'dismiss') {
      setDismissY(Math.max(0, dyTotal));
      return;
    }

    if (st.axis === 'spin') {
      const now = performance.now();
      const dt = Math.max(8, now - st.lastTime);
      const stepDx = e.clientX - st.lastX;
      const stepDy = e.clientY - st.lastY;

      const deltaDegY = stepDx * 1.15;
      physRef.current.rotY += deltaDegY;
      physRef.current.rotX = Math.max(-15, Math.min(15, physRef.current.rotX - stepDy * 0.25));
      physRef.current.velY = (deltaDegY / dt) * 16.5;

      applyCoinTransform(physRef.current.rotY, physRef.current.rotX, 1);

      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.lastTime = now;
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const axis = st.axis;
    const dy = Math.max(0, e.clientY - st.startY);
    dragRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(st.pointerId)) {
        e.currentTarget.releasePointerCapture(st.pointerId);
      }
    } catch {
      // ignore
    }

    if (axis === 'dismiss') {
      if (dy > 95) {
        completeDismiss();
      } else {
        setDismissY(0);
      }
      return;
    }

    if (axis === 'spin') {
      physRef.current.dragging = false;
      physRef.current.needsSnapClick = true;
      // Clamp maximum angular velocity for physical feel & trigger metallic chime on fast flick
      const v = Math.max(-38, Math.min(38, physRef.current.velY));
      physRef.current.velY = v;
      if (Math.abs(v) > 6.5) {
        soundEngine.playMedalSpin(Math.min(1.2, Math.abs(v) / 22));
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(12);
          }
        } catch {
          // ignore
        }
      }
    }
  };

  return (
    <div
      className="medal-viewer-backdrop"
      style={{
        backgroundColor: `rgba(5, 8, 20, ${backdropAlpha.toFixed(2)})`,
        transition: dismissY > 0 ? 'none' : 'background-color 0.22s ease',
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Medalla desbloqueada: ${badge.title}`}
    >
      <div
        className={`medal-viewer-stage ${isIndigoMetal ? 'metal-indigo' : 'metal-gold'} ${
          dismissingOut ? 'gesture-dismiss-out' : ''
        }`}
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
        onClick={(e) => e.stopPropagation()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        <button
          type="button"
          className="story-icon-btn medal-viewer-close"
          onClick={() => {
            soundEngine.playTap();
            onClose();
          }}
          aria-label="Cerrar medalla"
        >
          <X size={18} strokeWidth={1.85} />
        </button>

        {/* Radial celebration halo behind the coin */}
        <div className="medal-viewer-halo" aria-hidden="true" />

        {/* 180x180 Physical 3D Collectible Coin */}
        <div className="medal-coin-scene">
          <div
            ref={coinRef}
            className={`medal-coin-3d ${reducedMotion && reducedFlipped ? 'is-reduced-back' : ''}`}
          >
            {/* Simulated Metallic Thickness Rim Layers (translateZ -3px .. +3px) */}
            <span className="medal-rim-layer" style={{ transform: 'translateZ(-3px)' }} aria-hidden="true" />
            <span className="medal-rim-layer" style={{ transform: 'translateZ(-1.5px)' }} aria-hidden="true" />
            <span className="medal-rim-layer" style={{ transform: 'translateZ(0px)' }} aria-hidden="true" />
            <span className="medal-rim-layer" style={{ transform: 'translateZ(1.5px)' }} aria-hidden="true" />
            <span className="medal-rim-layer" style={{ transform: 'translateZ(3px)' }} aria-hidden="true" />

            {/* FRONT FACE */}
            <div className="medal-coin-face medal-coin-front">
              <span ref={frontGlareRef} className="medal-coin-glare" aria-hidden="true" />
              <div className="medal-coin-inner-ring">
                <span className="medal-coin-group">{badge.group}</span>
                <div className="medal-coin-emboss">
                  <AppIcon name={badge.icon} size={46} strokeWidth={1.65} />
                </div>
                <strong className="medal-coin-front-title">{badge.title}</strong>
              </div>
            </div>

            {/* BACK FACE (Engraved 8-point compass star + period + DORULET) */}
            <div className="medal-coin-face medal-coin-back">
              <span ref={backGlareRef} className="medal-coin-glare" aria-hidden="true" />
              <div className="medal-coin-inner-ring medal-coin-back-ring">
                <DoruletLogo size={42} mode="static" />
                <span className="medal-coin-period">{periodLabel || 'Desbloqueada'}</span>
                <p className="medal-coin-back-desc">{badge.desc}</p>
                <span className="medal-coin-signature">DORULET</span>
              </div>
            </div>
          </div>
        </div>

        {/* Medal Info & Gesture Hint */}
        <div className="medal-viewer-copy">
          <span className="medal-viewer-kicker">{badge.group.toUpperCase()} • LOGRO DESBLOQUEADO</span>
          <h3>{badge.title}</h3>
          <p>{badge.desc}</p>

          {reducedMotion ? (
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                soundEngine.playTap();
                setReducedFlipped((f) => !f);
              }}
            >
              <RotateCw size={14} strokeWidth={1.85} /> Voltear medalla
            </button>
          ) : (
            <span className="medal-viewer-hint">
              <RotateCw size={13} strokeWidth={1.85} /> Desliza para girar la medalla
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
