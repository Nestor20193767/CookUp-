/**
 * Dorulet Constellation Math & Projection Engine
 * - Real Haversine distance in kilometers (never modifies saved coordinates)
 * - Chronological ("Ruta") & Astronomical Minimum Spanning Tree (Prim's algorithm)
 * - Cosine-corrected geographic projection with gentle outlier compression & node spacing
 *   so local Lima memories + distant trips (e.g. Cusco) both look artistic and legible
 * - Golden Spiral fallback for Annual Wrapped when fewer than 2 items have coordinates
 */

import type { Experience } from '../types';

export type ConstellationMode = 'astronomical' | 'chronological';

export interface ResolvedCoordEntry {
  lat: number;
  lon: number;
  approximate: boolean;
}

// Mirrors backend/insights.py district/zone fallback table so Map, 3D Flythrough & Annual Story
// always resolve the exact same memories & coordinates even before async /api/insights returns.
const FALLBACK_ZONE_COORDS: Array<[string, number, number]> = [
  ['miraflores', -12.1215, -77.0298],
  ['san isidro', -12.0968, -77.0353],
  ['barranco', -12.1489, -77.0206],
  ['santiago de surco', -12.1384, -76.9934],
  ['surco', -12.1384, -76.9934],
  ['san borja', -12.0931, -77.0019],
  ['centro histórico', -12.0464, -77.0428],
  ['centro de lima', -12.0464, -77.0428],
  ['magdalena', -12.0906, -77.07],
  ['la punta', -12.0722, -77.1644],
  ['callao', -12.0566, -77.1181],
  ['lomas de lúcumo', -12.2383, -76.8547],
  ['lomas de lucumo', -12.2383, -76.8547],
  ['lomas de lachay', -11.3586, -77.3686],
  ['marcahuasi', -11.7775, -76.575],
  ['autisha', -11.7458, -76.6056],
  ['huaraz', -9.5261, -77.5288],
  ['humantay', -13.3469, -72.57],
  ['cusco', -13.5319, -71.9675],
  ['arequipa', -16.409, -71.5375],
  ['máncora', -4.1039, -81.0478],
  ['mancora', -4.1039, -81.0478],
  ['huacachina', -14.0875, -75.7626],
  ['ica', -14.0875, -75.7626],
  ['jesus maria', -12.0726, -77.0496],
  ['jesús maría', -12.0726, -77.0496],
  ['lince', -12.0837, -77.0347],
  ['pueblo libre', -12.0778, -77.063],
  ['san miguel', -12.0776, -77.093],
  ['chorrillos', -12.1774, -77.0156],
  ['la molina', -12.0793, -76.9426],
  ['surquillo', -12.1128, -77.0119],
  ['primavera', -12.1112, -77.0008],
  ['jockey', -12.0859, -76.9762],
  ['larcomar', -12.1319, -77.0306],
  ['paracas', -13.835, -76.2508],
  ['lima', -12.106, -77.0305],
];

function deterministicFallbackOffset(expId: string, radius = 0.0022): [number, number] {
  let h1 = 2166136261;
  for (let i = 0; i < expId.length; i += 1) {
    h1 ^= expId.charCodeAt(i);
    h1 = Math.imul(h1, 16777619);
  }
  const b0 = (h1 >>> 0) & 0xff;
  const b1 = (h1 >>> 8) & 0xff;
  const angle = (b0 / 255) * Math.PI * 2;
  const dist = (0.35 + (b1 / 255) * 0.65) * radius;
  return [Math.sin(angle) * dist, Math.cos(angle) * dist];
}

/**
 * Unified coordinate resolver shared by Map Constellation, 3D Flythrough & Annual Wrapped Story.
 * Priority: 1) exact saved lat/lon, 2) backend resolvedCoords map, 3) client district/zone fallback.
 */
export function resolveGeoExperiences(
  experiences: Experience[],
  resolvedCoords: Record<string, ResolvedCoordEntry> = {}
): Array<{ exp: Experience; coord: ResolvedCoordEntry; isDoru: boolean }> {
  const out: Array<{ exp: Experience; coord: ResolvedCoordEntry; isDoru: boolean }> = [];

  for (const exp of experiences) {
    let coord: ResolvedCoordEntry | null = null;
    if (exp.lat != null && exp.lon != null && Number.isFinite(exp.lat) && Number.isFinite(exp.lon)) {
      coord = { lat: exp.lat, lon: exp.lon, approximate: false };
    } else if (resolvedCoords[exp.id]) {
      coord = resolvedCoords[exp.id];
    } else {
      const hay = (exp.direccion || '').trim().toLowerCase();
      if (hay && !hay.includes('online') && !hay.includes('digital')) {
        for (const [needle, zLat, zLon] of FALLBACK_ZONE_COORDS) {
          if (hay.includes(needle)) {
            const [dLat, dLon] = deterministicFallbackOffset(exp.id);
            coord = {
              lat: Number((zLat + dLat).toFixed(6)),
              lon: Number((zLon + dLon).toFixed(6)),
              approximate: true,
            };
            break;
          }
        }
      }
    }

    if (coord) {
      out.push({ exp, coord, isDoru: exp.puntaje >= 9.0 });
    }
  }

  return out;
}

