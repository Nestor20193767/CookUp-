# 🌟 CookUp — Rankings, Experiencias VIP & Wrapped (Azure Static Web App + FastAPI + Azure SQL)

Aplicación web moderna **mobile-first** (PWA instalable en iPhone y Android) diseñada para registrar, calificar y analizar experiencias, lugares, viajes, eventos y objetos memorables, con **Podio de Honor**, **Analytics interactivos** y **CookUp Wrapped (Recap Mensual y Anual)**.

---

## 🏗️ Arquitectura en Azure (Capa Gratuita / Always Free)

- **Frontend (`frontend/`)**: React + Vite + TypeScript + Recharts → **Azure Static Web App (`Free`)** en `eastus2` (mobile-first con barra inferior estilo app nativa, botón flotante dorado `+`, PWA manifest y compresión automática de fotos en cliente).
- **Backend (`backend/`)**: FastAPI + SQLAlchemy 2.0 + Docker (con ODBC Driver 18) → **Azure Container App (`Consumption`, scale-to-zero)** en `eastus2` usando **GitHub Container Registry (`ghcr.io`)**.
- **Base de Datos**: **Azure SQL Database (`Serverless Always Free` con `AutoPause`)** en `centralus` (y respaldo automático en SQLite local para desarrollo sin configuración).
- **Privacidad**: Soporte de **PIN compartido** (`APP_ACCESS_CODE`) y arquitectura lista para multiusuario (`space_id`).

---

## 🚀 Inicio Rápido en Local

```powershell
# Inicia API FastAPI (puerto 8000) + Frontend Vite (puerto 5173)
.\run_dev.ps1
```

Abre `http://localhost:5173` en tu navegador (o pruébalo en modo móvil con DevTools).

---

## ☁️ Despliegue en Azure (Capa Gratuita)

1. Edita `$UniqueSuffix`, `$SqlAdminPass` y `$AppAccessCode` en [azure/deploy-infra.ps1](azure/deploy-infra.ps1).
2. Ejecuta el script en PowerShell:
   ```powershell
   az login
   .\azure\deploy-infra.ps1
   ```
3. Configura los secrets mostrados al final del script en GitHub Actions para activar el despliegue automático de `.github/workflows/deploy-swa.yml` y `.github/workflows/deploy-api.yml`.

---

## 📁 Estructura del Proyecto

```
CookUp/
├── azure/
│   └── deploy-infra.ps1       # Script PowerShell (nomenclatura Microsoft CAF)
├── backend/
│   ├── main.py                # API REST FastAPI (CRUD, Analytics, Wrapped, Excel)
│   ├── database.py            # Conexión Azure SQL (con retry AutoPause) + SQLite local
│   ├── models.py              # Modelos SQLAlchemy Unicode/NVARCHAR multi-espacio
│   ├── schemas.py             # Validación Pydantic v2
│   ├── seed.py                # Seed inicial y export/import Excel (.xlsx)
│   ├── constants.py           # Categorías y zonas populares
│   ├── Dockerfile             # Contenedor ligero con Microsoft ODBC Driver 18
│   └── requirements.txt
├── frontend/
│   ├── public/
│   │   ├── staticwebapp.config.json  # Routing SPA + headers de seguridad para Azure SWA
│   │   ├── manifest.webmanifest      # PWA instalable en móvil
│   │   └── icon.svg
│   ├── src/
│   │   ├── App.tsx
│   │   ├── api.ts
│   │   ├── styles.css                # Diseño mobile-first Obsidian & Gold
│   │   └── components/               # Ranking, Modal, Analytics, Wrapped, Settings, PIN
│   └── package.json
├── .github/workflows/         # CI/CD gratuito para SWA y Container Apps (ghcr.io)
├── app.py                     # Versión legacy Streamlit (bugs subsanados)
├── utils/db_manager.py        # Helper local Excel (bugs subsanados, sin dependencias externas)
└── run_dev.ps1                # Lanzador local full-stack
```
