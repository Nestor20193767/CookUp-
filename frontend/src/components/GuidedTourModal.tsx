import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Compass,
  Orbit,
  Plus,
  Settings,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';

export type GuidedTourTrack = 'album' | 'orbit';

const TOUR_ALBUM_KEY = 'dorulet_tour_album_done_v1';
const TOUR_ORBIT_KEY = 'dorulet_tour_orbit_done_v1';

export function hasCompletedTour(track: GuidedTourTrack): boolean {
  try {
    return localStorage.getItem(track === 'album' ? TOUR_ALBUM_KEY : TOUR_ORBIT_KEY) === '1';
  } catch {
    return true;
  }
}

export function markTourCompleted(track: GuidedTourTrack): void {
  try {
    localStorage.setItem(track === 'album' ? TOUR_ALBUM_KEY : TOUR_ORBIT_KEY, '1');
  } catch {
    // ignore
  }
}

interface GuidedTourModalProps {
  track: GuidedTourTrack | null;
  orbitName?: string;
  onClose: () => void;
}

interface TourStep {
  kicker: string;
  title: string;
  body: string;
  visual: React.ReactNode;
}

export const GuidedTourModal: React.FC<GuidedTourModalProps> = ({
  track,
  orbitName = 'tu Órbita',
  onClose,
}) => {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (track) {
      setStepIdx(0);
    }
  }, [track]);

  useEffect(() => {
    if (!track) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [track]);

  if (!track) return null;

  const albumSteps: TourStep[] = [
    {
      kicker: 'GUÍA RÁPIDA · 1 DE 4',
      title: 'Bienvenido a tu Álbum privado',
      body: 'Dorulet es tu diario visual para guardar restaurantes, cafés, viajes, citas y lugares que quieres recordar. Para crear tu primer recuerdo solo toca el botón dorado + en el centro de la barra inferior.',
      visual: (
        <div className="tour-visual-stage">
          <div className="tour-fab-demo">
            <Plus size={26} strokeWidth={2.5} />
          </div>
          <div className="tour-pill-row">
            <span>Foto HD</span>
            <span>Ubicación</span>
            <span>Puntaje 1–10</span>
          </div>
          <p className="tour-visual-hint">
            Puedes deslizar la barra o escribir el número exacto tocando la nota.
          </p>
        </div>
      ),
    },
    {
      kicker: 'GUÍA RÁPIDA · 2 DE 4',
      title: '¿Qué es un Recuerdo y qué es un DORU?',
      body: 'No todas las salidas son iguales. Las experiencias de 1.0 a 8.9 se guardan como Recuerdos normales. Cuando algo te enamora y lo calificas de 9.0 a 10.0, se convierte en un DORU: tu sello dorado para momentos inolvidables.',
      visual: (
        <div className="tour-visual-stage tour-compare-grid">
          <div className="tour-compare-card">
            <span className="tour-badge-normal">Recuerdo · 7.8</span>
            <strong>Buen lugar</strong>
            <small>Queda guardado en tu historial y mapa.</small>
          </div>
          <div className="tour-compare-card is-doru">
            <span className="tour-badge-doru">
              <DoruletLogo size={13} mode="static" /> DORU · 9.5
            </span>
            <strong>Inolvidable</strong>
            <small>Gana borde dorado, estrella en el mapa y destaca en tu Wrapped.</small>
          </div>
        </div>
      ),
    },
    {
      kicker: 'GUÍA RÁPIDA · 3 DE 4',
      title: 'Dónde encontrar cada cosa',
      body: 'Toda la app vive en 4 secciones simples abajo: tu Álbum con filtros y Brújula, el Mapa con tu Constelación, tu Wrapped con logros y tus Ajustes.',
      visual: (
        <div className="tour-nav-guide">
          <div className="tour-nav-item">
            <Trophy size={16} className="accent-icon" />
            <div>
              <strong>Álbum</strong>
              <span>Lista, Grilla o Calendario, Próximos Destinos (por probar) y Brújula (elige por ti).</span>
            </div>
          </div>
          <div className="tour-nav-item">
            <BarChart3 size={16} className="indigo-icon" />
            <div>
              <strong>Mapa</strong>
              <span>Tus lugares en el mapa y tu Constelación conectando tus puntos en km.</span>
            </div>
          </div>
          <div className="tour-nav-item">
            <Sparkles size={16} className="coral-icon" />
            <div>
              <strong>Wrapped</strong>
              <span>Resumen estilo Story mensual/anual y 50 medallas coleccionables.</span>
            </div>
          </div>
          <div className="tour-nav-item">
            <Settings size={16} />
            <div>
              <strong>Ajustes</strong>
              <span>Moneda, idioma, notificaciones y volver a ver este tutorial cuando quieras.</span>
            </div>
          </div>
        </div>
      ),
    },
    {
      kicker: 'GUÍA RÁPIDA · 4 DE 4',
      title: '¿Solo o con tu pareja / amigos?',
      body: 'Tu Mi Álbum es 100% privado. Cuando quieras compartir recuerdos con alguien, toca la píldora superior (Mi Álbum ▾) para crear o unirte a una Órbita compartida con un código o enlace.',
      visual: (
        <div className="tour-visual-stage">
          <div className="tour-orbit-pill-demo">
            <Orbit size={15} className="accent-icon" />
            <span>Mi Álbum ▾</span>
          </div>
          <p className="tour-visual-hint">
            Puedes tener tu álbum personal y varias Órbitas (Pareja, Amigos, Familia) por separado.
          </p>
        </div>
      ),
    },
  ];

  const orbitSteps: TourStep[] = [
    {
      kicker: 'GUÍA DE ÓRBITAS · 1 DE 3',
      title: `Estás en ${orbitName}`,
      body: 'Una Órbita es un álbum compartido en tiempo real. Todos ven los recuerdos, el Mapa y el Wrapped del grupo, pero cada persona edita o elimina solo lo que subió y conserva su Mi Álbum privado aparte.',
      visual: (
        <div className="tour-visual-stage">
          <div className="tour-orbit-pill-demo is-orbit">
            <Orbit size={16} className="coral-icon" />
            <span>{orbitName}</span>
          </div>
          <div className="tour-pill-row">
            <span>Álbum compartido</span>
            <span>Mapa grupal</span>
            <span>Wrapped Blend</span>
          </div>
        </div>
      ),
    },
    {
      kicker: 'GUÍA DE ÓRBITAS · 2 DE 3',
      title: '¿Para qué sirve Sincronía?',
      body: 'Cuando salen juntos y no quieren influenciarse con la nota, abran Sincronía: cada uno califica y deja su comentario en secreto. Desde 2 votos (aunque el grupo sea más grande) despejan el Polvo Estelar y crean el recuerdo ya con el promedio y las opiniones de todos.',
      visual: (
        <div className="tour-visual-stage">
          <div className="tour-sync-demo">
            <Swords size={22} className="coral-icon" />
            <div>
              <strong>Voto + comentario secreto</strong>
              <small>Desde 2 votos → Polvo Estelar → Recuerdo listo con los comentarios de cada uno</small>
            </div>
          </div>
        </div>
      ),
    },
    {
      kicker: 'GUÍA DE ÓRBITAS · 3 DE 3',
      title: 'Participantes y “Pasajeros”',
      body: 'Al crear un recuerdo o cerrar una Sincronía puedes tocar los perfiles de los integrantes de la Órbita que fueron y anotar Pasajeros (familia, amigos o compañeros fuera de la Órbita).',
      visual: (
        <div className="tour-visual-stage">
          <div className="tour-pill-row">
            <span className="is-gold">
              <Users size={12} /> Perfiles de la Órbita
            </span>
            <span>
              <Compass size={12} /> + Pasajeros externos
            </span>
          </div>
          <p className="tour-visual-hint">
            Si vienes desde Sincronía, los participantes y sus comentarios se cargan solos.
          </p>
        </div>
      ),
    },
  ];

  const steps = track === 'album' ? albumSteps : orbitSteps;
  const current = steps[stepIdx] || steps[0];
  const isLast = stepIdx === steps.length - 1;

  const finishTour = () => {
    soundEngine.playTap();
    markTourCompleted(track);
    onClose();
  };

  return (
    <div
      className="doru-frameless-overlay tour-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={track === 'album' ? 'Tutorial de Mi Álbum' : 'Tutorial de Órbita'}
      onClick={finishTour}
    >
      <div className="tour-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="tour-modal-top">
          <span className="tour-kicker">
            <BookOpen size={13} strokeWidth={2} className="accent-icon" />
            {current.kicker}
          </span>
          <button
            type="button"
            className="tour-skip-btn"
            onClick={finishTour}
            aria-label="Cerrar tutorial"
          >
            <span>Saltar</span>
            <X size={15} strokeWidth={2} />
          </button>
        </div>

        <div key={`${track}-${stepIdx}`} className="tour-slide-body">
          {current.visual}
          <h3>{current.title}</h3>
          <p className="tour-body-copy">{current.body}</p>
        </div>

        <div className="tour-dots" aria-hidden="true">
          {steps.map((_, i) => (
            <button
              key={i}
              type="button"
              className={`tour-dot ${i === stepIdx ? 'active' : ''}`}
              onClick={() => {
                soundEngine.playChipTick();
                setStepIdx(i);
              }}
              aria-label={`Paso ${i + 1}`}
            />
          ))}
        </div>

        <div className="tour-footer-actions">
          {stepIdx > 0 ? (
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                soundEngine.playChipTick();
                setStepIdx((i) => Math.max(0, i - 1));
              }}
            >
              <ArrowLeft size={14} /> Anterior
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            className="btn-gold btn-sm"
            onClick={() => {
              if (isLast) {
                finishTour();
              } else {
                soundEngine.playChipTick();
                setStepIdx((i) => Math.min(steps.length - 1, i + 1));
              }
            }}
          >
            {isLast ? (
              <>
                <Star size={14} fill="currentColor" /> ¡Entendido!
              </>
            ) : (
              <>
                Siguiente <ArrowRight size={14} />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