export interface GeoExperienceInput {
  exp: Experience;
  lat: number;
  lon: number;
}

export interface ConstellationNode {
  id: string;
  exp: Experience;
  lat: number;
  lon: number;
  x: number;
  y: number;
  isDoru: boolean;
  orderIndex: number; // chronological order (0-based)
}

export interface ConstellationEdge {
  id: string;
  fromIndex: number; // index in nodes[]
  toIndex: number;   // index in nodes[]
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  km: number;        // genuine Haversine distance in km
  lengthPx: number;  // visual SVG stroke length for stroke-dashoffset animations
  involvesDoru: boolean;
  stepOrder: number; // animation draw order (0..edges.length-1)
}

export interface ConstellationGraph {
  mode: ConstellationMode;
  nodes: ConstellationNode[];
  edges: ConstellationEdge[];
  visitOrder: number[]; // node indices in smooth camera traversal order
  totalKm: number;
  dorusCount: number;
  isFallbackSpiral: boolean;
  width: number;
  height: number;
}

const EARTH_RADIUS_KM = 6371.0088;

/** Exact Haversine great-circle distance in kilometers between two GPS coordinates. */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_KM * c;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Projects lat/lon into [padding, size - padding] preserving geographic proportions via cos(lat).
 * Applies gentle log compression ONLY when extreme outliers exist (e.g. Lima + Cusco > 80 km)
 * and lightweight spacing passes so stars never stack invisibly on top of each other.
 */
function projectPoints(
  points: Array<{ lat: number; lon: number }>,
  width: number,
  height: number,
  paddingPct = 0.14
): Array<{ x: number; y: number }> {
  const n = points.length;
  if (n === 0) return [];
  if (n === 1) return [{ x: width / 2, y: height / 2 }];

  const medLat = median(points.map((p) => p.lat));
  const medLon = median(points.map((p) => p.lon));
  const cosLat = Math.max(0.25, Math.cos((medLat * Math.PI) / 180));

  // Local tangent-plane coordinates in km relative to median center
  const rawKm = points.map((p) => ({
    x: (p.lon - medLon) * 111.32 * cosLat,
    y: -(p.lat - medLat) * 110.574, // north is up (-y in SVG)
  }));

  // Detect extreme geographic spread (e.g. city cluster + intercity trip > 80 km)
  const radii = rawKm.map((p) => Math.hypot(p.x, p.y));
  const maxR = Math.max(...radii, 0);
  const nonZeroRadii = radii.filter((r) => r > 0.05);
  const medR = nonZeroRadii.length > 0 ? median(nonZeroRadii) : 0;

  let warped = rawKm;
  if (maxR > 80 && medR > 0 && maxR / medR > 6) {
    // Soft radial log compression preserves angles & relative layout while keeping clusters legible
    const scale = Math.max(2, medR);
    warped = rawKm.map((p) => {
      const r = Math.hypot(p.x, p.y);
      if (r < 1e-6) return { x: 0, y: 0 };
      const rComp = Math.log1p(r / scale);
      return { x: (p.x / r) * rComp, y: (p.y / r) * rComp };
    });
  }

  let minX = Math.min(...warped.map((p) => p.x));
  let maxX = Math.max(...warped.map((p) => p.x));
  let minY = Math.min(...warped.map((p) => p.y));
  let maxY = Math.max(...warped.map((p) => p.y));

  // Guard degenerate case where all points share exact same coordinate
  if (maxX - minX < 1e-6 && maxY - minY < 1e-6) {
    const r = Math.min(width, height) * 0.22;
    return points.map((_, idx) => {
      const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
      return {
        x: width / 2 + Math.cos(angle) * r,
        y: height / 2 + Math.sin(angle) * r,
      };
    });
  }

  const spanX = Math.max(maxX - minX, (maxY - minY) * 0.35, 1e-5);
  const spanY = Math.max(maxY - minY, (maxX - minX) * 0.35, 1e-5);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  const usableW = width * (1 - paddingPct * 2);
  const usableH = height * (1 - paddingPct * 2);
  const uniformScale = Math.min(usableW / spanX, usableH / spanY);

  const projected = warped.map((p) => ({
    x: width / 2 + (p.x - cx) * uniformScale,
    y: height / 2 + (p.y - cy) * uniformScale,
  }));

  // Gentle node-separation passes so close stars never completely overlap
  const minSep = Math.min(width, height) * (n > 14 ? 0.068 : 0.085);
  const padX = width * paddingPct;
  const padY = height * paddingPct;

  for (let iter = 0; iter < 14; iter += 1) {
    let moved = false;
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        let dx = projected[j].x - projected[i].x;
        let dy = projected[j].y - projected[i].y;
        let dist = Math.hypot(dx, dy);
        if (dist < minSep) {
          if (dist < 0.001) {
            const a = (i * 2.39996 + j) % (Math.PI * 2);
            dx = Math.cos(a);
            dy = Math.sin(a);
            dist = 1;
          }
          const push = (minSep - dist) * 0.38;
          const ux = dx / dist;
          const uy = dy / dist;
          projected[i].x = Math.max(padX, Math.min(width - padX, projected[i].x - ux * push));
          projected[i].y = Math.max(padY, Math.min(height - padY, projected[i].y - uy * push));
          projected[j].x = Math.max(padX, Math.min(width - padX, projected[j].x + ux * push));
          projected[j].y = Math.max(padY, Math.min(height - padY, projected[j].y + uy * push));
          moved = true;
        }
      }
    }
    if (!moved) break;
  }

  return projected.map((p) => ({
    x: Number(p.x.toFixed(2)),
    y: Number(p.y.toFixed(2)),
  }));
}

