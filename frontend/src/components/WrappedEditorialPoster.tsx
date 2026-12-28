import React from 'react';
import { Award, MapPin, Orbit, Sparkles, Star } from 'lucide-react';
import type { RecapData } from '../types';
import { getCoverPhoto } from '../utils/photos';
import { DoruletLogo } from './DoruletLogo';
import { UserAvatar } from './UserAvatar';

interface WrappedEditorialPosterProps {
  posterRef: React.RefObject<HTMLDivElement>;
  mode: 'monthly' | 'annual';
  periodTitle: string;
  recap: RecapData;
  spentSummary: string[];
}

const POSTER_STARS = [
  { top: '6%', left: '12%', s: 2.5 },
  { top: '9%', left: '84%', s: 2 },
  { top: '16%', left: '92%', s: 3 },
  { top: '22%', left: '7%', s: 2 },
  { top: '48%', left: '6%', s: 2.5 },
  { top: '52%', left: '93%', s: 2 },
  { top: '76%', left: '9%', s: 2.5 },
  { top: '82%', left: '89%', s: 2 },
  { top: '90%', left: '18%', s: 2 },
  { top: '92%', left: '79%', s: 2.5 },
];

/**
 * Dedicated 9:16 (360x640 -> exported at pixelRatio: 3 => crisp 1080x1920 Full HD!)
 * nocturnal editorial poster strictly aligned with BRAND_GUIDE.md:
 * - Always renders in rich #0E1320 nocturnal gallery palette (even in Light Mode)
 * - Uses 100% static 2D flat DoruletLogo (0deg) so the star is NEVER half-rotated
 * - Uses calibrated solid/gradient surfaces (zero backdrop-filter blur loss in PNG)
 */
