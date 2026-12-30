import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Briefcase,
  Camera,
  ChevronDown,
  Crown,
  Footprints,
  Heart,
  Home,
  Play,
  Plus,
  Settings,
  Smartphone,
  Sparkles,
  Star,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  ApiError,
  api,
  clearAuthSession,
  getActiveSpaceId,
  getAuthToken,
  getCachedPushEndpoint,
  saveActiveSpaceId,
  setCachedPushEndpoint,
} from './api';
import type {
  AnalyticsData,
  AuthSessionResponse,
  Category,
  CurrencyCode,
  Experience,
  ExperiencePayload,
  HealthInfo,
  NotificationItem,
  OrbitInfo,
  ProfileStats,
  UserProfile,
  ZoneOption,
} from './types';
import { AnalyticsView } from './components/AnalyticsView';
import { AuthScreen } from './components/AuthScreen';
import { CircleRitualOverlay, type CircleRitualEvent } from './components/CircleRitualOverlay';
import { CreationFeedback, type CreationFeedbackEvent } from './components/CreationFeedback';
import { DoruDeleteSheet } from './components/DoruDeleteSheet';
import { DoruletLogo } from './components/DoruletLogo';
import { ExperienceModal, hasSavedMemoryDraft } from './components/ExperienceModal';
import { FeedbackSheet } from './components/FeedbackSheet';
import {
  GuidedTourModal,
  hasCompletedTour,
  type GuidedTourTrack,
} from './components/GuidedTourModal';
import { NotificationCenterSheet } from './components/NotificationCenterSheet';
import { OnboardingFlow } from './components/OnboardingFlow';
import { OrbitDuelSheet } from './components/OrbitDuelSheet';
import { OrbitsSelectorSheet, type OrbitsSubView } from './components/OrbitsSelectorSheet';
import { PhotoLightbox } from './components/PhotoLightbox';
import { ProfileSheet } from './components/ProfileSheet';
import { RankingView } from './components/RankingView';
import { SettingsView, type NotifyPrefs } from './components/SettingsView';
import { UserAvatar } from './components/UserAvatar';
import { WishlistIndecisoSheet } from './components/WishlistIndecisoSheet';
import { WrappedView } from './components/WrappedView';
import { useI18n } from './utils/i18n';
import { detectUserRegion, getCurrencyMeta } from './utils/locale';
import {
  clearPendingJoinCode,
  getPendingJoinCode,
  savePendingJoinCode,
} from './utils/pendingJoin';
import { registerDoruletServiceWorker, syncPushSubscriptionIfGranted } from './utils/push';
import { soundEngine } from './utils/soundEngine';
import {
  applyThemeToDocument,
  getSavedThemePreference,
  resolveTheme,
  saveThemePreference,
  type ThemePreference,
} from './utils/theme';

type TabKey = 'ranking' | 'analytics' | 'wrapped' | 'settings';
type SplashStage = 'loading' | 'launching' | 'fading' | 'done';

interface SpecialWrapEvent {
  kind: 'annual' | 'monthly';
  storageKey: string;
  badge: string;
  title: string;
  subtitle: string;
  cta: string;
}

const ES_MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function getTodaySpecialWrap(): SpecialWrapEvent | null {
  const now = new Date();
  const year = now.getFullYear();
  const monthIdx = now.getMonth();
  const day = now.getDate();
  const lastDayOfMonth = new Date(year, monthIdx + 1, 0).getDate();

  if (monthIdx === 11 && day === 31) {
    return {
      kind: 'annual',
      storageKey: `dorulet_seen_wrap_annual_${year}`,
      badge: `31 DE DICIEMBRE • CIERRE ${year}`,
      title: `Tu Dorulet Wrapped Anual ${year} ya está listo`,
      subtitle: 'Revivan sus mejores recuerdos, cartas de fotos, cumbres y logros de todo el año.',
      cta: 'Ver Wrapped Anual',
    };
  }

  if (day === lastDayOfMonth) {
    const ym = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
    const monthName = ES_MONTHS[monthIdx];
    return {
      kind: 'monthly',
      storageKey: `dorulet_seen_wrap_monthly_${ym}`,
      badge: `CIERRE DE ${monthName.toUpperCase()}`,
      title: `Llegó el último día de ${monthName}`,
      subtitle: 'Su Dorulet Wrapped Mensual está listo con sus fotos, podio y medallas del mes.',
      cta: 'Ver Wrapped del Mes',
    };
  }

  return null;
}

