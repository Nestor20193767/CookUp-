import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toBlob } from 'html-to-image';
import {
  Award,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Coins,
  Edit3,
  MapPin,
  Repeat,
  RotateCw,
  Share2,
  Sparkles,
  Star,
  Tag,
  Users,
  X,
} from 'lucide-react';
import type { Experience } from '../types';
import { parsePhotos } from '../utils/photos';
import { soundEngine } from '../utils/soundEngine';
import { AppIcon } from './AppIcon';
import { DoruletLogo } from './DoruletLogo';

interface PhotoLightboxProps {
  experience: Experience | null;
  initialIndex?: number;
  allExperiences?: Experience[];
  onEdit?: (exp: Experience) => void;
  onClose: () => void;
}

const ES_MONTH_NAMES: Record<string, string> = {
  '01': 'Enero',
  '02': 'Febrero',
  '03': 'Marzo',
  '04': 'Abril',
  '05': 'Mayo',
  '06': 'Junio',
  '07': 'Julio',
  '08': 'Agosto',
  '09': 'Septiembre',
  '10': 'Octubre',
  '11': 'Noviembre',
  '12': 'Diciembre',
};

// 8 subtle golden corner micro-sparks triggered when flipping a Doru to Cara B
const DORU_FLIP_SPARKS = [
  { top: '8%', left: '8%', tx: '-16px', ty: '-14px', size: 10, delay: '260ms' },
  { top: '6%', right: '10%', tx: '18px', ty: '-16px', size: 9, delay: '290ms' },
  { top: '26%', left: '4%', tx: '-18px', ty: '-4px', size: 8, delay: '320ms' },
  { top: '28%', right: '4%', tx: '18px', ty: '-6px', size: 8, delay: '300ms' },
  { bottom: '24%', left: '5%', tx: '-16px', ty: '10px', size: 9, delay: '330ms' },
  { bottom: '22%', right: '6%', tx: '16px', ty: '12px', size: 8, delay: '310ms' },
  { bottom: '8%', left: '12%', tx: '-12px', ty: '16px', size: 10, delay: '340ms' },
  { bottom: '8%', right: '12%', tx: '14px', ty: '16px', size: 9, delay: '280ms' },
];

