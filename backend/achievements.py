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
            "icon": "footprints",
            "title": "Primer Sendero",
            "desc": "Completaron su primera ruta de trekking o naturaleza",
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
            "desc": f"{len(trek_items)} rutas de trekking y naturaleza conquistadas",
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
            "desc": "Vivieron un trekking épico calificado con 9.5 o más",
            "hint": "Califica una ruta de trekking con 9.5+",
            "group": "Trekking",
            "color": "#38BDF8",
            "current": len(trek_epic),
            "target": 1,
        },
        # --- ROMANCE & PAREJA ---
        {
            "id": "romance_pro",
            "icon": "heart",
            "title": "Romance 10/10",
            "desc": f"{len(romance_items)} citas y momentos especiales en pareja",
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
            "desc": "Celebraron un aniversario calificado como inolvidable",
            "hint": "Guarda un Aniversario con puntaje 9.0+",
            "group": "Pareja",
            "color": "#F2B84B",
            "current": len(anniversary_vip),
            "target": 1,
        },
        {
            "id": "birthday_gold",
            "icon": "cake",
            "title": "Cumpleaños de Oro",
            "desc": "Celebraron un cumpleaños memorable en Dorulet",
            "hint": "Guarda un recuerdo con ocasión Cumpleaños",
            "group": "Pareja",
            "color": "#E87A5D",
            "current": len(birthday_items),
            "target": 1,
        },
        # --- GASTRONOMÍA ---
        {
            "id": "gourmet_duo",
            "icon": "utensils",
            "title": "Paladar Gourmet",
            "desc": f"{len(gourmet_items)} experiencias gastronómicas probadas",
            "hint": "Guarda 2 restaurantes o cafés",
            "group": "Gastronomía",
            "color": "#F2B84B",
            "current": len(gourmet_items),
            "target": 2,
        },
        {
            "id": "michelin_critics",
            "icon": "chef-hat",
            "title": "Críticos Michelin",
            "desc": f"Ya reseñaron {len(gourmet_items)} lugares gastronómicos",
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
            "desc": "Un gusto $$$$ que valió cada instante (9.0+)",
            "hint": "Califica una experiencia $$$$ con 9.0 o más",
            "group": "Gastronomía",
            "color": "#F2B84B",
            "current": len(luxury_vip),
            "target": 1,
        },
        {
            "id": "hidden_gem",
            "icon": "gem",
            "title": "Joya Oculta",
            "desc": f"{len(hidden_gems)} joya(s) de precio $ o $$ con puntaje 9.0+",
            "hint": "Encuentra un lugar $ o $$ que merezca 9.0+",
            "group": "Gastronomía",
            "color": "#8B85F5",
            "current": len(hidden_gems),
            "target": 1,
        },
        # --- VIAJES & EXPLORACIÓN ---
        {
            "id": "travel_spirit",
            "icon": "compass",
            "title": "Espíritu Aventurero",
            "desc": f"{len(travel_items)} escapadas y destinos explorados",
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
            "desc": f"Ya dejaron huella en {len(distinct_zones)} zonas distintas",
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
            "desc": f"{len(event_items)} eventos, conciertos o salidas inolvidables",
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
            "desc": f"{len(product_items)} hallazgos o productos calificados",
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
            "desc": f"{len(photo_items)} recuerdos inmortalizados con foto",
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
            "desc": f"{len(detailed_reviews)} historias escritas con detalle",
            "hint": "Escribe 3 comentarios detallados (+60 letras)",
            "group": "Recuerdos",
            "color": "#8B85F5",
            "current": len(detailed_reviews),
            "target": 3,
        },
        # --- CALIDAD & HITOS ---
        {
            "id": "vip_collectors",
            "icon": "crown",
            "title": "Coleccionistas de Oro",
            "desc": f"{len(vip_items)} recuerdos calificados con 9.0 o más",
            "hint": "Acumula 3 recuerdos con puntaje 9.0+",
            "group": "Hitos",
            "color": "#F2B84B",
            "current": len(vip_items),
            "target": 3,
        },
        {
            "id": "perfect_ten",
            "icon": "award",
            "title": "Obra Maestra 10/10",
            "desc": "Encontraron un recuerdo perfecto de 10.0",
            "hint": "Otorga un puntaje perfecto de 10.0",
            "group": "Hitos",
            "color": "#F2B84B",
            "current": len(perfect_tens),
            "target": 1,
        },
        {
            "id": "unstoppable",
            "icon": "flame",
            "title": "Imparables",
            "desc": f"Ya suman {len(items)} recuerdos guardados juntos",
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
            "desc": f"{len(would_return)} lugares a los que volverían sin dudar",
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
            "desc": f"Exploraron {len(distinct_cats)} categorías distintas",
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
            "desc": "Anotó una recomendación propia para compartir luego",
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
