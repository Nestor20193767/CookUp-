/**
 * Multi-photo helpers (100% backward-compatible with single-photo records).
 * Stores 1 photo as a plain string or 2..N photos as a JSON string array in `foto`.
 */
export const MAX_PHOTOS_PER_EXPERIENCE = 6;

export function parsePhotos(foto?: string | null): string[] {
  if (!foto) return [];
  const trimmed = foto.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
      }
    } catch {
      return [];
    }
  }
  return [trimmed];
}

export function serializePhotos(photos: string[]): string {
  const clean = photos.map((p) => p.trim()).filter(Boolean).slice(0, MAX_PHOTOS_PER_EXPERIENCE);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  return JSON.stringify(clean);
}

export function getCoverPhoto(foto?: string | null): string {
  return parsePhotos(foto)[0] || '';
}
