import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toBlob } from 'html-to-image';
import {
  Award,
  Camera,
  Coins,
  Crown,
  Flame,
  MapPin,
  Medal,
  Orbit,
  Pause,
  PenLine,
  Play,
  Share2,
  Sparkles,
  Star,
  TrendingUp,
  Volume2,
  VolumeX,
  Waypoints,
  X,
} from 'lucide-react';
import type { Experience, OrbitBlendAward, RecapData } from '../types';
import { useGyroParallax } from '../hooks/useGyroParallax';
import {
  buildConstellation,
  buildSpiralConstellation,
  resolveGeoExperiences,
  type ConstellationMode,
  type ResolvedCoordEntry,
} from '../utils/constellation';
import { getCoverPhoto } from '../utils/photos';
import { soundEngine } from '../utils/soundEngine';
import { AppIcon } from './AppIcon';
import { DoruletLogo } from './DoruletLogo';
import { UserAvatar } from './UserAvatar';

type MonthlySlideKind =
  | 'orbit_opening'
  | 'contrast'
  | 'orbit_blend'
  | 'exigencia'
  | 'rhythm'
  | 'photos'
  | 'medals'
  | 'podium'
  | 'climax'
  | 'poster';

type AnnualSlideKind =
  | 'orbit_opening'
  | 'annual_overture'
  | 'orbit_blend'
  | 'annual_timeline'
  | 'annual_constellation'
  | 'annual_awards'
  | 'annual_personality'
  | 'annual_climax'
  | 'annual_poster';

type AnySlideKind = MonthlySlideKind | AnnualSlideKind;

interface PhotoCardItem {
  key: string;
  src: string;
  photoIdx: number;
  exp: Experience;
}

interface WrappedStoryModalProps {
  isOpen: boolean;
  mode: 'monthly' | 'annual';
  periodTitle: string;
  recap: RecapData;
  yearExperiences?: Experience[];
  resolvedCoords?: Record<string, ResolvedCoordEntry>;
  photos: PhotoCardItem[];
  spentSummary: string[];
  onClose: () => void;
  onShareFallback: (payload: { previewUrl: string; fileName: string; text: string }) => void;
}

const StoryCountUp: React.FC<{
  target: number;
  decimals?: number;
  suffix?: string;
  durationMs?: number;
  className?: string;
}> = ({ target, decimals = 0, suffix = '', durationMs = 700, className = '' }) => {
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

  return (
    <span className={`tabular ${className}`}>
      {val.toFixed(decimals)}
      {suffix}
    </span>
  );
};

// 28 lightweight twinkling CSS stars for Annual Constellation sky (#070B14)
const SKY_STARS = Array.from({ length: 28 }, (_, i) => ({
  top: `${((i * 37 + 7) % 88) + 4}%`,
  left: `${((i * 53 + 11) % 90) + 5}%`,
  size: i % 5 === 0 ? 3.5 : i % 3 === 0 ? 2.5 : 1.8,
  delay: `${(i % 7) * 0.45}s`,
  dur: `${2.8 + (i % 4) * 0.9}s`,
}));

const OVERTURE_PARTICLES = [
  { x: '-44vw', y: '-22vh', d: 0 },
  { x: '44vw', y: '-20vh', d: 35 },
  { x: '-44vw', y: '0vh', d: 70 },
  { x: '44vw', y: '4vh', d: 55 },
  { x: '-44vw', y: '22vh', d: 95 },
  { x: '44vw', y: '24vh', d: 80 },
  { x: '-30vw', y: '-34vh', d: 110 },
  { x: '30vw', y: '-34vh', d: 125 },
  { x: '-26vw', y: '34vh', d: 140 },
  { x: '26vw', y: '34vh', d: 155 },
];

