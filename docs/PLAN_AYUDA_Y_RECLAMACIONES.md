# DORULET — Nota de Planificación: Centro de Ayuda y Libro de Reclamaciones Virtual (Perú)

> Guardado como hoja de ruta para implementar antes de abrir la Beta Cerrada / lanzamiento público.

## 1. Capacidad Estimada en Azure Free Tier Actual (\$0/mes)
- **Azure Static Web Apps (Free):** 100 GB/mes de transferencia (~500+ usuarios).
- **Azure Container Apps (Consumption Free Grant):** 180,000 vCPU-seg + 2M requests/mes (compartido con `rg-luchador-rrhh`, ~80–120 usuarios).
- **Azure SQL Serverless Always Free (cuello de botella real):**
  - 32 GB de almacenamiento (~200,000 fotos comprimidas).
  - **100,000 vCore-seg/mes** (~55 horas de BD encendida/mes con auto-pause de 60 min).
  - **Zona segura Beta Cerrada:** **15–25 personas** activas (techo ~35–40 si no dispersan accesos durante todo el día).
  - Verificar en Azure Portal que `sqldb-cookup-prod-centralus-001` tenga activo **"Auto-pause database until next month"** al alcanzar el límite gratuito.

---

## 2. Puntos de Acceso en la UI
1. **Perfil (`ProfileSheet`) y Ajustes (`SettingsView`):** bloque **"Ayuda y Soporte"** con dos accesos:
   - **"Enviar sugerencia o reportar un error"** (`MessageSquarePlus`).
   - **"Libro de Reclamaciones"** (`BookOpen` + insignia discreta de Libro de Reclamaciones Virtual).
2. **Acceso público sin iniciar sesión (requisito legal Indecopi):** enlace discreto **"Libro de Reclamaciones"** en el pie de `AuthScreen.tsx` junto a *Política de Privacidad*.

---

## 3. Formulario 1: Feedback Interno (Sugerencias y Errores)
- Pills seleccionables: `Idea / Sugerencia`, `Reportar error`, `Problema con mi cuenta` (`soundEngine.playChipTick()`).
- Textarea obligatorio con contador.
- Adjuntos opcionales: hasta 3 archivos (`JPG`, `PNG`, `WEBP`, `PDF`, máx. `5 MB` c/u) con miniaturas y botón `×`.
- Metadatos invisibles automáticos: `user_id`, correo, nombre, fecha/hora `America/Lima`, `userAgent`, ruta actual y versión de la app.
- Confirmación con check animado + `soundEngine.playSaveRecuerdo()`.

---

## 4. Formulario 2: Libro de Reclamaciones Virtual (Indecopi — D.S. 011-2011-PCM)
- **Encabezado del Proveedor:** `VITE_PROVIDER_NAME`, `VITE_PROVIDER_RUC`, `VITE_PROVIDER_ADDRESS` (con placeholders claros mientras esté en beta).
- **Datos del Consumidor** (prellenados si está logueado): Nombre completo, Documento (`DNI`/`CE`/`Pasaporte`), Domicilio, Teléfono, Correo electrónico (obligatorio) + checkbox *"Soy menor de edad"* (despliega Nombre y Documento del apoderado).
- **Bien / Servicio:** `Servicio` (Dorulet App / Suscripción) o `Producto` (Carta Astral impresa), monto en `S/` (opcional) y descripción breve.
- **Detalle:** Selector **Reclamo** vs **Queja** (con explicación clara), Detalle de lo ocurrido, Pedido del consumidor y hasta 3 adjuntos opcionales.
- **Plazo y Constancia:** Nota visible de **15 días hábiles**, código correlativo único (`DOR-2027-0001`), fecha/hora `America/Lima`, `due_date` (+15 días hábiles saltando fines de semana) y pantalla de constancia con botón **"Descargar / Imprimir constancia"**.

---

## 5. Arquitectura Backend (\$0 Extra en Beta)
- **2 tablas separadas en Azure SQL:** `feedback_tickets` y `complaints_book` (inmutable: sin `DELETE` ni `PUT` físico).
- **Adjuntos híbridos:** Si `AZURE_STORAGE_CONNECTION_STRING` está configurada, sube a Azure Blob Storage privado; en Beta sin Blob, comprime imágenes con `imageCompress.ts` y almacena adjuntos validados (`<= 5 MB`) en tabla `support_attachments` con descarga admin.
- **Correos y alertas:** `backend/support_mailer.py` vía HTTP ligero compatible con **Resend (`RESEND_API_KEY`)** / **Brevo (`BREVO_API_KEY`)** + `ADMIN_SUPPORT_EMAIL` + webhook instantáneo opcional `SUPPORT_WEBHOOK_URL` (Discord o Telegram).
- **Micro-interacciones:** Swipe-down + `X`, `shake` + `playSoftError()` en validación, botón deshabilitado durante envío y contraste AA en Light & Dark Mode.
