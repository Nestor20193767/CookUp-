import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Bell,
  CheckCheck,
  Clock,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { NotificationItem } from '../types';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';

interface NotificationCenterSheetProps {
  isOpen: boolean;
  items: NotificationItem[];
  unreadCount: number;
  onClose: () => void;
  onMarkAllRead: () => void;
  onDeleteItem: (item: NotificationItem) => void;
  onClearAll: () => void;
  onSelectItem: (item: NotificationItem) => void;
}

function formatRelativeTime(iso: string): string {
  if (!iso) return '';
  const dt = new Date(iso.replace(' ', 'T') + (iso.endsWith('Z') ? '' : 'Z'));
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  const diffMin = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 60000));
  if (diffMin < 1) return 'Ahora';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Hace ${diffHr} h`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Ayer';
  if (diffDays < 7) return `Hace ${diffDays} días`;
  return iso.slice(0, 10);
}

/** Individual Swipe-Left-to-Delete Notification Row with 1-tap Trash fallback */
const SwipeableNotificationRow: React.FC<{
  item: NotificationItem;
  onSelect: (item: NotificationItem) => void;
  onDelete: (item: NotificationItem) => void;
}> = ({ item, onSelect, onDelete }) => {
  const [offsetX, setOffsetX] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [collapsing, setCollapsing] = useState(false);

  const swipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    locked: 'none' | 'x' | 'y';
  } | null>(null);
  const suppressClickRef = useRef(0);

  const triggerAnimatedDelete = () => {
    if (exiting) return;
    soundEngine.playDeleteRecuerdo();
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
    } catch {
      // ignore
    }
    setExiting(true);
    window.setTimeout(() => setCollapsing(true), 170);
    window.setTimeout(() => onDelete(item), 360);
  };

  const isDoru = item.kind === 'doru' || item.kind === 'nostalgia';

  return (
    <div className={`notif-row-collapse ${collapsing ? 'is-collapsed' : ''}`}>
      <div className="notif-row-collapse-inner">
        <div className="notif-swipe-shell">
          {/* Coral Delete Reveal Layer behind the card */}
          <div
            className="notif-swipe-delete-bg"
            style={{ opacity: Math.min(1, Math.abs(offsetX) / 68) }}
            aria-hidden="true"
          >
            <Trash2 size={17} strokeWidth={2} />
            <span>Eliminar</span>
          </div>

          <div
            className={`notif-row ${!item.is_read ? 'is-unread' : ''} ${
              isDoru ? 'is-doru' : ''
            } ${exiting ? 'notif-row-exiting' : ''}`}
            style={
              !exiting && offsetX !== 0
                ? {
                    transform: `translate3d(${offsetX}px, 0, 0)`,
                    transition: 'none',
                  }
                : undefined
            }
            onPointerDown={(e) => {
              if (exiting || (e.target as HTMLElement)?.closest?.('.notif-delete-btn')) return;
              swipeRef.current = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                locked: 'none',
              };
            }}
            onPointerMove={(e) => {
              const st = swipeRef.current;
              if (!st || st.pointerId !== e.pointerId) return;
              const dx = e.clientX - st.startX;
              const dy = e.clientY - st.startY;

              if (st.locked === 'none' && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
                if (dx < 0 && Math.abs(dx) > Math.abs(dy) * 1.15) {
                  st.locked = 'x';
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                } else {
                  st.locked = 'y';
                  return;
                }
              }

              if (st.locked === 'x') {
                setOffsetX(Math.min(0, Math.max(-140, dx)));
              }
            }}
            onPointerUp={(e) => {
              const st = swipeRef.current;
              if (!st || st.pointerId !== e.pointerId) return;
              const locked = st.locked;
              swipeRef.current = null;
              try {
                if (e.currentTarget.hasPointerCapture(st.pointerId)) {
                  e.currentTarget.releasePointerCapture(st.pointerId);
                }
              } catch {
                // ignore
              }
              if (locked === 'x') {
                suppressClickRef.current = performance.now() + 260;
                if (offsetX <= -80) {
                  triggerAnimatedDelete();
                } else {
                  setOffsetX(0);
                }
              }
            }}
            onPointerCancel={() => {
              swipeRef.current = null;
              setOffsetX(0);
            }}
            onClick={() => {
              if (exiting || performance.now() < suppressClickRef.current) return;
              soundEngine.playTap();
              onSelect(item);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                soundEngine.playTap();
                onSelect(item);
              }
            }}
          >
            <div className={`notif-row-icon kind-${item.kind}`}>
              {isDoru ? (
                <DoruletLogo size={20} mode="static" />
              ) : item.kind === 'achievement' ? (
                <Award size={18} strokeWidth={1.85} />
              ) : item.kind === 'wrapped' ? (
                <Sparkles size={18} strokeWidth={1.85} />
              ) : (
                <Star size={17} strokeWidth={1.85} />
              )}
            </div>

            <div className="notif-row-body">
              <div className="notif-row-top">
                <strong>{item.title}</strong>
                {item.score != null && (
                  <span className={`notif-score-pill tabular ${isDoru ? 'is-doru' : ''}`}>
                    {item.score.toFixed(1)}
                  </span>
                )}
              </div>
              <p>{item.body}</p>
              <span className="notif-row-time">
                <Clock size={11} strokeWidth={1.75} /> {formatRelativeTime(item.created_at)}
              </span>
            </div>

            <div className="notif-row-right">
              {!item.is_read && <span className="notif-unread-dot" aria-label="Sin leer" />}
              <button
                type="button"
                className="notif-delete-btn"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  triggerAnimatedDelete();
                }}
                aria-label="Eliminar notificación"
                title="Eliminar"
              >
                <Trash2 size={14} strokeWidth={1.85} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const NotificationCenterSheet: React.FC<NotificationCenterSheetProps> = ({
  isOpen,
  items,
  unreadCount,
  onClose,
  onMarkAllRead,
  onDeleteItem,
  onClearAll,
  onSelectItem,
}) => {
  const [dragY, setDragY] = useState(0);
  const [dismissingOut, setDismissingOut] = useState(false);
  const dragRef = useRef<{ y: number; time: number } | null>(null);

  useEffect(() => {
    setDragY(0);
    setDismissingOut(false);
    if (!isOpen) return;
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
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const backdropAlpha = dismissingOut
    ? 0
    : Math.max(0.2, 0.7 - Math.min(0.5, dragY / 420));

  return (
    <div
      className="modal-backdrop notif-sheet-backdrop"
      style={{
        backgroundColor: `rgba(2, 6, 23, ${backdropAlpha.toFixed(2)})`,
        transition: dragY > 0 ? 'none' : 'background-color 0.22s ease',
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Centro de novedades"
    >
      <div
        className={`modal-sheet notif-center-sheet ${dismissingOut ? 'gesture-dismiss-out' : ''}`}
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
          onPointerDown={(e) => {
            if ((e.target as HTMLElement)?.closest?.('button')) return;
            dragRef.current = { y: e.clientY, time: performance.now() };
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }}
          onPointerMove={(e) => {
            if (!dragRef.current) return;
            setDragY(Math.max(0, e.clientY - dragRef.current.y));
          }}
          onPointerUp={(e) => {
            if (!dragRef.current) return;
            const dy = Math.max(0, e.clientY - dragRef.current.y);
            const vy = dy / Math.max(1, performance.now() - dragRef.current.time);
            dragRef.current = null;
            if (dy > 90 || (dy > 40 && vy > 0.5)) {
              soundEngine.playTap();
              setDismissingOut(true);
              window.setTimeout(() => onClose(), 220);
            } else {
              setDragY(0);
            }
          }}
          onPointerCancel={() => {
            dragRef.current = null;
            setDragY(0);
          }}
        >
          <div className="modal-handle" />
          <header className="modal-header">
            <div>
              <h2 className="heading-with-icon">
                <Bell size={18} strokeWidth={1.75} className="accent-icon" />
                Novedades
              </h2>
              <p>Desliza a la izquierda para eliminar</p>
            </div>
            <div className="notif-head-actions">
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="notif-mark-all-btn"
                  onClick={() => {
                    soundEngine.playChipTick();
                    onMarkAllRead();
                  }}
                >
                  <CheckCheck size={13} strokeWidth={2} />
                  <span>Leído</span>
                </button>
              )}
              {items.length > 1 && (
                <button
                  type="button"
                  className="notif-clear-all-btn"
                  onClick={() => {
                    soundEngine.playTap();
                    onClearAll();
                  }}
                >
                  <Trash2 size={13} strokeWidth={1.9} />
                  <span>Limpiar todo</span>
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                onClick={onClose}
                aria-label="Cerrar novedades"
              >
                <X size={20} strokeWidth={1.75} />
              </button>
            </div>
          </header>
        </div>

        <div className="notif-list-scroll">
          {items.length === 0 ? (
            <div className="notif-empty-state">
              <DoruletLogo size={42} mode="static" />
              <strong>Sin novedades por ahora</strong>
              <p>
                Aquí verás los nuevos recuerdos de tu Álbum, Dorus, logros desbloqueados y avisos
                de Wrapped.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <SwipeableNotificationRow
                key={item.id}
                item={item}
                onSelect={onSelectItem}
                onDelete={onDeleteItem}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
};