const LOADING_TIPS = [
  {
    icon: Sparkles,
    title: 'Abriendo tu Álbum de recuerdos...',
    tip: 'Toca el botón central + para guardar una cita, restaurante o escapada en segundos.',
  },
  {
    icon: Crown,
    title: 'Preparando su podio favorito...',
    tip: 'Los recuerdos calificados de 9.0 a 10.0 destacan en oro y coral como momentos inolvidables.',
  },
  {
    icon: Camera,
    title: 'Alistando su galería privada...',
    tip: 'Sube una foto en cada recuerdo para desbloquear la baraja interactiva de cartas en Wrapped.',
  },
  {
    icon: Footprints,
    title: 'Revisando sus 50 logros...',
    tip: 'Desde rutas de trekking hasta constelaciones en el mapa, cada experiencia suma a su vitrina de medallas.',
  },
  {
    icon: Smartphone,
    title: 'Casi listo, un instante más...',
    tip: 'Agrega Dorulet a la pantalla de inicio de tu celular para abrirla como app en pantalla completa.',
  },
];

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('ranking');
  const [locked, setLocked] = useState(false);
  const [splashStage, setSplashStage] = useState<SplashStage>('loading');
  const [showTips, setShowTips] = useState(false);
  const [tipIndex, setTipIndex] = useState(0);
  const [bootFailed, setBootFailed] = useState(false);
  const [wakingAlbum, setWakingAlbum] = useState(false);
  const [health, setHealth] = useState<HealthInfo | null>(null);

  // Account, Profile & Órbitas (Life360-inspired multi-space) state
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [orbits, setOrbits] = useState<OrbitInfo[]>([]);
  const [activeSpaceId, setActiveSpaceId] = useState<string>(() => getActiveSpaceId());
  const [switchingSpace, setSwitchingSpace] = useState(false);
  const spaceCacheRef = React.useRef<
    Record<
      string,
      {
        categories: Category[];
        analytics: AnalyticsData;
        zones: ZoneOption[];
        allExperiences: Experience[];
        experiences: Experience[];
      }
    >
  >({});
  const spaceLoadSeqRef = React.useRef(0);
  const suppressNextFilterFetchRef = React.useRef(false);
  const [profileStats, setProfileStats] = useState<ProfileStats>({
    total_memories: 0,
    total_dorus: 0,
    orbits_count: 0,
    unlocked_badges: 0,
  });
  const [legacyInfo, setLegacyInfo] = useState({
    hasLegacy: false,
    count: 0,
    pinRequired: false,
  });
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const fromUrl = sp.get('join');
      if (fromUrl) {
        const saved = savePendingJoinCode(fromUrl);
        sp.delete('join');
        const nextQs = sp.toString();
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}`
        );
        return saved;
      }
    } catch {
      // ignore
    }
    return getPendingJoinCode();
  });

  const [orbitsSheetOpen, setOrbitsSheetOpen] = useState(false);
  const [orbitsSheetView, setOrbitsSheetView] = useState<OrbitsSubView>('list');
  const [orbitsManageId, setOrbitsManageId] = useState<string | null>(null);
  const [orbitPillPulseKey, setOrbitPillPulseKey] = useState(0);
  const [profileOpen, setProfileOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [activeTour, setActiveTour] = useState<GuidedTourTrack | null>(null);
  const { lang, t } = useI18n();
  const [ritualEvent, setRitualEvent] = useState<CircleRitualEvent | null>(null);

  const handleRitualComplete = useCallback(() => {
    setRitualEvent(null);
  }, []);

  const [categories, setCategories] = useState<Category[]>([]);
  const [experiences, setExperiences] = useState<Experience[]>([]);
  const [allExperiences, setAllExperiences] = useState<Experience[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [zones, setZones] = useState<ZoneOption[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>('PEN');
  const [themePref, setThemePref] = useState<ThemePreference>(() => getSavedThemePreference());
  const [creationEvent, setCreationEvent] = useState<CreationFeedbackEvent | null>(null);
  const [highlightedExpId, setHighlightedExpId] = useState<string | null>(null);

  // Optimistic Delete + Undo ("Deshacer") State (zero flicker, real DELETE after toast expires)
  const [doruToConfirm, setDoruToConfirm] = useState<Experience | null>(null);
  const [exitingMap, setExitingMap] = useState<Record<string, 'recuerdo' | 'doru'>>({});
  const [hiddenDeletedIds, setHiddenDeletedIds] = useState<Record<string, boolean>>({});
  const [restoredExpId, setRestoredExpId] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<{
    exp: Experience;
    kind: 'recuerdo' | 'doru';
  } | null>(null);
  const pendingDeleteTimerRef = React.useRef<number | null>(null);
  const pendingDeleteExpRef = React.useRef<Experience | null>(null);

  // Filters
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [minScore, setMinScore] = useState(1.0);
  const [selectedReason, setSelectedReason] = useState('Todas');
  const [sortBy, setSortBy] = useState('score_desc');

  // Modal state (with crisp 220ms closing choreography + iOS background depth recession)
  const [modalOpen, setModalOpen] = useState(false);
  const [modalClosing, setModalClosing] = useState(false);
  const [editingExp, setEditingExp] = useState<Experience | null>(null);
  const [modalInitialDate, setModalInitialDate] = useState<string | null>(null);
  const [modalInitialDraft, setModalInitialDraft] = useState<{
    nombre?: string;
    categoriaName?: string;
    direccion?: string;
    lat?: number | null;
    lon?: number | null;
    rango_costo?: string;
    puntaje?: number;
    comentarios?: string;
    compania?: string;
    quien_fue?: string;
  } | null>(null);
  const [wishlistSheet, setWishlistSheet] = useState<{
    open: boolean;
    tab: 'wishlist' | 'indeciso';
  }>({ open: false, tab: 'wishlist' });
  const [duelsSheetOpen, setDuelsSheetOpen] = useState(false);
  const [pendingWishlistDeleteId, setPendingWishlistDeleteId] = useState<string | null>(null);
  const modalCloseTimerRef = React.useRef<number | null>(null);

  const openExperienceModal = useCallback(
    (
      exp: Experience | null,
      presetDate?: string | null,
      draft?: {
        nombre?: string;
        categoriaName?: string;
        direccion?: string;
        lat?: number | null;
        lon?: number | null;
        rango_costo?: string;
        puntaje?: number;
        comentarios?: string;
        compania?: string;
        quien_fue?: string;
      } | null
    ) => {
      if (modalCloseTimerRef.current !== null) {
        window.clearTimeout(modalCloseTimerRef.current);
        modalCloseTimerRef.current = null;
      }
      setEditingExp(exp);
      setModalInitialDate(exp ? null : presetDate ?? null);
      setModalInitialDraft(exp ? null : draft ?? null);
      setModalClosing(false);
      setModalOpen(true);
    },
    []
  );

  const closeExperienceModal = useCallback(() => {
    if (!modalOpen || modalClosing) return;
    setModalClosing(true);
    modalCloseTimerRef.current = window.setTimeout(() => {
      setModalOpen(false);
      setModalClosing(false);
      setEditingExp(null);
      setModalInitialDate(null);
      modalCloseTimerRef.current = null;
    }, 220);
  }, [modalOpen, modalClosing]);

  // Automatic Month-End & Dec-31 Wrapped Celebration
  const [specialWrap, setSpecialWrap] = useState<SpecialWrapEvent | null>(null);
  const [wrappedMode, setWrappedMode] = useState<'monthly' | 'annual'>('monthly');
  const [autoLaunchStory, setAutoLaunchStory] = useState(false);

  // Toast, In-App Real-Time Push Banner (swipe-up dismiss + tap to open Flip Card 3D) & Notification Center
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [notifyPrefs, setNotifyPrefs] = useState<NotifyPrefs>({
    notify_memories: true,
    notify_achievements: true,
    notify_wrapped: true,
  });
  const [notifCenterOpen, setNotifCenterOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [deepLinkLightboxExp, setDeepLinkLightboxExp] = useState<Experience | null>(null);
  const [pendingDeepLink, setPendingDeepLink] = useState<{
    orbit?: string;
    openMemory?: string;
    openWrapped?: 'monthly' | 'annual';
    openDuel?: boolean;
    tab?: TabKey;
    fromPush?: boolean;
    kind?: string;
  } | null>(null);

  const [inAppPush, setInAppPush] = useState<{
    title: string;
    body: string;
    image?: string | null;
    kind: 'doru' | 'recuerdo' | 'achievement' | 'wrapped';
    experienceId?: string | null;
    deepLink?: string;
    score?: number | null;
  } | null>(null);
  const [bannerDragY, setBannerDragY] = useState(0);
  const bannerDragStartRef = React.useRef<{ y: number; time: number } | null>(null);
  const inAppPushTimerRef = React.useRef<number | null>(null);

  // Apply Light/Dark mode automatically following OS preference (or user override)
  useEffect(() => {
    const sync = () => applyThemeToDocument(resolveTheme(themePref));
    sync();
    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    if (!mq) return;
    const onChange = () => {
      if (themePref === 'system') sync();
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [themePref]);

  useEffect(() => {
    const evt = getTodaySpecialWrap();
    if (evt && !localStorage.getItem(evt.storageKey)) {
      setSpecialWrap(evt);
    }
  }, []);

  const notify = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3400);
  }, []);

  // Keep latest filter params in a ref so refreshAll & bootApp NEVER change identity
  // when the user clicks a category chip or types in search (fixes splash replay bug!)
  const filtersRef = React.useRef({
    category_id: selectedCategoryId,
    min_score: minScore,
    razon_especial: selectedReason,
    search: searchQuery,
    sort_by: sortBy,
  });
  filtersRef.current = {
    category_id: selectedCategoryId,
    min_score: minScore,
    razon_especial: selectedReason,
    search: searchQuery,
    sort_by: sortBy,
  };

  const fetchExperiences = useCallback(async () => {
    const reqSpaceId = getActiveSpaceId();
    const f = filtersRef.current;
    const items = await api.listExperiences({
      category_id: f.category_id,
      min_score: f.min_score,
      razon_especial: f.razon_especial,
      search: f.search,
      sort_by: f.sort_by,
    });
    if (getActiveSpaceId() !== reqSpaceId) return;
    setExperiences(items);
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await api.listNotifications();
      setNotifications(res.items || []);
      setUnreadNotifications(res.unread_count || 0);
    } catch {
      // ignore notification fetch failure
    }
  }, []);

  const refreshMe = useCallback(async () => {
    const me = await api.me();
    setCurrentUser(me.user);
    setOrbits(me.orbits || []);
    setProfileStats(me.stats);
    setLegacyInfo({
      hasLegacy: Boolean(me.has_legacy_album),
      count: me.legacy_count || 0,
      pinRequired: Boolean(me.legacy_pin_required),
    });

    const allowed = [me.user.personal_space_id, ...(me.orbits || []).map((o) => o.id)];
    const savedSpace = getActiveSpaceId();
    const resolvedSpace = allowed.includes(savedSpace)
      ? savedSpace
      : me.user.personal_space_id;
    saveActiveSpaceId(resolvedSpace);
    setActiveSpaceId(resolvedSpace);
    return { me, resolvedSpace };
  }, []);

  const refreshAll = useCallback(async () => {
    const reqSeq = ++spaceLoadSeqRef.current;
    const reqSpaceId = getActiveSpaceId();
    const f = filtersRef.current;
    const isDefaultFilters =
      f.category_id === null &&
      f.min_score <= 1 &&
      f.razon_especial === 'Todas' &&
      !f.search.trim() &&
      f.sort_by === 'score_desc';

    try {
      const userRegion = detectUserRegion();
      const [cats, an, zns, st, allItems, filteredOrNull, notifs] = await Promise.all([
        api.listCategories(),
        api.analytics(),
        api.zones(userRegion.countryCode, userRegion.timezone),
        api.getSettings(),
        api.listExperiences(),
        isDefaultFilters
          ? Promise.resolve(null)
          : api.listExperiences({
              category_id: f.category_id,
              min_score: f.min_score,
              razon_especial: f.razon_especial,
              search: f.search,
              sort_by: f.sort_by,
            }),
        api.listNotifications().catch(() => null),
      ]);

      // Ignore stale response if the user already switched to another Órbita
      if (reqSeq !== spaceLoadSeqRef.current || getActiveSpaceId() !== reqSpaceId) {
        return;
      }

      const nextExperiences = filteredOrNull ?? allItems;
      spaceCacheRef.current[reqSpaceId] = {
        categories: cats,
        analytics: an,
        zones: zns,
        allExperiences: allItems,
        experiences: isDefaultFilters ? allItems : nextExperiences,
      };

      setCategories(cats);
      setAnalytics(an);
      setZones(zns);
      setCurrency(st.currency);
      setNotifyPrefs({
        notify_memories: st.notify_memories ?? true,
        notify_achievements: st.notify_achievements ?? true,
        notify_wrapped: st.notify_wrapped ?? true,
      });
      setAllExperiences(allItems);
      setExperiences(nextExperiences);
      if (notifs) {
        setNotifications(notifs.items || []);
        setUnreadNotifications(notifs.unread_count || 0);
      }
      setLocked(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearAuthSession();
        setCurrentUser(null);
        setLocked(true);
      } else {
        throw err;
      }
    }
  }, []);

  const parseDeepLinkUrl = useCallback((rawUrl: string) => {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      const sp = parsed.searchParams;
      const orbit = sp.get('orbit') || sp.get('circle') || undefined;
      const openMemory = sp.get('openMemory') || sp.get('highlight') || undefined;
      const openWrappedRaw = sp.get('openWrapped');
      const openWrapped: 'monthly' | 'annual' | undefined =
        openWrappedRaw === 'annual'
          ? 'annual'
          : openWrappedRaw === 'monthly'
          ? 'monthly'
          : undefined;
      const tabRaw = sp.get('tab');
      const tab: TabKey | undefined =
        tabRaw === 'analytics' || tabRaw === 'wrapped' || tabRaw === 'ranking' || tabRaw === 'settings'
          ? tabRaw
          : undefined;
      const openDuel = sp.get('openDuel') === '1';
      const fromPush = sp.get('fromPush') === '1';
      const kind = sp.get('kind') || undefined;
      if (orbit || openMemory || openWrapped || openDuel || tab) {
        return { orbit, openMemory, openWrapped, openDuel, tab, fromPush, kind };
      }
    } catch {
      // ignore invalid URL
    }
    return null;
  }, []);

  // Register Service Worker & capture Deep-Links (Cold-Start URL + Warm Service Worker postMessage)
  useEffect(() => {
    registerDoruletServiceWorker();

    const initialLink = parseDeepLinkUrl(window.location.href);
    if (initialLink) {
      setPendingDeepLink(initialLink);
      window.history.replaceState({}, '', window.location.pathname);
    }

    const onSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data) return;

      if (data.type === 'DORULET_DEEP_LINK' || data.type === 'DORULET_OPEN_EXPERIENCE') {
        const parsed = data.url ? parseDeepLinkUrl(String(data.url)) : null;
        if (parsed) {
          setPendingDeepLink({ ...parsed, fromPush: true, kind: data.kind || parsed.kind });
        } else if (data.experienceId) {
          setPendingDeepLink({
            openMemory: String(data.experienceId),
            fromPush: true,
            kind: data.kind || 'recuerdo',
          });
        }
        refreshAll().catch(() => {});
        return;
      }

      if (data.type === 'DORULET_PUSH_IN_APP' && data.payload) {
        const p = data.payload;
        const kind: 'doru' | 'recuerdo' | 'achievement' | 'wrapped' =
          p.type === 'doru' || p.type === 'achievement' || p.type === 'wrapped'
            ? p.type
            : 'recuerdo';

        // Play Dorulet Web Audio sound in real time while the app is open!
        if (kind === 'doru' || kind === 'achievement' || kind === 'wrapped') {
          soundEngine.playSaveDoru();
        } else {
          soundEngine.playSaveRecuerdo();
        }

        setBannerDragY(0);
        setInAppPush({
          title: p.title || (kind === 'doru' ? '¡Nuevo Doru!' : 'Nuevo recuerdo en Dorulet'),
          body: p.body || 'Se guardó un nuevo momento en tu Álbum.',
          image: p.image || null,
          kind,
          experienceId: p.experienceId || null,
          deepLink: p.deepLink || '/',
          score: typeof p.score === 'number' ? p.score : null,
        });

        if (inAppPushTimerRef.current !== null) {
          window.clearTimeout(inAppPushTimerRef.current);
        }
        inAppPushTimerRef.current = window.setTimeout(() => {
          setInAppPush(null);
          inAppPushTimerRef.current = null;
        }, 6200);

        refreshMe().catch(() => {});
        refreshAll().catch(() => {});
      }
    };
    navigator.serviceWorker?.addEventListener?.('message', onSwMessage);
    return () => {
      navigator.serviceWorker?.removeEventListener?.('message', onSwMessage);
    };
  }, [parseDeepLinkUrl, refreshAll, refreshMe]);

  // Execute queued Deep-Link cleanly ONLY once splash finished, authenticated & active Orbit matches!
  useEffect(() => {
    if (!pendingDeepLink || splashStage !== 'done' || locked || !currentUser || !currentUser.onboarding_done) {
      return;
    }

    // If deep-link targets a specific Orbit (?orbit=<space_id> or ?circle=<space_id>), switch cleanly first!
    if (pendingDeepLink.orbit && pendingDeepLink.orbit !== activeSpaceId) {
      const allowed = [currentUser.personal_space_id, ...orbits.map((o) => o.id)];
      if (allowed.includes(pendingDeepLink.orbit)) {
        const nextSpace = pendingDeepLink.orbit;
        saveActiveSpaceId(nextSpace);
        setActiveSpaceId(nextSpace);
        setSelectedCategoryId(null);
        setOrbitPillPulseKey((k) => k + 1);
        setPendingDeepLink((prev) => (prev ? { ...prev, orbit: undefined } : null));
        refreshAll().catch(() => {});
        return;
      }
    }

    if (pendingDeepLink.openDuel) {
      setActiveTab('ranking');
      setDuelsSheetOpen(true);
      setPendingDeepLink(null);
      window.history.replaceState({}, '', '/');
      return;
    }

    if (pendingDeepLink.openWrapped) {
      setWrappedMode(pendingDeepLink.openWrapped);
      setAutoLaunchStory(true);
      setActiveTab('wrapped');
      if (pendingDeepLink.fromPush) soundEngine.playWrappedReveal();
      setPendingDeepLink(null);
      return;
    }

    if (pendingDeepLink.openMemory) {
      const target = allExperiences.find((e) => e.id === pendingDeepLink.openMemory);
      if (target) {
        setActiveTab('ranking');
        setHighlightedExpId(target.id);
        setDeepLinkLightboxExp(target);
        if (pendingDeepLink.fromPush) {
          if (target.puntaje >= 9.0) soundEngine.playSaveDoru();
          else soundEngine.playSaveRecuerdo();
        }
        window.setTimeout(() => {
          setHighlightedExpId((prev) => (prev === target.id ? null : prev));
        }, 3200);
        setPendingDeepLink(null);
      } else if (allExperiences.length > 0 && !pendingDeepLink.orbit) {
        setPendingDeepLink(null);
      }
      return;
    }

    if (pendingDeepLink.tab) {
      setActiveTab(pendingDeepLink.tab);
      if (pendingDeepLink.fromPush) soundEngine.playTap();
      setPendingDeepLink(null);
    } else if (pendingDeepLink.orbit) {
      setPendingDeepLink(null);
    }
  }, [
    pendingDeepLink,
    splashStage,
    locked,
    currentUser,
    activeSpaceId,
    orbits,
    allExperiences,
    refreshAll,
  ]);

  // If user is authenticated & completed onboarding and has a persisted 24h ?join=CODE magic link,
  // auto-open Mis Órbitas right on the Join Preview screen for 1-tap joining!
  useEffect(() => {
    if (
      pendingJoinCode &&
      !locked &&
      currentUser &&
      currentUser.onboarding_done &&
      splashStage === 'done' &&
      !orbitsSheetOpen
    ) {
      setOrbitsSheetView('join');
      setOrbitsSheetOpen(true);
    }
  }, [pendingJoinCode, locked, currentUser, splashStage, orbitsSheetOpen]);

  // Rotate warm Dorulet tips if loading takes more than 1.6s
  useEffect(() => {
    if (splashStage !== 'loading') return;
    const revealTimer = window.setTimeout(() => setShowTips(true), 1600);
    const interval = window.setInterval(() => {
      setTipIndex((prev) => (prev + 1) % LOADING_TIPS.length);
    }, 3400);
    return () => {
      window.clearTimeout(revealTimer);
      window.clearInterval(interval);
    };
  }, [splashStage]);

  const finishWithTwitterLaunch = useCallback((startedAt: number) => {
    // 1. Let the spinning/splitting Dorulet star play cleanly (min 1.2s)
    const elapsed = performance.now() - startedAt;
    const remaining = Math.max(0, 1200 - elapsed);

    window.setTimeout(() => {
      setShowTips(false);
      // 2. Start Twitter/X iOS anticipation squeeze + massive 30x zoom burst
      //    Keep splash background SOLID during the squeeze so the zoom pops!
      setSplashStage('launching');

      // 3. Midway through the zoom burst (450ms), fade splash away to reveal the app
      window.setTimeout(() => {
        setSplashStage('fading');
      }, 450);

      // 4. Unmount overlay cleanly once animation completes (880ms)
      window.setTimeout(() => {
        setSplashStage('done');
      }, 880);
    }, remaining);
  }, []);

  const bootApp = useCallback(async () => {
    const startedAt = performance.now();
    setSplashStage('loading');
    setShowTips(false);
    setBootFailed(false);
    setWakingAlbum(false);
    // Progressive backoff (~55s total) to gracefully survive Azure SQL Serverless AutoPause wake-up (40613)
    const backoffDelays = [2500, 4000, 6000, 8000, 10000, 12000, 13000];
    const maxAttempts = backoffDelays.length + 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        if (attempt >= 2) {
          setWakingAlbum(true);
        }
        const h = await api.health(attempt >= 2);
        setHealth(h);
        if (!getAuthToken()) {
          setLocked(true);
          setWakingAlbum(false);
          finishWithTwitterLaunch(startedAt);
          return;
        }
        await refreshMe();
        await refreshAll();
        syncPushSubscriptionIfGranted().catch(() => {});
        setWakingAlbum(false);
        finishWithTwitterLaunch(startedAt);
        return;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          clearAuthSession();
          setCurrentUser(null);
          setLocked(true);
          setWakingAlbum(false);
          finishWithTwitterLaunch(startedAt);
          return;
        }
        if (attempt < maxAttempts) {
          setWakingAlbum(true);
          await new Promise((r) => window.setTimeout(r, backoffDelays[attempt - 1]));
        }
      }
    }

    setWakingAlbum(false);
    setBootFailed(true);
    setSplashStage('done');
  }, [refreshMe, refreshAll, finishWithTwitterLaunch]);

  useEffect(() => {
    bootApp();
  }, [bootApp]);

  // Auto-restore unsaved Nuevo Recuerdo draft if Android reloaded the PWA during camera capture!
  const restoredDraftOnceRef = React.useRef(false);
  useEffect(() => {
    if (
      restoredDraftOnceRef.current ||
      splashStage !== 'done' ||
      locked ||
      !currentUser ||
      !currentUser.onboarding_done
    ) {
      return;
    }
    if (hasSavedMemoryDraft()) {
      restoredDraftOnceRef.current = true;
      openExperienceModal(null);
      notify('Recuperamos tu borrador automáticamente.');
    }
  }, [splashStage, locked, currentUser, openExperienceModal, notify]);

  // Auto-launch first-time Guided Tour (once for Mi Álbum, once when entering first shared Órbita)
  useEffect(() => {
    if (
      splashStage !== 'done' ||
      locked ||
      !currentUser ||
      !currentUser.onboarding_done ||
      modalOpen ||
      orbitsSheetOpen ||
      profileOpen ||
      feedbackOpen ||
      duelsSheetOpen ||
      wishlistSheet.open ||
      ritualEvent !== null ||
      activeTour !== null
    ) {
      return;
    }

    const inSharedOrbit = activeSpaceId.startsWith('orbit_');
    if (inSharedOrbit && !hasCompletedTour('orbit')) {
      const tmr = window.setTimeout(() => setActiveTour('orbit'), 650);
      return () => window.clearTimeout(tmr);
    }
    if (!inSharedOrbit && !hasCompletedTour('album')) {
      const tmr = window.setTimeout(() => setActiveTour('album'), 650);
      return () => window.clearTimeout(tmr);
    }
  }, [
    splashStage,
    locked,
    currentUser,
    activeSpaceId,
    modalOpen,
    orbitsSheetOpen,
    profileOpen,
    feedbackOpen,
    duelsSheetOpen,
    wishlistSheet.open,
    ritualEvent,
    activeTour,
  ]);

  // Refetch ONLY experiences silently when filters/category change (never triggers splash!)
  useEffect(() => {
    if (splashStage !== 'done' || locked || bootFailed || switchingSpace) return;
    if (suppressNextFilterFetchRef.current) {
      suppressNextFilterFetchRef.current = false;
      return;
    }
    const debounce = window.setTimeout(() => {
      fetchExperiences().catch((err) => {
        if (err instanceof ApiError && err.status === 401) setLocked(true);
      });
    }, 120);
    return () => window.clearTimeout(debounce);
  }, [
    splashStage,
    locked,
    bootFailed,
    switchingSpace,
    selectedCategoryId,
    minScore,
    selectedReason,
    searchQuery,
    sortBy,
    fetchExperiences,
  ]);

  const handleSaveExperience = async (payload: ExperiencePayload, editingId?: string) => {
    const isDoru = payload.puntaje >= 9.0;
    const catName =
      categories.find((c) => c.id === payload.category_id)?.name || 'Álbum';

    if (editingId) {
      await api.updateExperience(editingId, payload);
      notify(
        isDoru
          ? `Doru "${payload.nombre}" actualizado.`
          : `Recuerdo "${payload.nombre}" actualizado.`
      );
      await refreshAll();
    } else {
      const created = await api.createExperience(payload);
      if (pendingWishlistDeleteId) {
        api.deleteWishlist(pendingWishlistDeleteId).catch(() => {});
        setPendingWishlistDeleteId(null);
      }
      await refreshAll();
      setCreationEvent({
        id: Date.now(),
        kind: isDoru ? 'doru' : 'recuerdo',
        title: payload.nombre,
        categoryName: catName,
        score: payload.puntaje,
      });
      setHighlightedExpId(created.id);
      window.setTimeout(() => {
        setHighlightedExpId((prev) => (prev === created.id ? null : prev));
      }, isDoru ? 2600 : 1800);
    }
  };

  const handleChangeNotifyPrefs = async (patch: Partial<NotifyPrefs>) => {
    const optimistic = { ...notifyPrefs, ...patch };
    setNotifyPrefs(optimistic);
    try {
      const updated = await api.updateSettings(patch);
      setNotifyPrefs({
        notify_memories: updated.notify_memories ?? optimistic.notify_memories,
        notify_achievements: updated.notify_achievements ?? optimistic.notify_achievements,
        notify_wrapped: updated.notify_wrapped ?? optimistic.notify_wrapped,
      });
    } catch {
      notify('No se pudo guardar la preferencia de notificaciones.', 'error');
    }
  };

  const handleOpenNotificationItem = (item: NotificationItem) => {
    setNotifCenterOpen(false);
    if (!item.is_read) {
      api
        .markNotificationRead(item.id)
        .then((res) => {
          setUnreadNotifications(res.unread_count);
          setNotifications((prev) =>
            prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
          );
        })
        .catch(() => {});
    }
    const parsed = parseDeepLinkUrl(item.deep_link || '/');
    if (parsed) {
      setPendingDeepLink({ ...parsed, fromPush: false });
    } else if (item.experience_id) {
      setPendingDeepLink({ openMemory: item.experience_id, fromPush: false });
    }
  };

  const handleMarkAllNotificationsRead = () => {
    setUnreadNotifications(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    api.markAllNotificationsRead().catch(() => {});
  };

  const handleDeleteNotification = (item: NotificationItem) => {
    setNotifications((prev) => prev.filter((n) => n.id !== item.id));
    if (!item.is_read) {
      setUnreadNotifications((u) => Math.max(0, u - 1));
    }
    api
      .deleteNotification(item.id)
      .then((res) => setUnreadNotifications(res.unread_count))
      .catch(() => refreshNotifications());
  };

  const handleClearAllNotifications = () => {
    setNotifications([]);
    setUnreadNotifications(0);
    api.clearAllNotifications().catch(() => refreshNotifications());
  };

  const handleChangeTheme = (next: ThemePreference) => {
    const resolved = resolveTheme(next);
    soundEngine.playSwitch(resolved === 'dark');

    // Smooth 250ms root transition when switching Light <-> Dark (zero harsh flash)
    document.documentElement.classList.add('theme-transitioning');
    setThemePref(next);
    saveThemePreference(next);
    applyThemeToDocument(resolved);
    window.setTimeout(() => {
      document.documentElement.classList.remove('theme-transitioning');
    }, 280);

    const labels: Record<ThemePreference, string> = {
      system: 'Tema automático según tu dispositivo',
      light: 'Modo claro activado',
      dark: 'Modo oscuro activado',
    };
    notify(labels[next]);
  };

  const commitPendingDeleteNow = useCallback(async () => {
    if (pendingDeleteTimerRef.current !== null) {
      window.clearTimeout(pendingDeleteTimerRef.current);
      pendingDeleteTimerRef.current = null;
    }
    const target = pendingDeleteExpRef.current;
    pendingDeleteExpRef.current = null;
    if (!target) return;

    try {
      await api.deleteExperience(target.id);
      await refreshAll();
    } catch (err) {
      // If deletion failed on server, restore it visibly and notify
      setHiddenDeletedIds((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
      notify(err instanceof Error ? err.message : 'No se pudo eliminar', 'error');
    } finally {
      setHiddenDeletedIds((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
    }
  }, [notify, refreshAll]);

  // Flush any pending delete if the user closes the tab before Undo expires
  useEffect(() => {
    const onUnload = () => {
      if (pendingDeleteExpRef.current) {
        api.deleteExperience(pendingDeleteExpRef.current.id).catch(() => {});
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  const executeAnimatedDelete = useCallback(
    (exp: Experience) => {
      // If another item was waiting in Undo, commit it first cleanly
      if (pendingDeleteExpRef.current && pendingDeleteExpRef.current.id !== exp.id) {
        commitPendingDeleteNow();
      }

      const kind: 'recuerdo' | 'doru' = exp.puntaje >= 9.0 ? 'doru' : 'recuerdo';
      const preDelay = kind === 'doru' ? 110 : 0;
      const animDuration = kind === 'doru' ? 680 : 340;
      const undoDuration = kind === 'doru' ? 5000 : 3500;

      // Bring the target card cleanly into viewport if it was partially scrolled out
      const cardNode = document.querySelector(`[data-exp-id="${exp.id}"]`);
      if (cardNode instanceof HTMLElement) {
        cardNode.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }

      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(kind === 'doru' ? 12 : 10);
        }
      } catch {
        // ignore
      }

      // 1. Trigger exit choreography (after a brief 110ms beat for Doru so the bottom sheet clears first)
      window.setTimeout(() => {
        if (kind === 'doru') {
          soundEngine.playDeleteDoru();
        } else {
          soundEngine.playDeleteRecuerdo();
        }
        setExitingMap((prev) => ({ ...prev, [exp.id]: kind }));

        // 2. Once exit animation completes, hide optimistically & show Undo toast
        window.setTimeout(() => {
          setExitingMap((prev) => {
            const next = { ...prev };
            delete next[exp.id];
            return next;
          });
          setHiddenDeletedIds((prev) => ({ ...prev, [exp.id]: true }));
          pendingDeleteExpRef.current = exp;
          setUndoToast({ exp, kind });

          pendingDeleteTimerRef.current = window.setTimeout(() => {
            setUndoToast(null);
            commitPendingDeleteNow();
          }, undoDuration);
        }, animDuration);
      }, preDelay);
    },
    [commitPendingDeleteNow]
  );

  const handleRequestDeleteExperience = useCallback(
    (exp: Experience) => {
      if (exp.puntaje >= 9.0) {
        // Doru requires intentional friction via compact bottom sheet
        setDoruToConfirm(exp);
      } else {
        // Regular Recuerdo deletes directly (safety is in the 3.5s Undo toast)
        executeAnimatedDelete(exp);
      }
    },
    [executeAnimatedDelete]
  );

  const handleUndoDelete = useCallback(() => {
    if (pendingDeleteTimerRef.current !== null) {
      window.clearTimeout(pendingDeleteTimerRef.current);
      pendingDeleteTimerRef.current = null;
    }
    const target = pendingDeleteExpRef.current;
    pendingDeleteExpRef.current = null;
    setUndoToast(null);

    if (target) {
      setHiddenDeletedIds((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
      setRestoredExpId(target.id);
      window.setTimeout(() => {
        setRestoredExpId((prev) => (prev === target.id ? null : prev));
      }, 950);
    }
  }, []);

  const openOrbitsSheet = useCallback(
    (view: OrbitsSubView = 'list', manageOrbitId: string | null = null) => {
      setOrbitsSheetView(view);
      setOrbitsManageId(manageOrbitId);
      setOrbitsSheetOpen(true);
      refreshMe().catch(() => {});
    },
    [refreshMe]
  );

  const handleSelectSpace = useCallback(
    async (nextSpaceId: string, silentSound = false) => {
      if (!nextSpaceId || nextSpaceId === activeSpaceId) return;
      saveActiveSpaceId(nextSpaceId);
      setActiveSpaceId(nextSpaceId);

      // Reset filters synchronously in ref & state without triggering a duplicate filter fetch
      const hadActiveFilters =
        selectedCategoryId !== null ||
        searchQuery !== '' ||
        minScore !== 1.0 ||
        selectedReason !== 'Todas' ||
        sortBy !== 'score_desc';
      if (hadActiveFilters) {
        suppressNextFilterFetchRef.current = true;
      }
      filtersRef.current = {
        category_id: null,
        min_score: 1.0,
        razon_especial: 'Todas',
        search: '',
        sort_by: 'score_desc',
      };
      setSelectedCategoryId(null);
      setSearchQuery('');
      setMinScore(1.0);
      setSelectedReason('Todas');
      setSortBy('score_desc');
      setOrbitPillPulseKey((k) => k + 1);
      if (!silentSound) {
        soundEngine.playCircleSwitch();
      }

      const cached = spaceCacheRef.current[nextSpaceId];
      if (cached) {
        // Instant 0ms switch from per-space cache, then revalidate silently in background
        setCategories(cached.categories);
        setAnalytics(cached.analytics);
        setZones(cached.zones);
        setAllExperiences(cached.allExperiences);
        setExperiences(cached.experiences);
        setSwitchingSpace(false);
        refreshAll().catch(() => {});
        return;
      }

      // Cold switch: clear previous Órbita stats immediately & show Dorulet loading state
      setAnalytics(null);
      setExperiences([]);
      setAllExperiences([]);
      setCategories([]);
      setZones([]);
      setSwitchingSpace(true);
      try {
        await refreshAll();
      } catch {
        // handled inside refreshAll
      } finally {
        if (getActiveSpaceId() === nextSpaceId) {
          setSwitchingSpace(false);
        }
      }
    },
    [
      activeSpaceId,
      minScore,
      refreshAll,
      searchQuery,
      selectedCategoryId,
      selectedReason,
      sortBy,
    ]
  );

  const handleAuthenticated = useCallback(
    async (session: AuthSessionResponse, _isNewAccount: boolean) => {
      setCurrentUser(session.user);
      setOrbits(session.orbits || []);
      setLegacyInfo({
        hasLegacy: Boolean(session.has_legacy_album),
        count: session.legacy_count || 0,
        pinRequired: Boolean(session.legacy_pin_required),
      });
      const defaultSpace = session.user.personal_space_id;
      saveActiveSpaceId(defaultSpace);
      setActiveSpaceId(defaultSpace);
      setLocked(false);

      const startedAt = performance.now();
      setSplashStage('loading');
      try {
        await Promise.all([refreshMe(), refreshAll()]);
        syncPushSubscriptionIfGranted().catch(() => {});
      } finally {
        finishWithTwitterLaunch(startedAt);
      }
    },
    [refreshMe, refreshAll, finishWithTwitterLaunch]
  );

  const handleLogout = useCallback(() => {
    const cachedEp = getCachedPushEndpoint();
    if (cachedEp) {
      api.unsubscribePush(cachedEp).catch(() => {});
      setCachedPushEndpoint('');
    }
    clearAuthSession();
    spaceCacheRef.current = {};
    setSwitchingSpace(false);
    setProfileOpen(false);
    setOrbitsSheetOpen(false);
    setCurrentUser(null);
    setOrbits([]);
    setExperiences([]);
    setAllExperiences([]);
    setAnalytics(null);
    setNotifications([]);
    setUnreadNotifications(0);
    setLocked(true);
    notify('Sesión cerrada.');
  }, [notify]);

  const handleOrbitCreated = useCallback(
    (orbit: OrbitInfo) => {
      setOrbits((prev) => [...prev.filter((o) => o.id !== orbit.id), orbit]);
      setRitualEvent({
        id: Date.now(),
        mode: 'create',
        variant: orbit.orbit_type === 'pareja' ? 'pareja' : 'grupal',
        title: `Órbita ${orbit.name} creada`,
        subtitle: `Código ${orbit.invite_code_formatted} listo para compartir`,
      });
      refreshMe().catch(() => {});
    },
    [refreshMe]
  );

  const handleOrbitJoined = useCallback(
    async (orbit: OrbitInfo, alreadyMember: boolean) => {
      clearPendingJoinCode();
      setPendingJoinCode(null);
      setOrbits((prev) => [...prev.filter((o) => o.id !== orbit.id), orbit]);
      if (alreadyMember) {
        notify(`Cambiaste a tu Órbita ${orbit.name}.`);
      } else {
        setRitualEvent({
          id: Date.now(),
          mode: 'create',
          variant: orbit.orbit_type === 'pareja' ? 'pareja' : 'grupal',
          title: `Te uniste a ${orbit.name}`,
          subtitle: `${orbit.member_count} integrantes en órbita`,
        });
      }
      saveActiveSpaceId(orbit.id);
      setActiveSpaceId(orbit.id);
      setSelectedCategoryId(null);
      setAnalytics(null);
      setExperiences([]);
      setAllExperiences([]);
      setSwitchingSpace(true);
      setOrbitPillPulseKey((k) => k + 1);
      try {
        await Promise.all([refreshMe().catch(() => {}), refreshAll().catch(() => {})]);
      } finally {
        if (getActiveSpaceId() === orbit.id) {
          setSwitchingSpace(false);
        }
      }
    },
    [notify, refreshMe, refreshAll]
  );

  const handleOrbitUpdated = useCallback((updated: OrbitInfo) => {
    setOrbits((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    notify(`Órbita "${updated.name}" actualizada.`);
  }, [notify]);

  const handleOrbitLeftOrDeleted = useCallback(
    async (orbit: OrbitInfo, kind: 'leave' | 'delete', backedUp: number) => {
      setOrbits((prev) => prev.filter((o) => o.id !== orbit.id));
      setRitualEvent({
        id: Date.now(),
        mode: 'dissolve',
        variant: orbit.orbit_type === 'pareja' ? 'pareja' : 'grupal',
        title:
          kind === 'leave'
            ? `Saliste de ${orbit.name}`
            : `Órbita ${orbit.name} eliminada`,
        subtitle:
          backedUp > 0
            ? `${backedUp} ${backedUp === 1 ? 'recuerdo propio respaldado' : 'recuerdos propios respaldados'} en Mi Álbum`
            : 'Volviendo a tu Mi Álbum privado',
      });

      delete spaceCacheRef.current[orbit.id];
      if (currentUser) {
        delete spaceCacheRef.current[currentUser.personal_space_id];
        saveActiveSpaceId(currentUser.personal_space_id);
        setActiveSpaceId(currentUser.personal_space_id);
        setSelectedCategoryId(null);
        setAnalytics(null);
        setExperiences([]);
        setAllExperiences([]);
        setSwitchingSpace(true);
        setOrbitPillPulseKey((k) => k + 1);
      }
      try {
        await Promise.all([refreshMe().catch(() => {}), refreshAll().catch(() => {})]);
      } finally {
        setSwitchingSpace(false);
      }
    },
    [currentUser, refreshMe, refreshAll]
  );

  const handleLegacyClaimed = useCallback(
    async (orbit: OrbitInfo, migratedCount: number) => {
      setLegacyInfo({ hasLegacy: false, count: 0, pinRequired: false });
      setOrbits((prev) => [...prev.filter((o) => o.id !== orbit.id), orbit]);
      setRitualEvent({
        id: Date.now(),
        mode: 'create',
        variant: 'pareja',
        title: `${migratedCount} recuerdos importados`,
        subtitle: `Órbita ${orbit.name} lista (${orbit.invite_code_formatted})`,
      });
      saveActiveSpaceId(orbit.id);
      setActiveSpaceId(orbit.id);
      setOrbitPillPulseKey((k) => k + 1);
      await Promise.all([refreshMe().catch(() => {}), refreshAll().catch(() => {})]);
    },
    [refreshMe, refreshAll]
  );

  const handleQuickCreateCategory = async (name: string): Promise<Category | null> => {
    try {
      const created = await api.createCategory(name, 'sparkles');
      await refreshAll();
      notify(`Categoría "${created.name}" creada.`);
      return created;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al crear categoría', 'error');
      return null;
    }
  };

  const handleChangeCurrency = async (next: CurrencyCode) => {
    try {
      const saved = await api.updateSettings(next);
      setCurrency(saved.currency);
      const meta = getCurrencyMeta(saved.currency);
      notify(
        lang === 'en'
          ? `Currency saved: ${meta.labelEn} (${meta.symbol})`
          : `Moneda guardada: ${meta.labelEs} (${meta.symbol})`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo guardar la moneda', 'error');
    }
  };

  if (bootFailed) {
    return (
      <div className="boot-screen">
        <div className="boot-card">
          <div className="empty-mark">
            <DoruletLogo size={64} mode="static" />
          </div>
          <h1>Dorulet está despertando</h1>
          <p className="boot-subtitle">
            Tardó un poquito más de lo normal en abrir tu Álbum. Toca el botón para intentarlo otra vez.
          </p>
          <button type="button" className="btn-gold full-width mt-12" onClick={bootApp}>
            Volver a intentar
          </button>
        </div>
      </div>
    );
  }

  const visibleExperiences = React.useMemo(
    () => experiences.filter((e) => !hiddenDeletedIds[e.id]),
    [experiences, hiddenDeletedIds]
  );

  const hiddenCount = experiences.length - visibleExperiences.length;
  const hiddenDorusCount = experiences.filter(
    (e) => hiddenDeletedIds[e.id] && e.puntaje >= 9.0
  ).length;

  const currentTip = LOADING_TIPS[tipIndex];
  const TipIcon = currentTip.icon;
  const totalMemories = Math.max(0, (analytics?.summary.total ?? 0) - hiddenCount);
  const totalDorus = Math.max(0, (analytics?.summary.dorus_count ?? 0) - hiddenDorusCount);
  const currentAvgScore = analytics?.summary.avg_score ?? 0;

  // Header counter & average pill micro-pulse + one-shot bell swing when new notifications arrive
  const [headerPulseKey, setHeaderPulseKey] = useState(0);
  const [bellSwingKey, setBellSwingKey] = useState(0);
  const prevMetricsRef = React.useRef<string | null>(null);
  const prevUnreadRef = React.useRef<number>(0);
  useEffect(() => {
    const sig = `${totalMemories}|${totalDorus}|${currentAvgScore.toFixed(1)}`;
    if (prevMetricsRef.current !== null && prevMetricsRef.current !== sig) {
      setHeaderPulseKey((k) => k + 1);
    }
    prevMetricsRef.current = sig;
  }, [totalMemories, totalDorus, currentAvgScore]);
  useEffect(() => {
    if (unreadNotifications > prevUnreadRef.current) {
      setBellSwingKey((k) => k + 1);
    }
    prevUnreadRef.current = unreadNotifications;
  }, [unreadNotifications]);
  const adjustedSummary = React.useMemo(() => {
    if (!analytics?.summary) return null;
    if (hiddenCount === 0) return analytics.summary;
    return {
      ...analytics.summary,
      total: totalMemories,
      dorus_count: totalDorus,
    };
  }, [analytics?.summary, hiddenCount, totalMemories, totalDorus]);
  const isSplashLaunching = splashStage === 'launching' || splashStage === 'fading';
  const isAppVisible = splashStage === 'fading' || splashStage === 'done';

  const activeOrbit = React.useMemo(
    () => orbits.find((o) => o.id === activeSpaceId) || null,
    [orbits, activeSpaceId]
  );
  const activeSpaceName = activeOrbit ? activeOrbit.name : 'Mi Álbum';
  const isSharedOrbit = Boolean(activeOrbit);

  const renderOrbitTypeIcon = (orbit: OrbitInfo | null) => {
    if (!orbit) return <DoruletLogo size={14} mode="static" />;
    if (orbit.orbit_type === 'pareja') return <Heart size={13} strokeWidth={2.1} className="coral-icon" />;
    if (orbit.orbit_type === 'amigos') return <Users size={13} strokeWidth={2.1} className="accent-icon" />;
    if (orbit.orbit_type === 'familia') return <Home size={13} strokeWidth={2.1} className="indigo-icon" />;
    if (orbit.orbit_type === 'trabajo') return <Briefcase size={13} strokeWidth={2.1} style={{ color: '#38BDF8' }} />;
    return <Sparkles size={13} strokeWidth={2.1} className="accent-icon" />;
  };

  return (
    <>
      {/* Splash Screen Overlay (Loop with splitting rays -> Authentic Twitter/X iOS Zoom Launch) */}
      {splashStage !== 'done' && (
        <div
          className={`splash-overlay ${splashStage === 'fading' ? 'splash-fading' : ''}`}
          aria-live="polite"
        >
          <div className="splash-center">
            <DoruletLogo
              size={116}
              mode={isSplashLaunching ? 'launching' : 'loading'}
            />
            <div
              className={`splash-wordmark ${
                isSplashLaunching ? 'splash-wordmark-hide' : ''
              }`}
            >
              <h1>Dorulet</h1>
              <p>
                {wakingAlbum
                  ? lang === 'en'
                    ? 'Waking up your Album...'
                    : 'Despertando tu Álbum...'
                  : t('auth_tagline')}
              </p>
            </div>

            {showTips && splashStage === 'loading' && (
              <div key={tipIndex} className="boot-tip-box splash-tip-reveal">
                <span className="boot-tip-icon">
                  <TipIcon size={18} strokeWidth={1.75} />
                </span>
                <div>
                  <strong className="boot-tip-title">{currentTip.title}</strong>
                  <p>{currentTip.tip}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {locked || !currentUser ? (
        <AuthScreen
          pendingJoinCode={pendingJoinCode}
          onAuthenticated={handleAuthenticated}
        />
      ) : !currentUser.onboarding_done ? (
        <>
          <OnboardingFlow
            user={currentUser}
            hasLegacyAlbum={legacyInfo.hasLegacy}
            legacyCount={legacyInfo.count}
            legacyPinRequired={legacyInfo.pinRequired}
            pendingJoinCode={pendingJoinCode}
            onProfileUpdated={(u) => setCurrentUser(u)}
            onOrbitCreatedOrJoined={(orbit, _mode, title, subtitle) => {
              clearPendingJoinCode();
              setPendingJoinCode(null);
              setOrbits((prev) => [...prev.filter((o) => o.id !== orbit.id), orbit]);
              saveActiveSpaceId(orbit.id);
              setActiveSpaceId(orbit.id);
              setRitualEvent({
                id: Date.now(),
                mode: 'create',
                variant: orbit.orbit_type === 'pareja' ? 'pareja' : 'grupal',
                title,
                subtitle,
              });
              refreshMe().catch(() => {});
              refreshAll().catch(() => {});
            }}
            onFinish={async (openMemoryModal) => {
              await Promise.all([refreshMe().catch(() => {}), refreshAll().catch(() => {})]);
              if (openMemoryModal) {
                window.setTimeout(() => openExperienceModal(null), 260);
              }
            }}
          />
          <CircleRitualOverlay
            event={ritualEvent}
            onComplete={handleRitualComplete}
          />
        </>
      ) : (
        <>
          <div
            className={`app-shell ${isAppVisible ? 'app-revealed' : 'app-hidden'} ${
              modalOpen && !modalClosing ? 'app-sheet-receded' : ''
            }`}
          >
          {/* Desktop Sidebar Navigation */}
          <aside className="desktop-sidebar">
            <div className="brand-block">
              <div className="brand-logo-clean">
                <DoruletLogo size={40} mode="static" />
              </div>
              <div>
                <h1>Dorulet</h1>
                <span>Tus recuerdos, tu Wrapped</span>
              </div>
            </div>

            {/* Desktop Orbit Switcher Pill */}
            <button
              type="button"
              className={`sidebar-orbit-pill ${orbitsSheetOpen ? 'is-open' : ''}`}
              onClick={() => {
                soundEngine.playTap();
                openOrbitsSheet('list');
              }}
            >
              {renderOrbitTypeIcon(activeOrbit)}
              <span className="truncate">{activeSpaceName}</span>
              <ChevronDown size={15} strokeWidth={2} className="orbit-pill-chevron" />
            </button>

            <button
              type="button"
              className="btn-gold full-width sidebar-cta"
              onClick={() => {
                soundEngine.playTap();
                openExperienceModal(null);
              }}
            >
              <Plus size={18} strokeWidth={2} /> {t('nav_new')}
            </button>

            <nav className="sidebar-nav">
              <button
                type="button"
                className={`nav-item ${activeTab === 'ranking' ? 'active' : ''}`}
                onClick={() => setActiveTab('ranking')}
              >
                <Trophy size={18} strokeWidth={1.75} /> {t('nav_ranking')}
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === 'analytics' ? 'active' : ''}`}
                onClick={() => setActiveTab('analytics')}
              >
                <BarChart3 size={18} strokeWidth={1.75} /> {t('nav_map')}
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === 'wrapped' ? 'active' : ''}`}
                onClick={() => setActiveTab('wrapped')}
              >
                <Sparkles size={18} strokeWidth={1.75} /> {t('nav_wrapped')}
              </button>
              <button
                type="button"
                className="nav-item"
                onClick={() => {
                  soundEngine.playTap();
                  setNotifCenterOpen(true);
                  refreshNotifications();
                }}
              >
                <Bell size={18} strokeWidth={1.75} />
                <span>{lang === 'en' ? 'Activity' : 'Novedades'}</span>
                {unreadNotifications > 0 && (
                  <span className="sidebar-unread-pill tabular">{unreadNotifications}</span>
                )}
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
                onClick={() => setActiveTab('settings')}
              >
                <Settings size={18} strokeWidth={1.75} /> {t('nav_settings')}
              </button>
            </nav>

            <button
              type="button"
              className="sidebar-profile-btn"
              onClick={() => {
                soundEngine.playTap();
                refreshMe().catch(() => {});
                setProfileOpen(true);
              }}
            >
              <UserAvatar
                name={currentUser.display_name}
                avatar={currentUser.avatar}
                color={currentUser.avatar_color}
                size={32}
                ring={profileStats.total_dorus > 0}
              />
              <div className="sidebar-profile-meta">
                <strong>{currentUser.display_name}</strong>
                <span>Ver perfil y privacidad</span>
              </div>
            </button>

            <div className="sidebar-footer">
              <div className="mini-stat">
                <span>Recuerdos</span>
                <strong className="tabular">{totalMemories}</strong>
              </div>
              <div className="mini-stat">
                <span>Dorus</span>
                <strong className="tabular">
                  <DoruletLogo size={14} mode="static" /> {totalDorus}
                </strong>
              </div>
            </div>
          </aside>

          {/* Main Content Area */}
          <main className="main-content">
            {/* Mobile Top Bar (Life360-inspired: Avatar Left | Centered Órbita Pill | Bell + ★ Right) */}
            <header className="mobile-header mobile-header-orbits">
              <button
                type="button"
                className="header-avatar-btn"
                aria-label="Abrir mi perfil"
                onClick={() => {
                  soundEngine.playTap();
                  refreshMe().catch(() => {});
                  setProfileOpen(true);
                }}
              >
                <UserAvatar
                  name={currentUser.display_name}
                  avatar={currentUser.avatar}
                  color={currentUser.avatar_color}
                  size={34}
                  ring={profileStats.total_dorus > 0}
                />
              </button>

              <button
                key={orbitPillPulseKey > 0 ? `opill-${orbitPillPulseKey}` : 'opill-init'}
                type="button"
                className={`header-orbit-pill ${orbitsSheetOpen ? 'is-open' : ''} ${
                  orbitPillPulseKey > 0 ? 'orbit-pill-pulse' : ''
                }`}
                onClick={() => {
                  soundEngine.playTap();
                  openOrbitsSheet('list');
                }}
                aria-label={`Cambiar Órbita, actual: ${activeSpaceName}`}
              >
                {renderOrbitTypeIcon(activeOrbit)}
                <span className="header-orbit-name">{activeSpaceName}</span>
                <ChevronDown size={14} strokeWidth={2.2} className="orbit-pill-chevron" />
              </button>

              <div className="mobile-header-right">
                <button
                  key={bellSwingKey > 0 ? `bell-${bellSwingKey}` : 'bell-idle'}
                  type="button"
                  className={`header-bell-btn ${bellSwingKey > 0 ? 'bell-swing-once' : ''}`}
                  aria-label="Centro de novedades"
                  onClick={() => {
                    soundEngine.playTap();
                    setNotifCenterOpen(true);
                    refreshNotifications();
                  }}
                >
                  <Bell size={17} strokeWidth={1.85} />
                  {unreadNotifications > 0 && <span className="header-bell-dot" />}
                </button>
                <div
                  key={headerPulseKey > 0 ? `avg-${headerPulseKey}` : 'avg-init'}
                  className={`header-avg-pill tabular ${headerPulseKey > 0 ? 'header-pill-pulse' : ''}`}
                >
                  <Star size={13} strokeWidth={1.75} fill="currentColor" />
                  <span>{switchingSpace ? '…' : currentAvgScore.toFixed(1)}</span>
                </div>
              </div>
            </header>

            <div key={`${activeTab}-${activeSpaceId}`} className="content-container view-transition">
              {/* Automatic Celebration Banner on Last Day of Month & Dec 31 */}
              {specialWrap && activeTab !== 'wrapped' && totalMemories > 0 && (
                <section
                  className={`wrap-auto-banner ${
                    specialWrap.kind === 'annual' ? 'wrap-auto-annual' : ''
                  }`}
                >
                  <div className="wrap-auto-text">
                    <span className="wrap-auto-badge">{specialWrap.badge}</span>
                    <h3>{specialWrap.title}</h3>
                    <p>{specialWrap.subtitle}</p>
                  </div>
                  <div className="wrap-auto-actions">
                    <button
                      type="button"
                      className="btn-gold btn-sm"
                      onClick={() => {
                        localStorage.setItem(specialWrap.storageKey, '1');
                        setWrappedMode(specialWrap.kind);
                        setAutoLaunchStory(true);
                        setSpecialWrap(null);
                        setActiveTab('wrapped');
                      }}
                    >
                      <Play size={14} strokeWidth={1.75} fill="currentColor" /> {specialWrap.cta}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() => {
                        localStorage.setItem(specialWrap.storageKey, '1');
                        setSpecialWrap(null);
                      }}
                    >
                      Después
                    </button>
                  </div>
                </section>
              )}

              {switchingSpace && (activeTab === 'ranking' || activeTab === 'analytics') ? (
                <div className="loading-card orbit-switch-loading">
                  <DoruletLogo size={54} mode="loading" />
                  <strong>Entrando a {activeSpaceName}...</strong>
                  <p className="muted-sub">
                    {activeTab === 'analytics'
                      ? 'Preparando el mapa y las estadísticas de esta Órbita'
                      : 'Cargando los recuerdos y Dorus de este espacio'}
                  </p>
                </div>
              ) : null}

              {!switchingSpace && activeTab === 'ranking' && (
                <RankingView
                  categories={categories}
                  experiences={visibleExperiences}
                  allExperiences={allExperiences.filter((e) => !hiddenDeletedIds[e.id])}
                  summary={adjustedSummary}
                  selectedCategoryId={selectedCategoryId}
                  onSelectCategory={setSelectedCategoryId}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  minScore={minScore}
                  onMinScoreChange={setMinScore}
                  selectedReason={selectedReason}
                  onReasonChange={setSelectedReason}
                  sortBy={sortBy}
                  onSortByChange={setSortBy}
                  onEdit={(exp) => openExperienceModal(exp)}
                  onDelete={handleRequestDeleteExperience}
                  onOpenCreate={() => openExperienceModal(null)}
                  onCreateForDate={(isoDate) => openExperienceModal(null, isoDate)}
                  onRefresh={refreshAll}
                  highlightedExpId={highlightedExpId}
                  exitingMap={exitingMap}
                  restoredExpId={restoredExpId}
                  activeSpaceName={activeSpaceName}
                  isSharedOrbit={isSharedOrbit}
                  activeOrbit={activeOrbit}
                  onOpenOrbitMembers={
                    activeOrbit ? () => openOrbitsSheet('manage', activeOrbit.id) : undefined
                  }
                  onOpenWishlist={(tab) => setWishlistSheet({ open: true, tab })}
                  onOpenDuels={isSharedOrbit ? () => setDuelsSheetOpen(true) : undefined}
                />
              )}

              {!switchingSpace && activeTab === 'analytics' && (
                <AnalyticsView
                  key={activeSpaceId}
                  data={analytics}
                  experiences={allExperiences.filter((e) => !hiddenDeletedIds[e.id])}
                  onEditExperience={(exp) => openExperienceModal(exp)}
                  onCreateForDate={(isoDate) => openExperienceModal(null, isoDate)}
                />
              )}

              {activeTab === 'wrapped' && (
                <WrappedView
                  key={activeSpaceId}
                  initialMode={wrappedMode}
                  autoStartStory={autoLaunchStory}
                  onStoryAutoStarted={() => setAutoLaunchStory(false)}
                  allExperiences={allExperiences.filter((e) => !hiddenDeletedIds[e.id])}
                  onEditExperience={(exp) => openExperienceModal(exp)}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  categories={categories}
                  health={health}
                  currency={currency}
                  notifyPrefs={notifyPrefs}
                  themePref={themePref}
                  onChangeTheme={handleChangeTheme}
                  onChangeCurrency={handleChangeCurrency}
                  onChangeNotifyPrefs={handleChangeNotifyPrefs}
                  onRefresh={refreshAll}
                  onNotify={notify}
                  onLockedOut={handleLogout}
                  user={currentUser}
                  orbitsCount={orbits.length}
                  onOpenProfile={() => {
                    refreshMe().catch(() => {});
                    setProfileOpen(true);
                  }}
                  onOpenOrbits={() => openOrbitsSheet('list')}
                  onOpenFeedback={() => setFeedbackOpen(true)}
                  onOpenTour={(track) => setActiveTour(track)}
                />
              )}
            </div>
          </main>
          </div>

          {/* Mobile Bottom Tab Bar — Outside any transformed container so position:fixed NEVER moves on iOS/Android */}
          <nav
            className={`mobile-bottom-nav ${isAppVisible ? 'nav-revealed' : 'nav-hidden'}`}
            aria-label="Navegación principal"
          >
            <button
              type="button"
              className={`tab-btn ${activeTab === 'ranking' ? 'active' : ''}`}
              onClick={() => {
                if (activeTab !== 'ranking') soundEngine.playTabTick();
                setActiveTab('ranking');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <Trophy size={20} strokeWidth={1.75} />
              <span>{t('nav_ranking')}</span>
            </button>

            <button
              type="button"
              className={`tab-btn ${activeTab === 'analytics' ? 'active' : ''}`}
              onClick={() => {
                if (activeTab !== 'analytics') soundEngine.playTabTick();
                setActiveTab('analytics');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <BarChart3 size={20} strokeWidth={1.75} />
              <span>{t('nav_map')}</span>
            </button>

            <button
              type="button"
              className={`fab-add-btn ${modalOpen && !modalClosing ? 'fab-is-open' : ''}`}
              aria-label={t('nav_new')}
              onPointerDown={() => {
                try {
                  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                    navigator.vibrate(10);
                  }
                } catch {
                  // ignore
                }
              }}
              onClick={() => {
                soundEngine.playTap();
                openExperienceModal(null);
              }}
            >
              <Plus size={26} strokeWidth={2.4} className="fab-plus-icon" />
            </button>

            <button
              type="button"
              className={`tab-btn ${activeTab === 'wrapped' ? 'active' : ''}`}
              onClick={() => {
                if (activeTab !== 'wrapped') soundEngine.playTabTick();
                setActiveTab('wrapped');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <Sparkles size={20} strokeWidth={1.75} />
              <span>{t('nav_wrapped')}</span>
            </button>

            <button
              type="button"
              className={`tab-btn ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => {
                if (activeTab !== 'settings') soundEngine.playTabTick();
                setActiveTab('settings');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <Settings size={20} strokeWidth={1.75} />
              <span>{t('nav_settings')}</span>
            </button>
          </nav>

          {/* Create / Edit Bottom Sheet Modal */}
          <ExperienceModal
            isOpen={modalOpen}
            closing={modalClosing}
            categories={categories}
            zones={zones}
            defaultCurrency={currency}
            editing={editingExp}
            initialDate={modalInitialDate}
            initialDraft={modalInitialDraft}
            personalSpaceId={currentUser.personal_space_id}
            activeSpaceId={activeSpaceId}
            orbits={orbits}
            currentUserName={currentUser.display_name}
            activeOrbit={activeOrbit}
            onClose={closeExperienceModal}
            onSave={handleSaveExperience}
            onDelete={(exp) => {
              closeExperienceModal();
              handleRequestDeleteExperience(exp);
            }}
            onQuickCreateCategory={handleQuickCreateCategory}
          />

          {/* Life360-Inspired "Mis Órbitas" Floating Selector Sheet */}
          <OrbitsSelectorSheet
            isOpen={orbitsSheetOpen}
            initialView={orbitsSheetView}
            initialManageOrbitId={orbitsManageId}
            prefillJoinCode={pendingJoinCode}
            user={currentUser}
            orbits={orbits}
            activeSpaceId={activeSpaceId}
            hasLegacyAlbum={legacyInfo.hasLegacy}
            legacyCount={legacyInfo.count}
            legacyPinRequired={legacyInfo.pinRequired}
            onClose={() => {
              setOrbitsSheetOpen(false);
              setOrbitsManageId(null);
              if (pendingJoinCode && orbitsSheetView === 'join') {
                clearPendingJoinCode();
                setPendingJoinCode(null);
              }
            }}
            onSelectSpace={(spaceId) => handleSelectSpace(spaceId)}
            onOrbitCreated={handleOrbitCreated}
            onOrbitJoined={handleOrbitJoined}
            onOrbitUpdated={handleOrbitUpdated}
            onOrbitLeftOrDeleted={handleOrbitLeftOrDeleted}
            onLegacyClaimed={handleLegacyClaimed}
          />

          {/* User Profile & Ley 29733 Privacy Sheet */}
          <ProfileSheet
            isOpen={profileOpen}
            user={currentUser}
            orbits={orbits}
            stats={profileStats}
            onClose={() => setProfileOpen(false)}
            onProfileUpdated={(u) => setCurrentUser(u)}
            onOpenOrbits={(manageId) =>
              openOrbitsSheet(manageId ? 'manage' : 'list', manageId ?? null)
            }
            onGoToMedals={() => {
              setActiveTab('wrapped');
              window.setTimeout(() => {
                document.getElementById('wrap-sec-logros')?.scrollIntoView({ behavior: 'smooth' });
              }, 220);
            }}
            onOpenFeedback={() => setFeedbackOpen(true)}
            onLogout={handleLogout}
            onAccountDeleted={() => {
              handleLogout();
              notify('Tu cuenta y tu Álbum fueron eliminados.');
            }}
            onNotify={notify}
          />

          {/* International Beta Feedback & Bug Report Sheet */}
          <FeedbackSheet
            isOpen={feedbackOpen}
            onClose={() => setFeedbackOpen(false)}
            onNotify={notify}
          />

          {/* Orbital Star Ritual Overlay (Create / Join & Leave / Dissolve) */}
          <CircleRitualOverlay
            event={ritualEvent}
            onComplete={handleRitualComplete}
          />

          {/* Compact Bottom Sheet Confirmation for Deleting a Doru (9.0 - 10.0) */}
          <DoruDeleteSheet
            experience={doruToConfirm}
            onKeep={() => setDoruToConfirm(null)}
            onConfirmDelete={(exp) => {
              setDoruToConfirm(null);
              executeAnimatedDelete(exp);
            }}
          />

          {/* Undo Delete Toast (3.5s for Recuerdo, 5s for Doru) */}
          {undoToast && (
            <div
              key={undoToast.exp.id}
              className={`undo-toast ${undoToast.kind === 'doru' ? 'undo-toast-doru' : ''}`}
              role="status"
              aria-live="polite"
            >
              <div className="undo-toast-left">
                {undoToast.kind === 'doru' && (
                  <Star size={16} strokeWidth={1.75} className="undo-doru-star" />
                )}
                <span>
                  {undoToast.kind === 'doru' ? 'Doru eliminado' : 'Recuerdo eliminado'}
                </span>
              </div>
              <button type="button" className="undo-toast-btn" onClick={handleUndoDelete}>
                Deshacer
              </button>
              <span
                className="undo-toast-progress"
                style={{
                  animationDuration: undoToast.kind === 'doru' ? '5s' : '3.5s',
                }}
              />
            </div>
          )}

          {/* Toast Notification */}
          {toast && !undoToast && (
            <div className={`toast-pill ${toast.type === 'error' ? 'toast-error' : ''}`}>
              {toast.msg}
            </div>
          )}

          {/* Real-Time In-App Push Banner (Tap -> Flip Card 3D / Swipe-Up to Dismiss) */}
          {inAppPush && (
            <div
              className={`inapp-push-banner ${
                inAppPush.kind === 'doru' || inAppPush.kind === 'achievement'
                  ? 'inapp-push-doru'
                  : ''
              }`}
              style={
                bannerDragY < 0
                  ? {
                      transition: 'none',
                      transform: `translate3d(-50%, ${bannerDragY}px, 0)`,
                      opacity: Math.max(0.2, 1 + bannerDragY / 110),
                    }
                  : undefined
              }
              role="status"
              aria-live="polite"
              onPointerDown={(e) => {
                if ((e.target as HTMLElement)?.closest?.('button')) return;
                bannerDragStartRef.current = { y: e.clientY, time: performance.now() };
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }}
              onPointerMove={(e) => {
                if (!bannerDragStartRef.current) return;
                const dy = e.clientY - bannerDragStartRef.current.y;
                if (dy < 0) setBannerDragY(dy);
              }}
              onPointerUp={(e) => {
                if (!bannerDragStartRef.current) return;
                const dy = e.clientY - bannerDragStartRef.current.y;
                bannerDragStartRef.current = null;
                if (dy < -36) {
                  soundEngine.playTap();
                  setInAppPush(null);
                  setBannerDragY(0);
                } else {
                  setBannerDragY(0);
                }
              }}
              onPointerCancel={() => {
                bannerDragStartRef.current = null;
                setBannerDragY(0);
              }}
              onClick={() => {
                if (bannerDragY < -8) return;
                const targetId = inAppPush.experienceId;
                const targetLink = inAppPush.deepLink;
                setInAppPush(null);
                setBannerDragY(0);
                if (targetId) {
                  setPendingDeepLink({ openMemory: targetId, fromPush: false });
                } else if (targetLink) {
                  const parsed = parseDeepLinkUrl(targetLink);
                  if (parsed) setPendingDeepLink({ ...parsed, fromPush: false });
                }
              }}
            >
              <div className="inapp-push-icon">
                <DoruletLogo size={26} mode="static" />
              </div>
              <div className="inapp-push-copy">
                <div className="inapp-push-title-row">
                  <strong>{inAppPush.title}</strong>
                  {inAppPush.score != null && (
                    <span className="inapp-push-score tabular">{inAppPush.score.toFixed(1)}</span>
                  )}
                </div>
                <p>{inAppPush.body}</p>
              </div>
              {inAppPush.image && (
                <img
                  src={inAppPush.image}
                  alt="Foto del recuerdo"
                  className="inapp-push-thumb"
                />
              )}
              <button
                type="button"
                className="inapp-push-close"
                aria-label="Descartar aviso"
                onClick={(e) => {
                  e.stopPropagation();
                  soundEngine.playTap();
                  setInAppPush(null);
                }}
              >
                <X size={13} strokeWidth={2.2} />
              </button>
            </div>
          )}

          {/* Global 3D Flip Card opened directly from Push Notifications / Notification Center */}
          <OrbitDuelSheet
            open={duelsSheetOpen}
            categories={categories}
            activeSpaceName={activeSpaceName}
            activeOrbit={activeOrbit}
            onClose={() => setDuelsSheetOpen(false)}
            onSaveDuelAsMemory={(duel, extraPassengers) => {
              setDuelsSheetOpen(false);
              const voteLines = duel.votes.map((v) => {
                const first = (v.display_name || 'Integrante').split(' ')[0];
                const sc = v.puntaje != null ? v.puntaje.toFixed(1) : '?';
                return v.comentario
                  ? `• ${first} (${sc}/10): "${v.comentario}"`
                  : `• ${first} (${sc}/10)`;
              });
              const participantNames = Array.from(
                new Set(
                  duel.votes
                    .map((v) => (v.display_name || '').trim().split(' ')[0])
                    .filter(Boolean)
                )
              );
              const extras = (extraPassengers || '')
                .split(',')
                .map((p) => p.trim())
                .filter(Boolean);
              const mergedParticipants = Array.from(
                new Set([...participantNames, ...extras])
              ).join(', ');

              const orbitCompania =
                activeOrbit?.orbit_type === 'amigos'
                  ? 'Con Amigos'
                  : activeOrbit?.orbit_type === 'familia'
                  ? 'En Familia'
                  : activeOrbit?.orbit_type === 'trabajo'
                  ? 'Trabajo'
                  : 'En Pareja';

              openExperienceModal(null, null, {
                nombre: duel.nombre,
                categoriaName: duel.categoria,
                direccion: duel.direccion,
                puntaje: duel.avg_score ?? 9.0,
                compania: orbitCompania,
                quien_fue: mergedParticipants,
                comentarios: `Sincronía ${duel.sync_pct ?? 100}%:\n${voteLines.join('\n')}`,
              });
            }}
          />

          {/* First-time & Replayable Interactive Guided Tours (Mi Álbum + Órbita) */}
          <GuidedTourModal
            track={activeTour}
            orbitName={activeOrbit?.name || activeSpaceName}
            onClose={() => setActiveTour(null)}
          />

          <WishlistIndecisoSheet
            open={wishlistSheet.open}
            initialTab={wishlistSheet.tab}
            categories={categories}
            experiences={allExperiences.filter((e) => !hiddenDeletedIds[e.id])}
            activeSpaceName={activeSpaceName}
            onClose={() => setWishlistSheet((prev) => ({ ...prev, open: false }))}
            onConvertToMemory={(item) => {
              setWishlistSheet((prev) => ({ ...prev, open: false }));
              setPendingWishlistDeleteId(item.id);
              openExperienceModal(null, null, {
                nombre: item.nombre,
                categoriaName: item.categoria,
                direccion: item.direccion,
                lat: item.lat,
                lon: item.lon,
                rango_costo: item.rango_costo,
                comentarios: item.nota,
              });
            }}
            onOpenExperience={(exp) => setDeepLinkLightboxExp(exp)}
          />

          <PhotoLightbox
            experience={deepLinkLightboxExp}
            allExperiences={allExperiences.filter((e) => !hiddenDeletedIds[e.id])}
            onEdit={(exp) => {
              setDeepLinkLightboxExp(null);
              openExperienceModal(exp);
            }}
            onClose={() => setDeepLinkLightboxExp(null)}
          />

          {/* In-App Notification Center Bottom Sheet (Header Bell) */}
          <NotificationCenterSheet
            isOpen={notifCenterOpen}
            items={notifications}
            unreadCount={unreadNotifications}
            onClose={() => setNotifCenterOpen(false)}
            onMarkAllRead={handleMarkAllNotificationsRead}
            onDeleteItem={handleDeleteNotification}
            onClearAll={handleClearAllNotifications}
            onSelectItem={handleOpenNotificationItem}
          />

          {/* Differentiated Creation Feedback: Nuevo Recuerdo (<9.0) vs Nuevo Doru (9.0-10.0) */}
          <CreationFeedback
            event={creationEvent}
            onDismiss={() => setCreationEvent(null)}
          />
        </>
      )}
    </>
  );
}

export default App;
