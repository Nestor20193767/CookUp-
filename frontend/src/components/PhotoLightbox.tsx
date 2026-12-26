import React, { useEffect, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Coins, MapPin, Star, X } from 'lucide-react';
import type { Experience } from '../types';
import { parsePhotos } from '../utils/photos';
import { AppIcon } from './AppIcon';

interface PhotoLightboxProps {
  experience: Experience | null;
  initialIndex?: number;
  onClose: () => void;
}

export const PhotoLightbox: React.FC<PhotoLightboxProps> = ({
  experience,
  initialIndex = 0,
  onClose,
}) => {
  const photos = parsePhotos(experience?.foto);
  const [index, setIndex] = useState(initialIndex);

  useEffect(() => {
    setIndex(Math.min(initialIndex, Math.max(0, photos.length - 1)));
  }, [experience?.id, initialIndex, photos.length]);

  useEffect(() => {
    if (!experience) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && photos.length > 1) {
        setIndex((i) => (i + 1) % photos.length);
      }
      if (e.key === 'ArrowLeft' && photos.length > 1) {
        setIndex((i) => (i - 1 + photos.length) % photos.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [experience, onClose, photos.length]);

  if (!experience || photos.length === 0) return null;

  const activePhoto = photos[index] || photos[0];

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
          <img src={activePhoto} alt={experience.nombre} />

          {photos.length > 1 && (
            <>
              <button
                type="button"
                className="lightbox-nav-btn lightbox-nav-prev"
                onClick={() => setIndex((i) => (i - 1 + photos.length) % photos.length)}
                aria-label="Foto anterior"
              >
                <ChevronLeft size={20} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                className="lightbox-nav-btn lightbox-nav-next"
                onClick={() => setIndex((i) => (i + 1) % photos.length)}
                aria-label="Siguiente foto"
              >
                <ChevronRight size={20} strokeWidth={1.75} />
              </button>
              <span className="lightbox-counter tabular">
                {index + 1} / {photos.length}
              </span>
            </>
          )}

          <div className="lightbox-score tabular">
            <Star size={14} strokeWidth={1.75} fill="currentColor" /> {experience.puntaje.toFixed(1)} / 10
          </div>
        </div>

        {photos.length > 1 && (
          <div className="lightbox-dots">
            {photos.map((_, i) => (
              <button
                key={i}
                type="button"
                className={`boot-dot ${i === index ? 'active' : ''}`}
                onClick={() => setIndex(i)}
                aria-label={`Ver foto ${i + 1}`}
              />
            ))}
          </div>
        )}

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
