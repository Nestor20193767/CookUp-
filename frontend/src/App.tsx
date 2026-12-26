import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Plus, Settings, Sparkles, Trophy } from 'lucide-react';
import { ApiError, api } from './api';
import type {
  AnalyticsData,
  Category,
  CurrencyCode,
  Experience,
  ExperiencePayload,
  HealthInfo,
  ZoneOption,
} from './types';
import { AnalyticsView } from './components/AnalyticsView';
import { ExperienceModal } from './components/ExperienceModal';
import { PinGate } from './components/PinGate';
import { RankingView } from './components/RankingView';
import { SettingsView } from './components/SettingsView';
import { WrappedView } from './components/WrappedView';

type TabKey = 'ranking' | 'analytics' | 'wrapped' | 'settings';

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
  const monthIdx = now.getMonth(); // 0-11
  const day = now.getDate();
  const lastDayOfMonth = new Date(year, monthIdx + 1, 0).getDate();

  if (monthIdx === 11 && day === 31) {
    return {
      kind: 'annual',
      storageKey: `cookup_seen_wrap_annual_${year}`,
      badge: `🎆 31 DE DICIEMBRE • CIERRE ${year}`,
      title: `¡Tu CookUp Wrapped Anual ${year} ya está listo!`,
      subtitle: 'Revivan sus mejores momentos, cartas de fotos, cumbres y logros de todo el año.',
      cta: 'Ver Wrapped Anual',
    };
  }

  if (day === lastDayOfMonth) {
    const ym = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
    const monthName = ES_MONTHS[monthIdx];
    return {
      kind: 'monthly',
      storageKey: `cookup_seen_wrap_monthly_${ym}`,
      badge: `✨ CIERRE DE ${monthName.toUpperCase()}`,
      title: `¡Llegó el último día de ${monthName}!`,
      subtitle: 'Su CookUp Wrapped Mensual está listo con sus fotos, podio y medallas del mes.',
      cta: 'Ver Wrapped del Mes',
    };
  }

  return null;
}

