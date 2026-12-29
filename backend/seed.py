"""
Initial Setup, Schema Migration & Excel Import/Export Service for CookUp SQL Backend.
Starts cleanly with default categories and ZERO sample experiences.
"""

import io
import uuid
from datetime import datetime
import openpyxl
from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from backend.constants import (
    DEFAULT_CATEGORIES,
    SEED_EXPERIENCES,
    sanitize_sheet_name,
)
from backend.models import Category, Experience, SpaceSetting

EXPORT_COLUMNS = [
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
    "quien_fue",
    "rango_costo",
    "monto",
    "moneda",
    "volveria",
    "etiquetas",
    "foto",
    "fecha_registro",
]

LEGACY_SAMPLE_IDS = [
    row["id"]
    for rows in SEED_EXPERIENCES.values()
    for row in rows
    if row.get("id")
]

CATEGORY_ICONS = {
    "Restaurantes & Gastronomía": "utensils",
    "Trekking & Naturaleza": "footprints",
    "Lugares & Viajes": "compass",
    "Eventos & Salidas": "sparkles",
    "Cosas & Productos": "shopping-bag",
}


def pick_category_icon(name: str) -> str:
    lower = name.lower()
    if any(k in lower for k in ["trek", "sender", "montañ", "montan", "natur", "hiking", "camp"]):
        return "footprints"
    if any(k in lower for k in ["restaur", "gastro", "comida", "café", "cafe", "bar", "postre", "dulce"]):
        return "utensils"
    if any(k in lower for k in ["lugar", "viaj", "hotel", "playa", "mirador", "ciudad"]):
        return "compass"
    if any(k in lower for k in ["event", "salid", "conciert", "cine", "teatro", "fiesta"]):
        return "sparkles"
    if any(k in lower for k in ["cosa", "produc", "compr", "tech", "regalo"]):
        return "shopping-bag"
    return CATEGORY_ICONS.get(name, "sparkles")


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


def run_schema_migrations(engine: Engine) -> None:
    """
    Idempotently adds newly introduced columns on existing Azure SQL / SQLite
    databases without losing any user data.
    """
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    is_mssql = engine.dialect.name == "mssql"
    alter_statements = []

    if "experiences" in tables:
        existing_cols = {c["name"].lower() for c in inspector.get_columns("experiences")}
        if "quien_fue" not in existing_cols:
            if is_mssql:
                alter_statements.append("ALTER TABLE experiences ADD quien_fue NVARCHAR(120) NOT NULL DEFAULT N''")
            else:
                alter_statements.append("ALTER TABLE experiences ADD COLUMN quien_fue VARCHAR(120) NOT NULL DEFAULT ''")

        if "monto" not in existing_cols:
            if is_mssql:
                alter_statements.append("ALTER TABLE experiences ADD monto FLOAT NULL")
            else:
                alter_statements.append("ALTER TABLE experiences ADD COLUMN monto FLOAT NULL")

        if "moneda" not in existing_cols:
            if is_mssql:
                alter_statements.append("ALTER TABLE experiences ADD moneda NVARCHAR(8) NOT NULL DEFAULT N'PEN'")
            else:
                alter_statements.append("ALTER TABLE experiences ADD COLUMN moneda VARCHAR(8) NOT NULL DEFAULT 'PEN'")

        if "author_user_id" not in existing_cols:
            if is_mssql:
                alter_statements.append("ALTER TABLE experiences ADD author_user_id NVARCHAR(36) NULL")
            else:
                alter_statements.append("ALTER TABLE experiences ADD COLUMN author_user_id VARCHAR(36) NULL")

        if "author_name" not in existing_cols:
            if is_mssql:
                alter_statements.append("ALTER TABLE experiences ADD author_name NVARCHAR(80) NOT NULL DEFAULT N''")
            else:
                alter_statements.append("ALTER TABLE experiences ADD COLUMN author_name VARCHAR(80) NOT NULL DEFAULT ''")

        if "origin_id" not in existing_cols:
            if is_mssql:
                alter_statements.append("ALTER TABLE experiences ADD origin_id NVARCHAR(36) NULL")
            else:
                alter_statements.append("ALTER TABLE experiences ADD COLUMN origin_id VARCHAR(36) NULL")

    if "push_subscriptions" in tables:
        push_cols = {c["name"].lower() for c in inspector.get_columns("push_subscriptions")}
        if "user_id" not in push_cols:
            if is_mssql:
                alter_statements.append("ALTER TABLE push_subscriptions ADD user_id NVARCHAR(36) NULL")
            else:
                alter_statements.append("ALTER TABLE push_subscriptions ADD COLUMN user_id VARCHAR(36) NULL")

    if "notification_events" in tables:
        notif_cols = {c["name"].lower() for c in inspector.get_columns("notification_events")}
        if "user_id" not in notif_cols:
            if is_mssql:
                alter_statements.append("ALTER TABLE notification_events ADD user_id NVARCHAR(36) NULL")
            else:
                alter_statements.append("ALTER TABLE notification_events ADD COLUMN user_id VARCHAR(36) NULL")

    if "space_settings" in tables:
        settings_cols = {c["name"].lower() for c in inspector.get_columns("space_settings")}
        if "vapid_public_key" not in settings_cols:
            if is_mssql:
                alter_statements.append("ALTER TABLE space_settings ADD vapid_public_key NVARCHAR(255) NOT NULL DEFAULT N''")
            else:
                alter_statements.append("ALTER TABLE space_settings ADD COLUMN vapid_public_key VARCHAR(255) NOT NULL DEFAULT ''")

        if "vapid_private_key" not in settings_cols:
            if is_mssql:
                alter_statements.append("ALTER TABLE space_settings ADD vapid_private_key NVARCHAR(MAX) NOT NULL DEFAULT N''")
            else:
                alter_statements.append("ALTER TABLE space_settings ADD COLUMN vapid_private_key TEXT NOT NULL DEFAULT ''")

        for pref_col in ("notify_memories", "notify_achievements", "notify_wrapped"):
            if pref_col not in settings_cols:
                if is_mssql:
                    alter_statements.append(f"ALTER TABLE space_settings ADD {pref_col} INT NOT NULL DEFAULT 1")
                else:
                    alter_statements.append(f"ALTER TABLE space_settings ADD COLUMN {pref_col} INTEGER NOT NULL DEFAULT 1")

    if alter_statements:
        with engine.begin() as conn:
            for stmt in alter_statements:
                conn.execute(text(stmt))


