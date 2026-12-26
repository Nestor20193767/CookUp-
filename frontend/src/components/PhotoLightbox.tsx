import React, { useEffect } from 'react';
import { Calendar, Coins, MapPin, Star, X } from 'lucide-react';
import type { Experience } from '../types';
import { AppIcon } from './AppIcon';

interface PhotoLightboxProps {
  experience: Experience | null;
  onClose: () => void;
}

export const PhotoLightbox: React.FC<PhotoLightboxProps> = ({ experience, onClose }) => {
  useEffect(() => {
    if (!experience) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [experience, onClose]);

  if (!experience || !experience.foto) return null;

  return (
    <div className="lightbox-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="lightbox-close"
          onClick={onClose}
          aria-label="Cerrar foto"
        >
          <X size={20} strokeWidth={1.75} />
        </button>

        <div className="lightbox-img-wrap">
          <img src={experience.foto} alt={experience.nombre} />
          <div className="lightbox-score tabular">
            <Star size={14} strokeWidth={1.75} fill="currentColor" /> {experience.puntaje.toFixed(1)} / 10
          </div>
        </div>

        <div className="lightbox-info">
          <h3>{experience.nombre}</h3>
          <div className="lightbox-meta">
            <span>
              <AppIcon name={experience.category_icon} size={13} /> {experience.categoria}
            </span>
            <span className="tabular">
              <Calendar size={13} strokeWidth={1.75} /> {experience.fecha}
            </span>
            {experience.direccion && (
              <span>
                <MapPin size={13} strokeWidth={1.75} /> {experience.direccion}
              </span>
            )}
            {experience.monto != null && (
              <span className="tabular">
                <Coins size={13} strokeWidth={1.75} /> {experience.moneda === 'USD' ? '$' : 'S/'}{' '}
                {experience.monto.toFixed(2)}
              </span>
            )}
          </div>
          {experience.comentarios && (
            <p className="lightbox-quote">“{experience.comentarios}”</p>
          )}
        </div>
      </div>
    </div>
  );
};