const LOADING_TIPS = [
  {
    emoji: '✨',
    title: 'Preparando sus mejores recuerdos...',
    tip: 'Toca el botón dorado + para guardar una cita, restaurante o escapada en segundos.',
  },
  {
    emoji: '👑',
    title: 'Ordenando el podio VIP...',
    tip: 'Las experiencias con 9.0 o más brillan con borde dorado y suben al podio de honor.',
  },
  {
    emoji: '📸',
    title: 'Buscando sus momentos favoritos...',
    tip: 'Puedes añadir una foto en cada experiencia para revivir el lugar cuando quieran.',
  },
  {
    emoji: '🎆',
    title: 'Alistando su CookUp Wrapped...',
    tip: 'En la pestaña Wrapped pueden ver su resumen del mes, el Top 5 y medallas desbloqueadas.',
  },
  {
    emoji: '📍',
    title: 'Cargando sus zonas y ocasiones...',
    tip: 'Usa la ocasión especial (Aniversario, Cita Romántica, Antojo...) para filtrar recuerdos fácilmente.',
  },
  {
    emoji: '📱',
    title: 'Casi listo, un momentito más...',
    tip: 'Tip: agrega CookUp a la pantalla de inicio de tu celular para abrirla como una app.',
  },
];

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('ranking');
  const [locked, setLocked] = useState(false);
  const [booting, setBooting] = useState(true);
  const [tipIndex, setTipIndex] = useState(0);
  const [bootFailed, setBootFailed] = useState(false);
  const [health, setHealth] = useState<HealthInfo | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [experiences, setExperiences] = useState<Experience[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [zones, setZones] = useState<ZoneOption[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>('PEN');

  // Filters
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [minScore, setMinScore] = useState(1.0);
  const [selectedReason, setSelectedReason] = useState('Todas');
  const [sortBy, setSortBy] = useState('score_desc');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExp, setEditingExp] = useState<Experience | null>(null);

  // Automatic Month-End & Dec-31 Wrapped Celebration
  const [specialWrap, setSpecialWrap] = useState<SpecialWrapEvent | null>(null);
  const [wrappedMode, setWrappedMode] = useState<'monthly' | 'annual'>('monthly');
  const [autoLaunchStory, setAutoLaunchStory] = useState(false);

  useEffect(() => {
    const evt = getTodaySpecialWrap();
    if (evt && !localStorage.getItem(evt.storageKey)) {
      setSpecialWrap(evt);
    }
  }, []);

  // Toast
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const notify = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3400);
  }, []);

  const fetchExperiences = useCallback(async () => {
    const items = await api.listExperiences({
      category_id: selectedCategoryId,
      min_score: minScore,
      razon_especial: selectedReason,
      search: searchQuery,
      sort_by: sortBy,
    });
    setExperiences(items);
  }, [selectedCategoryId, minScore, selectedReason, searchQuery, sortBy]);

  const refreshAll = useCallback(async () => {
    try {
      const [cats, an, zns, st] = await Promise.all([
        api.listCategories(),
        api.analytics(),
        api.zones(),
        api.getSettings(),
      ]);
      setCategories(cats);
      setAnalytics(an);
      setZones(zns);
      setCurrency(st.currency);
      await fetchExperiences();
      setLocked(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setLocked(true);
      } else {
        throw err;
      }
    }
  }, [fetchExperiences]);

  // Rotate friendly non-technical tips while loading
  useEffect(() => {
    if (!booting) return;
    const interval = window.setInterval(() => {
      setTipIndex((prev) => (prev + 1) % LOADING_TIPS.length);
    }, 3400);
    return () => window.clearInterval(interval);
  }, [booting]);

  const bootApp = useCallback(async () => {
    setBooting(true);
    setBootFailed(false);
    const maxAttempts = 5;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const h = await api.health();
        setHealth(h);
        await refreshAll();
        setBooting(false);
        return;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setLocked(true);
          setBooting(false);
          return;
        }
        if (attempt < maxAttempts) {
          await new Promise((r) => window.setTimeout(r, 4000));
        }
      }
    }

    setBootFailed(true);
    setBooting(false);
  }, [refreshAll]);

  // Initial boot (handles cold wake-up seamlessly with friendly tips)
  useEffect(() => {
    bootApp();
  }, [bootApp]);

  // Refetch experiences when filters change
  useEffect(() => {
    if (booting || locked) return;
    const debounce = window.setTimeout(() => {
      fetchExperiences().catch((err) => {
        if (err instanceof ApiError && err.status === 401) setLocked(true);
      });
    }, 180);
    return () => window.clearTimeout(debounce);
  }, [booting, locked, fetchExperiences]);

  const handleSaveExperience = async (payload: ExperiencePayload, editingId?: string) => {
    if (editingId) {
      await api.updateExperience(editingId, payload);
      notify(`"${payload.nombre}" actualizada.`);
    } else {
      await api.createExperience(payload);
      notify(`"${payload.nombre}" guardada en tu ranking VIP.`);
    }
    await refreshAll();
  };

  const handleDeleteExperience = async (exp: Experience) => {
    try {
      await api.deleteExperience(exp.id);
      await refreshAll();
      notify(`"${exp.nombre}" eliminada.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al eliminar', 'error');
    }
  };

  const handleQuickCreateCategory = async (name: string): Promise<Category | null> => {
    try {
      const created = await api.createCategory(name);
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
      notify(
        saved.currency === 'PEN'
          ? 'Moneda guardada: Soles (S/)'
          : 'Moneda guardada: Dólares ($)'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo guardar la moneda', 'error');
    }
  };

  if (booting) {
    const currentTip = LOADING_TIPS[tipIndex];
    return (
      <div className="boot-screen">
        <div className="boot-card">
          <div className="boot-spinner" />
          <h1>✨ CookUp</h1>
          <p className="boot-subtitle">{currentTip.title}</p>
          <div key={tipIndex} className="boot-tip-box">
            <span className="boot-tip-emoji">{currentTip.emoji}</span>
            <p>{currentTip.tip}</p>
          </div>
          <div className="boot-dots" aria-hidden="true">
            {LOADING_TIPS.map((_, i) => (
              <span key={i} className={`boot-dot ${i === tipIndex ? 'active' : ''}`} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (bootFailed) {
    return (
      <div className="boot-screen">
        <div className="boot-card">
          <div className="empty-emoji">🌙</div>
          <h1>CookUp está despertando</h1>
          <p className="boot-subtitle">
            Tardó un poquito más de lo normal en abrir sus recuerdos. Toca el botón para intentarlo otra vez.
          </p>
          <button type="button" className="btn-gold full-width mt-12" onClick={bootApp}>
            Volver a intentar ✨
          </button>
        </div>
      </div>
    );
  }

  if (locked) {
    return (
      <PinGate
        onUnlocked={async () => {
          setBooting(true);
          try {
            await refreshAll();
          } finally {
            setBooting(false);
          }
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      {/* Desktop Sidebar Navigation */}
      <aside className="desktop-sidebar">
        <div className="brand-block">
          <div className="brand-logo">⭐</div>
          <div>
            <h1>CookUp</h1>
            <span>Rankings & Momentos VIP</span>
          </div>
        </div>

        <button
          type="button"
          className="btn-gold full-width sidebar-cta"
          onClick={() => {
            setEditingExp(null);
            setModalOpen(true);
          }}
        >
          <Plus size={18} /> Nueva Experiencia
        </button>

        <nav className="sidebar-nav">
          <button
            type="button"
            className={`nav-item ${activeTab === 'ranking' ? 'active' : ''}`}
            onClick={() => setActiveTab('ranking')}
          >
            <Trophy size={18} /> Rankings
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'analytics' ? 'active' : ''}`}
            onClick={() => setActiveTab('analytics')}
          >
            <BarChart3 size={18} /> Analytics
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'wrapped' ? 'active' : ''}`}
            onClick={() => setActiveTab('wrapped')}
          >
            <Sparkles size={18} /> Wrapped
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <Settings size={18} /> Gestión
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="mini-stat">
            <span>Total registros</span>
            <strong>{analytics?.summary.total ?? 0}</strong>
          </div>
          <div className="mini-stat">
            <span>Promedio global</span>
            <strong>⭐ {(analytics?.summary.avg_score ?? 0).toFixed(2)}</strong>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="main-content">
        {/* Mobile Top Bar */}
        <header className="mobile-header">
          <div className="mobile-brand">
            <span className="mobile-star">⭐</span>
            <div>
              <h1>CookUp</h1>
              <span>{analytics?.summary.total ?? 0} recuerdos VIP</span>
            </div>
          </div>
          <div className="header-avg-pill">
            ⭐ {(analytics?.summary.avg_score ?? 0).toFixed(1)}
          </div>
        </header>

        <div key={activeTab} className="content-container view-transition">
          {/* Automatic Celebration Banner on Last Day of Month & Dec 31 */}
          {specialWrap && activeTab !== 'wrapped' && (analytics?.summary.total ?? 0) > 0 && (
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
                  ▶ {specialWrap.cta}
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

          {activeTab === 'ranking' && (
            <RankingView
              categories={categories}
              experiences={experiences}
              summary={analytics?.summary ?? null}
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
              onEdit={(exp) => {
                setEditingExp(exp);
                setModalOpen(true);
              }}
              onDelete={handleDeleteExperience}
              onOpenCreate={() => {
                setEditingExp(null);
                setModalOpen(true);
              }}
            />
          )}

          {activeTab === 'analytics' && <AnalyticsView data={analytics} />}

          {activeTab === 'wrapped' && (
            <WrappedView
              initialMode={wrappedMode}
              autoStartStory={autoLaunchStory}
              onStoryAutoStarted={() => setAutoLaunchStory(false)}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              categories={categories}
              health={health}
              currency={currency}
              onChangeCurrency={handleChangeCurrency}
              onRefresh={refreshAll}
              onNotify={notify}
              onLockedOut={() => setLocked(true)}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Tab Bar (Thumb-friendly native app feel) */}
      <nav className="mobile-bottom-nav" aria-label="Navegación principal">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'ranking' ? 'active' : ''}`}
          onClick={() => setActiveTab('ranking')}
        >
          <Trophy size={20} />
          <span>Ranking</span>
        </button>

        <button
          type="button"
          className={`tab-btn ${activeTab === 'analytics' ? 'active' : ''}`}
          onClick={() => setActiveTab('analytics')}
        >
          <BarChart3 size={20} />
          <span>Gráficos</span>
        </button>

        <button
          type="button"
          className="fab-add-btn"
          aria-label="Agregar experiencia"
          onClick={() => {
            setEditingExp(null);
            setModalOpen(true);
          }}
        >
          <Plus size={26} strokeWidth={2.6} />
        </button>

        <button
          type="button"
          className={`tab-btn ${activeTab === 'wrapped' ? 'active' : ''}`}
          onClick={() => setActiveTab('wrapped')}
        >
          <Sparkles size={20} />
          <span>Wrapped</span>
        </button>

        <button
          type="button"
          className={`tab-btn ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          <Settings size={20} />
          <span>Ajustes</span>
        </button>
      </nav>

      {/* Create / Edit Bottom Sheet Modal */}
      <ExperienceModal
        isOpen={modalOpen}
        categories={categories}
        zones={zones}
        defaultCurrency={currency}
        editing={editingExp}
        onClose={() => {
          setModalOpen(false);
          setEditingExp(null);
        }}
        onSave={handleSaveExperience}
        onQuickCreateCategory={handleQuickCreateCategory}
      />

      {/* Toast Notification */}
      {toast && (
        <div className={`toast-pill ${toast.type === 'error' ? 'toast-error' : ''}`}>
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default App;
