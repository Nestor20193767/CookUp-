export type CurrencyCode = 'PEN' | 'USD';

export interface SpaceSettings {
  currency: CurrencyCode;
  notify_memories?: boolean;
  notify_achievements?: boolean;
  notify_wrapped?: boolean;
}

export interface NotificationItem {
  id: number;
  kind: 'doru' | 'recuerdo' | 'achievement' | 'wrapped' | 'nostalgia' | string;
  title: string;
  body: string;
  experience_id: string | null;
  deep_link: string;
  score: number | null;
  is_read: boolean;
  created_at: string;
}

export interface Category {
  id: number;
  name: string;
  icon: string;
  count: number;
  avg_score: number;
}

export interface Experience {
  id: string;
  category_id: number;
  categoria: string;
  category_icon: string;
  nombre: string;
  puntaje: number;
  fecha: string;
  direccion: string;
  lat: number | null;
  lon: number | null;
  razon_especial: string;
  comentarios: string;
  compania: string;
  quien_fue: string;
  rango_costo: string;
  monto: number | null;
  moneda: CurrencyCode;
  volveria: string;
  etiquetas: string;
  foto: string;
  fecha_registro: string;
}

export interface ExperiencePayload {
  category_id: number;
  nombre: string;
  puntaje: number;
  fecha: string;
  direccion: string;
  lat: number | null;
  lon: number | null;
  razon_especial: string;
  comentarios: string;
  compania: string;
  quien_fue: string;
  rango_costo: string;
  monto: number | null;
  moneda: CurrencyCode;
  volveria: string;
  etiquetas: string;
  foto: string;
}

export interface ZoneOption {
  label: string;
  nombre: string;
  lat: number | null;
  lon: number | null;
}

export interface PlaceSuggestion {
  id: string;
  name: string;
  subtitle: string;
  address: string;
  lat: number;
  lon: number;
  source: 'osm' | 'zone';
}

export interface AnalyticsSummary {
  total: number;
  dorus_count: number;
  avg_score: number;
  categories_count: number;
  top_experience: {
    id: string;
    nombre: string;
    puntaje: number;
    categoria: string;
  } | null;
  top_category: { name: string; count: number } | null;
  top_reason: { name: string; count: number } | null;
  latest_date: string | null;
  would_return_pct: number;
}

export interface AnalyticsData {
  summary: AnalyticsSummary;
  monthly: Array<Record<string, string | number>>;
  category_names: string[];
  reasons: Array<{ name: string; value: number }>;
  locations: Array<{ zone: string; avg_score: number; count: number }>;
  score_distribution: Array<{ range: string; count: number }>;
  company_stats: Array<{ compania: string; avg_score: number; count: number }>;
  cost_stats: Array<{ rango_costo: string; avg_score: number; count: number }>;
}

export interface RecapBadge {
  id: string;
  icon: string;
  title: string;
  desc: string;
  group: string;
  color: string;
  unlocked: boolean;
  current: number;
  target: number;
  unit?: string;
}

export interface ExigenciaProfile {
  ratio_pct: number;
  label: string;
  description: string;
}

export interface RecapData {
  mode: 'monthly' | 'annual';
  selected_period: string | null;
  available_periods: string[];
  total: number;
  dorus_count: number;
  exigencia: ExigenciaProfile;
  avg_score: number;
  categories_explored: number;
  top_reason: string | null;
  top_zone: string | null;
  top_category: string | null;
  would_return_pct?: number;
  top_categories?: Array<{
    name: string;
    icon: string;
    count: number;
    pct: number;
  }>;
  spent_totals: Record<string, number>;
  monthly_timeline?: Array<{
    month_num: number;
    label: string;
    full_label: string;
    count: number;
    avg_score: number;
    dorus_count: number;
  }>;
  golden_month?: {
    month_num: number;
    label: string;
    full_label: string;
    count: number;
    avg_score: number;
    dorus_count: number;
  } | null;
  awards?: {
    top_zone: { name: string; count: number; avg_score: number } | null;
    best_value: { nombre: string; puntaje: number; rango_costo: string; categoria: string } | null;
    top_occasion: { name: string; count: number } | null;
  } | null;
  half_year_comparison?: {
    h1_avg: number | null;
    h2_avg: number | null;
    h1_count: number;
    h2_count: number;
  } | null;
  badges: RecapBadge[];
  locked_badges: RecapBadge[];
  total_badges_catalog: number;
  doru_of_period: Experience | null;
  doru_items: Experience[];
  para_repetir: Experience[];
  top_items: Experience[];
  photo_memories: Experience[];
}

export interface HealthInfo {
  status: string;
  service: string;
  database: string;
  auth_required: boolean;
  timestamp: string;
}

export interface PushDeviceInfo {
  id: number;
  label: string;
  created_at: string;
  is_current: boolean;
}

export interface InsightDiscovery {
  id: string;
  kicker: string;
  accent: 'gold' | 'coral' | 'indigo';
  highlight: string;
  headline: string;
  detail: string;
}

export interface NearDoruItem {
  id: string;
  nombre: string;
  puntaje: number;
  categoria: string;
  fecha: string;
  direccion: string;
  gap_to_doru: number;
}

export interface InsightsData {
  range: 'month' | 'quarter' | 'year' | 'all';
  total: number;
  bento_kpis: {
    dorus_ratio: {
      pct: number;
      dorus_count: number;
      total: number;
      label: string;
    };
    last_doru: {
      id: string;
      nombre: string;
      puntaje: number;
      fecha: string;
      days_ago: number | null;
    } | null;
    zones_explored: {
      count: number;
      top_zone: string | null;
      top_zone_avg: number | null;
    };
    repeat_and_rhythm: {
      would_return_pct: number;
      avg_score: number;
      avg_days_between: number | null;
      avg_ticket_pen: number | null;
      avg_ticket_usd: number | null;
    };
  };
  discoveries: InsightDiscovery[];
  near_dorus: NearDoruItem[];
  resolved_coords: Record<string, { lat: number; lon: number; approximate: boolean }>;
}
