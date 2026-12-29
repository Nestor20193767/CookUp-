import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BarChart3,
  CalendarDays,
  ChevronRight,
  Clock,
  Coins,
  Compass,
  MapPin,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api';
import type { AnalyticsData, Experience, InsightsData } from '../types';
import { formatMoney, getLocalYearMonth } from '../utils/locale';
import { parsePhotos } from '../utils/photos';
import { soundEngine } from '../utils/soundEngine';
import { CalendarMomentsWidget } from './CalendarMomentsWidget';
import { DoruletLogo } from './DoruletLogo';
import { MomentsMapWidget } from './MomentsMapWidget';
import { PhotoLightbox } from './PhotoLightbox';

type TimeRangeKey = 'month' | 'quarter' | 'year' | 'all';

type ChartId =
  | 'calendar'
  | 'heatmap'
  | 'avg_trend'
  | 'radar'
  | 'monthly'
  | 'zones'
  | 'reasons'
  | 'scores'
  | 'company'
  | 'cost';

interface ChartsConfig {
  range: TimeRangeKey;
  order: ChartId[];
  enabled: Record<ChartId, boolean>;
}

const CONFIG_STORAGE_KEY = 'dorulet_charts_config';

const DEFAULT_ORDER: ChartId[] = [
  'calendar',
  'heatmap',
  'avg_trend',
  'radar',
  'monthly',
  'zones',
  'reasons',
  'scores',
  'company',
  'cost',
];

const CHART_META: Record<ChartId, { title: string; subtitle: string }> = {
  calendar: {
    title: 'Calendario de Momentos',
    subtitle: 'Toca cualquier fecha para abrir tus cartas o agregar un recuerdo ese día',
  },
  heatmap: {
    title: 'Constelación de Actividad',
    subtitle: 'Últimas 12 semanas · ámbar para recuerdos, oro-coral para Dorus (9.0+)',
  },
  avg_trend: {
    title: 'Evolución de tu promedio',
    subtitle: 'Tendencia mensual frente al Umbral Doru (9.0)',
  },
  radar: {
    title: 'Firma Estelar',
    subtitle: 'Equilibrio entre los tipos de momentos que coleccionan',
  },
  monthly: {
    title: 'Recuerdos por mes',
    subtitle: 'Volumen mensual segmentado por categoría',
  },
  zones: {
    title: 'Zonas favoritas',
    subtitle: 'Promedio de calificación por lugar o ruta',
  },
  reasons: {
    title: 'Ocasiones especiales',
    subtitle: '¿Qué motivos celebran más seguido?',
  },
  scores: {
    title: 'Curva de exigencia',
    subtitle: 'Distribución de puntajes otorgados (1–10)',
  },
  company: {
    title: 'Compañía vs calificación',
    subtitle: 'Promedio de disfrute según con quién van',
  },
  cost: {
    title: 'Costo vs calidad',
    subtitle: '¿Lo más caro siempre fue lo más memorable?',
  },
};

const RANGE_OPTIONS: Array<{ key: TimeRangeKey; label: string }> = [
  { key: 'month', label: 'Este mes' },
  { key: 'quarter', label: 'Últimos 3 meses' },
  { key: 'year', label: 'Este año' },
  { key: 'all', label: 'Todo' },
];

const PALETTE = ['#F2B84B', '#8B85F5', '#E87A5D', '#6366F1', '#38BDF8', '#34D399'];

function defaultConfig(): ChartsConfig {
  return {
    range: 'all',
    order: [...DEFAULT_ORDER],
    enabled: {
      calendar: true,
      heatmap: true,
      avg_trend: true,
      radar: true,
      monthly: true,
      zones: true,
      reasons: true,
      scores: true,
      company: true,
      cost: true,
    },
  };
}

function loadChartsConfig(): ChartsConfig {
  const base = defaultConfig();
  if (typeof window === 'undefined') return base;
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<ChartsConfig>;
    const validOrder = Array.isArray(parsed.order)
      ? parsed.order.filter((id): id is ChartId => DEFAULT_ORDER.includes(id as ChartId))
      : [];
    const missing = DEFAULT_ORDER.filter((id) => !validOrder.includes(id));
    // Put newly introduced 'calendar' right at the top for existing users too
    const missingFront = missing.filter((id) => id === 'calendar');
    const missingBack = missing.filter((id) => id !== 'calendar');
    return {
      range:
        parsed.range && ['month', 'quarter', 'year', 'all'].includes(parsed.range)
          ? parsed.range
          : 'all',
      order: [...missingFront, ...validOrder, ...missingBack],
      enabled: { ...base.enabled, ...(parsed.enabled || {}) },
    };
  } catch {
    return base;
  }
}

function extractNormalizedZone(rawAddress: string): { key: string; raw: string } | null {
  if (!rawAddress || !rawAddress.trim()) return null;
  const parts = rawAddress
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const rawZone = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  const cleaned = rawZone.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return { key: cleaned.toLowerCase(), raw: cleaned };
}

function pickBestZoneCapitalization(variants: string[]): string {
  if (variants.length === 0) return '';
  return variants.reduce((best, cur) => {
    const score = (s: string) =>
      s.split(' ').filter((w) => w.length > 0 && w[0] === w[0].toUpperCase()).length;
    return score(cur) > score(best) ? cur : best;
  }, variants[0]);
}

function formatMonthShort(ym: string): string {
  const names = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const parts = ym.split('-');
  if (parts.length < 2) return ym;
  const idx = parseInt(parts[1], 10) - 1;
  return idx >= 0 && idx < 12 ? `${names[idx]} ${parts[0].slice(2)}` : ym;
}

const editorialTooltipStyle: React.CSSProperties = {
  backgroundColor: 'var(--tooltip-bg, rgba(22, 30, 49, 0.92))',
  border: '1px solid var(--border-accent)',
  borderRadius: '14px',
  color: 'var(--text-primary)',
  fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif",
  fontVariantNumeric: 'tabular-nums',
  fontSize: '12.5px',
  backdropFilter: 'blur(12px)',
  WebkitBackdropFilter: 'blur(12px)',
  boxShadow: '0 12px 28px rgba(14, 19, 32, 0.2)',
  padding: '8px 12px',
};

