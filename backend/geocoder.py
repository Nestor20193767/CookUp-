"""
Dorulet Free Place Autocomplete & Reverse Geocoding Service (Zero API Keys, Zero Dependencies).
Uses:
  1. Instant local match against curated POPULAR_ZONES (Lima districts + Peruvian trekking routes)
  2. Photon by Komoot (OpenStreetMap-powered fast fuzzy search biased around Lima/user GPS)
  3. OpenStreetMap Nominatim fallback for address search and reverse geocoding
Includes an in-memory TTL cache to stay gentle on community OSM servers and feel instant on mobile.
"""

from __future__ import annotations

import json
import logging
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Optional

from backend.constants import POPULAR_ZONES

logger = logging.getLogger("dorulet.geocoder")
USER_AGENT = "DoruletApp/3.0 (https://dorulet.app; private-memories-journal)"
_GEO_CACHE_TTL = 600.0  # 10 minutes
_GEO_LOCK = threading.Lock()
_GEO_CACHE: dict[str, tuple[float, Any]] = {}


def _geo_cache_get(key: str) -> Optional[Any]:
    now = time.monotonic()
    with _GEO_LOCK:
        entry = _GEO_CACHE.get(key)
        if not entry:
            return None
        exp, val = entry
        if now >= exp:
            _GEO_CACHE.pop(key, None)
            return None
        return val


def _geo_cache_set(key: str, val: Any) -> None:
    with _GEO_LOCK:
        # Keep memory bounded even over long uptime
        if len(_GEO_CACHE) > 400:
            now = time.monotonic()
            for k in [k for k, (e, _) in _GEO_CACHE.items() if now >= e]:
                _GEO_CACHE.pop(k, None)
            if len(_GEO_CACHE) > 400:
                _GEO_CACHE.clear()
        _GEO_CACHE[key] = (time.monotonic() + _GEO_CACHE_TTL, val)


def _fetch_json(url: str, timeout: float = 4.5, lang: str = "es") -> Optional[Any]:
    accept_lang = "en-US,en;q=0.9,es;q=0.5" if lang == "en" else "es-419,es;q=0.9,en;q=0.5"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/json",
            "Accept-Language": accept_lang,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return json.loads(raw)
    except urllib.error.HTTPError as exc:
        if exc.code in (403, 429):
            logger.warning("Geocoder rate-limited/blocked (%s) for %s", exc.code, url.split("?")[0])
        else:
            logger.debug("Geocoder HTTP %s for %s", exc.code, url.split("?")[0])
        return None
    except Exception as exc:
        logger.debug("Geocoder request failed (%s) for %s", type(exc).__name__, url.split("?")[0])
        return None


def _match_popular_zones(query: str) -> list[dict[str, Any]]:
    needle = query.strip().lower()
    if not needle:
        return []
    matches: list[dict[str, Any]] = []
    for label, info in POPULAR_ZONES.items():
        if info.get("lat") is None or info.get("lon") is None:
            continue
        nombre = str(info.get("nombre", label))
        if needle in label.lower() or needle in nombre.lower():
            matches.append(
                {
                    "id": f"zone-{label.lower()[:24]}",
                    "name": label.split(",")[0].strip(),
                    "subtitle": nombre,
                    "address": nombre,
                    "lat": round(float(info["lat"]), 6),
                    "lon": round(float(info["lon"]), 6),
                    "source": "zone",
                }
            )
    return matches[:3]


def _format_photon_feature(feat: dict[str, Any], idx: int) -> Optional[dict[str, Any]]:
    geom = feat.get("geometry") or {}
    coords = geom.get("coordinates") or []
    if len(coords) < 2:
        return None
    lon, lat = float(coords[0]), float(coords[1])
    props = feat.get("properties") or {}

    name = str(props.get("name") or "").strip()
    street = str(props.get("street") or "").strip()
    housenumber = str(props.get("housenumber") or "").strip()
    district = str(props.get("district") or props.get("suburb") or props.get("locality") or "").strip()
    city = str(props.get("city") or props.get("county") or props.get("state") or "").strip()

    street_line = f"{street} {housenumber}".strip() if street else ""

    if not name:
        name = street_line or district or city
    if not name:
        return None

    subtitle_parts: list[str] = []
    for part in (street_line, district, city):
        if part and part.lower() != name.lower() and part.lower() not in [p.lower() for p in subtitle_parts]:
            subtitle_parts.append(part)

    subtitle = ", ".join(subtitle_parts[:3]) or str(props.get("country") or "")
    address = f"{name}, {', '.join(subtitle_parts[:2])}" if subtitle_parts else name
    osm_id = props.get("osm_id") or idx

    return {
        "id": f"photon-{osm_id}-{idx}",
        "name": name,
        "subtitle": subtitle,
        "address": address[:220],
        "lat": round(lat, 6),
        "lon": round(lon, 6),
        "source": "osm",
    }


