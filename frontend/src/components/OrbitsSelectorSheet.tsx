import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Check,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Heart,
  Home,
  LogOut,
  MoreHorizontal,
  Orbit,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type { OrbitInfo, OrbitPreviewResponse, OrbitType, UserProfile } from '../types';
import { normalizeOrbitCode } from '../utils/pendingJoin';
import { soundEngine } from '../utils/soundEngine';
import { OrbitAvatarCluster, UserAvatar } from './UserAvatar';

export type OrbitsSubView = 'list' | 'create' | 'invite-ready' | 'join' | 'manage' | 'claim-legacy';

interface OrbitsSelectorSheetProps {
  isOpen: boolean;
  initialView?: OrbitsSubView;
  initialManageOrbitId?: string | null;
  prefillJoinCode?: string | null;
  user: UserProfile;
  orbits: OrbitInfo[];
  activeSpaceId: string;
  hasLegacyAlbum?: boolean;
  legacyCount?: number;
  legacyPinRequired?: boolean;
  onClose: () => void;
  onSelectSpace: (spaceId: string) => void;
  onOrbitCreated: (orbit: OrbitInfo) => void;
  onOrbitJoined: (orbit: OrbitInfo, alreadyMember: boolean) => void;
  onOrbitUpdated: (orbit: OrbitInfo) => void;
  onOrbitLeftOrDeleted: (orbit: OrbitInfo, kind: 'leave' | 'delete', backedUp: number) => void;
  onLegacyClaimed?: (orbit: OrbitInfo, migratedCount: number) => void;
}

const ORBIT_TYPES: Array<{
  key: OrbitType;
  label: string;
  icon: React.ReactNode;
  defaultName: string;
}> = [
  { key: 'pareja', label: 'Pareja', icon: <Heart size={15} strokeWidth={1.85} />, defaultName: 'Pareja' },
  { key: 'amigos', label: 'Amigos', icon: <Users size={15} strokeWidth={1.85} />, defaultName: 'Amigos' },
  { key: 'familia', label: 'Familia', icon: <Home size={15} strokeWidth={1.85} />, defaultName: 'Familia' },
  { key: 'trabajo', label: 'Trabajo', icon: <Briefcase size={15} strokeWidth={1.85} />, defaultName: 'Team Oficina' },
  { key: 'otro', label: 'Otro', icon: <Sparkles size={15} strokeWidth={1.85} />, defaultName: 'Mi Órbita' },
];

function formatMemberSubtitle(orbit: OrbitInfo, currentUserId: string): string {
  const others = orbit.members
    .filter((m) => m.user_id !== currentUserId)
    .map((m) => m.display_name.split(' ')[0]);
  if (others.length === 0) return 'Solo tú por ahora · invita con código';
  if (others.length === 1) return `${others[0]} y tú`;
  if (others.length === 2) return `${others[0]}, ${others[1]} y tú`;
  return `${others[0]}, ${others[1]} y ${others.length - 1} más`;
}

function buildOrbitInviteLink(code: string): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://yellow-tree-08d29360f.4.azurestaticapps.net';
  return `${origin}/?join=${encodeURIComponent(normalizeOrbitCode(code))}`;
}