def initialize_clean_space(db: Session, space_id: str = "default") -> None:
    """
    Ensures default settings & base categories exist, and removes any legacy
    demo/seed experiences so the couple starts with a completely clean slate.
    """
    # 1. Ensure default space settings (PEN / Soles by default)
    setting = db.query(SpaceSetting).filter(SpaceSetting.space_id == space_id).first()
    if not setting:
        db.add(SpaceSetting(space_id=space_id, currency="PEN"))

    # 2. Remove legacy sample seed rows if they were previously populated
    if LEGACY_SAMPLE_IDS:
        db.query(Experience).filter(
            Experience.space_id == space_id,
            Experience.id.in_(LEGACY_SAMPLE_IDS),
        ).delete(synchronize_session=False)

    # 3. Ensure default categories exist (including Trekking & Naturaleza on existing DBs)
    existing_names = {
        c.name.lower()
        for c in db.query(Category).filter(Category.space_id == space_id).all()
    }
    if not existing_names:
        for cat_name in DEFAULT_CATEGORIES:
            db.add(
                Category(
                    space_id=space_id,
                    name=cat_name,
                    icon=pick_category_icon(cat_name),
                )
            )
    elif "trekking & naturaleza" not in existing_names:
        db.add(
            Category(
                space_id=space_id,
                name="Trekking & Naturaleza",
                icon="footprints",
            )
        )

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
        ws.append(EXPORT_COLUMNS)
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
            ws.append(EXPORT_COLUMNS)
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
                    e.quien_fue or "",
                    e.rango_costo,
                    e.monto if e.monto is not None else "",
                    e.moneda or "PEN",
                    e.volveria,
                    e.etiquetas,
                    "" if (e.foto and (e.foto.startswith("data:") or e.foto.startswith("["))) else e.foto,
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
    author_user_id: str | None = None,
    author_name: str = "",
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
        seen_ids = set(row[0] for row in db.query(Experience.id).all())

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
                monto = _safe_float(cell(r, "monto", None), None)
                moneda = str(cell(r, "moneda", "PEN")).strip().upper()
                if moneda not in ("PEN", "USD", "COP", "MXN", "ARS"):
                    moneda = "PEN"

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
                    quien_fue=str(cell(r, "quien_fue", "")).strip(),
                    rango_costo=str(cell(r, "rango_costo", "$$")).strip() or "$$",
                    monto=round(monto, 2) if monto is not None else None,
                    moneda=moneda,
                    volveria=str(cell(r, "volveria", "¡Sin duda!")).strip() or "¡Sin duda!",
                    etiquetas=str(cell(r, "etiquetas", "")).strip(),
                    foto=str(cell(r, "foto", "")).strip(),
                    author_user_id=author_user_id,
                    author_name=author_name,
                    origin_id=raw_id,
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
