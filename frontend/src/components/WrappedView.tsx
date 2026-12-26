import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Crown,
  Grid,
  Layers,
  MapPin,
  Maximize2,
  Pause,
  Play,
  Repeat,
  RotateCw,
  Sparkles,
  Star,
  Tag,
  Trophy,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { Experience, RecapData } from '../types';
import { getCoverPhoto, parsePhotos } from '../utils/photos';
import { AppIcon } from './AppIcon';
import { DoruletLogo } from './DoruletLogo';
import { PhotoLightbox } from './PhotoLightbox';

function useCountUp(target: number, durationMs = 750, decimals = 0): string {
  const [val, setVal] = useState(0);

  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(target * eased);
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);

  return val.toFixed(decimals);
}

const MONTH_NAMES: Record<string, string> = {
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

function formatPeriodLabel(mode: 'monthly' | 'annual', period: string | null): string {
  if (!period) return '';
  if (mode === 'annual') return period;
  const [y, m] = period.split('-');
  return `${MONTH_NAMES[m] || m} ${y}`;
}

interface WrappedViewProps {
  initialMode?: 'monthly' | 'annual';
  autoStartStory?: boolean;
  onStoryAutoStarted?: () => void;
}

export const WrappedView: React.FC<WrappedViewProps> = ({
  initialMode = 'monthly',
  autoStartStory = false,
  onStoryAutoStarted,
}) => {
  const [mode, setMode] = useState<'monthly' | 'annual'>(initialMode);
  const [period, setPeriod] = useState<string | undefined>(undefined);
  const [recap, setRecap] = useState<RecapData | null>(null);
  const [loading, setLoading] = useState(true);

  // Flipped 3D Doru Constellation cards
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});

  // Photo card deck state
  const [photoView, setPhotoView] = useState<'deck' | 'grid'>('deck');
  const [deckIndex, setDeckIndex] = useState(0);
  const [swipeDir, setSwipeDir] = useState<'left' | 'right' | null>(null);
  const [dragX, setDragX] = useState(0);
  const dragStartRef = useRef<number | null>(null);

  // Trophy cabinet filter
  const [trophyGroup, setTrophyGroup] = useState<string>('Todos');
  const [showLocked, setShowLocked] = useState(true);

  // Lightbox & Full-Screen Story Player
  const [lightboxState, setLightboxState] = useState<{ exp: Experience; photoIdx: number } | null>(null);
  const [storyOpen, setStoryOpen] = useState(false);
  const [storySlide, setStorySlide] = useState(0);
  const [storyPaused, setStoryPaused] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setPeriod(undefined);
  }, [initialMode]);

  useEffect(() => {
    if (autoStartStory && !loading && recap && recap.total > 0) {
      setStorySlide(0);
      setStoryPaused(false);
      setStoryOpen(true);
      onStoryAutoStarted?.();
    }
  }, [autoStartStory, loading, recap, onStoryAutoStarted]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .recap(mode, period)
      .then((res) => {
        if (!active) return;
        setRecap(res);
        setDeckIndex(0);
        setFlippedIds({});
        if (res.selected_period && res.selected_period !== period) {
          setPeriod(res.selected_period);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode, period]);

  const animatedTotal = useCountUp(recap?.total ?? 0, 750, 0);
  const animatedDorus = useCountUp(recap?.dorus_count ?? 0, 820, 0);
  const animatedAvg = useCountUp(recap?.avg_score ?? 0, 850, 2);

  // Flatten ALL photos from every memory for the Card Deck
  const photos = useMemo(() => {
    const raw = recap?.photo_memories ?? [];
    const cards: Array<{ key: string; src: string; photoIdx: number; exp: Experience }> = [];
    raw.forEach((exp) => {
      const list = parsePhotos(exp.foto);
      list.forEach((src, photoIdx) => {
        cards.push({ key: `${exp.id}-${photoIdx}`, src, photoIdx, exp });
      });
    });
    return cards;
  }, [recap]);

  // Narrative Story Slides:
  // 0: Contrast (total recuerdos vs Dorus)
  // 1: Exigencia Index
  // 2 (optional if photos): Polaroid Fan
  // 3: Logros Desbloqueados
  // Last (Climax!): Tu Doru #1 del periodo
  const storySlides = useMemo(() => {
    if (!recap || recap.total === 0) return [] as Array<'contrast' | 'exigencia' | 'photos' | 'medals' | 'climax'>;
    const seq: Array<'contrast' | 'exigencia' | 'photos' | 'medals' | 'climax'> = [
      'contrast',
      'exigencia',
    ];
    if (photos.length > 0) seq.push('photos');
    seq.push('medals');
    seq.push('climax');
    return seq;
  }, [recap, photos.length]);

  const totalSlides = storySlides.length;

  useEffect(() => {
    if (!storyOpen || storyPaused || totalSlides === 0) return;
    const timer = window.setTimeout(() => {
      if (storySlide < totalSlides - 1) {
        setStorySlide((s) => s + 1);
      } else {
        setStoryOpen(false);
      }
    }, 6200);
    return () => window.clearTimeout(timer);
  }, [storyOpen, storyPaused, storySlide, totalSlides]);

  const handleModeSwitch = (nextMode: 'monthly' | 'annual') => {
    setMode(nextMode);
    setPeriod(undefined);
  };

  const toggleFlipCard = (id: string) => {
    setFlippedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const advanceDeck = (direction: 'left' | 'right') => {
    if (photos.length <= 1 || swipeDir) return;
    setSwipeDir(direction);
    window.setTimeout(() => {
      setDeckIndex((prev) =>
        direction === 'left'
          ? (prev + 1) % photos.length
          : (prev - 1 + photos.length) % photos.length
      );
      setSwipeDir(null);
      setDragX(0);
    }, 280);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (photos.length <= 1) return;
    dragStartRef.current = e.clientX;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (dragStartRef.current === null) return;
    setDragX(e.clientX - dragStartRef.current);
  };

  const onPointerUp = () => {
    if (dragStartRef.current === null) return;
    const delta = dragX;
    dragStartRef.current = null;
    if (delta < -65) {
      advanceDeck('left');
    } else if (delta > 65) {
      advanceDeck('right');
    } else {
      setDragX(0);
    }
  };

  const visibleDeckCards = useMemo(() => {
    if (photos.length === 0) return [];
    const count = Math.min(3, photos.length);
    return Array.from({ length: count }, (_, offset) => ({
      item: photos[(deckIndex + offset) % photos.length],
      offset,
    })).reverse();
  }, [photos, deckIndex]);

  const spentSummary = useMemo(() => {
    if (!recap?.spent_totals) return [];
    return Object.entries(recap.spent_totals)
      .filter(([, amount]) => amount > 0)
      .map(([curr, amount]) => `${curr === 'USD' ? '$' : 'S/'} ${amount.toFixed(2)}`);
  }, [recap]);

  const periodTitle = formatPeriodLabel(mode, recap?.selected_period ?? null);
  const doruOfPeriod = recap?.doru_of_period ?? recap?.top_items?.[0] ?? null;
  const doruItems = recap?.doru_items ?? [];
  const paraRepetir = recap?.para_repetir ?? [];

  const unlockedBadges = recap?.badges ?? [];
  const lockedBadges = recap?.locked_badges ?? [];
  const allBadges = useMemo(
    () => [...unlockedBadges, ...lockedBadges],
    [unlockedBadges, lockedBadges]
  );
  const trophyGroups = useMemo(() => {
    const set = new Set<string>();
    allBadges.forEach((b) => set.add(b.group));
    return ['Todos', ...Array.from(set)];
  }, [allBadges]);

  const filteredLocked = useMemo(
    () =>
      trophyGroup === 'Todos'
        ? lockedBadges
        : lockedBadges.filter((b) => b.group === trophyGroup),
    [lockedBadges, trophyGroup]
  );

  const filteredUnlocked = useMemo(
    () =>
      trophyGroup === 'Todos'
        ? unlockedBadges
        : unlockedBadges.filter((b) => b.group === trophyGroup),
    [unlockedBadges, trophyGroup]
  );

  const activeSlideKind = storySlides[storySlide];

  return (
    <div className="view-stack">
      {/* Mode & Period Controls */}
      <div className="wrapped-controls">
        <div className="segmented-control">
          <button
            type="button"
            className={mode === 'monthly' ? 'active' : ''}
            onClick={() => handleModeSwitch('monthly')}
          >
            <Calendar size={14} strokeWidth={1.75} /> Recap Mensual
          </button>
          <button
            type="button"
            className={mode === 'annual' ? 'active' : ''}
            onClick={() => handleModeSwitch('annual')}
          >
            <Sparkles size={14} strokeWidth={1.75} /> Recap Anual
          </button>
        </div>

        {recap && recap.available_periods.length > 0 && (
          <div className="chip-rail">
            {recap.available_periods.map((p) => (
              <button
                key={p}
                type="button"
                className={`cat-chip ${recap.selected_period === p ? 'active' : ''}`}
                onClick={() => setPeriod(p)}
              >
                {mode === 'annual' ? `Año ${p}` : formatPeriodLabel(mode, p)}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="loading-card">
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
            <DoruletLogo size={56} mode="loading" />
          </div>
          <p className="muted-sub">Preparando tu Dorulet Wrapped...</p>
        </div>
      ) : !recap || recap.total === 0 ? (
        <>
          <div className="empty-state">
            <div className="empty-mark">
              <DoruletLogo size={54} mode="static" />
            </div>
            <h3>Este capítulo aún está en blanco</h3>
            <p>
              Guarda tus recuerdos. Los inolvidables (9.0 a 10.0) se convierten en{' '}
              <strong>Dorus</strong> y protagonizan tu Wrapped con cartas volteables y Modo Story.
            </p>
          </div>

          {lockedBadges.length > 0 && (
            <section className="trophy-cabinet-section">
              <div className="section-heading">
                <div>
                  <h2 className="heading-with-icon tabular">
                    <Trophy size={18} strokeWidth={1.75} className="accent-icon" />
                    Repertorio de Logros (0 / {recap?.total_badges_catalog ?? lockedBadges.length})
                  </h2>
                  <p className="muted-sub">
                    Incluye los logros especiales de Dorus, trekking, pareja y gastronomía
                  </p>
                </div>
              </div>
              <div className="chip-rail">
                {trophyGroups.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={`cat-chip ${trophyGroup === g ? 'active' : ''}`}
                    onClick={() => setTrophyGroup(g)}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <div className="badges-grid mt-12">
                {filteredLocked.map((b, i) => (
                  <article
                    key={b.id}
                    className="medal-card medal-locked stagger-in"
                    style={{ '--stagger-i': Math.min(i, 10) } as React.CSSProperties}
                  >
                    <span className="medal-group-tag">{b.group}</span>
                    <div className="medal-icon-box">
                      <AppIcon name={b.icon} size={22} />
                    </div>
                    <h3>{b.title}</h3>
                    <p>{b.desc}</p>
                    <div className="medal-progress-wrap">
                      <div className="medal-progress-track">
                        <div
                          className="medal-progress-fill"
                          style={{
                            width: `${Math.round((b.current / Math.max(1, b.target)) * 100)}%`,
                            background: b.color,
                          }}
                        />
                      </div>
                      <span className="medal-progress-text tabular">
                        {b.current}/{b.target}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <>
          {/* 1. Narrative Contrast Hero + Exigencia Index */}
          <section
            key={`${mode}-${recap.selected_period}`}
            className={`wrapped-hero ${mode === 'annual' ? 'wrapped-annual' : ''}`}
          >
            <div className="wrapped-orb wrapped-orb-1" aria-hidden="true" />
            <div className="wrapped-orb wrapped-orb-2" aria-hidden="true" />

            <div className="wrapped-hero-top">
              <div className="wrapped-eyebrow">
                <DoruletLogo size={18} mode="static" />
                <span>
                  DORULET WRAPPED • {mode === 'annual' ? `AÑO ${periodTitle}` : periodTitle.toUpperCase()}
                </span>
              </div>

              <button
                type="button"
                className="story-launch-btn"
                onClick={() => {
                  setStorySlide(0);
                  setStoryPaused(false);
                  setStoryOpen(true);
                }}
              >
                <Play size={14} strokeWidth={1.75} fill="currentColor" />
                <span>Modo Story</span>
              </button>
            </div>

            <div className="wrapped-big-stat tabular">
              {animatedTotal} {recap.total === 1 ? 'recuerdo' : 'recuerdos'} · {animatedDorus}{' '}
              {recap.dorus_count === 1 ? 'Doru' : 'Dorus'}
            </div>

            <p className="wrapped-contrast-line">
              En {mode === 'annual' ? periodTitle : periodTitle.toLowerCase()} guardaron{' '}
              <strong>
                {recap.total} {recap.total === 1 ? 'recuerdo' : 'recuerdos'}
              </strong>
              …{' '}
              {recap.dorus_count > 0 ? (
                <>
                  y <strong>{recap.dorus_count}</strong>{' '}
                  {recap.dorus_count === 1
                    ? 'se ganó la estrella de Doru.'
                    : 'se ganaron la estrella de Doru.'}
                </>
              ) : (
                <>aún esperan su primer Doru (9.0+).</>
              )}
            </p>

            {/* Exigencia Personality Pill */}
            <div className="exigencia-card">
              <div className="exigencia-pct tabular">
                <span>{recap.exigencia.ratio_pct}%</span>
              </div>
              <div className="exigencia-copy">
                <span className="exigencia-kicker">ÍNDICE DE EXIGENCIA</span>
                <strong>{recap.exigencia.label}</strong>
                <p>{recap.exigencia.description}</p>
              </div>
            </div>

            <div className="wrapped-stat-pills">
              <span className="w-stat-pill tabular">
                <Star size={13} strokeWidth={1.75} className="accent-icon" /> Promedio {animatedAvg} / 10
              </span>
              <span className="w-stat-pill tabular">
                <Tag size={13} strokeWidth={1.75} className="indigo-icon" /> {recap.categories_explored}{' '}
                {recap.categories_explored === 1 ? 'categoría' : 'categorías'}
              </span>
              {recap.top_reason && (
                <span className="w-stat-pill">
                  <Sparkles size={13} strokeWidth={1.75} className="coral-icon" /> {recap.top_reason}
                </span>
              )}
              {recap.top_zone && (
                <span className="w-stat-pill">
                  <MapPin size={13} strokeWidth={1.75} className="accent-icon" /> {recap.top_zone}
                </span>
              )}
              {spentSummary.length > 0 && (
                <span className="w-stat-pill tabular">
                  <Coins size={13} strokeWidth={1.75} className="accent-icon" /> {spentSummary.join(' • ')}
                </span>
              )}
            </div>
          </section>

          {/* 2. Tu Constelación de Dorus (Interactive 3D Tilt + Flip Collector Cards, 100% GPU CSS) */}
          {doruItems.length > 0 && (
            <section className="constellation-section">
              <div className="section-heading">
                <div>
                  <h2 className="heading-with-icon tabular">
                    <DoruletLogo size={19} mode="static" />
                    Tu Constelación de Dorus ({doruItems.length})
                  </h2>
                  <p className="muted-sub">
                    Cartas coleccionables en 3D — inclínala o tócala para girarla y revelar el recuerdo
                  </p>
                </div>
              </div>

              <div className="constellation-grid">
                {doruItems.map((doru, idx) => {
                  const isFlipped = !!flippedIds[doru.id];
                  const cover = getCoverPhoto(doru.foto);
                  return (
                    <div
                      key={doru.id}
                      className={`flip-card ${isFlipped ? 'is-flipped' : ''}`}
                      onClick={() => toggleFlipCard(doru.id)}
                      onPointerMove={(e) => {
                        if (isFlipped) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const px = (e.clientX - rect.left) / rect.width;
                        const py = (e.clientY - rect.top) / rect.height;
                        const rx = (0.5 - py) * 14;
                        const ry = (px - 0.5) * 16;
                        e.currentTarget.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
                        e.currentTarget.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
                        e.currentTarget.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
                        e.currentTarget.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
                      }}
                      onPointerLeave={(e) => {
                        e.currentTarget.style.setProperty('--rx', '0deg');
                        e.currentTarget.style.setProperty('--ry', '0deg');
                        e.currentTarget.style.setProperty('--gx', '72%');
                        e.currentTarget.style.setProperty('--gy', '18%');
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleFlipCard(doru.id);
                        }
                      }}
                    >
                      <div className="flip-card-inner">
                        {/* FRONT FACE: 3D Foil Collector Doru Card */}
                        <div className="flip-face flip-front">
                          <div className="flip-foil-clip" aria-hidden="true">
                            <div className="flip-foil-sheen" />
                          </div>
                          <div className="flip-front-top flip-depth-mid">
                            <span className="doru-seal-badge">
                              <DoruletLogo size={14} mode="static" /> Doru #{idx + 1}
                            </span>
                            <span className="score-pill tabular">
                              <Star size={12} strokeWidth={1.75} fill="currentColor" /> {doru.puntaje.toFixed(1)}
                            </span>
                          </div>

                          <div className="flip-front-center flip-depth-high">
                            <div className="flip-emblem-3d" aria-hidden="true">
                              <DoruletLogo size={42} mode="static" />
                            </div>
                            <span className="flip-cat-label">
                              <AppIcon name={doru.category_icon} size={14} /> {doru.categoria}
                            </span>
                            <h3>{doru.nombre}</h3>
                            <span className="flip-date tabular">{doru.fecha}</span>
                          </div>

                          <div className="flip-front-hint flip-depth-mid">
                            <RotateCw size={13} strokeWidth={1.75} />
                            <span>3D • Toca para girar la carta</span>
                          </div>
                        </div>

                        {/* BACK FACE: Photo + Reason + Zone + Quote */}
                        <div className="flip-face flip-back">
                          {cover && (
                            <div className="flip-back-photo">
                              <img src={cover} alt={doru.nombre} loading="lazy" />
                              <button
                                type="button"
                                className="collector-expand-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLightboxState({ exp: doru, photoIdx: 0 });
                                }}
                                aria-label="Ampliar foto"
                              >
                                <Maximize2 size={14} strokeWidth={1.75} />
                              </button>
                            </div>
                          )}
                          <div className="flip-back-body">
                            <strong>{doru.nombre}</strong>
                            <div className="flip-back-meta">
                              <span className="tabular">
                                <Calendar size={11} strokeWidth={1.75} /> {doru.fecha}
                              </span>
                              {doru.direccion && (
                                <span>
                                  <MapPin size={11} strokeWidth={1.75} /> {doru.direccion}
                                </span>
                              )}
                              {doru.razon_especial && (
                                <span>
                                  <Sparkles size={11} strokeWidth={1.75} /> {doru.razon_especial}
                                </span>
                              )}
                            </div>
                            {doru.comentarios && (
                              <p className="flip-back-quote">“{doru.comentarios}”</p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 3. Tarjeta "Para Repetir" (Top 3 Dorus por categoría) */}
          {paraRepetir.length > 0 && (
            <section className="repeat-guide-card">
              <div className="section-heading">
                <div>
                  <h2 className="heading-with-icon">
                    <Repeat size={18} strokeWidth={1.75} className="accent-icon" />
                    Guía “Para Repetir”
                  </h2>
                  <p className="muted-sub">
                    Tus mejores Dorus por categoría listos para su próximo plan o para compartir
                  </p>
                </div>
              </div>

              <div className="repeat-guide-grid">
                {paraRepetir.map((item) => {
                  const cover = getCoverPhoto(item.foto);
                  return (
                    <article
                      key={item.id}
                      className="repeat-guide-item"
                      onClick={() => cover && setLightboxState({ exp: item, photoIdx: 0 })}
                    >
                      <div className="repeat-guide-cat">
                        <AppIcon name={item.category_icon} size={14} />
                        <span>Tu Doru en {item.categoria}</span>
                      </div>
                      <div className="repeat-guide-row">
                        <div className="repeat-guide-text">
                          <h3>{item.nombre}</h3>
                          {item.direccion && (
                            <span className="muted-sub">
                              <MapPin size={11} strokeWidth={1.75} /> {item.direccion}
                            </span>
                          )}
                        </div>
                        <span className="score-pill tabular">
                          <Star size={12} strokeWidth={1.75} fill="currentColor" /> {item.puntaje.toFixed(1)}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* 4. Interactive Photo Card Deck / Polaroid Collectible Gallery */}
          {photos.length > 0 && (
            <section className="photo-memories-section">
              <div className="section-heading">
                <div>
                  <h2 className="heading-with-icon tabular">
                    <Camera size={18} strokeWidth={1.75} className="accent-icon" />
                    Baraja de Fotos ({photos.length})
                  </h2>
                  <p className="muted-sub">
                    {photoView === 'deck'
                      ? 'Desliza la carta o usa las flechas para recorrer sus fotos'
                      : 'Toca cualquier carta para verla en pantalla completa'}
                  </p>
                </div>
                <div className="deck-mode-toggle">
                  <button
                    type="button"
                    className={photoView === 'deck' ? 'active' : ''}
                    onClick={() => setPhotoView('deck')}
                    title="Vista Baraja"
                  >
                    <Layers size={15} strokeWidth={1.75} />
                    <span>Baraja</span>
                  </button>
                  <button
                    type="button"
                    className={photoView === 'grid' ? 'active' : ''}
                    onClick={() => setPhotoView('grid')}
                    title="Vista Galería"
                  >
                    <Grid size={15} strokeWidth={1.75} />
                    <span>Cartas</span>
                  </button>
                </div>
              </div>

              {photoView === 'deck' ? (
                <div className="deck-wrapper">
                  <div
                    className="deck-stage"
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                  >
                    {visibleDeckCards.map(({ item: card, offset }) => {
                      const item = card.exp;
                      const isTop = offset === 0;
                      const baseTilt = offset === 0 ? 0 : offset === 1 ? 3.5 : -4;
                      const baseY = offset * 10;
                      const baseScale = 1 - offset * 0.055;
                      const liveTilt = isTop ? dragX * 0.045 : baseTilt;
                      const flyX =
                        isTop && swipeDir === 'left'
                          ? -360
                          : isTop && swipeDir === 'right'
                          ? 360
                          : isTop
                          ? dragX
                          : 0;
                      const flyRotate =
                        isTop && swipeDir === 'left'
                          ? -18
                          : isTop && swipeDir === 'right'
                          ? 18
                          : liveTilt;

                      return (
                        <article
                          key={`${card.key}-${offset}`}
                          className={`collector-card ${isTop ? 'collector-card-top' : ''} ${
                            item.puntaje >= 9 ? 'collector-card-gold' : ''
                          }`}
                          style={{
                            zIndex: 10 - offset,
                            transform: `translate3d(${flyX}px, ${baseY}px, 0) scale(${baseScale}) rotate(${flyRotate}deg)`,
                            opacity: isTop && swipeDir ? 0 : 1 - offset * 0.16,
                            transition:
                              isTop && dragStartRef.current !== null
                                ? 'none'
                                : 'transform 0.34s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease',
                          }}
                        >
                          <div className="collector-photo-frame">
                            <img src={card.src} alt={item.nombre} draggable={false} />
                            <div className="collector-photo-vignette" />

                            <div className="collector-top-badges">
                              <span className="collector-cat-pill">
                                <AppIcon name={item.category_icon} size={12} /> {item.categoria}
                              </span>
                              <span className="score-pill tabular">
                                <Star size={12} strokeWidth={1.75} fill="currentColor" /> {item.puntaje.toFixed(1)}
                              </span>
                            </div>

                            {isTop && (
                              <button
                                type="button"
                                className="collector-expand-btn"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLightboxState({ exp: item, photoIdx: card.photoIdx });
                                }}
                                aria-label="Ver foto en grande"
                              >
                                <Maximize2 size={15} strokeWidth={1.75} />
                              </button>
                            )}
                          </div>

                          <div className="collector-footer">
                            <div className="collector-title-row">
                              <h3>{item.nombre}</h3>
                              <span className="collector-date tabular">{item.fecha}</span>
                            </div>
                            <div className="collector-sub-row">
                              {item.direccion && (
                                <span>
                                  <MapPin size={12} strokeWidth={1.75} /> {item.direccion}
                                </span>
                              )}
                              {item.razon_especial && (
                                <span>
                                  <Sparkles size={12} strokeWidth={1.75} /> {item.razon_especial}
                                </span>
                              )}
                            </div>
                            {item.comentarios && (
                              <p className="collector-quote">“{item.comentarios}”</p>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {photos.length > 1 && (
                    <div className="deck-controls">
                      <button
                        type="button"
                        className="deck-nav-btn"
                        onClick={() => advanceDeck('right')}
                        aria-label="Carta anterior"
                      >
                        <ChevronLeft size={20} strokeWidth={1.75} />
                      </button>
                      <span className="deck-counter tabular">
                        {deckIndex + 1} / {photos.length}
                      </span>
                      <button
                        type="button"
                        className="deck-nav-btn"
                        onClick={() => advanceDeck('left')}
                        aria-label="Siguiente carta"
                      >
                        <ChevronRight size={20} strokeWidth={1.75} />
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="polaroid-grid">
                  {photos.map((card, i) => (
                    <article
                      key={card.key}
                      className="polaroid-card stagger-in"
                      style={{ '--stagger-i': Math.min(i, 12) } as React.CSSProperties}
                      onClick={() => setLightboxState({ exp: card.exp, photoIdx: card.photoIdx })}
                    >
                      <div className="polaroid-img-wrap">
                        <img src={card.src} alt={card.exp.nombre} loading="lazy" />
                        <span className="polaroid-score tabular">
                          <Star size={11} strokeWidth={1.75} fill="currentColor" /> {card.exp.puntaje.toFixed(1)}
                        </span>
                      </div>
                      <div className="polaroid-caption">
                        <strong>{card.exp.nombre}</strong>
                        <span className="tabular">
                          {card.exp.fecha}
                          {card.exp.razon_especial ? ` • ${card.exp.razon_especial}` : ''}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 5. Logros & Medallas (30 logros, incluyendo los 9 de Dorus) */}
          <section className="trophy-cabinet-section">
            <div className="section-heading">
              <div>
                <h2 className="heading-with-icon tabular">
                  <Award size={18} strokeWidth={1.75} className="accent-icon" />
                  Logros & Medallas ({unlockedBadges.length} / {recap.total_badges_catalog || allBadges.length})
                </h2>
                <p className="muted-sub">
                  Desbloquea logros de Dorus, trekking, pareja, gastronomía y viajes
                </p>
              </div>
              <button
                type="button"
                className="link-btn"
                onClick={() => setShowLocked((v) => !v)}
              >
                {showLocked ? 'Ocultar pendientes' : `Ver pendientes (${lockedBadges.length})`}
              </button>
            </div>

            <div className="chip-rail">
              {trophyGroups.map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`cat-chip ${trophyGroup === g ? 'active' : ''}`}
                  onClick={() => setTrophyGroup(g)}
                >
                  {g}
                </button>
              ))}
            </div>

            {filteredUnlocked.length > 0 && (
              <div className="badges-grid mt-12">
                {filteredUnlocked.map((b, i) => (
                  <article
                    key={b.id}
                    className="medal-card medal-unlocked stagger-in"
                    style={
                      {
                        borderColor: `${b.color}66`,
                        '--stagger-i': Math.min(i, 8),
                      } as React.CSSProperties
                    }
                  >
                    <span className="medal-group-tag" style={{ color: b.color }}>
                      <Check size={11} strokeWidth={2.2} /> {b.group}
                    </span>
                    <div
                      className="medal-icon-box medal-icon-unlocked"
                      style={{ color: b.color, borderColor: `${b.color}44` }}
                    >
                      <AppIcon name={b.icon} size={22} />
                    </div>
                    <h3 style={{ color: b.color }}>{b.title}</h3>
                    <p>{b.desc}</p>
                  </article>
                ))}
              </div>
            )}

            {showLocked && filteredLocked.length > 0 && (
              <div className="badges-grid mt-12">
                {filteredLocked.map((b, i) => (
                  <article
                    key={b.id}
                    className="medal-card medal-locked stagger-in"
                    style={{ '--stagger-i': Math.min(i, 8) } as React.CSSProperties}
                  >
                    <span className="medal-group-tag">{b.group}</span>
                    <div className="medal-icon-box">
                      <AppIcon name={b.icon} size={22} />
                    </div>
                    <h3>{b.title}</h3>
                    <p>{b.desc}</p>
                    <div className="medal-progress-wrap">
                      <div className="medal-progress-track">
                        <div
                          className="medal-progress-fill"
                          style={{
                            width: `${Math.round((b.current / Math.max(1, b.target)) * 100)}%`,
                            background: b.color,
                          }}
                        />
                      </div>
                      <span className="medal-progress-text tabular">
                        {b.current}/{b.target}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* 6. Top 5 del Periodo */}
          <section>
            <div className="section-heading">
              <h2 className="heading-with-icon">
                <Crown size={18} strokeWidth={1.75} className="accent-icon" />
                {mode === 'monthly' ? 'Lo mejor del mes' : 'Top 5 del año'}
              </h2>
            </div>
            <div className="wrapped-list">
              {recap.top_items.map((item, idx) => (
                <article
                  key={item.id}
                  className={`wrapped-item stagger-in ${idx === 0 ? 'wrapped-item-king' : ''}`}
                  style={{ '--stagger-i': idx } as React.CSSProperties}
                >
                  {getCoverPhoto(item.foto) ? (
                    <button
                      type="button"
                      className="wrapped-thumb-btn"
                      onClick={() => setLightboxState({ exp: item, photoIdx: 0 })}
                      aria-label={`Ver foto de ${item.nombre}`}
                    >
                      <img src={getCoverPhoto(item.foto)} alt={item.nombre} loading="lazy" />
                      <span className="wrapped-thumb-rank tabular">
                        {idx === 0 ? <Crown size={12} strokeWidth={2} /> : `#${idx + 1}`}
                      </span>
                    </button>
                  ) : (
                    <div className="wrapped-rank tabular">
                      {idx === 0 ? <Crown size={20} strokeWidth={1.75} /> : `#${idx + 1}`}
                    </div>
                  )}

                  <div className="wrapped-item-info">
                    <div className="wrapped-item-title-row">
                      <h3>{item.nombre}</h3>
                      {item.puntaje >= 9.0 && (
                        <span className="doru-seal-badge">
                          <DoruletLogo size={12} mode="static" /> Doru
                        </span>
                      )}
                    </div>
                    <div className="wrapped-item-meta">
                      <span>
                        <AppIcon name={item.category_icon} size={12} /> {item.categoria}
                      </span>
                      <span className="tabular">
                        <Calendar size={12} strokeWidth={1.75} /> {item.fecha}
                      </span>
                      {item.direccion && (
                        <span>
                          <MapPin size={12} strokeWidth={1.75} /> {item.direccion}
                        </span>
                      )}
                      {item.monto != null && (
                        <span className="tabular">
                          <Coins size={12} strokeWidth={1.75} /> {item.moneda === 'USD' ? '$' : 'S/'}{' '}
                          {item.monto.toFixed(2)}
                        </span>
                      )}
                    </div>
                    {item.comentarios && (
                      <p className="wrapped-quote">“{item.comentarios}”</p>
                    )}
                  </div>
                  <div className="score-pill tabular">
                    <Star size={13} strokeWidth={1.75} fill="currentColor" /> {item.puntaje.toFixed(1)}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}

      {/* Fullscreen Photo Lightbox */}
      <PhotoLightbox
        experience={lightboxState?.exp ?? null}
        initialIndex={lightboxState?.photoIdx ?? 0}
        onClose={() => setLightboxState(null)}
      />

      {/* Fullscreen Interactive Story Mode (Arco Narrativo: Contraste -> Exigencia -> Fotos -> Logros -> Doru #1) */}
      {storyOpen && recap && recap.total > 0 && (
        <div className="story-overlay" role="dialog" aria-modal="true">
          <div className="story-shell">
            <div className="story-bars">
              {storySlides.map((_, idx) => (
                <div key={idx} className="story-bar-track">
                  <div
                    className={`story-bar-fill ${
                      idx < storySlide
                        ? 'done'
                        : idx === storySlide
                        ? storyPaused
                          ? 'active paused'
                          : 'active'
                        : ''
                    }`}
                  />
                </div>
              ))}
            </div>

            <div className="story-header">
              <span className="story-tag">
                <DoruletLogo size={18} mode="static" /> Dorulet Wrapped • {periodTitle}
              </span>
              <div className="story-header-btns">
                <button
                  type="button"
                  className="story-icon-btn"
                  onClick={() => setStoryPaused((p) => !p)}
                  aria-label={storyPaused ? 'Reanudar' : 'Pausar'}
                >
                  {storyPaused ? <Play size={16} strokeWidth={1.75} /> : <Pause size={16} strokeWidth={1.75} />}
                </button>
                <button
                  type="button"
                  className="story-icon-btn"
                  onClick={() => setStoryOpen(false)}
                  aria-label="Cerrar Story"
                >
                  <X size={18} strokeWidth={1.75} />
                </button>
              </div>
            </div>

            <button
              type="button"
              className="story-tap-left"
              aria-label="Slide anterior"
              onClick={() => setStorySlide((s) => Math.max(0, s - 1))}
            />
            <button
              type="button"
              className="story-tap-right"
              aria-label="Siguiente slide"
              onClick={() => {
                if (storySlide < totalSlides - 1) setStorySlide((s) => s + 1);
                else setStoryOpen(false);
              }}
            />

            <div key={storySlide} className={`story-slide story-bg-${storySlide % 4}`}>
              {/* Slide 1: El Contraste */}
              {activeSlideKind === 'contrast' && (
                <div className="story-center">
                  <span className="story-kicker">
                    {mode === 'monthly' ? 'RESUMEN DEL MES' : `BALANCE DE ${periodTitle}`}
                  </span>
                  <div className="story-contrast-statement">
                    En <strong>{periodTitle}</strong> guardaron{' '}
                    <span className="story-accent-num tabular">{recap.total}</span>{' '}
                    {recap.total === 1 ? 'recuerdo' : 'recuerdos'}…
                  </div>
                  <div className="story-doru-reveal">
                    <DoruletLogo size={52} mode="loading" />
                    <div className="story-hero-number tabular">{recap.dorus_count}</div>
                  </div>
                  <h2>
                    {recap.dorus_count === 1
                      ? 'se convirtió en Doru'
                      : 'se convirtieron en Dorus'}
                  </h2>
                  <p className="story-desc tabular">
                    Promedio general: <strong>{recap.avg_score.toFixed(2)} / 10</strong>
                  </p>
                </div>
              )}

              {/* Slide 2: Índice de Exigencia */}
              {activeSlideKind === 'exigencia' && (
                <div className="story-center">
                  <span className="story-kicker">ÍNDICE DE EXIGENCIA</span>
                  <div className="story-hero-number tabular">{recap.exigencia.ratio_pct}%</div>
                  <h2>{recap.exigencia.label}</h2>
                  <p className="story-desc">{recap.exigencia.description}</p>
                  <div className="story-mini-chips">
                    {recap.top_reason && <span>Ocasión estrella: {recap.top_reason}</span>}
                    {recap.top_zone && <span>Zona favorita: {recap.top_zone}</span>}
                  </div>
                </div>
              )}

              {/* Slide 3: Constelación en Fotos */}
              {activeSlideKind === 'photos' && (
                <div className="story-center">
                  <span className="story-kicker">CARTAS DE RECUERDOS</span>
                  <h2 className="tabular">{photos.length} momentos capturados</h2>
                  <div className="story-polaroid-fan">
                    {photos.slice(0, 3).map((card, i) => (
                      <div key={card.key} className={`story-fan-card fan-${i}`}>
                        <img src={card.src} alt={card.exp.nombre} />
                        <span>{card.exp.nombre}</span>
                      </div>
                    ))}
                  </div>
                  <p className="story-desc">
                    Donde viven los recuerdos que querrás repetir.
                  </p>
                </div>
              )}

              {/* Slide 4: Logros Desbloqueados */}
              {activeSlideKind === 'medals' && (
                <div className="story-center">
                  <span className="story-kicker">LOGROS DESBLOQUEADOS</span>
                  <h2>Su vitrina de {periodTitle}</h2>
                  <div className="story-medals">
                    {(unlockedBadges.length > 0 ? unlockedBadges.slice(0, 4) : lockedBadges.slice(0, 3)).map((b, i) => (
                      <div
                        key={b.id}
                        className="story-medal-pill stagger-in"
                        style={{ '--stagger-i': i } as React.CSSProperties}
                      >
                        <span className="story-medal-icon" style={{ color: b.color }}>
                          <AppIcon name={b.icon} size={20} />
                        </span>
                        <div>
                          <strong style={{ color: b.color }}>{b.title}</strong>
                          <small>{b.desc}</small>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Slide 5 (EL GRAN CIERRE): Tu Doru #1 del Periodo */}
              {activeSlideKind === 'climax' && doruOfPeriod && (
                <div className="story-center">
                  <DoruletLogo size={54} mode="loading" />
                  <span className="story-kicker">
                    TU DORU #1 DE {periodTitle.toUpperCase()}
                  </span>
                  {getCoverPhoto(doruOfPeriod.foto) && (
                    <div className="story-king-photo">
                      <img src={getCoverPhoto(doruOfPeriod.foto)} alt={doruOfPeriod.nombre} />
                    </div>
                  )}
                  <div className="story-king-score tabular">
                    <Star size={15} strokeWidth={1.75} fill="currentColor" /> {doruOfPeriod.puntaje.toFixed(1)} / 10
                  </div>
                  <h2>{doruOfPeriod.nombre}</h2>
                  <p className="story-desc tabular">
                    {doruOfPeriod.categoria} • {doruOfPeriod.fecha}
                    {doruOfPeriod.direccion ? ` • ${doruOfPeriod.direccion}` : ''}
                  </p>
                  {doruOfPeriod.comentarios && (
                    <blockquote className="story-quote">“{doruOfPeriod.comentarios}”</blockquote>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
