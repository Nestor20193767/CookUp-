import React, { useEffect, useState } from 'react';
import { Calendar, MapPin, Sparkles, Star } from 'lucide-react';
import { api } from '../api';
import type { RecapData } from '../types';

export const WrappedView: React.FC = () => {
  const [mode, setMode] = useState<'monthly' | 'annual'>('monthly');
  const [period, setPeriod] = useState<string | undefined>(undefined);
  const [recap, setRecap] = useState<RecapData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .recap(mode, period)
      .then((res) => {
        if (!active) return;
        setRecap(res);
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

  const handleModeSwitch = (nextMode: 'monthly' | 'annual') => {
    setMode(nextMode);
    setPeriod(undefined);
  };

  return (
    <div className="view-stack">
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
                {p}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="loading-card">Generando tu CookUp Wrapped...</div>
      ) : !recap || recap.total === 0 ? (
        <div className="empty-state">
          <div className="empty-emoji">✨</div>
          <h3>Aún no hay recuerdos en este periodo</h3>
          <p>Registra salidas y experiencias para desbloquear tu Wrapped.</p>
        </div>
      ) : (
        <>
          {/* Spotify Wrapped Hero */}
          <section className={`wrapped-hero ${mode === 'annual' ? 'wrapped-annual' : ''}`}>
            <div className="wrapped-eyebrow">
              <Sparkles size={15} />
              <span>
                {mode === 'monthly'
                  ? `COOKUP WRAPPED • MES ${recap.selected_period}`
                  : `COOKUP WRAPPED • AÑO ${recap.selected_period}`}
              </span>
            </div>

            <div className="wrapped-big-stat">
              {recap.total} {recap.total === 1 ? 'Momento' : 'Momentos'} Inolvidables
            </div>

            <p className="wrapped-summary">
              Promedio de disfrute: <strong>⭐ {recap.avg_score.toFixed(2)} / 10</strong> en{' '}
              <strong>{recap.categories_explored}</strong> categoría(s).
              <br />
              Ocasión estrella: <strong>✨ {recap.top_reason}</strong>
              {recap.top_zone ? (
                <>
                  {' '}
                  • Zona favorita: <strong>📍 {recap.top_zone}</strong>
                </>
              ) : null}
            </p>
          </section>

          {/* Dynamic Unlocked Medals */}
          <section>
            <div className="section-heading">
              <h2>🏅 Medallas Desbloqueadas</h2>
            </div>
            <div className="badges-grid">
              {recap.badges.map((b) => (
                <article
                  key={b.title}
                  className="medal-card"
                  style={{ borderColor: `${b.color}55` }}
                >
                  <div className="medal-icon">{b.icon}</div>
                  <h3 style={{ color: b.color }}>{b.title}</h3>
                  <p>{b.desc}</p>
                </article>
              ))}
            </div>
          </section>

          {/* Top 5 of the Period */}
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
                  className={`wrapped-item ${idx === 0 ? 'wrapped-item-king' : ''}`}
                >
                  <div className="wrapped-rank">
                    {idx === 0 ? '👑' : `#${idx + 1}`}
                  </div>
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
    </div>
  );
};