def _search_photon(
    query: str,
    bias_lat: Optional[float] = None,
    bias_lon: Optional[float] = None,
    limit: int = 6,
    lang: str = "es",
) -> list[dict[str, Any]]:
    q_params: dict[str, str] = {
        "q": query,
        "limit": str(limit),
    }
    if bias_lat is not None and bias_lon is not None:
        q_params["lat"] = f"{bias_lat:.5f}"
        q_params["lon"] = f"{bias_lon:.5f}"
    params = urllib.parse.urlencode(q_params)
    data = _fetch_json(f"https://photon.komoot.io/api/?{params}", lang=lang)
    if not isinstance(data, dict):
        return []
    out: list[dict[str, Any]] = []
    for idx, feat in enumerate(data.get("features") or []):
        item = _format_photon_feature(feat, idx)
        if item:
            out.append(item)
    return out


def _search_nominatim(
    query: str,
    bias_lat: Optional[float] = None,
    bias_lon: Optional[float] = None,
    limit: int = 6,
    lang: str = "es",
) -> list[dict[str, Any]]:
    q_params: dict[str, str] = {
        "q": query,
        "format": "jsonv2",
        "addressdetails": "1",
        "limit": str(limit),
    }
    # Soft viewbox bias (~180 km around user's region) WITHOUT restricting countries globally!
    if bias_lat is not None and bias_lon is not None and (bias_lat != 0.0 or bias_lon != 0.0):
        d_lat, d_lon = 1.6, 1.8
        q_params["viewbox"] = f"{bias_lon - d_lon:.4f},{bias_lat + d_lat:.4f},{bias_lon + d_lon:.4f},{bias_lat - d_lat:.4f}"
        q_params["bounded"] = "0"
    params = urllib.parse.urlencode(q_params)
    data = _fetch_json(f"https://nominatim.openstreetmap.org/search?{params}", lang=lang)
    if not isinstance(data, list):
        return []

    out: list[dict[str, Any]] = []
    for idx, row in enumerate(data):
        try:
            lat = round(float(row["lat"]), 6)
            lon = round(float(row["lon"]), 6)
        except Exception:
            continue
        addr = row.get("address") or {}
        name = str(row.get("name") or "").strip()
        road = str(addr.get("road") or "").strip()
        house = str(addr.get("house_number") or "").strip()
        district = str(
            addr.get("suburb")
            or addr.get("city_district")
            or addr.get("neighbourhood")
            or addr.get("town")
            or ""
        ).strip()
        city = str(addr.get("city") or addr.get("state") or "").strip()

        street_line = f"{road} {house}".strip() if road else ""
        if not name:
            name = street_line or district or str(row.get("display_name", "")).split(",")[0].strip()
        if not name:
            continue

        parts: list[str] = []
        for p in (street_line, district, city):
            if p and p.lower() != name.lower() and p.lower() not in [x.lower() for x in parts]:
                parts.append(p)
        subtitle = ", ".join(parts[:3]) or str(row.get("display_name", ""))[:120]
        address = f"{name}, {', '.join(parts[:2])}" if parts else name

        out.append(
            {
                "id": f"nom-{row.get('place_id', idx)}",
                "name": name,
                "subtitle": subtitle,
                "address": address[:220],
                "lat": lat,
                "lon": lon,
                "source": "osm",
            }
        )
    return out


