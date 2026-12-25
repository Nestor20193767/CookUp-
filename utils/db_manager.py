"""
CookUp Local Excel Database Manager (Legacy / Import-Export Helper)
Handles reading, writing, renaming, and import/export of multi-sheet Excel files.
Clean of hardcoded local paths and external bot dependencies.
"""

import io
import os
import uuid
from datetime import datetime
import pandas as pd
import openpyxl

DEFAULT_DB_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "cookup_database.xlsx")
UPLOADS_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")

COLUMNS = [
    "id",
    "nombre",
    "puntaje",
    "fecha",
    "direccion",
    "lat",
    "lon",
    "razon_especial",
    "comentarios",
    "compania",
    "rango_costo",
    "volveria",
    "etiquetas",
    "foto",
    "fecha_registro",
]

DEFAULT_CATEGORIES = [
    "Restaurantes & Gastronomía",
    "Lugares & Viajes",
    "Eventos & Salidas",
    "Cosas & Productos",
]

POPULAR_ZONES = {
    "Miraflores, Lima": {"lat": -12.1215, "lon": -77.0298, "nombre": "Miraflores, Lima"},
    "San Isidro, Lima": {"lat": -12.0968, "lon": -77.0353, "nombre": "San Isidro, Lima"},
    "Barranco, Lima": {"lat": -12.1489, "lon": -77.0206, "nombre": "Barranco, Lima"},
    "Santiago de Surco, Lima": {"lat": -12.1384, "lon": -76.9934, "nombre": "Santiago de Surco, Lima"},
    "San Borja, Lima": {"lat": -12.0931, "lon": -77.0019, "nombre": "San Borja, Lima"},
    "Centro Histórico, Lima": {"lat": -12.0464, "lon": -77.0428, "nombre": "Centro de Lima"},
    "Magdalena del Mar, Lima": {"lat": -12.0906, "lon": -77.0700, "nombre": "Magdalena, Lima"},
    "La Punta / Callao": {"lat": -12.0722, "lon": -77.1644, "nombre": "Callao / La Punta"},
    "Cusco & Valle Sagrado": {"lat": -13.5319, "lon": -71.9675, "nombre": "Cusco & Valle Sagrado"},
    "Arequipa & Valle del Colca": {"lat": -16.4090, "lon": -71.5375, "nombre": "Arequipa"},
    "Máncora & Playas del Norte": {"lat": -4.1039, "lon": -81.0478, "nombre": "Máncora, Piura"},
    "Ica & Oasis Huacachina": {"lat": -14.0875, "lon": -75.7626, "nombre": "Ica, Huacachina"},
    "Online / Digital (Sin ubicación física)": {"lat": None, "lon": None, "nombre": "Online / Digital"},
    "Otra ubicación personalizada": {"lat": None, "lon": None, "nombre": "Personalizado"},
}

