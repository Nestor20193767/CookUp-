"""
Initial Seed & Excel Import/Export Service for CookUp SQL Backend.
"""

import io
import uuid
from datetime import datetime
from pathlib import Path
import openpyxl
from sqlalchemy.orm import Session

from backend.constants import (
    COLUMNS,
    DEFAULT_CATEGORIES,
    SEED_EXPERIENCES,
    sanitize_sheet_name,
)
from backend.database import DATA_DIR
from backend.models import Category, Experience

DEFAULT_DB_PATH = DATA_DIR / "cookup_database.xlsx"

CATEGORY_ICONS = {
    "Restaurantes & Gastronomía": "🍽️",
    "Lugares & Viajes": "✈️",
    "Eventos & Salidas": "🎉",
    "Cosas & Productos": "🛍️",
}


def pick_category_icon(name: str) -> str:
    lower = name.lower()
    if any(k in lower for k in ["restaur", "gastro", "comida", "café", "cafe", "bar", "postre", "dulce"]):
        return "🍽️"
    if any(k in lower for k in ["lugar", "viaj", "hotel", "playa", "mirador", "ciudad"]):
        return "✈️"
    if any(k in lower for k in ["event", "salid", "conciert", "cine", "teatro", "fiesta"]):
        return "🎉"
    if any(k in lower for k in ["cosa", "produc", "compr", "tech", "regalo"]):
        return "🛍️"
    return CATEGORY_ICONS.get(name, "✨")


def _safe_float(val, default=None):
    if val is None or str(val).strip() == "":
        return default
    try:
        return float(val)
    except (ValueError, TypeError):
        return default


def _safe_date_str(val) -> str:
    if isinstance(val, datetime):
        return val.strftime("%Y-%m-%d")
    raw = str(val or "").strip()
    if len(raw) >= 10:
        return raw[:10]
    return datetime.now().strftime("%Y-%m-%d")


def seed_database_if_empty(db: Session, space_id: str = "default") -> None:
    """Seeds database from existing local Excel workbook if present, otherwise uses default seed data."""
    existing = db.query(Category).filter(Category.space_id == space_id).count()
    if existing > 0:
        return

    excel_path = Path(DEFAULT_DB_PATH)
    if excel_path.exists():
        try:
            with open(excel_path, "rb") as f:
                import_excel_into_db(db, f.read(), space_id=space_id, replace_existing=False)
            if db.query(Category).filter(Category.space_id == space_id).count() > 0:
                return
        except Exception:
            db.rollback()

    for cat_name in DEFAULT_CATEGORIES:
        cat = Category(
            space_id=space_id,
            name=cat_name,
            icon=pick_category_icon(cat_name),
        )
        db.add(cat)
        db.flush()

        for row in SEED_EXPERIENCES.get(cat_name, []):
            exp = Experience(
                id=row.get("id") or f"exp-{uuid.uuid4().hex[:8]}",
                space_id=space_id,
                category_id=cat.id,
                nombre=row.get("nombre", ""),
                puntaje=float(row.get("puntaje", 9.0)),
                fecha=_safe_date_str(row.get("fecha")),
                direccion=row.get("direccion", ""),
                lat=_safe_float(row.get("lat")),
                lon=_safe_float(row.get("lon")),
                razon_especial=row.get("razon_especial", "Casual / Salida cotidiana"),
                comentarios=row.get("comentarios", ""),
                compania=row.get("compania", "En Pareja"),
                rango_costo=row.get("rango_costo", "$$"),
                volveria=row.get("volveria", "¡Sin duda!"),
                etiquetas=row.get("etiquetas", ""),
                foto=row.get("foto", ""),
                fecha_registro=str(row.get("fecha_registro") or datetime.now().strftime("%Y-%m-%d %H:%M:%S")),
            )
            db.add(exp)

    db.commit()


