import React from 'react';
import {
  BarChart3,
  Coins,
  MapPin,
  Sparkles,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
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
import { DoruletLogo } from './DoruletLogo';

interface AnalyticsViewProps {
  data: AnalyticsData | null;
}

const CHART_COLORS = ['#F2B84B', '#8B85F5', '#E87A5D', '#38BDF8', '#34D399', '#C084FC'];

const tooltipStyle = {
  backgroundColor: 'var(--bg-surface)',
  border: '1px solid var(--border-accent)',
  borderRadius: '12px',
  color: 'var(--text-primary)',
  fontSize: '13px',
  boxShadow: 'var(--shadow)',
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ data }) => {
  if (!data || data.summary.total === 0) {
    return (
      <div className="empty-state">
        <div className="empty-mark">
          <DoruletLogo size={54} mode="static" />
        </div>
        <h3>Tu historia recién empieza</h3>
        <p>
          Guarda tus primeros recuerdos para ver cómo cobra vida tu mapa de momentos.
        </p>
      </div>
    );
  }

  return (
    <div className="view-stack">
      <div className="section-heading">
        <div>
          <h2 className="heading-with-icon">
            <BarChart3 size={18} strokeWidth={1.75} className="indigo-icon" />
            Mapa de Momentos
          </h2>
          <p className="muted-sub">Tendencias, zonas favoritas, ocasiones y tu nivel de exigencia</p>
        </div>
      </div>

      <div className="charts-grid">
        {/* 1. Frecuencia Mensual por Categoría */}
        <article className="chart-card chart-wide">
          <h3 className="heading-with-icon">
            <TrendingUp size={16} strokeWidth={1.75} className="accent-icon" />
            Recuerdos por mes
          </h3>
          <p className="chart-sub">Evolución mensual segmentada por categoría</p>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={data.monthly} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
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
          <h3 className="heading-with-icon">
            <Sparkles size={16} strokeWidth={1.75} className="indigo-icon" />
            Ocasiones especiales
          </h3>
          <p className="chart-sub">¿Qué momentos celebran más?</p>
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
          <h3 className="heading-with-icon">
            <MapPin size={16} strokeWidth={1.75} className="coral-icon" />
            Zonas favoritas
          </h3>
          <p className="chart-sub">Promedio de calificación por lugar o ruta</p>
          {data.locations.length === 0 ? (
            <p className="muted-sub">Agrega ubicaciones para descubrir tus zonas top.</p>
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart
                  data={data.locations}
                  layout="vertical"
                  margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                  <XAxis type="number" domain={[0, 10]} stroke="#94A3B8" fontSize={12} />
                  <YAxis
                    type="category"
                    dataKey="zone"
                    width={105}
                    stroke="#94A3B8"
                    fontSize={11}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: number) => [`${value.toFixed(2)} / 10`, 'Promedio']}
                  />
                  <Bar dataKey="avg_score" fill="#8B85F5" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>

        {/* 4. Curva de Exigencia */}
        <article className="chart-card">
          <h3 className="heading-with-icon">
            <Target size={16} strokeWidth={1.75} className="accent-icon" />
            Curva de exigencia
          </h3>
          <p className="chart-sub">Distribución de puntajes otorgados (1–10)</p>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.score_distribution} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="range" stroke="#94A3B8" fontSize={12} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={12} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" name="Recuerdos" fill="#F2B84B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* 5. Compañía vs Calificación */}
        <article className="chart-card">
          <h3 className="heading-with-icon">
            <Users size={16} strokeWidth={1.75} className="coral-icon" />
            Compañía vs calificación
          </h3>
          <p className="chart-sub">Promedio de disfrute según con quién van</p>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.company_stats} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="compania" stroke="#94A3B8" fontSize={11} />
                <YAxis domain={[0, 10]} stroke="#94A3B8" fontSize={12} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="avg_score" name="Promedio /10" fill="#E87A5D" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* 6. Relación Costo vs Calidad */}
        <article className="chart-card">
          <h3 className="heading-with-icon">
            <Coins size={16} strokeWidth={1.75} className="indigo-icon" />
            Costo vs calidad
          </h3>
          <p className="chart-sub">¿Lo más caro siempre fue lo más memorable?</p>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.cost_stats} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="rango_costo" stroke="#94A3B8" fontSize={13} />
                <YAxis domain={[0, 10]} stroke="#94A3B8" fontSize={12} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="avg_score" name="Promedio /10" fill="#8B85F5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>
    </div>
  );
};