interface AnalyticsViewProps {
  data: AnalyticsData | null;
  experiences?: Experience[];
  onEditExperience?: (exp: Experience) => void;
  onCreateForDate?: (isoDate: string) => void;
}

/** Triggers a one-shot 450ms entrance reveal when a chart card enters the viewport. */
const ChartRevealCard: React.FC<{
  wide?: boolean;
  children: React.ReactNode;
}> = ({ wide = false, children }) => {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <article
      ref={ref}
      className={`chart-card ${wide ? 'chart-wide' : ''} ${
        visible ? 'chart-in-view' : 'chart-pending-view'
      }`}
    >
      {children}
    </article>
  );
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  data,
  experiences = [],
  onEditExperience,
  onCreateForDate,
}) => {
  const [config, setConfig] = useState<ChartsConfig>(() => loadChartsConfig());
  const [configOpen, setConfigOpen] = useState(false);
  const [lightboxExp, setLightboxExp] = useState<Experience | null>(null);
  const [insights, setInsights] = useState<InsightsData | null>(null);
  const [selectedDay, setSelectedDay] = useState<{
    date: string;
    count: number;
    hasDoru: boolean;
    topName: string;
    topScore: number;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // ignore storage quota errors
    }
  }, [config]);

  // Fetch cached backend KPIs, Editorial Discoveries & Smart Map Coords for current range
  useEffect(() => {
    let active = true;
    api
      .insights(config.range)
      .then((res) => {
        if (active) setInsights(res);
      })
      .catch(() => {
        // Fallback client-side KPIs remain active if network is momentarily busy
      });
    return () => {
      active = false;
    };
  }, [config.range, experiences.length]);

  // Filter experiences by selected global time range
  const filteredExps = useMemo(() => {
    if (experiences.length === 0) return [];
    if (config.range === 'all') return experiences;

    const now = new Date();
    const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const curYear = String(now.getFullYear());
    const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    const quarterStart = `${threeMonthsAgo.getFullYear()}-${String(
      threeMonthsAgo.getMonth() + 1
    ).padStart(2, '0')}-01`;

    return experiences.filter((e) => {
      const f = e.fecha || '';
      if (config.range === 'month') return f.startsWith(curYm);
      if (config.range === 'quarter') return f >= quarterStart;
      if (config.range === 'year') return f.startsWith(curYear);
      return true;
    });
  }, [experiences, config.range]);

  // Derive all 9 editorial datasets directly from filteredExps (instant range switching + normalized zones!)
  const computed = useMemo(() => {
    const items = filteredExps;

    // 1. Heatmap: Last 84 days (12 weeks) ending today
    const dayMap = new Map<
      string,
      { count: number; hasDoru: boolean; topName: string; topScore: number }
    >();
    items.forEach((e) => {
      const d = (e.fecha || '').slice(0, 10);
      if (!d) return;
      const cur = dayMap.get(d);
      const isDoru = e.puntaje >= 9.0;
      if (!cur) {
        dayMap.set(d, { count: 1, hasDoru: isDoru, topName: e.nombre, topScore: e.puntaje });
      } else {
        cur.count += 1;
        cur.hasDoru = cur.hasDoru || isDoru;
        if (e.puntaje > cur.topScore) {
          cur.topScore = e.puntaje;
          cur.topName = e.nombre;
        }
      }
    });

    const today = new Date();
    const heatmapDays: Array<{
      date: string;
      count: number;
      hasDoru: boolean;
      topName: string;
      topScore: number;
    }> = [];
    for (let i = 83; i >= 0; i -= 1) {
      const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      const info = dayMap.get(iso);
      heatmapDays.push({
        date: iso,
        count: info?.count ?? 0,
        hasDoru: info?.hasDoru ?? false,
        topName: info?.topName ?? '',
        topScore: info?.topScore ?? 0,
      });
    }

    // 2. Category names & Radar data
    const catCountMap = new Map<string, { count: number; totalScore: number }>();
    const monthBuckets = new Map<string, { total: number; scoreSum: number; byCat: Record<string, number> }>();
    const zoneBuckets = new Map<string, { variants: string[]; scores: number[] }>();
    const reasonBuckets = new Map<string, number>();
    const scoreBuckets: Record<string, number> = {};
    for (let s = 1; s <= 9; s += 1) scoreBuckets[`${s}-${s + 1}`] = 0;
    const compBuckets = new Map<string, number[]>();
    const costBuckets = new Map<string, number[]>();

    items.forEach((e) => {
      const cat = e.categoria || 'Otros';
      const cEntry = catCountMap.get(cat) || { count: 0, totalScore: 0 };
      cEntry.count += 1;
      cEntry.totalScore += e.puntaje;
      catCountMap.set(cat, cEntry);

      if (e.fecha && e.fecha.length >= 7) {
        const ym = e.fecha.slice(0, 7);
        const mb = monthBuckets.get(ym) || { total: 0, scoreSum: 0, byCat: {} };
        mb.total += 1;
        mb.scoreSum += e.puntaje;
        mb.byCat[cat] = (mb.byCat[cat] || 0) + 1;
        monthBuckets.set(ym, mb);
      }

      const z = extractNormalizedZone(e.direccion);
      if (z) {
        const zb = zoneBuckets.get(z.key) || { variants: [], scores: [] };
        zb.variants.push(z.raw);
        zb.scores.push(e.puntaje);
        zoneBuckets.set(z.key, zb);
      }

      const reason = e.razon_especial || 'Casual';
      reasonBuckets.set(reason, (reasonBuckets.get(reason) || 0) + 1);

      const bIdx = Math.min(9, Math.max(1, Math.floor(e.puntaje)));
      scoreBuckets[`${bIdx}-${bIdx + 1}`] += 1;

      const compLabel =
        e.compania === 'Solo' && e.quien_fue
          ? `Solo (${e.quien_fue})`
          : e.compania || 'En Pareja';
      const cl = compBuckets.get(compLabel) || [];
      cl.push(e.puntaje);
      compBuckets.set(compLabel, cl);

      const costTier = e.rango_costo || '$$';
      const col = costBuckets.get(costTier) || [];
      col.push(e.puntaje);
      costBuckets.set(costTier, col);
    });

    const catNames = Array.from(catCountMap.keys());
    // Detect top 2 distinct authors for Orbit Firma Estelar overlay
    const authorCounts = new Map<string, number>();
    filteredExps.forEach((e) => {
      const a = (e.author_name || '').trim().split(' ')[0];
      if (a) authorCounts.set(a, (authorCounts.get(a) || 0) + 1);
    });
    const radarAuthors = Array.from(authorCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([name]) => name);

    const radarData = catNames.map((cat) => {
      const entry = catCountMap.get(cat)!;
      const shortName = cat.split('&')[0].trim().slice(0, 14);
      const row: Record<string, string | number> = {
        category: shortName,
        fullName: cat,
        count: entry.count,
        avg: Number((entry.totalScore / entry.count).toFixed(2)),
      };
      if (radarAuthors.length >= 2) {
        row.authorA = filteredExps.filter(
          (e) =>
            (e.categoria || 'Otros') === cat &&
            (e.author_name || '').trim().split(' ')[0] === radarAuthors[0]
        ).length;
        row.authorB = filteredExps.filter(
          (e) =>
            (e.categoria || 'Otros') === cat &&
            (e.author_name || '').trim().split(' ')[0] === radarAuthors[1]
        ).length;
      }
      return row;
    });

    // Ritmo del Mes (current local month count vs historical monthly average)
    const nowYm = getLocalYearMonth();
    const curMonthCount = monthBuckets.get(nowYm)?.total ?? 0;
    const prevMonths = Array.from(monthBuckets.entries()).filter(([ym]) => ym !== nowYm);
    const histMonthlyAvg =
      prevMonths.length > 0
        ? prevMonths.reduce((acc, [, mb]) => acc + mb.total, 0) / prevMonths.length
        : 0;
    const ritmoDeltaPct =
      histMonthlyAvg > 0 ? Math.round(((curMonthCount - histMonthlyAvg) / histMonthlyAvg) * 100) : null;

    const sortedMonths = Array.from(monthBuckets.keys()).sort();
    const monthlyVolume = sortedMonths.map((ym) => {
      const mb = monthBuckets.get(ym)!;
      const row: Record<string, string | number> = {
        month: formatMonthShort(ym),
        total: mb.total,
      };
      catNames.forEach((c) => {
        row[c] = mb.byCat[c] || 0;
      });
      return row;
    });

    const avgTrend = sortedMonths.map((ym) => {
      const mb = monthBuckets.get(ym)!;
      return {
        month: formatMonthShort(ym),
        avg: Number((mb.scoreSum / mb.total).toFixed(2)),
        count: mb.total,
      };
    });

    const zones = Array.from(zoneBuckets.values())
      .map((zb) => ({
        zone: pickBestZoneCapitalization(zb.variants),
        avg_score: Number(
          (zb.scores.reduce((a, b) => a + b, 0) / zb.scores.length).toFixed(2)
        ),
        count: zb.scores.length,
      }))
      .sort((a, b) => b.avg_score - a.avg_score || b.count - a.count)
      .slice(0, 8);

    const reasons = Array.from(reasonBuckets.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    const scoreDist = Object.entries(scoreBuckets)
      .filter(([, count]) => count > 0)
      .map(([range, count]) => ({ range, count }));

    const companyStats = Array.from(compBuckets.entries())
      .map(([compania, scores]) => ({
        compania,
        avg_score: Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2)),
        count: scores.length,
      }))
      .sort((a, b) => b.avg_score - a.avg_score);

    const costStats = ['$', '$$', '$$$', '$$$$']
      .filter((tier) => costBuckets.has(tier))
      .map((tier) => {
        const scores = costBuckets.get(tier)!;
        return {
          rango_costo: tier,
          avg_score: Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2)),
          count: scores.length,
        };
      });

    return {
      heatmapDays,
      catNames,
      radarData,
      radarAuthors,
      curMonthCount,
      histMonthlyAvg,
      ritmoDeltaPct,
      monthlyVolume,
      avgTrend,
      zones,
      reasons,
      scoreDist,
      companyStats,
      costStats,
    };
  }, [filteredExps]);

  const moveChart = (id: ChartId, delta: -1 | 1) => {
    soundEngine.playTap();
    setConfig((prev) => {
      const idx = prev.order.indexOf(id);
      const nextIdx = idx + delta;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.order.length) return prev;
      const nextOrder = [...prev.order];
      [nextOrder[idx], nextOrder[nextIdx]] = [nextOrder[nextIdx], nextOrder[idx]];
      return { ...prev, order: nextOrder };
    });
  };

  const toggleChart = (id: ChartId) => {
    setConfig((prev) => {
      const nextVal = !prev.enabled[id];
      soundEngine.playSwitch(nextVal);
      return {
        ...prev,
        enabled: { ...prev.enabled, [id]: nextVal },
      };
    });
  };

  if ((!data || data.summary.total === 0) && experiences.length === 0) {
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

  const activeRangeLabel = RANGE_OPTIONS.find((r) => r.key === config.range)?.label ?? 'Todo';

  const renderChartCard = (id: ChartId) => {
    if (!config.enabled[id]) return null;
    const meta = CHART_META[id];

    switch (id) {
      case 'calendar':
        return (
          <ChartRevealCard key={id} wide>
            <h3 className="heading-with-icon">
              <CalendarDays size={16} strokeWidth={1.75} className="accent-icon" />
              {meta.title}
            </h3>
            <p className="chart-sub">{meta.subtitle}</p>
            <CalendarMomentsWidget
              experiences={experiences}
              onOpenCard={(exp) => setLightboxExp(exp)}
              onAddForDate={onCreateForDate}
            />
          </ChartRevealCard>
        );

      case 'heatmap':
        return (
          <ChartRevealCard key={id} wide>
            <div className="chart-card-head">
              <div>
                <h3 className="heading-with-icon">
                  <CalendarDays size={16} strokeWidth={1.75} className="accent-icon" />
                  {meta.title}
                </h3>
                <p className="chart-sub">{meta.subtitle}</p>
              </div>
              <div className="heatmap-legend" aria-hidden="true">
                <span><i className="hm-dot hm-empty" /> 0</span>
                <span><i className="hm-dot hm-recuerdo" /> Recuerdo</span>
                <span><i className="hm-dot hm-doru" /> Doru</span>
              </div>
            </div>

            <div className="heatmap-grid" role="grid" aria-label="Calendario de actividad">
              {computed.heatmapDays.map((day) => {
                const level = day.hasDoru
                  ? 'hm-doru'
                  : day.count > 0
                  ? 'hm-recuerdo'
                  : 'hm-empty';
                const isSelected = selectedDay?.date === day.date;
                return (
                  <button
                    key={day.date}
                    type="button"
                    className={`hm-cell ${level} ${isSelected ? 'is-selected' : ''}`}
                    title={`${day.date}: ${day.count} recuerdo(s)`}
                    onClick={() => {
                      soundEngine.playChipTick();
                      setSelectedDay(day);
                    }}
                  />
                );
              })}
            </div>

            {selectedDay && (
              <div className="heatmap-selection-pill tabular">
                <strong>{selectedDay.date}</strong>
                {selectedDay.count > 0 ? (
                  <span>
                    · {selectedDay.count} {selectedDay.count === 1 ? 'recuerdo' : 'recuerdos'} · Top:{' '}
                    <em>{selectedDay.topName}</em> ({selectedDay.topScore.toFixed(1)})
                  </span>
                ) : (
                  <span>· Sin recuerdos registrados este día</span>
                )}
              </div>
            )}
          </ChartRevealCard>
        );

      case 'avg_trend':
        return (
          <ChartRevealCard key={id} wide>
            <h3 className="heading-with-icon">
              <Activity size={16} strokeWidth={1.75} className="accent-icon" />
              {meta.title}
            </h3>
            <p className="chart-sub">{meta.subtitle}</p>
            {computed.avgTrend.length === 0 ? (
              <p className="muted-sub">Sin datos en este rango temporal.</p>
            ) : (
              <div className="chart-box">
                <ResponsiveContainer width="100%" height={240}>
                  <AreaChart
                    data={computed.avgTrend}
                    margin={{ top: 16, right: 16, left: -18, bottom: 0 }}
                    onClick={() => soundEngine.playChipTick()}
                  >
                    <defs>
                      <linearGradient id="doruAvgFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#F2B84B" stopOpacity={0.42} />
                        <stop offset="65%" stopColor="#E87A5D" stopOpacity={0.14} />
                        <stop offset="100%" stopColor="#E87A5D" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="doruAvgStroke" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#F2B84B" />
                        <stop offset="100%" stopColor="#E87A5D" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="var(--text-secondary)" strokeOpacity={0.08} />
                    <XAxis dataKey="month" axisLine={false} tickLine={false} stroke="#94A3B8" fontSize={11.5} />
                    <YAxis domain={[1, 10]} axisLine={false} tickLine={false} stroke="#94A3B8" fontSize={11.5} />
                    <Tooltip
                      contentStyle={editorialTooltipStyle}
                      formatter={(val: number) => [`${val.toFixed(2)} / 10`, 'Promedio']}
                    />
                    <ReferenceLine
                      y={9.0}
                      stroke="#F2B84B"
                      strokeDasharray="5 5"
                      strokeOpacity={0.8}
                      label={{
                        value: 'Umbral Doru (9.0)',
                        position: 'insideTopRight',
                        fill: '#F2B84B',
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="avg"
                      stroke="url(#doruAvgStroke)"
                      strokeWidth={3}
                      fill="url(#doruAvgFill)"
                      dot={{ r: 4, fill: '#F2B84B', strokeWidth: 0 }}
                      activeDot={{ r: 6, fill: '#E87A5D', stroke: '#fff', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartRevealCard>
        );

      case 'radar':
        return (
          <ChartRevealCard key={id}>
            <h3 className="heading-with-icon">
              <Compass size={16} strokeWidth={1.75} className="accent-icon" />
              {computed.radarAuthors.length >= 2 ? 'Firma Estelar de la Órbita' : meta.title}
            </h3>
            <p className="chart-sub">
              {computed.radarAuthors.length >= 2
                ? `${computed.radarAuthors[0]} vs. ${computed.radarAuthors[1]} por categoría`
                : meta.subtitle}
            </p>
            {computed.radarData.length < 3 ? (
              <p className="muted-sub">
                Registra recuerdos en al menos 3 categorías para desplegar tu Firma Estelar completa.
              </p>
            ) : (
              <div className="chart-box">
                <ResponsiveContainer width="100%" height={250}>
                  <RadarChart
                    cx="50%"
                    cy="50%"
                    outerRadius="72%"
                    data={computed.radarData}
                    onClick={() => soundEngine.playChipTick()}
                  >
                    <PolarGrid stroke="var(--text-secondary)" strokeOpacity={0.14} />
                    <PolarAngleAxis
                      dataKey="category"
                      tick={{ fill: '#94A3B8', fontSize: 11, fontWeight: 600 }}
                    />
                    <Tooltip
                      contentStyle={editorialTooltipStyle}
                      formatter={(val: number, name: string) => [`${val} recuerdos`, name]}
                    />
                    {computed.radarAuthors.length >= 2 ? (
                      <>
                        <Radar
                          name={computed.radarAuthors[0]}
                          dataKey="authorA"
                          stroke="#F2B84B"
                          strokeWidth={2.5}
                          fill="#F2B84B"
                          fillOpacity={0.28}
                        />
                        <Radar
                          name={computed.radarAuthors[1]}
                          dataKey="authorB"
                          stroke="#8B85F5"
                          strokeWidth={2.5}
                          fill="#8B85F5"
                          fillOpacity={0.24}
                        />
                        <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                      </>
                    ) : (
                      <Radar
                        name="Recuerdos"
                        dataKey="count"
                        stroke="#F2B84B"
                        strokeWidth={2.5}
                        fill="#F2B84B"
                        fillOpacity={0.28}
                      />
                    )}
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartRevealCard>
        );

      case 'monthly':
        return (
          <ChartRevealCard key={id} wide>
            <h3 className="heading-with-icon">
              <TrendingUp size={16} strokeWidth={1.75} className="indigo-icon" />
              {meta.title}
            </h3>
            <p className="chart-sub">{meta.subtitle}</p>
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={250}>
                <BarChart
                  data={computed.monthlyVolume}
                  margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
                  onClick={() => soundEngine.playChipTick()}
                >
                  <defs>
                    <linearGradient id="doruVolIndigo" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#8B85F5" />
                      <stop offset="100%" stopColor="#6366F1" />
                    </linearGradient>
                    <linearGradient id="doruVolGold" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#F2B84B" />
                      <stop offset="100%" stopColor="#E87A5D" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--text-secondary)" strokeOpacity={0.08} />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} stroke="#94A3B8" fontSize={11.5} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} stroke="#94A3B8" fontSize={11.5} />
                  <Tooltip contentStyle={editorialTooltipStyle} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {computed.catNames.map((cat, i) => (
                    <Bar
                      key={cat}
                      dataKey={cat}
                      stackId="a"
                      fill={i === 0 ? 'url(#doruVolIndigo)' : i === 1 ? 'url(#doruVolGold)' : PALETTE[i % PALETTE.length]}
                      radius={[8, 8, 8, 8]}
                      maxBarSize={32}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartRevealCard>
        );

      case 'zones':
        return (
          <ChartRevealCard key={id}>
            <h3 className="heading-with-icon">
              <MapPin size={16} strokeWidth={1.75} className="coral-icon" />
              {meta.title}
            </h3>
            <p className="chart-sub">{meta.subtitle}</p>
            {computed.zones.length === 0 ? (
              <p className="muted-sub">Agrega ubicaciones para descubrir tus zonas top.</p>
            ) : (
              <div className="chart-box">
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart
                    data={computed.zones}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
                    onClick={() => soundEngine.playChipTick()}
                  >
                    <defs>
                      <linearGradient id="doruZonesGrad" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#F2B84B" />
                        <stop offset="100%" stopColor="#E87A5D" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid horizontal={false} stroke="var(--text-secondary)" strokeOpacity={0.08} />
                    <XAxis type="number" domain={[0, 10]} axisLine={false} tickLine={false} stroke="#94A3B8" fontSize={11.5} />
                    <YAxis
                      type="category"
                      dataKey="zone"
                      width={108}
                      axisLine={false}
                      tickLine={false}
                      stroke="#94A3B8"
                      fontSize={11}
                    />
                    <Tooltip
                      contentStyle={editorialTooltipStyle}
                      cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                      formatter={(value: number) => [`${value.toFixed(2)} / 10`, 'Promedio']}
                    />
                    <Bar
                      dataKey="avg_score"
                      fill="url(#doruZonesGrad)"
                      radius={[10, 10, 10, 10]}
                      barSize={16}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartRevealCard>
        );

      case 'reasons':
        return (
          <ChartRevealCard key={id}>
            <h3 className="heading-with-icon">
              <Sparkles size={16} strokeWidth={1.75} className="indigo-icon" />
              {meta.title}
            </h3>
            <p className="chart-sub">{meta.subtitle}</p>
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={250}>
                <PieChart onClick={() => soundEngine.playChipTick()}>
                  <Pie
                    data={computed.reasons}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={88}
                    paddingAngle={4}
                    stroke="none"
                  >
                    {computed.reasons.map((_, i) => (
                      <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={editorialTooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </ChartRevealCard>
        );

      case 'scores':
        return (
          <ChartRevealCard key={id}>
            <h3 className="heading-with-icon">
              <Target size={16} strokeWidth={1.75} className="accent-icon" />
              {meta.title}
            </h3>
            <p className="chart-sub">{meta.subtitle}</p>
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={235}>
                <BarChart
                  data={computed.scoreDist}
                  margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
                  onClick={() => soundEngine.playChipTick()}
                >
                  <defs>
                    <linearGradient id="doruScoreGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#F2B84B" />
                      <stop offset="100%" stopColor="#E87A5D" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--text-secondary)" strokeOpacity={0.08} />
                  <XAxis dataKey="range" axisLine={false} tickLine={false} stroke="#94A3B8" fontSize={11.5} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} stroke="#94A3B8" fontSize={11.5} />
                  <Tooltip contentStyle={editorialTooltipStyle} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                  <Bar
                    dataKey="count"
                    name="Recuerdos"
                    fill="url(#doruScoreGrad)"
                    radius={[10, 10, 10, 10]}
                    maxBarSize={30}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartRevealCard>
        );

      case 'company':
        return (
          <ChartRevealCard key={id}>
            <h3 className="heading-with-icon">
              <Users size={16} strokeWidth={1.75} className="coral-icon" />
              {meta.title}
            </h3>
            <p className="chart-sub">{meta.subtitle}</p>
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={235}>
                <BarChart
                  data={computed.companyStats}
                  margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
                  onClick={() => soundEngine.playChipTick()}
                >
                  <defs>
                    <linearGradient id="doruCompGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#E87A5D" />
                      <stop offset="100%" stopColor="#F2B84B" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--text-secondary)" strokeOpacity={0.08} />
                  <XAxis dataKey="compania" axisLine={false} tickLine={false} stroke="#94A3B8" fontSize={11} />
                  <YAxis domain={[0, 10]} axisLine={false} tickLine={false} stroke="#94A3B8" fontSize={11.5} />
                  <Tooltip contentStyle={editorialTooltipStyle} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                  <Bar
                    dataKey="avg_score"
                    name="Promedio /10"
                    fill="url(#doruCompGrad)"
                    radius={[10, 10, 10, 10]}
                    maxBarSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartRevealCard>
        );

      case 'cost':
        return (
          <ChartRevealCard key={id}>
            <h3 className="heading-with-icon">
              <Coins size={16} strokeWidth={1.75} className="indigo-icon" />
              {meta.title}
            </h3>
            <p className="chart-sub">{meta.subtitle}</p>
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={235}>
                <BarChart
                  data={computed.costStats}
                  margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
                  onClick={() => soundEngine.playChipTick()}
                >
                  <defs>
                    <linearGradient id="doruCostGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#8B85F5" />
                      <stop offset="100%" stopColor="#6366F1" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--text-secondary)" strokeOpacity={0.08} />
                  <XAxis dataKey="rango_costo" axisLine={false} tickLine={false} stroke="#94A3B8" fontSize={13} />
                  <YAxis domain={[0, 10]} axisLine={false} tickLine={false} stroke="#94A3B8" fontSize={11.5} />
                  <Tooltip contentStyle={editorialTooltipStyle} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                  <Bar
                    dataKey="avg_score"
                    name="Promedio /10"
                    fill="url(#doruCostGrad)"
                    radius={[10, 10, 10, 10]}
                    maxBarSize={34}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartRevealCard>
        );
    }
  };

  const expById = useMemo(() => {
    const map = new Map<string, Experience>();
    experiences.forEach((e) => map.set(e.id, e));
    return map;
  }, [experiences]);

  // Instant client-side fallback for Bento KPIs & Near-Dorus while /api/insights resolves
  const fallbackBento = useMemo(() => {
    const total = filteredExps.length;
    const dorus = filteredExps.filter((e) => e.puntaje >= 9.0);
    const ratioPct = total > 0 ? Math.round((dorus.length / total) * 100) : 0;
    const avgScore =
      total > 0
        ? Number((filteredExps.reduce((acc, e) => acc + e.puntaje, 0) / total).toFixed(2))
        : 0;
    const wouldReturnCount = filteredExps.filter((e) =>
      (e.volveria || '').toLowerCase().includes('sin duda')
    ).length;
    const latestDoru = dorus.length
      ? [...dorus].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || b.puntaje - a.puntaje)[0]
      : null;

    let daysAgo: number | null = null;
    if (latestDoru?.fecha && latestDoru.fecha.length >= 10) {
      const dt = new Date(`${latestDoru.fecha.slice(0, 10)}T00:00:00`);
      if (!Number.isNaN(dt.getTime())) {
        daysAgo = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 86400000));
      }
    }

    const nearDorus = filteredExps
      .filter((e) => e.puntaje >= 8.5 && e.puntaje < 9.0)
      .sort((a, b) => b.puntaje - a.puntaje || (b.fecha || '').localeCompare(a.fecha || ''))
      .slice(0, 6)
      .map((e) => ({
        id: e.id,
        nombre: e.nombre,
        puntaje: Number(e.puntaje.toFixed(1)),
        categoria: e.categoria,
        fecha: e.fecha,
        direccion: e.direccion,
        gap_to_doru: Number((9.0 - e.puntaje).toFixed(1)),
      }));

    return {
      bento_kpis: {
        dorus_ratio: {
          pct: ratioPct,
          dorus_count: dorus.length,
          total,
          label:
            ratioPct < 15
              ? 'Crítico exigente'
              : ratioPct <= 40
              ? 'Curador de momentos'
              : 'Coleccionista de días felices',
        },
        last_doru: latestDoru
          ? {
              id: latestDoru.id,
              nombre: latestDoru.nombre,
              puntaje: latestDoru.puntaje,
              fecha: latestDoru.fecha,
              days_ago: daysAgo,
            }
          : null,
        zones_explored: {
          count: computed.zones.length,
          top_zone: computed.zones[0]?.zone ?? null,
          top_zone_avg: computed.zones[0]?.avg_score ?? null,
        },
        repeat_and_rhythm: {
          would_return_pct: total > 0 ? Math.round((wouldReturnCount / total) * 100) : 0,
          avg_score: avgScore,
          avg_days_between: null,
          avg_ticket_pen: null,
          avg_ticket_usd: null,
          avg_ticket_by_currency: {} as Record<string, number>,
        },
      },
      near_dorus: nearDorus,
    };
  }, [filteredExps, computed.zones]);

  const activeBento =
    insights && insights.range === config.range ? insights.bento_kpis : fallbackBento.bento_kpis;
  const activeDiscoveries =
    insights && insights.range === config.range ? insights.discoveries : [];
  const activeNearDorus =
    insights && insights.range === config.range ? insights.near_dorus : fallbackBento.near_dorus;
  const activeResolvedCoords =
    insights && insights.range === config.range ? insights.resolved_coords : {};

  const lastDoruPrimary = useMemo(() => {
    const ld = activeBento.last_doru;
    if (!ld) return 'Sin Doru aún';
    if (ld.days_ago === null) return `${ld.puntaje.toFixed(1)} / 10`;
    if (ld.days_ago === 0) return 'Hoy';
    if (ld.days_ago === 1) return 'Ayer';
    return `Hace ${ld.days_ago}d`;
  }, [activeBento.last_doru]);

  return (
    <div className="view-stack">
      <div className="section-heading">
        <div>
          <h2 className="heading-with-icon">
            <BarChart3 size={18} strokeWidth={1.75} className="indigo-icon" />
            Mapa de Momentos
          </h2>
          <p className="muted-sub tabular">
            {activeRangeLabel} · {filteredExps.length}{' '}
            {filteredExps.length === 1 ? 'recuerdo analizado' : 'recuerdos analizados'}
          </p>
        </div>

        <button
          type="button"
          className="filter-toggle-btn map-config-trigger"
          onClick={() => {
            soundEngine.playTap();
            setConfigOpen(true);
          }}
        >
          <SlidersHorizontal size={16} strokeWidth={1.75} />
          <span>Personalizar</span>
        </button>
      </div>

      {/* Quick Time-Range Chips */}
      <div className="chip-rail" aria-label="Rango temporal del mapa">
        {RANGE_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            className={`cat-chip ${config.range === opt.key ? 'active' : ''}`}
            onClick={() => {
              soundEngine.playChipTick();
              setConfig((prev) => ({ ...prev, range: opt.key }));
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {filteredExps.length === 0 ? (
        <div className="empty-state">
          <div className="empty-mark">
            <DoruletLogo size={48} mode="static" />
          </div>
          <h3>Sin recuerdos en “{activeRangeLabel}”</h3>
          <p>Cambia el rango temporal arriba para ver tu actividad histórica.</p>
          <button
            type="button"
            className="btn-gold btn-sm"
            onClick={() => setConfig((prev) => ({ ...prev, range: 'all' }))}
          >
            Ver todo el historial
          </button>
        </div>
      ) : (
        <>
          {/* 1. Interactive Editorial Leaflet Map + Constellation + Zonas de Brillo Switch */}
          <MomentsMapWidget
            experiences={filteredExps}
            resolvedCoords={activeResolvedCoords}
            rangeLabel={activeRangeLabel}
            onOpenCard={(exp) => setLightboxExp(exp)}
          />

          {/* 1.5 Ritmo del Mes */}
          <section className="ritmo-mes-card" aria-label="Ritmo del Mes">
            <div className="ritmo-mes-left">
              <span className="ritmo-mes-kicker">
                <Activity size={13} strokeWidth={2} className="accent-icon" /> RITMO DEL MES
              </span>
              <strong className="tabular">
                {computed.curMonthCount}{' '}
                {computed.curMonthCount === 1 ? 'recuerdo este mes' : 'recuerdos este mes'}
              </strong>
            </div>
            <div className="ritmo-mes-right">
              {computed.ritmoDeltaPct !== null ? (
                <span
                  className={`ritmo-delta-pill tabular ${
                    computed.ritmoDeltaPct >= 0 ? 'is-up' : 'is-calm'
                  }`}
                >
                  {computed.ritmoDeltaPct >= 0 ? `+${computed.ritmoDeltaPct}%` : `${computed.ritmoDeltaPct}%`} vs. promedio
                </span>
              ) : (
                <span className="ritmo-delta-pill is-up">Primer mes activo</span>
              )}
            </div>
          </section>

          {/* 2. Bento Grid 2x2 KPIs */}
          <section className="map-bento-grid" aria-label="Indicadores clave del mapa">
            <article className="bento-kpi-card bento-kpi-doru">
              <span className="bento-kpi-label">
                <DoruletLogo size={14} mode="static" />
                <span>RATIO DE DORUS</span>
              </span>
              <strong className="bento-kpi-value bento-kpi-gradient tabular">
                {activeBento.dorus_ratio.pct}%
              </strong>
              <p className="bento-kpi-sub tabular">
                {activeBento.dorus_ratio.dorus_count} de {activeBento.dorus_ratio.total} ·{' '}
                {activeBento.dorus_ratio.label}
              </p>
            </article>

            <article
              className={`bento-kpi-card ${activeBento.last_doru ? 'bento-kpi-clickable' : ''}`}
              onClick={() => {
                if (activeBento.last_doru) {
                  const target = expById.get(activeBento.last_doru.id);
                  if (target) {
                    soundEngine.playTap();
                    setLightboxExp(target);
                  }
                }
              }}
            >
              <span className="bento-kpi-label">
                <Clock size={14} strokeWidth={1.75} className="accent-icon" />
                <span>ÚLTIMO DORU</span>
              </span>
              <strong
                className={`bento-kpi-value tabular ${
                  activeBento.last_doru ? 'bento-kpi-gradient' : ''
                }`}
              >
                {lastDoruPrimary}
              </strong>
              <p className="bento-kpi-sub truncate">
                {activeBento.last_doru
                  ? `${activeBento.last_doru.nombre} (${activeBento.last_doru.puntaje.toFixed(1)})`
                  : 'Califica 9.0+ para tu estrella'}
              </p>
            </article>

            <article className="bento-kpi-card">
              <span className="bento-kpi-label">
                <MapPin size={14} strokeWidth={1.75} className="coral-icon" />
                <span>ZONAS EXPLORADAS</span>
              </span>
              <strong className="bento-kpi-value tabular">
                {activeBento.zones_explored.count}
              </strong>
              <p className="bento-kpi-sub truncate">
                {activeBento.zones_explored.top_zone
                  ? `Top: ${activeBento.zones_explored.top_zone} (${activeBento.zones_explored.top_zone_avg?.toFixed(1)})`
                  : 'Agrega zonas al guardar'}
              </p>
            </article>

            <article className="bento-kpi-card">
              <span className="bento-kpi-label">
                <Repeat size={14} strokeWidth={1.75} className="indigo-icon" />
                <span>VOLVERÍAN</span>
              </span>
              <strong className="bento-kpi-value tabular">
                {activeBento.repeat_and_rhythm.would_return_pct}%
              </strong>
              <p className="bento-kpi-sub tabular">
                {(() => {
                  const byCurr = activeBento.repeat_and_rhythm.avg_ticket_by_currency;
                  const firstEntry = byCurr ? Object.entries(byCurr)[0] : null;
                  if (firstEntry) {
                    return `Promedio ${activeBento.repeat_and_rhythm.avg_score.toFixed(1)} · ${formatMoney(firstEntry[1], firstEntry[0], true)}/plan`;
                  }
                  if (activeBento.repeat_and_rhythm.avg_ticket_pen != null) {
                    return `Promedio ${activeBento.repeat_and_rhythm.avg_score.toFixed(1)} · ${formatMoney(activeBento.repeat_and_rhythm.avg_ticket_pen, 'PEN', true)}/plan`;
                  }
                  if (activeBento.repeat_and_rhythm.avg_ticket_usd != null) {
                    return `Promedio ${activeBento.repeat_and_rhythm.avg_score.toFixed(1)} · ${formatMoney(activeBento.repeat_and_rhythm.avg_ticket_usd, 'USD', true)}/plan`;
                  }
                  return `Promedio general ${activeBento.repeat_and_rhythm.avg_score.toFixed(2)} / 10`;
                })()}
              </p>
            </article>
          </section>

          {/* 3. Horizontal Scroll-Snap Carousel: "Descubrimientos" */}
          {activeDiscoveries.length > 0 && (
            <section className="discoveries-section" aria-label="Descubrimientos de Dorulet">
              <div className="discoveries-header">
                <h3 className="heading-with-icon">
                  <Sparkles size={16} strokeWidth={1.75} className="accent-icon" />
                  Descubrimientos
                </h3>
                <span className="discoveries-hint">Desliza para explorar</span>
              </div>

              <div className="discoveries-carousel">
                {activeDiscoveries.map((item) => (
                  <article
                    key={item.id}
                    className={`discovery-card discovery-accent-${item.accent}`}
                  >
                    <span className="discovery-kicker">{item.kicker}</span>
                    <p className="discovery-headline">{item.headline}</p>
                    <div className="discovery-footer">
                      <span className="discovery-highlight tabular">{item.highlight}</span>
                      <span className="discovery-detail">{item.detail}</span>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 4. Block: "A un paso de ser Doru" (8.5 - 8.9) */}
          {activeNearDorus.length > 0 && (
            <section className="near-doru-card" aria-label="Recuerdos a un paso de ser Doru">
              <div className="near-doru-head">
                <div>
                  <h3 className="heading-with-icon">
                    <Star size={15} strokeWidth={1.75} className="accent-icon" />
                    A un paso de ser Doru
                  </h3>
                  <p className="muted-sub">
                    Experiencias entre 8.5 y 8.9 que estuvieron a décimas de la estrella
                  </p>
                </div>
                <span className="near-doru-count tabular">{activeNearDorus.length}</span>
              </div>

              <div className="near-doru-list">
                {activeNearDorus.map((nd) => {
                  const fullExp = expById.get(nd.id);
                  const thumb = fullExp ? parsePhotos(fullExp.foto)[0] || '' : '';
                  return (
                    <button
                      key={nd.id}
                      type="button"
                      className="near-doru-row"
                      onClick={() => {
                        if (fullExp) {
                          soundEngine.playTap();
                          setLightboxExp(fullExp);
                        }
                      }}
                    >
                      <div className="near-doru-avatar">
                        {thumb ? (
                          <img src={thumb} alt={nd.nombre} />
                        ) : (
                          <DoruletLogo size={18} mode="static" />
                        )}
                      </div>
                      <div className="near-doru-info">
                        <strong>{nd.nombre}</strong>
                        <span>
                          {nd.categoria}
                          {nd.direccion ? ` · ${nd.direccion}` : ''}
                        </span>
                      </div>
                      <div className="near-doru-score-col">
                        <span className="near-doru-score tabular">{nd.puntaje.toFixed(1)}</span>
                        <small className="tabular">-{nd.gap_to_doru.toFixed(1)}</small>
                      </div>
                      <ChevronRight size={15} strokeWidth={1.75} className="near-doru-chevron" />
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* 5. Editorial Recharts Grid */}
          <div className="charts-grid">{config.order.map((chartId) => renderChartCard(chartId))}</div>
        </>
      )}

      {/* Interactive 3D Flip Card Lightbox when tapping a Map Pin or Near-Doru row */}
      <PhotoLightbox
        experience={lightboxExp}
        allExperiences={experiences}
        onEdit={
          onEditExperience
            ? (exp) => {
                setLightboxExp(null);
                onEditExperience(exp);
              }
            : undefined
        }
        onClose={() => setLightboxExp(null)}
      />

      {/* Configurador "Personalizar mapa" Bottom Sheet */}
      {configOpen && (
        <div className="modal-backdrop" onClick={() => setConfigOpen(false)} role="dialog" aria-modal="true">
          <div className="modal-sheet map-config-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-handle" />
            <header className="modal-header">
              <div>
                <h2>Personalizar mapa</h2>
                <p>Activa, oculta o reordena los gráficos a tu gusto</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setConfigOpen(false)}
                aria-label="Cerrar"
              >
                <X size={20} strokeWidth={1.75} />
              </button>
            </header>

            <div className="modal-form">
              <div className="form-group">
                <label>Rango temporal global</label>
                <div className="pill-selector">
                  {RANGE_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      className={`select-pill ${config.range === opt.key ? 'active' : ''}`}
                      onClick={() => {
                        soundEngine.playTap();
                        setConfig((prev) => ({ ...prev, range: opt.key }));
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-group">
                <div className="label-row">
                  <label>Gráficos visibles y orden</label>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      soundEngine.playTap();
                      setConfig(defaultConfig());
                    }}
                  >
                    <RotateCcw size={13} strokeWidth={1.75} /> Restablecer
                  </button>
                </div>

                <div className="chart-config-list">
                  {config.order.map((id, idx) => (
                    <div key={id} className="chart-config-row">
                      <div className="chart-config-order">
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={idx === 0}
                          onClick={() => moveChart(id, -1)}
                          aria-label={`Subir ${CHART_META[id].title}`}
                        >
                          <ArrowUp size={14} strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={idx === config.order.length - 1}
                          onClick={() => moveChart(id, 1)}
                          aria-label={`Bajar ${CHART_META[id].title}`}
                        >
                          <ArrowDown size={14} strokeWidth={1.75} />
                        </button>
                      </div>

                      <div className="chart-config-label">
                        <strong>{CHART_META[id].title}</strong>
                        <span>{CHART_META[id].subtitle}</span>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={config.enabled[id]}
                        className={`toggle-switch ${config.enabled[id] ? 'is-on' : ''}`}
                        onClick={() => toggleChart(id)}
                      >
                        <span className="toggle-thumb" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
