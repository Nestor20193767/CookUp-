"""
Dorulet Achievement & Trophy Engine (30+ collectible badges including the 9 signature
Doru achievements across Trekking, Gastronomy, Romance, Travel, Events, and Milestones).
"""

from collections import Counter, defaultdict
from typing import Iterable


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

    catalog = [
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
        }
        if is_unlocked:
            unlocked.append(entry)
        else:
            locked.append(entry)

    return unlocked, locked
