import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toBlob } from 'html-to-image';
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
  Medal,
  Pause,
  Play,
  Repeat,
  RotateCw,
  Share2,
  Sparkles,
  Star,
  Tag,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { Experience, RecapData } from '../types';
import { getCoverPhoto, parsePhotos } from '../utils/photos';
import { soundEngine } from '../utils/soundEngine';
import { AppIcon } from './AppIcon';
import { DoruletLogo } from './DoruletLogo';
import { PhotoLightbox } from './PhotoLightbox';
import { WrappedShareSheet } from './WrappedShareSheet';

function useCountUp(target: number, durationMs = 750, decimals = 0, resetKey?: string | number): string {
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
  }, [target, durationMs, resetKey]);

  return val.toFixed(decimals);
}

const StoryCountUp: React.FC<{
  target: number;
  decimals?: number;
  suffix?: string;
  durationMs?: number;
  className?: string;
}> = ({ target, decimals = 0, suffix = '', durationMs = 700, className = '' }) => {
  const formatted = useCountUp(target, durationMs, decimals);
  return (
    <span className={`tabular ${className}`}>
      {formatted}
      {suffix}
    </span>
  );
};

type StorySlideKind =
  | 'contrast'
  | 'exigencia'
  | 'rhythm'
  | 'photos'
  | 'medals'
  | 'podium'
  | 'climax'
  | 'poster';