export const WrappedEditorialPoster: React.FC<WrappedEditorialPosterProps> = ({
  posterRef,
  mode,
  periodTitle,
  recap,
  spentSummary,
}) => {
  const heroItem = recap.doru_of_period ?? recap.top_items?.[0] ?? null;
  const heroPhoto = heroItem ? getCoverPhoto(heroItem.foto) : '';
  const heroIsDoru = Boolean(heroItem && heroItem.puntaje >= 9.0);
  const blend = recap.orbit_blend ?? null;
  const unlockedCount = recap.badges?.length ?? 0;

  return (
    <div className="wrapped-poster-offscreen" aria-hidden="true">
      <div ref={posterRef} className="wep-canvas">
        {/* Background nocturnal halos & fine starfield (no blur filters lost on PNG export) */}
        <div className="wep-glow-gold" />
        <div className="wep-glow-indigo" />
        <div className="wep-starfield">
          {POSTER_STARS.map((st, idx) => (
            <span
              key={idx}
              className="wep-star-dot"
              style={{ top: st.top, left: st.left, width: `${st.s}px`, height: `${st.s}px` }}
            />
          ))}
        </div>

        {/* Fine 1px editorial inner frame */}
        <div className="wep-frame">
          {/* Header Eyebrow (Static 0deg flat 2D Dorulet Star) */}
          <div className="wep-header">
            <div className="wep-brand-pill">
              <DoruletLogo size={18} mode="static" />
              <span>
                {blend
                  ? `ÓRBITA ${blend.orbit_name.toUpperCase()} • ${periodTitle.toUpperCase()}`
                  : mode === 'annual'
                  ? `DORULET CONSTELACIÓN • ${periodTitle}`
                  : `DORULET WRAPPED • ${periodTitle.toUpperCase()}`}
              </span>
            </div>
            <h2 className="wep-title">
              {mode === 'annual' ? `Tu ${periodTitle} en recuerdos` : `Tu ${periodTitle}`}
            </h2>
          </div>

          {/* Featured Gallery Photo Card (or Elegant Star Emblem if no photo yet) */}
          {heroItem && (
            <div className={`wep-photo-card ${heroIsDoru ? 'is-doru' : ''}`}>
              {heroPhoto ? (
                <div className="wep-photo-media">
                  <img src={heroPhoto} alt={heroItem.nombre} />
                  <span className={`wep-score-chip tabular ${heroIsDoru ? 'is-doru' : ''}`}>
                    {heroIsDoru ? (
                      <DoruletLogo size={12} mode="static" />
                    ) : (
                      <Star size={11} strokeWidth={2} fill="currentColor" />
                    )}
                    <span>{heroItem.puntaje.toFixed(1)} / 10</span>
                  </span>
                </div>
              ) : (
                <div className="wep-photo-fallback">
                  <DoruletLogo size={42} mode="static" />
                  <span className={`wep-score-chip tabular ${heroIsDoru ? 'is-doru' : ''}`}>
                    {heroItem.puntaje.toFixed(1)} / 10
                  </span>
                </div>
              )}

              <div className="wep-photo-caption">
                <span className="wep-photo-kicker">
                  {heroIsDoru ? 'DORU #1 DEL PERIODO' : 'RECUERDO #1 DEL PERIODO'}
                </span>
                <strong>{heroItem.nombre}</strong>
                {heroItem.direccion && (
                  <span className="wep-photo-loc">
                    <MapPin size={10} strokeWidth={2} /> {heroItem.direccion}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Key Display Metrics (Plus Jakarta Sans ExtraBold tabular-nums) */}
          <div className="wep-metrics-row tabular">
            <div className="wep-metric-box">
              <strong>{recap.total}</strong>
              <span>{recap.total === 1 ? 'Recuerdo' : 'Recuerdos'}</span>
            </div>
            <div className="wep-metric-box is-gold">
              <strong>{recap.dorus_count}</strong>
              <span>{recap.dorus_count === 1 ? 'Doru' : 'Dorus'}</span>
            </div>
            <div className="wep-metric-box">
              <strong>{recap.avg_score.toFixed(1)}</strong>
              <span>Promedio</span>
            </div>
          </div>

          {/* Exigencia Personality Card */}
          <div className="wep-exigencia-strip">
            <div className="wep-exigencia-pct tabular">{recap.exigencia.ratio_pct}%</div>
            <div className="wep-exigencia-text">
              <span className="wep-exigencia-kicker">ÍNDICE DE EXIGENCIA</span>
              <strong>{recap.exigencia.label}</strong>
            </div>
          </div>

          {/* Orbit Blend Strip (when exporting a shared Órbita) */}
          {blend && blend.active_members.length > 0 && (
            <div className="wep-blend-strip">
              <div className="wep-blend-top">
                <span className="wep-blend-kicker">
                  <Orbit size={11} strokeWidth={2} /> BLEND DE {blend.orbit_name.toUpperCase()}
                </span>
                <div className="wep-blend-avatars">
                  {blend.members.slice(0, 5).map((m) => (
                    <UserAvatar
                      key={m.user_id}
                      name={m.display_name}
                      avatar={m.avatar}
                      color={m.avatar_color}
                      size={24}
                      ring
                    />
                  ))}
                </div>
              </div>
              <div className="wep-blend-bar">
                {blend.active_members.map((m) => (
                  <span
                    key={m.user_id}
                    style={{
                      width: `${Math.max(8, m.share_pct)}%`,
                      background: m.avatar_color || '#F2B84B',
                    }}
                  />
                ))}
              </div>
              <div className="wep-blend-legend tabular">
                {blend.active_members.slice(0, 4).map((m) => (
                  <span key={m.user_id}>
                    {m.first_name} {m.share_pct}%
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Extra Meta Chips (Top Zone / Medals / Spend) */}
          <div className="wep-meta-pills tabular">
            {recap.top_zone && (
              <span>
                <MapPin size={10} strokeWidth={2} /> {recap.top_zone}
              </span>
            )}
            {unlockedCount > 0 && (
              <span>
                <Award size={10} strokeWidth={2} /> {unlockedCount} medallas
              </span>
            )}
            {spentSummary[0] && (
              <span>
                <Sparkles size={10} strokeWidth={2} /> {spentSummary[0]}
              </span>
            )}
          </div>

          {/* Editorial Signature Footer */}
          <footer className="wep-footer">
            <div className="wep-footer-brand">
              <DoruletLogo size={16} mode="static" />
              <strong>DORULET</strong>
            </div>
            <span>Donde viven los recuerdos que querrás repetir.</span>
          </footer>
        </div>
      </div>
    </div>
  );
};
