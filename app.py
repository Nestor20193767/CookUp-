"""
CookUp - Web App de Rankings, Experiencias y Lugares
Desarrollada con Streamlit, base de datos Excel multi-hoja y Analytics interactivos.
"""

import os
from datetime import datetime, date
import pandas as pd
import plotly.express as px
import streamlit as st

from utils.db_manager import (
    DEFAULT_DB_PATH,
    UPLOADS_DIR,
    init_database,
    get_categories,
    load_category_data,
    load_all_data,
    add_category,
    rename_category,
    delete_category,
    add_experience,
    delete_experience,
    export_database_bytes,
    import_database,
)
from utils.ui_components import (
    inject_custom_css,
    render_hero,
    render_metric_card,
    render_podium,
    render_experience_card,
)

# Page Configuration
st.set_page_config(
    page_title="CookUp | Rankings & Experiencias",
    page_icon="⭐",
    layout="wide",
    initial_sidebar_state="expanded",
)

# Inject custom CSS
inject_custom_css()

# Initialize Database if needed
init_database(DEFAULT_DB_PATH)


def save_uploaded_photo(uploaded_file):
    """Saves uploaded memory image to local uploads directory."""
    if uploaded_file is None:
        return ""
    os.makedirs(UPLOADS_DIR, exist_ok=True)
    file_ext = os.path.splitext(uploaded_file.name)[1]
    safe_name = f"photo_{int(datetime.now().timestamp())}{file_ext}"
    target_path = os.path.join(UPLOADS_DIR, safe_name)
    with open(target_path, "wb") as f:
        f.write(uploaded_file.getbuffer())
    return os.path.relpath(target_path, os.path.dirname(__file__))


# --- TOP HERO BANNER ---
render_hero(
    title="CookUp • Experiencias & Rankings",
    subtitle="Tu registro de momentos, lugares y favoritos con analíticas avanzadas y recap mensual",
)

