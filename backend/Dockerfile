# CookUp Backend API — Production Container for Azure Container Apps
# Pinned to Debian 12 (bookworm) to match Microsoft's msodbcsql18 Debian 12 repository
FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# Install Microsoft ODBC Driver 18 for Azure SQL Database + runtime shared libs
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    gnupg2 \
    apt-transport-https \
    ca-certificates \
    unixodbc \
    unixodbc-dev \
    libgssapi-krb5-2 \
    && curl -fsSL https://packages.microsoft.com/keys/microsoft.asc | gpg --dearmor -o /usr/share/keyrings/microsoft-prod.gpg \
    && curl -fsSL https://packages.microsoft.com/config/debian/12/prod.list > /etc/apt/sources.list.d/mssql-release.list \
    && apt-get update \
    && ACCEPT_EULA=Y apt-get install -y --no-install-recommends msodbcsql18 \
    && rm -rf /var/lib/apt/lists/*

# Verify at build time that msodbcsql18 shared library has zero missing dependencies
RUN set -e; \
    LIB=$(ls /opt/microsoft/msodbcsql18/lib64/libmsodbcsql-*.so.* | head -n 1); \
    echo "Verifying ODBC driver library: $LIB"; \
    ldd "$LIB"; \
    ! ldd "$LIB" | grep -q "not found"

WORKDIR /app

COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt \
    && python -c "import pyodbc; print('Installed ODBC drivers:', pyodbc.drivers()); assert 'ODBC Driver 18 for SQL Server' in pyodbc.drivers()"

COPY backend ./backend
COPY data ./data

# Verify VAPID PEM -> py_vapid signing works at build time
RUN python -c "from backend.push_service import _generate_vapid_keypair, _build_webpush_vapid_key; pub, priv = _generate_vapid_keypair(); v = _build_webpush_vapid_key(priv); hdrs = v.sign({'sub': 'mailto:hola@dorulet.app', 'aud': 'https://fcm.googleapis.com'}); assert 'Authorization' in hdrs; print('VAPID Web Push signing verified OK')"

EXPOSE 8000

CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