SEED_EXPERIENCES = {
    "Restaurantes & Gastronomía": [
        {
            "id": "exp-001",
            "nombre": "Astrid y Gastón",
            "puntaje": 9.8,
            "fecha": "2026-02-14",
            "direccion": "Av. Paz Soldán 290, San Isidro",
            "lat": -12.0968,
            "lon": -77.0353,
            "razon_especial": "Aniversario",
            "comentarios": "Menú degustación espectacular. El maridaje y la atención fueron insuperables.",
            "compania": "En Pareja",
            "rango_costo": "$$$$",
            "volveria": "¡Sin duda!",
            "etiquetas": "Alta Cocina, Romántico, Gourmet, Menú Degustación",
            "foto": "",
            "fecha_registro": "2026-02-14 23:15:00",
        },
        {
            "id": "exp-002",
            "nombre": "Café de la Paz",
            "puntaje": 8.5,
            "fecha": "2026-03-08",
            "direccion": "Calle Lima 450, Miraflores",
            "lat": -12.1215,
            "lon": -77.0298,
            "razon_especial": "Cita Romántica",
            "comentarios": "Café de especialidad peruano de primera. El postre de tres leches y la terraza son un 10.",
            "compania": "En Pareja",
            "rango_costo": "$$",
            "volveria": "¡Sin duda!",
            "etiquetas": "Cafetería, Terraza, Postres, Acogedor",
            "foto": "",
            "fecha_registro": "2026-03-08 17:30:00",
        },
        {
            "id": "exp-003",
            "nombre": "Cevicheria La Mar",
            "puntaje": 9.2,
            "fecha": "2026-04-12",
            "direccion": "Av. Mariscal La Mar 770, Miraflores",
            "lat": -12.1180,
            "lon": -77.0380,
            "razon_especial": "Antojo Especial",
            "comentarios": "Ceviche clásico impecable y arroz con mariscos sublime. Mucha gente, conviene llegar temprano.",
            "compania": "Con Amigos",
            "rango_costo": "$$$",
            "volveria": "¡Sin duda!",
            "etiquetas": "Mariscos, Ceviche, Clásico, Cocteles",
            "foto": "",
            "fecha_registro": "2026-04-12 14:45:00",
        },
        {
            "id": "exp-004",
            "nombre": "Pizzeria Trattoria Antica",
            "puntaje": 7.9,
            "fecha": "2026-05-20",
            "direccion": "Av. Dos de Mayo 732, San Isidro",
            "lat": -12.0920,
            "lon": -77.0390,
            "razon_especial": "Cumpleaños",
            "comentarios": "Buena masa a la leña, pero el servicio demoró un poco en horas pico.",
            "compania": "En Familia",
            "rango_costo": "$$",
            "volveria": "Tal vez",
            "etiquetas": "Italiana, Pizza a la leña, Familiar",
            "foto": "",
            "fecha_registro": "2026-05-20 21:00:00",
        },
    ],
    "Lugares & Viajes": [
        {
            "id": "exp-101",
            "nombre": "Mirador de Yanahuara y Volcán Misti",
            "puntaje": 9.6,
            "fecha": "2026-01-20",
            "direccion": "Plaza Yanahuara, Arequipa",
            "lat": -16.3864,
            "lon": -71.5414,
            "razon_especial": "Viaje / Vacaciones",
            "comentarios": "Vista panorámica inigualable con los volcanes al atardecer. Clima perfecto.",
            "compania": "En Pareja",
            "rango_costo": "$",
            "volveria": "¡Sin duda!",
            "etiquetas": "Mirador, Fotografía, Naturaleza, Imperdible",
            "foto": "",
            "fecha_registro": "2026-01-20 18:40:00",
        },
        {
            "id": "exp-102",
            "nombre": "Hotel Boutique Valle Sagrado",
            "puntaje": 9.9,
            "fecha": "2026-06-15",
            "direccion": "Urubamba, Cusco",
            "lat": -13.3036,
            "lon": -72.1158,
            "razon_especial": "Aniversario",
            "comentarios": "Paz absoluta, fogata nocturna, observación de estrellas y atención de ensueño.",
            "compania": "En Pareja",
            "rango_costo": "$$$$",
            "volveria": "¡Sin duda!",
            "etiquetas": "Hotel, Relax, Naturaleza, Romance",
            "foto": "",
            "fecha_registro": "2026-06-15 10:15:00",
        },
        {
            "id": "exp-103",
            "nombre": "Malecón de Barranco y Puente de los Suspiros",
            "puntaje": 8.8,
            "fecha": "2026-07-28",
            "direccion": "Barranco, Lima",
            "lat": -12.1489,
            "lon": -77.0206,
            "razon_especial": "Casual / Salida cotidiana",
            "comentarios": "Caminata mágica con vista al mar y música callejera bohemia.",
            "compania": "Con Amigos",
            "rango_costo": "$",
            "volveria": "¡Sin duda!",
            "etiquetas": "Bohemio, Paseo, Puesta de sol, Gratis",
            "foto": "",
            "fecha_registro": "2026-07-28 17:00:00",
        },
    ],
    "Eventos & Salidas": [
        {
            "id": "exp-201",
            "nombre": "Concierto Acústico al Aire Libre",
            "puntaje": 9.4,
            "fecha": "2026-03-22",
            "direccion": "Anfiteatro del Parque de la Exposición, Lima",
            "lat": -12.0601,
            "lon": -77.0366,
            "razon_especial": "Celebración de Logro",
            "comentarios": "Sonido impecable, iluminación cálida y una vibra inolvidable.",
            "compania": "Con Amigos",
            "rango_costo": "$$$",
            "volveria": "¡Sin duda!",
            "etiquetas": "Música en vivo, Festival, Noche",
            "foto": "",
            "fecha_registro": "2026-03-22 23:45:00",
        },
        {
            "id": "exp-202",
            "nombre": "Cata de Vinos & Quesos Artesanales",
            "puntaje": 9.1,
            "fecha": "2026-08-14",
            "direccion": "Cava Privada, Miraflores",
            "lat": -12.1215,
            "lon": -77.0298,
            "razon_especial": "Cita Romántica",
            "comentarios": "El sommelier explicó cada maridaje a la perfección. Aprendimos un montón.",
            "compania": "En Pareja",
            "rango_costo": "$$$",
            "volveria": "¡Sin duda!",
            "etiquetas": "Cata, Vinos, Experiencia Gourmet, Nocturno",
            "foto": "",
            "fecha_registro": "2026-08-14 22:10:00",
        },
        {
            "id": "exp-203",
            "nombre": "Noche de Escape Room: Mansión Abandonada",
            "puntaje": 8.7,
            "fecha": "2026-09-05",
            "direccion": "Av. Benavides 1200, Miraflores",
            "lat": -12.1265,
            "lon": -77.0185,
            "razon_especial": "Cumpleaños",
            "comentarios": "Puzzles muy ingeniosos y ambientación tenebrosa. Logramos salir a falta de 2 minutos.",
            "compania": "Con Amigos",
            "rango_costo": "$$",
            "volveria": "¡Sin duda!",
            "etiquetas": "Juegos, Aventura, En equipo, Adrenalina",
            "foto": "",
            "fecha_registro": "2026-09-05 20:30:00",
        },
    ],
    "Cosas & Productos": [
        {
            "id": "exp-301",
            "nombre": "Auriculares Sony WH-1000XM5",
            "puntaje": 9.7,
            "fecha": "2026-04-01",
            "direccion": "Compra Online",
            "lat": None,
            "lon": None,
            "razon_especial": "Celebración de Logro",
            "comentarios": "Cancelación de ruido que te aísla del mundo por completo. Batería eterna y súper cómodos.",
            "compania": "Solo",
            "rango_costo": "$$$$",
            "volveria": "¡Sin duda!",
            "etiquetas": "Tecnología, Audio Hi-Fi, Trabajo remoto",
            "foto": "",
            "fecha_registro": "2026-04-01 12:00:00",
        },
        {
            "id": "exp-302",
            "nombre": "Cafetera Prensa Francesa Bialetti",
            "puntaje": 8.9,
            "fecha": "2026-05-10",
            "direccion": "Tienda Gourmet Lima",
            "lat": -12.1000,
            "lon": -77.0300,
            "razon_especial": "Casual / Salida cotidiana",
            "comentarios": "Extracción con cuerpo denso y aromático. Fácil de limpiar y diseño elegante.",
            "compania": "Solo",
            "rango_costo": "$$",
            "volveria": "¡Sin duda!",
            "etiquetas": "Café, Hogar, Utensilios",
            "foto": "",
            "fecha_registro": "2026-05-10 09:30:00",
        },
    ],
}


