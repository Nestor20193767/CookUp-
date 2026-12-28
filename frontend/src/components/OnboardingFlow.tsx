import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Camera,
  Check,
  Eye,
  EyeOff,
  Heart,
  Home,
  Orbit,
  Plus,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type { OrbitInfo, OrbitType, UserProfile } from '../types';
import { compressImageToDataUrl } from '../utils/imageCompress';
import { normalizeOrbitCode } from '../utils/pendingJoin';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';
import { UserAvatar } from './UserAvatar';

interface OnboardingFlowProps {
  user: UserProfile;
  hasLegacyAlbum: boolean;
  legacyCount: number;
  legacyPinRequired: boolean;
  pendingJoinCode: string | null;
  onProfileUpdated: (user: UserProfile) => void;
  onOrbitCreatedOrJoined: (
    orbit: OrbitInfo,
    ritualMode: 'create',
    title: string,
    subtitle?: string
  ) => void;
  onFinish: (openAddMemoryModal?: boolean) => void;
}

const AVATAR_COLORS = ['#F2B84B', '#E87A5D', '#8B85F5', '#38BDF8', '#34D399', '#F472B6'];

const ORBIT_TYPES: Array<{ key: OrbitType; label: string; icon: React.ReactNode; defaultName: string }> = [
  { key: 'pareja', label: 'Pareja', icon: <Heart size={15} strokeWidth={1.85} />, defaultName: 'Pareja' },
  { key: 'amigos', label: 'Amigos', icon: <Users size={15} strokeWidth={1.85} />, defaultName: 'Amigos' },
  { key: 'familia', label: 'Familia', icon: <Home size={15} strokeWidth={1.85} />, defaultName: 'Familia' },
  { key: 'trabajo', label: 'Trabajo', icon: <Briefcase size={15} strokeWidth={1.85} />, defaultName: 'Team Oficina' },
  { key: 'otro', label: 'Otro', icon: <Sparkles size={15} strokeWidth={1.85} />, defaultName: 'Mi Órbita' },
];

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  user,
  hasLegacyAlbum,
  legacyCount,
  legacyPinRequired,
  pendingJoinCode,
  onProfileUpdated,
  onOrbitCreatedOrJoined,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(user.display_name);
  const [avatar, setAvatar] = useState(user.avatar || '');
  const [avatarColor, setAvatarColor] = useState(user.avatar_color || '#F2B84B');
  const [avatarSpinKey, setAvatarSpinKey] = useState(0);
  const [savingStep, setSavingStep] = useState(false);

  // Step 2 sub-actions
  const [groupAction, setGroupAction] = useState<'none' | 'create' | 'join' | 'legacy'>(
    pendingJoinCode ? 'join' : 'none'
  );
  const [orbitType, setOrbitType] = useState<OrbitType>('pareja');
  const [orbitName, setOrbitName] = useState('Pareja');
  const [joinCode, setJoinCode] = useState(pendingJoinCode || '');
  const [legacyPin, setLegacyPin] = useState('');
  const [showLegacyPin, setShowLegacyPin] = useState(false);
  const [legacyOrbitName, setLegacyOrbitName] = useState('Nuestra Órbita');
  const [stepError, setStepError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const triggerError = (msg: string) => {
    setStepError(msg);
    setShakeKey((k) => k + 1);
    soundEngine.playSoftError();
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 320, 0.82);
      setAvatar(compressed);
      setAvatarSpinKey((k) => k + 1);
      soundEngine.playChipTick();
    } catch {
      triggerError('No pudimos procesar esa foto. Prueba con otra imagen.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveStep1 = async () => {
    const clean = displayName.trim();
    if (clean.length < 2) {
      triggerError('Escribe un apodo o nombre de al menos 2 letras.');
      return;
    }
    setSavingStep(true);
    setStepError('');
    try {
      const res = await api.updateProfile({
        display_name: clean,
        avatar,
        avatar_color: avatarColor,
      });
      onProfileUpdated(res.user);
      soundEngine.playTap();
      setStep(2);
    } catch (err) {
      triggerError(err instanceof ApiError ? err.message : 'No se pudo guardar tu perfil.');
    } finally {
      setSavingStep(false);
    }
  };

  const markOnboardingComplete = async (openMemoryModal = false) => {
    setSavingStep(true);
    try {
      const res = await api.updateProfile({ onboarding_done: true });
      onProfileUpdated(res.user);
    } catch {
      // allow entering even if network hiccups
    } finally {
      setSavingStep(false);
      onFinish(openMemoryModal);
    }
  };

  const handleCreateOrbitStep2 = async () => {
    if (orbitName.trim().length < 2) {
      triggerError('Ponle un nombre a tu Órbita.');
      return;
    }
    setSavingStep(true);
    setStepError('');
    try {
      const created = await api.createOrbit({
        name: orbitName.trim(),
        orbit_type: orbitType,
      });
      onOrbitCreatedOrJoined(
        created,
        'create',
        `Órbita ${created.name} creada`,
        `Código ${created.invite_code_formatted} listo para compartir`
      );
      setStep(3);
    } catch (err) {
      triggerError(err instanceof ApiError ? err.message : 'No se pudo crear la Órbita.');
    } finally {
      setSavingStep(false);
    }
  };

  const handleJoinOrbitStep2 = async () => {
    const clean = normalizeOrbitCode(joinCode);
    if (clean.length < 4) {
      triggerError('Ingresa el código de 6 caracteres de la Órbita.');
      return;
    }
    setSavingStep(true);
    setStepError('');
    try {
      const res = await api.joinOrbit(clean);
      onOrbitCreatedOrJoined(
        res.orbit,
        'create',
        res.already_member ? `Bienvenido a ${res.orbit.name}` : `Te uniste a ${res.orbit.name}`,
        `${res.orbit.member_count} integrantes en órbita`
      );
      setStep(3);
    } catch (err) {
      triggerError(err instanceof ApiError ? err.message : 'Código de Órbita inválido o expirado.');
    } finally {
      setSavingStep(false);
    }
  };

  const handleClaimLegacy = async () => {
    setSavingStep(true);
    setStepError('');
    try {
      const res = await api.claimLegacyAlbum(legacyOrbitName.trim() || 'Nuestra Órbita', legacyPin);
      onOrbitCreatedOrJoined(
        res.orbit,
        'create',
        `${res.migrated_count} recuerdos importados`,
        `Tu Órbita ${res.orbit.name} ya está lista (${res.orbit.invite_code_formatted})`
      );
      await markOnboardingComplete(false);
    } catch (err) {
      triggerError(err instanceof ApiError ? err.message : 'No se pudo importar el álbum anterior.');
    } finally {
      setSavingStep(false);
    }
  };

  return (
    <div className="auth-screen onboarding-screen">
      <div className="auth-bg-sky" aria-hidden="true">
        <div className="auth-aurora auth-aurora-gold" />
        <div className="auth-aurora auth-aurora-indigo" />
      </div>

      <div className="onboarding-card">
        {/* Progress Dots */}
        <div className="onb-progress" aria-label={`Paso ${step} de 3`}>
          {[1, 2, 3].map((n) => (
            <span key={n} className={step >= n ? 'is-active' : ''} />
          ))}
        </div>

        {/* STEP 1: Avatar & Nickname */}
        {step === 1 && (
          <div className="onb-step">
            <span className="onb-kicker">PASO 1 DE 3 • TU IDENTIDAD</span>
            <h2>Personaliza tu perfil</h2>
            <p className="onb-sub">
              Así te verán en tus Órbitas compartidas y en las cartas de tu Álbum.
            </p>

            <div className="onb-avatar-stage">
              <div
                key={avatarSpinKey}
                className={`onb-avatar-ring-wrap ${avatarSpinKey > 0 ? 'avatar-spin-in' : ''}`}
              >
                <UserAvatar
                  name={displayName || user.display_name}
                  avatar={avatar}
                  color={avatarColor}
                  size={92}
                  ring
                />
                <button
                  type="button"
                  className="avatar-cam-btn"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Subir foto de perfil"
                >
                  <Camera size={15} strokeWidth={2} />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.heic,.heif,.hif,.webp,.png,.jpg,.jpeg,.jfif,.avif,.bmp,.gif"
                  hidden
                  onChange={handleAvatarUpload}
                />
              </div>

              <div className="onb-color-rail" role="radiogroup" aria-label="Color de avatar">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`onb-color-dot ${!avatar && avatarColor === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => {
                      soundEngine.playChipTick();
                      setAvatar('');
                      setAvatarColor(c);
                      setAvatarSpinKey((k) => k + 1);
                    }}
                    aria-label={`Color ${c}`}
                  >
                    {!avatar && avatarColor === c && <Check size={12} strokeWidth={2.6} />}
                  </button>
                ))}
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="onb-name">Tu apodo o nombre</label>
              <div className="auth-input-wrap">
                <User size={16} strokeWidth={1.75} className="auth-input-icon" />
                <input
                  id="onb-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ej: Néstor"
                  maxLength={80}
                />
              </div>
            </div>

            {stepError && (
              <p key={shakeKey} className="auth-error-msg field-shake">
                {stepError}
              </p>
            )}

            <button
              type="button"
              className="btn-gold full-width"
              disabled={savingStep}
              onClick={handleSaveStep1}
            >
              {savingStep ? 'Guardando...' : 'Continuar'} <ArrowRight size={16} strokeWidth={2} />
            </button>
          </div>
        )}

        {/* STEP 2: Solo vs Shared Órbita (+ Legacy Album Claim if present) */}
        {step === 2 && (
          <div className="onb-step">
            <span className="onb-kicker">PASO 2 DE 3 • TU ESPACIO</span>
            <h2>¿Cómo empezarás tu Álbum?</h2>
            <p className="onb-sub">
              Tu espacio privado <strong>Mi Álbum</strong> siempre estará disponible, incluso si creas Órbitas.
            </p>

            {/* Optional Legacy Migration Card so existing couple data is never lost */}
            {hasLegacyAlbum && groupAction !== 'legacy' && (
              <button
                type="button"
                className="onb-legacy-banner"
                onClick={() => {
                  soundEngine.playTap();
                  setStepError('');
                  setGroupAction('legacy');
                }}
              >
                <DoruletLogo size={24} mode="static" />
                <div>
                  <strong>Importar tu álbum anterior ({legacyCount} recuerdos)</strong>
                  <span>Tráelos a tu primera Órbita Pareja sin perder ni una foto</span>
                </div>
                <ArrowRight size={16} strokeWidth={2} />
              </button>
            )}

            {groupAction === 'none' && (
              <div className="onb-choice-grid">
                <button
                  type="button"
                  className="onb-choice-card"
                  onClick={() => {
                    soundEngine.playTap();
                    setStep(3);
                  }}
                >
                  <span className="onb-choice-icon indigo">
                    <User size={22} strokeWidth={1.85} />
                  </span>
                  <strong>Solo para mí</strong>
                  <p>Empieza directo en tu Mi Álbum 100% privado.</p>
                </button>

                <button
                  type="button"
                  className="onb-choice-card is-accent"
                  onClick={() => {
                    soundEngine.playTap();
                    setStepError('');
                    setGroupAction('create');
                  }}
                >
                  <span className="onb-choice-icon gold">
                    <Orbit size={22} strokeWidth={1.85} />
                  </span>
                  <strong>Con alguien más</strong>
                  <p>Crea una Órbita compartida o únete con un código.</p>
                </button>
              </div>
            )}

            {groupAction === 'legacy' && (
              <div className="onb-subpanel">
                <h3>Importar tu álbum anterior</h3>
                <p className="muted-sub">
                  Tus {legacyCount} recuerdos pasarán a una Órbita Pareja con código de invitación para compartir.
                </p>
                <div className="auth-field">
                  <label>Nombre de la Órbita</label>
                  <input
                    type="text"
                    value={legacyOrbitName}
                    onChange={(e) => setLegacyOrbitName(e.target.value)}
                    placeholder="Ej: Nuestra Órbita"
                  />
                </div>
                {legacyPinRequired && (
                  <div className="auth-field">
                    <label>PIN anterior de Dorulet</label>
                    <div className="auth-input-wrap">
                      <input
                        type={showLegacyPin ? 'text' : 'password'}
                        inputMode="numeric"
                        value={legacyPin}
                        onChange={(e) => setLegacyPin(e.target.value)}
                        placeholder="Ej: 2026"
                        style={{ paddingLeft: 14 }}
                      />
                      <button
                        type="button"
                        className="auth-eye-btn"
                        onClick={() => {
                          soundEngine.playChipTick();
                          setShowLegacyPin((s) => !s);
                        }}
                        aria-label={showLegacyPin ? 'Ocultar PIN' : 'Ver PIN'}
                      >
                        {showLegacyPin ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
                      </button>
                    </div>
                  </div>
                )}
                {stepError && (
                  <p key={shakeKey} className="auth-error-msg field-shake">
                    {stepError}
                  </p>
                )}
                <div className="onb-subpanel-actions">
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setGroupAction('none')}
                  >
                    Volver
                  </button>
                  <button
                    type="button"
                    className="btn-gold"
                    disabled={savingStep}
                    onClick={handleClaimLegacy}
                  >
                    {savingStep ? 'Importando...' : 'Importar recuerdos'}
                  </button>
                </div>
              </div>
            )}

            {(groupAction === 'create' || groupAction === 'join') && (
              <div className="onb-subpanel">
                <div className="auth-mode-switch compact">
                  <span
                    className={`auth-mode-slider ${groupAction === 'join' ? 'is-right' : ''}`}
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    className={groupAction === 'create' ? 'active' : ''}
                    onClick={() => {
                      soundEngine.playChipTick();
                      setStepError('');
                      setGroupAction('create');
                    }}
                  >
                    Crear Órbita
                  </button>
                  <button
                    type="button"
                    className={groupAction === 'join' ? 'active' : ''}
                    onClick={() => {
                      soundEngine.playChipTick();
                      setStepError('');
                      setGroupAction('join');
                    }}
                  >
                    Tengo un código
                  </button>
                </div>

                {groupAction === 'create' ? (
                  <>
                    <div className="orbit-type-grid">
                      {ORBIT_TYPES.map((t) => (
                        <button
                          key={t.key}
                          type="button"
                          className={`orbit-type-pill type-${t.key} ${orbitType === t.key ? 'active' : ''}`}
                          onClick={() => {
                            soundEngine.playChipTick();
                            setOrbitType(t.key);
                            setOrbitName(t.defaultName);
                          }}
                        >
                          {t.icon}
                          <span>{t.label}</span>
                        </button>
                      ))}
                    </div>
                    <div className="auth-field">
                      <label>Nombre de la Órbita</label>
                      <input
                        type="text"
                        value={orbitName}
                        onChange={(e) => setOrbitName(e.target.value)}
                        placeholder="Ej: Nuestros planes"
                        maxLength={80}
                      />
                    </div>
                    {stepError && (
                      <p key={shakeKey} className="auth-error-msg field-shake">
                        {stepError}
                      </p>
                    )}
                    <div className="onb-subpanel-actions">
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => setGroupAction('none')}
                      >
                        Volver
                      </button>
                      <button
                        type="button"
                        className="btn-gold"
                        disabled={savingStep}
                        onClick={handleCreateOrbitStep2}
                      >
                        {savingStep ? 'Creando...' : 'Crear Órbita'}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="auth-field">
                      <label>Código de invitación (6 caracteres)</label>
                      <input
                        type="text"
                        className="onb-code-input tabular"
                        value={joinCode}
                        onChange={(e) => setJoinCode(normalizeOrbitCode(e.target.value))}
                        placeholder="DRL84K"
                        maxLength={7}
                      />
                    </div>
                    {stepError && (
                      <p key={shakeKey} className="auth-error-msg field-shake">
                        {stepError}
                      </p>
                    )}
                    <div className="onb-subpanel-actions">
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => setGroupAction('none')}
                      >
                        Volver
                      </button>
                      <button
                        type="button"
                        className="btn-gold"
                        disabled={savingStep}
                        onClick={handleJoinOrbitStep2}
                      >
                        {savingStep ? 'Verificando...' : 'Unirme a la Órbita'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* STEP 3: Optional Warm Invitation to Seed First Memories */}
        {step === 3 && (
          <div className="onb-step onb-step-final">
            <div className="onb-final-icon">
              <DoruletLogo size={54} mode="loading" />
            </div>
            <span className="onb-kicker">PASO 3 DE 3 • TODO LISTO</span>
            <h2>Tu Álbum está listo para brillar</h2>
            <p className="onb-sub">
              Guarda 1 o 3 recuerdos pasados con foto y lugar para que tu{' '}
              <strong>Mapa de Momentos</strong> y tu <strong>Constelación</strong> cobren vida hoy mismo.
            </p>

            <div className="onb-final-actions">
              <button
                type="button"
                className="btn-gold full-width"
                disabled={savingStep}
                onClick={() => {
                  soundEngine.playTap();
                  markOnboardingComplete(true);
                }}
              >
                <Plus size={16} strokeWidth={2.2} /> Guardar mi primer recuerdo
              </button>
              <button
                type="button"
                className="btn-ghost full-width"
                disabled={savingStep}
                onClick={() => {
                  soundEngine.playTap();
                  markOnboardingComplete(false);
                }}
              >
                Explorar mi Álbum primero
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
