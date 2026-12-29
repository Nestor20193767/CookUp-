import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Camera,
  Check,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MessageSquarePlus,
  Orbit,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type { OrbitInfo, ProfileStats, UserProfile } from '../types';
import { compressImageToDataUrl } from '../utils/imageCompress';
import { useI18n } from '../utils/i18n';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';
import { UserAvatar } from './UserAvatar';

interface ProfileSheetProps {
  isOpen: boolean;
  user: UserProfile;
  orbits: OrbitInfo[];
  stats: ProfileStats;
  onClose: () => void;
  onProfileUpdated: (user: UserProfile) => void;
  onOpenOrbits: (manageOrbitId?: string) => void;
  onGoToMedals: () => void;
  onOpenFeedback?: () => void;
  onLogout: () => void;
  onAccountDeleted: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const ES_MONTHS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

function formatMemberSince(iso: string): string {
  if (!iso || iso.length < 7) return 'Coleccionando recuerdos en Dorulet';
  const y = iso.slice(0, 4);
  const mIdx = parseInt(iso.slice(5, 7), 10) - 1;
  const mName = ES_MONTHS[mIdx] || '';
  return mName ? `Coleccionando recuerdos desde ${mName} ${y}` : `Desde ${y}`;
}

function useQuickCountUp(target: number, active: boolean, durationMs = 420): number {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!active) {
      setVal(0);
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setVal(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, active, durationMs]);
  return val;
}

