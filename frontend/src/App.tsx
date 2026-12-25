import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Plus, Settings, Sparkles, Trophy } from 'lucide-react';
import { ApiError, api } from './api';
import type {
  AnalyticsData,
  Category,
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

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('ranking');
  const [locked, setLocked] = useState(false);
  const [booting, setBooting] = useState(true);
  const [bootMessage, setBootMessage] = useState('Conectando con CookUp...');
  const [health, setHealth] = useState<HealthInfo | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [experiences, setExperiences] = useState<Experience[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [zones, setZones] = useState<ZoneOption[]>([]);

  // Filters
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [minScore, setMinScore] = useState(1.0);
  const [selectedReason, setSelectedReason] = useState('Todas');
  const [sortBy, setSortBy] = useState('score_desc');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExp, setEditingExp] = useState<Experience | null>(null);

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
      const [cats, an, zns] = await Promise.all([
        api.listCategories(),
        api.analytics(),
        api.zones(),
      ]);
      setCategories(cats);
      setAnalytics(an);
      setZones(zns);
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

  // Initial boot (handles Azure SQL Serverless AutoPause cold start gracefully)
  useEffect(() => {
    let active = true;
    const slowTimer = window.setTimeout(() => {
      if (active) {
        setBootMessage('Despertando base de datos en Azure SQL Serverless (unos segundos)...');
      }
    }, 3500);

    (async () => {
      try {
        const h = await api.health();
        if (!active) return;
        setHealth(h);
        await refreshAll();
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          setLocked(true);
        } else {
          notify('No se pudo conectar al servidor API. Verifica que el backend esté activo.', 'error');
        }
      } finally {
        window.clearTimeout(slowTimer);
        if (active) setBooting(false);
      }
    })();

    return () => {
      active = false;
      window.clearTimeout(slowTimer);
    };
  }, [notify, refreshAll]);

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

  if (booting) {
    return (
      <div className="boot-screen">
        <div className="boot-spinner" />
        <h1>✨ CookUp</h1>
        <p>{bootMessage}</p>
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

        <div className="content-container">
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

          {activeTab === 'wrapped' && <WrappedView />}

          {activeTab === 'settings' && (
            <SettingsView
              categories={categories}
              health={health}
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
