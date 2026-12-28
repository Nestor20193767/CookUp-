"""
Dorulet Achievement & Trophy Engine (50 collectible badges across Mapa, Dorus,
Trekking, Gastronomy, Romance, Travel, Events, Products, Memories, and Milestones).
"""

import json
import math
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from typing import Iterable


_EARTH_RADIUS_KM = 6371.0088


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    to_rad = math.radians
    d_lat = to_rad(lat2 - lat1)
    d_lon = to_rad(lon2 - lon1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(to_rad(lat1)) * math.cos(to_rad(lat2)) * math.sin(d_lon / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return _EARTH_RADIUS_KM * c


def _photo_count(raw_foto: str) -> int:
    if not raw_foto or not raw_foto.strip():
        return 0
    s = raw_foto.strip()
    if s.startswith("["):
        try:
            arr = json.loads(s)
            if isinstance(arr, list):
                return sum(1 for item in arr if isinstance(item, str) and item.strip())
        except Exception:
            return 1
    return 1


def _has_tags(raw_tags: str) -> bool:
    if not raw_tags or not raw_tags.strip():
        return False
    return any(t.strip() for t in raw_tags.split(","))


def _parse_date(raw: str):
    if not raw or len(raw) < 10:
        return None
    try:
        return datetime.strptime(raw[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def _max_consecutive_months(items: list) -> int:
    ym_set: set[tuple[int, int]] = set()
    for e in items:
        d = _parse_date(e.fecha or "")
        if d:
            ym_set.add((d.year, d.month))
    if not ym_set:
        return 0
    ordered = sorted(ym_set)
    best = 1
    cur = 1
    for i in range(1, len(ordered)):
        py, pm = ordered[i - 1]
        cy, cm = ordered[i]
        if (cy * 12 + cm) - (py * 12 + pm) == 1:
            cur += 1
            best = max(best, cur)
        else:
            cur = 1
    return best


def _constellation_km_and_max_pair(geo_items: list) -> tuple[float, float]:
    """
    Computes chronological Haversine path length (km) and maximum pairwise Haversine
    distance (km) across all geolocated experiences (lat != None and lon != None).
    """
    n = len(geo_items)
    if n < 2:
        return 0.0, 0.0

    ordered = sorted(geo_items, key=lambda e: (e.fecha or "", getattr(e, "fecha_registro", "") or ""))
    total_km = 0.0
    for i in range(n - 1):
        a, b = ordered[i], ordered[i + 1]
        total_km += _haversine_km(float(a.lat), float(a.lon), float(b.lat), float(b.lon))

    max_pair_km = 0.0
    for i in range(n):
        lat_i, lon_i = float(ordered[i].lat), float(ordered[i].lon)
        for j in range(i + 1, n):
            d = _haversine_km(lat_i, lon_i, float(ordered[j].lat), float(ordered[j].lon))
            if d > max_pair_km:
                max_pair_km = d

    return round(total_km, 1), round(max_pair_km, 1)


def _is_craving_gastro(exp) -> bool:
    cat = _cat_lower(exp)
    return any(k in cat for k in ["snack", "postre", "café", "cafe", "gastro", "restaur"])


def _cat_lower(exp) -> str:
    return (exp.category.name if getattr(exp, "category", None) else "").lower()


def _text_blob(exp) -> str:
    return " ".join(
        [
            _cat_lower(exp),
            (exp.nombre or "").lower(),
            (exp.etiquetas or "").lower(),
            (exp.razon_especial or "").lower(),
            (exp.direccion or "").lower(),
        ]
    )


def _is_doru(exp) -> bool:
    return float(exp.puntaje or 0) >= 9.0


def _is_trekking(exp) -> bool:
    keywords = [
        "trek", "trekk", "sender", "caminat", "montañ", "montan", "cumbre",
        "cerro", "lomas", "laguna", "cordillera", "nevado", "cañón", "canon",
        "naturaleza", "hiking", "camp", "ruta", "bosque", "catarata", "cascada",
    ]
    return any(k in _text_blob(exp) for k in keywords)


def _is_gourmet(exp) -> bool:
    keywords = ["restaur", "gastro", "comida", "café", "cafe", "postre", "cevich", "pizza", "sushi", "bar"]
    return any(k in _cat_lower(exp) for k in keywords)


def _is_travel(exp) -> bool:
    keywords = ["viaj", "lugar", "hotel", "playa", "mirador", "escapada", "ciudad"]
    return any(k in _cat_lower(exp) for k in keywords) or "viaje" in (exp.razon_especial or "").lower()


def _is_event(exp) -> bool:
    keywords = ["event", "salid", "conciert", "cine", "teatro", "show", "fiesta", "festival"]
    return any(k in _cat_lower(exp) for k in keywords)


def _is_product(exp) -> bool:
    keywords = ["cosa", "produc", "compr", "tech", "regalo", "gadget"]
    return any(k in _cat_lower(exp) for k in keywords)


def _zone_key(exp) -> str:
    if not exp.direccion or not exp.direccion.strip():
        return ""
    parts = [p.strip() for p in exp.direccion.split(",") if p.strip()]
    return (parts[-1] if len(parts) > 1 else parts[0]).lower()


def compute_exigencia_profile(total: int, dorus_count: int) -> dict:
    """Computes the fun & shareable Dorulet Exigencia personality badge."""
    if total <= 0:
        return {
            "ratio_pct": 0,
            "label": "Archivo en blanco",
            "description": "Guarda tus recuerdos. Los inolvidables se convierten en Dorus.",
        }

    ratio_pct = round((dorus_count / total) * 100)
    if ratio_pct < 15:
        return {
            "ratio_pct": ratio_pct,
            "label": "Crítico exigente",
            "description": "No cualquiera se gana tu estrella.",
        }
    if ratio_pct <= 40:
        return {
            "ratio_pct": ratio_pct,
            "label": "Curador de momentos",
            "description": "Sabes exactamente qué vale la pena.",
        }
    return {
        "ratio_pct": ratio_pct,
        "label": "Coleccionista de días felices",
        "description": "Exprimes cada salida al máximo.",
    }


def compute_achievements(experiences: Iterable) -> tuple[list[dict], list[dict]]:
    """
    Evaluates the full Dorulet trophy catalog (30 achievements, including the 9 signature
    Doru milestones) against the given list of experiences.
    Returns (unlocked_badges, locked_badges) with progress counters.
    """
    items = list(experiences)
    dorus = [e for e in items if _is_doru(e)]

    trek_items = [e for e in items if _is_trekking(e)]
    trek_dorus = [e for e in dorus if _is_trekking(e)]
    trek_epic = [e for e in trek_items if float(e.puntaje or 0) >= 9.5]

    gourmet_items = [e for e in items if _is_gourmet(e)]
    gourmet_dorus = [e for e in dorus if _is_gourmet(e)]

    travel_items = [e for e in items if _is_travel(e)]
    event_items = [e for e in items if _is_event(e)]
    product_items = [e for e in items if _is_product(e)]

    romance_items = [
        e
        for e in items
        if (e.compania or "") == "En Pareja"
        or any(k in (e.razon_especial or "").lower() for k in ["aniversario", "cita", "románt", "romant"])
    ]
    romance_dorus = [e for e in romance_items if _is_doru(e)]

    anniversary_doru = [
        e for e in dorus if "aniversario" in (e.razon_especial or "").lower()
    ]
    birthday_items = [e for e in items if "cumple" in (e.razon_especial or "").lower()]
    luxury_doru = [e for e in dorus if (e.rango_costo or "") == "$$$$"]
    hidden_gems = [e for e in dorus if (e.rango_costo or "") in ("$", "$$")]
    photo_items = [e for e in items if (e.foto or "").strip()]
    detailed_reviews = [e for e in items if len((e.comentarios or "").strip()) >= 60]
    perfect_tens = [e for e in items if float(e.puntaje or 0) >= 9.95]
    would_return = [e for e in items if "sin duda" in (e.volveria or "").lower()]
    solo_items = [e for e in items if (e.compania or "") == "Solo"]

    # Max Dorus achieved in a single calendar month ("Racha Dorada")
    dorus_by_month: dict[str, int] = defaultdict(int)
    for d in dorus:
        if d.fecha and len(d.fecha) >= 7:
            dorus_by_month[d.fecha[:7]] += 1
    max_dorus_in_month = max(dorus_by_month.values(), default=0)

    # Distinct zones overall and for Dorus ("Brujuleando")
    distinct_zones = {z for e in items if (z := _zone_key(e))}
    doru_zones = {z for d in dorus if (z := _zone_key(d))}

    # "El Regreso": same place name registered 2+ times where at least one is a Doru
    doru_place_names = {(d.nombre or "").strip().lower() for d in dorus if (d.nombre or "").strip()}
    name_counts = Counter((e.nombre or "").strip().lower() for e in items if (e.nombre or "").strip())
    repeated_doru_places = sum(1 for name in doru_place_names if name_counts[name] >= 2)

    distinct_cats = {e.category_id for e in items}

    # --- NEW METRICS FOR THE 20 ADDITIONAL ACHIEVEMENTS (50 TOTAL) ---
    geo_items = [
        e for e in items
        if e.lat is not None and e.lon is not None
        and math.isfinite(float(e.lat)) and math.isfinite(float(e.lon))
    ]
    constellation_km, max_pair_km = _constellation_km_and_max_pair(geo_items)
    far_orbit_count = 1 if max_pair_km >= 100.0 else 0

    near_dorus = [e for e in items if 8.5 <= float(e.puntaje or 0) < 9.0]
    brutal_honesty = [e for e in items if float(e.puntaje or 0) <= 5.0]
    consecutive_months = _max_consecutive_months(items)

    months_by_year: dict[int, set[int]] = defaultdict(set)
    for e in items:
        d_obj = _parse_date(e.fecha or "")
        if d_obj:
            months_by_year[d_obj.year].add(d_obj.month)
    max_months_in_year = max((len(mset) for mset in months_by_year.values()), default=0)

    multi_photo_items = [e for e in items if _photo_count(e.foto or "") > 1]
    tagged_items = [e for e in items if _has_tags(e.etiquetas or "")]

    cutoff_180 = date.today() - timedelta(days=180)
    nostalgia_items = [
        e for e in items
        if (d_obj := _parse_date(e.fecha or "")) is not None and d_obj <= cutoff_180
    ]

    event_dorus = [e for e in dorus if _is_event(e)]
    product_dorus = [e for e in dorus if _is_product(e)]
    craving_dorus = [e for e in dorus if _is_craving_gastro(e)]

    couple_place_counts = Counter(
        (e.nombre or "").strip().lower()
        for e in romance_items
        if (e.nombre or "").strip()
    )
    max_couple_same_place = max(couple_place_counts.values(), default=0)

    weekend_couple_items = [
        e for e in romance_items
        if (d_obj := _parse_date(e.fecha or "")) is not None and d_obj.weekday() in (5, 6)
    ]

    catalog = [
        # --- MAPA & CONSTELACIÓN (NUEVA CATEGORÍA) ---
        {
            "id": "map_cartographer",
            "icon": "map-pin",
            "title": "Cartógrafo",
            "desc": f"{len(geo_items)} recuerdos ubicados con pin exacto en el mapa.",
            "hint": "Guarda 5 recuerdos con pin exacto en el mapa.",
            "group": "Mapa",
            "color": "#8B85F5",
            "current": len(geo_items),
            "target": 5,
        },
        {
            "id": "map_first_constellation",
            "icon": "orbit",
            "title": "Primera Constelación",
            "desc": f"{len(geo_items)} estrellas conectadas con coordenadas en tu cielo.",
            "hint": "Conecta 10 puntos con coordenadas en tu mapa.",
            "group": "Mapa",
            "color": "#F2B84B",
            "current": len(geo_items),
            "target": 10,
        },
        {
            "id": "map_star_traveler",
            "icon": "route",
            "title": "Viajero Estelar",
            "desc": f"{constellation_km:.1f} km trazados en tu constelación de recuerdos.",
            "hint": "Acumula 50 km trazados en tu constelación.",
            "group": "Mapa",
            "color": "#E87A5D",
            "current": round(constellation_km, 1),
            "target": 50,
            "unit": " km",
        },
        {
            "id": "map_far_orbit",
            "icon": "plane",
            "title": "Órbita Lejana",
            "desc": f"Recuerdo guardado a {max_pair_km:.0f} km de distancia en tu mapa.",
            "hint": "Guarda un recuerdo a más de 100 km de tu punto más frecuente.",
            "group": "Mapa",
            "color": "#38BDF8",
            "current": far_orbit_count,
            "target": 1,
        },
        # --- SIGNATURE DORU ACHIEVEMENTS (Core Brand Loop) ---
        {
            "id": "doru_first",
            "icon": "star",
            "title": "Primer Doru",
            "desc": "Tu primera estrella en el mapa. De esos momentos que no se olvidan.",
            "hint": "Califica tu primer recuerdo con 9.0 o más",
            "group": "Dorus",
            "color": "#F2B84B",
            "current": len(dorus),
            "target": 1,
        },
        {
            "id": "perfect_ten",
            "icon": "award",
            "title": "El 10 Perfecto",
            "desc": "Insuperable. Acabas de crear un clásico personal.",
            "hint": "Otorga un puntaje exacto de 10.0",
            "group": "Dorus",
            "color": "#F2B84B",
            "current": len(perfect_tens),
            "target": 1,
        },
        {
            "id": "doru_streak_month",
            "icon": "flame",
            "title": "Racha Dorada",
            "desc": "Mes inolvidable: tres planes seguidos dignos de repetir.",
            "hint": "Consigue 3 Dorus en un mismo mes",
            "group": "Dorus",
            "color": "#E87A5D",
            "current": max_dorus_in_month,
            "target": 3,
        },
        {
            "id": "doru_constellation",
            "icon": "sparkles",
            "title": "Constelación",
            "desc": "Ya tienes una constelación propia de grandes historias.",
            "hint": "Acumula 10 Dorus en tu archivo",
            "group": "Dorus",
            "color": "#F2B84B",
            "current": len(dorus),
            "target": 10,
        },
        {
            "id": "doru_return",
            "icon": "repeat",
            "title": "El Regreso",
            "desc": "Volvieron… y volvió a ser mágico.",
            "hint": "Registra por segunda vez un lugar que ya era Doru",
            "group": "Dorus",
            "color": "#8B85F5",
            "current": repeated_doru_places,
            "target": 1,
        },
        {
            "id": "doru_almost_star",
            "icon": "star-half",
            "title": "A Un Paso de la Estrella",
            "desc": f"{len(near_dorus)} recuerdos entre 8.5 y 8.9 muy cerca de ser Doru.",
            "hint": "Califica 3 recuerdos entre 8.5 y 8.9 (Casi Dorus).",
            "group": "Dorus",
            "color": "#F2B84B",
            "current": len(near_dorus),
            "target": 3,
        },
        {
            "id": "doru_brutal_honesty",
            "icon": "shield-alert",
            "title": "Sinceridad Brutal",
            "desc": "Registro honesto para saber exactamente dónde no volver.",
            "hint": "Califica una experiencia con 5.0 o menos para no repetirla.",
            "group": "Dorus",
            "color": "#E87A5D",
            "current": len(brutal_honesty),
            "target": 1,
        },
        {
            "id": "doru_own_galaxy",
            "icon": "sun",
            "title": "Galaxia Propia",
            "desc": f"{len(dorus)} Dorus brillando en tu historial total.",
            "hint": "Acumula 25 Dorus (9.0+) en tu historial total.",
            "group": "Dorus",
            "color": "#F2B84B",
            "current": len(dorus),
            "target": 25,
        },
        # --- TREKKING & NATURALEZA ---
        {
            "id": "doru_summit",
            "icon": "mountain",
            "title": "Cumbre Dorada",
            "desc": "El esfuerzo valió cada paso y cada vista.",
            "hint": "Consigue un Doru (9.0+) en Trekking & Naturaleza",
            "group": "Trekking",
            "color": "#F2B84B",
            "current": len(trek_dorus),
            "target": 1,
        },
        {
            "id": "trek_first",
            "icon": "footprints",
            "title": "Primer Sendero",
            "desc": "Completaron su primera ruta de trekking o naturaleza.",
            "hint": "Guarda 1 salida de Trekking & Naturaleza",
            "group": "Trekking",
            "color": "#34D399",
            "current": len(trek_items),
            "target": 1,
        },
        {
            "id": "trek_summit",
            "icon": "mountain",
            "title": "Conquistadores de Cumbres",
            "desc": f"{len(trek_items)} rutas de trekking y naturaleza conquistadas.",
            "hint": "Completa 3 rutas de Trekking & Naturaleza",
            "group": "Trekking",
            "color": "#2DD4BF",
            "current": len(trek_items),
            "target": 3,
        },
        {
            "id": "trek_epic",
            "icon": "tent",
            "title": "Almas de la Montaña",
            "desc": "Vivieron un trekking épico calificado con 9.5 o más.",
            "hint": "Califica una ruta de trekking con 9.5+",
            "group": "Trekking",
            "color": "#38BDF8",
            "current": len(trek_epic),
            "target": 1,
        },
        # --- GASTRONOMÍA ---
        {
            "id": "doru_gourmet",
            "icon": "utensils",
            "title": "Paladar de Oro",
            "desc": "Mesa reservada para el recuerdo.",
            "hint": "Logra 3 Dorus en Restaurantes & Gastronomía",
            "group": "Gastronomía",
            "color": "#F2B84B",
            "current": len(gourmet_dorus),
            "target": 3,
        },
        {
            "id": "gourmet_duo",
            "icon": "utensils",
            "title": "Paladar Gourmet",
            "desc": f"{len(gourmet_items)} experiencias gastronómicas probadas.",
            "hint": "Guarda 2 restaurantes o cafés",
            "group": "Gastronomía",
            "color": "#E87A5D",
            "current": len(gourmet_items),
            "target": 2,
        },
        {
            "id": "michelin_critics",
            "icon": "chef-hat",
            "title": "Críticos Michelin",
            "desc": f"Ya reseñaron {len(gourmet_items)} lugares gastronómicos.",
            "hint": "Llega a 5 recuerdos en Restaurantes & Gastronomía",
            "group": "Gastronomía",
            "color": "#F2B84B",
            "current": len(gourmet_items),
            "target": 5,
        },
        {
            "id": "luxury_feast",
            "icon": "wine",
            "title": "Noche de Lujo",
            "desc": "Un gusto $$$$ que se ganó la estrella Doru.",
            "hint": "Logra un Doru (9.0+) en un lugar $$$$",
            "group": "Gastronomía",
            "color": "#F2B84B",
            "current": len(luxury_doru),
            "target": 1,
        },
        {
            "id": "hidden_gem",
            "icon": "gem",
            "title": "Joya Oculta",
            "desc": f"{len(hidden_gems)} Doru(s) de precio $ o $$ encontrados.",
            "hint": "Encuentra un Doru de precio $ o $$",
            "group": "Gastronomía",
            "color": "#8B85F5",
            "current": len(hidden_gems),
            "target": 1,
        },
        {
            "id": "gastro_perfect_craving",
            "icon": "coffee",
            "title": "Antojo Perfecto",
            "desc": f"{len(craving_dorus)} Dorus en cafés, postres, snacks o gastronomía.",
            "hint": "Logra 3 Dorus (9.0+) en Snacks, Postres o Cafeterías.",
            "group": "Gastronomía",
            "color": "#F2B84B",
            "current": len(craving_dorus),
            "target": 3,
        },
        # --- PAREJA & ROMANCE ---
        {
            "id": "doru_shared",
            "icon": "heart",
            "title": "Doru Compartido",
            "desc": "Cinco momentos que definen su historia.",
            "hint": "Guarda 5 Dorus en salidas o citas juntos",
            "group": "Pareja",
            "color": "#E87A5D",
            "current": len(romance_dorus),
            "target": 5,
        },
        {
            "id": "romance_pro",
            "icon": "heart",
            "title": "Romance 10/10",
            "desc": f"{len(romance_items)} citas y momentos especiales en pareja.",
            "hint": "Guarda 3 recuerdos en pareja o citas románticas",
            "group": "Pareja",
            "color": "#E87A5D",
            "current": len(romance_items),
            "target": 3,
        },
        {
            "id": "anniversary_gold",
            "icon": "gem",
            "title": "Aniversario Inolvidable",
            "desc": "Un aniversario convertido en Doru para siempre.",
            "hint": "Convierte un Aniversario en Doru (9.0+)",
            "group": "Pareja",
            "color": "#F2B84B",
            "current": len(anniversary_doru),
            "target": 1,
        },
        {
            "id": "birthday_gold",
            "icon": "cake",
            "title": "Cumpleaños de Oro",
            "desc": "Celebraron un cumpleaños memorable en Dorulet.",
            "hint": "Guarda un recuerdo con ocasión Cumpleaños",
            "group": "Pareja",
            "color": "#E87A5D",
            "current": len(birthday_items),
            "target": 1,
        },
        {
            "id": "couple_classic_two",
            "icon": "heart-handshake",
            "title": "Clásico de Dos",
            "desc": f"Ya tienen un lugar favorito al que volvieron {max_couple_same_place} veces juntos.",
            "hint": "Vuelve 3 veces a un mismo lugar en pareja.",
            "group": "Pareja",
            "color": "#E87A5D",
            "current": max_couple_same_place,
            "target": 3,
        },
        {
            "id": "couple_weekend_getaway",
            "icon": "sunrise",
            "title": "Escapada de Fin de Semana",
            "desc": f"{len(weekend_couple_items)} planes de sábado o domingo vividos juntos.",
            "hint": "Guarda 3 salidas o viajes juntos en sábado o domingo.",
            "group": "Pareja",
            "color": "#F2B84B",
            "current": len(weekend_couple_items),
            "target": 3,
        },
        # --- VIAJES & EXPLORACIÓN ---
        {
            "id": "doru_compass",
            "icon": "compass",
            "title": "Brujuleando",
            "desc": "No importa el destino, saben encontrar lo mejor.",
            "hint": "Logra Dorus en 3 zonas, distritos o ciudades distintas",
            "group": "Viajes",
            "color": "#F2B84B",
            "current": len(doru_zones),
            "target": 3,
        },
        {
            "id": "travel_spirit",
            "icon": "compass",
            "title": "Espíritu Aventurero",
            "desc": f"{len(travel_items)} escapadas y destinos explorados.",
            "hint": "Guarda 2 viajes o lugares nuevos",
            "group": "Viajes",
            "color": "#8B85F5",
            "current": len(travel_items),
            "target": 2,
        },
        {
            "id": "globetrotter",
            "icon": "map",
            "title": "Trotamundos",
            "desc": f"Ya dejaron huella en {len(distinct_zones)} zonas distintas.",
            "hint": "Guarda recuerdos en 4 zonas o distritos diferentes",
            "group": "Viajes",
            "color": "#8B85F5",
            "current": len(distinct_zones),
            "target": 4,
        },
        # --- EVENTOS & PRODUCTOS ---
        {
            "id": "event_lovers",
            "icon": "sparkles",
            "title": "Alma de Shows & Salidas",
            "desc": f"{len(event_items)} eventos, conciertos o salidas inolvidables.",
            "hint": "Guarda 2 recuerdos en Eventos & Salidas",
            "group": "Eventos",
            "color": "#E87A5D",
            "current": len(event_items),
            "target": 2,
        },
        {
            "id": "event_unforgettable_night",
            "icon": "ticket",
            "title": "Noche Inolvidable",
            "desc": "Un evento o salida nocturna convertido en Doru.",
            "hint": "Consigue un Doru (9.0+) en Eventos & Salidas.",
            "group": "Eventos",
            "color": "#F2B84B",
            "current": len(event_dorus),
            "target": 1,
        },
        {
            "id": "event_city_vip",
            "icon": "music",
            "title": "VIP de la Ciudad",
            "desc": f"{len(event_items)} salidas y eventos coleccionados en tu historial.",
            "hint": "Acumula 5 recuerdos en Eventos & Salidas.",
            "group": "Eventos",
            "color": "#8B85F5",
            "current": len(event_items),
            "target": 5,
        },
        {
            "id": "treasure_hunters",
            "icon": "shopping-bag",
            "title": "Cazadores de Tesoros",
            "desc": f"{len(product_items)} hallazgos o productos calificados.",
            "hint": "Califica 2 objetos en Cosas & Productos",
            "group": "Productos",
            "color": "#8B85F5",
            "current": len(product_items),
            "target": 2,
        },
        {
            "id": "product_master_buy",
            "icon": "badge-check",
            "title": "Compra Maestra",
            "desc": "Un hallazgo o producto digno del sello Doru.",
            "hint": "Consigue un Doru (9.0+) en Cosas & Productos.",
            "group": "Productos",
            "color": "#F2B84B",
            "current": len(product_dorus),
            "target": 1,
        },
        # --- FOTOGRAFÍA & CRÓNICAS ---
        {
            "id": "photo_album",
            "icon": "camera",
            "title": "Álbum Dorado",
            "desc": f"{len(photo_items)} recuerdos inmortalizados con foto.",
            "hint": "Sube fotos en 3 recuerdos",
            "group": "Recuerdos",
            "color": "#F2B84B",
            "current": len(photo_items),
            "target": 3,
        },
        {
            "id": "storytellers",
            "icon": "pen-line",
            "title": "Cronistas de Recuerdos",
            "desc": f"{len(detailed_reviews)} historias escritas con detalle.",
            "hint": "Escribe 3 comentarios detallados (+60 letras)",
            "group": "Recuerdos",
            "color": "#8B85F5",
            "current": len(detailed_reviews),
            "target": 3,
        },
        {
            "id": "recuerdos_photo_director",
            "icon": "images",
            "title": "Director de Fotografía",
            "desc": f"{len(multi_photo_items)} recuerdos con galería de múltiples fotos.",
            "hint": "Guarda 5 recuerdos con más de 1 foto en su galería.",
            "group": "Recuerdos",
            "color": "#E87A5D",
            "current": len(multi_photo_items),
            "target": 5,
        },
        {
            "id": "recuerdos_organized_mind",
            "icon": "hash",
            "title": "Mente Organizada",
            "desc": f"{len(tagged_items)} recuerdos clasificados con etiquetas.",
            "hint": "Usa etiquetas (#tags) en 10 recuerdos distintos.",
            "group": "Recuerdos",
            "color": "#8B85F5",
            "current": len(tagged_items),
            "target": 10,
        },
        {
            "id": "recuerdos_pure_nostalgia",
            "icon": "clock",
            "title": "Nostalgia Pura",
            "desc": "Conservas recuerdos con más de 6 meses de historia viva.",
            "hint": "Revisa o conserva recuerdos con más de 6 meses de antigüedad.",
            "group": "Recuerdos",
            "color": "#F2B84B",
            "current": len(nostalgia_items),
            "target": 1,
        },
        # --- HITOS ---
        {
            "id": "vip_collectors",
            "icon": "crown",
            "title": "Coleccionistas de Oro",
            "desc": f"{len(dorus)} Dorus acumulados en tu archivo.",
            "hint": "Acumula 3 Dorus (puntaje 9.0+)",
            "group": "Hitos",
            "color": "#F2B84B",
            "current": len(dorus),
            "target": 3,
        },
        {
            "id": "unstoppable",
            "icon": "flame",
            "title": "Imparables",
            "desc": f"Ya suman {len(items)} recuerdos guardados juntos.",
            "hint": "Alcanza 10 recuerdos guardados",
            "group": "Hitos",
            "color": "#E87A5D",
            "current": len(items),
            "target": 10,
        },
        {
            "id": "repeat_forever",
            "icon": "repeat",
            "title": "Para Repetir Siempre",
            "desc": f"{len(would_return)} lugares a los que volverían sin dudar.",
            "hint": "Marca 5 recuerdos con '¡Sin duda!'",
            "group": "Hitos",
            "color": "#8B85F5",
            "current": len(would_return),
            "target": 5,
        },
        {
            "id": "all_rounder",
            "icon": "sparkles",
            "title": "Exploradores Totales",
            "desc": f"Exploraron {len(distinct_cats)} categorías distintas.",
            "hint": "Guarda recuerdos en 4 categorías diferentes",
            "group": "Hitos",
            "color": "#F2B84B",
            "current": len(distinct_cats),
            "target": 4,
        },
        {
            "id": "solo_scout",
            "icon": "user",
            "title": "Explorador en Solitario",
            "desc": "Anotó una recomendación propia para compartir luego.",
            "hint": "Guarda 1 recuerdo yendo Solo",
            "group": "Hitos",
            "color": "#94A3B8",
            "current": len(solo_items),
            "target": 1,
        },
        {
            "id": "hitos_monthly_rhythm",
            "icon": "calendar-check",
            "title": "Ritmo Mensual",
            "desc": f"Racha activa de {consecutive_months} meses seguidos guardando recuerdos.",
            "hint": "Guarda al menos 1 recuerdo durante 3 meses seguidos.",
            "group": "Hitos",
            "color": "#F2B84B",
            "current": consecutive_months,
            "target": 3,
        },
        {
            "id": "hitos_full_year",
            "icon": "calendar-range",
            "title": "Año Completo",
            "desc": "12 de 12 meses documentados en un mismo año calendario.",
            "hint": "Registra al menos 1 recuerdo en los 12 meses de un mismo año.",
            "group": "Hitos",
            "color": "#E87A5D",
            "current": max_months_in_year,
            "target": 12,
        },
        {
            "id": "hitos_living_archive",
            "icon": "book-heart",
            "title": "Archivo Vivo",
            "desc": f"{len(items)} recuerdos guardados en tu historia.",
            "hint": "Alcanza 50 recuerdos guardados en total.",
            "group": "Hitos",
            "color": "#8B85F5",
            "current": len(items),
            "target": 50,
        },
        {
            "id": "hitos_dorulet_legend",
            "icon": "trophy",
            "title": "Leyenda Dorulet",
            "desc": f"¡{len(items)} momentos inolvidables coleccionados!",
            "hint": "Alcanza 100 recuerdos guardados en total.",
            "group": "Hitos",
            "color": "#F2B84B",
            "current": len(items),
            "target": 100,
        },
    ]

    unlocked = []
    locked = []
    for item in catalog:
        is_unlocked = item["current"] >= item["target"]
        entry = {
            "id": item["id"],
            "icon": item["icon"],
            "title": item["title"],
            "desc": item["desc"] if is_unlocked else item["hint"],
            "group": item["group"],
            "color": item["color"],
            "unlocked": is_unlocked,
            "current": min(item["current"], item["target"]),
            "target": item["target"],
            "unit": item.get("unit", ""),
        }
        if is_unlocked:
            unlocked.append(entry)
        else:
            locked.append(entry)

    return unlocked, locked
