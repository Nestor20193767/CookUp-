# Lanzador de desarrollo local para CookUp (FastAPI + React Vite)
Write-Host "Iniciando CookUp API en http://127.0.0.1:8000 ..." -ForegroundColor Cyan
Start-Process -NoNewWindow -FilePath ".\.venv\Scripts\uvicorn.exe" -ArgumentList "backend.main:app", "--reload", "--port", "8000"

Write-Host "Iniciando CookUp Web App en http://localhost:5173 ..." -ForegroundColor Green
npm --prefix frontend run dev
