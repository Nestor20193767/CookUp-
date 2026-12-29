"""
Dorulet Insights, Bento KPIs & Smart Geo-Resolution Engine.
Computes editorial discoveries, 2x2 Bento KPIs, "A un paso de ser Doru" (8.5 - 8.9)
candidates, and fallback map coordinates from POPULAR_ZONES — 100% pure Python,
zero extra dependencies, designed for Azure SQL Always Free + Container Apps.
"""

from __future__ import annotations

import hashlib
import math
from collections import defaultdict
from datetime import date, datetime
from typing import Any, Iterable, Optional

from backend.constants import POPULAR_ZONES

ES_WEEKDAYS = [
    "Lunes",
    "Martes",
    "Miércoles",
    "Jueves",
    "Viernes",
    "Sábados",
    "Domingos",
]

ES_MONTHS = [
    "Enero",
    "Febrero",
    "Marzo",
    "Abril",
    "Mayo",
    "Junio",
    "Julio",
    "Agosto",
    "Septiembre",
    "Octubre",
    "Noviembre",
    "Diciembre",
]

# Keyword -> (lat, lon) table built from POPULAR_ZONES plus common Peruvian districts/places
_ZONE_COORDS: list[tuple[str, float, float]] = []
for _label, _info in POPULAR_ZONES.items():
    if _info.get("lat") is not None and _info.get("lon") is not None:
        _lat = float(_info["lat"])
        _lon = float(_info["lon"])
        _ZONE_COORDS.append((_label.lower(), _lat, _lon))
        primary = _label.split(",")[0].strip().lower()
        if primary and primary != _label.lower():
            _ZONE_COORDS.append((primary, _lat, _lon))
        nombre = str(_info.get("nombre", "")).split(",")[0].strip().lower()
        if nombre and nombre not in (primary, _label.lower()):
            _ZONE_COORDS.append((nombre, _lat, _lon))

# Helpful extra Lima & Peru districts so user-typed addresses map cleanly even without dropdown
_EXTRA_DISTRICT_COORDS: list[tuple[str, float, float]] = [
    ("surco", -12.1384, -76.9934),
    ("san borja", -12.0931, -77.0019),
    ("miraflores", -12.1215, -77.0298),
    ("barranco", -12.1489, -77.0206),
    ("san isidro", -12.0968, -77.0353),
    ("jesus maria", -12.0726, -77.0496),
    ("jesús maría", -12.0726, -77.0496),
    ("lince", -12.0837, -77.0347),
    ("pueblo libre", -12.0778, -77.0630),
    ("san miguel", -12.0776, -77.0930),
    ("chorrillos", -12.1774, -77.0156),
    ("la molina", -12.0793, -76.9426),
    ("magdalena", -12.0906, -77.0700),
    ("surquillo", -12.1128, -77.0119),
    ("primavera", -12.1112, -77.0008),
    ("jockey", -12.0859, -76.9762),
    ("larcomar", -12.1319, -77.0306),
    ("paracas", -13.8350, -76.2508),
    ("huacachina", -14.0875, -75.7626),
    ("cusco", -13.5319, -71.9675),
    ("arequipa", -16.4090, -71.5375),
    ("huaraz", -9.5261, -77.5288),
    ("máncora", -4.1039, -81.0478),
    ("mancora", -4.1039, -81.0478),
    ("callao", -12.0566, -77.1181),
    ("la punta", -12.0722, -77.1644),
    ("lima", -12.1060, -77.0305),
    # Colombia
    ("bogotá", 4.7110, -74.0721),
    ("bogota", 4.7110, -74.0721),
    ("medellín", 6.2442, -75.5812),
    ("medellin", 6.2442, -75.5812),
    ("el poblado", 6.2088, -75.5670),
    ("chapinero", 4.6459, -74.0631),
    ("cartagena", 10.3910, -75.4794),
    ("cali", 3.4516, -76.5320),
    # México
    ("cdmx", 19.4326, -99.1332),
    ("ciudad de méxico", 19.4326, -99.1332),
    ("mexico city", 19.4326, -99.1332),
    ("roma norte", 19.4194, -99.1620),
    ("condesa", 19.4111, -99.1746),
    ("polanco", 19.4320, -99.1947),
    ("monterrey", 25.6866, -100.3161),
    ("guadalajara", 20.6597, -103.3496),
    ("cancún", 21.1619, -86.8515),
    ("cancun", 21.1619, -86.8515),
    ("playa del carmen", 20.6296, -87.0739),
    # Argentina
    ("buenos aires", -34.6037, -58.3816),
    ("palermo", -34.5889, -58.4305),
    ("recoleta", -34.5875, -58.3974),
    ("san telmo", -34.6212, -58.3731),
    ("puerto madero", -34.6177, -58.3621),
    ("córdoba", -31.4201, -64.1888),
    ("mendoza", -32.8895, -68.8458),
    ("bariloche", -41.1335, -71.3103),
    # USA
    ("new york", 40.7128, -74.0060),
    ("manhattan", 40.7831, -73.9712),
    ("brooklyn", 40.6782, -73.9442),
    ("miami", 25.7617, -80.1918),
    ("brickell", 25.7617, -80.1918),
    ("wynwood", 25.8042, -80.1989),
    ("los angeles", 34.0522, -118.2437),
    ("san francisco", 37.7749, -122.4194),
    ("chicago", 41.8781, -87.6298),
    ("austin", 30.2672, -97.7431),
    ("houston", 29.7604, -95.3698),
    ("orlando", 28.5383, -81.3792),
    ("seattle", 47.6062, -122.3321),
]
_ZONE_COORDS.extend(_EXTRA_DISTRICT_COORDS)