export const PhotoLightbox: React.FC<PhotoLightboxProps> = ({
  experience,
  initialIndex = 0,
  allExperiences = [],
  onEdit,
  onClose,
}) => {
  const photos = parsePhotos(experience?.foto);
  const [index, setIndex] = useState(initialIndex);
  const [flipped, setFlipped] = useState(false);
  const [hasInteractedFlip, setHasInteractedFlip] = useState(false);
  const [flipBurstKey, setFlipBurstKey] = useState(0);
  const [sharing, setSharing] = useState(false);

  // Subtle interactive 3D tilt on Doru front face + live thumb-following horizontal swipe-to-flip
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 30 });
  const [swipeDragX, setSwipeDragX] = useState(0);
  const swipeStartRef = useRef<{ x: number; y: number; lockedAxis: 'none' | 'x' | 'y' } | null>(null);
  const didSwipeRef = useRef(false);
  const frontCaptureRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setIndex(Math.min(initialIndex, Math.max(0, photos.length - 1)));
    setFlipped(false);
    setHasInteractedFlip(false);
    setFlipBurstKey(0);
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 30 });
  }, [experience?.id, initialIndex, photos.length]);

  useEffect(() => {
    if (!experience) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (!flipped && e.key === 'ArrowRight' && photos.length > 1) {
        setIndex((i) => (i + 1) % photos.length);
      }
      if (!flipped && e.key === 'ArrowLeft' && photos.length > 1) {
        setIndex((i) => (i - 1 + photos.length) % photos.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [experience, onClose, photos.length, flipped]);

  // Compute monthly ranking badge (e.g. "#5 de Diciembre")
  const monthlyRankLabel = useMemo(() => {
    if (!experience || !experience.fecha || experience.fecha.length < 7) return null;
    const ym = experience.fecha.slice(0, 7);
    const monthCode = experience.fecha.slice(5, 7);
    const monthName = ES_MONTH_NAMES[monthCode] || monthCode;

    const sameMonth = allExperiences.filter((e) => (e.fecha || '').startsWith(ym));
    if (sameMonth.length === 0) return null;

    const sorted = [...sameMonth].sort((a, b) => {
      if (b.puntaje !== a.puntaje) return b.puntaje - a.puntaje;
      return (b.fecha || '').localeCompare(a.fecha || '');
    });
    const pos = sorted.findIndex((e) => e.id === experience.id);
    if (pos < 0) return null;
    return `#${pos + 1} de ${monthName}`;
  }, [experience, allExperiences]);

  if (!experience) return null;

  const isDoru = experience.puntaje >= 9.0;
  const activePhoto = photos[index] || photos[0] || '';
  const tags = experience.etiquetas
    ? experience.etiquetas
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  const companionText =
    experience.compania === 'Solo' && experience.quien_fue
      ? `Solo • ${experience.quien_fue}`
      : experience.compania || 'En Pareja';

  const budgetText =
    experience.monto != null
      ? `${experience.moneda === 'USD' ? '$' : 'S/'} ${experience.monto.toFixed(2)}${
          experience.rango_costo ? ` · ${experience.rango_costo}` : ''
        }`
      : experience.rango_costo || '—';

  const triggerFlip = (nextFlipped?: boolean) => {
    const target = typeof nextFlipped === 'boolean' ? nextFlipped : !flipped;
    setHasInteractedFlip(true);
    setFlipped(target);
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 30 });

    if (isDoru) {
      if (target) {
        setFlipBurstKey((k) => k + 1);
        soundEngine.playDoruThreshold();
      } else {
        soundEngine.playTap();
      }
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(target ? 20 : 10);
        }
      } catch {
        // ignore
      }
    } else {
      soundEngine.playTap();
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(10);
        }
      } catch {
        // ignore
      }
    }
  };

  const handleCardPointerDown = (e: React.PointerEvent) => {
    // Do not hijack button clicks
    if ((e.target as HTMLElement)?.closest?.('button')) return;
    swipeStartRef.current = { x: e.clientX, y: e.clientY, lockedAxis: 'none' };
    didSwipeRef.current = false;
    setSwipeDragX(0);
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (swipeStartRef.current) {
      const dx = e.clientX - swipeStartRef.current.x;
      const dy = e.clientY - swipeStartRef.current.y;

      if (swipeStartRef.current.lockedAxis === 'none' && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
        swipeStartRef.current.lockedAxis = Math.abs(dx) > Math.abs(dy) * 1.1 ? 'x' : 'y';
      }

      if (swipeStartRef.current.lockedAxis === 'x') {
        didSwipeRef.current = true;
        setSwipeDragX(dx);
        return;
      }
    }

    // Desktop hover 3D tilt when not actively swiping
    if (e.pointerType === 'mouse' && isDoru && !flipped) {
      const rect = e.currentTarget.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      setTilt({
        rx: (0.5 - py) * 9,
        ry: (px - 0.5) * 11,
        gx: px * 100,
        gy: py * 100,
      });
    }
  };

  const finishCardSwipe = (clientX?: number) => {
    if (!swipeStartRef.current) return;
    const locked = swipeStartRef.current.lockedAxis;
    const dx = typeof clientX === 'number' ? clientX - swipeStartRef.current.x : swipeDragX;
    swipeStartRef.current = null;
    setSwipeDragX(0);

    if (locked === 'x' && Math.abs(dx) > 42) {
      triggerFlip(!flipped);
    }
  };

  const handleCardPointerUp = (e: React.PointerEvent) => {
    finishCardSwipe(e.clientX);
  };

  const handleCardPointerCancel = () => {
    finishCardSwipe();
  };

  const handleShareCard = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const node = frontCaptureRef.current;
    if (!node || sharing) return;

    soundEngine.playTap();
    setSharing(true);
    try {
      const blob = await toBlob(node, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: '#0E1320',
      });
      if (!blob) throw new Error('Export failed');

      const safeName = experience.nombre.replace(/[^a-zA-Z0-9-_]+/g, '_').slice(0, 32) || 'recuerdo';
      const fileName = `Dorulet_${safeName}.png`;
      const shareText = isDoru
        ? `✦ Nuevo Doru en Dorulet: ${experience.nombre} (${experience.puntaje.toFixed(1)}/10)`
        : `Recuerdo en Dorulet: ${experience.nombre} (${experience.puntaje.toFixed(1)}/10)`;
      const pngFile = new File([blob], fileName, { type: 'image/png' });

      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [pngFile] })) {
        try {
          await nav.share({ files: [pngFile], title: experience.nombre, text: shareText });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      // Direct download fallback on desktop
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch {
      // ignore export failures
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="lightbox-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className={`lightbox-stage ${isDoru ? 'lightbox-stage-doru' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Close Button OUTSIDE the flipping card so it never triggers an accidental flip */}
        <button
          type="button"
          className="lightbox-close lightbox-close-fixed"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          aria-label="Cerrar tarjeta"
        >
          <X size={20} strokeWidth={1.75} />
        </button>

        {/* Subtle golden corner sparks when flipping a Doru to Cara B */}
        {isDoru && flipped && flipBurstKey > 0 && (
          <div key={flipBurstKey} className="lb-doru-sparks" aria-hidden="true">
            {DORU_FLIP_SPARKS.map((sp, i) => (
              <svg
                key={i}
                className="lb-doru-spark"
                viewBox="0 0 14 14"
                width={sp.size}
                height={sp.size}
                style={
                  {
                    top: sp.top,
                    bottom: sp.bottom,
                    left: sp.left,
                    right: sp.right,
                    '--stx': sp.tx,
                    '--sty': sp.ty,
                    '--sd': sp.delay,
                  } as React.CSSProperties
                }
              >
                <path
                  d="M7 0 L8.8 5.2 L14 7 L8.8 8.8 L7 14 L5.2 8.8 L0 7 L5.2 5.2 Z"
                  fill={i % 2 === 0 ? '#F2B84B' : '#E87A5D'}
                />
              </svg>
            ))}
          </div>
        )}

        {/* 3D Perspective Collector Card Wrapper (Tap OR Horizontal Swipe to Flip!) */}
        <div
          className={`lb-flip-perspective ${isDoru ? 'lb-is-doru' : 'lb-is-recuerdo'} ${
            flipped ? 'is-flipped' : hasInteractedFlip ? 'returning-front' : ''
          } ${swipeDragX !== 0 ? 'is-swiping-3d' : ''}`}
          onPointerDown={handleCardPointerDown}
          onPointerMove={handleCardPointerMove}
          onPointerUp={handleCardPointerUp}
          onPointerCancel={handleCardPointerCancel}
          onPointerLeave={() => {
            if (swipeStartRef.current?.lockedAxis === 'x') {
              finishCardSwipe();
            }
            setTilt({ rx: 0, ry: 0, gx: 50, gy: 30 });
          }}
          onClick={() => {
            if (didSwipeRef.current) {
              didSwipeRef.current = false;
              return;
            }
            triggerFlip();
          }}
        >
          <div
            className="lb-flip-inner"
            style={
              swipeDragX !== 0
                ? {
                    animation: 'none',
                    transition: 'none',
                    transform: `rotateY(${
                      (flipped ? 180 : 0) + Math.max(-75, Math.min(75, swipeDragX * 0.42))
                    }deg) scale(${1 + Math.min(0.035, Math.abs(swipeDragX) / 2800)})`,
                  }
                : !flipped && isDoru && (tilt.rx !== 0 || tilt.ry !== 0)
                ? {
                    transform: `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
                  }
                : undefined
            }
          >
            {/* ============================================================
                CARA A (FRENTE LIMPIO — Foto a sangre object-cover + Título)
               ============================================================ */}
            <div
              ref={frontCaptureRef}
              className={`lb-face lb-face-front ${isDoru ? 'lb-card-doru' : 'lb-card-recuerdo'}`}
            >
              {isDoru && (
                <span
                  className="lb-doru-glare"
                  style={{
                    background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(242, 184, 75, 0.2), transparent 58%)`,
                  }}
                  aria-hidden="true"
                />
              )}

              <div className="lb-front-photo-wrap">
                {activePhoto ? (
                  <img src={activePhoto} alt={experience.nombre} className="lb-front-photo-cover" />
                ) : (
                  <div className="lb-front-photo-placeholder">
                    <DoruletLogo size={72} mode="static" />
                  </div>
                )}

                <div className="lb-front-vignette" aria-hidden="true" />

                {photos.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="lightbox-nav-btn lightbox-nav-prev"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        soundEngine.playTap();
                        setIndex((i) => (i - 1 + photos.length) % photos.length);
                      }}
                      aria-label="Foto anterior"
                    >
                      <ChevronLeft size={20} strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      className="lightbox-nav-btn lightbox-nav-next"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        soundEngine.playTap();
                        setIndex((i) => (i + 1) % photos.length);
                      }}
                      aria-label="Siguiente foto"
                    >
                      <ChevronRight size={20} strokeWidth={1.75} />
                    </button>
                    <span className="lightbox-counter tabular">
                      {index + 1} / {photos.length}
                    </span>
                  </>
                )}

                {/* Score Badge: Doru Star Seal vs. Clean Recuerdo Badge */}
                <div
                  className={`lb-front-score tabular ${
                    isDoru ? 'lb-front-score-doru' : 'lb-front-score-recuerdo'
                  }`}
                >
                  {isDoru ? (
                    <>
                      <DoruletLogo size={15} mode="static" />
                      <span>{experience.puntaje.toFixed(1)} / 10 · Doru</span>
                    </>
                  ) : (
                    <>
                      <Star size={14} strokeWidth={1.75} fill="currentColor" />
                      <span>{experience.puntaje.toFixed(1)} / 10</span>
                    </>
                  )}
                </div>
              </div>

              <div className="lb-front-footer">
                <div className="lb-front-title-block">
                  <h3>{experience.nombre}</h3>
                  <span className="lb-front-date tabular">
                    <Calendar size={12} strokeWidth={1.75} /> {experience.fecha}
                  </span>
                </div>

                <span className="lb-flip-cue">
                  <RotateCw size={13} strokeWidth={1.75} />
                  <span>Desliza o toca</span>
                </span>
              </div>
            </div>

            {/* ============================================================
                CARA B (REVERSO — Detalles completos + Ranking del Mes + Acciones)
               ============================================================ */}
            <div className={`lb-face lb-face-back ${isDoru ? 'lb-card-doru lb-back-doru' : 'lb-card-recuerdo'}`}>
              {/* Doru watermark + diagonal shimmer upon flip completion */}
              {isDoru && (
                <>
                  <div className="lb-back-watermark" aria-hidden="true">
                    <DoruletLogo size={190} mode="static" />
                  </div>
                  {flipped && flipBurstKey > 0 && (
                    <span key={`sh-${flipBurstKey}`} className="lb-back-shimmer" aria-hidden="true" />
                  )}
                </>
              )}

              <div className="lb-back-scroll" onClick={(e) => e.stopPropagation()}>
                {/* Header: Title + Category + Score + Monthly Ranking Badge */}
                <div className="lb-back-header">
                  <div className="lb-back-top-pills">
                    <span className="pill pill-cat">
                      <AppIcon name={experience.category_icon} size={12} /> {experience.categoria}
                    </span>
                    {monthlyRankLabel && (
                      <span className="lb-monthly-rank-pill tabular">
                        <Award size={12} strokeWidth={1.75} /> {monthlyRankLabel}
                      </span>
                    )}
                  </div>

                  <div className="lb-back-title-row">
                    <h3>{experience.nombre}</h3>
                    <span
                      className={`score-pill tabular ${
                        isDoru ? 'score-pill-high' : 'score-pill-neutral'
                      }`}
                    >
                      <Star size={12} strokeWidth={1.75} fill={isDoru ? 'currentColor' : 'none'} />{' '}
                      {experience.puntaje.toFixed(1)}
                    </span>
                  </div>
                </div>

                {/* Personal Note / Intimate Quote */}
                {experience.comentarios && (
                  <div className={`lb-note-box ${isDoru ? 'lb-note-box-doru' : ''}`}>
                    {isDoru && <span className="lb-note-kicker">POR QUÉ FUE INOLVIDABLE</span>}
                    <p>“{experience.comentarios}”</p>
                  </div>
                )}

                {/* Complete Metadata Grid */}
                <div className="lb-meta-grid">
                  <div className="lb-meta-cell">
                    <span className="lb-meta-label">
                      <Calendar size={12} strokeWidth={1.75} /> Fecha
                    </span>
                    <strong className="tabular">{experience.fecha}</strong>
                  </div>

                  <div className="lb-meta-cell">
                    <span className="lb-meta-label">
                      <MapPin size={12} strokeWidth={1.75} /> Ubicación
                    </span>
                    <strong>{experience.direccion || 'Sin ubicación'}</strong>
                  </div>

                  <div className="lb-meta-cell">
                    <span className="lb-meta-label">
                      <Sparkles size={12} strokeWidth={1.75} /> Ocasión
                    </span>
                    <strong>{experience.razon_especial || 'Casual'}</strong>
                  </div>

                  <div className="lb-meta-cell">
                    <span className="lb-meta-label">
                      <Users size={12} strokeWidth={1.75} /> Compañía
                    </span>
                    <strong>{companionText}</strong>
                  </div>

                  <div className="lb-meta-cell">
                    <span className="lb-meta-label">
                      <Coins size={12} strokeWidth={1.75} /> Presupuesto
                    </span>
                    <strong className="tabular">{budgetText}</strong>
                  </div>

                  <div className="lb-meta-cell">
                    <span className="lb-meta-label">
                      <Repeat size={12} strokeWidth={1.75} /> ¿Volvería?
                    </span>
                    <strong>{experience.volveria || '¡Sin duda!'}</strong>
                  </div>
                </div>

                {/* Tags */}
                {tags.length > 0 && (
                  <div className="lb-tags-row">
                    <Tag size={12} strokeWidth={1.75} className="accent-icon" />
                    {tags.map((t) => (
                      <span key={t} className="tag-chip">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}

                {/* Multi-Photo Mini Strip */}
                {photos.length > 1 && (
                  <div className="lb-mini-gallery">
                    <span className="lb-meta-label tabular">Galería ({photos.length} fotos)</span>
                    <div className="lb-mini-strip">
                      {photos.map((src, i) => (
                        <button
                          key={i}
                          type="button"
                          className={`lb-mini-thumb ${i === index ? 'active' : ''}`}
                          onClick={() => {
                            soundEngine.playTap();
                            setIndex(i);
                            triggerFlip(false);
                          }}
                          aria-label={`Ver foto ${i + 1}`}
                        >
                          <img src={src} alt={`${experience.nombre} ${i + 1}`} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Quick Bottom Action Bar */}
              <div className="lb-back-actions" onClick={(e) => e.stopPropagation()}>
                {onEdit && (
                  <button
                    type="button"
                    className="lb-action-btn"
                    onClick={() => {
                      soundEngine.playTap();
                      onClose();
                      onEdit(experience);
                    }}
                  >
                    <Edit3 size={14} strokeWidth={1.75} />
                    <span>Editar</span>
                  </button>
                )}

                <button
                  type="button"
                  className="lb-action-btn"
                  disabled={sharing}
                  onClick={handleShareCard}
                >
                  <Share2 size={14} strokeWidth={1.75} />
                  <span>{sharing ? 'Preparando...' : 'Compartir'}</span>
                </button>

                <button
                  type="button"
                  className="lb-action-btn lb-action-flip-back"
                  onClick={() => triggerFlip(false)}
                >
                  <RotateCw size={14} strokeWidth={1.75} />
                  <span>Volver a la foto</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
