"""
CookUp UI Components & Custom Styling
Provides modern glassmorphism styling, star ratings, podiums, badges, and card components.
"""

import streamlit as st


def inject_custom_css():
    """Injects high-end, responsive custom styling into the Streamlit app."""
    css = """
    <style>
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=Outfit:wght@400;600;700;800&display=swap');

    html, body, [class*="css"] {
        font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
    }

    h1, h2, h3, h4, .cookup-title {
        font-family: 'Outfit', sans-serif !important;
        letter-spacing: -0.02em;
    }

    /* Top Hero Header */
    .cookup-hero {
        background: linear-gradient(135deg, rgba(30, 41, 59, 0.8) 0%, rgba(15, 23, 42, 0.95) 100%);
        border: 1px solid rgba(245, 158, 11, 0.25);
        border-radius: 20px;
        padding: 28px 32px;
        margin-bottom: 24px;
        box-shadow: 0 10px 30px -10px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.1);
        backdrop-filter: blur(12px);
        position: relative;
        overflow: hidden;
    }

    .cookup-hero::before {
        content: "";
        position: absolute;
        top: -40px;
        right: -40px;
        width: 180px;
        height: 180px;
        background: radial-gradient(circle, rgba(245, 158, 11, 0.15) 0%, transparent 70%);
        pointer-events: none;
    }

    .hero-title {
        font-size: 2.2rem;
        font-weight: 800;
        background: linear-gradient(135deg, #FFF 0%, #F59E0B 100%);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        margin: 0;
        display: flex;
        align-items: center;
        gap: 12px;
    }

    .hero-subtitle {
        color: #94A3B8;
        font-size: 0.98rem;
        margin-top: 6px;
        font-weight: 400;
    }

    /* Metric Cards */
    .metric-card {
        background: rgba(30, 41, 59, 0.7);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 16px;
        padding: 18px 20px;
        transition: transform 0.2s ease, border-color 0.2s ease;
        backdrop-filter: blur(8px);
    }
    .metric-card:hover {
        transform: translateY(-2px);
        border-color: rgba(245, 158, 11, 0.4);
    }
    .metric-label {
        font-size: 0.8rem;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #94A3B8;
        font-weight: 600;
    }
    .metric-value {
        font-size: 1.85rem;
        font-weight: 800;
        color: #F8FAFC;
        font-family: 'Outfit', sans-serif;
        margin-top: 4px;
    }
    .metric-highlight {
        color: #F59E0B;
    }

    /* Experience VIP Card */
    .experience-card {
        background: linear-gradient(180deg, rgba(30, 41, 59, 0.85) 0%, rgba(15, 23, 42, 0.95) 100%);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 18px;
        padding: 22px 24px;
        margin-bottom: 16px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.25);
        transition: all 0.25s ease;
        position: relative;
    }
    .experience-card:hover {
        border-color: rgba(245, 158, 11, 0.5);
        box-shadow: 0 8px 30px rgba(245, 158, 11, 0.15);
        transform: translateY(-3px);
    }
    .experience-card.gold-border {
        border-left: 4px solid #F59E0B;
    }

    /* Badges & Tags */
    .badge-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: 9999px;
        font-size: 0.75rem;
        font-weight: 600;
        letter-spacing: 0.02em;
    }
    .badge-rating {
        background: linear-gradient(135deg, #F59E0B 0%, #D97706 100%);
        color: #0F172A;
        font-weight: 800;
        font-size: 0.88rem;
        padding: 4px 12px;
        border-radius: 8px;
        box-shadow: 0 2px 8px rgba(245, 158, 11, 0.35);
    }
    .badge-occasion {
        background: rgba(236, 72, 153, 0.15);
        border: 1px solid rgba(236, 72, 153, 0.3);
        color: #F472B6;
    }
    .badge-date {
        background: rgba(148, 163, 184, 0.12);
        border: 1px solid rgba(148, 163, 184, 0.2);
        color: #CBD5E1;
    }
    .badge-category {
        background: rgba(59, 130, 246, 0.15);
        border: 1px solid rgba(59, 130, 246, 0.3);
        color: #60A5FA;
    }
    .badge-cost {
        background: rgba(16, 185, 129, 0.15);
        border: 1px solid rgba(16, 185, 129, 0.3);
        color: #34D399;
    }
    .badge-company {
        background: rgba(168, 85, 247, 0.15);
        border: 1px solid rgba(168, 85, 247, 0.3);
        color: #C084FC;
    }

    /* Podium Container */
    .podium-container {
        display: flex;
        gap: 16px;
        justify-content: center;
        align-items: flex-end;
        margin: 20px 0 35px 0;
        padding: 10px;
    }
    .podium-card {
        flex: 1;
        max-width: 300px;
        border-radius: 18px;
        padding: 20px;
        text-align: center;
        background: rgba(30, 41, 59, 0.85);
        backdrop-filter: blur(10px);
        position: relative;
    }
    .podium-1 {
        border: 2px solid #F59E0B;
        box-shadow: 0 0 25px rgba(245, 158, 11, 0.3);
        transform: translateY(-10px);
    }
    .podium-2 {
        border: 1px solid #94A3B8;
        box-shadow: 0 0 15px rgba(148, 163, 184, 0.15);
    }
    .podium-3 {
        border: 1px solid #D97706;
        box-shadow: 0 0 15px rgba(217, 119, 6, 0.15);
    }

    /* Spotify Wrapped Recap Aesthetic */
    .recap-hero {
        background: radial-gradient(circle at 80% 20%, #4338CA 0%, #1E1B4B 50%, #0F172A 100%);
        border: 1px solid rgba(129, 140, 248, 0.3);
        border-radius: 24px;
        padding: 36px 32px;
        color: #FFF;
        margin-bottom: 24px;
        box-shadow: 0 20px 40px rgba(0, 0, 0, 0.4);
    }
    .recap-stat-highlight {
        font-size: 3rem;
        font-weight: 900;
        font-family: 'Outfit', sans-serif;
        background: linear-gradient(135deg, #38BDF8 0%, #818CF8 50%, #C084FC 100%);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        line-height: 1.1;
    }

    /* Tag pill */
    .tag-item {
        display: inline-block;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.1);
        padding: 2px 8px;
        border-radius: 6px;
        font-size: 0.72rem;
        color: #94A3B8;
        margin-right: 4px;
        margin-top: 4px;
    }
    </style>
    """
    st.markdown(css, unsafe_allow_html=True)