def extract_zone_display(raw_address: str) -> tuple[str, str]:
    """
    Normalizes an address into (lowercase_key, clean_raw_label).
    Consolidates case/spacing duplicates like 'Real Plaza Primavera' & 'Real Plaza primavera'.
    """
    if not raw_address or not raw_address.strip():
        return "", ""
    parts = [p.strip() for p in raw_address.split(",") if p.strip()]
    raw_zone = parts[-1] if len(parts) > 1 else parts[0]
    cleaned = " ".join(raw_zone.split())
    return cleaned.lower(), cleaned


def pick_best_zone_display(variants: list[str]) -> str:
    if not variants:
        return ""

    def score_label(lbl: str) -> tuple[int, int]:
        words = lbl.split()
        titled_words = sum(1 for w in words if w and w[0].isupper())
        return (titled_words, len(lbl))

    return max(variants, key=score_label)


def _deterministic_jitter(exp_id: str, radius: float = 0.0022) -> tuple[float, float]:
    """Stable tiny offset so two fallback pins in the same district never overlap invisibly."""
    digest = hashlib.sha256(exp_id.encode("utf-8")).digest()
    angle = (digest[0] / 255.0) * 2.0 * math.pi
    dist = (0.35 + (digest[1] / 255.0) * 0.65) * radius
    return (math.sin(angle) * dist, math.cos(angle) * dist)


def resolve_experience_coords(
    exp_id: str,
    lat: Optional[float],
    lon: Optional[float],
    direccion: str,
) -> Optional[dict[str, Any]]:
    if lat is not None and lon is not None and math.isfinite(lat) and math.isfinite(lon):
        return {"lat": round(float(lat), 6), "lon": round(float(lon), 6), "approximate": False}

    haystack = (direccion or "").strip().lower()
    if not haystack or "online" in haystack or "digital" in haystack:
        return None

    for needle, z_lat, z_lon in _ZONE_COORDS:
        if needle and needle in haystack:
            d_lat, d_lon = _deterministic_jitter(exp_id)
            return {
                "lat": round(z_lat + d_lat, 6),
                "lon": round(z_lon + d_lon, 6),
                "approximate": True,
            }
    return None