def sanitize_sheet_name(name: str) -> str:
    """Sanitizes a category name to conform to Excel worksheet title rules (<=31 chars, no illegal chars)."""
    clean = (name or "").strip()
    for char in [":", "\\", "/", "?", "*", "[", "]"]:
        clean = clean.replace(char, "-")
    return clean[:31].strip()


def ensure_directories():
    """Ensure data and uploads directories exist."""
    data_dir = os.path.dirname(DEFAULT_DB_PATH)
    os.makedirs(data_dir, exist_ok=True)
    os.makedirs(UPLOADS_DIR, exist_ok=True)


def init_database(filepath: str = DEFAULT_DB_PATH, force_seed: bool = False):
    """Initializes the local Excel database with sheets for each default category."""
    ensure_directories()
    if not os.path.exists(filepath) or force_seed:
        wb = openpyxl.Workbook()
        wb.remove(wb.active)

        for cat_name in DEFAULT_CATEGORIES:
            ws = wb.create_sheet(title=sanitize_sheet_name(cat_name))
            ws.append(COLUMNS)
            for row in SEED_EXPERIENCES.get(cat_name, []):
                ws.append([row.get(col, "") for col in COLUMNS])

        wb.save(filepath)
        wb.close()


def get_categories(filepath: str = DEFAULT_DB_PATH) -> list[str]:
    """Returns list of categories (sheet names) from local Excel."""
    init_database(filepath)
    wb = openpyxl.load_workbook(filepath, read_only=True)
    try:
        return list(wb.sheetnames)
    finally:
        wb.close()


