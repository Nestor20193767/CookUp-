# DORULET — Brand Identity, Design System & Narrative Guide

## 1. Esencia de Marca y Storytelling
- **Nombre:** Dorulet (adaptación de *doruleț*, diminutivo del rumano *dor*: ese anhelo bonito, cálido y profundo por un momento que valió la pena vivir).
- **Propósito:** Aplicación móvil privada y viva para registrar y calificar experiencias reales (restaurantes, viajes, trekking, citas, salidas y descubrimientos), desbloquear logros/medallas y revivirlos en un **Wrapped** mensual y anual con cartas interactivas y Modo Story.
- **Posicionamiento:** *"El Spotify Wrapped de tu vida real."*
- **Taglines oficiales:**
  - *Principal:* "Donde viven los recuerdos que querrás repetir."
  - *Producto:* "Tus experiencias, tus ratings, tu Wrapped."
  - *Emocional:* "Califica el presente. Colecciona el futuro."

## 2. Identidad del Logo y Animación
- **Símbolo oficial:** Estrella-brújula simétrica de **8 puntas** (4 puntas cardinales alargadas con curvas cóncavas suaves + 4 puntas diagonales triangulares más pequeñas).
- **Estilo:** Vector 2D plano, ultra-minimalista, sin trazos sueltos ni sombras pesadas.
- **Color del logo:** Oro Ámbar (`#F2B84B`) a Coral Atardecer (`#E87A5D`) sobre Azul Noche (`#0E1320`).
- **Loader / Splash:** Loop infinito y fluido (pulso `0.96 → 1.04 → 0.96` + destello diagonal suave).

## 3. Sistema de Color
- `--bg-primary: #0E1320` (Azul Noche)
- `--bg-surface: #161E31` (Azul Pizarra)
- `--bg-surface-elevated: #1E2942`
- `--border-subtle: rgba(248, 250, 252, 0.08)`
- `--border-accent: rgba(242, 184, 75, 0.35)`
- `--accent-gold: #F2B84B` (Oro Ámbar)
- `--accent-coral: #E87A5D` (Coral Atardecer)
- `--accent-indigo: #8B85F5` (Lavanda Índigo)
- `--gradient-brand: linear-gradient(135deg, #F2B84B 0%, #E87A5D 100%)`
- `--gradient-wrapped: linear-gradient(135deg, rgba(242, 184, 75, 0.16) 0%, rgba(139, 133, 245, 0.16) 100%)`

## 4. Tipografía
- Display / Títulos / Métricas: `Plus Jakarta Sans` (600, 700, 800; tracking `-0.02em`)
- UI / Cuerpo / Etiquetas: `Inter` (400, 500, 600; `font-variant-numeric: tabular-nums`)

## 5. Iconografía y Voz
- Iconografía vectorial minimalista consistente (`lucide-react`, `strokeWidth={1.75}`), sin emojis nativos del sistema.
- Tono cálido, cómplice, cercano y narrativo.


## 6. Mecánica Narrativa: Recuerdos vs. Dorus
- **Recuerdo:** Cualquier experiencia registrada en la app (puntaje de 1.0 a 8.9). Se renderiza en tarjetas sobrias `--bg-surface` (`#161E31`) con borde `--border-subtle`.
- **Doru:** Experiencia inolvidable calificada entre **9.0 y 10.0**. Es el corazón narrativo de la marca (derivado de *dor*).
  - **Tratamiento visual automático:** Al alcanzar `score >= 9.0` en el slider o en el feed, la tarjeta activa borde degradado `--gradient-brand` (`#F2B84B` → `#E87A5D`) y muestra el sello plano de la **estrella-brújula de 8 puntas**.
  - **Header principal:** `{total} recuerdos · {dorus} Dorus`.
  - **Filtro rápido:** Chip con la estrella de 8 puntas llamado `Solo Dorus`.
  - **Empty State principal:** *"Guarda tus recuerdos. Los inolvidables se convierten en Dorus."*
  - **Wrapped (Mensual y Anual):** Modo Story con arco narrativo: contraste (*"{total} recuerdos, {dorus} Dorus"*), Índice de Exigencia, cartas coleccionables volteables 3D (*Constelación de Dorus*), tarjeta *Para Repetir* por categoría y gran cierre con el **Doru #1 del periodo**.
