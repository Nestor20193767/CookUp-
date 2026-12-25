@echo off
title CookUp - Rankings & Experiencias
echo ========================================================
echo   Iniciando CookUp - Tu Registro de Experiencias VIP
echo ========================================================
cd /d "%~dp0"
if exist .venv\Scripts\streamlit.exe (
    call .venv\Scripts\streamlit.exe run app.py
) else (
    echo [ERROR] No se encontro el entorno virtual en .venv.
    pause
)
pause