def load_category_data(filepath: str = DEFAULT_DB_PATH, category_name: str | None = None) -> pd.DataFrame:
    """Loads a specific category sheet as a DataFrame with normalized types."""
    init_database(filepath)
    categories = get_categories(filepath)
    if not categories:
        return pd.DataFrame(columns=COLUMNS + ["categoria"])

    target_sheet = category_name if category_name in categories else categories[0]
    try:
        df = pd.read_excel(filepath, sheet_name=target_sheet)
    except Exception:
        df = pd.DataFrame(columns=COLUMNS)

    for col in COLUMNS:
        if col not in df.columns:
            df[col] = ""

    df["puntaje"] = pd.to_numeric(df["puntaje"], errors="coerce").fillna(0.0)
    df["lat"] = pd.to_numeric(df.get("lat"), errors="coerce")
    df["lon"] = pd.to_numeric(df.get("lon"), errors="coerce")
    df["fecha"] = pd.to_datetime(df["fecha"], errors="coerce").dt.strftime("%Y-%m-%d").fillna("")
    for str_col in ["id", "nombre", "direccion", "razon_especial", "comentarios", "compania", "rango_costo", "volveria", "etiquetas", "foto", "fecha_registro"]:
        df[str_col] = df[str_col].fillna("").astype(str)
    df["categoria"] = target_sheet
    return df


def load_all_data(filepath: str = DEFAULT_DB_PATH) -> pd.DataFrame:
    """Loads all sheets and combines them into one unified DataFrame."""
    categories = get_categories(filepath)
    all_dfs = []
    for cat in categories:
        df = load_category_data(filepath, cat)
        if not df.empty:
            all_dfs.append(df)

    if not all_dfs:
        return pd.DataFrame(columns=COLUMNS + ["categoria"])
    return pd.concat(all_dfs, ignore_index=True)


def add_category(filepath: str = DEFAULT_DB_PATH, category_name: str = "") -> bool:
    """Creates a new category (sheet) in the local Excel database."""
    cat_clean = sanitize_sheet_name(category_name)
    if not cat_clean:
        return False

    init_database(filepath)
    wb = openpyxl.load_workbook(filepath)
    try:
        if cat_clean in wb.sheetnames:
            return False
        ws = wb.create_sheet(title=cat_clean)
        ws.append(COLUMNS)
        wb.save(filepath)
        return True
    finally:
        wb.close()


def rename_category(filepath: str = DEFAULT_DB_PATH, old_name: str = "", new_name: str = "") -> bool:
    """Renames an existing category (sheet) safely."""
    new_clean = sanitize_sheet_name(new_name)
    if not old_name or not new_clean or old_name == new_clean:
        return False

    init_database(filepath)
    wb = openpyxl.load_workbook(filepath)
    try:
        if old_name not in wb.sheetnames or new_clean in wb.sheetnames:
            return False
        wb[old_name].title = new_clean
        wb.save(filepath)
        return True
    finally:
        wb.close()