def search_places(
    query: str,
    bias_lat: Optional[float] = None,
    bias_lon: Optional[float] = None,
    limit: int = 6,
    lang: str = "es",
) -> list[dict[str, Any]]:
    clean_q = " ".join((query or "").split())
    if len(clean_q) < 2:
        return []

    norm_lang = "en" if (lang or "").lower().startswith("en") else "es"
    lat_key = f"{round(bias_lat, 1)}" if bias_lat is not None else "global"
    lon_key = f"{round(bias_lon, 1)}" if bias_lon is not None else "global"
    cache_key = f"s:{norm_lang}:{clean_q.lower()}:{lat_key}:{lon_key}"
    cached = _geo_cache_get(cache_key)
    if cached is not None:
        return cached

    results: list[dict[str, Any]] = []
    seen_keys: set[str] = set()

    def _add(items: list[dict[str, Any]]) -> None:
        for it in items:
            dedup = f"{it['name'].lower()}:{round(it['lat'], 3)}:{round(it['lon'], 3)}"
            if dedup in seen_keys:
                continue
            seen_keys.add(dedup)
            results.append(it)

    # 1. Only boost curated Peru/Lima zones when the user is explicitly biased inside Peru
    is_near_peru = (
        bias_lat is not None
        and bias_lon is not None
        and (-19.0 <= bias_lat <= 0.5)
        and (-82.5 <= bias_lon <= -68.0)
    )
    if is_near_peru:
        _add(_match_popular_zones(clean_q))

    # 2. Fast global OSM autocomplete via Photon (biased around user's region / GPS)
    photon_hits = _search_photon(clean_q, bias_lat, bias_lon, limit=limit, lang=norm_lang)
    _add(photon_hits)

    # 3. Global Nominatim fallback if Photon returned fewer than 2 hits
    if len(results) < 2:
        _add(_search_nominatim(clean_q, bias_lat=bias_lat, bias_lon=bias_lon, limit=limit, lang=norm_lang))

    final = results[:limit]
    _geo_cache_set(cache_key, final)
    return final


def reverse_geocode(lat: float, lon: float, lang: str = "es") -> dict[str, Any]:
    r_lat = round(float(lat), 5)
    r_lon = round(float(lon), 5)
    norm_lang = "en" if (lang or "").lower().startswith("en") else "es"
    cache_key = f"r:{norm_lang}:{r_lat}:{r_lon}"
    cached = _geo_cache_get(cache_key)
    if cached is not None:
        return cached

    # Primary: Nominatim reverse
    params = urllib.parse.urlencode(
        {
            "lat": f"{r_lat}",
            "lon": f"{r_lon}",
            "format": "jsonv2",
            "addressdetails": "1",
            "zoom": "18",
        }
    )
    data = _fetch_json(f"https://nominatim.openstreetmap.org/reverse?{params}", lang=norm_lang)
    if isinstance(data, dict) and data.get("address"):
        addr = data.get("address") or {}
        place_name = str(data.get("name") or "").strip()
        road = str(addr.get("road") or "").strip()
        house = str(addr.get("house_number") or "").strip()
        district = str(
            addr.get("suburb")
            or addr.get("city_district")
            or addr.get("neighbourhood")
            or addr.get("town")
            or addr.get("village")
            or ""
        ).strip()
        city = str(addr.get("city") or addr.get("state") or "").strip()
        street_line = f"{road} {house}".strip() if road else ""

        parts: list[str] = []
        for p in (place_name, street_line, district, city):
            if p and p.lower() not in [x.lower() for x in parts]:
                parts.append(p)

        clean_address = ", ".join(parts[:3]) or str(data.get("display_name", ""))[:140]
        res = {
            "name": place_name or street_line or district or "Ubicación seleccionada",
            "address": clean_address[:220],
            "lat": round(float(lat), 6),
            "lon": round(float(lon), 6),
        }
        _geo_cache_set(cache_key, res)
        return res

    # Fallback: Photon reverse
    p_data = _fetch_json(f"https://photon.komoot.io/reverse?lat={r_lat}&lon={r_lon}")
    if isinstance(p_data, dict) and p_data.get("features"):
        formatted = _format_photon_feature(p_data["features"][0], 0)
        if formatted:
            res = {
                "name": formatted["name"],
                "address": formatted["address"],
                "lat": round(float(lat), 6),
                "lon": round(float(lon), 6),
            }
            _geo_cache_set(cache_key, res)
            return res

    fallback = {
        "name": "Ubicación en el mapa",
        "address": f"{r_lat:.4f}, {r_lon:.4f}",
        "lat": round(float(lat), 6),
        "lon": round(float(lon), 6),
    }
    _geo_cache_set(cache_key, fallback)
    return fallback
