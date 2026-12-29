"""
CookUp Database Configuration
Supports Azure SQL Database (Serverless Always Free with AutoPause wake-up retry)
and automatic local SQLite fallback for zero-config local development.
"""

import os
import time
import urllib.parse
from pathlib import Path
from sqlalchemy import create_engine, event, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import sessionmaker, declarative_base

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
DEFAULT_SQLITE_PATH = DATA_DIR / "cookup.db"


def _build_database_url() -> tuple[str, str]:
    """
    Resolves database connection string from environment variables.
    Priority:
      1. DATABASE_URL (standard SQLAlchemy URL, e.g. mssql+pyodbc://...)
      2. AZURE_SQL_CONNECTION_STRING (raw ODBC connection string from Azure Portal)
      3. SQL_SERVER / SQL_DATABASE / SQL_USER / SQL_PASSWORD env vars
      4. Local SQLite fallback (data/cookup.db)
    """
    direct_url = os.getenv("DATABASE_URL", "").strip()
    if direct_url:
        engine_kind = "azure_sql" if "mssql" in direct_url.lower() else "custom"
        return direct_url, engine_kind

    odbc_str = os.getenv("AZURE_SQL_CONNECTION_STRING", "").strip()
    if odbc_str:
        params = urllib.parse.quote_plus(odbc_str)
        return f"mssql+pyodbc:///?odbc_connect={params}", "azure_sql"

    sql_server = os.getenv("SQL_SERVER", "").strip()
    sql_db = os.getenv("SQL_DATABASE", "").strip()
    sql_user = os.getenv("SQL_USER", "").strip()
    sql_pass = os.getenv("SQL_PASSWORD", "").strip()
    if sql_server and sql_db and sql_user and sql_pass:
        driver = os.getenv("SQL_DRIVER", "ODBC Driver 18 for SQL Server")
        raw_odbc = (
            f"Driver={{{driver}}};"
            f"Server=tcp:{sql_server},1433;"
            f"Database={sql_db};"
            f"Uid={sql_user};"
            f"Pwd={sql_pass};"
            "Encrypt=yes;"
            "TrustServerCertificate=no;"
            "Connection Timeout=45;"
        )
        params = urllib.parse.quote_plus(raw_odbc)
        return f"mssql+pyodbc:///?odbc_connect={params}", "azure_sql"

    return f"sqlite:///{DEFAULT_SQLITE_PATH.as_posix()}", "sqlite"


DATABASE_URL, DB_ENGINE_KIND = _build_database_url()

engine_kwargs: dict = {
    "pool_pre_ping": True,
}

if DB_ENGINE_KIND == "sqlite":
    engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    # Conservative pool settings ideal for Azure SQL Serverless Always Free
    engine_kwargs.update(
        {
            "pool_size": 5,
            "max_overflow": 5,
            "pool_recycle": 1800,
            "pool_timeout": 45,
        }
    )

engine = create_engine(DATABASE_URL, **engine_kwargs)

if DB_ENGINE_KIND == "sqlite":
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def is_azure_sql_waking_error(exc: Exception) -> bool:
    """Detects Azure SQL Serverless AutoPause transient wake-up errors (40613, 40197, 40501)."""
    msg = str(exc).lower()
    return any(
        token in msg
        for token in (
            "40613",
            "not currently available",
            "40197",
            "40501",
            "hyt00",
            "login timeout expired",
            "communication link failure",
        )
    )


def wait_for_database_ready(max_attempts: int = 6, base_delay: float = 3.0) -> None:
    """
    Retries initial DB connection to gracefully wake up Azure SQL Serverless
    when returning from AutoPause (transient error 40613).
    """
    last_err = None
    for attempt in range(1, max_attempts + 1):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            return
        except SQLAlchemyError as exc:
            last_err = exc
            if attempt == max_attempts:
                raise
            time.sleep(base_delay * attempt)
    if last_err:
        raise last_err


def get_db():
    """FastAPI dependency yielding a database session with Azure SQL 40613 wake-up resilience."""
    if DB_ENGINE_KIND == "azure_sql":
        # Verify the pool connection can reach SQL, gently retrying if Azure SQL is waking from AutoPause
        for attempt in range(1, 5):
            try:
                with engine.connect() as conn:
                    conn.execute(text("SELECT 1"))
                break
            except SQLAlchemyError as exc:
                if is_azure_sql_waking_error(exc) and attempt < 4:
                    time.sleep(2.5 * attempt)
                    continue
                raise
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
