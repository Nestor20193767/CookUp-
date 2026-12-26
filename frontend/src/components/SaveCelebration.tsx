import React from 'react';
import { DoruletLogo } from './DoruletLogo';

interface SaveCelebrationProps {
  triggerKey: number;
}

const SPARKLES = [
  { tx: -92, ty: -86, delay: 0, color: '#F2B84B', scale: 1.0 },
  { tx: 96, ty: -82, delay: 40, color: '#E87A5D', scale: 0.95 },
  { tx: -115, ty: -12, delay: 70, color: '#8B85F5', scale: 0.85 },
  { tx: 118, ty: -8, delay: 50, color: '#F2B84B', scale: 0.9 },
  { tx: -74, ty: 84, delay: 90, color: '#E87A5D', scale: 0.8 },
  { tx: 78, ty: 82, delay: 60, color: '#8B85F5', scale: 0.9 },
  { tx: 0, ty: -118, delay: 20, color: '#F2B84B', scale: 1.1 },
  { tx: -46, ty: -108, delay: 110, color: '#E87A5D', scale: 0.72 },
  { tx: 52, ty: -104, delay: 80, color: '#8B85F5', scale: 0.75 },
  { tx: -102, ty: 44, delay: 100, color: '#F2B84B', scale: 0.72 },
  { tx: 102, ty: 46, delay: 120, color: '#E87A5D', scale: 0.76 },
  { tx: 0, ty: 104, delay: 90, color: '#F2B84B', scale: 0.8 },
];

/**
 * Lightweight 100% CSS-GPU celebration burst when saving a new memory in Dorulet.
 */
export const SaveCelebration: React.FC<SaveCelebrationProps> = ({ triggerKey }) => {
  if (triggerKey <= 0) return null;

  return (
    <div key={triggerKey} className="celebration-layer" aria-hidden="true">
      <div className="celebration-ring" />
      <div className="celebration-core">
        <DoruletLogo size={54} mode="static" />
      </div>
      {SPARKLES.map((s, i) => (
        <span
          key={i}
          className="celebration-spark"
          style={
            {
              '--tx': `${s.tx}px`,
              '--ty': `${s.ty}px`,
              '--sp-delay': `${s.delay}ms`,
              '--sp-scale': s.scale,
              background: s.color,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};
