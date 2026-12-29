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
  Flame,
  Grid,
  Layers,
  MapPin,
  Maximize2,
  Orbit,
  PenLine,
  Play,
  Repeat,
  RotateCw,
  Share2,
  Sparkles,
  Star,
  Tag,
  Trophy,
} from 'lucide-react';
import { api } from '../api';
import { requestGyroPermission, useGyroParallax } from '../hooks/useGyroParallax';
import type { Experience, RecapBadge, RecapData } from '../types';
import type { ResolvedCoordEntry } from '../utils/constellation';
import { formatMoney } from '../utils/locale';
import { getCoverPhoto, parsePhotos } from '../utils/photos';
import { soundEngine } from '../utils/soundEngine';
import { AppIcon } from './AppIcon';
import { DoruletLogo } from './DoruletLogo';
import { Medal3DViewerModal } from './Medal3DViewerModal';
import { PhotoLightbox } from './PhotoLightbox';
import { UserAvatar } from './UserAvatar';
import { WrappedEditorialPoster } from './WrappedEditorialPoster';
import { WrappedShareSheet } from './WrappedShareSheet';
import { WrappedStoryModal } from './WrappedStoryModal';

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

type WrappedSectionId = 'resumen' | 'top' | 'repetir' | 'fotos' | 'logros';

const ANNUAL_HERO_STARS = Array.from({ length: 18 }, (_, i) => ({
  top: `${((i * 41 + 9) % 86) + 6}%`,
  left: `${((i * 59 + 7) % 90) + 5}%`,
  size: i % 4 === 0 ? 3 : 2,
  delay: `${(i % 6) * 0.5}s`,
}));

interface WrappedViewProps {
  initialMode?: 'monthly' | 'annual';
  autoStartStory?: boolean;
  onStoryAutoStarted?: () => void;
  allExperiences?: Experience[];
  onEditExperience?: (exp: Experience) => void;
}