export const WrappedStoryModal: React.FC<WrappedStoryModalProps> = ({
  isOpen,
  mode,
  periodTitle,
  recap,
  yearExperiences = [],
  resolvedCoords = {},
  photos,
  spentSummary,
  onClose,
  onShareFallback,
}) => {
  const [slide, setSlide] = useState(0);
  const [dir, setDir] = useState<'next' | 'prev'>('next');
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => !soundEngine.isEnabled());
  const [exporting, setExporting] = useState(false);

  // Annual-specific interactive states
  const [selectedStarIdx, setSelectedStarIdx] = useState(0);
  const [annualConstMode, setAnnualConstMode] = useState<ConstellationMode>('astronomical');
  const [annualSuspenseDone, setAnnualSuspenseDone] = useState(false);

  // Gestures: Long Press (>180ms pause & clean view) + Swipe Down to Close + Horizontal Swipe
  const [longPressHeld, setLongPressHeld] = useState(false);
  const [dismissY, setDismissY] = useState(0);
  const [dismissingOut, setDismissingOut] = useState(false);

  const longPressTimerRef = useRef<number | null>(null);
  const swipeStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    axis: 'none' | 'x' | 'y-dismiss';
    lastDy: number;
  } | null>(null);
  const suppressTapUntilRef = useRef(0);
  const shellRef = useRef<HTMLDivElement | null>(null);

  const isAnnual = mode === 'annual';
  useGyroParallax<HTMLDivElement>(isOpen && isAnnual && !exporting && !dismissingOut, shellRef);
  const doruOfPeriod = recap.doru_of_period ?? recap.top_items?.[0] ?? null;
  const isTopADoru = Boolean(doruOfPeriod && doruOfPeriod.puntaje >= 9.0);
  const topCategories = recap.top_categories ?? [];
  const wouldReturnPct = recap.would_return_pct ?? 0;
  const unlockedBadges = recap.badges ?? [];
  const lockedBadges = recap.locked_badges ?? [];
  const orbitBlend = recap.orbit_blend ?? null;
  const hasOrbitBlend = Boolean(orbitBlend && orbitBlend.members.length > 0);

  // Real Annual Constellation Graph — uses the EXACT SAME unified resolveGeoExperiences + buildConstellation
  // pipeline as the Map tab ("Este año") and 3D Flythrough so star count & km match 100%!
  const annualConstellationGraph = useMemo(() => {
    const pool =
      yearExperiences.length > 0
        ? yearExperiences
        : [...(recap.doru_items ?? []), ...(recap.top_items ?? [])];
    const uniqueById = new Map<string, Experience>();
    pool.forEach((e) => uniqueById.set(e.id, e));
    const allYear = Array.from(uniqueById.values());

    const resolved = resolveGeoExperiences(allYear, resolvedCoords);

    if (resolved.length >= 2) {
      return buildConstellation(
        resolved.map((r) => ({ exp: r.exp, lat: r.coord.lat, lon: r.coord.lon })),
        annualConstMode,
        300,
        210,
        0.14
      );
    }

    const fallbackList = (recap.doru_items?.length ? recap.doru_items : recap.top_items) ?? allYear;
    return buildSpiralConstellation(fallbackList, 300, 210);
  }, [yearExperiences, resolvedCoords, recap, annualConstMode]);

  const constellationItems = useMemo(
    () => annualConstellationGraph.nodes.map((n) => n.exp),
    [annualConstellationGraph]
  );

  // Slide sequences: prepend "Constelación de la Órbita" & insert "Blend de la Órbita" for shared Órbitas!
  const slides = useMemo<AnySlideKind[]>(() => {
    if (recap.total === 0) return [];
    if (isAnnual) {
      const seq: AnnualSlideKind[] = [];
      if (hasOrbitBlend) seq.push('orbit_opening');
      seq.push('annual_overture');
      if (hasOrbitBlend && (orbitBlend?.active_members.length ?? 0) > 0) seq.push('orbit_blend');
      seq.push(
        'annual_timeline',
        'annual_constellation',
        'annual_awards',
        'annual_personality',
        'annual_climax',
        'annual_poster'
      );
      return seq;
    }
    const seq: MonthlySlideKind[] = [];
    if (hasOrbitBlend) seq.push('orbit_opening');
    seq.push('contrast');
    if (hasOrbitBlend && (orbitBlend?.active_members.length ?? 0) > 0) seq.push('orbit_blend');
    seq.push('exigencia', 'rhythm');
    if (photos.length > 0) seq.push('photos');
    seq.push('medals');
    if ((recap.top_items?.length ?? 0) >= 3) seq.push('podium');
    seq.push('climax');
    seq.push('poster');
    return seq;
  }, [isAnnual, hasOrbitBlend, orbitBlend?.active_members.length, recap.total, recap.top_items?.length, photos.length]);

  const totalSlides = slides.length;
  const activeKind = slides[slide];

  // Reset when opened or mode changes
  useEffect(() => {
    if (!isOpen) return;
    setSlide(0);
    setDir('next');
    setPaused(false);
    setLongPressHeld(false);
    setDismissY(0);
    setDismissingOut(false);
    setMuted(!soundEngine.isEnabled());
    setSelectedStarIdx(0);
    setAnnualSuspenseDone(false);
  }, [isOpen, mode, periodTitle]);

  const goSlide = (nextIdx: number) => {
    if (nextIdx < 0) return;
    if (nextIdx >= totalSlides) {
      soundEngine.stopWrappedAmbience();
      soundEngine.stopAnnualAmbience();
      onClose();
      return;
    }
    if (nextIdx === slide) return;
    setDir(nextIdx > slide ? 'next' : 'prev');
    setSlide(nextIdx);
    if (!muted) {
      if (isAnnual) {
        soundEngine.playAnnualPortal();
      } else {
        soundEngine.playStorySlide();
      }
    }
  };

  // Auto-advance timer (pauses cleanly on Pause button, Long Press, Exporting, or Swipe-Down)
  useEffect(() => {
    if (!isOpen || paused || longPressHeld || exporting || dismissY > 0 || totalSlides === 0) return;
    const isPoster = activeKind === 'poster' || activeKind === 'annual_poster';
    const isInteractiveConstellation = activeKind === 'annual_constellation';
    const duration = isPoster ? 9500 : isInteractiveConstellation ? 8500 : 6800;
    const timer = window.setTimeout(() => {
      if (slide < totalSlides - 1) {
        setDir('next');
        setSlide((s) => s + 1);
        if (!muted) {
          if (isAnnual) soundEngine.playAnnualPortal();
          else soundEngine.playStorySlide();
        }
      } else {
        soundEngine.stopWrappedAmbience();
        soundEngine.stopAnnualAmbience();
        onClose();
      }
    }, duration);
    return () => window.clearTimeout(timer);
  }, [isOpen, paused, exporting, slide, totalSlides, activeKind, muted, isAnnual, onClose]);

  // Ambient Pad Lifecycle (Monthly Cmaj7 vs. Annual Deep Cosmic 5th+9th)
  useEffect(() => {
    if (isOpen && !paused && !longPressHeld && !muted && !exporting && !dismissingOut) {
      if (isAnnual) {
        soundEngine.startAnnualAmbience();
      } else {
        soundEngine.startWrappedAmbience();
      }
    } else {
      soundEngine.stopWrappedAmbience();
      soundEngine.stopAnnualAmbience();
    }
    return () => {
      soundEngine.stopWrappedAmbience();
      soundEngine.stopAnnualAmbience();
    };
  }, [isOpen, paused, longPressHeld, muted, exporting, dismissingOut, isAnnual]);

  // Annual Climax 900ms Suspense Sequence + Per-Slide Choreographed Sounds
  useEffect(() => {
    if (!isOpen) return;
    const timers: number[] = [];

    if (activeKind === 'annual_climax') {
      setAnnualSuspenseDone(false);
      if (!muted) soundEngine.playAnnualSuspense();
      timers.push(
        window.setTimeout(() => {
          setAnnualSuspenseDone(true);
          if (!muted) soundEngine.playAnnualFinale();
        }, 900)
      );
      return () => timers.forEach((t) => window.clearTimeout(t));
    }

    if (muted) return;

    if (activeKind === 'orbit_opening') {
      const count = Math.min(6, orbitBlend?.members.length ?? 2);
      for (let i = 0; i < count; i += 1) {
        timers.push(window.setTimeout(() => soundEngine.playShootingStarEntry(i), 90 + i * 110));
      }
      timers.push(
        window.setTimeout(
          () => soundEngine.playOrbitBlendIntro(Boolean(orbitBlend?.is_couple)),
          Math.min(580, 260 + count * 90)
        )
      );
    } else if (activeKind === 'orbit_blend') {
      [150, 320, 480].forEach((ms, i) => {
        timers.push(window.setTimeout(() => soundEngine.playBadgePop(i + 1), ms));
      });
    } else if (activeKind === 'contrast' || activeKind === 'annual_overture') {
      [120, 250, 380, 500].forEach((ms) => {
        timers.push(window.setTimeout(() => soundEngine.playCountTick(), ms));
      });
      if (activeKind === 'annual_overture') {
        timers.push(window.setTimeout(() => soundEngine.playWrappedReveal(), 560));
      }
    } else if (activeKind === 'exigencia' || activeKind === 'annual_personality') {
      [120, 260, 400, 520].forEach((ms) => {
        timers.push(window.setTimeout(() => soundEngine.playCountTick(), ms));
      });
      timers.push(window.setTimeout(() => soundEngine.playWrappedReveal(), 620));
    } else if (activeKind === 'rhythm' || activeKind === 'annual_timeline') {
      [200, 360, 520].forEach((ms, i) => {
        timers.push(window.setTimeout(() => soundEngine.playBadgePop(i), ms));
      });
    } else if (activeKind === 'photos') {
      timers.push(window.setTimeout(() => soundEngine.playCardFan(), 200));
    } else if (activeKind === 'medals') {
      const count = Math.min(4, unlockedBadges.length || lockedBadges.length || 3);
      for (let i = 0; i < count; i += 1) {
        timers.push(window.setTimeout(() => soundEngine.playBadgePop(i), 200 + i * 140));
      }
    } else if (activeKind === 'podium' || activeKind === 'annual_awards') {
      timers.push(window.setTimeout(() => soundEngine.playBadgePop(0), 280));
      timers.push(window.setTimeout(() => soundEngine.playBadgePop(2), 620));
      timers.push(window.setTimeout(() => soundEngine.playBadgePop(4), 960));
    } else if (activeKind === 'annual_constellation') {
      const nodes = annualConstellationGraph.nodes;
      const sampleCount = Math.min(6, Math.max(1, nodes.length));
      for (let i = 0; i < sampleCount; i += 1) {
        const nodeIdx = Math.floor((i * nodes.length) / sampleCount);
        const isDoruNode = Boolean(nodes[nodeIdx]?.isDoru);
        timers.push(
          window.setTimeout(
            () => soundEngine.playConstellationStep(i, isDoruNode),
            620 + i * 480
          )
        );
      }
      timers.push(window.setTimeout(() => soundEngine.playWrappedReveal(), 3800));
    } else if (activeKind === 'climax') {
      timers.push(
        window.setTimeout(() => {
          if (isTopADoru) soundEngine.playSaveDoru();
          else soundEngine.playWrappedReveal();
        }, 180)
      );
    } else if (activeKind === 'poster' || activeKind === 'annual_poster') {
      timers.push(window.setTimeout(() => soundEngine.playWrappedReveal(), 220));
    }

    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [isOpen, activeKind, muted, isTopADoru, unlockedBadges.length, lockedBadges.length]);

  // Lock background page scroll while Story is open
  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
    };
  }, [isOpen]);

  // Export current slide as clean 9:16 PNG
  const handleShareCurrentSlide = async () => {
    const node = shellRef.current;
    if (!node || exporting) return;

    soundEngine.playTap();
    setPaused(true);
    setExporting(true);

    try {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready;
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const blob = await toBlob(node, {
        pixelRatio: 3,
        cacheBust: true,
        backgroundColor: isAnnual ? '#070B14' : '#0E1320',
      });
      if (!blob) throw new Error('Export failed');

      const safePeriod = (recap.selected_period || 'wrapped').replace(/[^a-zA-Z0-9-_]/g, '');
      const fileName = `Dorulet_${isAnnual ? 'Anual' : 'Wrapped'}_${safePeriod}.png`;
      const shareText = isAnnual
        ? `Mi ${periodTitle} en estrellas con Dorulet`
        : `Así estuvo mi mes en Dorulet (${periodTitle})`;
      const pngFile = new File([blob], fileName, { type: 'image/png' });

      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };

      if (typeof nav.share === 'function' && nav.canShare?.({ files: [pngFile] })) {
        try {
          await nav.share({
            files: [pngFile],
            title: `Dorulet Wrapped • ${periodTitle}`,
            text: shareText,
          });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      onShareFallback({
        previewUrl: URL.createObjectURL(blob),
        fileName,
        text: shareText,
      });
    } catch {
      // ignore export failure
    } finally {
      setExporting(false);
    }
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const completeStoryDismiss = () => {
    if (dismissingOut) return;
    soundEngine.stopWrappedAmbience();
    soundEngine.stopAnnualAmbience();
    soundEngine.playTap();
    setDismissingOut(true);
    window.setTimeout(() => {
      onClose();
    }, 220);
  };

  // Horizontal Swipe (Next/Prev) + Vertical Swipe Down (Close) + Long Press (>180ms Pause & Dim UI)
  const handlePointerDown = (e: React.PointerEvent) => {
    if (dismissingOut || exporting) return;
    if ((e.target as HTMLElement)?.closest?.('.story-header-btns, .story-share-footer, .story-poster-share-cta')) {
      return;
    }
    swipeStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      axis: 'none',
      lastDy: 0,
    };
    clearLongPressTimer();
    longPressTimerRef.current = window.setTimeout(() => {
      setLongPressHeld(true);
      suppressTapUntilRef.current = performance.now() + 500;
    }, 180);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const st = swipeStartRef.current;
    if (!st) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;

    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      clearLongPressTimer();
    }

    if (st.axis === 'none' && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
      if (dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        st.axis = 'y-dismiss';
        setLongPressHeld(false);
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      } else if (Math.abs(dx) > Math.abs(dy) * 1.1) {
        st.axis = 'x';
        setLongPressHeld(false);
      }
    }

    if (st.axis === 'y-dismiss') {
      const clamped = Math.max(0, dy);
      st.lastDy = clamped;
      setDismissY(clamped);
    }
  };

  const handlePointerEnd = (e?: React.PointerEvent) => {
    clearLongPressTimer();
    if (longPressHeld) {
      setLongPressHeld(false);
      suppressTapUntilRef.current = performance.now() + 260;
      swipeStartRef.current = null;
      return;
    }

    const st = swipeStartRef.current;
    if (!st) return;
    const dx = e ? e.clientX - st.x : 0;
    const dy = e ? Math.max(0, e.clientY - st.y) : st.lastDy;
    const dt = Math.max(1, performance.now() - st.time);
    const vy = dy / dt;
    const axis = st.axis;
    swipeStartRef.current = null;

    if (axis === 'y-dismiss') {
      suppressTapUntilRef.current = performance.now() + 280;
      if (dy > 100 || (dy > 45 && vy > 0.5)) {
        completeStoryDismiss();
      } else {
        setDismissY(0);
      }
      return;
    }

    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      suppressTapUntilRef.current = performance.now() + 280;
      if (dx < 0) goSlide(slide + 1);
      else goSlide(Math.max(0, slide - 1));
    }
  };

  // Build smooth SVG wave path for Annual Slide 2 (12 months)
  const timelineWave = useMemo(() => {
    const months = recap.monthly_timeline ?? [];
    if (months.length === 0) return { points: [], pathD: '', areaD: '', maxVal: 1 };
    const maxVal = Math.max(1, ...months.map((m) => m.count));
    const width = 300;
    const height = 110;
    const padX = 14;
    const padY = 16;
    const stepX = (width - padX * 2) / Math.max(1, months.length - 1);

    const points = months.map((m, i) => ({
      ...m,
      x: padX + i * stepX,
      y: height - padY - (m.count / maxVal) * (height - padY * 2),
    }));

    let pathD = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i += 1) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cx = (p0.x + p1.x) / 2;
      pathD += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    const areaD = `${pathD} L ${points[points.length - 1].x} ${height} L ${points[0].x} ${height} Z`;
    return { points, pathD, areaD, maxVal };
  }, [recap.monthly_timeline]);

  if (!isOpen || recap.total === 0) return null;

  const activeStarExp = constellationItems[selectedStarIdx] ?? constellationItems[0] ?? null;

  const overlayAlpha = dismissingOut
    ? 0
    : Math.max(0.25, 0.98 - Math.min(0.7, dismissY / 420));
  const shellScale = Math.max(0.92, 1 - dismissY / 1600);

  return (
    <div
      className={`story-overlay wrapped-story-root ${isAnnual ? 'story-annual-edition' : ''} ${
        longPressHeld ? 'story-longpress-clean' : ''
      }`}
      style={{
        backgroundColor: `rgba(5, 8, 20, ${overlayAlpha.toFixed(2)})`,
        transition: dismissY > 0 ? 'none' : 'background-color 0.22s ease',
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        ref={shellRef}
        className={`story-shell ${isAnnual ? 'story-shell-annual' : 'story-shell-monthly'} ${
          exporting ? 'exporting-slide' : ''
        } ${dismissingOut ? 'gesture-dismiss-out' : ''}`}
        style={
          dismissingOut
            ? ({
                '--dismiss-start-y': `${dismissY}px`,
                '--dismiss-start-scale': shellScale.toFixed(3),
              } as React.CSSProperties)
            : dismissY > 0
            ? {
                transition: 'none',
                transform: `translate3d(0, ${dismissY}px, 0) scale(${shellScale.toFixed(3)})`,
                borderRadius: '26px',
              }
            : {
                transition: 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
              }
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={() => handlePointerEnd()}
      >
        {/* Top Progress Bars */}
        <div className="story-bars story-ui-chrome">
          {slides.map((_, idx) => (
            <div key={idx} className="story-bar-track">
              <div
                className={`story-bar-fill ${
                  idx < slide
                    ? 'done'
                    : idx === slide
                    ? paused || longPressHeld || exporting || dismissY > 0
                      ? 'active paused'
                      : 'active'
                    : ''
                }`}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="story-header">
          <span className="story-tag">
            <DoruletLogo size={18} mode="static" />{' '}
            {isAnnual ? `Constelación ${periodTitle}` : `Dorulet Wrapped • ${periodTitle}`}
          </span>
          <div className="story-header-btns story-ui-chrome">
            <button
              type="button"
              className="story-icon-btn"
              onClick={(e) => {
                e.stopPropagation();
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
            <button
              type="button"
              className="story-icon-btn"
              onClick={(e) => {
                e.stopPropagation();
                setPaused((p) => !p);
              }}
              aria-label={paused ? 'Reanudar' : 'Pausar'}
            >
              {paused ? <Play size={16} strokeWidth={1.75} /> : <Pause size={16} strokeWidth={1.75} />}
            </button>
            <button
              type="button"
              className="story-icon-btn"
              onClick={(e) => {
                e.stopPropagation();
                soundEngine.stopWrappedAmbience();
                soundEngine.stopAnnualAmbience();
                onClose();
              }}
              aria-label="Cerrar Story"
            >
              <X size={18} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Tap Zones (keep z-index below interactive constellation / share buttons; guarded against swipe double-fire) */}
        <button
          type="button"
          className="story-tap-left story-ui-chrome"
          aria-label="Lámina anterior"
          onClick={() => {
            if (performance.now() < suppressTapUntilRef.current) return;
            goSlide(Math.max(0, slide - 1));
          }}
        />
        <button
          type="button"
          className="story-tap-right story-ui-chrome"
          aria-label="Lámina siguiente"
          onClick={() => {
            if (performance.now() < suppressTapUntilRef.current) return;
            goSlide(slide + 1);
          }}
        />

        {/* 3D Perspective Stage (Cube 3D for Monthly, Portal 3D for Annual Constellation) */}
        <div className="story-stage-3d">
          <div
            key={`${mode}-${slide}-${activeKind}`}
            className={`story-slide ${
              isAnnual ? 'story-annual-sky' : `story-bg-${slide % 5}`
            } ${
              isAnnual
                ? 'story-portal-in'
                : dir === 'next'
                ? 'story-cube-next'
                : 'story-cube-prev'
            }`}
          >
            {/* Background Atmosphere */}
            {isAnnual ? (
              <>
                <div className="annual-sky-stars" aria-hidden="true">
                  {SKY_STARS.map((st, idx) => (
                    <span
                      key={idx}
                      className="annual-star-dot"
                      style={{
                        top: st.top,
                        left: st.left,
                        width: `${st.size}px`,
                        height: `${st.size}px`,
                        animationDelay: st.delay,
                        animationDuration: st.dur,
                      }}
                    />
                  ))}
                </div>
                <div className="story-aurora" aria-hidden="true">
                  <span className="aurora-orb aurora-gold" />
                  <span className="aurora-orb aurora-coral" />
                  <span className="aurora-orb aurora-indigo" />
                </div>
                <div className="annual-portal-flash" aria-hidden="true">
                  <DoruletLogo size={38} mode="static" />
                </div>
              </>
            ) : (
              <div className="story-aurora" aria-hidden="true">
                <span className="aurora-orb aurora-gold" />
                <span className="aurora-orb aurora-coral" />
                <span className="aurora-orb aurora-indigo" />
              </div>
            )}

            {/* ================================================================
                SHARED ÓRBITA BLEND SLIDES (Opening Constellation + Editorial Blend)
               ================================================================ */}

            {activeKind === 'orbit_opening' && orbitBlend && (
              <div className="story-center orbit-opening-slide">
                <span className="story-kicker story-stagger-1">
                  CONSTELACIÓN DE LA ÓRBITA
                </span>

                <div
                  className={`orbit-blend-stage ${
                    orbitBlend.is_couple ? 'stage-couple' : 'stage-group'
                  }`}
                >
                  {orbitBlend.is_couple ? (
                    <>
                      {/* Pareja: 2 avatars orbiting diagonally face-to-face with glowing orbital bridge */}
                      <svg
                        className="orbit-blend-bridge-svg"
                        viewBox="0 0 220 220"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient id="blendBridgeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#F2B84B" />
                            <stop offset="100%" stopColor="#E87A5D" />
                          </linearGradient>
                        </defs>
                        <circle
                          cx="110"
                          cy="110"
                          r="78"
                          fill="none"
                          stroke="rgba(242, 184, 75, 0.22)"
                          strokeWidth="1.2"
                          strokeDasharray="4 6"
                        />
                        <path
                          className="blend-bridge-arc"
                          d="M 60 60 Q 145 44 160 160"
                          fill="none"
                          stroke="url(#blendBridgeGrad)"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        />
                        <path
                          className="blend-bridge-arc arc-b"
                          d="M 160 160 Q 75 176 60 60"
                          fill="none"
                          stroke="url(#blendBridgeGrad)"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        />
                      </svg>

                      {orbitBlend.members.slice(0, 2).map((m, idx) => (
                        <div
                          key={m.user_id}
                          className={`blend-couple-avatar shooting-star-entry pos-${idx}`}
                          style={{ '--shoot-delay': `${idx * 140}ms` } as React.CSSProperties}
                        >
                          <span className="shooting-star-trail" aria-hidden="true" />
                          <UserAvatar
                            name={m.display_name}
                            avatar={m.avatar}
                            color={m.avatar_color}
                            size={60}
                            ring
                          />
                          <span className="blend-avatar-label">{m.first_name}</span>
                        </div>
                      ))}
                    </>
                  ) : (
                    <>
                      {/* Group (3+): 2 counter-rotating concentric rings (max 8 avatars) */}
                      <div className="blend-ring blend-ring-outer">
                        {orbitBlend.members.slice(0, 5).map((m, idx, arr) => {
                          const angle = (idx / Math.max(1, arr.length)) * 360;
                          return (
                            <div
                              key={m.user_id}
                              className="blend-ring-node"
                              style={
                                {
                                  '--deg': `${angle}deg`,
                                  '--rad': '92px',
                                } as React.CSSProperties
                              }
                            >
                              <div
                                className="blend-ring-node-upright outer shooting-group-drop"
                                style={{ '--shoot-delay': `${idx * 105}ms` } as React.CSSProperties}
                              >
                                <span className="shooting-star-trail mini" aria-hidden="true" />
                                <UserAvatar
                                  name={m.display_name}
                                  avatar={m.avatar}
                                  color={m.avatar_color}
                                  size={42}
                                  ring
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {orbitBlend.members.length > 5 && (
                        <div className="blend-ring blend-ring-inner">
                          {orbitBlend.members.slice(5, 8).map((m, idx, arr) => {
                            const angle = (idx / Math.max(1, arr.length)) * 360 + 40;
                            return (
                              <div
                                key={m.user_id}
                                className="blend-ring-node"
                                style={
                                  {
                                    '--deg': `${angle}deg`,
                                    '--rad': '54px',
                                  } as React.CSSProperties
                                }
                              >
                                <div
                                  className="blend-ring-node-upright inner shooting-group-drop"
                                  style={{ '--shoot-delay': `${(idx + 5) * 95}ms` } as React.CSSProperties}
                                >
                                  <span className="shooting-star-trail mini" aria-hidden="true" />
                                  <UserAvatar
                                    name={m.display_name}
                                    avatar={m.avatar}
                                    color={m.avatar_color}
                                    size={34}
                                    ring
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}

                  {/* Central Igniting 8-Point Dorulet Star */}
                  <div className="blend-center-star">
                    <DoruletLogo size={54} mode={exporting ? 'static' : 'loading'} />
                  </div>
                </div>

                <h2 className="story-stagger-3">
                  Órbita {orbitBlend.orbit_name} · {periodTitle}
                </h2>
                <p className="story-desc story-stagger-4">
                  {orbitBlend.total_members}{' '}
                  {orbitBlend.total_members === 1 ? 'estrella' : 'estrellas'} compartiendo{' '}
                  <strong>
                    {recap.total} {recap.total === 1 ? 'recuerdo' : 'recuerdos'}
                  </strong>
                </p>
              </div>
            )}

            {activeKind === 'orbit_blend' && orbitBlend && (
              <div className="story-center orbit-blend-slide">
                <span className="story-kicker story-stagger-1">
                  <Orbit size={12} strokeWidth={2} /> BLEND DE {orbitBlend.orbit_name.toUpperCase()}
                </span>

                {orbitBlend.is_couple && orbitBlend.active_members.length >= 2 ? (
                  <>
                    <h2 className="story-stagger-2">
                      {orbitBlend.contrast?.headline || 'Cara a cara'}
                    </h2>
                    {orbitBlend.contrast && (
                      <p className="story-desc story-stagger-2">{orbitBlend.contrast.detail}</p>
                    )}

                    {/* Pareja Face-to-Face Split Comparison */}
                    <div className="blend-couple-split story-stagger-3">
                      {orbitBlend.active_members.slice(0, 2).map((m, idx) => {
                        const isStrictest =
                          orbitBlend.contrast?.kind === 'contrast' &&
                          orbitBlend.contrast.strictest.user_id === m.user_id;
                        const isWarmest =
                          orbitBlend.contrast?.kind === 'contrast' &&
                          orbitBlend.contrast.warmest.user_id === m.user_id;
                        return (
                          <div
                            key={m.user_id}
                            className={`blend-person-card ${idx === 0 ? 'side-a' : 'side-b'}`}
                          >
                            <UserAvatar
                              name={m.display_name}
                              avatar={m.avatar}
                              color={m.avatar_color}
                              size={50}
                              ring={m.dorus_count > 0}
                            />
                            <strong>{m.first_name}</strong>
                            <span className="blend-person-tag">
                              {isStrictest
                                ? 'Crítico exigente'
                                : isWarmest
                                ? 'Disfruta el viaje'
                                : 'En sintonía'}
                            </span>
                            <div className="blend-person-avg tabular">
                              ★ {m.avg_score.toFixed(1)}
                            </div>
                            <span className="blend-person-meta tabular">
                              {m.count} {m.count === 1 ? 'recuerdo' : 'recuerdos'} · {m.share_pct}%
                            </span>
                            {m.top_category && (
                              <span className="blend-person-cat">
                                <AppIcon name={m.top_category_icon} size={11} /> {m.top_category}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="story-stagger-2">
                      {orbitBlend.active_count <= 1
                        ? `El motor de ${orbitBlend.orbit_name}`
                        : 'Roles de la Órbita'}
                    </h2>
                    {orbitBlend.contrast && (
                      <p className="story-desc story-stagger-2">{orbitBlend.contrast.detail}</p>
                    )}

                    {/* Group / Single-Active Role Award Cards (up to 4) */}
                    <div className="blend-awards-grid story-stagger-3">
                      {orbitBlend.awards.slice(0, 4).map((aw: OrbitBlendAward) => (
                        <div key={aw.id} className={`blend-award-card accent-${aw.accent}`}>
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
                  </>
                )}

                {/* Active Contributors Balance Bar (only active contributors, positive tone!) */}
                {orbitBlend.active_members.length > 0 && (
                  <div className="blend-balance-box story-stagger-4">
                    <div className="blend-balance-bar" aria-label="Aporte al Álbum">
                      {orbitBlend.active_members.map((m) => (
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
                      {orbitBlend.active_members.map((m) => (
                        <span key={m.user_id}>
                          <i style={{ background: m.avatar_color || '#F2B84B' }} />
                          {m.first_name} {m.share_pct}%
                        </span>
                      ))}
                    </div>
                    {orbitBlend.active_count < orbitBlend.total_members && (
                      <span className="blend-positive-note">
                        ¡Pronto más estrellas de la Órbita se suman al marcador!
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ================================================================
                MONTHLY STORY SLIDES (8 slides, 3D Cube transitions)
               ================================================================ */}

            {activeKind === 'contrast' && (
              <div className="story-center">
                <span className="story-kicker story-stagger-1">RESUMEN DEL MES</span>
                <div className="story-contrast-statement story-stagger-2">
                  En <strong>{periodTitle}</strong> guardaron{' '}
                  <span className="story-accent-num">
                    <StoryCountUp target={recap.total} />
                  </span>{' '}
                  {recap.total === 1 ? 'recuerdo' : 'recuerdos'}…
                </div>
                <div className="story-doru-reveal story-stagger-3">
                  <span className="story-star-entry">
                    <DoruletLogo size={54} mode={exporting ? 'static' : 'loading'} />
                  </span>
                  <div className="story-hero-number">
                    <StoryCountUp target={recap.dorus_count} />
                  </div>
                </div>
                <h2 className="story-stagger-4">
                  {recap.dorus_count === 1 ? 'se convirtió en Doru' : 'se convirtieron en Dorus'}
                </h2>
                <p className="story-desc story-stagger-5">
                  Promedio general:{' '}
                  <strong>
                    <StoryCountUp target={recap.avg_score} decimals={2} /> / 10
                  </strong>
                </p>
              </div>
            )}

            {activeKind === 'exigencia' && (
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

            {activeKind === 'rhythm' && (
              <div className="story-center">
                <span className="story-kicker story-stagger-1">TU RITMO DEL MES</span>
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

            {activeKind === 'photos' && (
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

            {activeKind === 'medals' && (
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

            {activeKind === 'podium' && (
              <div className="story-center">
                <span className="story-kicker story-stagger-1">
                  EL PODIO DE {periodTitle.toUpperCase()}
                </span>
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
                          {rankIdx === 0 ? (
                            <Crown size={18} strokeWidth={2} />
                          ) : (
                            <Medal size={16} strokeWidth={1.75} />
                          )}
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
                          <Star size={12} strokeWidth={1.75} fill="currentColor" />{' '}
                          {item.puntaje.toFixed(1)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeKind === 'climax' && doruOfPeriod && (
              <div className="story-center">
                <span className="story-star-entry">
                  <DoruletLogo size={54} mode={exporting ? 'static' : 'loading'} />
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

            {activeKind === 'poster' && (
              <div className="story-center story-poster-layout">
                <div className="story-poster-card">
                  <div className="story-poster-head">
                    <DoruletLogo size={26} mode="static" />
                    <span>DORULET WRAPPED • {periodTitle.toUpperCase()}</span>
                  </div>

                  {doruOfPeriod && getCoverPhoto(doruOfPeriod.foto) && (
                    <div className="story-poster-photo">
                      <img src={getCoverPhoto(doruOfPeriod.foto)} alt={doruOfPeriod.nombre} />
                      <span className="story-poster-top-tag tabular">
                        <Crown size={12} strokeWidth={2} /> #1 · {doruOfPeriod.nombre} (
                        {doruOfPeriod.puntaje.toFixed(1)})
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
                      <Sparkles size={13} strokeWidth={1.75} /> {recap.exigencia.label} (
                      {recap.exigencia.ratio_pct}%)
                    </span>
                    {recap.top_zone && (
                      <span className="poster-trait-badge">
                        <MapPin size={13} strokeWidth={1.75} /> {recap.top_zone}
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
                  disabled={exporting}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleShareCurrentSlide();
                  }}
                >
                  <Share2 size={16} strokeWidth={1.75} />
                  <span>{exporting ? 'Preparando tarjeta...' : 'Compartir mi Wrapped'}</span>
                </button>
              </div>
            )}

            {/* ================================================================
                EXCLUSIVE ANNUAL CONSTELLATION STORY SLIDES (7 slides, Portal 3D)
               ================================================================ */}

            {/* Annual 1: Obertura del Año ("Tu {AÑO} en estrellas") */}
            {activeKind === 'annual_overture' && (
              <div className="story-center">
                <div className="annual-overture-arena">
                  {OVERTURE_PARTICLES.map((p, idx) => (
                    <span
                      key={idx}
                      className="annual-overture-dot"
                      style={
                        {
                          '--ox': p.x,
                          '--oy': p.y,
                          '--od': `${p.d}ms`,
                        } as React.CSSProperties
                      }
                    />
                  ))}
                  <span className="annual-overture-star">
                    <DoruletLogo size={88} mode={exporting ? 'static' : 'loading'} />
                  </span>
                </div>

                <span className="story-kicker story-stagger-2">EDICIÓN CONSTELACIÓN</span>
                <h2 className="annual-hero-title story-stagger-3">
                  Tu {periodTitle} en estrellas
                </h2>
                <div className="annual-overture-metrics story-stagger-4">
                  <div className="annual-metric-box">
                    <strong className="tabular">
                      <StoryCountUp target={recap.total} />
                    </strong>
                    <span>{recap.total === 1 ? 'Recuerdo vivido' : 'Recuerdos vividos'}</span>
                  </div>
                  <div className="annual-metric-box annual-metric-gold">
                    <strong className="tabular">
                      <StoryCountUp target={recap.dorus_count} />
                    </strong>
                    <span>{recap.dorus_count === 1 ? 'Doru inolvidable' : 'Dorus inolvidables'}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Annual 2: Tu Línea de Tiempo (12-Month Smooth Wave + Mes Dorado) */}
            {activeKind === 'annual_timeline' && (
              <div className="story-center">
                <span className="story-kicker story-stagger-1">TU LÍNEA DE TIEMPO</span>
                <h2 className="story-stagger-2">El pulso de tu {periodTitle}</h2>

                {timelineWave.points.length > 0 && (
                  <div className="annual-wave-card story-stagger-3">
                    <svg className="annual-wave-svg" viewBox="0 0 300 132">
                      <defs>
                        <linearGradient id="annualWaveFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#F2B84B" stopOpacity="0.48" />
                          <stop offset="70%" stopColor="#E87A5D" stopOpacity="0.12" />
                          <stop offset="100%" stopColor="#E87A5D" stopOpacity="0" />
                        </linearGradient>
                        <linearGradient id="annualWaveStroke" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#8B85F5" />
                          <stop offset="50%" stopColor="#F2B84B" />
                          <stop offset="100%" stopColor="#E87A5D" />
                        </linearGradient>
                      </defs>
                      <path d={timelineWave.areaD} fill="url(#annualWaveFill)" className="annual-wave-area" />
                      <path
                        d={timelineWave.pathD}
                        fill="none"
                        stroke="url(#annualWaveStroke)"
                        strokeWidth="3"
                        strokeLinecap="round"
                        className="annual-wave-line"
                      />
                      {timelineWave.points.map((pt) => {
                        const isGolden = recap.golden_month?.month_num === pt.month_num;
                        return (
                          <g key={pt.month_num}>
                            {isGolden && (
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r="9"
                                fill="rgba(242, 184, 75, 0.28)"
                                className="annual-golden-pulse"
                              />
                            )}
                            {pt.count > 0 && (
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={isGolden ? 4.8 : 2.8}
                                fill={isGolden ? '#F2B84B' : '#F8FAFC'}
                              />
                            )}
                            <text
                              x={pt.x}
                              y="126"
                              textAnchor="middle"
                              fill={isGolden ? '#F6CE7C' : 'rgba(248,250,252,0.58)'}
                              fontSize="8.5"
                              fontWeight={isGolden ? '800' : '600'}
                            >
                              {pt.label[0]}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                )}

                {recap.golden_month && (
                  <div className="annual-golden-month-card story-stagger-4">
                    <span className="annual-gm-kicker">
                      <Crown size={14} strokeWidth={2} /> TU MES DORADO
                    </span>
                    <h3>{recap.golden_month.full_label}</h3>
                    <p className="tabular">
                      {recap.golden_month.count}{' '}
                      {recap.golden_month.count === 1 ? 'recuerdo' : 'recuerdos'} · Promedio{' '}
                      <strong>{recap.golden_month.avg_score.toFixed(2)} / 10</strong>
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Annual 3: Tu Constelación Real de {AÑO} (Haversine + Prim Animated Star Map) */}
            {activeKind === 'annual_constellation' && (
              <div className="story-center annual-constellation-wrap">
                <span className="story-kicker story-stagger-1">
                  TU CONSTELACIÓN {periodTitle}
                </span>
                <h2 className="story-stagger-2">
                  {annualConstellationGraph.isFallbackSpiral
                    ? 'Tus estrellas más brillantes del año'
                    : 'El mapa estelar real de tu año'}
                </h2>

                {!annualConstellationGraph.isFallbackSpiral && (
                  <div
                    className="annual-const-mode-pills story-ui-chrome"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className={annualConstMode === 'astronomical' ? 'active' : ''}
                      onClick={() => {
                        soundEngine.playChipTick();
                        setAnnualConstMode('astronomical');
                      }}
                    >
                      <Sparkles size={11} strokeWidth={2} /> Constelación
                    </button>
                    <button
                      type="button"
                      className={annualConstMode === 'chronological' ? 'active' : ''}
                      onClick={() => {
                        soundEngine.playChipTick();
                        setAnnualConstMode('chronological');
                      }}
                    >
                      <Waypoints size={11} strokeWidth={2} /> Ruta
                    </button>
                  </div>
                )}

                <div
                  key={`ac-${annualConstMode}-${slide}`}
                  className="constellation-map-box annual-real-constellation-box story-stagger-3"
                >
                  <svg className="constellation-map-svg" viewBox="0 0 300 210">
                    <defs>
                      <linearGradient id="storyConstGold" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#F2B84B" />
                        <stop offset="100%" stopColor="#E87A5D" />
                      </linearGradient>
                      <radialGradient id="storyConstHalo" cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="#F2B84B" stopOpacity="0.6" />
                        <stop offset="100%" stopColor="#F2B84B" stopOpacity="0" />
                      </radialGradient>
                    </defs>

                    {/* Astronomical Coordinate Ring N · E · S · O (4px depth parallax) */}
                    <g className="gyro-ring-layer">
                      <circle
                        cx="150"
                        cy="105"
                        r="88"
                        fill="none"
                        stroke="rgba(248, 250, 252, 0.12)"
                        strokeWidth="1"
                        strokeDasharray="3 5"
                      />
                      <text x="150" y="13" textAnchor="middle" fill="rgba(248,250,252,0.4)" fontSize="8" fontWeight="700">
                        N
                      </text>
                      <text x="150" y="205" textAnchor="middle" fill="rgba(248,250,252,0.4)" fontSize="8" fontWeight="700">
                        S
                      </text>
                      <text x="52" y="108" textAnchor="middle" fill="rgba(248,250,252,0.4)" fontSize="8" fontWeight="700">
                        O
                      </text>
                      <text x="248" y="108" textAnchor="middle" fill="rgba(248,250,252,0.4)" fontSize="8" fontWeight="700">
                        E
                      </text>
                    </g>

                    {/* Live Animated Constellation Edges (stroke-dashoffset 600ms -> 3600ms) */}
                    {annualConstellationGraph.edges.map((ed, idx) => {
                      const len = Math.max(1, ed.lengthPx);
                      const delayMs = 600 + Math.min(idx * 240, 2400);
                      return (
                        <line
                          key={ed.id}
                          x1={ed.x1}
                          y1={ed.y1}
                          x2={ed.x2}
                          y2={ed.y2}
                          stroke={ed.involvesDoru ? 'url(#storyConstGold)' : 'rgba(139, 133, 245, 0.55)'}
                          strokeWidth={ed.involvesDoru ? 1.6 : 1.15}
                          strokeLinecap="round"
                          strokeDasharray={len}
                          style={
                            {
                              '--edge-len': len,
                              '--edge-delay': `${delayMs}ms`,
                            } as React.CSSProperties
                          }
                          className="story-const-edge-draw"
                        />
                      );
                    })}

                    {/* Interactive Clickable Star Nodes */}
                    {annualConstellationGraph.nodes.map((nd, idx) => {
                      const isSel = idx === selectedStarIdx;
                      const delayMs = 520 + Math.min(idx * 210, 2400);
                      return (
                        <g
                          key={nd.id}
                          transform={`translate(${nd.x}, ${nd.y})`}
                          className="constellation-star-node story-const-node-appear"
                          style={{ '--node-delay': `${delayMs}ms` } as React.CSSProperties}
                          onClick={(e) => {
                            e.stopPropagation();
                            soundEngine.playConstellationStep(idx, nd.isDoru);
                            setSelectedStarIdx(idx);
                          }}
                        >
                          <circle cx={0} cy={0} r={16} fill="transparent" />
                          {nd.isDoru ? (
                            <>
                              <circle
                                cx={0}
                                cy={0}
                                r={isSel ? 18 : 13}
                                fill="url(#storyConstHalo)"
                              />
                              <g transform={`scale(${isSel ? 0.1 : 0.08}) translate(-100, -100)`}>
                                <path
                                  d="M 100 74 L 144 56 L 126 100 L 144 144 L 100 126 L 56 144 L 74 100 L 56 56 Z"
                                  fill="#DE6B4F"
                                />
                                <path
                                  d="M 98.5 22 Q 100 18.5 101.5 22 C 107 73 127 93 178 98.5 Q 181.5 100 178 101.5 C 127 107 107 127 101.5 178 Q 100 181.5 98.5 178 C 93 127 73 107 22 101.5 Q 18.5 100 22 98.5 C 73 93 93 73 98.5 22 Z"
                                  fill="url(#storyConstGold)"
                                />
                              </g>
                            </>
                          ) : (
                            <circle
                              cx={0}
                              cy={0}
                              r={isSel ? 5 : 3.2}
                              fill="#F8FAFC"
                              stroke="#8B85F5"
                              strokeWidth={isSel ? 1.8 : 1.1}
                            />
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Live KM Count-Up Metric Strip */}
                <div className="annual-const-km-strip tabular">
                  <span>
                    <strong>{annualConstellationGraph.nodes.length}</strong> estrellas
                  </span>
                  <em>·</em>
                  <span className="annual-km-gold">
                    <strong>{annualConstellationGraph.dorusCount}</strong>{' '}
                    {annualConstellationGraph.dorusCount === 1 ? 'Doru' : 'Dorus'}
                  </span>
                  {!annualConstellationGraph.isFallbackSpiral && (
                    <>
                      <em>·</em>
                      <span>
                        <strong>
                          <StoryCountUp
                            target={annualConstellationGraph.totalKm}
                            decimals={1}
                            durationMs={2600}
                            suffix=" km"
                          />
                        </strong>{' '}
                        en recuerdos
                      </span>
                    </>
                  )}
                </div>

                {activeStarExp && (
                  <div
                    key={activeStarExp.id}
                    className="constellation-inspector-card"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {getCoverPhoto(activeStarExp.foto) && (
                      <img
                        src={getCoverPhoto(activeStarExp.foto)}
                        alt={activeStarExp.nombre}
                        className="constellation-inspector-img"
                      />
                    )}
                    <div className="constellation-inspector-info">
                      <strong>{activeStarExp.nombre}</strong>
                      <span>
                        {activeStarExp.categoria} · {activeStarExp.fecha}
                      </span>
                    </div>
                    <span className="story-podium-score tabular">
                      <Star size={12} strokeWidth={1.75} fill="currentColor" />{' '}
                      {activeStarExp.puntaje.toFixed(1)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Annual 4: Premios Dorulet {AÑO} (3 Staggered 3D Award Cards) */}
            {activeKind === 'annual_awards' && (
              <div className="story-center">
                <span className="story-kicker story-stagger-1">PREMIOS DORULET {periodTitle}</span>
                <h2 className="story-stagger-2">Los trofeos de su año</h2>

                <div className="annual-awards-stack">
                  <article className="annual-award-card" style={{ animationDelay: '220ms' }}>
                    <span className="annual-award-icon">
                      <MapPin size={18} strokeWidth={1.75} />
                    </span>
                    <div>
                      <small>TU ZONA INSIGNIA</small>
                      <strong>{recap.awards?.top_zone?.name || recap.top_zone || 'Por descubrir'}</strong>
                      <span>
                        {recap.awards?.top_zone
                          ? `${recap.awards.top_zone.count} visitas · ${recap.awards.top_zone.avg_score.toFixed(1)} / 10`
                          : 'Agrega ubicaciones a tus recuerdos'}
                      </span>
                    </div>
                  </article>

                  <article className="annual-award-card" style={{ animationDelay: '520ms' }}>
                    <span className="annual-award-icon">
                      <Award size={18} strokeWidth={1.75} />
                    </span>
                    <div>
                      <small>LA JOYA CALIDAD-PRECIO</small>
                      <strong>{recap.awards?.best_value?.nombre || doruOfPeriod?.nombre || '—'}</strong>
                      <span>
                        {recap.awards?.best_value
                          ? `${recap.awards.best_value.puntaje.toFixed(1)} / 10 · Nivel ${recap.awards.best_value.rango_costo}`
                          : 'El mejor balance de tu año'}
                      </span>
                    </div>
                  </article>

                  <article className="annual-award-card" style={{ animationDelay: '820ms' }}>
                    <span className="annual-award-icon">
                      <Sparkles size={18} strokeWidth={1.75} />
                    </span>
                    <div>
                      <small>TU OCASIÓN FAVORITA</small>
                      <strong>{recap.awards?.top_occasion?.name || recap.top_reason || 'Especial'}</strong>
                      <span>
                        {recap.awards?.top_occasion
                          ? `${recap.awards.top_occasion.count} veces este año`
                          : 'El motivo estrella del año'}
                      </span>
                    </div>
                  </article>
                </div>
              </div>
            )}

            {/* Annual 5: Tu Personalidad del Año (Exigencia + H1 vs H2 Evolution) */}
            {activeKind === 'annual_personality' && (
              <div className="story-center">
                <span className="story-kicker story-stagger-1">TU PERSONALIDAD {periodTitle}</span>
                <div className="story-hero-number story-pop-bounce story-stagger-2">
                  <StoryCountUp target={recap.exigencia.ratio_pct} suffix="%" />
                </div>
                <h2 className="story-stagger-3">{recap.exigencia.label}</h2>
                <p className="story-desc story-stagger-4">{recap.exigencia.description}</p>

                {recap.half_year_comparison && (
                  <div className="annual-half-compare story-stagger-5">
                    <div className="annual-half-col">
                      <small>ENE – JUN</small>
                      <strong className="tabular">
                        {recap.half_year_comparison.h1_avg != null
                          ? `${recap.half_year_comparison.h1_avg.toFixed(2)}`
                          : '—'}
                      </strong>
                      <span>{recap.half_year_comparison.h1_count} recuerdos</span>
                    </div>
                    <div className="annual-half-divider">
                      <TrendingUp size={18} strokeWidth={1.75} />
                    </div>
                    <div className="annual-half-col">
                      <small>JUL – DIC</small>
                      <strong className="tabular">
                        {recap.half_year_comparison.h2_avg != null
                          ? `${recap.half_year_comparison.h2_avg.toFixed(2)}`
                          : '—'}
                      </strong>
                      <span>{recap.half_year_comparison.h2_count} recuerdos</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Annual 6: Clímax del Año (900ms Suspense -> 3D Grand Reveal) */}
            {activeKind === 'annual_climax' && doruOfPeriod && (
              <div className="story-center">
                {!annualSuspenseDone ? (
                  <div className="annual-suspense-stage">
                    <div className="annual-suspense-halo" aria-hidden="true" />
                    <DoruletLogo size={76} mode={exporting ? 'static' : 'loading'} />
                    <p className="annual-suspense-text">
                      Y el momento que definió tu {periodTitle} fue…
                    </p>
                  </div>
                ) : (
                  <div className="annual-finale-reveal">
                    <span className="story-kicker">
                      {isTopADoru
                        ? `EL DORU DEL AÑO ${periodTitle}`
                        : `TU RECUERDO #1 DE ${periodTitle}`}
                    </span>
                    {!isTopADoru && (
                      <span className="story-near-doru-pill">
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
                    <div className="story-king-score tabular">
                      <Star size={15} strokeWidth={1.75} fill="currentColor" />{' '}
                      {doruOfPeriod.puntaje.toFixed(1)} / 10
                    </div>
                    <h2>{doruOfPeriod.nombre}</h2>
                    <p className="story-desc tabular">
                      {doruOfPeriod.categoria} • {doruOfPeriod.fecha}
                    </p>
                    {doruOfPeriod.comentarios && (
                      <blockquote className="story-quote">“{doruOfPeriod.comentarios}”</blockquote>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Annual 7: Póster Coleccionable {AÑO} */}
            {activeKind === 'annual_poster' && (
              <div className="story-center story-poster-layout">
                <div className="story-poster-card annual-poster-card">
                  <div className="story-poster-head">
                    <DoruletLogo size={26} mode="static" />
                    <span>CONSTELACIÓN DORULET • {periodTitle}</span>
                  </div>

                  {doruOfPeriod && getCoverPhoto(doruOfPeriod.foto) && (
                    <div className="story-poster-photo">
                      <img src={getCoverPhoto(doruOfPeriod.foto)} alt={doruOfPeriod.nombre} />
                      <span className="story-poster-top-tag tabular">
                        <Crown size={12} strokeWidth={2} /> #1 {periodTitle} · {doruOfPeriod.nombre} (
                        {doruOfPeriod.puntaje.toFixed(1)})
                      </span>
                    </div>
                  )}

                  <div className="story-poster-stats">
                    <div>
                      <strong className="tabular">{recap.total}</strong>
                      <span>Recuerdos</span>
                    </div>
                    <div>
                      <strong className="tabular">{recap.dorus_count}</strong>
                      <span>Dorus</span>
                    </div>
                    <div>
                      <strong className="tabular">{recap.avg_score.toFixed(1)}</strong>
                      <span>Promedio</span>
                    </div>
                  </div>

                  <div className="story-poster-traits">
                    <span className="poster-trait-badge">
                      <Sparkles size={13} strokeWidth={1.75} /> {recap.exigencia.label}
                    </span>
                    {recap.golden_month && (
                      <span className="poster-trait-badge">
                        <Crown size={13} strokeWidth={1.75} /> Mes dorado: {recap.golden_month.full_label}
                      </span>
                    )}
                    {recap.top_zone && (
                      <span className="poster-trait-badge">
                        <MapPin size={13} strokeWidth={1.75} /> {recap.top_zone}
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
                  disabled={exporting}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleShareCurrentSlide();
                  }}
                >
                  <Share2 size={16} strokeWidth={1.75} />
                  <span>{exporting ? 'Preparando póster...' : `Compartir mi ${periodTitle}`}</span>
                </button>
              </div>
            )}

            {/* Clean Export Signature Footer */}
            <div className="story-export-signature" aria-hidden="true">
              <DoruletLogo size={18} mode="static" />
              <span>Dorulet Wrapped • {periodTitle}</span>
            </div>
            {/* Discreet Editorial Signature Watermark (visible ONLY in exported Full HD PNGs!) */}
            {exporting && activeKind !== 'poster' && activeKind !== 'annual_poster' && (
              <div className="story-export-watermark" aria-hidden="true">
                <DoruletLogo size={15} mode="static" />
                <span>DORULET • {periodTitle.toUpperCase()}</span>
              </div>
            )}
          </div>
        </div>

        {/* Floating Share Current Slide Button on non-poster slides */}
        {activeKind !== 'poster' && activeKind !== 'annual_poster' && (
          <div className="story-share-footer story-ui-chrome">
            <button
              type="button"
              className="story-share-slide-btn"
              disabled={exporting}
              onClick={(e) => {
                e.stopPropagation();
                handleShareCurrentSlide();
              }}
            >
              <Share2 size={14} strokeWidth={1.75} />
              <span>{exporting ? 'Preparando tarjeta...' : 'Compartir esta lámina'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
