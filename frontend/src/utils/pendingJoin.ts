/**
 * Persistent 24-hour Magic Link (?join=CODE) storage in localStorage.
 * Survives mobile app switching, reloads, and account registration flows.
 * Automatically purged upon expiration or after joining the Órbita.
 */

const PENDING_JOIN_KEY = 'dorulet_pending_join';
const TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

interface StoredJoin {
  code: string;
  expiresAt: number;
}

export function normalizeOrbitCode(raw: string): string {
  return (raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function savePendingJoinCode(rawCode: string): string | null {
  const clean = normalizeOrbitCode(rawCode);
  if (clean.length < 4) return null;
  try {
    const payload: StoredJoin = {
      code: clean,
      expiresAt: Date.now() + TTL_MS,
    };
    localStorage.setItem(PENDING_JOIN_KEY, JSON.stringify(payload));
    return clean;
  } catch {
    return clean;
  }
}

export function getPendingJoinCode(): string | null {
  try {
    const raw = localStorage.getItem(PENDING_JOIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredJoin>;
    if (!parsed.code || !parsed.expiresAt || Date.now() > parsed.expiresAt) {
      localStorage.removeItem(PENDING_JOIN_KEY);
      return null;
    }
    return normalizeOrbitCode(parsed.code) || null;
  } catch {
    try {
      localStorage.removeItem(PENDING_JOIN_KEY);
    } catch {
      // ignore
    }
    return null;
  }
}

export function clearPendingJoinCode(): void {
  try {
    localStorage.removeItem(PENDING_JOIN_KEY);
  } catch {
    // ignore
  }
}