const MICRO_STARS = [
  { top: '14%', left: '12%', size: 8, delay: '0s', dur: '4.2s' },
  { top: '20%', right: '14%', size: 10, delay: '0.6s', dur: '5.1s' },
  { top: '38%', left: '8%', size: 6, delay: '1.2s', dur: '4.6s' },
  { top: '44%', right: '10%', size: 7, delay: '0.3s', dur: '5.5s' },
  { top: '68%', left: '14%', size: 9, delay: '0.9s', dur: '4.8s' },
  { top: '74%', right: '15%', size: 7, delay: '1.5s', dur: '5.2s' },
  { top: '28%', left: '24%', size: 6, delay: '0.5s', dur: '4.9s' },
  { top: '62%', right: '22%', size: 8, delay: '1.1s', dur: '4.4s' },
];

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

  // Lightbox & Full-Screen 8-Slide Story Player + PNG Share
  const [lightboxState, setLightboxState] = useState<{ exp: Experience; photoIdx: number } | null>(null);
  const [storyOpen, setStoryOpen] = useState(false);
  const [storySlide, setStorySlide] = useState(0);
  const [storyDir, setStoryDir] = useState<'next' | 'prev'>('next');
  const [storyPaused, setStoryPaused] = useState(false);
  const [storyMuted, setStoryMuted] = useState<boolean>(() => !soundEngine.isEnabled());
  const [exportingTarget, setExportingTarget] = useState<'none' | 'story' | 'hero'>('none');
  const [shareSheet, setShareSheet] = useState<{
    previewUrl: string;
    fileName: string;
    text: string;
  } | null>(null);

  const storyShellRef = useRef<HTMLDivElement | null>(null);
  const heroCardRef = useRef<HTMLElement | null>(null);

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

  // Full 8-Slide Narrative Arc (automatically skips slides without enough data):
  // 1. contrast   — Resumen del Mes
  // 2. exigencia  — Índice de Exigencia
  // 3. rhythm     — Tu Ritmo del Mes (Top 3 categorías + anillo Volverían + inversión)
  // 4. photos     — Cartas de Recuerdos (Abanico) [if photos > 0]
  // 5. medals     — Vitrina de Logros
  // 6. podium     — El Podio del Mes (Top 3) [if top_items >= 3]
  // 7. climax     — Tu Doru / Recuerdo #1
  // 8. poster     — Tarjeta Resumen Compartible 9:16
  const storySlides = useMemo<StorySlideKind[]>(() => {
    if (!recap || recap.total === 0) return [];
    const seq: StorySlideKind[] = ['contrast', 'exigencia', 'rhythm'];
    if (photos.length > 0) seq.push('photos');
    seq.push('medals');
    if ((recap.top_items?.length ?? 0) >= 3) seq.push('podium');
    seq.push('climax');
    seq.push('poster');
    return seq;
  }, [recap, photos.length]);

  const totalSlides = storySlides.length;

  const goStorySlide = (nextIdx: number) => {
    if (nextIdx === storySlide) return;
    setStoryDir(nextIdx > storySlide ? 'next' : 'prev');
    setStorySlide(nextIdx);
    if (!storyMuted) {
      soundEngine.playStorySlide();
    }
  };

  // Auto-advance timer
  useEffect(() => {
    if (!storyOpen || storyPaused || exportingTarget !== 'none' || totalSlides === 0) return;
    const isPoster = storySlides[storySlide] === 'poster';
    const slideDuration = isPoster ? 9000 : 6600;
    const timer = window.setTimeout(() => {
      if (storySlide < totalSlides - 1) {
        setStoryDir('next');
        setStorySlide((s) => s + 1);
        if (!storyMuted) soundEngine.playStorySlide();
      } else {
        setStoryOpen(false);
      }
    }, slideDuration);
    return () => window.clearTimeout(timer);
  }, [storyOpen, storyPaused, exportingTarget, storySlide, totalSlides, storySlides, storyMuted]);

  // Ambient Pad Lifecycle (warm Cmaj7 low-pass pad while Story is playing & unmuted)
  useEffect(() => {
    if (storyOpen && !storyPaused && !storyMuted && exportingTarget === 'none') {
      soundEngine.startWrappedAmbience();
    } else {
      soundEngine.stopWrappedAmbience();
    }
    return () => {
      soundEngine.stopWrappedAmbience();
    };
  }, [storyOpen, storyPaused, storyMuted, exportingTarget]);

  // Per-Slide Choreographed Web Audio Effects
  useEffect(() => {
    if (!storyOpen || storyMuted || !recap) return;
    const kind = storySlides[storySlide];
    const timers: number[] = [];

    if (kind === 'contrast') {
      [110, 230, 350, 470, 590].forEach((ms) => {
        timers.push(window.setTimeout(() => soundEngine.playCountTick(), ms));
      });
    } else if (kind === 'exigencia') {
      [120, 260, 400, 520].forEach((ms) => {
        timers.push(window.setTimeout(() => soundEngine.playCountTick(), ms));
      });
      timers.push(window.setTimeout(() => soundEngine.playWrappedReveal(), 620));
    } else if (kind === 'rhythm') {
      [200, 360, 520].forEach((ms, i) => {
        timers.push(window.setTimeout(() => soundEngine.playBadgePop(i), ms));
      });
    } else if (kind === 'photos') {
      timers.push(window.setTimeout(() => soundEngine.playCardFan(), 200));
    } else if (kind === 'medals') {
      const count = Math.min(4, (recap.badges?.length || recap.locked_badges?.length || 3));
      for (let i = 0; i < count; i += 1) {
        timers.push(window.setTimeout(() => soundEngine.playBadgePop(i), 200 + i * 140));
      }
    } else if (kind === 'podium') {
      timers.push(window.setTimeout(() => soundEngine.playBadgePop(0), 300));
      timers.push(window.setTimeout(() => soundEngine.playBadgePop(2), 650));
      timers.push(window.setTimeout(() => soundEngine.playBadgePop(4), 1000));
    } else if (kind === 'climax') {
      const top = recap.doru_of_period ?? recap.top_items?.[0];
      timers.push(
        window.setTimeout(() => {
          if (top && top.puntaje >= 9.0) {
            soundEngine.playSaveDoru();
          } else {
            soundEngine.playWrappedReveal();
          }
        }, 160)
      );
    } else if (kind === 'poster') {
      timers.push(window.setTimeout(() => soundEngine.playWrappedReveal(), 240));
    }

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [storyOpen, storySlide, storySlides, storyMuted, recap]);

  // Revoke object URL when share sheet closes
  const closeShareSheet = () => {
    if (shareSheet?.previewUrl) {
      URL.revokeObjectURL(shareSheet.previewUrl);
    }
    setShareSheet(null);
  };

  // Capture Story Slide or Hero Summary Card as Crisp PNG (9:16 for Story) & Native Share / Fallback
  const handleShareCapture = async (target: 'story' | 'hero') => {
    const node = target === 'story' ? storyShellRef.current : heroCardRef.current;
    if (!node || exportingTarget !== 'none') return;

    soundEngine.playTap();
    if (target === 'story') {
      setStoryPaused(true);
    }
    setExportingTarget(target);

    try {
      // Wait 2 frames so .exporting-slide hides UI buttons & shows the clean Dorulet signature
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const blob = await toBlob(node, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: '#0E1320',
      });

      if (!blob) throw new Error('No se pudo generar la imagen.');

      const safePeriod = (recap?.selected_period || 'wrapped').replace(/[^a-zA-Z0-9-_]/g, '');
      const fileName = `Dorulet_Wrapped_${safePeriod}.png`;
      const shareText = `Así estuvo mi ${mode === 'monthly' ? 'mes' : 'año'} en Dorulet (${periodTitle})`;
      const pngFile = new File([blob], fileName, { type: 'image/png' });

      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };

      if (typeof nav.share === 'function' && nav.canShare?.({ files: [pngFile] })) {
        try {
          await nav.share({
            files: [pngFile],
            title: `Mi Dorulet Wrapped • ${periodTitle}`,
            text: shareText,
          });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            return;
          }
          // Fall through to download/social sheet if native share rejected files
        }
      }

      const previewUrl = URL.createObjectURL(blob);
      setShareSheet({ previewUrl, fileName, text: shareText });
    } catch {
      // ignore silently if browser blocked canvas export
    } finally {
      setExportingTarget('none');
    }
  };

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
  const isTopADoru = Boolean(doruOfPeriod && doruOfPeriod.puntaje >= 9.0);
  const doruItems = recap?.doru_items ?? [];
  const paraRepetir = recap?.para_repetir ?? [];
  const topCategories = recap?.top_categories ?? [];
  const wouldReturnPct = recap?.would_return_pct ?? 0;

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
            ref={heroCardRef}
            key={`${mode}-${recap.selected_period}`}
            className={`wrapped-hero ${mode === 'annual' ? 'wrapped-annual' : ''} ${
              exportingTarget === 'hero' ? 'exporting-hero' : ''
            }`}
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

              <div className="wrapped-hero-actions">
                <button
                  type="button"
                  className="story-launch-btn"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.playTap();
                    setStoryDir('next');
                    setStorySlide(0);
                    setStoryPaused(false);
                    setStoryMuted(!soundEngine.isEnabled());
                    setStoryOpen(true);
                  }}
                >
                  <Play size={14} strokeWidth={1.75} fill="currentColor" />
                  <span>Modo Story</span>
                </button>

                <button
                  type="button"
                  className="wrapped-share-pill"
                  disabled={exportingTarget !== 'none'}
                  onClick={() => handleShareCapture('hero')}
                  aria-label="Compartir resumen Wrapped"
                >
                  <Share2 size={14} strokeWidth={1.75} />
                  <span>{exportingTarget === 'hero' ? 'Preparando...' : 'Compartir'}</span>
                </button>
              </div>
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

      {/* Fullscreen Interactive 8-Slide Story Mode (Aurora + Count-Up + Audio + 9:16 Share) */}
      {storyOpen && recap && recap.total > 0 && (
        <div className="story-overlay" role="dialog" aria-modal="true">
          <div
            ref={storyShellRef}
            className={`story-shell ${exportingTarget === 'story' ? 'exporting-slide' : ''}`}
          >
            {/* Top Progress Bars (hidden cleanly during PNG capture) */}
            <div className="story-bars story-ui-chrome">
              {storySlides.map((_, idx) => (
                <div key={idx} className="story-bar-track">
                  <div
                    className={`story-bar-fill ${
                      idx < storySlide
                        ? 'done'
                        : idx === storySlide
                        ? storyPaused || exportingTarget !== 'none'
                          ? 'active paused'
                          : 'active'
                        : ''
                    }`}
                  />
                </div>
              ))}
            </div>

            {/* Header: Brand Tag + Audio Mute / Pause / Close */}
            <div className="story-header">
              <span className="story-tag">
                <DoruletLogo size={18} mode="static" /> Dorulet Wrapped • {periodTitle}
              </span>
              <div className="story-header-btns story-ui-chrome">
                <button
                  type="button"
                  className="story-icon-btn"
                  onClick={() => {
                    const nextMuted = !storyMuted;
                    setStoryMuted(nextMuted);
                    if (!nextMuted) {
                      soundEngine.unlock();
                      soundEngine.playTap();
                    }
                  }}
                  aria-label={storyMuted ? 'Activar audio' : 'Silenciar audio'}
                >
                  {storyMuted ? (
                    <VolumeX size={16} strokeWidth={1.75} />
                  ) : (
                    <Volume2 size={16} strokeWidth={1.75} />
                  )}
                </button>
                <button
                  type="button"
                  className="story-icon-btn"
                  onClick={() => setStoryPaused((p) => !p)}
                  aria-label={storyPaused ? 'Reanudar' : 'Pausar'}
                >
                  {storyPaused ? (
                    <Play size={16} strokeWidth={1.75} />
                  ) : (
                    <Pause size={16} strokeWidth={1.75} />
                  )}
                </button>
                <button
                  type="button"
                  className="story-icon-btn"
                  onClick={() => {
                    soundEngine.stopWrappedAmbience();
                    setStoryOpen(false);
                  }}
                  aria-label="Cerrar Story"
                >
                  <X size={18} strokeWidth={1.75} />
                </button>
              </div>
            </div>

            {/* Left / Right Tap Navigation Zones */}
            <button
              type="button"
              className="story-tap-left story-ui-chrome"
              aria-label="Slide anterior"
              onClick={() => goStorySlide(Math.max(0, storySlide - 1))}
            />
            <button
              type="button"
              className="story-tap-right story-ui-chrome"
              aria-label="Siguiente slide"
              onClick={() => {
                if (storySlide < totalSlides - 1) goStorySlide(storySlide + 1);
                else {
                  soundEngine.stopWrappedAmbience();
                  setStoryOpen(false);
                }
              }}
            />

            <div
              key={`${storySlide}-${activeSlideKind}`}
              className={`story-slide story-bg-${storySlide % 5} ${
                storyDir === 'next' ? 'story-enter-next' : 'story-enter-prev'
              }`}
            >
              {/* Live Aurora Background Orbs (GPU CSS only) */}
              <div className="story-aurora" aria-hidden="true">
                <span className="aurora-orb aurora-gold" />
                <span className="aurora-orb aurora-coral" />
                <span className="aurora-orb aurora-indigo" />
              </div>

              {/* Subtle floating micro-stars on highlight slides */}
              {(activeSlideKind === 'climax' ||
                activeSlideKind === 'poster' ||
                activeSlideKind === 'contrast') && (
                <div className="story-micro-stars" aria-hidden="true">
                  {MICRO_STARS.map((st, idx) => (
                    <span
                      key={idx}
                      className="story-micro-star"
                      style={
                        {
                          top: st.top,
                          left: st.left,
                          right: st.right,
                          width: `${st.size}px`,
                          height: `${st.size}px`,
                          animationDelay: st.delay,
                          animationDuration: st.dur,
                        } as React.CSSProperties
                      }
                    />
                  ))}
                </div>
              )}

              {/* Slide 1: Resumen del Mes (Count-Up + Rotating Star) */}
              {activeSlideKind === 'contrast' && (
                <div className="story-center">
                  <span className="story-kicker story-stagger-1">
                    {mode === 'monthly' ? 'RESUMEN DEL MES' : `BALANCE DE ${periodTitle}`}
                  </span>
                  <div className="story-contrast-statement story-stagger-2">
                    En <strong>{periodTitle}</strong> guardaron{' '}
                    <span className="story-accent-num">
                      <StoryCountUp target={recap.total} />
                    </span>{' '}
                    {recap.total === 1 ? 'recuerdo' : 'recuerdos'}…
                  </div>
                  <div className="story-doru-reveal story-stagger-3">
                    <span className="story-star-entry">
                      <DoruletLogo size={54} mode="loading" />
                    </span>
                    <div className="story-hero-number">
                      <StoryCountUp target={recap.dorus_count} />
                    </div>
                  </div>
                  <h2 className="story-stagger-4">
                    {recap.dorus_count === 1
                      ? 'se convirtió en Doru'
                      : 'se convirtieron en Dorus'}
                  </h2>
                  <p className="story-desc story-stagger-5">
                    Promedio general:{' '}
                    <strong>
                      <StoryCountUp target={recap.avg_score} decimals={2} /> / 10
                    </strong>
                  </p>
                </div>
              )}

              {/* Slide 2: Índice de Exigencia */}
              {activeSlideKind === 'exigencia' && (
                <div className="story-center">
                  <span className="story-kicker story-stagger-1">ÍNDICE DE EXIGENCIA</span>
                  <div className="story-hero-number story-pop-bounce story-stagger-2">
                    <StoryCountUp target={recap.exigencia.ratio_pct} suffix="%" />
                  </div>
                  <h2 className="story-stagger-3">{recap.exigencia.label}</h2>
                  <p className="story-desc story-stagger-4">{recap.exigencia.description}</p>
                  <div className="story-mini-chips">
                    {recap.top_reason && (
                      <span className="story-stagger-4">Ocasión estrella: {recap.top_reason}</span>
                    )}
                    {recap.top_zone && (
                      <span className="story-stagger-5">Zona favorita: {recap.top_zone}</span>
                    )}
                  </div>
                </div>
              )}

              {/* Slide 3 [NUEVA]: Tu Ritmo del Mes (Categorías + Anillo Volverían + Inversión) */}
              {activeSlideKind === 'rhythm' && (
                <div className="story-center">
                  <span className="story-kicker story-stagger-1">TU RITMO DEL PERIODO</span>
                  <h2 className="story-stagger-2">Cómo vivieron {periodTitle.toLowerCase()}</h2>

                  {topCategories.length > 0 && (
                    <div className="story-rhythm-bars story-stagger-3">
                      {topCategories.map((cat, i) => (
                        <div key={cat.name} className="story-bar-row">
                          <div className="story-bar-meta">
                            <span>
                              <AppIcon name={cat.icon} size={13} /> {cat.name}
                            </span>
                            <strong className="tabular">
                              {cat.count} ({cat.pct}%)
                            </strong>
                          </div>
                          <div className="story-hbar-track">
                            <div
                              className="story-hbar-fill"
                              style={
                                {
                                  '--bar-w': `${Math.max(12, cat.pct)}%`,
                                  animationDelay: `${220 + i * 140}ms`,
                                } as React.CSSProperties
                              }
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="story-rhythm-bottom story-stagger-4">
                    {/* Animated SVG Progress Ring for Volverían % */}
                    <div className="story-return-ring-box">
                      <svg className="story-ring-svg" viewBox="0 0 84 84">
                        <circle className="story-ring-bg" cx="42" cy="42" r="34" />
                        <circle
                          className="story-ring-fg"
                          cx="42"
                          cy="42"
                          r="34"
                          style={
                            {
                              '--ring-offset': `${213.6 - (213.6 * wouldReturnPct) / 100}`,
                            } as React.CSSProperties
                          }
                        />
                      </svg>
                      <div className="story-ring-label">
                        <strong className="tabular">
                          <StoryCountUp target={wouldReturnPct} suffix="%" />
                        </strong>
                        <span>Volverían</span>
                      </div>
                    </div>

                    {spentSummary.length > 0 && (
                      <div className="story-budget-pill">
                        <Coins size={16} strokeWidth={1.75} className="accent-icon" />
                        <div>
                          <small>Invertido en recuerdos</small>
                          <strong className="tabular">{spentSummary.join(' · ')}</strong>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Slide 4: Cartas de Recuerdos (Abanico animado desde el centro) */}
              {activeSlideKind === 'photos' && (
                <div className="story-center">
                  <span className="story-kicker story-stagger-1">CARTAS DE RECUERDOS</span>
                  <h2 className="tabular story-stagger-2">
                    {photos.length} {photos.length === 1 ? 'momento capturado' : 'momentos capturados'}
                  </h2>
                  <div className="story-polaroid-fan story-fan-animate">
                    {photos.slice(0, 3).map((card, i) => (
                      <div key={card.key} className={`story-fan-card fan-${i}`}>
                        <img src={card.src} alt={card.exp.nombre} />
                        <span>{card.exp.nombre}</span>
                      </div>
                    ))}
                  </div>
                  <p className="story-desc story-stagger-4">
                    Donde viven los recuerdos que querrás repetir.
                  </p>
                </div>
              )}

              {/* Slide 5: Vitrina de Logros */}
              {activeSlideKind === 'medals' && (
                <div className="story-center">
                  <span className="story-kicker story-stagger-1">LOGROS DESBLOQUEADOS</span>
                  <h2 className="story-stagger-2">Su vitrina de {periodTitle}</h2>
                  <div className="story-medals">
                    {(unlockedBadges.length > 0
                      ? unlockedBadges.slice(0, 4)
                      : lockedBadges.slice(0, 3)
                    ).map((b, i) => (
                      <div
                        key={b.id}
                        className="story-medal-pill story-medal-rise"
                        style={{ animationDelay: `${180 + i * 140}ms` }}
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

              {/* Slide 6 [NUEVA]: El Podio del Mes (Top 3 escalonado #3 -> #2 -> #1) */}
              {activeSlideKind === 'podium' && (
                <div className="story-center">
                  <span className="story-kicker story-stagger-1">EL PODIO DE {periodTitle.toUpperCase()}</span>
                  <h2 className="story-stagger-2">Sus 3 mejores momentos</h2>
                  <div className="story-podium-list">
                    {[2, 1, 0].map((rankIdx, step) => {
                      const item = recap.top_items[rankIdx];
                      if (!item) return null;
                      const thumb = getCoverPhoto(item.foto);
                      const delayMs = step === 0 ? 280 : step === 1 ? 640 : 1000;
                      return (
                        <div
                          key={item.id}
                          className={`story-podium-row ${rankIdx === 0 ? 'story-podium-first' : ''}`}
                          style={{ animationDelay: `${delayMs}ms` }}
                        >
                          <div className={`story-podium-rank rank-${rankIdx + 1}`}>
                            {rankIdx === 0 ? <Crown size={18} strokeWidth={2} /> : <Medal size={16} strokeWidth={1.75} />}
                            <span className="tabular">#{rankIdx + 1}</span>
                          </div>
                          {thumb && (
                            <img src={thumb} alt={item.nombre} className="story-podium-thumb" />
                          )}
                          <div className="story-podium-info">
                            <strong>{item.nombre}</strong>
                            <span>{item.categoria}</span>
                          </div>
                          <span className="story-podium-score tabular">
                            <Star size={12} strokeWidth={1.75} fill="currentColor" /> {item.puntaje.toFixed(1)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Slide 7: Tu Doru #1 o Tu Recuerdo #1 (100% coherente con >= 9.0) */}
              {activeSlideKind === 'climax' && doruOfPeriod && (
                <div className="story-center">
                  <span className="story-star-entry">
                    <DoruletLogo size={54} mode="loading" />
                  </span>
                  <span className="story-kicker story-stagger-1">
                    {isTopADoru
                      ? `TU DORU #1 DE ${periodTitle.toUpperCase()}`
                      : `TU RECUERDO #1 DE ${periodTitle.toUpperCase()}`}
                  </span>
                  {!isTopADoru && (
                    <span className="story-near-doru-pill story-stagger-2">
                      A un paso de ser Doru (9.0+)
                    </span>
                  )}
                  {getCoverPhoto(doruOfPeriod.foto) && (
                    <div
                      className={`story-king-photo story-king-zoom ${
                        isTopADoru ? 'story-king-doru-border' : ''
                      }`}
                    >
                      <img src={getCoverPhoto(doruOfPeriod.foto)} alt={doruOfPeriod.nombre} />
                      <span className="story-king-sheen" aria-hidden="true" />
                    </div>
                  )}
                  <div className="story-king-score tabular story-stagger-3">
                    <Star size={15} strokeWidth={1.75} fill="currentColor" />{' '}
                    {doruOfPeriod.puntaje.toFixed(1)} / 10
                  </div>
                  <h2 className="story-stagger-4">{doruOfPeriod.nombre}</h2>
                  <p className="story-desc tabular story-stagger-4">
                    {doruOfPeriod.categoria} • {doruOfPeriod.fecha}
                    {doruOfPeriod.direccion ? ` • ${doruOfPeriod.direccion}` : ''}
                  </p>
                  {doruOfPeriod.comentarios && (
                    <blockquote className="story-quote story-stagger-5">
                      “{doruOfPeriod.comentarios}”
                    </blockquote>
                  )}
                </div>
              )}

              {/* Slide 8 [NUEVA]: Tarjeta Resumen Compartible 9:16 */}
              {activeSlideKind === 'poster' && (
                <div className="story-center story-poster-layout">
                  <div className="story-poster-card">
                    <div className="story-poster-head">
                      <DoruletLogo size={26} mode="static" />
                      <span>
                        DORULET WRAPPED • {periodTitle.toUpperCase()}
                      </span>
                    </div>

                    {doruOfPeriod && getCoverPhoto(doruOfPeriod.foto) && (
                      <div className="story-poster-photo">
                        <img src={getCoverPhoto(doruOfPeriod.foto)} alt={doruOfPeriod.nombre} />
                        <span className="story-poster-top-tag tabular">
                          <Crown size={12} strokeWidth={2} /> #1 · {doruOfPeriod.nombre} ({doruOfPeriod.puntaje.toFixed(1)})
                        </span>
                      </div>
                    )}

                    <div className="story-poster-stats">
                      <div>
                        <strong className="tabular">{recap.total}</strong>
                        <span>{recap.total === 1 ? 'Recuerdo' : 'Recuerdos'}</span>
                      </div>
                      <div>
                        <strong className="tabular">{recap.dorus_count}</strong>
                        <span>{recap.dorus_count === 1 ? 'Doru' : 'Dorus'}</span>
                      </div>
                      <div>
                        <strong className="tabular">{recap.avg_score.toFixed(1)}</strong>
                        <span>Promedio</span>
                      </div>
                    </div>

                    <div className="story-poster-traits">
                      <span className="poster-trait-badge">
                        <Sparkles size={13} strokeWidth={1.75} /> {recap.exigencia.label} ({recap.exigencia.ratio_pct}%)
                      </span>
                      {recap.top_zone && (
                        <span className="poster-trait-badge">
                          <MapPin size={13} strokeWidth={1.75} /> {recap.top_zone}
                        </span>
                      )}
                      {doruOfPeriod && !getCoverPhoto(doruOfPeriod.foto) && (
                        <span className="poster-trait-badge">
                          <Crown size={13} strokeWidth={1.75} /> #1 {doruOfPeriod.nombre}
                        </span>
                      )}
                    </div>

                    <div className="story-poster-brand-foot">
                      <DoruletLogo size={16} mode="static" />
                      <span>Donde viven los recuerdos que querrás repetir</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn-gold story-poster-share-cta story-ui-chrome"
                    disabled={exportingTarget !== 'none'}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleShareCapture('story');
                    }}
                  >
                    <Share2 size={16} strokeWidth={1.75} />
                    <span>
                      {exportingTarget === 'story' ? 'Preparando tarjeta...' : 'Compartir mi Wrapped'}
                    </span>
                  </button>
                </div>
              )}

              {/* Export-Only Brand Signature Footer (appears cleanly on PNG capture) */}
              <div className="story-export-signature" aria-hidden="true">
                <DoruletLogo size={18} mode="static" />
                <span>Dorulet Wrapped • {periodTitle}</span>
              </div>
            </div>

            {/* Discreet Share Current Slide Button on Slides 1-7 */}
            {activeSlideKind !== 'poster' && (
              <div className="story-share-footer story-ui-chrome">
                <button
                  type="button"
                  className="story-share-slide-btn"
                  disabled={exportingTarget !== 'none'}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleShareCapture('story');
                  }}
                >
                  <Share2 size={14} strokeWidth={1.75} />
                  <span>
                    {exportingTarget === 'story' ? 'Preparando tarjeta...' : 'Compartir esta lámina'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Desktop / Fallback Share Sheet (PNG Preview + Download + WhatsApp / X / Facebook) */}
      <WrappedShareSheet
        isOpen={Boolean(shareSheet)}
        previewUrl={shareSheet?.previewUrl ?? null}
        fileName={shareSheet?.fileName ?? 'Dorulet_Wrapped.png'}
        shareText={shareSheet?.text ?? 'Mi Dorulet Wrapped'}
        onClose={closeShareSheet}
      />
    </div>
  );
};
