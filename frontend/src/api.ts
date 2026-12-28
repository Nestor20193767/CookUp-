import type {
  AnalyticsData,
  Category,
  CurrencyCode,
  Experience,
  ExperiencePayload,
  HealthInfo,
  InsightsData,
  NotificationItem,
  PlaceSuggestion,
  PushDeviceInfo,
  RecapData,
  SpaceSettings,
  ZoneOption,
} from './types';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const PIN_STORAGE_KEY = 'cookup_access_pin';
const PUSH_ENDPOINT_KEY = 'dorulet_push_endpoint';

export function getSavedPin(): string {
  return localStorage.getItem(PIN_STORAGE_KEY) || '';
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

export function savePin(pin: string): void {
  if (pin) {
    localStorage.setItem(PIN_STORAGE_KEY, pin);
  } else {
    localStorage.removeItem(PIN_STORAGE_KEY);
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
        detail = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(detail, res.status);
  }

  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthInfo>('/api/health'),
  authStatus: () => request<{ auth_required: boolean }>('/api/auth/status'),
  verifyPin: (code: string) =>
    request<{ valid: boolean }>('/api/auth/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  zones: () => request<ZoneOption[]>('/api/zones'),
  searchPlaces: (q: string, lat?: number | null, lon?: number | null) => {
    const qs = new URLSearchParams({ q });
    if (lat != null && lon != null) {
      qs.set('lat', String(lat));
      qs.set('lon', String(lon));
    }
    return request<PlaceSuggestion[]>(`/api/places/search?${qs.toString()}`);
  },
  reversePlace: (lat: number, lon: number) =>
    request<{ name: string; address: string; lat: number; lon: number }>(
      `/api/places/reverse?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(
        String(lon)
      )}`
    ),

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
    if (params?.razon_especial && params.razon_especial !== 'Todas') qs.set('razon_especial', params.razon_especial);
    if (params?.compania && params.compania !== 'Todas') qs.set('compania', params.compania);
    if (params?.rango_costo && params.rango_costo !== 'Todos') qs.set('rango_costo', params.rango_costo);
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

  // Excel Backup
  exportExcel: async () => {
    const headers = new Headers();
    const pin = getSavedPin();
    if (pin) headers.set('X-CookUp-Code', pin);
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
};
