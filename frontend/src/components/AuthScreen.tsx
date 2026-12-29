import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Orbit,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { api, ApiError, saveAuthToken } from '../api';
import { useGyroParallax } from '../hooks/useGyroParallax';
import type { AuthSessionResponse } from '../types';
import { useI18n } from '../utils/i18n';
import { detectUserRegion } from '../utils/locale';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';

interface AuthScreenProps {
  pendingJoinCode: string | null;
  onAuthenticated: (session: AuthSessionResponse, isNewAccount: boolean) => void;
}

function getPasswordStrength(pw: string): {
  score: number;
  label: string;
  tone: 'weak' | 'medium' | 'strong';
} {
  if (!pw) return { score: 0, label: '', tone: 'weak' };
  let pts = 0;
  if (pw.length >= 6) pts += 1;
  if (pw.length >= 10) pts += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) pts += 1;
  if (/[0-9]/.test(pw) || /[^A-Za-z0-9]/.test(pw)) pts += 1;

  if (pts <= 1) return { score: 1, label: 'Débil', tone: 'weak' };
  if (pts <= 2) return { score: 2, label: 'Aceptable', tone: 'medium' };
  return { score: Math.min(4, pts), label: 'Segura', tone: 'strong' };
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  pendingJoinCode,
  onAuthenticated,
}) => {
  const { lang, setLang, t } = useI18n();
  const [mode, setMode] = useState<'login' | 'register'>(
    pendingJoinCode ? 'register' : 'login'
  );
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [successDone, setSuccessDone] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);

  const bgRef = useRef<HTMLDivElement | null>(null);
  useGyroParallax<HTMLDivElement>(true, bgRef);

  const pwStrength = useMemo(() => getPasswordStrength(password), [password]);

  const triggerError = (msg: string) => {
    setError(msg);
    setShakeKey((k) => k + 1);
    soundEngine.playSoftError();
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([20, 40, 20]);
      }
    } catch {
      // ignore
    }
  };

  const handleModeChange = (next: 'login' | 'register') => {
    if (next === mode) return;
    soundEngine.playChipTick();
    setMode(next);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || successDone) return;
    soundEngine.unlock();
    setError('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      triggerError(
        lang === 'en' ? 'Enter a valid email address.' : 'Ingresa un correo electrónico válido.'
      );
      return;
    }

    if (mode === 'register') {
      if (displayName.trim().length < 2) {
        triggerError(
          lang === 'en'
            ? 'Enter your display name (at least 2 characters).'
            : 'Escribe tu nombre visible (mínimo 2 caracteres).'
        );
        return;
      }
      if (password.length < 6) {
        triggerError(
          lang === 'en'
            ? 'Your password must be at least 6 characters.'
            : 'Tu contraseña debe tener al menos 6 caracteres.'
        );
        return;
      }
      if (!acceptedTerms) {
        triggerError(
          lang === 'en'
            ? 'Please accept the Privacy Policy & Terms to continue.'
            : 'Acepta la Política de Privacidad y Términos para continuar.'
        );
        return;
      }
    } else if (!password) {
      triggerError(lang === 'en' ? 'Enter your password.' : 'Ingresa tu contraseña.');
      return;
    }

    setLoading(true);
    try {
      const region = detectUserRegion();
      const session =
        mode === 'register'
          ? await api.register({
              display_name: displayName.trim(),
              email: cleanEmail,
              password,
              accepted_terms: true,
              default_currency: region.defaultCurrency,
            })
          : await api.login({ email: cleanEmail, password });

      saveAuthToken(session.token);
      setSuccessDone(true);
      soundEngine.playSaveRecuerdo();
      window.setTimeout(() => {
        onAuthenticated(session, mode === 'register');
      }, 420);
    } catch (err) {
      let msg = 'No pudimos conectar con Dorulet. Revisa tu conexión e inténtalo en unos segundos.';
      if (err instanceof ApiError) {
        msg = err.message;
      } else if (err instanceof TypeError) {
        msg = 'El servidor está despertando o sin conexión. Inténtalo de nuevo en 5 segundos.';
      }
      triggerError(msg);
    } finally {
      setLoading(false);
    }
  };

  const formattedJoin =
    pendingJoinCode && pendingJoinCode.length === 6
      ? `${pendingJoinCode.slice(0, 3)}-${pendingJoinCode.slice(3)}`
      : pendingJoinCode;

  return (
    <div ref={bgRef} className="auth-screen">
      {/* Subtle nocturnal gyro-parallax aurora & starfield */}
      <div className="auth-bg-sky" aria-hidden="true">
        <div className="auth-aurora auth-aurora-gold" />
        <div className="auth-aurora auth-aurora-indigo" />
      </div>

      <div className={`auth-card ${successDone ? 'auth-card-exit' : ''}`}>
        <div className="auth-lang-pill" role="group" aria-label="Language">
          <button
            type="button"
            className={lang === 'es' ? 'active' : ''}
            onClick={() => {
              soundEngine.playChipTick();
              setLang('es');
            }}
          >
            ES
          </button>
          <button
            type="button"
            className={lang === 'en' ? 'active' : ''}
            onClick={() => {
              soundEngine.playChipTick();
              setLang('en');
            }}
          >
            EN
          </button>
        </div>

        <div className="auth-brand-head">
          <div className="auth-logo-wrap">
            <DoruletLogo size={72} mode="loading" />
          </div>
          <h1>Dorulet</h1>
          <p>{t('auth_tagline')}</p>
        </div>

        {/* Pending Magic Link Invitation Banner (?join=CODE persisted 24h) */}
        {formattedJoin && (
          <div className="auth-invite-banner">
            <Orbit size={16} strokeWidth={1.85} className="accent-icon" />
            <div>
              <strong>
                {lang === 'en'
                  ? 'You were invited to join an Orbit on Dorulet'
                  : 'Te invitaron a unirte a una Órbita en Dorulet'}
              </strong>
              <span>
                {lang === 'en' ? 'Code ' : 'Código '}
                <b className="tabular">{formattedJoin}</b> ·{' '}
                {lang === 'en'
                  ? 'Sign in or create your account to join'
                  : 'Inicia sesión o crea tu cuenta para entrar'}
              </span>
            </div>
          </div>
        )}

        {/* Sliding Switch: Iniciar sesión <-> Crear cuenta */}
        <div className="auth-mode-switch" role="tablist" aria-label="Modo de acceso">
          <span
            className={`auth-mode-slider ${mode === 'register' ? 'is-right' : ''}`}
            aria-hidden="true"
          />
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => handleModeChange('login')}
          >
            {t('auth_login')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={mode === 'register' ? 'active' : ''}
            onClick={() => handleModeChange('register')}
          >
            {t('auth_register')}
          </button>
        </div>

        <form
          key={shakeKey > 0 ? `auth-err-${shakeKey}` : 'auth-form'}
          className={`auth-form ${shakeKey > 0 && error ? 'field-shake' : ''}`}
          onSubmit={handleSubmit}
          noValidate
        >
          {mode === 'register' && (
            <div className="auth-field">
              <label htmlFor="auth-name">{t('auth_name')}</label>
              <div className="auth-input-wrap">
                <User size={16} strokeWidth={1.75} className="auth-input-icon" />
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  placeholder={t('auth_name_ph')}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={80}
                />
              </div>
            </div>
          )}

          <div className="auth-field">
            <label htmlFor="auth-email">{t('auth_email')}</label>
            <div className="auth-input-wrap">
              <Mail size={16} strokeWidth={1.75} className="auth-input-icon" />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder={t('auth_email_ph')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={180}
              />
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="auth-password">{t('auth_password')}</label>
            <div className="auth-input-wrap">
              <Lock size={16} strokeWidth={1.75} className="auth-input-icon" />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                placeholder={
                  mode === 'register'
                    ? t('auth_pass_ph')
                    : lang === 'en'
                    ? 'Your password'
                    : 'Tu contraseña'
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={128}
              />
              <button
                type="button"
                className="auth-eye-btn"
                onClick={() => {
                  soundEngine.playChipTick();
                  setShowPassword((s) => !s);
                }}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
              </button>
            </div>

            {mode === 'register' && password.length > 0 && (
              <div className={`pw-strength-row tone-${pwStrength.tone}`}>
                <div className="pw-bars" aria-hidden="true">
                  {[1, 2, 3, 4].map((lvl) => (
                    <span key={lvl} className={pwStrength.score >= lvl ? 'is-lit' : ''} />
                  ))}
                </div>
                <span>{pwStrength.label}</span>
              </div>
            )}
          </div>

          {mode === 'register' && (
            <label className="auth-terms-row">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => {
                  soundEngine.playChipTick();
                  setAcceptedTerms(e.target.checked);
                }}
              />
              <span className="auth-terms-text">
                {t('auth_terms_prefix')}
                <button
                  type="button"
                  className="auth-terms-link"
                  onClick={(e) => {
                    e.preventDefault();
                    soundEngine.playTap();
                    setPrivacyOpen(true);
                  }}
                >
                  {t('auth_terms_link')}
                </button>
              </span>
            </label>
          )}

          {error && (
            <div className="auth-error-msg auth-error-with-icon" role="alert">
              <AlertCircle size={16} strokeWidth={2} />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            className={`btn-gold full-width auth-submit-btn ${successDone ? 'is-success' : ''}`}
            disabled={loading || successDone}
          >
            {successDone ? (
              <span className="auth-success-check">
                <Check size={20} strokeWidth={2.6} />
              </span>
            ) : loading ? (
              mode === 'register' ? (
                t('auth_loading_register')
              ) : (
                t('auth_loading_login')
              )
            ) : mode === 'register' ? (
              <>
                <Sparkles size={16} strokeWidth={2} /> {t('auth_create')}
              </>
            ) : (
              t('auth_enter')
            )}
          </button>
        </form>

        <p className="auth-privacy-foot">
          <ShieldCheck size={13} strokeWidth={1.85} />
          <span>
            {lang === 'en'
              ? 'Private by default · We never share or track your live location'
              : 'Tu Álbum es privado por defecto · Nunca compartimos tu ubicación en vivo'}
          </span>
        </p>
      </div>

      {/* International Privacy Policy & Data Portability Modal */}
      {privacyOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setPrivacyOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={t('auth_privacy_title')}
        >
          <div className="modal-sheet auth-privacy-modal" onClick={(e) => e.stopPropagation()}>
            <header className="modal-header">
              <div>
                <h2 className="heading-with-icon">
                  <ShieldCheck size={18} strokeWidth={1.85} className="accent-icon" />
                  {t('auth_privacy_title')}
                </h2>
                <p>
                  {lang === 'en'
                    ? 'Your memories belong to you · Full export & deletion'
                    : 'Tus recuerdos son tuyos · Control y portabilidad total'}
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setPrivacyOpen(false)}
                aria-label="Cerrar"
              >
                <X size={20} strokeWidth={1.75} />
              </button>
            </header>

            <div className="privacy-doc-body">
              {lang === 'en' ? (
                <>
                  <p>
                    At <strong>Dorulet</strong>, your personal data is stored privately solely to
                    power your <strong>Memory Album</strong> and sync the <strong>Orbits</strong>{' '}
                    you choose to join.
                  </p>
                  <ul>
                    <li>
                      <strong>Minimal data:</strong> display name, email, encrypted password, and
                      the memories, photos, and places you save voluntarily.
                    </li>
                    <li>
                      <strong>Zero live tracking:</strong> coordinates are saved only when you pin a
                      place for a memory. We never track or broadcast your live location.
                    </li>
                    <li>
                      <strong>Private by default:</strong> everything in <em>My Album</em> is 100%
                      private. Inside Orbits, only memories sent to that Orbit are shared and only
                      you can edit or delete your own entries.
                    </li>
                    <li>
                      <strong>Your rights:</strong> from your Profile you can edit your details,{' '}
                      <strong>export your full Album as JSON</strong>, or{' '}
                      <strong>permanently delete your account</strong> at any time.
                    </li>
                  </ul>
                </>
              ) : (
                <>
                  <p>
                    En <strong>Dorulet</strong> tratamos tus datos personales de forma confidencial y
                    exclusivamente para almacenar tu <strong>Álbum de recuerdos</strong> y sincronizar
                    las <strong>Órbitas</strong> en las que elijas participar.
                  </p>
                  <ul>
                    <li>
                      <strong>Datos mínimos:</strong> nombre visible, correo electrónico, contraseña
                      cifrada y los recuerdos, fotos y lugares que decidas guardar voluntariamente.
                    </li>
                    <li>
                      <strong>Cero rastreo en vivo:</strong> las coordenadas se guardan únicamente
                      cuando eliges un lugar para un recuerdo. Nunca compartimos ni rastreamos tu
                      ubicación en tiempo real.
                    </li>
                    <li>
                      <strong>Privacidad por defecto:</strong> todo lo creado en <em>Mi Álbum</em> es
                      100% privado. En tus Órbitas solo se comparten los recuerdos que envíes a esa
                      Órbita y únicamente tú puedes editar o eliminar tus propios recuerdos.
                    </li>
                    <li>
                      <strong>Tus derechos y portabilidad:</strong> desde tu Perfil puedes editar tus
                      datos, <strong>exportar todo tu Álbum en formato JSON</strong> o{' '}
                      <strong>eliminar permanentemente tu cuenta</strong> en cualquier momento.
                    </li>
                  </ul>
                </>
              )}

              <button
                type="button"
                className="btn-gold full-width"
                onClick={() => {
                  soundEngine.playTap();
                  setAcceptedTerms(true);
                  setPrivacyOpen(false);
                }}
              >
                {lang === 'en' ? 'Accept & continue' : 'Entendido y aceptar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
