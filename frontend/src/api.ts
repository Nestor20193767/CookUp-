import type {
  AnalyticsData,
  AuthSessionResponse,
  Category,
  CurrencyCode,
  DuelCreatePayload,
  Experience,
  ExperiencePayload,
  HealthInfo,
  InsightsData,
  MeResponse,
  NotificationItem,
  OrbitDuel,
  OrbitInfo,
  OrbitPreviewResponse,
  OrbitType,
  PlaceSuggestion,
  PushDeviceInfo,
  RecapData,
  SpaceSettings,
  UserProfile,
  WishlistItem,
  WishlistPayload,
  ZoneOption,
} from './types';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const PIN_STORAGE_KEY = 'cookup_access_pin';
const TOKEN_STORAGE_KEY = 'dorulet_auth_token';
const ACTIVE_SPACE_KEY = 'dorulet_active_space';
const PUSH_ENDPOINT_KEY = 'dorulet_push_endpoint';

export function getSavedPin(): string {
  return localStorage.getItem(PIN_STORAGE_KEY) || '';
}

export function savePin(pin: string): void {
  if (pin) {
    localStorage.setItem(PIN_STORAGE_KEY, pin);
  } else {
    localStorage.removeItem(PIN_STORAGE_KEY);
  }
}

export function getAuthToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveAuthToken(token: string): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

