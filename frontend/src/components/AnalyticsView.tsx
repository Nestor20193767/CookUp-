import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsData } from '../types';

interface AnalyticsViewProps {
  data: AnalyticsData | null;
}

const CHART_COLORS = ['#F59E0B', '#38BDF8', '#EC4899', '#10B981', '#A855F7', '#F97316'];

const tooltipStyle = {
  backgroundColor: '#0F172A',
  border: '1px solid rgba(245, 158, 11, 0.35)',
  borderRadius: '12px',
  color: '#F8FAFC',
  fontSize: '13px',
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ data }) => {
  if (!data || data.summary.total === 0) {
    return (
      <div className="empty-state">
        <div className="empty-emoji">📊</div>
        <h3>Aún no hay suficientes datos</h3>
        <p>Registra tus primeras experiencias para activar las gráficas interactivas.</p>
      </div>
    );
  }

  return (
    <div className="view-stack">
      <div className="section-heading">
        <div>
          <h2>📊 Tablero de Inteligencia</h2>
          <p className="muted-sub">Tendencias, zonas favoritas, ocasiones y curva de exigencia</p>
        </div>
      </div>

      <div className="charts-grid">
        {/* 1. Frecuencia Mensual por Categoría */}
        <article className="chart-card chart-wide">
          <h3>📈 Salidas & Experiencias por Mes</h3>
          <p className="chart-sub">Evolución mensual segmentada por categoría</p>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={data.monthly} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="month" stroke="#94A3B8" fontSize={12} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={12} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {data.category_names.map((cat, i) => (
                  <Bar
                    key={cat}
                    dataKey={cat}
                    stackId="a"
                    fill={CHART_COLORS[i % CHART_COLORS.length]}
                    radius={[4, 4, 0, 0]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* 2. Distribución por Razón Especial */}
        <article className="chart-card">
          <h3>✨ Ocasiones Especiales</h3>
          <p className="chart-sub">¿Por qué celebran o salen más?</p>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie
                  data={data.reasons}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={90}
                  paddingAngle={4}
                >
                  {data.reasons.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* 3. Ranking por Zonas / Ubicación */}
        <article className="chart-card">
          <h3>📍 Mejores Zonas & Distritos</h3>
          <p className="chart-sub">Promedio de calificación por ubicación</p>
          {data.locations.length === 0 ? (
            <p className="muted-sub">Agrega direcciones para ver tu ranking por zonas.</p>
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart
                  data={data.locations}
                  layout="vertical"
                  margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis type="number" domain={[0, 10]} stroke="#94A3B8" fontSize={12} />
                  <YAxis
                    type="category"
                    dataKey="zone"
                    width={105}
                    stroke="#CBD5E1"
                    fontSize={11}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: number) => [`⭐ ${value.toFixed(2)}`, 'Promedio']}
                  />
                  <Bar dataKey="avg_score" fill="#38BDF8" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>

        {/* 4. Curva de Exigencia */}
        <article className="chart-card">
          <h3>🎯 Curva de Exigencia</h3>
          <p className="chart-sub">Distribución de puntajes otorgados (1–10)</p>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.score_distribution} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="range" stroke="#94A3B8" fontSize={12} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={12} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" name="Experiencias" fill="#F59E0B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* 5. Compañía vs Calificación */}
        <article className="chart-card">
          <h3>👥 Compañía vs Calificación</h3>
          <p className="chart-sub">Promedio de disfrute según con quién van</p>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.company_stats} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="compania" stroke="#94A3B8" fontSize={11} />
                <YAxis domain={[0, 10]} stroke="#94A3B8" fontSize={12} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="avg_score" name="Promedio ⭐" fill="#EC4899" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* 6. Relación Costo vs Calidad */}
        <article className="chart-card">
          <h3>💵 Costo vs Calidad</h3>
          <p className="chart-sub">¿Lo más caro siempre fue mejor?</p>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.cost_stats} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="rango_costo" stroke="#94A3B8" fontSize={13} />
                <YAxis domain={[0, 10]} stroke="#94A3B8" fontSize={12} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="avg_score" name="Promedio ⭐" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>
    </div>
  );
};
