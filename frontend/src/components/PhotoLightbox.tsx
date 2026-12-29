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
  Trash2,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import type { Experience } from '../types';
import { formatMoney } from '../utils/locale';
import { parsePhotos } from '../utils/photos';
import { soundEngine } from '../utils/soundEngine';
import { AppIcon } from './AppIcon';
import { DoruletLogo } from './DoruletLogo';

interface PhotoLightboxProps {
  experience: Experience | null;
  initialIndex?: number;
  allExperiences?: Experience[];
  navigationList?: Experience[];
  onSelectExperience?: (exp: Experience) => void;
  onEdit?: (exp: Experience) => void;
  onDelete?: (exp: Experience) => void;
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
  navigationList,
  onSelectExperience,
  onEdit,
  onDelete,
  onClose,
}) => {
  const photos = parsePhotos(experience?.foto);
  const [index, setIndex] = useState(initialIndex);

  // Continuous turn counter (even = Cara A front, odd = Cara B back)
  const [flipTurn, setFlipTurn] = useState(0);
  const [flipBurstKey, setFlipBurstKey] = useState(0);
  const [doruLiftKey, setDoruLiftKey] = useState(0);
  const [sharing, setSharing] = useState(false);

  // Bottom Scrubber Navigation state (Ranking feed deck navigation)
  const [navDir, setNavDir] = useState<'none' | 'next' | 'prev'>('none');
  const [navAnimKey, setNavAnimKey] = useState(0);
  const [doruLandKey, setDoruLandKey] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const lastScrubTickRef = useRef(0);
  const lastScrubIdxRef = useRef(-1);

  // Double-tap zoom (1x <-> 2x) on Cara A photo
  const [photoZoomed, setPhotoZoomed] = useState(false);
  const lastPhotoTapRef = useRef(0);
  const pendingPhotoFlipTimerRef = useRef<number | null>(null);

  // Interactive Swipe-Down-to-Dismiss state
  const [dismissY, setDismissY] = useState(0);
  const [dismissingOut, setDismissingOut] = useState(false);

  const flipped = Math.abs(flipTurn) % 2 === 1;

  // Interactive hover tilt (desktop) + live thumb-following horizontal flip / photo gallery swipe / vertical dismiss
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 30 });
  const [swipeDragX, setSwipeDragX] = useState(0);
  const [photoSlideX, setPhotoSlideX] = useState(0);
  const swipeStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    lastDx: number;
    lastDy: number;
    startedOnPhoto: boolean;
    lockedAxis: 'none' | 'x-flip' | 'x-photo' | 'y-dismiss' | 'y-scroll';
  } | null>(null);
  const suppressClickUntilRef = useRef(0);
  const frontCaptureRef = useRef<HTMLDivElement | null>(null);
  const backScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!experience) {
      setNavDir('none');
      setNavAnimKey(0);
      setDoruLandKey(0);
      setScrubbing(false);
      lastScrubIdxRef.current = -1;
    }
  }, [experience]);

  useEffect(() => {
    setIndex(Math.min(initialIndex, Math.max(0, photos.length - 1)));
    setFlipTurn(0);
    setFlipBurstKey(0);
    setDoruLiftKey(0);
    setSwipeDragX(0);
    setPhotoSlideX(0);
    setDismissY(0);
    setDismissingOut(false);
    setPhotoZoomed(false);
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 30 });
    swipeStateRef.current = null;
  }, [experience?.id, initialIndex, photos.length]);

  useEffect(() => {
    return () => {
      if (pendingPhotoFlipTimerRef.current !== null) {
        window.clearTimeout(pendingPhotoFlipTimerRef.current);
      }
    };
  }, []);

  // Lock background page scroll & overscroll while Lightbox is open (prevents background page scrolling on swipe-down!)
  useEffect(() => {
    if (!experience) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
    };
  }, [experience]);

  // On Cara B (back scroll area), prevent native pull-to-refresh / background scroll when pulling down at scrollTop <= 1
  useEffect(() => {
    const el = backScrollRef.current;
    if (!el || !experience || !flipped) return;
    let startX = 0;
    let startY = 0;
    const onTouchStart = (ev: TouchEvent) => {
      const t = ev.touches[0];
      if (!t) return;
      startX = t.clientX;
      startY = t.clientY;
    };
    const onTouchMove = (ev: TouchEvent) => {
      const t = ev.touches[0];
      if (!t) return;
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (el.scrollTop <= 1 && dy > 6 && Math.abs(dy) > Math.abs(dx)) {
        ev.preventDefault();
      }
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
    };
  }, [experience, flipped]);

  useEffect(() => {
    if (!experience) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (!flipped && e.key === 'ArrowRight' && photos.length > 1) {
        setPhotoZoomed(false);
        setIndex((i) => (i + 1) % photos.length);
      }
      if (!flipped && e.key === 'ArrowLeft' && photos.length > 1) {
        setPhotoZoomed(false);
        setIndex((i) => (i - 1 + photos.length) % photos.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [experience, onClose, photos.length, flipped]);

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

  const navCount = navigationList?.length ?? 0;
  const currentNavIdx =
    experience && navigationList
      ? navigationList.findIndex((e) => e.id === experience.id)
      : -1;
  const hasBottomNavigator = Boolean(
    navigationList && onSelectExperience && navCount > 1 && currentNavIdx >= 0
  );

  const navigateToIndex = (nextIdx: number, fromScrub = false) => {
    if (!navigationList || !onSelectExperience) return;
    const clamped = Math.max(0, Math.min(navigationList.length - 1, nextIdx));
    if (clamped === currentNavIdx) return;
    const target = navigationList[clamped];
    if (!target) return;

    setNavDir(clamped > currentNavIdx ? 'next' : 'prev');
    setNavAnimKey((k) => k + 1);
    setFlipTurn(0);
    setPhotoZoomed(false);

    if (fromScrub) {
      const now = performance.now();
      if (now - lastScrubTickRef.current >= 58) {
        soundEngine.playChipTick();
        lastScrubTickRef.current = now;
      }
    } else if (target.puntaje >= 9.0) {
      soundEngine.playDoruThreshold();
      setDoruLandKey((k) => k + 1);
    } else {
      soundEngine.playChipTick();
    }

    onSelectExperience(target);
  };

  const resolveScrubIndex = (clientX: number): number => {
    const track = scrubTrackRef.current;
    if (!track || navCount <= 1) return currentNavIdx;
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return Math.round(ratio * (navCount - 1));
  };

  const handleScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setScrubbing(true);
    lastScrubIdxRef.current = currentNavIdx;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const idx = resolveScrubIndex(e.clientX);
    if (idx !== currentNavIdx) {
      lastScrubIdxRef.current = idx;
      navigateToIndex(idx, true);
    }
  };

  const handleScrubPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    e.stopPropagation();
    const idx = resolveScrubIndex(e.clientX);
    if (idx !== lastScrubIdxRef.current) {
      lastScrubIdxRef.current = idx;
      navigateToIndex(idx, true);
    }
  };

  const handleScrubPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    e.stopPropagation();
    setScrubbing(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    // Celebrate landing on a Doru when releasing the scrubber!
    const landedIdx = lastScrubIdxRef.current >= 0 ? lastScrubIdxRef.current : currentNavIdx;
    if (navigationList && landedIdx >= 0 && navigationList[landedIdx]?.puntaje >= 9.0) {
      soundEngine.playDoruThreshold();
      setDoruLandKey((k) => k + 1);
    }
  };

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
    experience.compania === 'Solo'
      ? 'Solo'
      : experience.quien_fue
      ? `${experience.compania || 'En Pareja'} • ${experience.quien_fue}`
      : experience.compania || 'En Pareja';

  const budgetText =
    experience.monto != null
      ? `${formatMoney(experience.monto, experience.moneda)}${
          experience.rango_costo ? ` · ${experience.rango_costo}` : ''
        }`
      : experience.rango_costo || '—';

  const completeDismissOut = () => {
    if (dismissingOut) return;
    soundEngine.playTap();
    setDismissingOut(true);
    window.setTimeout(() => {
      onClose();
    }, 220);
  };

  const triggerFlip = (direction: 1 | -1 = 1, forceToFront = false) => {
    let nextTurn = flipTurn;
    if (forceToFront) {
      if (!flipped) return;
      nextTurn = flipTurn > 0 ? flipTurn - 1 : flipTurn + 1;
    } else {
      nextTurn = flipTurn + direction;
    }

    const willBeBack = Math.abs(nextTurn) % 2 === 1;
    setPhotoZoomed(false);
    setFlipTurn(nextTurn);
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 30 });

    if (isDoru) {
      setDoruLiftKey((k) => k + 1);
      if (willBeBack) {
        setFlipBurstKey((k) => k + 1);
        soundEngine.playDoruThreshold();
      } else {
        soundEngine.playTap();
      }
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(willBeBack ? 20 : 10);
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

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dismissingOut) return;
    if ((e.target as HTMLElement)?.closest?.('button')) return;
    const startedOnPhoto = Boolean(
      (e.target as HTMLElement)?.closest?.('.lb-front-photo-wrap')
    );
    swipeStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      lastDx: 0,
      lastDy: 0,
      startedOnPhoto,
      lockedAxis: 'none',
    };
    setSwipeDragX(0);
    setPhotoSlideX(0);
    setDismissY(0);
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = swipeStateRef.current;
    if (st && st.pointerId === e.pointerId) {
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;

      if (st.lockedAxis === 'none' && (Math.abs(dx) > 9 || Math.abs(dy) > 9)) {
        if (Math.abs(dx) > Math.abs(dy) * 1.05 && !photoZoomed) {
          st.lockedAxis =
            st.startedOnPhoto && !flipped && photos.length > 1 ? 'x-photo' : 'x-flip';
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        } else if (dy > 0 && Math.abs(dy) > Math.abs(dx) && !photoZoomed) {
          const backScrollTop = backScrollRef.current?.scrollTop ?? 0;
          if (!flipped || backScrollTop <= 1) {
            st.lockedAxis = 'y-dismiss';
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          } else {
            st.lockedAxis = 'y-scroll';
          }
        } else {
          st.lockedAxis = 'y-scroll';
        }
      }

      if (st.lockedAxis === 'x-photo') {
        st.lastDx = dx;
        setPhotoSlideX(Math.max(-90, Math.min(90, dx * 0.55)));
        return;
      }

      if (st.lockedAxis === 'x-flip') {
        st.lastDx = dx;
        setSwipeDragX(dx);
        return;
      }

      if (st.lockedAxis === 'y-dismiss') {
        const clampedDy = Math.max(0, dy);
        st.lastDy = clampedDy;
        setDismissY(clampedDy);
        return;
      }
    }

    if (e.pointerType === 'mouse' && isDoru && !flipped && !photoZoomed) {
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

  const finishCardSwipe = (e?: React.PointerEvent<HTMLDivElement>) => {
    const st = swipeStateRef.current;
    if (!st) return;
    if (e && st.pointerId !== e.pointerId) return;

    const locked = st.lockedAxis;
    const dx = e ? e.clientX - st.startX : st.lastDx;
    const dy = e ? Math.max(0, e.clientY - st.startY) : st.lastDy;
    const dt = Math.max(1, performance.now() - st.startTime);
    const vy = dy / dt;

    swipeStateRef.current = null;
    setSwipeDragX(0);
    setPhotoSlideX(0);

    if (e) {
      try {
        if (e.currentTarget.hasPointerCapture(st.pointerId)) {
          e.currentTarget.releasePointerCapture(st.pointerId);
        }
      } catch {
        // ignore
      }
    }

    if (locked === 'x-photo') {
      suppressClickUntilRef.current = performance.now() + 260;
      if (Math.abs(dx) > 36 && photos.length > 1) {
        soundEngine.playChipTick();
        setPhotoZoomed(false);
        if (dx < 0) setIndex((i) => (i + 1) % photos.length);
        else setIndex((i) => (i - 1 + photos.length) % photos.length);
      }
      return;
    }

    if (locked === 'x-flip') {
      suppressClickUntilRef.current = performance.now() + 260;
      if (Math.abs(dx) > 38) {
        triggerFlip(dx > 0 ? 1 : -1);
      }
      return;
    }

    if (locked === 'y-dismiss') {
      suppressClickUntilRef.current = performance.now() + 260;
      if (dy > 100 || (dy > 42 && vy > 0.5)) {
        completeDismissOut();
      } else {
        setDismissY(0);
      }
    }
  };

  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest?.('button')) return;
    if (performance.now() < suppressClickUntilRef.current) return;

    // On Cara A photo area: support Double Tap (1x <-> 2x zoom) AND Single Tap (3D flip)
    const clickedPhoto = Boolean((e.target as HTMLElement)?.closest?.('.lb-front-photo-wrap'));
    if (!flipped && clickedPhoto && activePhoto) {
      const now = performance.now();
      if (now - lastPhotoTapRef.current < 260) {
        if (pendingPhotoFlipTimerRef.current !== null) {
          window.clearTimeout(pendingPhotoFlipTimerRef.current);
          pendingPhotoFlipTimerRef.current = null;
        }
        lastPhotoTapRef.current = 0;
        soundEngine.playChipTick();
        setPhotoZoomed((z) => !z);
        return;
      }
      lastPhotoTapRef.current = now;
      if (photoZoomed) {
        // Single tap while zoomed smoothly exits zoom
        soundEngine.playChipTick();
        setPhotoZoomed(false);
        return;
      }
      pendingPhotoFlipTimerRef.current = window.setTimeout(() => {
        pendingPhotoFlipTimerRef.current = null;
        triggerFlip(1);
      }, 220);
      return;
    }

    triggerFlip(flipped ? -1 : 1);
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

  const baseDeg = flipTurn * 180;
  const liveSwipeDeg = Math.max(-80, Math.min(80, swipeDragX * 0.45));
  const innerTransform =
    swipeDragX !== 0
      ? `rotateY(${(baseDeg + liveSwipeDeg).toFixed(2)}deg) scale(${(
          1 + Math.min(0.038, Math.abs(swipeDragX) / 2600)
        ).toFixed(3)})`
      : !flipped && isDoru && (tilt.rx !== 0 || tilt.ry !== 0)
      ? `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${(baseDeg + tilt.ry).toFixed(2)}deg)`
      : `rotateY(${baseDeg}deg)`;

  const backdropAlpha = dismissingOut
    ? 0
    : Math.max(0.2, 0.88 - Math.min(0.68, dismissY / 420));
  const stageScale = Math.max(0.92, 1 - dismissY / 1600);

  return (
    <div
      className={`lightbox-backdrop ${hasBottomNavigator ? 'lightbox-has-nav' : ''}`}
      style={{
        backgroundColor: `rgba(2, 6, 23, ${backdropAlpha.toFixed(2)})`,
        transition: dismissY > 0 ? 'none' : 'background-color 0.22s ease',
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`lightbox-stage ${isDoru ? 'lightbox-stage-doru' : ''} ${
          dismissingOut ? 'gesture-dismiss-out' : ''
        }`}
        style={
          dismissingOut
            ? ({
                '--dismiss-start-y': `${dismissY}px`,
                '--dismiss-start-scale': stageScale.toFixed(3),
              } as React.CSSProperties)
            : dismissY > 0
            ? {
                animation: 'none',
                transition: 'none',
                transform: `translate3d(0, ${dismissY}px, 0) scale(${stageScale.toFixed(3)})`,
              }
            : {
                transition: 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
              }
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* Golden edge flash when scrubber lands on a Doru */}
        {isDoru && doruLandKey > 0 && (
          <span key={`doru-land-${doruLandKey}`} className="lb-doru-land-flash" aria-hidden="true" />
        )}
        {/* Fixed Close Button OUTSIDE the flipping card */}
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

        {/* 3D Perspective Collector Card Wrapper — Swipe Down to Close | Swipe Sideways or Tap to Flip! */}
        <div
          key={navAnimKey > 0 ? `nav-card-${experience.id}-${navAnimKey}` : 'nav-card-init'}
          className={`lb-flip-perspective ${isDoru ? 'lb-is-doru' : 'lb-is-recuerdo'} ${
            flipped ? 'is-flipped' : ''
          } ${swipeDragX !== 0 || dismissY > 0 ? 'is-swiping-3d' : ''} ${
            navAnimKey > 0
              ? navDir === 'next'
                ? 'lb-card-slide-next'
                : 'lb-card-slide-prev'
              : ''
          }`}
          onPointerDown={handleCardPointerDown}
          onPointerMove={handleCardPointerMove}
          onPointerUp={finishCardSwipe}
          onPointerCancel={finishCardSwipe}
          onPointerLeave={() => setTilt({ rx: 0, ry: 0, gx: 50, gy: 30 })}
          onClick={handleCardClick}
        >
          <div
            key={doruLiftKey > 0 ? `lift-${doruLiftKey}` : 'lift-idle'}
            className={`lb-lift-wrapper ${isDoru && doruLiftKey > 0 ? 'lb-doru-lift-anim' : ''}`}
          >
            <div
              className="lb-flip-inner"
              style={{
                transform: innerTransform,
                transition:
                  swipeDragX !== 0
                    ? 'none'
                    : isDoru
                    ? 'transform 0.54s cubic-bezier(0.22, 1, 0.36, 1)'
                    : 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {/* CARA A (FRENTE LIMPIO — object-cover + Double Tap 1x <-> 2x Zoom) */}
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
                    <img
                      src={activePhoto}
                      alt={experience.nombre}
                      className={`lb-front-photo-cover ${photoZoomed ? 'lb-photo-zoomed' : ''}`}
                      style={
                        photoSlideX !== 0 && !photoZoomed
                          ? {
                              transition: 'none',
                              transform: `translate3d(${photoSlideX.toFixed(1)}px, 0, 0)`,
                            }
                          : undefined
                      }
                      draggable={false}
                    />
                  ) : (
                    <div className="lb-front-photo-placeholder">
                      <DoruletLogo size={72} mode="static" />
                    </div>
                  )}

                  <div className="lb-front-vignette" aria-hidden="true" />

                  {photoZoomed && (
                    <span className="lb-zoom-badge tabular">
                      <ZoomIn size={12} strokeWidth={1.75} /> 2x
                    </span>
                  )}

                  {photos.length > 1 && (
                    <>
                      <button
                        type="button"
                        className="lightbox-nav-btn lightbox-nav-prev"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          soundEngine.playTap();
                          setPhotoZoomed(false);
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
                          setPhotoZoomed(false);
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

              {/* CARA B (REVERSO — Detalles completos + Ranking del Mes + Swipe Down to Close) */}
              <div className={`lb-face lb-face-back ${isDoru ? 'lb-card-doru lb-back-doru' : 'lb-card-recuerdo'}`}>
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

                <div ref={backScrollRef} className="lb-back-scroll">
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

                  {experience.comentarios && (
                    <div className={`lb-note-box ${isDoru ? 'lb-note-box-doru' : ''}`}>
                      {isDoru && <span className="lb-note-kicker">POR QUÉ FUE INOLVIDABLE</span>}
                      <p>“{experience.comentarios}”</p>
                    </div>
                  )}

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

                  {photos.length > 1 && (
                    <div className="lb-mini-gallery">
                      <span className="lb-meta-label tabular">Galería ({photos.length} fotos)</span>
                      <div className="lb-mini-strip">
                        {photos.map((src, i) => (
                          <button
                            key={i}
                            type="button"
                            className={`lb-mini-thumb ${i === index ? 'active' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              soundEngine.playTap();
                              setIndex(i);
                              triggerFlip(-1, true);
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
                <div className="lb-back-actions">
                  {onEdit && experience.can_edit !== false && (
                    <button
                      type="button"
                      className="lb-action-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        soundEngine.playTap();
                        onClose();
                        onEdit(experience);
                      }}
                    >
                      <Edit3 size={14} strokeWidth={1.75} />
                      <span>Editar</span>
                    </button>
                  )}

                  {onDelete && experience.can_edit !== false && (
                    <button
                      type="button"
                      className="lb-action-btn lb-action-danger"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClose();
                        onDelete(experience);
                      }}
                      aria-label="Eliminar recuerdo"
                      title="Eliminar"
                    >
                      <Trash2 size={14} strokeWidth={1.75} />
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
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerFlip(-1, true);
                    }}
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

      {/* Floating Bottom Card Navigator / Scrubber (Anchored OUTSIDE the card; glides & fades continuously with swipe-down!) */}
      {hasBottomNavigator && navigationList && (
        <div
          className={`lb-bottom-scrubber ${scrubbing ? 'is-scrubbing' : ''} ${
            dismissingOut ? 'lb-scrubber-dismiss-out' : ''
          }`}
          style={
            dismissingOut
              ? ({
                  '--scrub-start-y': `${Math.round(dismissY * 0.72)}px`,
                  '--scrub-start-scale': Math.max(0.92, 1 - dismissY / 1100).toFixed(3),
                  '--scrub-start-opacity': Math.max(0, 1 - dismissY / 135).toFixed(3),
                } as React.CSSProperties)
              : dismissY > 0
              ? {
                  transition: 'none',
                  transform: `translate3d(0, ${Math.round(dismissY * 0.72)}px, 0) scale(${Math.max(
                    0.92,
                    1 - dismissY / 1100
                  ).toFixed(3)})`,
                  opacity: Math.max(0, 1 - dismissY / 135),
                }
              : {
                  transition:
                    'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease',
                }
          }
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label="Navegar entre cartas"
        >
          <button
            type="button"
            className="lb-scrub-arrow"
            disabled={currentNavIdx <= 0}
            onClick={() => navigateToIndex(currentNavIdx - 1, false)}
            aria-label="Carta anterior"
          >
            <ChevronLeft size={18} strokeWidth={2} />
          </button>

          <div className="lb-scrub-center">
            <div className="lb-scrub-meta tabular">
              <span className="lb-scrub-counter">
                #{currentNavIdx + 1} de {navCount}
              </span>
              {isDoru && <span className="lb-scrub-doru-tag">Doru</span>}
            </div>

            <div
              ref={scrubTrackRef}
              className="lb-scrub-track"
              onPointerDown={handleScrubPointerDown}
              onPointerMove={handleScrubPointerMove}
              onPointerUp={handleScrubPointerEnd}
              onPointerCancel={handleScrubPointerEnd}
              role="slider"
              aria-label="Deslizador de recuerdos"
              aria-valuemin={1}
              aria-valuemax={navCount}
              aria-valuenow={currentNavIdx + 1}
              tabIndex={0}
            >
              <div className="lb-scrub-rail" />
              <div
                className="lb-scrub-fill"
                style={{
                  width: `${(currentNavIdx / Math.max(1, navCount - 1)) * 100}%`,
                }}
              />

              {/* Doru & Recuerdo markers along the track (cleanly capped if huge list) */}
              {navCount <= 28 &&
                navigationList.map((item, idx) => {
                  const pct = (idx / Math.max(1, navCount - 1)) * 100;
                  const itemIsDoru = item.puntaje >= 9.0;
                  const isActive = idx === currentNavIdx;
                  return (
                    <span
                      key={item.id}
                      className={`lb-scrub-marker ${itemIsDoru ? 'is-doru' : ''} ${
                        isActive ? 'is-active' : ''
                      }`}
                      style={{ left: `${pct}%` }}
                    />
                  );
                })}

              <span
                className={`lb-scrub-thumb ${isDoru ? 'is-doru' : ''} ${
                  scrubbing ? 'is-dragging' : ''
                }`}
                style={{
                  left: `${(currentNavIdx / Math.max(1, navCount - 1)) * 100}%`,
                }}
              />
            </div>
          </div>

          <button
            type="button"
            className="lb-scrub-arrow"
            disabled={currentNavIdx >= navCount - 1}
            onClick={() => navigateToIndex(currentNavIdx + 1, false)}
            aria-label="Siguiente carta"
          >
            <ChevronRight size={18} strokeWidth={2} />
          </button>
        </div>
      )}
    </div>
  );
};
