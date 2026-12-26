import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Edit3,
  MapPin,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { AnalyticsSummary, Category, Experience } from '../types';
import { PhotoLightbox } from './PhotoLightbox';

interface RankingViewProps {
  categories: Category[];
  experiences: Experience[];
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
}

export const RankingView: React.FC<RankingViewProps> = ({
  categories,
  experiences,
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
}) => {
  const [showFilters, setShowFilters] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [lightboxExp, setLightboxExp] = useState<Experience | null>(null);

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

  return (
    <div className="view-stack">
      {/* Compact KPI Strip */}
      {summary && (
        <section className="kpi-grid">
          <div className="kpi-card kpi-gold">
            <span className="kpi-label">👑 Top #1</span>
            <strong className="kpi-value truncate">
              {summary.top_experience ? summary.top_experience.nombre : 'Sin registros'}
            </strong>
            <span className="kpi-sub">
              {summary.top_experience
                ? `⭐ ${summary.top_experience.puntaje.toFixed(1)} • ${summary.top_experience.categoria}`
                : 'Agrega tu primer favorito'}
            </span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">⭐ Promedio</span>
            <strong className="kpi-value">
              {summary.avg_score.toFixed(2)} <small>/10</small>
            </strong>
            <span className="kpi-sub">{summary.total} experiencias guardadas</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">✨ Ocasión Top</span>
            <strong className="kpi-value truncate">
              {summary.top_reason ? summary.top_reason.name : '—'}
            </strong>
            <span className="kpi-sub">
              {summary.top_reason ? `${summary.top_reason.count} veces` : 'Sin datos'}
            </span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">🔄 Volverían</span>
            <strong className="kpi-value">{summary.would_return_pct}%</strong>
            <span className="kpi-sub">
              {summary.latest_date ? `Última: ${summary.latest_date}` : 'Sin fechas'}
            </span>
          </div>
        </section>
      )}

      {/* Horizontal Scrollable Category Chips (Thumb-Friendly Mobile) */}
      <section className="chip-rail" aria-label="Categorías">
        <button
          type="button"
          className={`cat-chip ${selectedCategoryId === null ? 'active' : ''}`}
          onClick={() => onSelectCategory(null)}
        >
          <span>🌟 Todas</span>
          <span className="chip-count">{summary?.total ?? experiences.length}</span>
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`cat-chip ${selectedCategoryId === cat.id ? 'active' : ''}`}
            onClick={() => onSelectCategory(cat.id)}
          >
            <span>
              {cat.icon} {cat.name}
            </span>
            <span className="chip-count">{cat.count}</span>
          </button>
        ))}
      </section>

      {/* Search + Filter Toggle Bar */}
      <section className="search-bar-row">
        <div className="search-input-wrap">
          <Search size={18} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar lugar, distrito, etiqueta o reseña..."
          />
          {searchQuery && (
            <button
              type="button"
              className="icon-clear-btn"
              onClick={() => onSearchChange('')}
              aria-label="Limpiar búsqueda"
            >
              <X size={16} />
            </button>
          )}
        </div>
        <button
          type="button"
          className={`filter-toggle-btn ${showFilters || activeFiltersCount > 0 ? 'active' : ''}`}
          onClick={() => setShowFilters((v) => !v)}
        >
          <SlidersHorizontal size={18} />
          <span>Filtros</span>
          {activeFiltersCount > 0 && <span className="filter-dot">{activeFiltersCount}</span>}
        </button>
      </section>

      {/* Expandable Filter Panel */}
      {showFilters && (
        <section className="filter-panel">
          <div className="filter-field">
            <label>
              Puntaje mínimo: <strong>{minScore.toFixed(1)} ⭐</strong>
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
            <label>Ocasión Especial</label>
            <select value={selectedReason} onChange={(e) => onReasonChange(e.target.value)}>
              {reasons.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-field">
            <label>Ordenar por</label>
            <select value={sortBy} onChange={(e) => onSortByChange(e.target.value)}>
              <option value="score_desc">Mejor puntaje primero</option>
              <option value="date_desc">Más recientes primero</option>
              <option value="date_asc">Más antiguas primero</option>
              <option value="score_asc">Menor puntaje primero</option>
            </select>
          </div>

          {activeFiltersCount > 0 && (
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                onMinScoreChange(1.0);
                onReasonChange('Todas');
                onSortByChange('score_desc');
              }}
            >
              <RotateCcw size={14} /> Restablecer
            </button>
          )}
        </section>
      )}

      {/* Gold / Silver / Bronze Podium */}
      {topThree.length >= 2 && (
        <section className="podium-section">
          <div className="section-heading">
            <h2>🎖️ Podio de Honor</h2>
          </div>
          <div className="podium-grid">
            {/* Silver #2 */}
            {topThree[1] && (
              <article className="podium-card podium-silver podium-rise-2" onClick={() => onEdit(topThree[1])}>
                <div className="podium-medal">🥈</div>
                <div className="podium-rank">#2</div>
                <h3 className="podium-name">{topThree[1].nombre}</h3>
                <div className="score-pill">{topThree[1].puntaje.toFixed(1)}</div>
                <p className="podium-meta">{topThree[1].categoria}</p>
              </article>
            )}

            {/* Gold #1 */}
            {topThree[0] && (
              <article className="podium-card podium-gold podium-rise-1" onClick={() => onEdit(topThree[0])}>
                <div className="podium-medal">👑</div>
                <div className="podium-rank">#1 CAMPEÓN</div>
                <h3 className="podium-name">{topThree[0].nombre}</h3>
                <div className="score-pill score-pill-lg">
                  <Star size={14} fill="currentColor" /> {topThree[0].puntaje.toFixed(1)}
                </div>
                <p className="podium-meta">{topThree[0].categoria}</p>
                {topThree[0].direccion && (
                  <p className="podium-addr truncate">📍 {topThree[0].direccion}</p>
                )}
              </article>
            )}

            {/* Bronze #3 */}
            {topThree[2] && (
              <article className="podium-card podium-bronze podium-rise-3" onClick={() => onEdit(topThree[2])}>
                <div className="podium-medal">🥉</div>
                <div className="podium-rank">#3</div>
                <h3 className="podium-name">{topThree[2].nombre}</h3>
                <div className="score-pill">{topThree[2].puntaje.toFixed(1)}</div>
                <p className="podium-meta">{topThree[2].categoria}</p>
              </article>
            )}
          </div>
        </section>
      )}

      {/* Experience Cards List */}
      <section className="cards-section">
        <div className="section-heading">
          <h2>📋 Experiencias ({experiences.length})</h2>
        </div>

        {experiences.length === 0 ? (
          <div className="empty-state">
            <div className="empty-emoji">✨</div>
            <h3>
              {summary && summary.total === 0
                ? '¡Listos para estrenar CookUp!'
                : 'No hay experiencias con estos filtros'}
            </h3>
            <p>
              {summary && summary.total === 0
                ? 'Aún no tienen recuerdos guardados. Registren su primera cita, restaurante o escapada.'
                : 'Ajusta tu búsqueda o registra un nuevo momento inolvidable.'}
            </p>
            <button type="button" className="btn-gold" onClick={onOpenCreate}>
              + Registrar primera experiencia
            </button>
          </div>
        ) : (
          <div className="exp-grid">
            {experiences.map((exp, idx) => {
              const isGold = exp.puntaje >= 9.0;
              const tags = exp.etiquetas
                ? exp.etiquetas
                    .split(',')
                    .map((t) => t.trim())
                    .filter(Boolean)
                : [];
              const isConfirming = confirmDeleteId === exp.id;

              return (
                <article
                  key={exp.id}
                  className={`exp-card stagger-in ${isGold ? 'exp-card-gold' : ''}`}
                  style={{ '--stagger-i': Math.min(idx, 10) } as React.CSSProperties}
                >
                  {exp.foto && (
                    <div
                      className="exp-photo-wrap exp-photo-clickable"
                      onClick={() => setLightboxExp(exp)}
                    >
                      <img src={exp.foto} alt={exp.nombre} loading="lazy" />
                      <span className="exp-photo-hint">🔍 Ver foto</span>
                    </div>
                  )}

                  <div className="exp-card-body">
                    <div className="exp-header">
                      <div className="exp-title-block">
                        <span className="exp-rank">#{idx + 1}</span>
                        <h3>{exp.nombre}</h3>
                      </div>
                      <div className="score-pill">
                        <Star size={13} fill="currentColor" />
                        <span>{exp.puntaje.toFixed(1)}</span>
                      </div>
                    </div>

                    {exp.direccion && (
                      <div className="exp-address">
                        <MapPin size={14} />
                        <span>{exp.direccion}</span>
                      </div>
                    )}

                    <div className="exp-badges">
                      <span className="pill pill-cat">
                        {exp.category_icon} {exp.categoria}
                      </span>
                      <span className="pill pill-date">
                        <Calendar size={12} /> {exp.fecha}
                      </span>
                      {exp.razon_especial && (
                        <span className="pill pill-occasion">✨ {exp.razon_especial}</span>
                      )}
                      {exp.compania && (
                        <span className="pill pill-company">
                          <Users size={12} />{' '}
                          {exp.compania === 'Solo' && exp.quien_fue
                            ? `Solo • ${exp.quien_fue}`
                            : exp.compania}
                        </span>
                      )}
                      {exp.monto != null && (
                        <span className="pill pill-cost">
                          💵 {exp.moneda === 'USD' ? '$' : 'S/'} {exp.monto.toFixed(2)}
                        </span>
                      )}
                      {exp.rango_costo && (
                        <span className="pill pill-cost">{exp.rango_costo}</span>
                      )}
                      {exp.volveria && (
                        <span className="pill pill-return">{exp.volveria}</span>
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
                      <button
                        type="button"
                        className="action-btn"
                        onClick={() => onEdit(exp)}
                      >
                        <Edit3 size={14} /> Editar
                      </button>

                      {isConfirming ? (
                        <div className="confirm-delete-row">
                          <button
                            type="button"
                            className="action-btn action-danger"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDelete(exp);
                            }}
                          >
                            Confirmar borrar
                          </button>
                          <button
                            type="button"
                            className="action-btn"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="action-btn action-muted"
                          onClick={() => setConfirmDeleteId(exp.id)}
                        >
                          <Trash2 size={14} /> Eliminar
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      <PhotoLightbox experience={lightboxExp} onClose={() => setLightboxExp(null)} />
    </div>
  );
};