def _parse_iso_date(raw: str) -> Optional[date]:
    if not raw or len(raw) < 10:
        return None
    try:
        return datetime.strptime(raw[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def filter_by_time_range(experiences: list[Any], time_range: str) -> list[Any]:
    if time_range == "all" or not experiences:
        return list(experiences)

    today = date.today()
    cur_ym = f"{today.year:04d}-{today.month:02d}"
    cur_year = f"{today.year:04d}"

    # Start of month 2 months ago -> 3 calendar months inclusive
    q_month = today.month - 2
    q_year = today.year
    if q_month <= 0:
        q_month += 12
        q_year -= 1
    quarter_start = f"{q_year:04d}-{q_month:02d}-01"

    filtered = []
    for e in experiences:
        f = (e.fecha or "")
        if time_range == "month" and f.startswith(cur_ym):
            filtered.append(e)
        elif time_range == "quarter" and f >= quarter_start:
            filtered.append(e)
        elif time_range == "year" and f.startswith(cur_year):
            filtered.append(e)
    return filtered


def compute_insights_payload(
    experiences: Iterable[Any],
    time_range: str = "all",
    exigencia_fn=None,
) -> dict[str, Any]:
    all_items = list(experiences)
    items = filter_by_time_range(all_items, time_range)
    today = date.today()

    # Always resolve coordinates for filtered items (fast O(N) lookup)
    resolved_coords: dict[str, dict[str, Any]] = {}
    for e in items:
        coord = resolve_experience_coords(e.id, e.lat, e.lon, e.direccion or "")
        if coord:
            resolved_coords[e.id] = coord

    if not items:
        return {
            "range": time_range,
            "total": 0,
            "bento_kpis": {
                "dorus_ratio": {"pct": 0, "dorus_count": 0, "total": 0, "label": "Sin registros aún"},
                "last_doru": None,
                "zones_explored": {"count": 0, "top_zone": None, "top_zone_avg": None},
                "repeat_and_rhythm": {
                    "would_return_pct": 0,
                    "avg_score": 0.0,
                    "avg_days_between": None,
                    "avg_ticket_pen": None,
                    "avg_ticket_usd": None,
                    "avg_ticket_by_currency": {},
                },
            },
            "discoveries": [],
            "near_dorus": [],
            "resolved_coords": resolved_coords,
        }

    total = len(items)
    dorus = [e for e in items if float(e.puntaje or 0) >= 9.0]
    dorus_count = len(dorus)
    ratio_pct = round((dorus_count / total) * 100)
    avg_score = round(sum(float(e.puntaje or 0) for e in items) / total, 2)

    exigencia_label = "Curador de momentos"
    if exigencia_fn is not None:
        exigencia_label = exigencia_fn(total, dorus_count).get("label", exigencia_label)
    elif ratio_pct < 15:
        exigencia_label = "Crítico exigente"
    elif ratio_pct > 40:
        exigencia_label = "Coleccionista de días felices"

    # Last Doru (most recent date >= 9.0)
    last_doru_info = None
    if dorus:
        latest_doru = max(dorus, key=lambda e: (e.fecha or "", float(e.puntaje or 0)))
        d_parsed = _parse_iso_date(latest_doru.fecha or "")
        days_ago = max(0, (today - d_parsed).days) if d_parsed else None
        last_doru_info = {
            "id": latest_doru.id,
            "nombre": latest_doru.nombre,
            "puntaje": round(float(latest_doru.puntaje), 1),
            "fecha": latest_doru.fecha,
            "days_ago": days_ago,
        }

    # Aggregations for KPIs & Discoveries
    zone_scores: dict[str, list[float]] = defaultdict(list)
    zone_variants: dict[str, list[str]] = defaultdict(list)
    weekday_scores: dict[int, list[float]] = defaultdict(list)
    cost_scores: dict[str, list[float]] = defaultdict(list)
    comp_scores: dict[str, list[float]] = defaultdict(list)
    reason_scores: dict[str, list[float]] = defaultdict(list)
    cat_scores: dict[str, list[float]] = defaultdict(list)
    cat_dorus: dict[str, int] = defaultdict(int)
    amounts_by_currency: dict[str, list[float]] = defaultdict(list)
    parsed_dates: list[date] = []
    would_return_cnt = 0

    for e in items:
        score = float(e.puntaje or 0)
        cat_name = e.category.name if getattr(e, "category", None) else "Otros"
        cat_scores[cat_name].append(score)
        if score >= 9.0:
            cat_dorus[cat_name] += 1

        if "sin duda" in (e.volveria or "").lower():
            would_return_cnt += 1

        z_key, z_raw = extract_zone_display(e.direccion or "")
        if z_key:
            zone_scores[z_key].append(score)
            zone_variants[z_key].append(z_raw)

        d_obj = _parse_iso_date(e.fecha or "")
        if d_obj:
            parsed_dates.append(d_obj)
            weekday_scores[d_obj.weekday()].append(score)

        cost_scores[e.rango_costo or "$$"].append(score)

        comp_label = (
            f"Solo ({e.quien_fue})"
            if e.compania == "Solo" and e.quien_fue
            else (e.compania or "En Pareja")
        )
        comp_scores[comp_label].append(score)
        reason_scores[e.razon_especial or "Casual / Salida cotidiana"].append(score)

        if e.monto is not None and float(e.monto) > 0:
            curr = (e.moneda or "PEN").strip().upper()
            if curr not in ("PEN", "USD", "COP", "MXN", "ARS"):
                curr = "PEN"
            amounts_by_currency[curr].append(float(e.monto))

    # Top normalized zone
    top_zone_name = None
    top_zone_avg = None
    top_zone_count = 0
    if zone_scores:
        best_z_key = max(
            zone_scores.keys(),
            key=lambda k: (sum(zone_scores[k]) / len(zone_scores[k]), len(zone_scores[k])),
        )
        top_zone_name = pick_best_zone_display(zone_variants[best_z_key])
        top_zone_avg = round(sum(zone_scores[best_z_key]) / len(zone_scores[best_z_key]), 2)
        top_zone_count = len(zone_scores[best_z_key])

    # Average cadence between memories (days)
    avg_days_between = None
    if len(parsed_dates) >= 2:
        unique_sorted = sorted(parsed_dates)
        span_days = (unique_sorted[-1] - unique_sorted[0]).days
        if span_days > 0:
            avg_days_between = round(span_days / (len(unique_sorted) - 1), 1)

    would_return_pct = round((would_return_cnt / total) * 100)
    avg_ticket_by_currency = {
        curr: round(sum(vals) / len(vals), 2)
        for curr, vals in amounts_by_currency.items()
        if vals
    }
    avg_ticket_pen = avg_ticket_by_currency.get("PEN")
    avg_ticket_usd = avg_ticket_by_currency.get("USD")

    # Build Editorial "Descubrimientos" Carousel
    discoveries: list[dict[str, str]] = []

    # 1. TU DÍA DORADO
    if weekday_scores:
        best_wd = max(
            weekday_scores.keys(),
            key=lambda wd: (sum(weekday_scores[wd]) / len(weekday_scores[wd]), len(weekday_scores[wd])),
        )
        wd_avg = round(sum(weekday_scores[best_wd]) / len(weekday_scores[best_wd]), 2)
        wd_cnt = len(weekday_scores[best_wd])
        wd_name = ES_WEEKDAYS[best_wd]
        discoveries.append(
            {
                "id": "golden_day",
                "kicker": "TU DÍA DORADO",
                "accent": "gold",
                "highlight": f"{wd_name} ({wd_avg:.1f}/10)",
                "headline": f"Los {wd_name.lower()} concentran su mejor calificación promedio.",
                "detail": f"{wd_cnt} {'recuerdo' if wd_cnt == 1 else 'recuerdos'} vividos ese día.",
            }
        )

    # 2. TU RUTA FAVORITA
    if top_zone_name and top_zone_avg is not None:
        discoveries.append(
            {
                "id": "favorite_zone",
                "kicker": "TU RUTA FAVORITA",
                "accent": "coral",
                "highlight": f"{top_zone_name}",
                "headline": f"{top_zone_name} lidera el mapa con {top_zone_avg:.1f} de promedio.",
                "detail": f"{top_zone_count} {'visita registrada' if top_zone_count == 1 else 'visitas registradas'} en esta zona.",
            }
        )

    # 3. MEJOR CALIDAD-PRECIO
    if cost_scores:
        best_cost = max(
            cost_scores.keys(),
            key=lambda c: (sum(cost_scores[c]) / len(cost_scores[c]), len(cost_scores[c])),
        )
        c_avg = round(sum(cost_scores[best_cost]) / len(cost_scores[best_cost]), 2)
        c_cnt = len(cost_scores[best_cost])
        discoveries.append(
            {
                "id": "best_value",
                "kicker": "CALIDAD-PRECIO",
                "accent": "indigo",
                "highlight": f"Nivel {best_cost} ({c_avg:.1f}/10)",
                "headline": f"Las salidas de rango {best_cost} les han dado el mayor disfrute.",
                "detail": f"Basado en {c_cnt} {'experiencia' if c_cnt == 1 else 'experiencias'} de ese nivel.",
            }
        )

    # 4. CATEGORÍA ESTRELLA
    if cat_scores:
        best_cat = max(
            cat_scores.keys(),
            key=lambda c: (cat_dorus.get(c, 0), sum(cat_scores[c]) / len(cat_scores[c]), len(cat_scores[c])),
        )
        cat_avg = round(sum(cat_scores[best_cat]) / len(cat_scores[best_cat]), 2)
        c_d = cat_dorus.get(best_cat, 0)
        discoveries.append(
            {
                "id": "star_category",
                "kicker": "CATEGORÍA ESTRELLA",
                "accent": "gold",
                "highlight": best_cat,
                "headline": (
                    f"{best_cat} suma {c_d} {'Doru' if c_d == 1 else 'Dorus'} y {cat_avg:.1f} de promedio."
                    if c_d > 0
                    else f"{best_cat} lidera con {cat_avg:.1f} de promedio."
                ),
                "detail": f"{len(cat_scores[best_cat])} {'momento guardado' if len(cat_scores[best_cat]) == 1 else 'momentos guardados'}.",
            }
        )

    # 5. EFECTO COMPAÑÍA / OCASIÓN TOP
    if len(comp_scores) >= 2:
        best_comp = max(comp_scores.keys(), key=lambda c: sum(comp_scores[c]) / len(comp_scores[c]))
        bc_avg = round(sum(comp_scores[best_comp]) / len(comp_scores[best_comp]), 2)
        discoveries.append(
            {
                "id": "company_effect",
                "kicker": "EFECTO COMPAÑÍA",
                "accent": "coral",
                "highlight": f"{best_comp} ({bc_avg:.1f}/10)",
                "headline": f"Los planes {best_comp.lower()} alcanzan su punto más alto.",
                "detail": f"{len(comp_scores[best_comp])} {'recuerdo' if len(comp_scores[best_comp]) == 1 else 'recuerdos'} en esta modalidad.",
            }
        )
    elif reason_scores:
        best_reason = max(reason_scores.keys(), key=lambda r: (len(reason_scores[r]), sum(reason_scores[r])))
        r_avg = round(sum(reason_scores[best_reason]) / len(reason_scores[best_reason]), 2)
        discoveries.append(
            {
                "id": "top_occasion",
                "kicker": "OCASIÓN FAVORITA",
                "accent": "coral",
                "highlight": best_reason,
                "headline": f"“{best_reason}” es el motivo que más repiten con {r_avg:.1f}/10.",
                "detail": f"{len(reason_scores[best_reason])} {'vez registrada' if len(reason_scores[best_reason]) == 1 else 'veces registradas'}.",
            }
        )

    # 6. RITMO DE MOMENTOS
    if avg_days_between is not None:
        cadence_text = (
            "casi a diario"
            if avg_days_between <= 1.5
            else f"cada {avg_days_between:.0f} días"
        )
        discoveries.append(
            {
                "id": "rhythm",
                "kicker": "RITMO DE MOMENTOS",
                "accent": "indigo",
                "highlight": cadence_text,
                "headline": f"Están guardando un nuevo recuerdo {cadence_text}.",
                "detail": f"{would_return_pct}% de las experiencias son de “¡Sin duda volvería!”.",
            }
        )

    # Block: "A un paso de ser Doru" (8.5 <= score < 9.0)
    near_items = [e for e in items if 8.5 <= float(e.puntaje or 0) < 9.0]
    near_items.sort(key=lambda e: (float(e.puntaje or 0), e.fecha or ""), reverse=True)
    near_dorus = [
        {
            "id": e.id,
            "nombre": e.nombre,
            "puntaje": round(float(e.puntaje), 1),
            "categoria": e.category.name if getattr(e, "category", None) else "Álbum",
            "fecha": e.fecha or "",
            "direccion": e.direccion or "",
            "gap_to_doru": round(9.0 - float(e.puntaje), 1),
        }
        for e in near_items[:6]
    ]

    return {
        "range": time_range,
        "total": total,
        "bento_kpis": {
            "dorus_ratio": {
                "pct": ratio_pct,
                "dorus_count": dorus_count,
                "total": total,
                "label": exigencia_label,
            },
            "last_doru": last_doru_info,
            "zones_explored": {
                "count": len(zone_scores),
                "top_zone": top_zone_name,
                "top_zone_avg": top_zone_avg,
            },
            "repeat_and_rhythm": {
                "would_return_pct": would_return_pct,
                "avg_score": avg_score,
                "avg_days_between": avg_days_between,
                "avg_ticket_pen": avg_ticket_pen,
                "avg_ticket_usd": avg_ticket_usd,
                "avg_ticket_by_currency": avg_ticket_by_currency,
            },
        },
        "discoveries": discoveries,
        "near_dorus": near_dorus,
        "resolved_coords": resolved_coords,
    }