export const WrappedView: React.FC<WrappedViewProps> = ({
  initialMode = 'monthly',
  autoStartStory = false,
  onStoryAutoStarted,
  allExperiences = [],
  onEditExperience,
}) => {
  const [mode, setMode] = useState<'monthly' | 'annual'>(initialMode);
  const [period, setPeriod] = useState<string | undefined>(undefined);
  const [recap, setRecap] = useState<RecapData | null>(null);
  const [loading, setLoading] = useState(true);

  // 3D Hero transition kind (mode flip vs period swipe left/right)
  const [heroAnimKind, setHeroAnimKind] = useState<'flip' | 'swipe-next' | 'swipe-prev'>('flip');
  const heroSwipeStartRef = useRef<{ x: number; y: number } | null>(null);

  // Sticky Quick-Nav active section
  const [activeSection, setActiveSection] = useState<WrappedSectionId>('resumen');

  // Flipped 3D Doru Constellation cards
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});

  // Photo card deck state (with 3D flip + drag tilt + smooth Baraja <-> Cartas transition)
  const [photoView, setPhotoView] = useState<'deck' | 'grid'>('deck');
  const [deckIndex, setDeckIndex] = useState(0);
  const [deckFlippedKey, setDeckFlippedKey] = useState<string | null>(null);
  const [swipeDir, setSwipeDir] = useState<'left' | 'right' | null>(null);
  const [dragX, setDragX] = useState(0);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const didDragDeckRef = useRef(false);

  // Trophy cabinet filter + 3D Spinning Medal Viewer
  const [trophyGroup, setTrophyGroup] = useState<string>('Todos');
  const [showLocked, setShowLocked] = useState(true);
  const [viewingMedal, setViewingMedal] = useState<RecapBadge | null>(null);

  // Top 5 Coverflow active index
  const [topCoverflowIdx, setTopCoverflowIdx] = useState(0);
  const topCoverflowRef = useRef<HTMLDivElement | null>(null);

  // Lightbox, Story Modal, and Share Fallback Sheet
  const [lightboxState, setLightboxState] = useState<{ exp: Experience; photoIdx: number } | null>(null);
  const [storyOpen, setStoryOpen] = useState(false);
  const [exportingHero, setExportingHero] = useState(false);
  const [shareSheet, setShareSheet] = useState<{
    previewUrl: string;
    fileName: string;
    text: string;
  } | null>(null);

  const heroCardRef = useRef<HTMLElement | null>(null);
  const editorialPosterRef = useRef<HTMLDivElement | null>(null);
  const [resolvedCoords, setResolvedCoords] = useState<Record<string, ResolvedCoordEntry>>({});

  // Subtle 3D Tilt (+/-6deg) + Holographic Foil via Gyroscope (mobile) & mousemove (desktop)
  // Enabled for BOTH Recap Mensual & Annual Constellation Hero (reset cleanly during PNG export)
  useGyroParallax<HTMLElement>(!exportingHero && !storyOpen && !viewingMedal, heroCardRef);

  // Fetch cached backend resolved coordinates so Annual Story matches Map Constellation 100%
  useEffect(() => {
    let active = true;
    api
      .insights('all')
      .then((res) => {
        if (active && res.resolved_coords) {
          setResolvedCoords(res.resolved_coords);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [allExperiences.length]);

  useEffect(() => {
    setMode(initialMode);
    setPeriod(undefined);
  }, [initialMode]);

  useEffect(() => {
    if (autoStartStory && !loading && recap && recap.total > 0) {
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
        setTopCoverflowIdx(0);
        setDeckFlippedKey(null);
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

  // IntersectionObserver for Sticky Section Quick-Nav Pills
  useEffect(() => {
    if (loading || !recap || recap.total === 0) return;
    const ids: WrappedSectionId[] = ['resumen', 'top', 'repetir', 'fotos', 'logros'];
    const els = ids
      .map((id) => document.getElementById(`wrap-sec-${id}`))
      .filter((el): el is HTMLElement => Boolean(el));
    if (els.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.id) {
          const sec = visible[0].target.id.replace('wrap-sec-', '') as WrappedSectionId;
          setActiveSection(sec);
        }
      },
      { rootMargin: '-22% 0px -58% 0px', threshold: [0.1, 0.35, 0.6] }
    );

    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [loading, recap]);

  const animatedTotal = useCountUp(recap?.total ?? 0, 750, 0);
  const animatedDorus = useCountUp(recap?.dorus_count ?? 0, 820, 0);
  const animatedAvg = useCountUp(recap?.avg_score ?? 0, 850, 2);

  // Flatten ALL photos from every memory for the 3D Card Deck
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

  const handleModeSwitch = (nextMode: 'monthly' | 'annual') => {
    if (nextMode === mode) return;
    soundEngine.playTap();
    setHeroAnimKind('flip');
    setMode(nextMode);
    setPeriod(undefined);
  };

  const handleSelectPeriod = (nextPeriod: string) => {
    if (!recap || nextPeriod === recap.selected_period) return;
    const periods = recap.available_periods;
    const curIdx = periods.indexOf(recap.selected_period || '');
    const nextIdx = periods.indexOf(nextPeriod);
    setHeroAnimKind(nextIdx > curIdx ? 'swipe-prev' : 'swipe-next');
    soundEngine.playChipTick();
    setPeriod(nextPeriod);
  };

  const stepPeriod = (direction: 'older' | 'newer') => {
    if (!recap || recap.available_periods.length <= 1) return;
    const periods = recap.available_periods; // sorted newest first
    const curIdx = periods.indexOf(recap.selected_period || '');
    const targetIdx = direction === 'older' ? curIdx + 1 : curIdx - 1;
    if (targetIdx < 0 || targetIdx >= periods.length) return;
    setHeroAnimKind(direction === 'older' ? 'swipe-next' : 'swipe-prev');
    soundEngine.playTap();
    setPeriod(periods[targetIdx]);
  };

  const toggleFlipCard = (id: string) => {
    soundEngine.playTap();
    setFlippedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const advanceDeck = (direction: 'left' | 'right') => {
    if (photos.length <= 1 || swipeDir) return;
    setDeckFlippedKey(null);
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

  const onDeckPointerDown = (e: React.PointerEvent) => {
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    didDragDeckRef.current = false;
  };

  const onDeckPointerMove = (e: React.PointerEvent) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    if (Math.abs(dx) > 8) didDragDeckRef.current = true;
    if (photos.length > 1) {
      setDragX(dx);
    }
  };

  const onDeckPointerUp = () => {
    if (!dragStartRef.current) return;
    const delta = dragX;
    dragStartRef.current = null;
    if (photos.length > 1 && delta < -65) {
      advanceDeck('left');
    } else if (photos.length > 1 && delta > 65) {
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
      .map(([curr, amount]) => formatMoney(amount, curr));
  }, [recap]);

  const periodTitle = formatPeriodLabel(mode, recap?.selected_period ?? null);
  const doruItems = recap?.doru_items ?? [];
  const paraRepetir = recap?.para_repetir ?? [];

  const unlockedBadges = recap?.badges ?? [];
  const lockedBadges = recap?.locked_badges ?? [];
  const allBadges = useMemo(
    () => [...unlockedBadges, ...lockedBadges],
    [unlockedBadges, lockedBadges]
  );
  const trophyGroups = useMemo(() => {
    const preferredOrder = [
      'Mapa',
      'Dorus',
      'Pareja',
      'Recuerdos',
      'Hitos',
      'Trekking',
      'Gastronomía',
      'Viajes',
      'Eventos',
      'Productos',
    ];
    const present = new Set<string>();
    allBadges.forEach((b) => present.add(b.group));
    const ordered = preferredOrder.filter((g) => present.has(g));
    const extras = Array.from(present).filter((g) => !preferredOrder.includes(g));
    return ['Todos', ...ordered, ...extras];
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

  const closeShareSheet = () => {
    if (shareSheet?.previewUrl) URL.revokeObjectURL(shareSheet.previewUrl);
    setShareSheet(null);
  };

  const handleShareHeroCard = async () => {
    const node = editorialPosterRef.current || heroCardRef.current;
    if (!node || exportingHero) return;
    soundEngine.playTap();
    setExportingHero(true);

    try {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready;
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const blob = await toBlob(node, {
        pixelRatio: 3,
        cacheBust: true,
        backgroundColor: '#0E1320',
      });
      if (!blob) throw new Error('Export failed');

      const safePeriod = (recap?.selected_period || 'wrapped').replace(/[^a-zA-Z0-9-_]/g, '');
      const fileName = `Dorulet_Wrapped_${safePeriod}.png`;
      const shareText = `Así estuvo mi ${mode === 'monthly' ? 'mes' : 'año'} en Dorulet (${periodTitle})`;
      const pngFile = new File([blob], fileName, { type: 'image/png' });

      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [pngFile] })) {
        try {
          await nav.share({ files: [pngFile], title: `Dorulet Wrapped • ${periodTitle}`, text: shareText });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      setShareSheet({ previewUrl: URL.createObjectURL(blob), fileName, text: shareText });
    } catch {
      // ignore export errors
    } finally {
      setExportingHero(false);
    }
  };

  const scrollToSection = (id: WrappedSectionId) => {
    soundEngine.playChipTick();
    setActiveSection(id);
    const el = document.getElementById(`wrap-sec-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const quickNavItems: Array<{ id: WrappedSectionId; label: string; show: boolean }> = [
    { id: 'resumen', label: 'Resumen', show: true },
    { id: 'top', label: 'Top', show: (recap?.top_items?.length ?? 0) > 0 },
    { id: 'repetir', label: 'Para Repetir', show: paraRepetir.length > 0 },
    { id: 'fotos', label: 'Fotos', show: photos.length > 0 },
    { id: 'logros', label: 'Logros', show: true },
  ];

  return (
    <div className="view-stack">
      {/* Animated Sliding Pill Switch (Recap Mensual <-> Recap Anual) */}
      <div className="wrapped-controls">
        <div className="sliding-mode-switch" role="tablist" aria-label="Modo de Wrapped">
          <span
            className={`sliding-mode-thumb ${mode === 'annual' ? 'is-annual' : ''}`}
            aria-hidden="true"
          />
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'monthly'}
            className={mode === 'monthly' ? 'active' : ''}
            onClick={() => handleModeSwitch('monthly')}
          >
            <Calendar size={14} strokeWidth={1.75} /> Recap Mensual
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'annual'}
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
                onClick={() => handleSelectPeriod(p)}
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
          {/* Sticky Sub-Navigation Quick Pills (Floating Frosted Glass Capsule) */}
          <nav className="wrapped-sticky-pills" aria-label="Secciones de Wrapped">
            <div className="wrapped-sticky-pills-rail">
              {quickNavItems
                .filter((item) => item.show)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`wrapped-nav-pill ${activeSection === item.id ? 'active' : ''}`}
                    onClick={() => scrollToSection(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
            </div>
          </nav>

          {/* 1. Narrative Contrast Hero + Exigencia Index (Swipeable + 3D Spin + Nocturnal Annual Edition) */}
          <div id="wrap-sec-resumen" className="wrapped-hero-perspective wrapped-scroll-target">
            <section
              ref={heroCardRef}
              key={`${mode}-${recap.selected_period}`}
              className={`wrapped-hero ${
                mode === 'annual' ? 'wrapped-annual wrapped-annual-constellation' : ''
              } ${
                heroAnimKind === 'flip'
                  ? 'hero-3d-flip'
                  : heroAnimKind === 'swipe-next'
                  ? 'hero-3d-swipe-next'
                  : 'hero-3d-swipe-prev'
              } ${exportingHero ? 'exporting-hero' : ''}`}
              onPointerDown={(e) => {
                heroSwipeStartRef.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerUp={(e) => {
                if (!heroSwipeStartRef.current) return;
                const dx = e.clientX - heroSwipeStartRef.current.x;
                const dy = e.clientY - heroSwipeStartRef.current.y;
                heroSwipeStartRef.current = null;
                if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                  if (dx < 0) stepPeriod('older');
                  else stepPeriod('newer');
                }
              }}
            >
              {mode === 'annual' && (
                <div className="annual-hero-starfield" aria-hidden="true">
                  {ANNUAL_HERO_STARS.map((st, idx) => (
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
              )}

              <div className="wrapped-orb wrapped-orb-1" aria-hidden="true" />
              <div className="wrapped-orb wrapped-orb-2" aria-hidden="true" />
              <div className="wrapped-hero-foil" aria-hidden="true" />

              <div className="wrapped-hero-top">
                <div className="wrapped-eyebrow">
                  <DoruletLogo size={18} mode="static" />
                  <span>
                    {mode === 'annual'
                      ? `EDICIÓN CONSTELACIÓN • AÑO ${periodTitle}`
                      : `DORULET WRAPPED • ${periodTitle.toUpperCase()}`}
                  </span>
                </div>

                <div className="wrapped-hero-actions">
                  <button
                    type="button"
                    className="story-launch-btn"
                    onClick={() => {
                      if (mode === 'annual') requestGyroPermission();
                      soundEngine.unlock();
                      soundEngine.playTap();
                      setStoryOpen(true);
                    }}
                  >
                    <Play size={14} strokeWidth={1.75} fill="currentColor" />
                    <span>{mode === 'annual' ? 'Story Anual' : 'Modo Story'}</span>
                  </button>

                  <button
                    type="button"
                    className="wrapped-share-pill"
                    disabled={exportingHero}
                    onClick={handleShareHeroCard}
                    aria-label="Compartir resumen Wrapped"
                  >
                    <Share2 size={14} strokeWidth={1.75} />
                    <span>{exportingHero ? 'Preparando...' : 'Compartir'}</span>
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

              {/* Exigencia Personality Card */}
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

              {recap.available_periods.length > 1 && (
                <p className="hero-swipe-hint">
                  Desliza esta tarjeta para cambiar de {mode === 'annual' ? 'año' : 'mes'}
                </p>
              )}
            </section>
          </div>

          {/* 1.5 Blend de la Órbita (Spotify-Blend-style Pareja Contrast / Group Awards Card) */}
          {recap.orbit_blend && recap.orbit_blend.active_members.length > 0 && (
            <section className="wrapped-blend-card board-reveal">
              <div className="section-heading">
                <div>
                  <h2 className="heading-with-icon">
                    <Orbit size={18} strokeWidth={1.85} className="accent-icon" />
                    Blend de {recap.orbit_blend.orbit_name}
                  </h2>
                  <p className="muted-sub">
                    {recap.orbit_blend.contrast
                      ? recap.orbit_blend.contrast.detail
                      : 'Aporte y roles destacados de los integrantes en este periodo'}
                  </p>
                </div>
              </div>

              {/* Active Contributors Balance Bar */}
              <div className="blend-balance-box on-surface">
                <div className="blend-balance-bar">
                  {recap.orbit_blend.active_members.map((m) => (
                    <span
                      key={m.user_id}
                      style={{
                        width: `${Math.max(8, m.share_pct)}%`,
                        background: m.avatar_color || '#F2B84B',
                      }}
                    />
                  ))}
                </div>
                <div className="blend-balance-legend tabular">
                  {recap.orbit_blend.active_members.map((m) => (
                    <span key={m.user_id}>
                      <i style={{ background: m.avatar_color || '#F2B84B' }} />
                      {m.first_name} ({m.share_pct}% · ★ {m.avg_score.toFixed(1)})
                    </span>
                  ))}
                </div>
              </div>

              {/* Role Awards */}
              {recap.orbit_blend.awards.length > 0 && (
                <div className="blend-awards-grid on-surface">
                  {recap.orbit_blend.awards.map((aw) => (
                    <div key={aw.id} className={`blend-award-card on-surface accent-${aw.accent}`}>
                      <div className="blend-award-top">
                        <span className="blend-award-icon">
                          {aw.icon === 'camera' ? (
                            <Camera size={13} strokeWidth={2} />
                          ) : aw.icon === 'pen' ? (
                            <PenLine size={13} strokeWidth={2} />
                          ) : aw.icon === 'flame' ? (
                            <Flame size={13} strokeWidth={2} />
                          ) : aw.icon === 'star' ? (
                            <Star size={13} strokeWidth={2} />
                          ) : (
                            <Sparkles size={13} strokeWidth={2} />
                          )}
                        </span>
                        <span className="blend-award-role">{aw.role}</span>
                      </div>
                      <div className="blend-award-winner">
                        <UserAvatar
                          name={aw.winner.display_name}
                          avatar={aw.winner.avatar}
                          color={aw.winner.avatar_color}
                          size={30}
                        />
                        <div>
                          <strong>{aw.winner.first_name}</strong>
                          <span className="tabular">{aw.metric}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 2. Tu Constelación de Dorus (Interactive 3D Foil Flip Cards) */}
          {doruItems.length > 0 && (
            <section className="constellation-section board-reveal">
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
                        <div className="flip-face flip-front">
                          <div className="flip-foil-clip" aria-hidden="true">
                            <div className="flip-foil-sheen" />
                          </div>
                          <div className="flip-front-top flip-depth-mid">
                            <span className="doru-seal-badge">
                              <DoruletLogo size={14} mode="static" /> Doru #{idx + 1}
                            </span>
                            <span className="score-pill tabular">
                              <Star size={12} strokeWidth={1.75} fill="currentColor" />{' '}
                              {doru.puntaje.toFixed(1)}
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

          {/* 3. Top 5 del Periodo — 3D Coverflow Carousel */}
          <section id="wrap-sec-top" className="wrapped-scroll-target board-reveal">
            <div className="section-heading">
              <div>
                <h2 className="heading-with-icon">
                  <Crown size={18} strokeWidth={1.75} className="accent-icon" />
                  {mode === 'monthly' ? 'Lo mejor del mes' : 'Top 5 del año'}
                </h2>
                <p className="muted-sub">
                  Desliza el podio en 3D y toca cualquier tarjeta para abrir su carta completa
                </p>
              </div>
              {recap.top_items.length > 1 && (
                <span className="coverflow-counter tabular">
                  #{topCoverflowIdx + 1} / {recap.top_items.length}
                </span>
              )}
            </div>

            <div
              ref={topCoverflowRef}
              className="top-coverflow-track"
              onScroll={(e) => {
                const el = e.currentTarget;
                const cards = el.querySelectorAll<HTMLElement>('.top-coverflow-card');
                if (cards.length === 0) return;
                const centerX = el.scrollLeft + el.clientWidth / 2;
                let closestIdx = 0;
                let minDist = Infinity;
                cards.forEach((card, i) => {
                  const cardCenter = card.offsetLeft + card.offsetWidth / 2;
                  const dist = Math.abs(centerX - cardCenter);
                  if (dist < minDist) {
                    minDist = dist;
                    closestIdx = i;
                  }
                });
                if (closestIdx !== topCoverflowIdx) {
                  setTopCoverflowIdx(closestIdx);
                }
              }}
            >
              {recap.top_items.map((item, idx) => {
                const offset = idx - topCoverflowIdx;
                const posClass =
                  offset === 0
                    ? 'is-center'
                    : offset < 0
                    ? 'is-left'
                    : 'is-right';
                const cover = getCoverPhoto(item.foto);
                const isDoru = item.puntaje >= 9.0;

                return (
                  <article
                    key={item.id}
                    className={`top-coverflow-card ${posClass} ${
                      idx === 0 ? 'is-king' : ''
                    } ${isDoru ? 'is-doru' : ''}`}
                    onClick={() => {
                      soundEngine.playTap();
                      setLightboxState({ exp: item, photoIdx: 0 });
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        soundEngine.playTap();
                        setLightboxState({ exp: item, photoIdx: 0 });
                      }
                    }}
                  >
                    <div className="coverflow-media">
                      {cover ? (
                        <img src={cover} alt={item.nombre} loading="lazy" />
                      ) : (
                        <div className="coverflow-media-empty">
                          <DoruletLogo size={42} mode="static" />
                        </div>
                      )}
                      <span className="coverflow-rank-pill tabular">
                        {idx === 0 ? <Crown size={12} strokeWidth={2} /> : `#${idx + 1}`}
                      </span>
                      <span
                        className={`coverflow-score-pill tabular ${
                          isDoru ? 'is-doru' : ''
                        }`}
                      >
                        {isDoru ? (
                          <>
                            <DoruletLogo size={11} mode="static" /> {item.puntaje.toFixed(1)}
                          </>
                        ) : (
                          <>
                            <Star size={11} strokeWidth={1.75} fill="currentColor" />{' '}
                            {item.puntaje.toFixed(1)}
                          </>
                        )}
                      </span>
                    </div>

                    <div className="coverflow-body">
                      <h3>{item.nombre}</h3>
                      <div className="coverflow-meta">
                        <span>
                          <AppIcon name={item.category_icon} size={12} /> {item.categoria}
                        </span>
                        <span className="tabular">
                          <Calendar size={11} strokeWidth={1.75} /> {item.fecha}
                        </span>
                      </div>
                      {item.direccion && (
                        <span className="coverflow-loc">
                          <MapPin size={11} strokeWidth={1.75} /> {item.direccion}
                        </span>
                      )}
                      {item.comentarios && (
                        <p className="coverflow-quote">“{item.comentarios}”</p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* 4. Tarjeta "Para Repetir" (Coherent: "Tu Doru en..." ONLY for >= 9.0, else "Tu top en...") */}
          {paraRepetir.length > 0 && (
            <section id="wrap-sec-repetir" className="repeat-guide-card wrapped-scroll-target board-reveal">
              <div className="section-heading">
                <div>
                  <h2 className="heading-with-icon">
                    <Repeat size={18} strokeWidth={1.75} className="accent-icon" />
                    Guía “Para Repetir”
                  </h2>
                  <p className="muted-sub">
                    Lo mejor por categoría listo para su próximo plan
                  </p>
                </div>
              </div>

              <div className="repeat-guide-grid">
                {paraRepetir.map((item) => {
                  const cover = getCoverPhoto(item.foto);
                  const isDoru = item.puntaje >= 9.0;
                  return (
                    <article
                      key={item.id}
                      className={`repeat-guide-item ${isDoru ? 'repeat-guide-doru' : ''}`}
                      onClick={() => cover && setLightboxState({ exp: item, photoIdx: 0 })}
                    >
                      <div className="repeat-guide-cat">
                        <AppIcon name={item.category_icon} size={14} />
                        <span>
                          {isDoru ? `Tu Doru en ${item.categoria}` : `Tu top en ${item.categoria}`}
                        </span>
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
                        <span
                          className={`score-pill tabular ${
                            isDoru ? 'score-pill-high' : 'score-pill-neutral'
                          }`}
                        >
                          <Star size={12} strokeWidth={1.75} fill={isDoru ? 'currentColor' : 'none'} />{' '}
                          {item.puntaje.toFixed(1)}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* 5. Interactive Photo Card Deck (3D Flip on Tap + Drag Tilt + Specular Sheen) / Polaroid Grid */}
          {photos.length > 0 && (
            <section id="wrap-sec-fotos" className="photo-memories-section wrapped-scroll-target board-reveal">
              <div className="section-heading">
                <div>
                  <h2 className="heading-with-icon tabular">
                    <Camera size={18} strokeWidth={1.75} className="accent-icon" />
                    Baraja de Fotos ({photos.length})
                  </h2>
                  <p className="muted-sub">
                    {photoView === 'deck'
                      ? 'Toca la carta para voltearla en 3D o arrástrala para pasar'
                      : 'Toca cualquier carta para verla en pantalla completa'}
                  </p>
                </div>
                <div className="deck-mode-toggle">
                  <button
                    type="button"
                    className={photoView === 'deck' ? 'active' : ''}
                    onClick={() => {
                      soundEngine.playTap();
                      setPhotoView('deck');
                    }}
                    title="Vista Baraja"
                  >
                    <Layers size={15} strokeWidth={1.75} />
                    <span>Baraja</span>
                  </button>
                  <button
                    type="button"
                    className={photoView === 'grid' ? 'active' : ''}
                    onClick={() => {
                      soundEngine.playTap();
                      setPhotoView('grid');
                    }}
                    title="Vista Galería"
                  >
                    <Grid size={15} strokeWidth={1.75} />
                    <span>Cartas</span>
                  </button>
                </div>
              </div>

              <div key={photoView} className="photo-view-switch">
                {photoView === 'deck' ? (
                  <div className="deck-wrapper">
                    <div
                      className="deck-stage deck-stage-3d"
                      onPointerDown={onDeckPointerDown}
                      onPointerMove={onDeckPointerMove}
                      onPointerUp={onDeckPointerUp}
                      onPointerCancel={onDeckPointerUp}
                    >
                      {visibleDeckCards.map(({ item: card, offset }) => {
                        const item = card.exp;
                        const isTop = offset === 0;
                        const isCardFlipped = isTop && deckFlippedKey === card.key;
                        const baseTilt = offset === 0 ? 0 : offset === 1 ? 3.5 : -4;
                        const baseY = offset * 10;
                        const baseScale = 1 - offset * 0.055;
                        const liveTiltZ = isTop ? dragX * 0.045 : baseTilt;
                        const liveTiltY = isTop ? Math.max(-18, Math.min(18, dragX * 0.12)) : 0;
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
                            : liveTiltZ;

                        return (
                          <div
                            key={`${card.key}-${offset}`}
                            className={`collector-card-shell ${isTop ? 'collector-card-top' : ''}`}
                            style={{
                              zIndex: 10 - offset,
                              transform: `translate3d(${flyX}px, ${baseY}px, 0) scale(${baseScale}) rotate(${flyRotate}deg) rotateY(${liveTiltY}deg)`,
                              opacity: isTop && swipeDir ? 0 : 1 - offset * 0.16,
                              transition:
                                isTop && dragStartRef.current !== null
                                  ? 'none'
                                  : 'transform 0.34s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease',
                            }}
                            onClick={() => {
                              if (!isTop || didDragDeckRef.current) return;
                              soundEngine.playTap();
                              setDeckFlippedKey((cur) => (cur === card.key ? null : card.key));
                            }}
                          >
                            <div className={`collector-flip-inner ${isCardFlipped ? 'is-flipped' : ''}`}>
                              {/* FRONT OF PHOTO CARD */}
                              <article
                                className={`collector-card collector-face-front ${
                                  item.puntaje >= 9 ? 'collector-card-gold' : ''
                                }`}
                              >
                                {isTop && Math.abs(dragX) > 4 && (
                                  <span
                                    className="collector-specular-sheen"
                                    style={{
                                      opacity: Math.min(0.45, Math.abs(dragX) / 220),
                                      transform: `translateX(${dragX * 0.7}px)`,
                                    }}
                                    aria-hidden="true"
                                  />
                                )}
                                <div className="collector-photo-frame">
                                  <img src={card.src} alt={item.nombre} draggable={false} />
                                  <div className="collector-photo-vignette" />

                                  <div className="collector-top-badges">
                                    <span className="collector-cat-pill">
                                      <AppIcon name={item.category_icon} size={12} /> {item.categoria}
                                    </span>
                                    <span className="score-pill tabular">
                                      <Star size={12} strokeWidth={1.75} fill="currentColor" />{' '}
                                      {item.puntaje.toFixed(1)}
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

                              {/* BACK OF PHOTO CARD (180deg 3D Flip Reveal) */}
                              <article
                                className={`collector-card collector-face-back ${
                                  item.puntaje >= 9 ? 'collector-card-gold' : ''
                                }`}
                              >
                                <div className="collector-back-top">
                                  <span className="doru-seal-badge">
                                    <DoruletLogo size={14} mode="static" />{' '}
                                    {item.puntaje >= 9 ? 'Doru' : 'Recuerdo'}
                                  </span>
                                  <span className="score-pill tabular">
                                    <Star size={12} strokeWidth={1.75} fill="currentColor" />{' '}
                                    {item.puntaje.toFixed(1)} / 10
                                  </span>
                                </div>

                                <div className="collector-back-body">
                                  <h3>{item.nombre}</h3>
                                  <div className="collector-back-meta">
                                    <span className="tabular">
                                      <Calendar size={13} strokeWidth={1.75} /> {item.fecha}
                                    </span>
                                    {item.direccion && (
                                      <span>
                                        <MapPin size={13} strokeWidth={1.75} /> {item.direccion}
                                      </span>
                                    )}
                                    {item.razon_especial && (
                                      <span>
                                        <Sparkles size={13} strokeWidth={1.75} /> {item.razon_especial}
                                      </span>
                                    )}
                                  </div>
                                  <blockquote className="collector-back-note">
                                    {item.comentarios
                                      ? `“${item.comentarios}”`
                                      : 'Un momento guardado en su Álbum de Dorulet.'}
                                  </blockquote>
                                </div>

                                <div className="collector-back-foot">
                                  <RotateCw size={13} strokeWidth={1.75} />
                                  <span>Toca para volver a la foto</span>
                                </div>
                              </article>
                            </div>
                          </div>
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
                        onClick={() => {
                      soundEngine.playTap();
                      setLightboxState({ exp: card.exp, photoIdx: card.photoIdx });
                    }}
                      >
                        <div className="polaroid-img-wrap">
                          <img src={card.src} alt={card.exp.nombre} loading="lazy" />
                          <span className="polaroid-score tabular">
                            <Star size={11} strokeWidth={1.75} fill="currentColor" />{' '}
                            {card.exp.puntaje.toFixed(1)}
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
              </div>
            </section>
          )}

          {/* 6. Logros & Medallas (3D Pulse + Diagonal Shimmer on Unlocked Tap) */}
          <section id="wrap-sec-logros" className="trophy-cabinet-section wrapped-scroll-target board-reveal">
            <div className="section-heading">
              <div>
                <h2 className="heading-with-icon tabular">
                  <Award size={18} strokeWidth={1.75} className="accent-icon" />
                  Logros & Medallas ({unlockedBadges.length} /{' '}
                  {recap.total_badges_catalog || allBadges.length})
                </h2>
                <p className="muted-sub">
                  Toca cualquier medalla desbloqueada para girarla en 3D
                </p>
              </div>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  const next = !showLocked;
                  soundEngine.playSwitch(next);
                  setShowLocked(next);
                }}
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
                  onClick={() => {
                    soundEngine.playChipTick();
                    setTrophyGroup(g);
                  }}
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
                    onClick={() => setViewingMedal(b)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setViewingMedal(b);
                      }
                    }}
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

            {filteredLocked.length > 0 && (
              <div className={`locked-medals-collapse ${showLocked ? 'is-open' : 'is-closed'}`}>
                <div className="locked-medals-collapse-inner">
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
                            {b.unit || ''}
                          </span>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {/* 3D Collectible Spinning Medal Viewer */}
      <Medal3DViewerModal
        badge={viewingMedal}
        periodLabel={periodTitle}
        onClose={() => setViewingMedal(null)}
      />

      {/* Fullscreen Photo Lightbox (3D Collectible Flip Card) */}
      <PhotoLightbox
        experience={lightboxState?.exp ?? null}
        initialIndex={lightboxState?.photoIdx ?? 0}
        allExperiences={allExperiences}
        onEdit={onEditExperience}
        onClose={() => setLightboxState(null)}
      />

      {/* Fullscreen 3D Story Modal (Monthly 3D Cube vs. Annual Constellation Portal 3D) */}
      {recap && (
        <WrappedStoryModal
          isOpen={storyOpen}
          mode={mode}
          periodTitle={periodTitle}
          recap={recap}
          yearExperiences={allExperiences.filter((e) =>
            recap.selected_period ? (e.fecha || '').startsWith(recap.selected_period) : true
          )}
          resolvedCoords={resolvedCoords}
          photos={photos}
          spentSummary={spentSummary}
          onClose={() => setStoryOpen(false)}
          onShareFallback={(payload) => setShareSheet(payload)}
        />
      )}

      {/* Off-screen Full HD 9:16 (1080x1920) Editorial Poster for crisp Sharing */}
      {recap && recap.total > 0 && (
        <WrappedEditorialPoster
          posterRef={editorialPosterRef}
          mode={mode}
          periodTitle={periodTitle}
          recap={recap}
          spentSummary={spentSummary}
        />
      )}

      {/* Desktop / Fallback Share Sheet */}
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
