import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BookOpen,
  Check,
  Cloud,
  Coins,
  Download,
  Edit2,
  FileSpreadsheet,
  Globe,
  Lock,
  MessageSquarePlus,
  Monitor,
  Moon,
  Orbit,
  Plus,
  Send,
  Settings,
  Sun,
  Tag,
  Trash2,
  Upload,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api, savePin } from '../api';
import type { Category, CurrencyCode, HealthInfo, PushDeviceInfo, UserProfile } from '../types';
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushCapability,
  type PushCapability,
} from '../utils/push';
import { useI18n } from '../utils/i18n';
import { CURRENCIES } from '../utils/locale';
import { soundEngine } from '../utils/soundEngine';
import type { ThemePreference } from '../utils/theme';
import { AppIcon, CATEGORY_ICON_OPTIONS } from './AppIcon';

export interface NotifyPrefs {
  notify_memories: boolean;
  notify_achievements: boolean;
  notify_wrapped: boolean;
}

interface SettingsViewProps {
  categories: Category[];
  health: HealthInfo | null;
  currency: CurrencyCode;
  notifyPrefs: NotifyPrefs;
  themePref: ThemePreference;
  onChangeTheme: (next: ThemePreference) => void;
  onChangeCurrency: (next: CurrencyCode) => Promise<void>;
  onChangeNotifyPrefs: (patch: Partial<NotifyPrefs>) => Promise<void>;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onLockedOut: () => void;
  user?: UserProfile | null;
  orbitsCount?: number;
  onOpenProfile?: () => void;
  onOpenOrbits?: () => void;
  onOpenFeedback?: () => void;
  onOpenTour?: (track: 'album' | 'orbit') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  categories,
  health,
  currency,
  notifyPrefs,
  themePref,
  onChangeTheme,
  onChangeCurrency,
  onChangeNotifyPrefs,
  onRefresh,
  onNotify,
  onLockedOut,
  user = null,
  orbitsCount = 0,
  onOpenProfile,
  onOpenOrbits,
  onOpenFeedback,
  onOpenTour,
}) => {
  const { lang, setLang, t } = useI18n();
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>(currency);
  const [savingCurrency, setSavingCurrency] = useState(false);
  const [newName, setNewName] = useState('');
  const [newNameShake, setNewNameShake] = useState(0);
  const [newIcon, setNewIcon] = useState('sparkles');
  const [showAllIcons, setShowAllIcons] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editIcon, setEditIcon] = useState('sparkles');
  const [importing, setImporting] = useState(false);

  // Web Push Notifications State
  const [pushCap, setPushCap] = useState<PushCapability | null>(null);
  const [pushDevicesCount, setPushDevicesCount] = useState<number>(0);
  const [pushDevices, setPushDevices] = useState<PushDeviceInfo[]>([]);
  const [pushBusy, setPushBusy] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => soundEngine.isEnabled());

  useEffect(() => {
    setSelectedCurrency(currency);
  }, [currency]);

  useEffect(() => {
    let active = true;
    getPushCapability().then(async (cap) => {
      if (!active) return;
      setPushCap(cap);
      const keyInfo = await api.getPushPublicKey().catch(() => null);
      if (!active || !keyInfo) return;
      setPushDevicesCount(keyInfo.subscribed_count);
      setPushDevices(keyInfo.devices || []);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleTogglePush = async () => {
    setPushBusy(true);
    try {
      if (pushCap?.subscribed) {
        const res = await disablePushNotifications();
        soundEngine.playSwitch(false);
        setPushDevicesCount(res.subscribedCount);
        setPushDevices(res.devices);
        setPushCap(await getPushCapability());
        onNotify('Notificaciones desactivadas en este dispositivo.');
      } else {
        const res = await enablePushNotifications();
        soundEngine.playSwitch(true);
        setPushDevicesCount(res.subscribedCount);
        setPushDevices(res.devices);
        setPushCap(await getPushCapability());
        onNotify('¡Notificaciones activadas! Recibirás avisos de nuevos recuerdos y Dorus.');
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudieron configurar las notificaciones.',
        'error'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleRemovePushDevice = async (dev: PushDeviceInfo) => {
    setPushBusy(true);
    try {
      const res = await api.deletePushDevice(dev.id);
      soundEngine.playChipTick();
      setPushDevicesCount(res.subscribed_count);
      setPushDevices(res.devices || []);
      if (dev.is_current) {
        setPushCap(await getPushCapability());
      }
      onNotify(`Dispositivo "${dev.label}" desconectado.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo desconectar el dispositivo.',
        'error'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendTestPush = async () => {
    setPushBusy(true);
    try {
      const res = await api.testPush();
      if (res.sent > 0) {
        onNotify('¡Notificación de prueba enviada! Debería llegarte en segundos.');
      } else if (res.reason === 'no_subscriptions') {
        onNotify('Activa primero las notificaciones en este dispositivo.', 'error');
      } else {
        onNotify(
          'No se pudo entregar el aviso. Prueba desactivar y volver a activar las notificaciones.',
          'error'
        );
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo enviar la prueba.',
        'error'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      soundEngine.playSoftError();
      setNewNameShake((k) => k + 1);
      return;
    }
    try {
      await api.createCategory(newName.trim(), newIcon);
      setNewName('');
      soundEngine.playChipTick();
      await onRefresh();
      onNotify(`Categoría "${newName.trim()}" creada.`);
    } catch (err) {
      soundEngine.playSoftError();
      onNotify(err instanceof Error ? err.message : 'Error al crear categoría', 'error');
    }
  };

  const handleSaveRename = async (id: number) => {
    if (!editName.trim()) return;
    try {
      await api.updateCategory(id, { name: editName.trim(), icon: editIcon });
      setEditingId(null);
      await onRefresh();
      onNotify('Categoría actualizada.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al renombrar', 'error');
    }
  };

  const handleDelete = async (cat: Category) => {
    if (categories.length <= 1) {
      onNotify('Debe quedar al menos una categoría activa.', 'error');
      return;
    }
    const ok = window.confirm(
      `¿Eliminar "${cat.name}"? También se borrarán sus ${cat.count} recuerdo(s).`
    );
    if (!ok) return;
    try {
      await api.deleteCategory(cat.id);
      await onRefresh();
      onNotify(`Categoría "${cat.name}" eliminada.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al eliminar', 'error');
    }
  };

  const handleExport = async () => {
    try {
      await api.exportExcel();
      onNotify('Archivo Excel (.xlsx) descargado.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al exportar', 'error');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ok = window.confirm(
      'Esto reemplazará las categorías y recuerdos actuales por los del archivo Excel. ¿Continuar?'
    );
    if (!ok) {
      e.target.value = '';
      return;
    }
    setImporting(true);
    try {
      const res = await api.importExcel(file);
      await onRefresh();
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al importar Excel', 'error');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  return (
    <div className="view-stack settings-view-stack">
      <div className="section-heading">
        <div>
          <h2 className="heading-with-icon">
            <Settings size={18} strokeWidth={1.75} className="accent-icon" />
            Ajustes & Álbum
          </h2>
          <p className="muted-sub">Personaliza tu moneda, categorías y respaldo en Excel</p>
        </div>
      </div>

      {/* Account & Órbitas Quick Access Card */}
      {user && (
        <section className="settings-card">
          <h3 className="heading-with-icon">
            <User size={16} strokeWidth={1.75} className="accent-icon" />
            Cuenta y Mis Órbitas
          </h3>
          <p className="muted-sub">
            Sesión iniciada como <strong>{user.display_name}</strong> ({user.email}) ·{' '}
            {orbitsCount} {orbitsCount === 1 ? 'Órbita activa' : 'Órbitas activas'}
          </p>
          <div className="backup-actions mt-12">
            {onOpenProfile && (
              <button
                type="button"
                className="btn-gold"
                onClick={() => {
                  soundEngine.playTap();
                  onOpenProfile();
                }}
              >
                <User size={15} strokeWidth={1.85} /> Mi Perfil y Privacidad
              </button>
            )}
            {onOpenOrbits && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  soundEngine.playTap();
                  onOpenOrbits();
                }}
              >
                <Orbit size={15} strokeWidth={1.85} /> Mis Órbitas
              </button>
            )}
          </div>
        </section>
      )}

      {/* Theme Appearance Preference (Auto follows iOS / Android System) */}
      <section className="settings-card">
        <h3 className="heading-with-icon">
          <Sun size={16} strokeWidth={1.75} className="accent-icon" />
          Apariencia
        </h3>
        <p className="muted-sub">
          Por defecto Dorulet sigue automáticamente el modo claro u oscuro de tu celular.
        </p>

        <div className="segmented-control mt-12">
          <button
            type="button"
            className={themePref === 'system' ? 'active' : ''}
            onClick={() => onChangeTheme('system')}
          >
            <Monitor size={14} strokeWidth={1.75} /> Sistema
          </button>
          <button
            type="button"
            className={themePref === 'light' ? 'active' : ''}
            onClick={() => onChangeTheme('light')}
          >
            <Sun size={14} strokeWidth={1.75} /> Claro
          </button>
          <button
            type="button"
            className={themePref === 'dark' ? 'active' : ''}
            onClick={() => onChangeTheme('dark')}
          >
            <Moon size={14} strokeWidth={1.75} /> Oscuro
          </button>
        </div>
      </section>

      {/* Interface Micro-Sounds Toggle (Web Audio API — zero external MP3s) */}
      <section className="settings-card">
        <div className="status-row">
          <div className="status-icon">
            {soundEnabled ? (
              <Volume2 size={20} strokeWidth={1.75} />
            ) : (
              <VolumeX size={20} strokeWidth={1.75} />
            )}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3>Sonidos de interfaz</h3>
            <p className="muted-sub">
              Efectos suaves al guardar recuerdos y desbloquear Dorus
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={soundEnabled}
            aria-label="Activar o desactivar sonidos de interfaz"
            className={`toggle-switch ${soundEnabled ? 'is-on' : ''}`}
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              soundEngine.setEnabled(next);
              if (next) {
                soundEngine.playSwitch(true);
                onNotify('Sonidos de interfaz activados.');
              } else {
                onNotify('Sonidos de interfaz silenciados.');
              }
            }}
          >
            <span className="toggle-thumb" />
          </button>
        </div>
      </section>

      {/* Push Notifications Card (100% Free Web Push for Android & iOS Home Screen PWA) */}
      <section className="settings-card">
        <div className="status-row">
          <div className="status-icon">
            {pushCap?.subscribed ? (
              <Bell size={20} strokeWidth={1.75} />
            ) : (
              <BellOff size={20} strokeWidth={1.75} />
            )}
          </div>
          <div>
            <h3>Notificaciones de nuevos momentos</h3>
            <p className="muted-sub">
              {pushCap?.subscribed
                ? `Activadas en este celular · ${pushDevicesCount} ${
                    pushDevicesCount === 1 ? 'dispositivo conectado' : 'dispositivos conectados'
                  }`
                : 'Recibe un aviso con foto cuando se guarde un nuevo recuerdo o un Doru.'}
            </p>
          </div>
          {pushCap?.subscribed && <span className="status-pill-ok">Activas</span>}
        </div>

        {pushCap?.needsIosHomeScreen && (
          <p className="push-ios-hint mt-12">
            En iPhone, agrega Dorulet a tu pantalla de inicio (botón Compartir → Agregar a inicio) y ábrela desde ese ícono para recibir notificaciones.
          </p>
        )}

        <div className="push-actions-row mt-12">
          <button
            type="button"
            className={pushCap?.subscribed ? 'btn-ghost btn-sm' : 'btn-gold btn-sm'}
            disabled={pushBusy || (!pushCap?.supported && !pushCap?.needsIosHomeScreen)}
            onClick={handleTogglePush}
          >
            {pushCap?.subscribed ? (
              <>
                <BellOff size={15} strokeWidth={1.75} />{' '}
                {pushBusy ? 'Actualizando...' : 'Desactivar'}
              </>
            ) : (
              <>
                <Bell size={15} strokeWidth={1.75} />{' '}
                {pushBusy ? 'Activando...' : 'Activar notificaciones'}
              </>
            )}
          </button>

          {pushCap?.subscribed && (
            <button
              type="button"
              className="btn-ghost btn-sm"
              disabled={pushBusy}
              onClick={handleSendTestPush}
            >
              <Send size={14} strokeWidth={1.75} /> Probar aviso
            </button>
          )}
        </div>

        {pushDevices.length > 0 && (
          <div className="push-devices-list mt-12">
            {pushDevices.map((dev) => (
              <div key={dev.id} className="push-device-chip">
                <span className="push-device-name">
                  {dev.label}
                  {dev.is_current && <em> · Este</em>}
                </span>
                <button
                  type="button"
                  className="push-device-remove"
                  disabled={pushBusy}
                  onClick={() => handleRemovePushDevice(dev)}
                  aria-label={`Quitar ${dev.label}`}
                  title="Quitar dispositivo"
                >
                  <X size={12} strokeWidth={2} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Granular Notification Preferences (Memories, Achievements, Wrapped) */}
        <div className="push-prefs-list mt-12">
          <div className="push-pref-row">
            <div>
              <strong>Nuevos recuerdos y Dorus</strong>
              <span>Avisos con foto y recuerdos de “Un día como hoy”</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notifyPrefs.notify_memories}
              className={`toggle-switch ${notifyPrefs.notify_memories ? 'is-on' : ''}`}
              onClick={() => {
                const next = !notifyPrefs.notify_memories;
                soundEngine.playSwitch(next);
                onChangeNotifyPrefs({ notify_memories: next });
              }}
            >
              <span className="toggle-thumb" />
            </button>
          </div>

          <div className="push-pref-row">
            <div>
              <strong>Logros desbloqueados</strong>
              <span>Cuando completan una nueva medalla</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notifyPrefs.notify_achievements}
              className={`toggle-switch ${notifyPrefs.notify_achievements ? 'is-on' : ''}`}
              onClick={() => {
                const next = !notifyPrefs.notify_achievements;
                soundEngine.playSwitch(next);
                onChangeNotifyPrefs({ notify_achievements: next });
              }}
            >
              <span className="toggle-thumb" />
            </button>
          </div>

          <div className="push-pref-row">
            <div>
              <strong>Wrapped mensual y anual</strong>
              <span>Aviso automático cuando tu Modo Story está listo</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notifyPrefs.notify_wrapped}
              className={`toggle-switch ${notifyPrefs.notify_wrapped ? 'is-on' : ''}`}
              onClick={() => {
                const next = !notifyPrefs.notify_wrapped;
                soundEngine.playSwitch(next);
                onChangeNotifyPrefs({ notify_wrapped: next });
              }}
            >
              <span className="toggle-thumb" />
            </button>
          </div>
        </div>
      </section>

      {/* Language Preference (ES / EN) */}
      <section className="settings-card">
        <h3 className="heading-with-icon">
          <Globe size={16} strokeWidth={1.75} className="accent-icon" />
          {t('settings_lang_title')}
        </h3>
        <p className="muted-sub">{t('settings_lang_sub')}</p>
        <div className="segmented-control mt-12">
          <button
            type="button"
            className={lang === 'es' ? 'active' : ''}
            onClick={() => {
              soundEngine.playChipTick();
              setLang('es');
              onNotify('Idioma cambiado a Español');
            }}
          >
            Español (ES)
          </button>
          <button
            type="button"
            className={lang === 'en' ? 'active' : ''}
            onClick={() => {
              soundEngine.playChipTick();
              setLang('en');
              onNotify('Language switched to English');
            }}
          >
            English (EN)
          </button>
        </div>
      </section>

      {/* Default Currency Preference (5 Regional Currencies) */}
      <section className="settings-card">
        <h3 className="heading-with-icon">
          <Coins size={16} strokeWidth={1.75} className="accent-icon" />
          {t('settings_currency_title')}
        </h3>
        <p className="muted-sub">{t('settings_currency_sub')}</p>

        <div className="currency-pref-stack mt-12">
          <div className="pill-selector currency-pills-grid" role="radiogroup" aria-label="Currency">
            {CURRENCIES.map((cur) => (
              <button
                key={cur.code}
                type="button"
                className={`select-pill currency-option-pill ${
                  selectedCurrency === cur.code ? 'active' : ''
                }`}
                onClick={() => {
                  soundEngine.playChipTick();
                  setSelectedCurrency(cur.code);
                }}
              >
                <strong>{cur.symbol}</strong>
                <span>{lang === 'en' ? cur.labelEn : cur.labelEs}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn-gold btn-sm mt-8"
            disabled={savingCurrency || selectedCurrency === currency}
            onClick={async () => {
              setSavingCurrency(true);
              try {
                await onChangeCurrency(selectedCurrency);
              } finally {
                setSavingCurrency(false);
              }
            }}
          >
            {savingCurrency
              ? lang === 'en'
                ? 'Saving...'
                : 'Guardando...'
              : lang === 'en'
              ? 'Save currency'
              : 'Guardar moneda'}
          </button>
        </div>
      </section>

      {/* Guided Tutorials Replay Card */}
      {onOpenTour && (
        <section className="settings-card">
          <h3 className="heading-with-icon">
            <BookOpen size={16} strokeWidth={1.75} className="accent-icon" />
            Tutorial y Guía rápida
          </h3>
          <p className="muted-sub">
            Vuelve a ver cómo funcionan los Recuerdos, DORUs, Órbitas y Sincronía en 30 segundos.
          </p>
          <div className="backup-actions mt-12">
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                soundEngine.playTap();
                onOpenTour('album');
              }}
            >
              <BookOpen size={14} strokeWidth={1.85} /> Tutorial de Mi Álbum
            </button>
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                soundEngine.playTap();
                onOpenTour('orbit');
              }}
            >
              <Orbit size={14} strokeWidth={1.85} /> Tutorial de Órbitas
            </button>
          </div>
        </section>
      )}

      {/* Beta Feedback & Bug Report Card */}
      {onOpenFeedback && (
        <section className="settings-card">
          <h3 className="heading-with-icon">
            <MessageSquarePlus size={16} strokeWidth={1.75} className="accent-icon" />
            {t('settings_feedback_title')}
          </h3>
          <p className="muted-sub">{t('settings_feedback_sub')}</p>
          <button
            type="button"
            className="btn-gold btn-sm mt-12"
            onClick={() => {
              soundEngine.playTap();
              onOpenFeedback();
            }}
          >
            <MessageSquarePlus size={15} strokeWidth={1.85} /> {t('settings_feedback_btn')}
          </button>
        </section>
      )}

      {/* Cloud Sync Status Card */}
      <section className="settings-card">
        <div className="status-row">
          <div className="status-icon">
            <Cloud size={20} strokeWidth={1.75} />
          </div>
          <div>
            <h3>Tu Álbum privado</h3>
            <p className="muted-sub">
              {health?.database === 'azure_sql'
                ? 'Sincronizado y protegido en la nube de Dorulet'
                : 'Modo local activo'}
            </p>
          </div>
          <span className="status-pill-ok">Activo</span>
        </div>

        {health?.auth_required && (
          <button
            type="button"
            className="btn-ghost btn-sm mt-12"
            onClick={() => {
              savePin('');
              onLockedOut();
            }}
          >
            <Lock size={14} strokeWidth={1.75} /> Bloquear con código
          </button>
        )}
      </section>

      {/* Categories CRUD */}
      <section className="settings-card">
        <h3 className="heading-with-icon tabular">
          <Tag size={16} strokeWidth={1.75} className="accent-icon" />
          Categorías activas ({categories.length})
        </h3>
        <div className="cat-manage-list">
          {categories.map((cat) => (
            <div key={cat.id} className="cat-manage-row">
              {editingId === cat.id ? (
                <div className="cat-edit-panel">
                  <div className="cat-edit-top-row">
                    <span className="cat-manage-icon-wrap">
                      <AppIcon name={editIcon} size={18} />
                    </span>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="icon-btn icon-btn-ok"
                      onClick={() => handleSaveRename(cat.id)}
                      aria-label="Guardar"
                    >
                      <Check size={16} strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancelar"
                    >
                      <X size={16} strokeWidth={1.75} />
                    </button>
                  </div>
                  <div className="cat-icon-grid cat-icon-grid-compact" aria-label="Cambiar ícono de categoría">
                    {CATEGORY_ICON_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        title={opt.label}
                        className={`cat-icon-btn ${editIcon === opt.key ? 'active' : ''}`}
                        onClick={() => {
                          soundEngine.playChipTick();
                          setEditIcon(opt.key);
                        }}
                      >
                        <AppIcon name={opt.key} size={16} />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="cat-manage-info">
                    <span className="cat-manage-icon-wrap">
                      <AppIcon name={cat.icon} size={18} />
                    </span>
                    <div>
                      <strong>{cat.name}</strong>
                      <span className="muted-sub tabular">
                        {cat.count} recuerdos • {cat.avg_score.toFixed(1)} / 10
                      </span>
                    </div>
                  </div>
                  <div className="cat-manage-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => {
                        setEditingId(cat.id);
                        setEditName(cat.name);
                        setEditIcon(cat.icon);
                      }}
                      aria-label="Renombrar"
                    >
                      <Edit2 size={15} strokeWidth={1.75} />
                    </button>
                    {categories.length > 1 && (
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        onClick={() => handleDelete(cat)}
                        aria-label="Eliminar"
                      >
                        <Trash2 size={15} strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={handleCreate} className="add-cat-form">
          <div className="cat-picker-header">
            <span className="muted-sub">
              Ícono:{' '}
              <strong>
                {CATEGORY_ICON_OPTIONS.find((o) => o.key === newIcon)?.label || 'Eventos'}
              </strong>
            </span>
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                soundEngine.playChipTick();
                setShowAllIcons((v) => !v);
              }}
            >
              {showAllIcons
                ? 'Ver menos'
                : `Ver más íconos (${CATEGORY_ICON_OPTIONS.length})`}
            </button>
          </div>

          <div
            className={`cat-icon-grid ${showAllIcons ? 'is-expanded' : ''}`}
            aria-label="Elegir ícono de categoría"
          >
            {(showAllIcons ? CATEGORY_ICON_OPTIONS : CATEGORY_ICON_OPTIONS.slice(0, 16)).map(
              (opt) => (
                <button
                  key={opt.key}
                  type="button"
                  title={opt.label}
                  className={`cat-icon-btn ${newIcon === opt.key ? 'active' : ''}`}
                  onClick={() => {
                    soundEngine.playChipTick();
                    setNewIcon(opt.key);
                  }}
                >
                  <AppIcon name={opt.key} size={17} />
                </button>
              )
            )}
          </div>
          <div className="quick-cat-row">
            <input
              key={newNameShake > 0 ? `cat-shake-${newNameShake}` : 'cat-idle'}
              type="text"
              className={newNameShake > 0 ? 'field-shake field-invalid' : ''}
              placeholder="Nueva categoría (ej: Cafeterías, Hoteles...)"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (newNameShake > 0) setNewNameShake(0);
              }}
            />
            <button type="submit" className="btn-gold btn-sm">
              <Plus size={16} strokeWidth={1.75} /> Crear
            </button>
          </div>
        </form>
      </section>

      {/* Excel Export / Import */}
      <section className="settings-card">
        <h3 className="heading-with-icon">
          <FileSpreadsheet size={16} strokeWidth={1.75} className="indigo-icon" />
          Respaldo en Excel (.xlsx)
        </h3>
        <p className="muted-sub">
          Descarga todos tus recuerdos en Excel cuando quieras o sube un archivo para importarlos.
        </p>

        <div className="backup-actions">
          <button type="button" className="btn-gold" onClick={handleExport}>
            <Download size={16} strokeWidth={1.75} /> Descargar Excel (.xlsx)
          </button>

          <label className="btn-ghost upload-label">
            <Upload size={16} strokeWidth={1.75} />
            <span>{importing ? 'Importando...' : 'Importar Excel (.xlsx)'}</span>
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleImport}
              disabled={importing}
              hidden
            />
          </label>
        </div>
      </section>
    </div>
  );
};
