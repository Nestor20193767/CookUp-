import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { Experience } from '../types';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';

interface DoruDeleteSheetProps {
  experience: Experience | null;
  onKeep: () => void;
  onConfirmDelete: (exp: Experience) => void;
}

const ES_MONTHS: Record<string, string> = {
  '01': 'enero',
  '02': 'febrero',
  '03': 'marzo',
  '04': 'abril',
  '05': 'mayo',
  '06': 'junio',
  '07': 'julio',
  '08': 'agosto',
  '09': 'septiembre',
  '10': 'octubre',
  '11': 'noviembre',
  '12': 'diciembre',
};

function formatMonthYear(fecha: string): string {
  if (!fecha || fecha.length < 7) return 'tu archivo';
  const [y, m] = fecha.split('-');
  return `${ES_MONTHS[m] || m} ${y}`;
}

export const DoruDeleteSheet: React.FC<DoruDeleteSheetProps> = ({
  experience,
  onKeep,
  onConfirmDelete,
}) => {
  const [dragY, setDragY] = useState(0);
  const [dismissingOut, setDismissingOut] = useState(false);
  const dragStartRef = useRef<{ y: number; time: number } | null>(null);

  useEffect(() => {
    setDragY(0);
    setDismissingOut(false);
    if (!experience) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    // Soft warning haptic when opening Doru delete confirmation
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([18, 36]);
      }
    } catch {
      // ignore
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onKeep();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
    };
  }, [experience, onKeep]);

  if (!experience) return null;

  return (
    <div
      className="modal-backdrop delete-sheet-backdrop"
      style={dragY > 0 ? { backgroundColor: `rgba(2, 6, 23, ${Math.max(0.2, 0.68 - dragY / 420).toFixed(2)})` } : undefined}
      onClick={onKeep}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`doru-delete-sheet ${dismissingOut ? 'gesture-dismiss-out' : ''}`}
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
                transform: `translate3d(0, ${dragY}px, 0) scale(${Math.max(0.94, 1 - dragY / 1800).toFixed(3)})`,
              }
            : { transition: 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)' }
        }
        onPointerDown={(e) => {
          if (dismissingOut || (e.target as HTMLElement)?.closest?.('button')) return;
          dragStartRef.current = { y: e.clientY, time: performance.now() };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
        onPointerMove={(e) => {
          if (!dragStartRef.current) return;
          setDragY(Math.max(0, e.clientY - dragStartRef.current.y));
        }}
        onPointerUp={(e) => {
          if (!dragStartRef.current) return;
          const dy = Math.max(0, e.clientY - dragStartRef.current.y);
          const vy = dy / Math.max(1, performance.now() - dragStartRef.current.time);
          dragStartRef.current = null;
          if (dy > 90 || (dy > 38 && vy > 0.5)) {
            soundEngine.playTap();
            setDismissingOut(true);
            window.setTimeout(() => {
              onKeep();
            }, 220);
          } else {
            setDragY(0);
          }
        }}
        onPointerCancel={() => {
          dragStartRef.current = null;
          setDragY(0);
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-handle" />
        <button
          type="button"
          className="icon-btn delete-sheet-close"
          onClick={onKeep}
          aria-label="Cerrar"
        >
          <X size={18} strokeWidth={1.75} />
        </button>

        <div className="doru-delete-mark">
          <DoruletLogo size={42} mode="static" className="doru-dimmed-logo" />
        </div>

        <h3>¿Eliminar este Doru?</h3>
        <p className="tabular">
          <strong>{experience.nombre}</strong> tiene{' '}
          <strong>{experience.puntaje.toFixed(1)}/10</strong> y forma parte de tus Dorus de{' '}
          {formatMonthYear(experience.fecha)}.
        </p>

        <div className="doru-delete-actions">
          <button type="button" className="btn-gold full-width" onClick={onKeep}>
            Conservar
          </button>
          <button
            type="button"
            className="btn-delete-subtle full-width"
            onClick={() => onConfirmDelete(experience)}
          >
            Sí, eliminar
          </button>
        </div>
      </div>
    </div>
  );
};