def render_hero(title="CookUp", subtitle="Tu Registro Maestro de Experiencias, Lugares y Rankings"):
    """Renders the top branding hero banner."""
    html = f"""
    <div class="cookup-hero">
        <h1 class="hero-title">✨ {title}</h1>
        <p class="hero-subtitle">{subtitle}</p>
    </div>
    """
    st.markdown(html, unsafe_allow_html=True)


def format_stars(score: float, max_score: int = 10) -> str:
    """Returns a visual representation of stars for a score (e.g. 9.5 -> ⭐⭐⭐⭐⭐ 9.5/10)."""
    full_stars = int(round(score / 2.0))
    star_str = "⭐" * max(0, min(5, full_stars))
    return f"{star_str} <strong>{score:.1f}</strong>/{max_score}"


def render_metric_card(label: str, value: str, subtext: str = "", highlight: bool = False):
    """Renders a sleek statistic card."""
    h_class = "metric-highlight" if highlight else ""
    st.markdown(
        f"""
        <div class="metric-card">
            <div class="metric-label">{label}</div>
            <div class="metric-value {h_class}">{value}</div>
            {"<div style='color:#64748B; font-size:0.75rem; margin-top:3px;'>" + subtext + "</div>" if subtext else ""}
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_podium(top_3_df):
    """Renders a 3-pillar awards podium for the top 3 experiences."""
    if top_3_df.empty:
        return

    records = top_3_df.to_dict(orient="records")
    p1 = records[0] if len(records) > 0 else None
    p2 = records[1] if len(records) > 1 else None
    p3 = records[2] if len(records) > 2 else None

    cols = st.columns([1, 1.2, 1])

    # Silver (Rank #2)
    with cols[0]:
        if p2:
            st.markdown(
                f"""
                <div class="podium-card podium-2">
                    <div style="font-size:2rem; margin-bottom:4px;">🥈</div>
                    <div style="font-size:0.75rem; color:#94A3B8; font-weight:700;">#2 DEL RANKING</div>
                    <div style="font-size:1.1rem; font-weight:700; color:#F8FAFC; margin:4px 0;">{p2.get('nombre', '')}</div>
                    <div class="badge-rating">{p2.get('puntaje', 0.0):.1f} / 10</div>
                    <div style="font-size:0.75rem; color:#64748B; margin-top:8px;">{p2.get('categoria', '')} • {p2.get('fecha', '')}</div>
                </div>
                """,
                unsafe_allow_html=True,
            )

    # Gold (Rank #1)
    with cols[1]:
        if p1:
            st.markdown(
                f"""
                <div class="podium-card podium-1">
                    <div style="font-size:2.8rem; margin-bottom:2px;">👑 🥇</div>
                    <div style="font-size:0.8rem; color:#F59E0B; font-weight:800; letter-spacing:0.05em;">#1 CAMPEÓN SUPREMO</div>
                    <div style="font-size:1.3rem; font-weight:800; color:#FFF; margin:6px 0;">{p1.get('nombre', '')}</div>
                    <div class="badge-rating" style="font-size:1rem; padding:6px 16px;">⭐ {p1.get('puntaje', 0.0):.1f} / 10</div>
                    <div style="font-size:0.8rem; color:#CBD5E1; margin-top:10px;">{p1.get('categoria', '')}</div>
                    <div style="font-size:0.75rem; color:#94A3B8;">📍 {p1.get('direccion', 'Ubicación no especificada')}</div>
                </div>
                """,
                unsafe_allow_html=True,
            )

    # Bronze (Rank #3)
    with cols[2]:
        if p3:
            st.markdown(
                f"""
                <div class="podium-card podium-3">
                    <div style="font-size:2rem; margin-bottom:4px;">🥉</div>
                    <div style="font-size:0.75rem; color:#D97706; font-weight:700;">#3 DEL RANKING</div>
                    <div style="font-size:1.1rem; font-weight:700; color:#F8FAFC; margin:4px 0;">{p3.get('nombre', '')}</div>
                    <div class="badge-rating">{p3.get('puntaje', 0.0):.1f} / 10</div>
                    <div style="font-size:0.75rem; color:#64748B; margin-top:8px;">{p3.get('categoria', '')} • {p3.get('fecha', '')}</div>
                </div>
                """,
                unsafe_allow_html=True,
            )


def render_experience_card(row: dict, rank: int = None):
    """Renders a single experience with modern design."""
    score = float(row.get("puntaje", 0.0))
    is_gold = score >= 9.0
    gold_cls = "gold-border" if is_gold else ""
    rank_html = f"<span style='color:#F59E0B; font-weight:800; margin-right:6px;'>#{rank}</span>" if rank else ""

    tags = str(row.get("etiquetas", "")).split(",") if row.get("etiquetas") else []
    tags_html = "".join([f"<span class='tag-item'>#{t.strip()}</span>" for t in tags if t.strip()])

    address = row.get("direccion", "")
    address_html = f"<div style='font-size:0.82rem; color:#94A3B8; margin-top:6px;'>📍 {address}</div>" if address else ""

    comment = row.get("comentarios", "")
    comment_html = (
        f"<div style='background:rgba(0,0,0,0.25); border-left:3px solid #64748B; padding:8px 12px; margin-top:10px; border-radius:6px; font-size:0.86rem; color:#CBD5E1; font-style:italic;'>“{comment}”</div>"
        if comment
        else ""
    )

    reason = row.get("razon_especial", "")
    reason_html = f"<span class='badge-pill badge-occasion'>✨ {reason}</span>" if reason else ""

    company = row.get("compania", "")
    company_html = f"<span class='badge-pill badge-company'>👥 {company}</span>" if company else ""

    cost = row.get("rango_costo", "")
    cost_html = f"<span class='badge-pill badge-cost'>💵 {cost}</span>" if cost else ""

    category = row.get("categoria", "")
    cat_html = f"<span class='badge-pill badge-category'>🏷️ {category}</span>" if category else ""

    date_str = str(row.get("fecha", ""))
    date_html = f"<span class='badge-pill badge-date'>📅 {date_str}</span>" if date_str else ""

    st.markdown(
        f"""
        <div class="experience-card {gold_cls}">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
                <div>
                    <div style="font-size:1.25rem; font-weight:700; color:#F8FAFC;">
                        {rank_html}{row.get('nombre', '')}
                    </div>
                    {address_html}
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                    <div class="badge-rating">⭐ {score:.1f} / 10</div>
                </div>
            </div>

            <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:12px;">
                {cat_html}
                {date_html}
                {reason_html}
                {company_html}
                {cost_html}
            </div>

            {comment_html}

            {"<div style='margin-top:10px;'>" + tags_html + "</div>" if tags_html else ""}
        </div>
        """,
        unsafe_allow_html=True,
    )
