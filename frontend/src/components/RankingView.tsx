import React, { useMemo, useRef, useState } from 'react';
import {
  Award,
  Bookmark,
  BookmarkPlus,
  Calendar,
  CalendarDays,
  ChevronRight,
  Coins,
  Compass,
  Crown,
  Edit3,
  Expand,
  History,
  Images,
  LayoutGrid,
  LayoutList,
  MapPin,
  Medal,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { AnalyticsSummary, Category, Experience, OrbitInfo } from '../types';
import { useI18n } from '../utils/i18n';
import { formatMoney, formatShortDate } from '../utils/locale';
import { parsePhotos } from '../utils/photos';
import { soundEngine } from '../utils/soundEngine';
import { AppIcon } from './AppIcon';
import { CalendarMomentsWidget } from './CalendarMomentsWidget';
import { DoruletLogo } from './DoruletLogo';
import { PhotoLightbox } from './PhotoLightbox';
import { UserAvatar } from './UserAvatar';

interface RankingViewProps {
  categories: Category[];
  experiences: Experience[];
  allExperiences?: Experience[];
  summary: AnalyticsSummary | null;
  selectedCategoryId: number | null;
  onSelectCategory: (id: number | null) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  minScore: number;
  onMinScoreChange: (val: number) => void;
  selectedReason: string;
  onReasonChange: (r: string) => void;
  sortBy: string;
  onSortByChange: (s: string) => void;
  onEdit: (exp: Experience) => void;
  onDelete: (exp: Experience) => void;
  onOpenCreate: () => void;
  onCreateForDate?: (isoDate: string) => void;
  onRefresh?: () => Promise<void>;
  highlightedExpId?: string | null;
  exitingMap?: Record<string, 'recuerdo' | 'doru'>;
  restoredExpId?: string | null;
  activeSpaceName?: string;
  isSharedOrbit?: boolean;
  activeOrbit?: OrbitInfo | null;
  onOpenOrbitMembers?: () => void;
  onOpenWishlist?: (tab: 'wishlist' | 'indeciso') => void;
  onOpenDuels?: () => void;
}

export const RankingView: React.FC<RankingViewProps> = ({
  categories,
  experiences,
  allExperiences,
  summary,
  selectedCategoryId,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  minScore,
  onMinScoreChange,
  selectedReason,
  onReasonChange,
  sortBy,
  onSortByChange,
  onEdit,
  onDelete,
  onOpenCreate,
  onCreateForDate,
  onRefresh,
  highlightedExpId = null,
  exitingMap = {},
  restoredExpId = null,
  activeSpaceName = 'Mi Álbum',
  isSharedOrbit = false,
  activeOrbit = null,
  onOpenOrbitMembers,
  onOpenWishlist,
  onOpenDuels,
}) => {
  const { lang, t } = useI18n();
  const [showFilters, setShowFilters] = useState(false);
  const [lightboxExp, setLightboxExp] = useState<Experience | null>(null);
  const [albumView, setAlbumView] = useState<'list' | 'grid' | 'calendar'>(() => {
    try {
      const saved = localStorage.getItem('dorulet_album_view_mode');
      if (saved === 'grid' || saved === 'calendar') return saved;
      return 'list';
    } catch {
      return 'list';
    }
  });

  const handleSelectAlbumView = (next: 'list' | 'grid' | 'calendar') => {
    if (next === albumView) return;
    soundEngine.playChipTick();
    setAlbumView(next);
    try {
      localStorage.setItem('dorulet_album_view_mode', next);
    } catch {
      // ignore storage quota errors
    }
  };

  // Pull-to-Refresh with rotating Dorulet 8-point compass star (only from scrollTop === 0)
  const [ptrPull, setPtrPull] = useState(0);
  const [ptrRefreshing, setPtrRefreshing] = useState(false);
  const ptrTouchRef = useRef<{ startX: number; startY: number; pulling: boolean } | null>(null);

  const handlePtrTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!onRefresh || ptrRefreshing || lightboxExp) return;
    if (window.scrollY > 1) return;
    const t = e.touches[0];
    if (!t) return;
    ptrTouchRef.current = { startX: t.clientX, startY: t.clientY, pulling: false };
  };

  const handlePtrTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = ptrTouchRef.current;
    if (!st || ptrRefreshing) return;
    if (window.scrollY > 1) {
      ptrTouchRef.current = null;
      if (ptrPull > 0) setPtrPull(0);
      return;
    }
    const t = e.touches[0];
    if (!t) return;
    const dx = t.clientX - st.startX;
    const dy = t.clientY - st.startY;

    if (!st.pulling) {
      if (dy > 12 && dy > Math.abs(dx) * 1.25) {
        st.pulling = true;
      } else if (Math.abs(dx) > 12 || dy < -6) {
        ptrTouchRef.current = null;
        return;
      } else {
        return;
      }
    }

    // Damped elastic pull distance (max ~110px visual height)
    const damped = Math.min(112, Math.pow(Math.max(0, dy), 0.86));
    setPtrPull(damped);
  };

  const handlePtrTouchEnd = async () => {
    const st = ptrTouchRef.current;
    ptrTouchRef.current = null;
    if (!st || !st.pulling) {
      if (ptrPull > 0 && !ptrRefreshing) setPtrPull(0);
      return;
    }

    if (ptrPull >= 70 && onRefresh) {
      soundEngine.playChipTick();
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(12);
        }
      } catch {
        // ignore
      }
      setPtrRefreshing(true);
      setPtrPull(64);
      const minSpin = new Promise((r) => window.setTimeout(r, 420));
      try {
        await Promise.all([onRefresh(), minSpin]);
      } catch {
        await minSpin;
      } finally {
        setPtrRefreshing(false);
        setPtrPull(0);
      }
    } else {
      setPtrPull(0);
    }
  };

  const reasons = useMemo(() => {
    const set = new Set<string>();
    experiences.forEach((e) => {
      if (e.razon_especial) set.add(e.razon_especial);
    });
    return ['Todas', ...Array.from(set).sort()];
  }, [experiences]);

  const activeFiltersCount =
    (minScore > 1 ? 1 : 0) +
    (selectedReason !== 'Todas' ? 1 : 0) +
    (sortBy !== 'score_desc' ? 1 : 0);

  const topThree = useMemo(() => {
    if (searchQuery.trim() || sortBy !== 'score_desc' || experiences.length < 2) return [];
    return experiences.slice(0, 3);
  }, [experiences, searchQuery, sortBy]);

  const onlyDorusActive = minScore >= 9.0;

  // Cápsula "Hace un año hoy" (or 6 months ago) for any Doru or memory on today's calendar day
  const nostalgiaCapsule = useMemo(() => {
    const pool = allExperiences && allExperiences.length > 0 ? allExperiences : experiences;
    if (!pool.length) return null;
    const now = new Date();
    const curY = now.getFullYear();
    const curM = now.getMonth() + 1;
    const curD = now.getDate();
    let sixM = curM - 6;
    let sixY = curY;
    if (sixM <= 0) {
      sixM += 12;
      sixY -= 1;
    }

    const matches: Array<{ exp: Experience; label: string }> = [];
    for (const e of pool) {
      if (!e.fecha || e.fecha.length < 10) continue;
      const y = parseInt(e.fecha.slice(0, 4), 10);
      const m = parseInt(e.fecha.slice(5, 7), 10);
      const d = parseInt(e.fecha.slice(8, 10), 10);
      if (d !== curD) continue;
      if (m === curM && y < curY) {
        const diff = curY - y;
        matches.push({ exp: e, label: diff === 1 ? 'Hace 1 año hoy' : `Hace ${diff} años hoy` });
      } else if (m === sixM && y === sixY) {
        matches.push({ exp: e, label: 'Hace 6 meses hoy' });
      }
    }
    if (!matches.length) return null;
    matches.sort((a, b) => b.exp.puntaje - a.exp.puntaje);
    return matches[0];
  }, [allExperiences, experiences]);

  const ptrReady = ptrPull >= 70;
  const ptrVisible = ptrPull > 2 || ptrRefreshing;

  return (
    <div
      className={`view-stack ${ptrPull > 4 ? 'is-ptr-pulling' : ''}`}
      onTouchStart={handlePtrTouchStart}
      onTouchMove={handlePtrTouchMove}
      onTouchEnd={handlePtrTouchEnd}
      onTouchCancel={handlePtrTouchEnd}
    >
      {/* Pull-to-Refresh Dorulet Compass Star Indicator */}
      {onRefresh && (
        <div
          className={`ptr-bar ${ptrRefreshing ? 'is-refreshing' : ''} ${ptrReady ? 'is-ready' : ''}`}
          style={{
            height: `${ptrVisible ? Math.round(ptrPull) : 0}px`,
            opacity: ptrVisible ? Math.min(1, ptrPull / 46) : 0,
            transition:
              ptrTouchRef.current?.pulling
                ? 'none'
                : 'height 0.26s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease',
          }}
          aria-live="polite"
        >
          <div className="ptr-inner">
            <div
              className="ptr-star-wrap"
              style={
                ptrRefreshing
                  ? undefined
                  : {
                      transform: `rotate(${(ptrPull * 2.4).toFixed(1)}deg) scale(${(
                        0.76 + Math.min(0.3, ptrPull / 260)
                      ).toFixed(3)})`,
                    }
              }
            >
              <DoruletLogo size={30} mode={ptrRefreshing ? 'loading' : 'static'} />
            </div>
            <span className="ptr-label">
              {ptrRefreshing
                ? 'Actualizando recuerdos...'
                : ptrReady
                ? 'Suelta para actualizar'
                : 'Desliza para actualizar'}
            </span>
          </div>
        </div>
      )}

      {/* Compact Active Space Summary Strip (+ Tappable Members Stack in Shared Órbitas) */}
      {summary && (
        <div className="space-context-strip">
          <div className="space-context-left">
            <strong className="space-context-name">{activeSpaceName}</strong>
            <span className="space-context-counts tabular">
              {summary.total} {summary.total === 1 ? 'recuerdo' : 'recuerdos'} · {summary.dorus_count}{' '}
              {summary.dorus_count === 1 ? 'Doru' : 'Dorus'}
            </span>
          </div>

          {activeOrbit && onOpenOrbitMembers && (
            <button
              type="button"
              className="space-members-pill"
              onClick={() => {
                soundEngine.playTap();
                onOpenOrbitMembers();
              }}
              aria-label={`Ver integrantes de ${activeOrbit.name}`}
            >
              <span className="space-members-stack">
                {activeOrbit.members.slice(0, 3).map((m) => (
                  <UserAvatar
                    key={m.user_id}
                    name={m.display_name}
                    avatar={m.avatar}
                    color={m.avatar_color}
                    size={22}
                  />
                ))}
              </span>
              <span className="tabular">
                {activeOrbit.member_count}{' '}
                {activeOrbit.member_count === 1 ? 'integrante' : 'integrantes'}
              </span>
              <ChevronRight size={13} strokeWidth={2.2} />
            </button>
          )}
        </div>
      )}

      {/* Quick Action Bar: Por Vivir · ¿Qué hacemos hoy? · Duelo de Puntajes */}
      {(onOpenWishlist || (isSharedOrbit && onOpenDuels)) && (
        <div className="quick-tools-rail" role="group" aria-label="Herramientas rápidas">
          {onOpenWishlist && (
            <>
              <button
                type="button"
                className="quick-tool-pill"
                onClick={() => {
                  soundEngine.playTap();
                  onOpenWishlist('wishlist');
                }}
              >
                <BookmarkPlus size={14} strokeWidth={2} className="accent-icon" />
                <span>{t('album_next_dest')}</span>
              </button>
              <button
                type="button"
                className="quick-tool-pill"
                onClick={() => {
                  soundEngine.playTap();
                  onOpenWishlist('indeciso');
                }}
              >
                <Compass size={14} strokeWidth={2} className="indigo-icon" />
                <span>{t('album_compass')}</span>
              </button>
            </>
          )}
          {isSharedOrbit && onOpenDuels && (
            <button
              type="button"
              className="quick-tool-pill quick-tool-duel"
              onClick={() => {
                soundEngine.playTap();
                onOpenDuels();
              }}
            >
              <Swords size={14} strokeWidth={2} className="coral-icon" />
              <span>{t('album_sync')}</span>
            </button>
          )}
        </div>
      )}

      {/* Cápsula "Hace un año hoy" */}
      {nostalgiaCapsule && (
        <button
          type="button"
          className="nostalgia-capsule-banner"
          onClick={() => {
            soundEngine.playTap();
            setLightboxExp(nostalgiaCapsule.exp);
          }}
        >
          <div className="nostalgia-capsule-icon">
            <History size={18} strokeWidth={1.9} />
          </div>
          <div className="nostalgia-capsule-copy">
            <span className="nostalgia-capsule-kicker">✦ {nostalgiaCapsule.label}</span>
            <strong>{nostalgiaCapsule.exp.nombre}</strong>
            <span>
              Calificado {nostalgiaCapsule.exp.puntaje.toFixed(1)}/10 · Toca para revivir la carta 3D
            </span>
          </div>
          <ChevronRight size={16} strokeWidth={2} />
        </button>
      )}

      {/* Activation Progress Card (< 3 memories): keeps real photos above the fold */}
      {summary && summary.total < 3 && (
        <section className="activation-progress-card" aria-label="Progreso hacia tu primera Constelación">
          {(() => {
            const sourceList = allExperiences ?? experiences;
            const locatedCount = Math.min(
              3,
              sourceList.filter(
                (e) =>
                  (e.lat != null && e.lon != null) ||
                  Boolean(e.direccion && e.direccion.trim())
              ).length
            );
            const pct = Math.round((locatedCount / 3) * 100);
            return (
              <>
                <div className="activation-progress-head">
                  <span className="activation-progress-kicker">
                    <Sparkles size={13} strokeWidth={2} className="accent-icon" />
                    <span>
                      {lang === 'en' ? 'FIRST CONSTELLATION' : 'TU PRIMERA CONSTELACIÓN'}
                    </span>
                  </span>
                  <strong className="activation-progress-count tabular">
                    {locatedCount}/3
                  </strong>
                </div>
                <p className="activation-progress-copy">
                  {lang === 'en'
                    ? `Save 3 memories with location to draw your first Constellation (${locatedCount}/3)`
                    : `Guarda 3 recuerdos con ubicación para trazar tu primera Constelación (${locatedCount}/3)`}
                </p>
                <div className="activation-progress-track" aria-hidden="true">
                  <span style={{ width: `${pct}%` }} />
                </div>
              </>
            );
          })()}
        </section>
      )}

      {/* Compact KPI Strip (revealed once user has 3+ memories so Day-1 photos stay above the fold) */}
      {summary && summary.total >= 3 && (
        <section className="kpi-grid">
          <div className="kpi-card kpi-gold">
            <span className="kpi-label">
              <Crown size={13} strokeWidth={1.75} className="accent-icon" /> Top #1
            </span>
            <strong className="kpi-value truncate">
              {summary.top_experience ? summary.top_experience.nombre : 'Aún sin Top #1'}
            </strong>
            <span className="kpi-sub tabular">
              {summary.top_experience
                ? `${summary.top_experience.puntaje.toFixed(1)} / 10 • ${summary.top_experience.categoria}`
                : 'Guarda tu primer recuerdo'}
            </span>
          </div>

          <div className="kpi-card">
            <span className="kpi-label">
              <DoruletLogo size={14} mode="static" /> Dorus
            </span>
            <strong className="kpi-value tabular">
              {summary.dorus_count} <small>/ {summary.total}</small>
            </strong>
            <span className="kpi-sub tabular">
              {summary.total === 0
                ? 'Inolvidables (9.0 – 10.0)'
                : `Promedio ${summary.avg_score.toFixed(2)} / 10`}
            </span>
          </div>

          <div className="kpi-card">
            <span className="kpi-label">
              <Sparkles size={13} strokeWidth={1.75} className="indigo-icon" /> Ocasión Top
            </span>
            <strong className="kpi-value truncate">
              {summary.top_reason ? summary.top_reason.name : 'Por descubrir'}
            </strong>
            <span className="kpi-sub tabular">
              {summary.top_reason
                ? summary.top_reason.count === 1
                  ? lang === 'en'
                    ? '1 time'
                    : '1 vez'
                  : lang === 'en'
                  ? `${summary.top_reason.count} times`
                  : `${summary.top_reason.count} veces`
                : 'Aún sin ocasiones'}
            </span>
          </div>

          <div className="kpi-card">
            <span className="kpi-label">
              <Repeat size={13} strokeWidth={1.75} className="coral-icon" /> Volverían
            </span>
            <strong className="kpi-value tabular">{summary.would_return_pct}%</strong>
            <span className="kpi-sub tabular">
              {summary.latest_date
                ? `${lang === 'en' ? 'Latest' : 'Último'}: ${formatShortDate(summary.latest_date, lang)}`
                : 'Califica el presente'}
            </span>
          </div>
        </section>
      )}

      {/* Horizontal Scrollable Category Chips + Quick "Solo Dorus" Filter */}
      <section className="chip-rail" aria-label="Categorías y filtros rápidos">
        <button
          type="button"
          className={`cat-chip cat-chip-doru ${onlyDorusActive ? 'active' : ''}`}
          onClick={() => {
            soundEngine.playChipTick();
            onMinScoreChange(onlyDorusActive ? 1.0 : 9.0);
          }}
        >
          <DoruletLogo size={15} mode="static" />
          <span>{t('album_only_dorus')}</span>
          <span className="chip-count tabular">{summary?.dorus_count ?? 0}</span>
        </button>

        <button
          type="button"
          className={`cat-chip ${selectedCategoryId === null && !onlyDorusActive ? 'active' : ''}`}
          onClick={() => {
            soundEngine.playChipTick();
            onSelectCategory(null);
            if (onlyDorusActive) onMinScoreChange(1.0);
          }}
        >
          <Sparkles size={15} strokeWidth={1.75} />
          <span>{t('album_all')}</span>
          <span className="chip-count tabular">{summary?.total ?? experiences.length}</span>
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`cat-chip ${selectedCategoryId === cat.id ? 'active' : ''}`}
            onClick={() => {
              soundEngine.playChipTick();
              onSelectCategory(cat.id);
            }}
          >
            <AppIcon name={cat.icon} size={15} />
            <span>{cat.name}</span>
            <span className="chip-count tabular">{cat.count}</span>
          </button>
        ))}
      </section>

      {/* Search + Filter Toggle Bar */}
      <section className="search-bar-row">
        <div className="search-input-wrap">
          <Search size={17} strokeWidth={1.75} className="search-lens-icon" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('album_search_ph')}
          />
          {searchQuery && (
            <button
              type="button"
              className="icon-clear-btn"
              onClick={() => onSearchChange('')}
              aria-label="Limpiar búsqueda"
            >
              <X size={16} strokeWidth={1.75} />
            </button>
          )}
        </div>
        <button
          type="button"
          className={`filter-toggle-btn ${showFilters || activeFiltersCount > 0 ? 'active' : ''}`}
          onClick={() => {
            soundEngine.playTap();
            setShowFilters((v) => !v);
          }}
        >
          <SlidersHorizontal size={17} strokeWidth={1.75} />
          <span>{t('album_filters')}</span>
          {activeFiltersCount > 0 && <span className="filter-dot tabular">{activeFiltersCount}</span>}
        </button>
      </section>

      {/* Expandable Filter Panel */}
      {showFilters && (
        <section className="filter-panel filter-panel-enter">
          <div className="filter-field">
            <label className="tabular">
              Puntaje mínimo: <strong>{minScore.toFixed(1)} / 10</strong>
            </label>
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={minScore}
              onChange={(e) => onMinScoreChange(parseFloat(e.target.value))}
            />
          </div>

          <div className="filter-field">
            <label>Ocasión especial</label>
            <select
              value={selectedReason}
              onChange={(e) => {
                soundEngine.playChipTick();
                onReasonChange(e.target.value);
              }}
            >
              {reasons.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-field">
            <label>Ordenar por</label>
            <select
              value={sortBy}
              onChange={(e) => {
                soundEngine.playChipTick();
                onSortByChange(e.target.value);
              }}
            >
              <option value="score_desc">Mejor puntaje primero</option>
              <option value="date_desc">Más recientes primero</option>
              <option value="date_asc">Más antiguos primero</option>
              <option value="score_asc">Menor puntaje primero</option>
            </select>
          </div>

          {activeFiltersCount > 0 && (
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                soundEngine.playTap();
                onMinScoreChange(1.0);
                onReasonChange('Todas');
                onSortByChange('score_desc');
              }}
            >
              <RotateCcw size={14} strokeWidth={1.75} /> Restablecer
            </button>
          )}
        </section>
      )}

      {/* Gold / Silver / Bronze Podium (shown once space has 3+ memories) */}
      {(summary?.total ?? (allExperiences ?? experiences).length) >= 3 && topThree.length >= 2 && (
        <section className="podium-section">
          <div className="section-heading">
            <h2 className="heading-with-icon">
              <Award size={18} strokeWidth={1.75} className="accent-icon" />
              {lang === 'en' ? 'Hall of Fame' : 'Podio de Honor'}
            </h2>
          </div>
          <div className="podium-grid">
            {/* Silver #2 */}
            {topThree[1] && (
              <article
                className="podium-card podium-silver podium-rise-2"
                onClick={() => {
                  soundEngine.playTap();
                  onEdit(topThree[1]);
                }}
              >
                <div className="podium-medal medal-silver">
                  <Medal size={22} strokeWidth={1.75} />
                </div>
                <div className="podium-rank tabular">#2</div>
                <h3 className="podium-name">{topThree[1].nombre}</h3>
                <div className="score-pill tabular">{topThree[1].puntaje.toFixed(1)}</div>
                <p className="podium-meta">{topThree[1].categoria}</p>
              </article>
            )}

            {/* Gold #1 */}
            {topThree[0] && (
              <article
                className="podium-card podium-gold podium-rise-1"
                onClick={() => {
                  soundEngine.playTap();
                  onEdit(topThree[0]);
                }}
              >
                <div className="podium-medal medal-gold">
                  <Crown size={26} strokeWidth={1.75} />
                </div>
                <div className="podium-rank tabular">#1 FAVORITO</div>
                <h3 className="podium-name">{topThree[0].nombre}</h3>
                <div className="score-pill score-pill-lg tabular">
                  <Star size={14} strokeWidth={1.75} fill="currentColor" /> {topThree[0].puntaje.toFixed(1)}
                </div>
                <p className="podium-meta">{topThree[0].categoria}</p>
                {topThree[0].direccion && (
                  <p className="podium-addr truncate">
                    <MapPin size={11} strokeWidth={1.75} /> {topThree[0].direccion}
                  </p>
                )}
              </article>
            )}

            {/* Bronze #3 */}
            {topThree[2] && (
              <article
                className="podium-card podium-bronze podium-rise-3"
                onClick={() => {
                  soundEngine.playTap();
                  onEdit(topThree[2]);
                }}
              >
                <div className="podium-medal medal-bronze">
                  <Medal size={22} strokeWidth={1.75} />
                </div>
                <div className="podium-rank tabular">#3</div>
                <h3 className="podium-name">{topThree[2].nombre}</h3>
                <div className="score-pill tabular">{topThree[2].puntaje.toFixed(1)}</div>
                <p className="podium-meta">{topThree[2].categoria}</p>
              </article>
            )}
          </div>
        </section>
      )}

      {/* Experience Cards List / Album Grid */}
      <section className="cards-section">
        <div className="section-heading album-section-heading">
          <h2 className="heading-with-icon tabular">
            <Bookmark size={18} strokeWidth={1.75} className="accent-icon" />
            {t('album_title')} ({experiences.length})
          </h2>

          {experiences.length > 0 && (
            <div className="album-view-toggle" role="group" aria-label="Modo de vista del álbum">
              <button
                type="button"
                className={`album-view-btn ${albumView === 'list' ? 'active' : ''}`}
                aria-pressed={albumView === 'list'}
                aria-label="Vista en lista"
                onClick={() => handleSelectAlbumView('list')}
              >
                <LayoutList size={14} strokeWidth={2} />
                <span>{t('album_list')}</span>
              </button>
              <button
                type="button"
                className={`album-view-btn ${albumView === 'grid' ? 'active' : ''}`}
                aria-pressed={albumView === 'grid'}
                aria-label="Vista en grilla de álbum"
                onClick={() => handleSelectAlbumView('grid')}
              >
                <LayoutGrid size={14} strokeWidth={2} />
                <span>{t('album_grid')}</span>
              </button>
              <button
                type="button"
                className={`album-view-btn ${albumView === 'calendar' ? 'active' : ''}`}
                aria-pressed={albumView === 'calendar'}
                aria-label="Vista en calendario"
                onClick={() => handleSelectAlbumView('calendar')}
              >
                <CalendarDays size={14} strokeWidth={2} />
                <span>{t('album_calendar')}</span>
              </button>
            </div>
          )}
        </div>

        {experiences.length === 0 ? (
          <div className="empty-state">
            <div className="empty-mark">
              <DoruletLogo size={54} mode="static" />
            </div>
            <h3>
              {summary && summary.total === 0
                ? '¡Estrenemos Dorulet!'
                : onlyDorusActive
                ? 'Aún no tienes Dorus con este filtro'
                : 'No hay recuerdos con estos filtros'}
            </h3>
            <p>
              {summary && summary.total === 0
                ? 'Guarda tus recuerdos. Los inolvidables se convierten en Dorus.'
                : onlyDorusActive
                ? 'Los recuerdos calificados entre 9.0 y 10.0 ganan el sello oficial de Doru.'
                : 'Prueba ajustando tu búsqueda o agrega un nuevo recuerdo para recordar siempre.'}
            </p>
            <button type="button" className="btn-gold" onClick={onOpenCreate}>
              <Plus size={17} strokeWidth={2} />
              {summary && summary.total === 0 ? 'Guardar primer recuerdo' : 'Nuevo recuerdo'}
            </button>
          </div>
        ) : albumView === 'calendar' ? (
          <div key="album-calendar" className="album-calendar-wrap album-view-switch-in">
            <CalendarMomentsWidget
              experiences={experiences}
              onOpenCard={(exp) => setLightboxExp(exp)}
              onAddForDate={onCreateForDate ?? (() => onOpenCreate())}
            />
          </div>
        ) : albumView === 'grid' ? (
          <div key="album-grid" className="exp-grid-album album-view-switch-in">
            {experiences.map((exp, idx) => {
              const isHigh = exp.puntaje >= 9.0;
              const exitingKind = exitingMap[exp.id];
              const isJustSaved = highlightedExpId === exp.id;
              const isRestored = restoredExpId === exp.id;
              const expPhotos = parsePhotos(exp.foto);
              const coverPhoto = expPhotos[0] || '';

              return (
                <div
                  key={exp.id}
                  data-exp-id={exp.id}
                  className={`exp-card-slot album-tile-slot ${
                    exitingKind === 'recuerdo'
                      ? 'slot-exit-recuerdo'
                      : exitingKind === 'doru'
                      ? 'slot-exit-doru'
                      : ''
                  } ${isRestored ? 'slot-restored' : ''}`}
                >
                  <div className="exp-card-slot-inner">
                    <article
                      className={`album-tile ${!exitingKind && !isRestored ? 'stagger-in' : ''} ${
                        isHigh ? 'album-tile-doru' : ''
                      } ${isJustSaved ? 'exp-card-just-saved' : ''} ${
                        exitingKind === 'recuerdo'
                          ? 'card-exit-recuerdo'
                          : exitingKind === 'doru'
                          ? 'card-exit-doru'
                          : ''
                      } ${isRestored ? 'card-restored' : ''}`}
                      style={
                        !exitingKind && !isRestored
                          ? ({ '--stagger-i': Math.min(idx, 12) } as React.CSSProperties)
                          : undefined
                      }
                      onClick={() => {
                        if (exitingKind) return;
                        soundEngine.playTap();
                        setLightboxExp(exp);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !exitingKind) {
                          e.preventDefault();
                          soundEngine.playTap();
                          setLightboxExp(exp);
                        }
                      }}
                    >
                      {coverPhoto ? (
                        <img
                          src={coverPhoto}
                          alt={exp.nombre}
                          loading="lazy"
                          className="album-tile-img"
                        />
                      ) : (
                        <div className={`album-tile-placeholder ${isHigh ? 'is-doru' : ''}`}>
                          <div className="album-tile-placeholder-bg" aria-hidden="true">
                            <DoruletLogo size={76} mode="static" />
                          </div>
                          <div className="album-tile-placeholder-icon">
                            <AppIcon name={exp.category_icon} size={24} />
                          </div>
                        </div>
                      )}

                      <div className="album-tile-scrim" aria-hidden="true" />

                      <div className="album-tile-top">
                        <div className="album-tile-top-left">
                          {isHigh ? (
                            <span className="album-tile-doru-pill">
                              <DoruletLogo size={12} mode="static" />
                              <span>Doru</span>
                            </span>
                          ) : (
                            <span className="album-tile-rank tabular">#{idx + 1}</span>
                          )}
                          {expPhotos.length > 1 && (
                            <span className="album-tile-photos tabular" title={`${expPhotos.length} fotos`}>
                              <Images size={11} strokeWidth={2} /> {expPhotos.length}
                            </span>
                          )}
                        </div>

                        <span className={`album-tile-score tabular ${isHigh ? 'is-doru' : ''}`}>
                          <Star size={11} strokeWidth={2} fill={isHigh ? 'currentColor' : 'none'} />
                          {exp.puntaje.toFixed(1)}
                        </span>
                      </div>

                      <div className="album-tile-bottom">
                        <h3 className="album-tile-title">{exp.nombre}</h3>
                        <div className="album-tile-meta">
                          <span className="album-tile-cat">
                            <AppIcon name={exp.category_icon} size={11} />
                            <span className="truncate">{exp.categoria}</span>
                          </span>
                          <span className="album-tile-date tabular">{exp.fecha.slice(5)}</span>
                        </div>
                        {isSharedOrbit && exp.author_name && (
                          <span className="album-tile-author truncate">Por {exp.author_name}</span>
                        )}
                      </div>
                    </article>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div key="album-list" className="exp-grid album-view-switch-in">
            {experiences.map((exp, idx) => {
              const isHigh = exp.puntaje >= 9.0;
              const tags = exp.etiquetas
                ? exp.etiquetas
                    .split(',')
                    .map((t) => t.trim())
                    .filter(Boolean)
                : [];
              const exitingKind = exitingMap[exp.id];
              const isJustSaved = highlightedExpId === exp.id;
              const isRestored = restoredExpId === exp.id;
              const expPhotos = parsePhotos(exp.foto);
              const coverPhoto = expPhotos[0] || '';

              return (
                <div
                  key={exp.id}
                  data-exp-id={exp.id}
                  className={`exp-card-slot ${
                    exitingKind === 'recuerdo'
                      ? 'slot-exit-recuerdo'
                      : exitingKind === 'doru'
                      ? 'slot-exit-doru'
                      : ''
                  } ${isRestored ? 'slot-restored' : ''}`}
                >
                  <div className="exp-card-slot-inner">
                    <article
                      className={`exp-card ${!exitingKind && !isRestored ? 'stagger-in' : ''} ${
                        isHigh ? 'exp-card-doru' : ''
                      } ${isJustSaved ? 'exp-card-just-saved' : ''} ${
                        exitingKind === 'recuerdo'
                          ? 'card-exit-recuerdo'
                          : exitingKind === 'doru'
                          ? 'card-exit-doru'
                          : ''
                      } ${isRestored ? 'card-restored' : ''}`}
                      style={
                        !exitingKind && !isRestored
                          ? ({ '--stagger-i': Math.min(idx, 10) } as React.CSSProperties)
                          : undefined
                      }
                    >
                      {/* Symmetric Doru Dissolve: Dimming Star (-45deg) + 12 Stardust Particles dispersing to edges */}
                      {exitingKind === 'doru' && (
                        <div className="doru-exit-veil" aria-hidden="true">
                          <div className="doru-exit-star-wrap">
                            <DoruletLogo size={56} mode="static" className="doru-exit-star-svg" />
                          </div>
                          <div className="doru-stardust-field">
                            {[
                              { dx: '-145px', dy: '-54px', s: 5, d: 100 },
                              { dx: '148px', dy: '-48px', s: 4.5, d: 115 },
                              { dx: '-160px', dy: '-14px', s: 4, d: 130 },
                              { dx: '156px', dy: '-10px', s: 5.5, d: 120 },
                              { dx: '-135px', dy: '28px', s: 4, d: 145 },
                              { dx: '142px', dy: '34px', s: 4.5, d: 135 },
                              { dx: '-115px', dy: '-76px', s: 3.5, d: 155 },
                              { dx: '118px', dy: '-72px', s: 4, d: 140 },
                              { dx: '-128px', dy: '62px', s: 3.5, d: 160 },
                              { dx: '126px', dy: '66px', s: 4, d: 150 },
                              { dx: '-92px', dy: '-30px', s: 3.5, d: 110 },
                              { dx: '96px', dy: '18px', s: 3.5, d: 125 },
                            ].map((p, n) => (
                              <span
                                key={n}
                                className="doru-stardust-dot"
                                style={
                                  {
                                    '--dx': p.dx,
                                    '--dy': p.dy,
                                    '--ds': `${p.s}px`,
                                    '--dd': `${p.d}ms`,
                                  } as React.CSSProperties
                                }
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      {coverPhoto && (
                        <div
                          className="exp-photo-wrap exp-photo-clickable"
                          onClick={() => {
                            soundEngine.playTap();
                            setLightboxExp(exp);
                          }}
                        >
                          <img src={coverPhoto} alt={exp.nombre} loading="lazy" />
                          {isHigh && (
                            <span className="doru-photo-stamp">
                              <DoruletLogo size={14} mode="static" /> Doru
                            </span>
                          )}
                          {expPhotos.length > 1 && (
                            <span className="photo-count-badge tabular">
                              <Images size={12} strokeWidth={1.75} /> {expPhotos.length} fotos
                            </span>
                          )}
                          <span className="exp-photo-hint">
                            <Expand size={12} strokeWidth={1.75} /> Ver galería
                          </span>
                        </div>
                      )}

                      <div className="exp-card-body">
                        <div className="exp-header">
                          <div className="exp-title-block">
                            <span className="exp-rank tabular">#{idx + 1}</span>
                            <h3>{exp.nombre}</h3>
                          </div>
                          <div className="exp-header-right">
                            {isHigh && (
                              <span className="doru-seal-badge">
                                <DoruletLogo size={16} mode="static" /> Doru
                              </span>
                            )}
                            <div
                              className={`score-pill tabular ${
                                isHigh ? 'score-pill-high' : 'score-pill-neutral'
                              }`}
                            >
                              <Star size={13} strokeWidth={1.75} fill={isHigh ? 'currentColor' : 'none'} />
                              <span>{exp.puntaje.toFixed(1)}</span>
                            </div>
                          </div>
                        </div>

                        {exp.direccion && (
                          <div className="exp-address">
                            <MapPin size={14} strokeWidth={1.75} />
                            <span>{exp.direccion}</span>
                          </div>
                        )}

                        <div className="exp-badges">
                          <span className="pill pill-cat">
                            <AppIcon name={exp.category_icon} size={12} /> {exp.categoria}
                          </span>
                          <span className="pill pill-date tabular">
                            <Calendar size={12} strokeWidth={1.75} />{' '}
                            {formatShortDate(exp.fecha, lang)}
                          </span>
                          {exp.razon_especial && (
                            <span className="pill pill-occasion">
                              <Sparkles size={12} strokeWidth={1.75} /> {exp.razon_especial}
                            </span>
                          )}
                          {exp.compania && (
                            <span className="pill pill-company">
                              <Users size={12} strokeWidth={1.75} />{' '}
                              {exp.compania === 'Solo' && exp.quien_fue
                                ? `Solo • ${exp.quien_fue}`
                                : exp.compania}
                            </span>
                          )}
                          {exp.monto != null && (
                            <span className="pill pill-cost tabular">
                              <Coins size={12} strokeWidth={1.75} />{' '}
                              {formatMoney(exp.monto, exp.moneda)}
                            </span>
                          )}
                          {exp.rango_costo && (
                            <span className="pill pill-cost">{exp.rango_costo}</span>
                          )}
                          {exp.volveria && (
                            <span className="pill pill-return">
                              <Repeat size={11} strokeWidth={1.75} /> {exp.volveria}
                            </span>
                          )}
                        </div>

                        {exp.comentarios && (
                          <blockquote className="exp-comment">“{exp.comentarios}”</blockquote>
                        )}

                        {tags.length > 0 && (
                          <div className="exp-tags">
                            {tags.map((t) => (
                              <span key={t} className="tag-chip">
                                #{t}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="exp-actions">
                          {isSharedOrbit && exp.author_name && (
                            <span className="exp-author-pill">Por {exp.author_name}</span>
                          )}

                          {exp.can_edit !== false && (
                            <>
                              <button
                                type="button"
                                className="action-btn"
                                onClick={() => {
                                  soundEngine.playTap();
                                  onEdit(exp);
                                }}
                                disabled={!!exitingKind}
                              >
                                <Edit3 size={14} strokeWidth={1.75} /> Editar
                              </button>

                              <button
                                type="button"
                                className="action-btn action-muted action-delete-trigger"
                                onClick={() => onDelete(exp)}
                                disabled={!!exitingKind}
                              >
                                <Trash2 size={14} strokeWidth={1.75} /> Eliminar
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </article>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <PhotoLightbox
        experience={lightboxExp}
        allExperiences={allExperiences ?? experiences}
        navigationList={experiences}
        onSelectExperience={(exp) => setLightboxExp(exp)}
        onEdit={onEdit}
        onDelete={onDelete}
        onClose={() => setLightboxExp(null)}
      />
    </div>
  );
};