export function getActiveSpaceId(): string {
  try {
    return localStorage.getItem(ACTIVE_SPACE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveActiveSpaceId(spaceId: string): void {
  try {
    if (spaceId) {
      localStorage.setItem(ACTIVE_SPACE_KEY, spaceId);
    } else {
      localStorage.removeItem(ACTIVE_SPACE_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

export function clearAuthSession(): void {
  saveAuthToken('');
  saveActiveSpaceId('');
}

export function getCachedPushEndpoint(): string {
  try {
    return localStorage.getItem(PUSH_ENDPOINT_KEY) || '';
  } catch {
    return '';
  }
}

export function setCachedPushEndpoint(endpoint: string): void {
  try {
    if (endpoint) {
      localStorage.setItem(PUSH_ENDPOINT_KEY, endpoint);
    } else {
      localStorage.removeItem(PUSH_ENDPOINT_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  const token = getAuthToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const activeSpace = getActiveSpaceId();
  if (activeSpace && !headers.has('X-CookUp-Space')) {
    headers.set('X-CookUp-Space', activeSpace);
  }
  const pin = getSavedPin();
  if (pin) {
    headers.set('X-CookUp-Code', pin);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let detail = `Error ${res.status}`;
    try {
      const data = await res.json();
      if (data?.detail) {
        if (typeof data.detail === 'string') {
          detail = data.detail;
        } else if (Array.isArray(data.detail) && data.detail[0]?.msg) {
          detail = String(data.detail[0].msg).replace(/^Value error,\s*/i, '');
        } else {
          detail = JSON.stringify(data.detail);
        }
      }
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(detail, res.status);
  }

  return res.json() as Promise<T>;
}

export const api = {
  health: (pingDb = false) =>
    request<HealthInfo>(pingDb ? '/api/health?db=1' : '/api/health'),
  authStatus: () =>
    request<{
      auth_required: boolean;
      account_mode?: boolean;
      has_legacy_album?: boolean;
      legacy_count?: number;
      legacy_pin_required?: boolean;
    }>('/api/auth/status'),
  verifyPin: (code: string) =>
    request<{ valid: boolean }>('/api/auth/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  // Accounts & Profile
  register: (payload: {
    display_name: string;
    email: string;
    password: string;
    accepted_terms: boolean;
    default_currency?: CurrencyCode;
  }) =>
    request<AuthSessionResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    request<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => request<MeResponse>('/api/auth/me'),
  updateProfile: (payload: {
    display_name?: string;
    avatar?: string;
    avatar_color?: string;
    onboarding_done?: boolean;
  }) =>
    request<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  changePassword: (current_password: string, new_password: string) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    }),
  exportUserJson: async () => {
    const headers = new Headers();
    const token = getAuthToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(`${API_BASE}/api/auth/export-json`, { headers });
    if (!res.ok) throw new ApiError('No se pudo exportar tus datos.', res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Dorulet_MisDatos_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  deleteAccount: (password: string, confirm_text: string) =>
    request<{ deleted: boolean }>('/api/auth/account', {
      method: 'DELETE',
      body: JSON.stringify({ password, confirm_text }),
    }),

  // Órbitas (Shared Spaces)
  listOrbits: () => request<OrbitInfo[]>('/api/orbits'),
  createOrbit: (payload: { name: string; orbit_type: OrbitType; icon?: string }) =>
    request<OrbitInfo>('/api/orbits', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  previewOrbit: (code: string) =>
    request<OrbitPreviewResponse>(`/api/orbits/preview/${encodeURIComponent(code)}`),
  joinOrbit: (code: string) =>
    request<{ already_member: boolean; orbit: OrbitInfo }>('/api/orbits/join', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  updateOrbit: (
    orbitId: string,
    payload: { name?: string; orbit_type?: OrbitType; icon?: string }
  ) =>
    request<OrbitInfo>(`/api/orbits/${encodeURIComponent(orbitId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  regenerateOrbitCode: (orbitId: string) =>
    request<OrbitInfo>(`/api/orbits/${encodeURIComponent(orbitId)}/regenerate-code`, {
      method: 'POST',
    }),
  leaveOrbit: (orbitId: string) =>
    request<{ left: boolean; orbit_id: string; backed_up_count: number }>(
      `/api/orbits/${encodeURIComponent(orbitId)}/leave`,
      { method: 'POST' }
    ),
  deleteOrbit: (orbitId: string) =>
    request<{ deleted: boolean; orbit_id: string; backed_up_count: number }>(
      `/api/orbits/${encodeURIComponent(orbitId)}`,
      { method: 'DELETE' }
    ),
  claimLegacyAlbum: (orbit_name: string, pin?: string) =>
    request<{ claimed: boolean; migrated_count: number; orbit: OrbitInfo }>(
      '/api/orbits/claim-legacy',
      {
        method: 'POST',
        body: JSON.stringify({ orbit_name, pin: pin || null }),
      }
    ),

  zones: (region?: string, tz?: string) => {
    const qs = new URLSearchParams();
    if (region) qs.set('region', region);
    if (tz) qs.set('tz', tz);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<ZoneOption[]>(`/api/zones${suffix}`);
  },
  searchPlaces: (q: string, lat?: number | null, lon?: number | null, lang?: string) => {
    const qs = new URLSearchParams({ q });
    if (lat != null && lon != null) {
      qs.set('lat', String(lat));
      qs.set('lon', String(lon));
    }
    if (lang) {
      qs.set('lang', lang);
    }
    return request<PlaceSuggestion[]>(`/api/places/search?${qs.toString()}`);
  },
  reversePlace: (lat: number, lon: number, lang?: string) => {
    const qs = new URLSearchParams({ lat: String(lat), lon: String(lon) });
    if (lang) qs.set('lang', lang);
    return request<{ name: string; address: string; lat: number; lon: number }>(
      `/api/places/reverse?${qs.toString()}`
    );
  },

  // Settings
  getSettings: () => request<SpaceSettings>('/api/settings'),
  updateSettings: (
    payload:
      | CurrencyCode
      | {
          currency?: CurrencyCode;
          notify_memories?: boolean;
          notify_achievements?: boolean;
          notify_wrapped?: boolean;
        }
  ) =>
    request<SpaceSettings>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(typeof payload === 'string' ? { currency: payload } : payload),
    }),

  // In-App Notification Center
  listNotifications: () =>
    request<{ unread_count: number; items: NotificationItem[] }>('/api/notifications'),
  markAllNotificationsRead: () =>
    request<{ ok: boolean; unread_count: number }>('/api/notifications/read-all', {
      method: 'POST',
    }),
  markNotificationRead: (id: number) =>
    request<{ ok: boolean; unread_count: number }>(`/api/notifications/${id}/read`, {
      method: 'POST',
    }),
  deleteNotification: (id: number) =>
    request<{ deleted: boolean; id: number; unread_count: number }>(
      `/api/notifications/${id}`,
      { method: 'DELETE' }
    ),
  clearAllNotifications: () =>
    request<{ cleared: boolean; unread_count: number }>('/api/notifications', {
      method: 'DELETE',
    }),

  // Categories
  listCategories: () => request<Category[]>('/api/categories'),
  createCategory: (name: string, icon = '✨') =>
    request<Category>('/api/categories', {
      method: 'POST',
      body: JSON.stringify({ name, icon }),
    }),
  updateCategory: (id: number, payload: { name?: string; icon?: string }) =>
    request<Category>(`/api/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteCategory: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/categories/${id}`, {
      method: 'DELETE',
    }),

  // Experiences
  listExperiences: (params?: {
    category_id?: number | null;
    min_score?: number;
    razon_especial?: string;
    compania?: string;
    rango_costo?: string;
    search?: string;
    sort_by?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.category_id != null) qs.set('category_id', String(params.category_id));
    if (params?.min_score != null) qs.set('min_score', String(params.min_score));
    if (params?.razon_especial && params.razon_especial !== 'Todas')
      qs.set('razon_especial', params.razon_especial);
    if (params?.compania && params.compania !== 'Todas') qs.set('compania', params.compania);
    if (params?.rango_costo && params.rango_costo !== 'Todos')
      qs.set('rango_costo', params.rango_costo);
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    if (params?.sort_by) qs.set('sort_by', params.sort_by);
    const query = qs.toString();
    return request<Experience[]>(`/api/experiences${query ? `?${query}` : ''}`);
  },
  createExperience: (payload: ExperiencePayload) => {
    const pushEndpoint = getCachedPushEndpoint();
    return request<Experience>('/api/experiences', {
      method: 'POST',
      headers: pushEndpoint ? { 'X-Push-Endpoint': pushEndpoint } : undefined,
      body: JSON.stringify(payload),
    });
  },
  updateExperience: (id: string, payload: Partial<ExperiencePayload>) =>
    request<Experience>(`/api/experiences/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteExperience: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/experiences/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Push Notifications (VAPID Web Push)
  getPushPublicKey: () => {
    const pushEndpoint = getCachedPushEndpoint();
    return request<{
      public_key: string;
      subscribed_count: number;
      enabled: boolean;
      devices?: PushDeviceInfo[];
    }>('/api/push/public-key', {
      headers: pushEndpoint ? { 'X-Push-Endpoint': pushEndpoint } : undefined,
    });
  },
  subscribePush: (payload: {
    endpoint: string;
    p256dh: string;
    auth: string;
    user_agent: string;
    previous_endpoint?: string;
    device_id?: string;
  }) =>
    request<{ subscribed: boolean; subscribed_count: number; devices?: PushDeviceInfo[] }>(
      '/api/push/subscribe',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  unsubscribePush: (endpoint: string) =>
    request<{ subscribed: boolean; subscribed_count: number; devices?: PushDeviceInfo[] }>(
      '/api/push/unsubscribe',
      {
        method: 'POST',
        body: JSON.stringify({ endpoint }),
      }
    ),
  deletePushDevice: (id: number) => {
    const pushEndpoint = getCachedPushEndpoint();
    return request<{ deleted: boolean; subscribed_count: number; devices?: PushDeviceInfo[] }>(
      `/api/push/devices/${id}`,
      {
        method: 'DELETE',
        headers: pushEndpoint ? { 'X-Push-Endpoint': pushEndpoint } : undefined,
      }
    );
  },
  testPush: () => {
    const pushEndpoint = getCachedPushEndpoint();
    return request<{ sent: number; failed: number; reason?: string; error?: string }>(
      '/api/push/test',
      {
        method: 'POST',
        headers: pushEndpoint ? { 'X-Push-Endpoint': pushEndpoint } : undefined,
      }
    );
  },

  // Analytics, Insights & Wrapped
  analytics: () => request<AnalyticsData>('/api/analytics'),
  insights: (range: 'month' | 'quarter' | 'year' | 'all' = 'all') =>
    request<InsightsData>(`/api/insights?range=${encodeURIComponent(range)}`),
  recap: (mode: 'monthly' | 'annual', period?: string) => {
    const qs = new URLSearchParams({ mode });
    if (period) qs.set('period', period);
    return request<RecapData>(`/api/recap?${qs.toString()}`);
  },

  // Wishlist ("Por Vivir")
  listWishlist: () => request<WishlistItem[]>('/api/wishlist'),
  createWishlist: (payload: WishlistPayload) =>
    request<WishlistItem>('/api/wishlist', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteWishlist: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/wishlist/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Blind Orbit Duels ("Duelo de Puntajes")
  listDuels: () => request<OrbitDuel[]>('/api/duels'),
  createDuel: (payload: DuelCreatePayload) =>
    request<OrbitDuel>('/api/duels', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  voteDuel: (id: string, puntaje: number, comentario = '') =>
    request<OrbitDuel>(`/api/duels/${encodeURIComponent(id)}/vote`, {
      method: 'POST',
      body: JSON.stringify({ puntaje, comentario }),
    }),
  revealDuel: (id: string) =>
    request<OrbitDuel>(`/api/duels/${encodeURIComponent(id)}/reveal`, {
      method: 'POST',
    }),
  deleteDuel: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/duels/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Excel Backup
  exportExcel: async () => {
    const headers = new Headers();
    const token = getAuthToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const activeSpace = getActiveSpaceId();
    if (activeSpace) headers.set('X-CookUp-Space', activeSpace);
    const res = await fetch(`${API_BASE}/api/export/excel`, { headers });
    if (!res.ok) throw new ApiError('No se pudo descargar el respaldo Excel.', res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Dorulet_Recuerdos_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  importExcel: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ imported: boolean; categories: number; experiences: number; message: string }>(
      '/api/import/excel',
      { method: 'POST', body: form }
    );
  },

  // International Beta Feedback & Bug Reports
  submitFeedback: (payload: {
    category: 'idea' | 'bug' | 'account';
    message: string;
    screenshot?: string | null;
    app_lang?: string;
    timezone?: string;
    user_agent?: string;
  }) =>
    request<{ ok: boolean; id: number }>('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
