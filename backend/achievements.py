"""
CookUp Achievement & Trophy Engine (22 rich collectible badges across Trekking,
Gastronomy, Romance, Travel, Events, Photography, and Milestones).
"""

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


def _is_trekking(exp) -> bool:
    keywords = [
        "trek", "trekk", "sender", "caminat", "montañ", "montan", "cumbre",
        "cerro", "lomas", "laguna", "cordillera", "nevado", "cañón", "canon",
        "naturaleza", "hiking", "camp", "ruta", "bosque", "catarata", "cascada",
    ]
    blob = _text_blob(exp)
    return any(k in blob for k in keywords)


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


def compute_achievements(experiences: Iterable) -> tuple[list[dict], list[dict]]:
    """
    Evaluates the full 22-badge trophy catalog against the given list of experiences.
    Returns (unlocked_badges, locked_badges) with progress counters.
    """
    items = list(experiences)

    trek_items = [e for e in items if _is_trekking(e)]
    trek_epic = [e for e in trek_items if float(e.puntaje or 0) >= 9.5]
    gourmet_items = [e for e in items if _is_gourmet(e)]
    travel_items = [e for e in items if _is_travel(e)]
    event_items = [e for e in items if _is_event(e)]
    product_items = [e for e in items if _is_product(e)]

    romance_items = [
        e
        for e in items
        if (e.compania or "") == "En Pareja"
        or any(k in (e.razon_especial or "").lower() for k in ["aniversario", "cita", "románt", "romant"])
    ]
    anniversary_vip = [
        e for e in items if "aniversario" in (e.razon_especial or "").lower() and float(e.puntaje or 0) >= 9.0
    ]
    birthday_items = [
        e for e in items if "cumple" in (e.razon_especial or "").lower()
    ]
    luxury_vip = [
        e for e in items if (e.rango_costo or "") == "$$$$" and float(e.puntaje or 0) >= 9.0
    ]
    hidden_gems = [
        e for e in items if (e.rango_costo or "") in ("$", "$$") and float(e.puntaje or 0) >= 9.0
    ]
    photo_items = [e for e in items if (e.foto or "").strip()]
    detailed_reviews = [e for e in items if len((e.comentarios or "").strip()) >= 60]
    vip_items = [e for e in items if float(e.puntaje or 0) >= 9.0]
    perfect_tens = [e for e in items if float(e.puntaje or 0) >= 9.95]
    would_return = [e for e in items if "sin duda" in (e.volveria or "").lower()]
    solo_items = [e for e in items if (e.compania or "") == "Solo"]

    distinct_zones = set()
    for e in items:
        if e.direccion and e.direccion.strip():
            parts = [p.strip() for p in e.direccion.split(",") if p.strip()]
            distinct_zones.add((parts[-1] if len(parts) > 1 else parts[0]).lower())

    distinct_cats = {e.category_id for e in items}

    catalog = [
        # --- TREKKING & NATURALEZA ---
        {
            "id": "trek_first",
            "icon": "🥾",
            "title": "Primer Sendero",
            "desc": "Completaron su primera ruta de trekking o naturaleza",
            "hint": "Registra 1 salida de Trekking & Naturaleza",
            "group": "Trekking",
            "color": "#10B981",
            "current": len(trek_items),
            "target": 1,
        },
        {
            "id": "trek_summit",
            "icon": "🏔️",
            "title": "Conquistadores de Cumbres",
            "desc": f"{len(trek_items)} rutas de trekking y naturaleza conquistadas",
            "hint": "Completa 3 rutas de Trekking & Naturaleza",
            "group": "Trekking",
            "color": "#34D399",
            "current": len(trek_items),
            "target": 3,
        },
        {
            "id": "trek_epic",
            "icon": "🏕️",
            "title": "Almas de la Montaña",
            "desc": "Vivieron un trekking épico calificado con 9.5 o más",
            "hint": "Califica una ruta de trekking con 9.5+",
            "group": "Trekking",
            "color": "#2DD4BF",
            "current": len(trek_epic),
            "target": 1,
        },
        # --- ROMANCE & PAREJA ---
        {
            "id": "romance_pro",
            "icon": "💖",
            "title": "Romance 10/10",
            "desc": f"{len(romance_items)} citas y momentos especiales en pareja",
            "hint": "Registra 3 experiencias en pareja o citas románticas",
            "group": "Pareja",
            "color": "#F472B6",
            "current": len(romance_items),
            "target": 3,
        },
        {
            "id": "anniversary_gold",
            "icon": "💍",
            "title": "Aniversario Inolvidable",
            "desc": "Celebraron un aniversario calificado como experiencia VIP",
            "hint": "Registra un Aniversario con puntaje 9.0+",
            "group": "Pareja",
            "color": "#FB7185",
            "current": len(anniversary_vip),
            "target": 1,
        },
        {
            "id": "birthday_gold",
            "icon": "🎂",
            "title": "Cumpleaños de Oro",
            "desc": "Celebraron un cumpleaños memorable en CookUp",
            "hint": "Registra una experiencia con ocasión Cumpleaños",
            "group": "Pareja",
            "color": "#F9A8D4",
            "current": len(birthday_items),
            "target": 1,
        },
        # --- GASTRONOMÍA ---
        {
            "id": "gourmet_duo",
            "icon": "🍽️",
            "title": "Paladar Gourmet",
            "desc": f"{len(gourmet_items)} experiencias gastronómicas probadas",
            "hint": "Registra 2 restaurantes o cafés",
            "group": "Gastronomía",
            "color": "#F59E0B",
            "current": len(gourmet_items),
            "target": 2,
        },
        {
            "id": "michelin_critics",
            "icon": "👨‍🍳",
            "title": "Críticos Michelin",
            "desc": f"Ya reseñaron {len(gourmet_items)} lugares gastronómicos",
            "hint": "Llega a 5 experiencias en Restaurantes & Gastronomía",
            "group": "Gastronomía",
            "color": "#FBBF24",
            "current": len(gourmet_items),
            "target": 5,
        },
        {
            "id": "luxury_feast",
            "icon": "🥂",
            "title": "Noche de Lujo",
            "desc": "Un gusto $$$$ que valió cada centavo (9.0+)",
            "hint": "Califica una experiencia $$$$ con 9.0 o más",
            "group": "Gastronomía",
            "color": "#FDE047",
            "current": len(luxury_vip),
            "target": 1,
        },
        {
            "id": "hidden_gem",
            "icon": "💎",
            "title": "Joya Oculta (BBB)",
            "desc": f"{len(hidden_gems)} joya(s) de precio $ o $$ con puntaje 9.0+",
            "hint": "Encuentra un lugar $ o $$ que merezca 9.0+",
            "group": "Gastronomía",
            "color": "#38BDF8",
            "current": len(hidden_gems),
            "target": 1,
        },
        # --- VIAJES & EXPLORACIÓN ---
        {
            "id": "travel_spirit",
            "icon": "🧭",
            "title": "Espíritu Aventurero",
            "desc": f"{len(travel_items)} escapadas y destinos explorados",
            "hint": "Registra 2 viajes o lugares nuevos",
            "group": "Viajes",
            "color": "#0EA5E9",
            "current": len(travel_items),
            "target": 2,
        },
        {
            "id": "globetrotter",
            "icon": "🗺️",
            "title": "Trotamundos",
            "desc": f"Ya dejaron huella en {len(distinct_zones)} zonas distintas",
            "hint": "Registra recuerdos en 4 zonas o distritos diferentes",
            "group": "Viajes",
            "color": "#60A5FA",
            "current": len(distinct_zones),
            "target": 4,
        },
        # --- EVENTOS & PRODUCTOS ---
        {
            "id": "event_lovers",
            "icon": "🎉",
            "title": "Alma de Fiesta & Shows",
            "desc": f"{len(event_items)} eventos, conciertos o salidas épicas",
            "hint": "Registra 2 experiencias en Eventos & Salidas",
            "group": "Eventos",
            "color": "#EC4899",
            "current": len(event_items),
            "target": 2,
        },
        {
            "id": "treasure_hunters",
            "icon": "🛍️",
            "title": "Cazadores de Tesoros",
            "desc": f"{len(product_items)} compras o productos calificados",
            "hint": "Califica 2 objetos en Cosas & Productos",
            "group": "Productos",
            "color": "#A78BFA",
            "current": len(product_items),
            "target": 2,
        },
        # --- FOTOGRAFÍA & CRÓNICAS ---
        {
            "id": "photo_album",
            "icon": "📸",
            "title": "Álbum Dorado",
            "desc": f"{len(photo_items)} recuerdos inmortalizados con foto",
            "hint": "Sube fotos en 3 experiencias",
            "group": "Recuerdos",
            "color": "#34D399",
            "current": len(photo_items),
            "target": 3,
        },
        {
            "id": "storytellers",
            "icon": "✍️",
            "title": "Cronistas de Recuerdos",
            "desc": f"{len(detailed_reviews)} reseñas llenas de detalle",
            "hint": "Escribe 3 comentarios detallados (+60 letras)",
            "group": "Recuerdos",
            "color": "#818CF8",
            "current": len(detailed_reviews),
            "target": 3,
        },
        # --- CALIDAD & HITOS ---
        {
            "id": "vip_collectors",
            "icon": "👑",
            "title": "Coleccionistas VIP",
            "desc": f"{len(vip_items)} experiencias doradas de 9.0 o más",
            "hint": "Acumula 3 experiencias con puntaje 9.0+",
            "group": "Hitos",
            "color": "#F59E0B",
            "current": len(vip_items),
            "target": 3,
        },
        {
            "id": "perfect_ten",
            "icon": "💯",
            "title": "Obra Maestra 10/10",
            "desc": "¡Encontraron una experiencia perfecta de 10.0!",
            "hint": "Otorga un puntaje perfecto de 10.0",
            "group": "Hitos",
            "color": "#FACC15",
            "current": len(perfect_tens),
            "target": 1,
        },
        {
            "id": "unstoppable",
            "icon": "🔥",
            "title": "Imparables",
            "desc": f"Ya suman {len(items)} recuerdos guardados juntos",
            "hint": "Alcanza 10 experiencias registradas",
            "group": "Hitos",
            "color": "#FB923C",
            "current": len(items),
            "target": 10,
        },
        {
            "id": "repeat_forever",
            "icon": "🔄",
            "title": "Para Repetir Siempre",
            "desc": f"{len(would_return)} lugares a los que volverían sin dudar",
            "hint": "Marca 5 experiencias con '¡Sin duda!'",
            "group": "Hitos",
            "color": "#22D3EE",
            "current": len(would_return),
            "target": 5,
        },
        {
            "id": "all_rounder",
            "icon": "🌈",
            "title": "Exploradores Totales",
            "desc": f"Exploraron {len(distinct_cats)} categorías distintas",
            "hint": "Registra experiencias en 4 categorías diferentes",
            "group": "Hitos",
            "color": "#C084FC",
            "current": len(distinct_cats),
            "target": 4,
        },
        {
            "id": "solo_scout",
            "icon": "🧍",
            "title": "Explorador en Solitario",
            "desc": "Anotó una recomendación propia para compartir luego",
            "hint": "Registra 1 experiencia yendo Solo",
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