# Sidebar: Quick Metrics & Global Controls
with st.sidebar:
    st.markdown("### 🧭 Panel de Control")
    all_data = load_all_data(DEFAULT_DB_PATH)
    categories = get_categories(DEFAULT_DB_PATH)

    total_exp = len(all_data)
    avg_score = all_data["puntaje"].mean() if not all_data.empty else 0.0

    st.markdown(
        f"""
        <div style="background:rgba(30,41,59,0.7); border-radius:12px; padding:14px; border:1px solid rgba(255,255,255,0.08); margin-bottom:15px;">
            <div style="font-size:0.75rem; color:#94A3B8; text-transform:uppercase;">Total Registros</div>
            <div style="font-size:1.6rem; font-weight:800; color:#F59E0B;">{total_exp}</div>
            <div style="font-size:0.75rem; color:#94A3B8; margin-top:8px; text-transform:uppercase;">Promedio General</div>
            <div style="font-size:1.4rem; font-weight:700; color:#F8FAFC;">⭐ {avg_score:.2f} / 10</div>
            <div style="font-size:0.75rem; color:#94A3B8; margin-top:8px; text-transform:uppercase;">Categorías Activas</div>
            <div style="font-size:1.1rem; font-weight:600; color:#38BDF8;">{len(categories)} hojas en Excel</div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    st.markdown("---")
    st.markdown("#### ⚡ Acceso Rápido a Excel")
    excel_bytes = export_database_bytes(DEFAULT_DB_PATH)
    st.download_button(
        label="📥 Descargar Base de Datos (.xlsx)",
        data=excel_bytes,
        file_name=f"CookUp_Database_{datetime.now().strftime('%Y%m%d')}.xlsx",
        mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        use_container_width=True,
    )
    st.caption("Respaldo local en formato Microsoft Excel (.xlsx).")


# Top Metrics Strip
if not all_data.empty:
    m_cols = st.columns(4)
    with m_cols[0]:
        top_exp = all_data.sort_values(by="puntaje", ascending=False).iloc[0]
        top_name = str(top_exp["nombre"])
        display_top_name = f"{top_name[:18]}..." if len(top_name) > 18 else top_name
        render_metric_card("👑 Top #1 Global", display_top_name, f"⭐ {top_exp['puntaje']:.1f} • {top_exp['categoria']}", highlight=True)
    with m_cols[1]:
        cat_counts = all_data["categoria"].value_counts()
        top_cat = cat_counts.index[0] if not cat_counts.empty else "N/A"
        render_metric_card("🏷️ Categoría más Frecuente", str(top_cat), f"{cat_counts.iloc[0]} experiencias registradas")
    with m_cols[2]:
        reasons_count = all_data["razon_especial"].value_counts()
        top_reason = reasons_count.index[0] if not reasons_count.empty else "N/A"
        render_metric_card("✨ Ocasión Principal", str(top_reason), f"{reasons_count.iloc[0]} ocasiones")
    with m_cols[3]:
        latest_date = all_data["fecha"].dropna().max()
        render_metric_card("📅 Última Experiencia", str(latest_date), "Actualizado automáticamente")

st.markdown("<div style='height: 15px;'></div>", unsafe_allow_html=True)

# Main Application Tabs
tabs = st.tabs([
    "🏆 Rankings & Explorador",
    "➕ Registrar Experiencia",
    "📊 Analytics & Gráficos",
    "✨ Recap Mensual & Anual",
    "⚙️ Gestión de Base de Datos",
])


# ==============================================================================
# TAB 1: RANKINGS & EXPLORADOR
# ==============================================================================
with tabs[0]:
    st.markdown("### 🏆 Leaderboard de Experiencias")
    st.caption("Explora tus mejores lugares, objetos y eventos clasificados por puntuación y filtros personalizados.")

    cat_options = ["Todas las Categorías"] + categories
    f_col1, f_col2, f_col3, f_col4 = st.columns([2, 1.5, 1.5, 1.5])

    with f_col1:
        sel_cat = st.selectbox("Filtrar por Categoría:", cat_options, key="rank_cat_filter")
    with f_col2:
        min_score = st.slider("Puntaje Mínimo:", 1.0, 10.0, 7.0, 0.5, key="rank_score_filter")
    with f_col3:
        all_reasons = ["Todas"] + sorted(list(set(all_data["razon_especial"].dropna().unique()))) if not all_data.empty else ["Todas"]
        sel_reason = st.selectbox("Ocasión Especial:", all_reasons, key="rank_reason_filter")
    with f_col4:
        view_mode = st.radio("Modo de Vista:", ["Tarjetas VIP", "Tabla de Datos"], horizontal=True, key="rank_view_mode")

    # Filter data
    df_filtered = all_data.copy()
    if sel_cat != "Todas las Categorías":
        df_filtered = df_filtered[df_filtered["categoria"] == sel_cat]
    df_filtered = df_filtered[df_filtered["puntaje"] >= min_score]
    if sel_reason != "Todas":
        df_filtered = df_filtered[df_filtered["razon_especial"] == sel_reason]

    df_filtered = df_filtered.sort_values(by="puntaje", ascending=False).reset_index(drop=True)

    # Search Bar
    search_q = st.text_input("🔍 Buscar por nombre, dirección, etiqueta o comentario:", placeholder="Ej: Miraflores, ceviche, terraza, aniversario...")
    if search_q.strip():
        q = search_q.lower()
        df_filtered = df_filtered[
            df_filtered["nombre"].str.lower().str.contains(q, na=False)
            | df_filtered["direccion"].str.lower().str.contains(q, na=False)
            | df_filtered["etiquetas"].str.lower().str.contains(q, na=False)
            | df_filtered["comentarios"].str.lower().str.contains(q, na=False)
        ]

    # Show Podium for top 3 if showing all or category with >= 3 items
    if len(df_filtered) >= 2 and not search_q:
        st.markdown("<h4 style='color:#F59E0B; margin-top:20px;'>🎖️ Podio de Honor</h4>", unsafe_allow_html=True)
        render_podium(df_filtered.head(3))

    st.markdown(f"#### 📋 Resultados ({len(df_filtered)} experiencias encontradas)")

    if df_filtered.empty:
        st.info("No se encontraron experiencias con los filtros seleccionados. ¡Prueba ajustando el puntaje mínimo o la categoría!")
    else:
        if view_mode == "Tarjetas VIP":
            for idx, row in df_filtered.iterrows():
                render_experience_card(row.to_dict(), rank=idx + 1)
        else:
            display_cols = ["nombre", "puntaje", "categoria", "fecha", "direccion", "razon_especial", "compania", "rango_costo", "volveria", "comentarios"]
            st.dataframe(
                df_filtered[display_cols].rename(columns={
                    "nombre": "Nombre",
                    "puntaje": "Puntuación (1-10)",
                    "categoria": "Categoría",
                    "fecha": "Fecha",
                    "direccion": "Dirección",
                    "razon_especial": "Ocasión Especial",
                    "compania": "Compañía",
                    "rango_costo": "Costo",
                    "volveria": "¿Volvería?",
                    "comentarios": "Comentarios",
                }),
                use_container_width=True,
                height=450,
            )


# ==============================================================================
# TAB 2: REGISTRAR EXPERIENCIA (FORM)
# ==============================================================================
with tabs[1]:
    st.markdown("### ➕ Registrar una Nueva Experiencia")
    st.caption("Añade un nuevo lugar, evento o producto. La fecha se coloca automáticamente y puedes modificarla si fue en otro momento.")

    # Create category quick expansion
    with st.expander("✨ ¿Deseas agregar una nueva categoría antes de registrar?", expanded=False):
        c_col1, c_col2 = st.columns([3, 1])
        with c_col1:
            new_cat_quick = st.text_input("Nombre de la nueva categoría / hoja en Excel:", placeholder="Ej: Cafeterías de Especialidad, Series & Películas, Hoteles...")
        with c_col2:
            st.markdown("<div style='height:28px;'></div>", unsafe_allow_html=True)
            if st.button("➕ Crear Categoría", key="btn_quick_create_cat"):
                if new_cat_quick.strip():
                    if add_category(DEFAULT_DB_PATH, new_cat_quick):
                        st.success(f"¡Categoría '{new_cat_quick}' creada exitosamente!")
                        st.rerun()
                    else:
                        st.error("No se pudo crear. Verifica que no exista ya o que el nombre sea válido.")

    categories = get_categories(DEFAULT_DB_PATH)

    with st.form("form_nueva_experiencia", clear_on_submit=True):
        st.markdown("##### 1. Datos Principales")
        c1, c2 = st.columns([2, 1])
        with c1:
            nombre_input = st.text_input("Nombre del lugar, objeto o experiencia *", placeholder="Ej: Restaurante Astrid y Gastón, Concierto Coldplay, Audífonos Sony...")
        with c2:
            cat_selected = st.selectbox("Categoría / Hoja de Excel *", categories)

        st.markdown("##### 2. Calificación & Fecha")
        c3, c4 = st.columns([2, 1])
        with c3:
            puntaje_input = st.slider(
                "Puntaje del 1 al 10 ⭐",
                min_value=1.0,
                max_value=10.0,
                value=9.0,
                step=0.1,
                help="10 = Obra maestra / Insuperable, 8-9 = Excelente, 6-7 = Bueno, < 5 = No recomendado",
            )
            # Dynamic semantic feedback
            if puntaje_input >= 9.5:
                st.caption("⭐⭐⭐⭐⭐ **¡10/10 Insuperable!** Una experiencia legendaria.")
            elif puntaje_input >= 8.5:
                st.caption("⭐⭐⭐⭐☆ **¡Excelente!** Muy recomendado, para repetir.")
            elif puntaje_input >= 7.0:
                st.caption("⭐⭐⭐☆☆ **Notable / Bueno.** Cumplió bien las expectativas.")
            elif puntaje_input >= 5.0:
                st.caption("⭐⭐☆☆☆ **Regular.** Detalles a mejorar.")
            else:
                st.caption("⭐☆☆☆☆ **Malo.** No lo recomendamos.")

        with c4:
            # Auto web date defaults to today, editable
            fecha_input = st.date_input(
                "Fecha del Evento (Automática) 📅",
                value=date.today(),
                help="Por defecto se asigna la fecha actual. Puedes elegir cualquier fecha pasada o futura.",
            )

        st.markdown("##### 3. Detalles de Contexto & Motivo")
        c5, c6 = st.columns([2, 1])
        with c5:
            direccion_input = st.text_input("Dirección o Ubicación (Opcional) 📍", placeholder="Ej: Av. Paz Soldán 290, San Isidro / Miraflores / Online")
        with c6:
            razones_comunes = [
                "Casual / Salida cotidiana",
                "Aniversario",
                "Cumpleaños",
                "Cita Romántica",
                "Celebración de Logro",
                "Viaje / Vacaciones",
                "Salida con Amigos",
                "Reunión Familiar",
                "Trabajo / Negocios",
                "Antojo Especial",
                "Otra razón...",
            ]
            razon_choice = st.selectbox("Razón Especial del Evento ✨", razones_comunes)
            razon_custom = st.text_input(
                "Razón personalizada (si elegiste 'Otra razón...'):",
                placeholder="Ej: Primera cita, Despedida, Graduación...",
            )
            razon_final = razon_custom.strip() if (razon_choice == "Otra razón..." and razon_custom.strip()) else ("Especial" if razon_choice == "Otra razón..." else razon_choice)

        st.markdown("##### 4. Experiencia & Opinión Senior UX")
        c7, c8, c9 = st.columns([1, 1, 1])
        with c7:
            compania_input = st.selectbox("¿Con quién fuiste? 👥", ["En Pareja", "Con Amigos", "En Familia", "Solo", "Compañeros de Trabajo"])
        with c8:
            costo_input = st.select_slider("Rango de Costo 💵", options=["$", "$$", "$$$", "$$$$"], value="$$")
        with c9:
            volveria_input = st.radio("¿Volverías? 🔄", ["¡Sin duda!", "Tal vez", "No volvería"], horizontal=True)

        comentarios_input = st.text_area(
            "Comentarios y Reseña de la Experiencia ✍️",
            placeholder="¿Qué platos o momentos destacaron? ¿Cómo fue el ambiente y la atención? ¿Qué consejos darías a quien vaya?",
            height=100,
        )

        etiquetas_input = st.text_input(
            "Etiquetas / Tags (separadas por comas) 🏷️",
            placeholder="Ej: Terraza, Coctelería de autor, Vista al mar, Música en vivo",
        )

        st.markdown("<div style='height: 10px;'></div>", unsafe_allow_html=True)
        submitted = st.form_submit_button("💾 Guardar Experiencia en Excel", use_container_width=True)

        if submitted:
            if not nombre_input.strip():
                st.error("Por favor ingresa al menos el Nombre del lugar, objeto o experiencia.")
            else:
                record = {
                    "nombre": nombre_input,
                    "puntaje": puntaje_input,
                    "fecha": fecha_input.strftime("%Y-%m-%d"),
                    "direccion": direccion_input,
                    "razon_especial": razon_final,
                    "comentarios": comentarios_input,
                    "compania": compania_input,
                    "rango_costo": costo_input,
                    "volveria": volveria_input,
                    "etiquetas": etiquetas_input,
                    "foto": "",
                }
                new_id = add_experience(DEFAULT_DB_PATH, cat_selected, record)
                st.balloons()
                st.success(f"¡Experiencia '{nombre_input}' guardada exitosamente en la hoja '{cat_selected}' con ID {new_id}!")


# ==============================================================================
# TAB 3: ANALYTICS & GRÁFICOS SENIOR
# ==============================================================================
with tabs[2]:
    st.markdown("### 📊 Tablero de Inteligencia & Gráficos")
    st.caption("Descubre tendencias de cómo pasaste tu tiempo, cuáles son las mejores zonas y el volumen mensual de tus experiencias.")

    if all_data.empty:
        st.info("Aún no hay suficientes datos para graficar. ¡Registra tus primeras experiencias!")
    else:
        # Prep Data for time series
        df_analytics = all_data.copy()
        df_analytics["fecha_dt"] = pd.to_datetime(df_analytics["fecha"], errors="coerce")
        df_analytics["mes_año"] = df_analytics["fecha_dt"].dt.strftime("%Y-%m")
        df_analytics["mes_nombre"] = df_analytics["fecha_dt"].dt.strftime("%B %Y")

        g_col1, g_col2 = st.columns([1.3, 1])

        # Graph 1: Cantidad de Eventos al Mes (Monthly Evolution)
        with g_col1:
            st.markdown("#### 📈 Cantidad de Eventos y Experiencias al Mes")
            monthly_counts = (
                df_analytics.dropna(subset=["mes_año"])
                .groupby(["mes_año", "categoria"])
                .size()
                .reset_index(name="cantidad")
                .sort_values(by="mes_año")
            )

            if not monthly_counts.empty:
                fig_monthly = px.bar(
                    monthly_counts,
                    x="mes_año",
                    y="cantidad",
                    color="categoria",
                    title="Frecuencia Mensual de Salidas por Categoría",
                    labels={"mes_año": "Mes", "cantidad": "Número de Salidas / Experiencias", "categoria": "Categoría"},
                    color_discrete_sequence=["#F59E0B", "#38BDF8", "#EC4899", "#10B981", "#A855F7"],
                    barmode="stack",
                )
                fig_monthly.update_layout(
                    template="plotly_dark",
                    plot_bgcolor="rgba(15,23,42,0.8)",
                    paper_bgcolor="rgba(15,23,42,0)",
                    font_family="Plus Jakarta Sans",
                    margin=dict(l=20, r=20, t=40, b=20),
                )
                st.plotly_chart(fig_monthly, use_container_width=True)
            else:
                st.info("No hay fechas válidas registradas para armar la línea temporal.")

        # Graph 2: Donut of Razones Especiales
        with g_col2:
            st.markdown("#### ✨ Distribución por Razón Especial")
            reason_counts = df_analytics["razon_especial"].value_counts().reset_index()
            reason_counts.columns = ["razon", "cantidad"]

            fig_reasons = px.pie(
                reason_counts,
                names="razon",
                values="cantidad",
                hole=0.55,
                color_discrete_sequence=px.colors.sequential.Sunsetdark,
            )
            fig_reasons.update_layout(
                template="plotly_dark",
                plot_bgcolor="rgba(15,23,42,0.8)",
                paper_bgcolor="rgba(15,23,42,0)",
                font_family="Plus Jakarta Sans",
                margin=dict(l=10, r=10, t=20, b=10),
            )
            st.plotly_chart(fig_reasons, use_container_width=True)

        st.markdown("---")

        g_col3, g_col4 = st.columns([1, 1.2])

        # Graph 3: Ranking por Dirección / Zonas (Top Spots)
        with g_col3:
            st.markdown("#### 📍 Ranking por Ubicación / Zonas")
            st.caption("Lugares o distritos donde mejor la pasaron (promedio de puntaje y cantidad).")

            # Extract location keywords (e.g. San Isidro, Miraflores, Barranco, Arequipa, etc.)
            locations_df = df_analytics[df_analytics["direccion"].str.strip() != ""]
            if not locations_df.empty:
                loc_agg = (
                    locations_df.groupby("direccion")
                    .agg(promedio_puntaje=("puntaje", "mean"), total=("id", "count"))
                    .reset_index()
                    .sort_values(by=["promedio_puntaje", "total"], ascending=[False, False])
                    .head(8)
                )

                fig_loc = px.bar(
                    loc_agg,
                    x="promedio_puntaje",
                    y="direccion",
                    orientation="h",
                    color="promedio_puntaje",
                    color_continuous_scale="Viridis",
                    labels={"promedio_puntaje": "Puntuación Promedio", "direccion": "Ubicación / Dirección"},
                )
                fig_loc.update_layout(
                    template="plotly_dark",
                    plot_bgcolor="rgba(15,23,42,0.8)",
                    paper_bgcolor="rgba(15,23,42,0)",
                    font_family="Plus Jakarta Sans",
                    yaxis=dict(autorange="reversed"),
                    margin=dict(l=20, r=20, t=30, b=20),
                )
                st.plotly_chart(fig_loc, use_container_width=True)
            else:
                st.info("Ingresa direcciones en tus registros para ver el ranking geográfico.")

        # Graph 4: Distribución de Calificaciones (Histogram / Density)
        with g_col4:
            st.markdown("#### 🎯 Distribución de Calificaciones (Curva de Exigencia)")
            st.caption("¿Qué tan estrictos somos calificando del 1 al 10?")

            fig_hist = px.histogram(
                df_analytics,
                x="puntaje",
                nbins=18,
                color="categoria",
                marginal="box",
                labels={"puntaje": "Puntaje Calificado"},
                color_discrete_sequence=["#F59E0B", "#38BDF8", "#EC4899", "#10B981"],
            )
            fig_hist.update_layout(
                template="plotly_dark",
                plot_bgcolor="rgba(15,23,42,0.8)",
                paper_bgcolor="rgba(15,23,42,0)",
                font_family="Plus Jakarta Sans",
                margin=dict(l=20, r=20, t=30, b=20),
            )
            st.plotly_chart(fig_hist, use_container_width=True)

        st.markdown("---")

        # Senior UX Insights: Cost vs Quality & Company analysis
        g_col5, g_col6 = st.columns([1, 1])
        with g_col5:
            st.markdown("#### 👥 ¿Con quién disfrutamos más? (Compañía vs Calificación)")
            company_agg = (
                df_analytics.groupby("compania")
                .agg(promedio=("puntaje", "mean"), cantidad=("id", "count"))
                .reset_index()
            )
            fig_comp = px.bar(
                company_agg,
                x="compania",
                y="promedio",
                color="promedio",
                color_continuous_scale="Plasma",
                labels={"compania": "Compañía", "promedio": "Calificación Media"},
            )
            fig_comp.update_layout(
                template="plotly_dark",
                plot_bgcolor="rgba(15,23,42,0.8)",
                paper_bgcolor="rgba(15,23,42,0)",
                font_family="Plus Jakarta Sans",
                yaxis_range=[5, 10],
                margin=dict(l=20, r=20, t=30, b=20),
            )
            st.plotly_chart(fig_comp, use_container_width=True)

        with g_col6:
            st.markdown("#### 💵 Relación Costo vs Calidad")
            fig_cost = px.scatter(
                df_analytics,
                x="rango_costo",
                y="puntaje",
                color="categoria",
                size=[14] * len(df_analytics),
                hover_data=["nombre", "fecha", "razon_especial"],
                labels={"rango_costo": "Rango de Precio", "puntaje": "Puntaje (1-10)"},
                category_orders={"rango_costo": ["$", "$$", "$$$", "$$$$"]},
            )
            fig_cost.update_layout(
                template="plotly_dark",
                plot_bgcolor="rgba(15,23,42,0.8)",
                paper_bgcolor="rgba(15,23,42,0)",
                font_family="Plus Jakarta Sans",
                margin=dict(l=20, r=20, t=30, b=20),
            )
            st.plotly_chart(fig_cost, use_container_width=True)


# ==============================================================================
# TAB 4: RECAP MENSUAL & ANUAL ("COOKUP WRAPPED")
# ==============================================================================
with tabs[3]:
    st.markdown("### ✨ CookUp Wrapped • Tu Recap de Experiencias")
    st.caption("Revive cómo la pasaron en el mes o haz un balance retrospectivo de fin de año con momentos dorados y medallas.")

    recap_type = st.radio("Selecciona el tipo de Recap:", ["📅 Recap Mensual", "🎆 Recap Anual (Fin de Año)"], horizontal=True)

    df_recap = all_data.copy()
    df_recap["fecha_dt"] = pd.to_datetime(df_recap["fecha"], errors="coerce")

    if recap_type == "📅 Recap Mensual":
        # Extract available year-month options
        df_recap["año_mes"] = df_recap["fecha_dt"].dt.strftime("%Y-%m")
        available_months = sorted(list(df_recap["año_mes"].dropna().unique()), reverse=True)

        if not available_months:
            st.info("No hay fechas registradas para generar el recap mensual.")
        else:
            sel_month = st.selectbox("Selecciona el Mes a Revivir:", available_months)
            sub_df = df_recap[df_recap["año_mes"] == sel_month].sort_values(by="puntaje", ascending=False).reset_index(drop=True)

            if sub_df.empty:
                st.warning(f"No hay registros en {sel_month}.")
            else:
                top_m_exp = sub_df.iloc[0]
                total_m_exp = len(sub_df)
                avg_m_score = sub_df["puntaje"].mean()
                top_m_reason = sub_df["razon_especial"].value_counts().index[0]

                # Hero Card Spotify Wrapped Style
                st.markdown(
                    f"""
                    <div class="recap-hero">
                        <div style="font-size:0.85rem; font-weight:700; color:#38BDF8; letter-spacing:0.1em; text-transform:uppercase;">
                            RECAP DEL MES • {sel_month}
                        </div>
                        <div class="recap-stat-highlight" style="margin: 12px 0;">
                            {total_m_exp} Experiencias Inolvidables
                        </div>
                        <div style="font-size:1.15rem; color:#E2E8F0; line-height:1.6;">
                            En este mes tu promedio de disfrute fue de <strong>⭐ {avg_m_score:.2f} / 10</strong>.<br>
                            El motivo estrella de tus salidas fue: <strong>✨ {top_m_reason}</strong>.
                        </div>
                    </div>
                    """,
                    unsafe_allow_html=True,
                )

                st.markdown("#### 👑 El Rey Indiscutible del Mes")
                render_experience_card(top_m_exp.to_dict(), rank=1)

                st.markdown("#### 🌟 Top Experiencias de este Mes")
                for idx, row in sub_df.iloc[1:4].iterrows():
                    render_experience_card(row.to_dict(), rank=idx + 1)

    else:
        # Annual Recap
        df_recap["año"] = df_recap["fecha_dt"].dt.strftime("%Y")
        available_years = sorted(list(df_recap["año"].dropna().unique()), reverse=True)

        if not available_years:
            st.info("No hay registros anuales.")
        else:
            sel_year = st.selectbox("Selecciona el Año a Conmemorar:", available_years)
            sub_year = df_recap[df_recap["año"] == sel_year].sort_values(by="puntaje", ascending=False).reset_index(drop=True)

            if sub_year.empty:
                st.warning(f"No hay registros para {sel_year}.")
            else:
                top_y_exp = sub_year.iloc[0]
                total_y_exp = len(sub_year)
                avg_y_score = sub_year["puntaje"].mean()
                cats_explored = sub_year["categoria"].nunique()

                st.markdown(
                    f"""
                    <div class="recap-hero" style="background: radial-gradient(circle at 75% 25%, #7C3AED 0%, #312E81 50%, #0F172A 100%);">
                        <div style="font-size:0.9rem; font-weight:800; color:#F59E0B; letter-spacing:0.1em; text-transform:uppercase;">
                            🎆 RECAP ANUAL • AÑO {sel_year}
                        </div>
                        <div class="recap-stat-highlight" style="margin: 12px 0; background: linear-gradient(135deg, #F59E0B 0%, #F472B6 50%, #60A5FA 100%); -webkit-background-clip: text; -webkit-text-fill-color: transparent;">
                            {total_y_exp} Momentos Registrados
                        </div>
                        <div style="font-size:1.15rem; color:#E2E8F0; line-height:1.6;">
                            Exploraste <strong>{cats_explored} categorías distintas</strong> con una calificación media de <strong>⭐ {avg_y_score:.2f} / 10</strong>.<br>
                            ¡Un año lleno de anécdotas, sabores y recuerdos increíbles!
                        </div>
                    </div>
                    """,
                    unsafe_allow_html=True,
                )

                # Badges / Medals
                st.markdown("#### 🏅 Medallas de Honor Desbloqueadas en el Año")
                b_cols = st.columns(3)
                with b_cols[0]:
                    st.markdown(
                        """
                        <div class="metric-card" style="text-align:center;">
                            <div style="font-size:2.5rem;">🍽️ 🥇</div>
                            <div style="font-weight:700; color:#F59E0B; margin-top:6px;">Maestro Gourmet</div>
                            <div style="font-size:0.8rem; color:#94A3B8;">Por explorar los mejores restaurantes y cevicherías</div>
                        </div>
                        """,
                        unsafe_allow_html=True,
                    )
                with b_cols[1]:
                    st.markdown(
                        """
                        <div class="metric-card" style="text-align:center;">
                            <div style="font-size:2.5rem;">💖 🥂</div>
                            <div style="font-weight:700; color:#F472B6; margin-top:6px;">Romance 10/10</div>
                            <div style="font-size:0.8rem; color:#94A3B8;">Por celebrar aniversarios y fechas especiales con estilo</div>
                        </div>
                        """,
                        unsafe_allow_html=True,
                    )
                with b_cols[2]:
                    st.markdown(
                        """
                        <div class="metric-card" style="text-align:center;">
                            <div style="font-size:2.5rem;">🧭 ⛰️</div>
                            <div style="font-weight:700; color:#38BDF8; margin-top:6px;">Espíritu Aventurero</div>
                            <div style="font-size:0.8rem; color:#94A3B8;">Por no dejar de descubrir nuevos lugares y paisajes</div>
                        </div>
                        """,
                        unsafe_allow_html=True,
                    )

                st.markdown("<div style='height:20px;'></div>", unsafe_allow_html=True)
                st.markdown("#### 🏆 El Top 5 Absoluto del Año")
                for idx, row in sub_year.head(5).iterrows():
                    render_experience_card(row.to_dict(), rank=idx + 1)


# ==============================================================================
# TAB 5: GESTIÓN DE BASE DE DATOS & EXCEL
# ==============================================================================
with tabs[4]:
    st.markdown("### ⚙️ Gestión de Base de Datos y Categorías")
    st.caption("Administra las hojas de tu Excel, sincroniza con bots externos y gestiona tus respaldos.")

    db_col1, db_col2 = st.columns([1.2, 1])

    with db_col1:
        st.markdown("#### 📑 Hojas / Categorías Activas")
        current_cats = get_categories(DEFAULT_DB_PATH)

        for cat in current_cats:
            cat_df = load_category_data(DEFAULT_DB_PATH, cat)
            with st.container():
                c_a, c_b, c_c = st.columns([3, 1, 1])
                with c_a:
                    st.markdown(f"**🏷️ {cat}** (`{len(cat_df)} registros`)")
                with c_b:
                    st.caption(f"Promedio: ⭐ {cat_df['puntaje'].mean():.1f}" if not cat_df.empty else "Sin datos")
                with c_c:
                    if len(current_cats) > 1:
                        if st.button("🗑️ Eliminar", key=f"del_cat_{cat}"):
                            if delete_category(DEFAULT_DB_PATH, cat):
                                st.warning(f"Categoría '{cat}' eliminada.")
                                st.rerun()

        st.markdown("---")
        st.markdown("#### ✏️ Renombrar Categoría / Hoja")
        r_col1, r_col2 = st.columns(2)
        with r_col1:
            cat_to_rename = st.selectbox("Categoría a renombrar:", current_cats, key="sel_rename_cat")
        with r_col2:
            renamed_cat_val = st.text_input("Nuevo nombre:", placeholder="Ej: Gastronomía VIP", key="inp_rename_cat")
        if st.button("Renombrar Categoría", key="btn_rename_cat_tab5"):
            if rename_category(DEFAULT_DB_PATH, cat_to_rename, renamed_cat_val):
                st.success(f"Categoría renombrada a '{renamed_cat_val}'.")
                st.rerun()
            else:
                st.error("No se pudo renombrar. Verifica que el nombre sea válido y no exista ya.")

        st.markdown("---")
        st.markdown("#### ➕ Añadir Nueva Categoría / Hoja")
        new_cat_name = st.text_input("Nombre de la nueva categoría:", placeholder="Ej: Bares & Coctelería, Cafeterías, Hoteles...")
        if st.button("Crear Hoja en Excel", key="btn_create_cat_tab5"):
            if new_cat_name.strip():
                if add_category(DEFAULT_DB_PATH, new_cat_name):
                    st.success(f"Categoría '{new_cat_name}' creada con éxito.")
                    st.rerun()
                else:
                    st.error("Error al crear. Verifica que no exista ya o que no contenga caracteres inválidos.")

    with db_col2:
        st.markdown("#### 📥 Respaldar o Importar Base de Datos")
        st.caption("Puedes descargar tu Excel en cualquier momento para editarlo en tu computadora o pasárselo a tu bot.")

        st.download_button(
            label="⬇️ Descargar Archivo Excel Actual (.xlsx)",
            data=export_database_bytes(DEFAULT_DB_PATH),
            file_name=f"CookUp_Database_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx",
            mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            use_container_width=True,
        )

        st.markdown("<div style='height:15px;'></div>", unsafe_allow_html=True)
        st.markdown("##### 📤 Subir un Archivo Excel Externo")
        st.caption("Sube tu archivo de Excel cuando lo tengas listo. Cada hoja será reconocida automáticamente como una categoría.")
        uploaded_excel = st.file_uploader("Arrastra tu archivo .xlsx aquí:", type=["xlsx", "xls"])
        if uploaded_excel is not None:
            if st.button("Reemplazar Base de Datos con este Archivo", type="primary"):
                success, msg = import_database(DEFAULT_DB_PATH, uploaded_excel.getvalue())
                if success:
                    st.success(msg)
                    st.rerun()
                else:
                    st.error(msg)
