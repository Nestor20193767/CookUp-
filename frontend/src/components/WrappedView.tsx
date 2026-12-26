import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Grid,
  Layers,
  MapPin,
  Maximize2,
  Pause,
  Play,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { Experience, RecapData } from '../types';
import { PhotoLightbox } from './PhotoLightbox';

function useCountUp(target: number, durationMs = 750, decimals = 0): string {
  const [val, setVal] = useState(0);

  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      // easeOutCubic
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
  if (mode === 'annual') return `Año ${period}`;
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
  const [lightboxExp, setLightboxExp] = useState<Experience | null>(null);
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
  const animatedAvg = useCountUp(recap?.avg_score ?? 0, 850, 2);

  const photos = recap?.photo_memories ?? [];
  const totalSlides = useMemo(() => {
    if (!recap || recap.total === 0) return 0;
    return photos.length > 0 ? 4 : 3;
  }, [recap, photos.length]);

  // Auto-advance Story slides every 6 seconds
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
    })).reverse(); // render back-to-front
  }, [photos, deckIndex]);

  const spentSummary = useMemo(() => {
    if (!recap?.spent_totals) return [];
    return Object.entries(recap.spent_totals)
      .filter(([, amount]) => amount > 0)
      .map(([curr, amount]) => `${curr === 'USD' ? '$' : 'S/'} ${amount.toFixed(2)}`);
  }, [recap]);

  const periodTitle = formatPeriodLabel(mode, recap?.selected_period ?? null);
  const kingItem = recap?.top_items?.[0] ?? null;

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
            📅 Recap Mensual
          </button>
          <button
            type="button"
            className={mode === 'annual' ? 'active' : ''}
            onClick={() => handleModeSwitch('annual')}
          >
            🎆 Recap Anual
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
                {formatPeriodLabel(mode, p)}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="loading-card">
          <div className="boot-spinner" style={{ margin: '0 auto 12px' }} />
          <p className="muted-sub">Armando su CookUp Wrapped...</p>
        </div>
      ) : !recap || recap.total === 0 ? (
        <>
          <div className="empty-state">
            <div className="empty-emoji">✨</div>
            <h3>Aún no hay recuerdos en este periodo</h3>
            <p>
              Registra salidas, trekkings, fotos y momentos especiales para desbloquear tu Wrapped
              con cartas interactivas, Modo Story y tus medallas.
            </p>
          </div>

          {lockedBadges.length > 0 && (
            <section className="trophy-cabinet-section">
              <div className="section-heading">
                <div>
                  <h2>🏆 Repertorio de Logros (0 / {recap?.total_badges_catalog ?? lockedBadges.length})</h2>
                  <p className="muted-sub">
                    Todos los logros que pueden desbloquear juntos en trekkings, citas, viajes y más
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
                    <div className="medal-icon">{b.icon}</div>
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
                      <span className="medal-progress-text">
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
          {/* Animated Aurora Hero Card */}
          <section
            key={`${mode}-${recap.selected_period}`}
            className={`wrapped-hero ${mode === 'annual' ? 'wrapped-annual' : ''}`}
          >
            <div className="wrapped-orb wrapped-orb-1" aria-hidden="true" />
            <div className="wrapped-orb wrapped-orb-2" aria-hidden="true" />

            <div className="wrapped-hero-top">
              <div className="wrapped-eyebrow">
                <Sparkles size={15} />
                <span>
                  {mode === 'monthly'
                    ? `COOKUP WRAPPED • ${periodTitle.toUpperCase()}`
                    : `COOKUP WRAPPED • ${periodTitle.toUpperCase()}`}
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
                <Play size={14} fill="currentColor" />
                <span>Modo Story</span>
              </button>
            </div>

            <div className="wrapped-big-stat">
              {animatedTotal} {recap.total === 1 ? 'Momento' : 'Momentos'} Inolvidables
            </div>

            <div className="wrapped-stat-pills">
              <span className="w-stat-pill">⭐ Promedio {animatedAvg} / 10</span>
              <span className="w-stat-pill">🏷️ {recap.categories_explored} categoría(s)</span>
              {recap.top_reason && <span className="w-stat-pill">✨ {recap.top_reason}</span>}
              {recap.top_zone && <span className="w-stat-pill">📍 {recap.top_zone}</span>}
              {spentSummary.length > 0 && (
                <span className="w-stat-pill">💵 {spentSummary.join(' • ')}</span>
              )}
            </div>
          </section>

          {/* Interactive Photo Card Deck / Polaroid Collectible Gallery */}
          {photos.length > 0 && (
            <section className="photo-memories-section">
              <div className="section-heading">
                <div>
                  <h2>🃏 Cartas de Recuerdos ({photos.length})</h2>
                  <p className="muted-sub">
                    {photoView === 'deck'
                      ? 'Desliza la carta o usa las flechas para pasar tus fotos del periodo'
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
                    <Layers size={15} />
                    <span>Baraja</span>
                  </button>
                  <button
                    type="button"
                    className={photoView === 'grid' ? 'active' : ''}
                    onClick={() => setPhotoView('grid')}
                    title="Vista Galería"
                  >
                    <Grid size={15} />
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
                    {visibleDeckCards.map(({ item, offset }) => {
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
                          key={`${item.id}-${offset}`}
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
                            <img src={item.foto} alt={item.nombre} draggable={false} />
                            <div className="collector-photo-vignette" />

                            <div className="collector-top-badges">
                              <span className="collector-cat-pill">
                                {item.category_icon} {item.categoria}
                              </span>
                              <span className="score-pill">
                                <Star size={12} fill="currentColor" /> {item.puntaje.toFixed(1)}
                              </span>
                            </div>

                            {isTop && (
                              <button
                                type="button"
                                className="collector-expand-btn"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLightboxExp(item);
                                }}
                                aria-label="Ver foto en grande"
                              >
                                <Maximize2 size={15} />
                              </button>
                            )}
                          </div>

                          <div className="collector-footer">
                            <div className="collector-title-row">
                              <h3>{item.nombre}</h3>
                              <span className="collector-date">{item.fecha}</span>
                            </div>
                            <div className="collector-sub-row">
                              {item.direccion && (
                                <span>
                                  <MapPin size={12} /> {item.direccion}
                                </span>
                              )}
                              {item.razon_especial && <span>✨ {item.razon_especial}</span>}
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
                        <ChevronLeft size={20} />
                      </button>
                      <span className="deck-counter">
                        {deckIndex + 1} / {photos.length}
                      </span>
                      <button
                        type="button"
                        className="deck-nav-btn"
                        onClick={() => advanceDeck('left')}
                        aria-label="Siguiente carta"
                      >
                        <ChevronRight size={20} />
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="polaroid-grid">
                  {photos.map((item, i) => (
                    <article
                      key={item.id}
                      className="polaroid-card stagger-in"
                      style={{ '--stagger-i': i } as React.CSSProperties}
                      onClick={() => setLightboxExp(item)}
                    >
                      <div className="polaroid-img-wrap">
                        <img src={item.foto} alt={item.nombre} loading="lazy" />
                        <span className="polaroid-score">⭐ {item.puntaje.toFixed(1)}</span>
                      </div>
                      <div className="polaroid-caption">
                        <strong>{item.nombre}</strong>
                        <span>
                          {item.fecha}
                          {item.razon_especial ? ` • ${item.razon_especial}` : ''}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Dynamic Unlocked Medals + Full 22-Badge Trophy Cabinet */}
          <section className="trophy-cabinet-section">
            <div className="section-heading">
              <div>
                <h2>
                  🏅 Logros & Medallas ({unlockedBadges.length} / {recap.total_badges_catalog || allBadges.length})
                </h2>
                <p className="muted-sub">
                  Desbloquea logros de trekking, romance, gastronomía, viajes y fotos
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
                        borderColor: `${b.color}70`,
                        '--stagger-i': Math.min(i, 8),
                      } as React.CSSProperties
                    }
                  >
                    <span className="medal-group-tag" style={{ color: b.color }}>
                      ✓ {b.group}
                    </span>
                    <div className="medal-icon">{b.icon}</div>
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
                    <div className="medal-icon">{b.icon}</div>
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
                      <span className="medal-progress-text">
                        {b.current}/{b.target}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Top 5 of the Period (with visual photo support!) */}
          <section>
            <div className="section-heading">
              <h2>
                👑 {mode === 'monthly' ? 'Lo Mejor del Mes' : 'Top 5 Absoluto del Año'}
              </h2>
            </div>
            <div className="wrapped-list">
              {recap.top_items.map((item, idx) => (
                <article
                  key={item.id}
                  className={`wrapped-item stagger-in ${idx === 0 ? 'wrapped-item-king' : ''}`}
                  style={{ '--stagger-i': idx } as React.CSSProperties}
                >
                  {item.foto ? (
                    <button
                      type="button"
                      className="wrapped-thumb-btn"
                      onClick={() => setLightboxExp(item)}
                      aria-label={`Ver foto de ${item.nombre}`}
                    >
                      <img src={item.foto} alt={item.nombre} loading="lazy" />
                      <span className="wrapped-thumb-rank">
                        {idx === 0 ? '👑' : `#${idx + 1}`}
                      </span>
                    </button>
                  ) : (
                    <div className="wrapped-rank">{idx === 0 ? '👑' : `#${idx + 1}`}</div>
                  )}

                  <div className="wrapped-item-info">
                    <h3>{item.nombre}</h3>
                    <div className="wrapped-item-meta">
                      <span>
                        {item.category_icon} {item.categoria}
                      </span>
                      <span>
                        <Calendar size={12} /> {item.fecha}
                      </span>
                      {item.direccion && (
                        <span>
                          <MapPin size={12} /> {item.direccion}
                        </span>
                      )}
                      {item.monto != null && (
                        <span>
                          💵 {item.moneda === 'USD' ? '$' : 'S/'} {item.monto.toFixed(2)}
                        </span>
                      )}
                    </div>
                    {item.comentarios && (
                      <p className="wrapped-quote">“{item.comentarios}”</p>
                    )}
                  </div>
                  <div className="score-pill">
                    <Star size={13} fill="currentColor" /> {item.puntaje.toFixed(1)}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}

      {/* Fullscreen Photo Lightbox */}
      <PhotoLightbox experience={lightboxExp} onClose={() => setLightboxExp(null)} />

      {/* Fullscreen Interactive Spotify-Wrapped Story Mode */}
      {storyOpen && recap && recap.total > 0 && (
        <div className="story-overlay" role="dialog" aria-modal="true">
          <div className="story-shell">
            {/* Progress Bars */}
            <div className="story-bars">
              {Array.from({ length: totalSlides }).map((_, idx) => (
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

            {/* Top Controls */}
            <div className="story-header">
              <span className="story-tag">✨ CookUp Wrapped • {periodTitle}</span>
              <div className="story-header-btns">
                <button
                  type="button"
                  className="story-icon-btn"
                  onClick={() => setStoryPaused((p) => !p)}
                  aria-label={storyPaused ? 'Reanudar' : 'Pausar'}
                >
                  {storyPaused ? <Play size={16} /> : <Pause size={16} />}
                </button>
                <button
                  type="button"
                  className="story-icon-btn"
                  onClick={() => setStoryOpen(false)}
                  aria-label="Cerrar Story"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Tap Navigation Zones */}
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

            {/* Slide Content */}
            <div key={storySlide} className={`story-slide story-bg-${storySlide % 4}`}>
              {storySlide === 0 && (
                <div className="story-center">
                  <span className="story-kicker">
                    {mode === 'monthly' ? 'RESUMEN DEL MES' : 'BALANCE DEL AÑO'}
                  </span>
                  <div className="story-hero-number">{recap.total}</div>
                  <h2>
                    {recap.total === 1
                      ? 'Recuerdo increíble guardado'
                      : 'Recuerdos increíbles guardados'}
                  </h2>
                  <p className="story-desc">
                    Promedio de disfrute de <strong>⭐ {recap.avg_score.toFixed(2)} / 10</strong>
                    {recap.top_reason ? (
                      <>
                        <br />
                        Su ocasión estrella fue <strong>✨ {recap.top_reason}</strong>
                      </>
                    ) : null}
                    {recap.top_zone ? (
                      <>
                        <br />
                        Zona favorita: <strong>📍 {recap.top_zone}</strong>
                      </>
                    ) : null}
                  </p>
                </div>
              )}

              {storySlide === 1 && kingItem && (
                <div className="story-center">
                  <span className="story-kicker">👑 EL #1 INDISCUTIBLE</span>
                  {kingItem.foto && (
                    <div className="story-king-photo">
                      <img src={kingItem.foto} alt={kingItem.nombre} />
                    </div>
                  )}
                  <div className="story-king-score">⭐ {kingItem.puntaje.toFixed(1)} / 10</div>
                  <h2>{kingItem.nombre}</h2>
                  <p className="story-desc">
                    {kingItem.category_icon} {kingItem.categoria} • {kingItem.fecha}
                    {kingItem.direccion ? ` • ${kingItem.direccion}` : ''}
                  </p>
                  {kingItem.comentarios && (
                    <blockquote className="story-quote">“{kingItem.comentarios}”</blockquote>
                  )}
                </div>
              )}

              {photos.length > 0 && storySlide === 2 && (
                <div className="story-center">
                  <span className="story-kicker">📸 SUS CARTAS DE FOTOS</span>
                  <h2>{photos.length} momentos capturados</h2>
                  <div className="story-polaroid-fan">
                    {photos.slice(0, 3).map((p, i) => (
                      <div key={p.id} className={`story-fan-card fan-${i}`}>
                        <img src={p.foto} alt={p.nombre} />
                        <span>{p.nombre}</span>
                      </div>
                    ))}
                  </div>
                  <p className="story-desc">
                    Cada foto cuenta una historia que vale oro ✨
                  </p>
                </div>
              )}

              {storySlide === totalSlides - 1 && (
                <div className="story-center">
                  <span className="story-kicker">🏅 LOGROS DESBLOQUEADOS</span>
                  <h2>¡Gran {mode === 'monthly' ? 'mes' : 'año'} juntos!</h2>
                  <div className="story-medals">
                    {(unlockedBadges.length > 0 ? unlockedBadges.slice(0, 4) : lockedBadges.slice(0, 3)).map((b, i) => (
                      <div
                        key={b.id}
                        className="story-medal-pill stagger-in"
                        style={{ '--stagger-i': i } as React.CSSProperties}
                      >
                        <span>{b.icon}</span>
                        <div>
                          <strong style={{ color: b.color }}>{b.title}</strong>
                          <small>{b.desc}</small>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
