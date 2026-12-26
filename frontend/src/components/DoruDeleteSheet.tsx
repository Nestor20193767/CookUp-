import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { Experience } from '../types';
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
  useEffect(() => {
    if (!experience) return;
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
    return () => window.removeEventListener('keydown', onKey);
  }, [experience, onKeep]);

  if (!experience) return null;

  return (
    <div className="modal-backdrop delete-sheet-backdrop" onClick={onKeep} role="dialog" aria-modal="true">
      <div className="doru-delete-sheet" onClick={(e) => e.stopPropagation()}>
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
