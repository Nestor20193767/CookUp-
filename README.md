# Dorulet — Donde viven los recuerdos que querrás repetir

Aplicación móvil privada y viva (**Azure Static Web App + FastAPI + Azure SQL**) para registrar y calificar experiencias reales — restaurantes, trekking, viajes, citas, salidas y descubrimientos — desbloquear un repertorio de **22 logros coleccionables** y revivirlos en un **Dorulet Wrapped** mensual y anual con cartas interactivas y **Modo Story**.

> *"El Spotify Wrapped de tu vida real."*  
> Consulta la guía oficial de identidad y tokens en [BRAND_GUIDE.md](BRAND_GUIDE.md).

---

## Arquitectura en Azure (Capa Gratuita / Always Free)

- **Frontend (`frontend/`)**: React + Vite + TypeScript + Lucide Icons + Recharts → **Azure Static Web App (`Free`)** en `eastus2` (Dark Mode nativo `#0E1320`, Oro Ámbar `#F2B84B`, Coral Atardecer `#E87A5D`, Lavanda Índigo `#8B85F5`, PWA instalable en iOS y Android con Splash animado estilo iOS).
- **Backend (`backend/`)**: FastAPI + SQLAlchemy 2.0 + Docker (Debian 12 Bookworm + ODBC Driver 18) → **Azure Container App (`Consumption`, scale-to-zero)** en `eastus2` vía GitHub Container Registry (`ghcr.io`).
- **Base de Datos**: **Azure SQL Database (`Serverless Always Free` con `AutoPause`)** en `centralus` (con respaldo local SQLite para desarrollo).

## Desarrollo local

```powershell
.\run_dev.ps1
```