/**
 * Builds the full constellation graph (nodes, edges, traversal order & Haversine total km).
 */
export function buildConstellation(
  inputs: GeoExperienceInput[],
  mode: ConstellationMode = 'astronomical',
  width = 360,
  height = 360,
  paddingPct = 0.14
): ConstellationGraph {
  // Always sort chronologically first so #1 -> #2 -> #3 is deterministic
  const sorted = [...inputs].sort((a, b) => {
    const fCmp = (a.exp.fecha || '').localeCompare(b.exp.fecha || '');
    if (fCmp !== 0) return fCmp;
    return (a.exp.fecha_registro || '').localeCompare(b.exp.fecha_registro || '');
  });

  const projected = projectPoints(
    sorted.map((s) => ({ lat: s.lat, lon: s.lon })),
    width,
    height,
    paddingPct
  );

  const nodes: ConstellationNode[] = sorted.map((item, idx) => ({
    id: item.exp.id,
    exp: item.exp,
    lat: item.lat,
    lon: item.lon,
    x: projected[idx].x,
    y: projected[idx].y,
    isDoru: item.exp.puntaje >= 9.0,
    orderIndex: idx,
  }));

  const n = nodes.length;
  const dorusCount = nodes.filter((nd) => nd.isDoru).length;

  if (n <= 1) {
    return {
      mode,
      nodes,
      edges: [],
      visitOrder: n === 1 ? [0] : [],
      totalKm: 0,
      dorusCount,
      isFallbackSpiral: false,
      width,
      height,
    };
  }

  const rawPairs: Array<{ u: number; v: number; km: number }> = [];

  if (mode === 'chronological') {
    for (let i = 0; i < n - 1; i += 1) {
      const a = nodes[i];
      const b = nodes[i + 1];
      rawPairs.push({
        u: i,
        v: i + 1,
        km: haversineKm(a.lat, a.lon, b.lat, b.lon),
      });
    }
  } else {
    // Prim's Algorithm — Minimum Spanning Tree over real Haversine distances
    const inTree = new Array<boolean>(n).fill(false);
    const minDist = new Array<number>(n).fill(Infinity);
    const parent = new Array<number>(n).fill(-1);

    // Start from the first Doru if available, else node 0
    const startIdx = Math.max(0, nodes.findIndex((nd) => nd.isDoru));
    minDist[startIdx] = 0;

    for (let step = 0; step < n; step += 1) {
      let u = -1;
      let best = Infinity;
      for (let i = 0; i < n; i += 1) {
        if (!inTree[i] && minDist[i] < best) {
          best = minDist[i];
          u = i;
        }
      }
      if (u === -1) break;
      inTree[u] = true;

      if (parent[u] !== -1) {
        rawPairs.push({ u: parent[u], v: u, km: best });
      }

      for (let v = 0; v < n; v += 1) {
        if (inTree[v]) continue;
        const d = haversineKm(nodes[u].lat, nodes[u].lon, nodes[v].lat, nodes[v].lon);
        if (d < minDist[v]) {
          minDist[v] = d;
          parent[v] = u;
        }
      }
    }
  }

  const edges: ConstellationEdge[] = rawPairs.map((pair, idx) => {
    const a = nodes[pair.u];
    const b = nodes[pair.v];
    return {
      id: `${a.id}-${b.id}`,
      fromIndex: pair.u,
      toIndex: pair.v,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      km: Number(pair.km.toFixed(2)),
      lengthPx: Number(Math.hypot(b.x - a.x, b.y - a.y).toFixed(2)),
      involvesDoru: a.isDoru || b.isDoru,
      stepOrder: idx,
    };
  });

  // Smooth node visit order for the 3D flythrough
  const visitOrder: number[] = [];
  if (mode === 'chronological') {
    for (let i = 0; i < n; i += 1) visitOrder.push(i);
  } else {
    const seen = new Set<number>();
    if (edges.length > 0) {
      seen.add(edges[0].fromIndex);
      visitOrder.push(edges[0].fromIndex);
      for (const ed of edges) {
        if (!seen.has(ed.toIndex)) {
          seen.add(ed.toIndex);
          visitOrder.push(ed.toIndex);
        }
      }
    }
    for (let i = 0; i < n; i += 1) {
      if (!seen.has(i)) visitOrder.push(i);
    }
  }

  const totalKm = Number(edges.reduce((acc, e) => acc + e.km, 0).toFixed(1));

  return {
    mode,
    nodes,
    edges,
    visitOrder,
    totalKm,
    dorusCount,
    isFallbackSpiral: false,
    width,
    height,
  };
}