export const ProfileSheet: React.FC<ProfileSheetProps> = ({
  isOpen,
  user,
  orbits,
  stats,
  onClose,
  onProfileUpdated,
  onOpenOrbits,
  onGoToMedals,
  onOpenFeedback,
  onLogout,
  onAccountDeleted,
  onNotify,
}) => {
  const { t } = useI18n();
  const [avatarSpinKey, setAvatarSpinKey] = useState(0);
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(user.display_name);

  const [showChangePw, setShowChangePw] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [showPwFields, setShowPwFields] = useState(false);

  const [deleteStep, setDeleteStep] = useState<0 | 1 | 2>(0);
  const [deletePw, setDeletePw] = useState('');
  const [showDeletePw, setShowDeletePw] = useState(false);
  const [deleteConfirmWord, setDeleteConfirmWord] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const animMemories = useQuickCountUp(stats.total_memories, isOpen);
  const animDorus = useQuickCountUp(stats.total_dorus, isOpen);
  const animOrbits = useQuickCountUp(stats.orbits_count, isOpen);
  const animBadges = useQuickCountUp(stats.unlocked_badges, isOpen);

  // Interactive Swipe-Down-to-Dismiss (handle/header OR scroll top) while keeping X button
  const [dragY, setDragY] = useState(0);
  const [dismissingOut, setDismissingOut] = useState(false);
  const dragRef = useRef<{ x: number; y: number; time: number; active: boolean } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setNameInput(user.display_name);
    setEditingName(false);
    setShowChangePw(false);
    setCurPw('');
    setNewPw('');
    setDeleteStep(0);
    setDeletePw('');
    setDeleteConfirmWord('');
    setError('');
    setDragY(0);
    setDismissingOut(false);

    const prevBody = document.body.style.overflow;
    const prevOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevBody;
      document.documentElement.style.overscrollBehavior = prevOverscroll;
    };
  }, [isOpen, user.display_name, onClose]);

  if (!isOpen) return null;

  const backdropAlpha = dismissingOut
    ? 0
    : Math.max(0.18, 0.7 - Math.min(0.5, dragY / 420));

  const startProfileDrag = (e: React.PointerEvent, fromScroll = false) => {
    if (fromScroll) {
      if ((e.target as HTMLElement)?.closest?.('input, button, textarea, select')) return;
      if ((scrollRef.current?.scrollTop ?? 0) > 1) return;
    } else {
      if ((e.target as HTMLElement)?.closest?.('button')) return;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      active: !fromScroll,
    };
  };

  const moveProfileDrag = (e: React.PointerEvent) => {
    const st = dragRef.current;
    if (!st) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    if (!st.active) {
      if (dy > 10 && Math.abs(dy) > Math.abs(dx) * 1.15 && (scrollRef.current?.scrollTop ?? 0) <= 1) {
        st.active = true;
      } else if (Math.abs(dx) > 10 || dy < -6) {
        dragRef.current = null;
        return;
      } else {
        return;
      }
    }
    setDragY(Math.max(0, dy));
  };

  const endProfileDrag = (e?: React.PointerEvent) => {
    const st = dragRef.current;
    if (!st) return;
    const dy = e ? Math.max(0, e.clientY - st.y) : dragY;
    const vy = dy / Math.max(1, performance.now() - st.time);
    const wasActive = st.active;
    dragRef.current = null;
    if (wasActive && (dy > 95 || (dy > 42 && vy > 0.5))) {
      soundEngine.playTap();
      setDismissingOut(true);
      window.setTimeout(() => onClose(), 210);
    } else {
      setDragY(0);
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 320, 0.82);
      const res = await api.updateProfile({ avatar: dataUrl });
      onProfileUpdated(res.user);
      setAvatarSpinKey((k) => k + 1);
      soundEngine.playChipTick();
      onNotify('Foto de perfil actualizada.');
    } catch {
      onNotify('No se pudo actualizar la foto de perfil.', 'error');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleSaveName = async () => {
    const clean = nameInput.trim();
    if (clean.length < 2) {
      setError('El nombre debe tener al menos 2 caracteres.');
      soundEngine.playSoftError();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.updateProfile({ display_name: clean });
      onProfileUpdated(res.user);
      setEditingName(false);
      soundEngine.playSaveRecuerdo();
      onNotify('Nombre actualizado.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error al actualizar nombre.');
      soundEngine.playSoftError();
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw.length < 6) {
      setError('La nueva contraseña debe tener al menos 6 caracteres.');
      soundEngine.playSoftError();
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.changePassword(curPw, newPw);
      setCurPw('');
      setNewPw('');
      setShowChangePw(false);
      soundEngine.playSaveRecuerdo();
      onNotify('Contraseña actualizada con éxito.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cambiar la contraseña.');
      soundEngine.playSoftError();
    } finally {
      setBusy(false);
    }
  };

  const handleExportJson = async () => {
    soundEngine.playTap();
    setBusy(true);
    try {
      await api.exportUserJson();
      onNotify('Archivo JSON de tus datos descargado.');
    } catch {
      onNotify('No se pudieron exportar tus datos.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmWord.trim().toUpperCase() !== 'ELIMINAR') {
      setError('Escribe ELIMINAR para confirmar.');
      soundEngine.playSoftError();
      return;
    }
    if (!deletePw) {
      setError('Ingresa tu contraseña actual.');
      soundEngine.playSoftError();
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.deleteAccount(deletePw, deleteConfirmWord);
      soundEngine.playCircleDissolve();
      onAccountDeleted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo eliminar tu cuenta.');
      soundEngine.playSoftError();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop profile-backdrop"
      style={{
        backgroundColor: `rgba(2, 6, 23, ${backdropAlpha.toFixed(2)})`,
        transition: dragY > 0 ? 'none' : 'background-color 0.22s ease',
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Mi Perfil"
    >
      <div
        className={`modal-sheet profile-sheet ${dismissingOut ? 'gesture-dismiss-out' : ''}`}
        style={
          dismissingOut
            ? ({
                '--dismiss-start-y': `${dragY}px`,
                '--dismiss-start-scale': Math.max(0.94, 1 - dragY / 1800).toFixed(3),
              } as React.CSSProperties)
            : dragY > 0
            ? {
                animation: 'none',
                transition: 'none',
                transform: `translate3d(0, ${dragY}px, 0) scale(${Math.max(
                  0.94,
                  1 - dragY / 1800
                ).toFixed(3)})`,
              }
            : { transition: 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)' }
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="modal-drag-zone"
          onPointerDown={(e) => startProfileDrag(e, false)}
          onPointerMove={moveProfileDrag}
          onPointerUp={endProfileDrag}
          onPointerCancel={() => endProfileDrag()}
        >
          <div className="modal-handle" />
          <header className="modal-header">
            <div>
              <h2 className="heading-with-icon">
                <User size={18} strokeWidth={1.85} className="accent-icon" />
                Mi Perfil
              </h2>
              <p>Tu cuenta, tus Órbitas y tu privacidad</p>
            </div>
            <button
              type="button"
              className="icon-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                soundEngine.playTap();
                onClose();
              }}
              aria-label="Cerrar perfil"
            >
              <X size={20} strokeWidth={1.75} />
            </button>
          </header>
        </div>

        <div
          ref={scrollRef}
          className="profile-scroll"
          onPointerDown={(e) => startProfileDrag(e, true)}
          onPointerMove={moveProfileDrag}
          onPointerUp={endProfileDrag}
          onPointerCancel={() => endProfileDrag()}
        >
          {/* 1. Profile Hero */}
          <section className="profile-hero-block">
            <div
              key={avatarSpinKey}
              className={`profile-avatar-wrap ${avatarSpinKey > 0 ? 'avatar-spin-in' : ''}`}
            >
              <UserAvatar
                name={user.display_name}
                avatar={user.avatar}
                color={user.avatar_color}
                size={88}
                ring={stats.total_dorus > 0}
              />
              <button
                type="button"
                className="avatar-cam-btn"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                aria-label="Cambiar foto de perfil"
              >
                <Camera size={15} strokeWidth={2} />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,.heic,.heif,.hif,.webp,.png,.jpg,.jpeg,.jfif,.avif,.bmp,.gif"
                hidden
                onChange={handleAvatarChange}
              />
            </div>

            {editingName ? (
              <div className="profile-name-edit">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  maxLength={80}
                />
                <button
                  type="button"
                  className="btn-gold btn-sm"
                  disabled={busy}
                  onClick={handleSaveName}
                >
                  <Check size={14} strokeWidth={2.2} />
                </button>
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => setEditingName(false)}
                >
                  <X size={14} strokeWidth={2} />
                </button>
              </div>
            ) : (
              <h3 className="profile-display-name">{user.display_name}</h3>
            )}

            <span className="profile-email">{user.email}</span>
            <span className="profile-since">{formatMemberSince(user.created_at)}</span>
          </section>

          {/* 2. Personal Compact Bento Summary (420ms count-up on open) */}
          <section className="profile-bento-grid">
            <div className="profile-bento-card">
              <strong className="tabular">{animMemories}</strong>
              <span>Recuerdos</span>
            </div>
            <div className="profile-bento-card is-gold">
              <strong className="tabular">
                <DoruletLogo size={15} mode="static" /> {animDorus}
              </strong>
              <span>Dorus</span>
            </div>
            <button
              type="button"
              className="profile-bento-card is-interactive"
              onClick={() => {
                soundEngine.playTap();
                onClose();
                onOpenOrbits();
              }}
            >
              <strong className="tabular">{animOrbits}</strong>
              <span>Órbitas</span>
            </button>
            <button
              type="button"
              className="profile-bento-card is-interactive"
              onClick={() => {
                soundEngine.playTap();
                onClose();
                onGoToMedals();
              }}
            >
              <strong className="tabular">
                <Award size={15} strokeWidth={1.85} className="accent-icon" /> {animBadges}
              </strong>
              <span>Medallas</span>
            </button>
          </section>

          {/* 3. Mis Órbitas Quick List */}
          <section className="profile-section-card">
            <div className="profile-sec-head">
              <strong className="heading-with-icon">
                <Orbit size={16} strokeWidth={1.85} className="accent-icon" />
                Mis Órbitas
              </strong>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  soundEngine.playTap();
                  onClose();
                  onOpenOrbits();
                }}
              >
                Administrar
              </button>
            </div>

            {orbits.length === 0 ? (
              <p className="muted-sub">
                Por ahora solo usas <strong>Mi Álbum</strong> privado. Puedes crear o unirte a una
                Órbita cuando quieras.
              </p>
            ) : (
              <div className="profile-orbits-mini">
                {orbits.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className="profile-orbit-row"
                    onClick={() => {
                      soundEngine.playTap();
                      onClose();
                      onOpenOrbits(o.id);
                    }}
                  >
                    <div>
                      <strong>{o.name}</strong>
                      <span>
                        {o.member_count} {o.member_count === 1 ? 'integrante' : 'integrantes'} · Código{' '}
                        <b className="tabular">{o.invite_code_formatted}</b>
                      </span>
                    </div>
                    <ChevronRight size={16} strokeWidth={1.85} />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* 4. Cuenta y Privacidad (Ley 29733) */}
          <section className="profile-section-card">
            <div className="profile-sec-head">
              <strong className="heading-with-icon">
                <ShieldCheck size={16} strokeWidth={1.85} className="indigo-icon" />
                Cuenta y Privacidad
              </strong>
            </div>

            <div className="profile-actions-list">
              <button
                type="button"
                className="profile-action-row"
                onClick={() => {
                  soundEngine.playTap();
                  setEditingName(true);
                }}
              >
                <Sparkles size={16} strokeWidth={1.75} />
                <span>Editar nombre visible</span>
                <ChevronRight size={15} strokeWidth={1.75} />
              </button>

              <button
                type="button"
                className="profile-action-row"
                onClick={() => {
                  soundEngine.playTap();
                  setShowChangePw((s) => !s);
                  setError('');
                }}
              >
                <KeyRound size={16} strokeWidth={1.75} />
                <span>Cambiar contraseña</span>
                <ChevronRight size={15} strokeWidth={1.75} />
              </button>

              {showChangePw && (
                <form className="profile-inline-form" onSubmit={handleChangePassword}>
                  <div className="pw-inline-wrap">
                    <input
                      type={showPwFields ? 'text' : 'password'}
                      placeholder="Contraseña actual"
                      value={curPw}
                      onChange={(e) => setCurPw(e.target.value)}
                    />
                    <button
                      type="button"
                      className="pw-inline-eye"
                      onClick={() => setShowPwFields((s) => !s)}
                      aria-label={showPwFields ? 'Ocultar contraseñas' : 'Ver contraseñas'}
                    >
                      {showPwFields ? <EyeOff size={15} strokeWidth={1.85} /> : <Eye size={15} strokeWidth={1.85} />}
                    </button>
                  </div>
                  <input
                    type={showPwFields ? 'text' : 'password'}
                    placeholder="Nueva contraseña (mín. 6 caracteres)"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                  />
                  <button type="submit" className="btn-gold btn-sm full-width" disabled={busy}>
                    Guardar nueva contraseña
                  </button>
                </form>
              )}

              {onOpenFeedback && (
                <button
                  type="button"
                  className="profile-action-row"
                  onClick={() => {
                    soundEngine.playTap();
                    onClose();
                    onOpenFeedback();
                  }}
                >
                  <MessageSquarePlus size={16} strokeWidth={1.75} className="accent-icon" />
                  <span>{t('settings_feedback_btn')}</span>
                  <ChevronRight size={15} strokeWidth={1.75} />
                </button>
              )}

              <button
                type="button"
                className="profile-action-row"
                disabled={busy}
                onClick={handleExportJson}
              >
                <Download size={16} strokeWidth={1.75} />
                <span>{t('profile_export')}</span>
                <ChevronRight size={15} strokeWidth={1.75} />
              </button>

              <button
                type="button"
                className="profile-action-row"
                onClick={() => {
                  soundEngine.playTap();
                  onLogout();
                }}
              >
                <LogOut size={16} strokeWidth={1.75} />
                <span>{t('profile_logout')}</span>
                <ChevronRight size={15} strokeWidth={1.75} />
              </button>
            </div>

            {error && <p className="auth-error-msg">{error}</p>}

            {/* Discreet Danger Zone: Eliminar mi cuenta (double confirmation) */}
            <div className="profile-danger-zone">
              {deleteStep === 0 && (
                <button
                  type="button"
                  className="profile-delete-link"
                  onClick={() => {
                    soundEngine.playTap();
                    setDeleteStep(1);
                    setError('');
                  }}
                >
                  <Trash2 size={13} strokeWidth={1.85} /> Eliminar mi cuenta permanentemente
                </button>
              )}

              {deleteStep === 1 && (
                <div className="manage-confirm-box">
                  <strong className="heading-with-icon">
                    <ShieldAlert size={15} strokeWidth={2} /> ¿Seguro que deseas eliminar tu cuenta?
                  </strong>
                  <p>
                    Se eliminarán tu perfil y tu Mi Álbum privado de forma irreversible. Te
                    recomendamos exportar tus datos primero.
                  </p>
                  <div className="orbits-footer-grid">
                    <button
                      type="button"
                      className="orbits-btn-secondary"
                      onClick={() => setDeleteStep(0)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="orbits-btn-danger"
                      onClick={() => {
                        soundEngine.playTap();
                        setDeleteStep(2);
                      }}
                    >
                      Continuar
                    </button>
                  </div>
                </div>
              )}

              {deleteStep === 2 && (
                <div className="manage-confirm-box">
                  <strong>Confirmación final (Ley N.° 29733)</strong>
                  <p>Escribe <b>ELIMINAR</b> e ingresa tu contraseña para borrar tu cuenta:</p>
                  <input
                    type="text"
                    placeholder="Escribe ELIMINAR"
                    value={deleteConfirmWord}
                    onChange={(e) => setDeleteConfirmWord(e.target.value)}
                  />
                  <div className="pw-inline-wrap">
                    <input
                      type={showDeletePw ? 'text' : 'password'}
                      placeholder="Tu contraseña actual"
                      value={deletePw}
                      onChange={(e) => setDeletePw(e.target.value)}
                    />
                    <button
                      type="button"
                      className="pw-inline-eye"
                      onClick={() => setShowDeletePw((s) => !s)}
                      aria-label={showDeletePw ? 'Ocultar contraseña' : 'Ver contraseña'}
                    >
                      {showDeletePw ? <EyeOff size={15} strokeWidth={1.85} /> : <Eye size={15} strokeWidth={1.85} />}
                    </button>
                  </div>
                  <div className="orbits-footer-grid">
                    <button
                      type="button"
                      className="orbits-btn-secondary"
                      disabled={busy}
                      onClick={() => setDeleteStep(0)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="orbits-btn-danger"
                      disabled={busy}
                      onClick={handleDeleteAccount}
                    >
                      {busy ? 'Eliminando...' : 'Eliminar cuenta'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
