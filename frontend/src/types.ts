export type CurrencyCode = 'PEN' | 'USD' | 'COP' | 'MXN' | 'ARS';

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
  author_user_id?: string | null;
  author_name?: string;
  can_edit?: boolean;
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
  target_spaces?: string[];
}

export type OrbitType = 'pareja' | 'amigos' | 'familia' | 'trabajo' | 'otro';

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  avatar: string;
  avatar_color: string;
  personal_space_id: string;
  onboarding_done: boolean;
  created_at: string;
}

export interface OrbitMemberInfo {
  user_id: string;
  display_name: string;
  avatar: string;
  avatar_color: string;
  role: 'admin' | 'member' | string;
  joined_at: string;
}

export interface OrbitInfo {
  id: string;
  name: string;
  orbit_type: OrbitType;
  icon: string;
  invite_code: string;
  invite_code_formatted: string;
  role: 'admin' | 'member' | string;
  is_admin: boolean;
  members: OrbitMemberInfo[];
  member_count: number;
  created_at: string;
}

export interface OrbitPreviewResponse {
  orbit: OrbitInfo;
  already_member: boolean;
  is_full: boolean;
}

export interface ProfileStats {
  total_memories: number;
  total_dorus: number;
  orbits_count: number;
  unlocked_badges: number;
}

export interface AuthSessionResponse {
  token: string;
  user: UserProfile;
  orbits: OrbitInfo[];
  has_legacy_album: boolean;
  legacy_count: number;
  legacy_pin_required: boolean;
}

export interface MeResponse {
  user: UserProfile;
  orbits: OrbitInfo[];
  stats: ProfileStats;
  has_legacy_album: boolean;
  legacy_count: number;
  legacy_pin_required: boolean;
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

export interface OrbitBlendMemberStat {
  user_id: string;
  display_name: string;
  first_name: string;
  avatar: string;
  avatar_color: string;
  count: number;
  share_pct: number;
  avg_score: number;
  dorus_count: number;
  photos_count: number;
  photo_memories_count: number;
  avg_note_len: number;
  top_category: string | null;
  top_category_icon: string;
}

export interface OrbitBlendAward {
  id: string;
  role: string;
  icon: 'sparkles' | 'star' | 'camera' | 'pen' | 'flame' | string;
  accent: 'gold' | 'coral' | 'indigo' | string;
  metric: string;
  winner: OrbitBlendMemberStat;
}

export interface OrbitBlendData {
  orbit_id: string;
  orbit_name: string;
  orbit_type: OrbitType | string;
  is_couple: boolean;
  total_members: number;
  active_count: number;
  members: OrbitBlendMemberStat[];
  active_members: OrbitBlendMemberStat[];
  contrast: {
    kind: 'sync' | 'contrast';
    headline: string;
    detail: string;
    strictest: OrbitBlendMemberStat;
    warmest: OrbitBlendMemberStat;
  } | null;
  awards: OrbitBlendAward[];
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
  orbit_blend?: OrbitBlendData | null;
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
      avg_ticket_by_currency?: Record<string, number>;
    };
  };
  discoveries: InsightDiscovery[];
  near_dorus: NearDoruItem[];
  resolved_coords: Record<string, { lat: number; lon: number; approximate: boolean }>;
}

export interface WishlistItem {
  id: string;
  nombre: string;
  categoria: string;
  category_icon: string;
  direccion: string;
  lat: number | null;
  lon: number | null;
  rango_costo: string;
  nota: string;
  url_ref: string;
  added_by_user_id?: string | null;
  added_by_name?: string;
  created_at: string;
}

export interface WishlistPayload {
  nombre: string;
  categoria?: string;
  category_icon?: string;
  direccion?: string;
  lat?: number | null;
  lon?: number | null;
  rango_costo?: string;
  nota?: string;
  url_ref?: string;
}

export interface OrbitDuelVote {
  user_id: string;
  display_name: string;
  avatar: string;
  avatar_color: string;
  puntaje: number | null;
  comentario: string;
  has_voted: boolean;
  is_me: boolean;
}

export interface OrbitDuel {
  id: string;
  nombre: string;
  categoria: string;
  category_icon: string;
  direccion: string;
  status: 'open' | 'revealed';
  created_by_name: string;
  created_at: string;
  revealed_at: string;
  my_voted: boolean;
  votes_count: number;
  expected_voters: number;
  can_reveal_early?: boolean;
  avg_score: number | null;
  sync_pct: number | null;
  votes: OrbitDuelVote[];
}

export interface DuelCreatePayload {
  nombre: string;
  categoria?: string;
  category_icon?: string;
  direccion?: string;
  my_puntaje: number;
  my_comentario?: string;
}