/**
 * Artistic Golden-Spiral fallback constellation for Annual Wrapped when < 2 memories
 * have real GPS coordinates — keeps Slide 3 luminous and balanced.
 */
export function buildSpiralConstellation(
  experiences: Experience[],
  width = 320,
  height = 240
): ConstellationGraph {
  const picked = experiences.slice(0, 12);
  const cx = width / 2;
  const cy = height / 2;
  const maxR = Math.min(width, height) * 0.36;

  const nodes: ConstellationNode[] = picked.map((exp, idx) => {
    const t = picked.length <= 1 ? 0 : idx / (picked.length - 1);
    const angle = idx * 2.15 - Math.PI / 2;
    const r = picked.length <= 1 ? 0 : 18 + t * (maxR - 18);
    return {
      id: exp.id,
      exp,
      lat: 0,
      lon: 0,
      x: Number((cx + Math.cos(angle) * r).toFixed(2)),
      y: Number((cy + Math.sin(angle) * r).toFixed(2)),
      isDoru: exp.puntaje >= 9.0,
      orderIndex: idx,
    };
  });

  const edges: ConstellationEdge[] = [];
  for (let i = 0; i < nodes.length - 1; i += 1) {
    const a = nodes[i];
    const b = nodes[i + 1];
    edges.push({
      id: `sp-${a.id}-${b.id}`,
      fromIndex: i,
      toIndex: i + 1,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      km: 0,
      lengthPx: Number(Math.hypot(b.x - a.x, b.y - a.y).toFixed(2)),
      involvesDoru: a.isDoru || b.isDoru,
      stepOrder: i,
    });
  }

  return {
    mode: 'astronomical',
    nodes,
    edges,
    visitOrder: nodes.map((_, i) => i),
    totalKm: 0,
    dorusCount: nodes.filter((n) => n.isDoru).length,
    isFallbackSpiral: true,
    width,
    height,
  };
}

/** Formats km cleanly in Spanish ("0.8 km", "14.2 km", "142 km"). */
export function formatKm(km: number): string {
  if (km < 0.05) return '0.0 km';
  if (km >= 100) return `${Math.round(km)} km`;
  return `${km.toFixed(1)} km`;
}

/** Generates an editorial title for the 2D Astral Poster without exposing street addresses. */
export function suggestConstellationTitle(
  experiences: Experience[],
  rangeLabel: string
): string {
  if (rangeLabel && rangeLabel !== 'Todo') {
    return `CONSTELACIÓN ${rangeLabel.toUpperCase()}`;
  }
  const cities = new Set<string>();
  experiences.forEach((e) => {
    const parts = (e.direccion || '')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const tail = parts[parts.length - 1];
    if (tail && tail.length <= 22) {
      cities.add(tail.toUpperCase());
    }
  });
  if (cities.size === 1) {
    return `CONSTELACIÓN ${Array.from(cities)[0]}`;
  }
  const years = new Set(
    experiences
      .map((e) => (e.fecha || '').slice(0, 4))
      .filter((y) => y.length === 4)
  );
  if (years.size === 1) {
    return `CONSTELACIÓN ${Array.from(years)[0]}`;
  }
  return 'MI CONSTELACIÓN DORULET';
}