export const OrbitsSelectorSheet: React.FC<OrbitsSelectorSheetProps> = ({
  isOpen,
  initialView = 'list',
  initialManageOrbitId = null,
  prefillJoinCode = null,
  user,
  orbits,
  activeSpaceId,
  hasLegacyAlbum = false,
  legacyCount = 0,
  legacyPinRequired = false,
  onClose,
  onSelectSpace,
  onOrbitCreated,
  onOrbitJoined,
  onOrbitUpdated,
  onOrbitLeftOrDeleted,
  onLegacyClaimed,
}) => {
  const [subView, setSubView] = useState<OrbitsSubView>('list');
  const [dragY, setDragY] = useState(0);
  const [dismissingOut, setDismissingOut] = useState(false);
  const dragRef = useRef<{ x: number; y: number; time: number; active: boolean } | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  // Create Orbit state
  const [createType, setCreateType] = useState<OrbitType>('pareja');
  const [createName, setCreateName] = useState('Pareja');
  const [createdOrbit, setCreatedOrbit] = useState<OrbitInfo | null>(null);

  // Join Orbit 6-box code state
  const [codeChars, setCodeChars] = useState<string[]>(['', '', '', '', '', '']);
  const [bouncedBox, setBouncedBox] = useState<number | null>(null);
  const boxRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [preview, setPreview] = useState<OrbitPreviewResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Manage Orbit (•••) state
  const [managingOrbitId, setManagingOrbitId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<OrbitType>('pareja');
  const [confirmAction, setConfirmAction] = useState<'none' | 'leave' | 'delete'>('none');

  // Legacy import state
  const [legacyName, setLegacyName] = useState('Nuestra Órbita');
  const [legacyPin, setLegacyPin] = useState('');
  const [showLegacyPin, setShowLegacyPin] = useState(false);

  // Shared UI states
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [justJoinedFlash, setJustJoinedFlash] = useState(false);

  const managingOrbit = orbits.find((o) => o.id === managingOrbitId) || null;

  const triggerError = (msg: string) => {
    setError(msg);
    setShakeKey((k) => k + 1);
    soundEngine.playSoftError();
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([18, 36, 18]);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setDragY(0);
    setDismissingOut(false);
    setError('');
    setConfirmAction('none');
    setCopiedCode(false);
    setJustJoinedFlash(false);
    setSubView(initialView);

    if (initialView === 'manage' && initialManageOrbitId) {
      const target = orbits.find((o) => o.id === initialManageOrbitId);
      if (target) {
        setManagingOrbitId(target.id);
        setEditName(target.name);
        setEditType(target.orbit_type);
      }
    }

    if (initialView === 'join' && prefillJoinCode) {
      const clean = normalizeOrbitCode(prefillJoinCode);
      const arr = Array.from({ length: 6 }, (_, i) => clean[i] || '');
      setCodeChars(arr);
      if (clean.length === 6) {
        fetchPreview(clean);
      }
    } else if (initialView === 'join') {
      setCodeChars(['', '', '', '', '', '']);
      setPreview(null);
    }

    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevBody;
      document.documentElement.style.overscrollBehavior = prevHtml;
    };
  }, [isOpen, initialView, initialManageOrbitId, prefillJoinCode, onClose]);

  const fetchPreview = async (cleanCode: string) => {
    setLoadingPreview(true);
    setError('');
    setPreview(null);
    try {
      const res = await api.previewOrbit(cleanCode);
      setPreview(res);
      if (res.is_full) {
        triggerError('Esta Órbita de Pareja ya está completa (máximo 2 personas).');
      }
    } catch (err) {
      triggerError(
        err instanceof ApiError ? err.message : 'Código de Órbita inválido o expirado.'
      );
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleCodeChange = (idx: number, raw: string) => {
    const cleaned = normalizeOrbitCode(raw);
    if (!cleaned) {
      const next = [...codeChars];
      next[idx] = '';
      setCodeChars(next);
      setPreview(null);
      setError('');
      return;
    }

    // Handle paste of full 6-char code (e.g. DRL-84K or DRL84K)
    if (cleaned.length > 1) {
      const next = Array.from({ length: 6 }, (_, i) => cleaned[i] || '');
      setCodeChars(next);
      setBouncedBox(Math.min(5, cleaned.length - 1));
      soundEngine.playChipTick();
      boxRefs.current[Math.min(5, cleaned.length - 1)]?.focus();
      if (next.every(Boolean)) {
        fetchPreview(next.join(''));
      }
      return;
    }

    const next = [...codeChars];
    next[idx] = cleaned[0];
    setCodeChars(next);
    setBouncedBox(idx);
    soundEngine.playChipTick();
    window.setTimeout(() => setBouncedBox((prev) => (prev === idx ? null : prev)), 160);

    if (idx < 5) {
      boxRefs.current[idx + 1]?.focus();
    }
    if (next.every(Boolean)) {
      fetchPreview(next.join(''));
    } else {
      setPreview(null);
      setError('');
    }
  };

  const handleCodeKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !codeChars[idx] && idx > 0) {
      boxRefs.current[idx - 1]?.focus();
    }
  };

  const handleCopyInvite = async (codeFormatted: string, rawCode: string) => {
    const link = buildOrbitInviteLink(rawCode);
    const text = `Únete a mi Órbita en Dorulet ✦ Código: ${codeFormatted} · ${link}`;
    try {
      await navigator.clipboard.writeText(codeFormatted);
    } catch {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        // ignore clipboard fallback
      }
    }
    soundEngine.playCopyCode();
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleShareInvite = async (orbit: OrbitInfo) => {
    soundEngine.playTap();
    const url = buildOrbitInviteLink(orbit.invite_code);
    const text = `Únete a nuestra Órbita "${orbit.name}" en Dorulet ✦ Código: ${orbit.invite_code_formatted}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `Dorulet • ${orbit.name}`, text, url });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      soundEngine.playCopyCode();
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleCreateOrbit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createName.trim().length < 2) {
      triggerError('Escribe un nombre para la Órbita (mínimo 2 caracteres).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const created = await api.createOrbit({
        name: createName.trim(),
        orbit_type: createType,
      });
      setCreatedOrbit(created);
      onOrbitCreated(created);
      setSubView('invite-ready');
    } catch (err) {
      triggerError(err instanceof ApiError ? err.message : 'No se pudo crear la Órbita.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmJoin = async () => {
    const joinedCode = codeChars.join('');
    if (joinedCode.length < 4) {
      triggerError('Completa los 6 caracteres del código.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.joinOrbit(joinedCode);
      setJustJoinedFlash(true);
      window.setTimeout(() => {
        onOrbitJoined(res.orbit, res.already_member);
        onClose();
      }, res.already_member ? 120 : 340);
    } catch (err) {
      triggerError(
        err instanceof ApiError ? err.message : 'No se pudo unir a esta Órbita.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleOpenManage = (orbit: OrbitInfo, e: React.MouseEvent) => {
    e.stopPropagation();
    soundEngine.playTap();
    setManagingOrbitId(orbit.id);
    setEditName(orbit.name);
    setEditType(orbit.orbit_type);
    setConfirmAction('none');
    setError('');
    setCopiedCode(false);
    setSubView('manage');
  };

  const handleSaveOrbitEdit = async () => {
    if (!managingOrbit) return;
    if (editName.trim().length < 2) {
      triggerError('Escribe un nombre válido.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await api.updateOrbit(managingOrbit.id, {
        name: editName.trim(),
        orbit_type: editType,
      });
      onOrbitUpdated(updated);
      soundEngine.playSaveRecuerdo();
    } catch (err) {
      triggerError(err instanceof ApiError ? err.message : 'No se pudo actualizar la Órbita.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateCode = async () => {
    if (!managingOrbit) return;
    setBusy(true);
    setError('');
    try {
      const updated = await api.regenerateOrbitCode(managingOrbit.id);
      onOrbitUpdated(updated);
      soundEngine.playCopyCode();
    } catch (err) {
      triggerError(err instanceof ApiError ? err.message : 'No se pudo regenerar el código.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveOrDelete = async (kind: 'leave' | 'delete') => {
    if (!managingOrbit) return;
    setBusy(true);
    setError('');
    try {
      const target = managingOrbit;
      const res =
        kind === 'leave'
          ? await api.leaveOrbit(target.id)
          : await api.deleteOrbit(target.id);
      onClose();
      onOrbitLeftOrDeleted(target, kind, res.backed_up_count);
    } catch (err) {
      triggerError(err instanceof ApiError ? err.message : 'No se pudo completar la acción.');
    } finally {
      setBusy(false);
    }
  };

  const handleClaimLegacy = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.claimLegacyAlbum(legacyName.trim() || 'Nuestra Órbita', legacyPin);
      setCreatedOrbit(res.orbit);
      onLegacyClaimed?.(res.orbit, res.migrated_count);
      setSubView('invite-ready');
    } catch (err) {
      triggerError(err instanceof ApiError ? err.message : 'No se pudo importar el álbum anterior.');
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen) return null;

  const backdropAlpha = dismissingOut
    ? 0
    : Math.max(0.18, 0.72 - Math.min(0.5, dragY / 420));

  const startSheetDrag = (e: React.PointerEvent, fromBody = false) => {
    if (dismissingOut) return;
    const bodyEl = cardRef.current?.querySelector<HTMLElement>('.orbits-body');
    if (fromBody) {
      if ((e.target as HTMLElement)?.closest?.('input, button, textarea, select')) return;
      if ((bodyEl?.scrollTop ?? 0) > 1) return;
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
      active: !fromBody,
    };
  };

  const moveSheetDrag = (e: React.PointerEvent) => {
    const st = dragRef.current;
    if (!st) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    const bodyEl = cardRef.current?.querySelector<HTMLElement>('.orbits-body');
    if (!st.active) {
      if (dy > 10 && Math.abs(dy) > Math.abs(dx) * 1.15 && (bodyEl?.scrollTop ?? 0) <= 1) {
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

  const endSheetDrag = (e?: React.PointerEvent) => {
    const st = dragRef.current;
    if (!st) return;
    const dy = e ? Math.max(0, e.clientY - st.y) : dragY;
    const vy = dy / Math.max(1, performance.now() - st.time);
    const wasActive = st.active;
    dragRef.current = null;
    if (wasActive && (dy > 90 || (dy > 40 && vy > 0.5))) {
      soundEngine.playTap();
      setDismissingOut(true);
      window.setTimeout(() => onClose(), 210);
    } else {
      setDragY(0);
    }
  };

  return (
    <div
      className="orbits-sheet-backdrop"
      style={{
        backgroundColor: `rgba(6, 10, 22, ${backdropAlpha.toFixed(2)})`,
        transition: dragY > 0 ? 'none' : 'background-color 0.22s ease',
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Mis Órbitas"
    >
      <div
        ref={cardRef}
        className={`orbits-floating-card ${dismissingOut ? 'gesture-dismiss-out' : ''}`}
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
        onPointerDown={(e) => startSheetDrag(e, true)}
        onPointerMove={moveSheetDrag}
        onPointerUp={endSheetDrag}
        onPointerCancel={() => endSheetDrag()}
      >
        {/* Drag Handle + Header */}
        <div
          className="orbits-drag-zone"
          onPointerDown={(e) => {
            e.stopPropagation();
            startSheetDrag(e, false);
          }}
          onPointerMove={moveSheetDrag}
          onPointerUp={endSheetDrag}
          onPointerCancel={() => endSheetDrag()}
        >
          <div className="modal-handle" />
          <header className="orbits-head">
            <div className="orbits-head-left">
              {subView !== 'list' && (
                <button
                  type="button"
                  className="orbits-back-btn"
                  onClick={() => {
                    soundEngine.playTap();
                    setError('');
                    setConfirmAction('none');
                    setSubView('list');
                  }}
                  aria-label="Volver a Mis Órbitas"
                >
                  <ArrowLeft size={17} strokeWidth={2} />
                </button>
              )}
              <h2>
                {subView === 'list' && 'Mis Órbitas'}
                {subView === 'create' && 'Crear una Órbita'}
                {subView === 'invite-ready' && 'Invita a tu Órbita'}
                {subView === 'join' && 'Unirme a una Órbita'}
                {subView === 'manage' && (managingOrbit?.name || 'Administrar Órbita')}
                {subView === 'claim-legacy' && 'Importar álbum previo'}
              </h2>
            </div>

            <button
              type="button"
              className="orbits-close-circle"
              onClick={() => {
                soundEngine.playTap();
                onClose();
              }}
              aria-label="Cerrar"
            >
              <X size={18} strokeWidth={2} />
            </button>
          </header>
        </div>

        {/* === SUBVIEW 1: LIFE360-STYLE LIST === */}
        {subView === 'list' && (
          <div className="orbits-body">
            {hasLegacyAlbum && (
              <button
                type="button"
                className="onb-legacy-banner compact"
                onClick={() => {
                  soundEngine.playTap();
                  setError('');
                  setSubView('claim-legacy');
                }}
              >
                <Orbit size={18} strokeWidth={1.85} className="accent-icon" />
                <div>
                  <strong>Importar tu álbum previo ({legacyCount} recuerdos)</strong>
                  <span>Conviértelo en tu primera Órbita Pareja con 1 toque</span>
                </div>
              </button>
            )}

            <div className="orbits-list">
              {/* Fixed First Item: Mi Álbum (Solo / Privado) */}
              <div
                className={`orbit-card-row ${
                  activeSpaceId === user.personal_space_id ? 'is-active' : ''
                }`}
                role="button"
                tabIndex={0}
                onClick={() => {
                  onSelectSpace(user.personal_space_id);
                  onClose();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectSpace(user.personal_space_id);
                    onClose();
                  }
                }}
              >
                <OrbitAvatarCluster isPersonal selfUser={user} />
                <div className="orbit-card-mid">
                  <div className="orbit-card-title-row">
                    <strong>Mi Álbum</strong>
                    <span className="orbit-private-chip">Privado</span>
                  </div>
                  <span className="orbit-card-sub">Solo para ti</span>
                </div>
                <div className="orbit-card-right">
                  {activeSpaceId === user.personal_space_id && (
                    <span className="orbit-active-dot" aria-label="Activo" />
                  )}
                </div>
              </div>

              {/* Shared Órbitas */}
              {orbits.map((orbit) => {
                const isActive = activeSpaceId === orbit.id;
                return (
                  <div
                    key={orbit.id}
                    className={`orbit-card-row ${isActive ? 'is-active' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      onSelectSpace(orbit.id);
                      onClose();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectSpace(orbit.id);
                        onClose();
                      }
                    }}
                  >
                    <OrbitAvatarCluster members={orbit.members} selfUser={user} />
                    <div className="orbit-card-mid">
                      <div className="orbit-card-title-row">
                        <strong>{orbit.name}</strong>
                        <span className={`orbit-type-tag type-${orbit.orbit_type}`}>
                          {orbit.orbit_type === 'pareja'
                            ? 'Pareja'
                            : orbit.orbit_type === 'amigos'
                            ? 'Amigos'
                            : orbit.orbit_type === 'familia'
                            ? 'Familia'
                            : orbit.orbit_type === 'trabajo'
                            ? 'Trabajo'
                            : 'Órbita'}
                        </span>
                      </div>
                      <span className="orbit-card-sub">
                        {formatMemberSubtitle(orbit, user.id)}
                      </span>
                    </div>
                    <div className="orbit-card-right">
                      <button
                        type="button"
                        className="orbit-more-btn"
                        onClick={(e) => handleOpenManage(orbit, e)}
                        aria-label={`Opciones de ${orbit.name}`}
                      >
                        <MoreHorizontal size={18} strokeWidth={2} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="orbits-privacy-caption">
              <ShieldCheck size={13} strokeWidth={1.85} />
              <span>Solo se comparten los recuerdos que elijas · nunca tu ubicación en vivo</span>
            </p>

            {/* Footer 2-column Action Grid */}
            <div className="orbits-footer-grid">
              <button
                type="button"
                className="orbits-btn-secondary"
                onClick={() => {
                  soundEngine.playTap();
                  setCodeChars(['', '', '', '', '', '']);
                  setPreview(null);
                  setError('');
                  setSubView('join');
                }}
              >
                Unirme a una Órbita
              </button>
              <button
                type="button"
                className="orbits-btn-primary"
                onClick={() => {
                  soundEngine.playTap();
                  setCreateType('pareja');
                  setCreateName('Pareja');
                  setError('');
                  setSubView('create');
                }}
              >
                Crear una Órbita
              </button>
            </div>
          </div>
        )}

        {/* === SUBVIEW 2: CREATE ÓRBITA === */}
        {subView === 'create' && (
          <form className="orbits-body orbits-subform" onSubmit={handleCreateOrbit}>
            <div className="form-group">
              <label>Tipo de Órbita</label>
              <div className="orbit-type-grid">
                {ORBIT_TYPES.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    className={`orbit-type-pill type-${t.key} ${createType === t.key ? 'active' : ''}`}
                    onClick={() => {
                      soundEngine.playChipTick();
                      setCreateType(t.key);
                      setCreateName(t.defaultName);
                    }}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
              {createType === 'pareja' && (
                <span className="field-hint">
                  Órbita íntima para máximo 2 personas · emblema orbital de 2 estrellas.
                </span>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="create-orbit-name">Nombre de la Órbita</label>
              <input
                id="create-orbit-name"
                type="text"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="Ej: Nuestros planes, Team Oficina..."
                maxLength={80}
              />
            </div>

            {error && (
              <p key={shakeKey} className="auth-error-msg field-shake">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="orbits-btn-primary full-width"
              disabled={busy}
            >
              {busy ? 'Creando Órbita...' : 'Crear una Órbita'}
            </button>
          </form>
        )}

        {/* === SUBVIEW 3: INVITE READY (After Create or Legacy Claim) === */}
        {subView === 'invite-ready' && createdOrbit && (
          <div className="orbits-body orbits-invite-ready">
            <div className="invite-code-box">
              <span className="invite-kicker">CÓDIGO DE INVITACIÓN • {createdOrbit.name.toUpperCase()}</span>
              <strong className="invite-code-big tabular">{createdOrbit.invite_code_formatted}</strong>
              <p>Comparte este código o enlace para que se unan con un toque.</p>

              <div className="invite-action-row">
                <button
                  type="button"
                  className={`invite-copy-btn ${copiedCode ? 'is-copied' : ''}`}
                  onClick={() =>
                    handleCopyInvite(createdOrbit.invite_code_formatted, createdOrbit.invite_code)
                  }
                >
                  {copiedCode ? <Check size={15} strokeWidth={2.3} /> : <Copy size={15} strokeWidth={1.85} />}
                  <span>{copiedCode ? '¡Copiado!' : 'Copiar código'}</span>
                </button>

                <button
                  type="button"
                  className="invite-share-btn"
                  onClick={() => handleShareInvite(createdOrbit)}
                >
                  <Share2 size={15} strokeWidth={1.85} />
                  <span>Compartir enlace</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              className="orbits-btn-primary full-width"
              onClick={() => {
                soundEngine.playTap();
                onSelectSpace(createdOrbit.id);
                onClose();
              }}
            >
              Ir al Álbum de {createdOrbit.name}
            </button>
          </div>
        )}

        {/* === SUBVIEW 4: JOIN ÓRBITA (6-box code + Preview) === */}
        {subView === 'join' && (
          <div className="orbits-body orbits-join-body">
            <p className="muted-sub">
              Ingresa o pega el código de 6 caracteres que te compartieron:
            </p>

            <div
              key={shakeKey > 0 ? `join-err-${shakeKey}` : 'join-boxes'}
              className={`code-6-grid ${shakeKey > 0 && error ? 'field-shake' : ''}`}
            >
              {codeChars.map((ch, idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    boxRefs.current[idx] = el;
                  }}
                  type="text"
                  inputMode="text"
                  autoCapitalize="characters"
                  className={`code-char-box tabular ${ch ? 'is-filled' : ''} ${
                    bouncedBox === idx ? 'is-bouncing' : ''
                  }`}
                  value={ch}
                  onChange={(e) => handleCodeChange(idx, e.target.value)}
                  onKeyDown={(e) => handleCodeKeyDown(idx, e)}
                  maxLength={7}
                  aria-label={`Carácter ${idx + 1} del código`}
                />
              ))}
            </div>

            {loadingPreview && <p className="muted-sub center-text">Buscando Órbita...</p>}

            {error && <p className="auth-error-msg center-text">{error}</p>}

            {preview && (
              <div className={`orbit-preview-card ${justJoinedFlash ? 'is-joined-flash' : ''}`}>
                <OrbitAvatarCluster members={preview.orbit.members} selfUser={user} />
                <div className="orbit-preview-info">
                  <strong>{preview.orbit.name}</strong>
                  <span>
                    {preview.orbit.member_count}{' '}
                    {preview.orbit.member_count === 1 ? 'integrante' : 'integrantes'} ·{' '}
                    {preview.orbit.orbit_type.charAt(0).toUpperCase() +
                      preview.orbit.orbit_type.slice(1)}
                  </span>
                </div>
              </div>
            )}

            <button
              type="button"
              className="orbits-btn-primary full-width"
              disabled={busy || loadingPreview || !preview || preview.is_full}
              onClick={handleConfirmJoin}
            >
              {busy
                ? 'Entrando...'
                : preview?.already_member
                ? `Ir a ${preview.orbit.name}`
                : 'Unirme a la Órbita'}
            </button>
          </div>
        )}

        {/* === SUBVIEW 5: MANAGE ÓRBITA (•••) === */}
        {subView === 'manage' && managingOrbit && (
          <div className="orbits-body orbits-manage-body">
            {/* Invite Code Strip */}
            <div className="invite-code-box compact">
              <div className="manage-code-top">
                <div>
                  <span className="invite-kicker">CÓDIGO DE INVITACIÓN</span>
                  <strong className="invite-code-med tabular">
                    {managingOrbit.invite_code_formatted}
                  </strong>
                </div>
                <div className="manage-code-btns">
                  <button
                    type="button"
                    className={`icon-btn ${copiedCode ? 'active-copy' : ''}`}
                    onClick={() =>
                      handleCopyInvite(managingOrbit.invite_code_formatted, managingOrbit.invite_code)
                    }
                    aria-label="Copiar código"
                  >
                    {copiedCode ? <Check size={16} strokeWidth={2.2} /> : <Copy size={16} strokeWidth={1.85} />}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => handleShareInvite(managingOrbit)}
                    aria-label="Compartir enlace"
                  >
                    <Share2 size={16} strokeWidth={1.85} />
                  </button>
                  {managingOrbit.is_admin && (
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={busy}
                      onClick={handleRegenerateCode}
                      aria-label="Regenerar código"
                      title="Regenerar código"
                    >
                      <RefreshCw size={15} strokeWidth={1.85} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Members List */}
            <div className="manage-members-box">
              <span className="manage-section-label">
                Integrantes ({managingOrbit.member_count})
              </span>
              <div className="manage-members-list">
                {managingOrbit.members.map((m) => (
                  <div key={m.user_id} className="manage-member-row">
                    <UserAvatar
                      name={m.display_name}
                      avatar={m.avatar}
                      color={m.avatar_color}
                      size={32}
                    />
                    <span className="manage-member-name">
                      {m.display_name} {m.user_id === user.id ? '(tú)' : ''}
                    </span>
                    {m.role === 'admin' ? (
                      <span className="manage-admin-pill">
                        <Crown size={11} strokeWidth={2} /> Admin
                      </span>
                    ) : (
                      <span className="manage-member-pill">Miembro</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Admin Edit Name & Type */}
            {managingOrbit.is_admin && confirmAction === 'none' && (
              <div className="manage-edit-box">
                <span className="manage-section-label">Editar Órbita</span>
                <div className="manage-edit-row">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={80}
                  />
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    disabled={busy}
                    onClick={handleSaveOrbitEdit}
                  >
                    Guardar
                  </button>
                </div>
                <div className="orbit-type-grid compact">
                  {ORBIT_TYPES.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      className={`orbit-type-pill type-${t.key} ${editType === t.key ? 'active' : ''}`}
                      onClick={() => {
                        soundEngine.playChipTick();
                        setEditType(t.key);
                      }}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {error && (
              <p key={shakeKey} className="auth-error-msg field-shake">
                {error}
              </p>
            )}

            {/* Leave / Delete Confirmation Zone */}
            {confirmAction === 'none' ? (
              <div className="manage-danger-actions">
                <button
                  type="button"
                  className="btn-ghost full-width manage-leave-btn"
                  onClick={() => {
                    soundEngine.playTap();
                    setConfirmAction('leave');
                  }}
                >
                  <LogOut size={15} strokeWidth={1.85} /> Salir de la Órbita
                </button>
                {managingOrbit.is_admin && (
                  <button
                    type="button"
                    className="btn-danger-soft full-width"
                    onClick={() => {
                      soundEngine.playTap();
                      setConfirmAction('delete');
                    }}
                  >
                    <Trash2 size={15} strokeWidth={1.85} /> Eliminar Órbita
                  </button>
                )}
              </div>
            ) : (
              <div className="manage-confirm-box">
                <strong>
                  {confirmAction === 'leave'
                    ? `¿Salir de "${managingOrbit.name}"?`
                    : `¿Eliminar la Órbita "${managingOrbit.name}"?`}
                </strong>
                <p>
                  {confirmAction === 'leave'
                    ? 'Tus recuerdos propios se respaldarán automáticamente en Mi Álbum sin duplicados antes de salir.'
                    : 'Se eliminará para todos los integrantes. Cada miembro conservará una copia de sus propios recuerdos en Mi Álbum.'}
                </p>
                <div className="orbits-footer-grid">
                  <button
                    type="button"
                    className="orbits-btn-secondary"
                    disabled={busy}
                    onClick={() => setConfirmAction('none')}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="orbits-btn-danger"
                    disabled={busy}
                    onClick={() => handleLeaveOrDelete(confirmAction)}
                  >
                    {busy
                      ? 'Procesando...'
                      : confirmAction === 'leave'
                      ? 'Sí, salir'
                      : 'Sí, eliminar'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* === SUBVIEW 6: CLAIM LEGACY ALBUM === */}
        {subView === 'claim-legacy' && (
          <form className="orbits-body orbits-subform" onSubmit={handleClaimLegacy}>
            <p className="muted-sub">
              Tus <strong>{legacyCount} recuerdos anteriores</strong> se moverán a una nueva Órbita
              Pareja con código de invitación para compartir.
            </p>
            <div className="form-group">
              <label>Nombre de la Órbita</label>
              <input
                type="text"
                value={legacyName}
                onChange={(e) => setLegacyName(e.target.value)}
                placeholder="Ej: Nuestra Órbita"
              />
            </div>
            {legacyPinRequired && (
              <div className="form-group">
                <label>PIN anterior de Dorulet</label>
                <div className="pw-inline-wrap">
                  <input
                    type={showLegacyPin ? 'text' : 'password'}
                    inputMode="numeric"
                    value={legacyPin}
                    onChange={(e) => setLegacyPin(e.target.value)}
                    placeholder="Ej: 2026"
                  />
                  <button
                    type="button"
                    className="pw-inline-eye"
                    onClick={() => {
                      soundEngine.playChipTick();
                      setShowLegacyPin((s) => !s);
                    }}
                    aria-label={showLegacyPin ? 'Ocultar PIN' : 'Ver PIN'}
                  >
                    {showLegacyPin ? <EyeOff size={15} strokeWidth={1.85} /> : <Eye size={15} strokeWidth={1.85} />}
                  </button>
                </div>
              </div>
            )}
            {error && (
              <p key={shakeKey} className="auth-error-msg field-shake">
                {error}
              </p>
            )}
            <button type="submit" className="orbits-btn-primary full-width" disabled={busy}>
              {busy ? 'Importando...' : 'Importar a mi Órbita'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
