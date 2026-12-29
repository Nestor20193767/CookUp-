import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

export type AppLang = 'es' | 'en';

const LANG_STORAGE_KEY = 'dorulet_lang';

export function getSavedLang(): AppLang {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'es') return saved;
    const nav = (navigator.language || 'es').toLowerCase();
    return nav.startsWith('en') ? 'en' : 'es';
  } catch {
    return 'es';
  }
}

const DICT: Record<AppLang, Record<string, string>> = {
  es: {
    // Navigation
    nav_ranking: 'Álbum',
    nav_map: 'Mapa',
    nav_wrapped: 'Wrapped',
    nav_settings: 'Ajustes',
    nav_new: 'Nuevo recuerdo',
    // Auth
    auth_tagline: 'Donde viven los recuerdos que querrás repetir.',
    auth_login: 'Iniciar sesión',
    auth_register: 'Crear cuenta',
    auth_name: 'Nombre visible',
    auth_name_ph: 'Ej: Camila, Mateo...',
    auth_email: 'Correo electrónico',
    auth_email_ph: 'tu@correo.com',
    auth_password: 'Contraseña',
    auth_pass_ph: 'Mínimo 6 caracteres',
    auth_terms_prefix: 'Acepto la ',
    auth_terms_link: 'Política de Privacidad y Términos',
    auth_enter: 'Entrar a mi Álbum',
    auth_create: 'Crear mi cuenta',
    auth_loading_login: 'Ingresando...',
    auth_loading_register: 'Creando cuenta...',
    auth_privacy_title: 'Privacidad y Portabilidad de Datos',
    auth_privacy_close: 'Entendido',
    // Album / Ranking
    album_title: 'Álbum de Recuerdos',
    album_search_ph: 'Buscar lugar, zona, etiqueta o recuerdo...',
    album_filters: 'Filtros',
    album_only_dorus: 'Solo Dorus',
    album_all: 'Todas',
    album_list: 'Lista',
    album_grid: 'Grilla',
    album_calendar: 'Calendario',
    album_next_dest: 'Próximos Destinos',
    album_compass: 'Brújula',
    album_sync: 'Sincronía',
    album_empty_title: '¡Estrenemos Dorulet!',
    album_empty_cta: 'Guardar primer recuerdo',
    // Settings & Profile
    settings_title: 'Ajustes',
    settings_lang_title: 'Idioma / Language',
    settings_lang_sub: 'Cambia el idioma de la interfaz cuando quieras',
    settings_currency_title: 'Moneda predeterminada',
    settings_currency_sub: 'Se usa como predeterminada al anotar montos en este espacio',
    settings_feedback_title: 'Feedback del Beta',
    settings_feedback_sub: 'Cuéntanos ideas, detalles o reporta cualquier fallo',
    settings_feedback_btn: 'Enviar sugerencia o reportar error',
    profile_title: 'Mi Perfil',
    profile_export: 'Exportar mis datos (JSON)',
    profile_logout: 'Cerrar sesión',
    // Feedback Modal
    fb_title: 'Feedback & Soporte',
    fb_sub: 'Tu opinión nos ayuda a pulir Dorulet para todo el mundo',
    fb_cat_idea: 'Idea / Sugerencia',
    fb_cat_bug: 'Reportar error',
    fb_cat_account: 'Cuenta / Acceso',
    fb_msg_ph: 'Cuéntanos qué pasó o qué te gustaría ver en Dorulet...',
    fb_screenshot: 'Adjuntar captura (opcional)',
    fb_send: 'Enviar mensaje',
    fb_sending: 'Enviando...',
    fb_success_title: '¡Gracias por ayudarnos!',
    fb_success_sub: 'Recibimos tu mensaje y lo revisaremos muy pronto.',
    fb_close: 'Volver a la app',
  },
  en: {
    // Navigation
    nav_ranking: 'Album',
    nav_map: 'Map',
    nav_wrapped: 'Wrapped',
    nav_settings: 'Settings',
    nav_new: 'New memory',
    // Auth
    auth_tagline: 'Where the memories worth repeating live.',
    auth_login: 'Sign in',
    auth_register: 'Create account',
    auth_name: 'Display name',
    auth_name_ph: 'e.g. Alex, Sofia...',
    auth_email: 'Email address',
    auth_email_ph: 'you@email.com',
    auth_password: 'Password',
    auth_pass_ph: 'At least 6 characters',
    auth_terms_prefix: 'I accept the ',
    auth_terms_link: 'Privacy Policy & Terms',
    auth_enter: 'Open my Album',
    auth_create: 'Create my account',
    auth_loading_login: 'Signing in...',
    auth_loading_register: 'Creating account...',
    auth_privacy_title: 'Privacy & Data Portability',
    auth_privacy_close: 'Got it',
    // Album / Ranking
    album_title: 'Memory Album',
    album_search_ph: 'Search place, area, tag, or memory...',
    album_filters: 'Filters',
    album_only_dorus: 'Dorus only',
    album_all: 'All',
    album_list: 'List',
    album_grid: 'Grid',
    album_calendar: 'Calendar',
    album_next_dest: 'Next Destinations',
    album_compass: 'Compass',
    album_sync: 'Sync',
    album_empty_title: 'Welcome to Dorulet!',
    album_empty_cta: 'Save first memory',
    // Settings & Profile
    settings_title: 'Settings',
    settings_lang_title: 'Language / Idioma',
    settings_lang_sub: 'Switch the app language anytime',
    settings_currency_title: 'Default currency',
    settings_currency_sub: 'Preselected when logging expenses in this space',
    settings_feedback_title: 'Beta Feedback',
    settings_feedback_sub: 'Share ideas or report any issue directly to our team',
    settings_feedback_btn: 'Send suggestion or report a bug',
    profile_title: 'My Profile',
    profile_export: 'Export my data (JSON)',
    profile_logout: 'Sign out',
    // Feedback Modal
    fb_title: 'Feedback & Support',
    fb_sub: 'Your feedback helps us polish Dorulet globally',
    fb_cat_idea: 'Idea / Feature',
    fb_cat_bug: 'Report a bug',
    fb_cat_account: 'Account / Access',
    fb_msg_ph: 'Tell us what happened or what you would love to see in Dorulet...',
    fb_screenshot: 'Attach screenshot (optional)',
    fb_send: 'Send feedback',
    fb_sending: 'Sending...',
    fb_success_title: 'Thank you!',
    fb_success_sub: 'We received your message and will review it soon.',
    fb_close: 'Back to app',
  },
};

interface I18nContextValue {
  lang: AppLang;
  setLang: (next: AppLang) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'es',
  setLang: () => {},
  t: (k) => DICT.es[k] || k,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLang>(() => getSavedLang());

  const setLang = useCallback((next: AppLang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
      document.documentElement.lang = next;
    } catch {
      // ignore
    }
  }, []);

  const t = useCallback(
    (key: string) => DICT[lang][key] ?? DICT.es[key] ?? key,
    [lang]
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
