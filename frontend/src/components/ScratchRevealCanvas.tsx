import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { soundEngine } from '../utils/soundEngine';

interface ScratchRevealCanvasProps {
  /** Label shown on the metallic gold foil before scratching */
  label?: string;
  /** Called once > 55% of the foil is scratched off (or fallback clicked) */
  onRevealed?: () => void;
  children: React.ReactNode;
}

export const ScratchRevealCanvas: React.FC<ScratchRevealCanvasProps> = ({
  label = 'Desliza para despejar',
  onRevealed,
  children,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const strokesRef = useRef(0);
  const [revealed, setRevealed] = useState(false);

  const paintFoil = () => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const rect = wrap.getBoundingClientRect();
    const w = Math.max(220, Math.round(rect.width));
    const h = Math.max(120, Math.round(rect.height));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#F5C96B');
    grad.addColorStop(0.45, '#E99B4F');
    grad.addColorStop(0.75, '#F2B84B');
    grad.addColorStop(1, '#E87A5D');
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle metallic sheen stripes
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    for (let x = -h; x < w + h; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 10, 0);
      ctx.lineTo(x - h + 10, h);
      ctx.lineTo(x - h, h);
      ctx.closePath();
      ctx.fill();
    }

    // Center label
    ctx.fillStyle = 'rgba(14, 19, 32, 0.85)';
    ctx.font = '700 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`✦  ${label}  ✦`, w / 2, h / 2);
  };

  useEffect(() => {
    if (revealed) return;
    const id = window.requestAnimationFrame(paintFoil);
    return () => window.cancelAnimationFrame(id);
  }, [revealed, label]);

  const finishReveal = () => {
    if (revealed) return;
    setRevealed(true);
    soundEngine.playSaveDoru();
    soundEngine.haptic([15, 40, 25]);
    onRevealed?.();
  };

  const checkProgress = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    const data = ctx.getImageData(0, 0, width, height).data;
    let cleared = 0;
    const step = 16; // sample every 4th pixel for 60fps speed
    let sampled = 0;
    for (let i = 3; i < data.length; i += step) {
      sampled++;
      if (data[i] < 40) cleared++;
    }
    if (sampled > 0 && cleared / sampled >= 0.55) {
      finishReveal();
    }
  };

  const scratchAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.fill();
    strokesRef.current += 1;
    soundEngine.playScratchGrain();
    if (strokesRef.current % 6 === 0) {
      soundEngine.haptic(6);
      checkProgress();
    }
  };

  return (
    <div ref={wrapRef} className={`scratch-reveal-wrap ${revealed ? 'is-revealed' : ''}`}>
      <div className="scratch-reveal-content">{children}</div>

      {!revealed && (
        <>
          <canvas
            ref={canvasRef}
            className="scratch-reveal-canvas"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drawingRef.current = true;
              scratchAt(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!drawingRef.current) return;
              scratchAt(e.clientX, e.clientY);
            }}
            onPointerUp={() => {
              drawingRef.current = false;
              checkProgress();
            }}
            onPointerCancel={() => {
              drawingRef.current = false;
            }}
          />
          <button
            type="button"
            className="scratch-quick-btn"
            onClick={finishReveal}
          >
            <Sparkles size={12} strokeWidth={2} /> Revelar
          </button>
        </>
      )}
    </div>
  );
};