def delete_category(filepath: str = DEFAULT_DB_PATH, category_name: str = "") -> bool:
    """Deletes a category sheet unless it is the last remaining category."""
    init_database(filepath)
    wb = openpyxl.load_workbook(filepath)
    try:
        if category_name not in wb.sheetnames or len(wb.sheetnames) <= 1:
            return False
        wb.remove(wb[category_name])
        wb.save(filepath)
        return True
    finally:
        wb.close()


def add_experience(filepath: str = DEFAULT_DB_PATH, category_name: str = "", record: dict | None = None) -> str:
    """Appends a new experience row into the specified category sheet."""
    init_database(filepath)
    record = record or {}
    rec_id = record.get("id") or f"exp-{uuid.uuid4().hex[:6]}"
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    lat_val = record.get("lat")
    lon_val = record.get("lon")
    lat_str = str(lat_val) if lat_val is not None and str(lat_val).strip() != "" else ""
    lon_str = str(lon_val) if lon_val is not None and str(lon_val).strip() != "" else ""

    row_data = [
        rec_id,
        str(record.get("nombre", "")).strip(),
        float(record.get("puntaje", 10.0)),
        str(record.get("fecha", datetime.now().strftime("%Y-%m-%d"))),
        str(record.get("direccion", "")).strip(),
        lat_str,
        lon_str,
        str(record.get("razon_especial", "Casual / Salida cotidiana")).strip(),
        str(record.get("comentarios", "")).strip(),
        str(record.get("compania", "En Pareja")).strip(),
        str(record.get("rango_costo", "$$")).strip(),
        str(record.get("volveria", "¡Sin duda!")).strip(),
        str(record.get("etiquetas", "")).strip(),
        str(record.get("foto", "")).strip(),
        now_str,
    ]

    cat_clean = sanitize_sheet_name(category_name)
    wb = openpyxl.load_workbook(filepath)
    try:
        if cat_clean not in wb.sheetnames:
            ws = wb.create_sheet(title=cat_clean)
            ws.append(COLUMNS)
        else:
            ws = wb[cat_clean]
        ws.append(row_data)
        wb.save(filepath)
        return rec_id
    finally:
        wb.close()


def delete_experience(filepath: str = DEFAULT_DB_PATH, category_name: str = "", exp_id: str = "") -> bool:
    """Removes an experience by ID from the given category sheet."""
    init_database(filepath)
    wb = openpyxl.load_workbook(filepath)
    try:
        if category_name not in wb.sheetnames:
            return False
        ws = wb[category_name]
        row_to_delete = None
        for row_idx, row in enumerate(ws.iter_rows(values_only=True), start=1):
            if row_idx == 1:
                continue
            if str(row[0]) == str(exp_id):
                row_to_delete = row_idx
                break
        if row_to_delete:
            ws.delete_rows(row_to_delete)
            wb.save(filepath)
            return True
        return False
    finally:
        wb.close()


def export_database_bytes(filepath: str = DEFAULT_DB_PATH) -> bytes:
    """Reads current Excel file and returns its raw bytes for downloading."""
    init_database(filepath)
    with open(filepath, "rb") as f:
        return f.read()


def import_database(filepath: str = DEFAULT_DB_PATH, uploaded_bytes: bytes | None = None) -> tuple[bool, str]:
    """Replaces the local Excel database with an uploaded workbook after validation."""
    if not uploaded_bytes:
        return False, "No se recibió contenido de archivo."
    ensure_directories()
    try:
        wb = openpyxl.load_workbook(io.BytesIO(uploaded_bytes), read_only=True)
        sheets = list(wb.sheetnames)
        wb.close()
        if not sheets:
            return False, "El archivo Excel no contiene ninguna hoja válida."

        if os.path.exists(filepath):
            backup_path = filepath + f".bak-{datetime.now().strftime('%Y%m%d%H%M%S')}"
            os.replace(filepath, backup_path)

        with open(filepath, "wb") as f:
            f.write(uploaded_bytes)

        return True, f"Base de datos importada exitosamente con {len(sheets)} categorías."
    except Exception as e:
        return False, f"Error al procesar el archivo Excel: {str(e)}"
