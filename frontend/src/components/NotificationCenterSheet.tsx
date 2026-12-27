import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Bell,
  CheckCheck,
  Clock,
  Sparkles,
  Star,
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

export const NotificationCenterSheet: React.FC<NotificationCenterSheetProps> = ({
  isOpen,
  items,
  unreadCount,
  onClose,
  onMarkAllRead,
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
              <p>Recuerdos nuevos, logros y tu Wrapped</p>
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
                  <CheckCheck size={14} strokeWidth={2} />
                  <span>Leído</span>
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
                Aquí verás los nuevos recuerdos, Dorus, logros desbloqueados y avisos de Wrapped.
              </p>
            </div>
          ) : (
            items.map((item) => {
              const isDoru = item.kind === 'doru' || item.kind === 'nostalgia';
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`notif-row ${!item.is_read ? 'is-unread' : ''} ${
                    isDoru ? 'is-doru' : ''
                  }`}
                  onClick={() => {
                    soundEngine.playTap();
                    onSelectItem(item);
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

                  {!item.is_read && <span className="notif-unread-dot" aria-label="Sin leer" />}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