def export_db_to_excel_bytes(db: Session, space_id: str = "default") -> bytes:
    """Exports all categories and experiences from SQL into a multi-sheet .xlsx workbook."""
    wb = openpyxl.Workbook()
    wb.remove(wb.active)

    categories = (
        db.query(Category)
        .filter(Category.space_id == space_id)
        .order_by(Category.id.asc())
        .all()
    )

    if not categories:
        ws = wb.create_sheet(title="Experiencias")
        ws.append(COLUMNS)
    else:
        used_titles = set()
        for cat in categories:
            base_title = sanitize_sheet_name(cat.name) or f"Cat-{cat.id}"
            title = base_title
            counter = 1
            while title in used_titles:
                title = f"{base_title[:28]}-{counter}"
                counter += 1
            used_titles.add(title)

            ws = wb.create_sheet(title=title)
            ws.append(COLUMNS)
            exps = (
                db.query(Experience)
                .filter(Experience.space_id == space_id, Experience.category_id == cat.id)
                .order_by(Experience.puntaje.desc(), Experience.fecha.desc())
                .all()
            )
            for e in exps:
                ws.append([
                    e.id,
                    e.nombre,
                    e.puntaje,
                    e.fecha,
                    e.direccion,
                    e.lat if e.lat is not None else "",
                    e.lon if e.lon is not None else "",
                    e.razon_especial,
                    e.comentarios,
                    e.compania,
                    e.rango_costo,
                    e.volveria,
                    e.etiquetas,
                    "" if (e.foto and e.foto.startswith("data:")) else e.foto,
                    e.fecha_registro,
                ])

    buffer = io.BytesIO()
    wb.save(buffer)
    wb.close()
    buffer.seek(0)
    return buffer.read()


def import_excel_into_db(
    db: Session,
    file_bytes: bytes,
    space_id: str = "default",
    replace_existing: bool = True,
) -> tuple[int, int]:
    """Imports a multi-sheet Excel workbook into SQL. Returns (categories_count, experiences_count)."""
    wb = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=True)
    try:
        sheet_names = list(wb.sheetnames)
        if not sheet_names:
            raise ValueError("El archivo Excel no contiene hojas válidas.")

        if replace_existing:
            db.query(Experience).filter(Experience.space_id == space_id).delete()
            db.query(Category).filter(Category.space_id == space_id).delete()
            db.flush()

        cat_count = 0
        exp_count = 0
        seen_ids = set(
            row[0] for row in db.query(Experience.id).all()
        )

        for sheet_name in sheet_names:
            clean_cat = sheet_name.strip()
            if not clean_cat:
                continue

            cat = (
                db.query(Category)
                .filter(Category.space_id == space_id, Category.name == clean_cat)
                .first()
            )
            if not cat:
                cat = Category(space_id=space_id, name=clean_cat, icon=pick_category_icon(clean_cat))
                db.add(cat)
                db.flush()
            cat_count += 1

            ws = wb[sheet_name]
            rows = list(ws.iter_rows(values_only=True))
            if len(rows) <= 1:
                continue

            headers = [str(h or "").strip().lower() for h in rows[0]]
            col_map = {h: idx for idx, h in enumerate(headers)}

            def cell(r, key, default=""):
                idx = col_map.get(key)
                if idx is None or idx >= len(r) or r[idx] is None:
                    return default
                return r[idx]

            for r in rows[1:]:
                nombre = str(cell(r, "nombre", "")).strip()
                if not nombre:
                    continue

                raw_id = str(cell(r, "id", "")).strip() or f"exp-{uuid.uuid4().hex[:8]}"
                if raw_id in seen_ids:
                    raw_id = f"exp-{uuid.uuid4().hex[:8]}"
                seen_ids.add(raw_id)

                puntaje = _safe_float(cell(r, "puntaje", 8.0), 8.0)
                puntaje = max(1.0, min(10.0, round(puntaje, 1)))

                exp = Experience(
                    id=raw_id,
                    space_id=space_id,
                    category_id=cat.id,
                    nombre=nombre,
                    puntaje=puntaje,
                    fecha=_safe_date_str(cell(r, "fecha")),
                    direccion=str(cell(r, "direccion", "")).strip(),
                    lat=_safe_float(cell(r, "lat")),
                    lon=_safe_float(cell(r, "lon")),
                    razon_especial=str(cell(r, "razon_especial", "Casual / Salida cotidiana")).strip() or "Casual / Salida cotidiana",
                    comentarios=str(cell(r, "comentarios", "")).strip(),
                    compania=str(cell(r, "compania", "En Pareja")).strip() or "En Pareja",
                    rango_costo=str(cell(r, "rango_costo", "$$")).strip() or "$$",
                    volveria=str(cell(r, "volveria", "¡Sin duda!")).strip() or "¡Sin duda!",
                    etiquetas=str(cell(r, "etiquetas", "")).strip(),
                    foto=str(cell(r, "foto", "")).strip(),
                    fecha_registro=str(cell(r, "fecha_registro", "")).strip() or datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                )
                db.add(exp)
                exp_count += 1

        db.commit()
        return cat_count, exp_count
    except Exception:
        db.rollback()
        raise
    finally:
        wb.close()
