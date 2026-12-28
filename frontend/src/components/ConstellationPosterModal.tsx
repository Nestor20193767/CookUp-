import React, { useEffect, useRef, useState } from 'react';
import { toBlob } from 'html-to-image';
import {
  Download,
  Share2,
  Sparkles,
  Waypoints,
  X,
} from 'lucide-react';
import type { ConstellationGraph, ConstellationMode } from '../utils/constellation';
import { formatKm } from '../utils/constellation';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';

interface ConstellationPosterModalProps {
  isOpen: boolean;
  graph: ConstellationGraph;
  title: string;
  mode: ConstellationMode;
  onChangeMode: (next: ConstellationMode) => void;
  onClose: () => void;
}

const POSTER_BG_STARS = Array.from({ length: 30 }, (_, i) => ({
  top: `${((i * 37 + 6) % 90) + 4}%`,
  left: `${((i * 53 + 8) % 90) + 5}%`,
  size: i % 5 === 0 ? 2.5 : 1.5,
  opacity: i % 4 === 0 ? 0.55 : 0.25,
}));

export const ConstellationPosterModal: React.FC<ConstellationPosterModalProps> = ({
  isOpen,
  graph,
  title,
  mode,
  onChangeMode,
  onClose,
}) => {
  const posterRef = useRef<HTMLDivElement | null>(null);
  const [exporting, setExporting] = useState(false);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [fallbackName, setFallbackName] = useState('Constelacion_Dorulet.png');

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      if (fallbackUrl) URL.revokeObjectURL(fallbackUrl);
    };
  }, [fallbackUrl]);

  if (!isOpen) return null;

  const shareText = `Así se ve mi constelación de recuerdos en Dorulet: ${graph.nodes.length} estrellas · ${graph.dorusCount} Dorus · ${formatKm(graph.totalKm)} trazados`;

  const handleExportAndShare = async () => {
    const node = posterRef.current;
    if (!node || exporting) return;

    soundEngine.playTap();
    setExporting(true);
    try {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const blob = await toBlob(node, {
        pixelRatio: 3, // Crisp 1080x1920+ Story resolution
        cacheBust: true,
        backgroundColor: '#0E1320',
      });
      if (!blob) throw new Error('No se pudo generar la imagen');

      const safeTitle = title.replace(/[^a-zA-Z0-9-_]+/g, '_').slice(0, 36) || 'Constelacion';
      const fileName = `Dorulet_${safeTitle}.png`;
      const pngFile = new File([blob], fileName, { type: 'image/png' });

      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [pngFile] })) {
        try {
          await nav.share({
            files: [pngFile],
            title: 'Mi Constelación Dorulet',
            text: shareText,
          });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      // Desktop / fallback preview + download + social intents
      if (fallbackUrl) URL.revokeObjectURL(fallbackUrl);
      const url = URL.createObjectURL(blob);
      setFallbackName(fileName);
      setFallbackUrl(url);
    } catch {
      // ignore export failure
    } finally {
      setExporting(false);
    }
  };

  const triggerDownload = () => {
    if (!fallbackUrl) return;
    soundEngine.playChipTick();
    const a = document.createElement('a');
    a.href = fallbackUrl;
    a.download = fallbackName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const cx = graph.width / 2;
  const cy = graph.height / 2;
  const ringR = Math.min(graph.width, graph.height) * 0.44;
  const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div
      className="modal-backdrop astral-poster-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Carta Astral Dorulet"
    >
      <div className="astral-modal-container" onClick={(e) => e.stopPropagation()}>
        <div className="astral-modal-top">
          <div className="astral-mode-switch">
            <button
              type="button"
              className={mode === 'astronomical' ? 'active' : ''}
              onClick={() => {
                soundEngine.playChipTick();
                setFallbackUrl(null);
                onChangeMode('astronomical');
              }}
            >
              <Sparkles size={12} strokeWidth={1.9} /> Constelación
            </button>
            <button
              type="button"
              className={mode === 'chronological' ? 'active' : ''}
              onClick={() => {
                soundEngine.playChipTick();
                setFallbackUrl(null);
                onChangeMode('chronological');
              }}
            >
              <Waypoints size={12} strokeWidth={1.9} /> Ruta
            </button>
          </div>

          <button
            type="button"
            className="story-icon-btn"
            onClick={onClose}
            aria-label="Cerrar carta astral"
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        </div>

        {/* 9:16 Shareable Editorial 2D Astral Poster (Zero street names for privacy!) */}
        <div ref={posterRef} className="astral-poster-916">
          <div className="astral-poster-glow" aria-hidden="true" />
          {POSTER_BG_STARS.map((st, i) => (
            <span
              key={i}
              className="astral-bg-dot"
              style={{
                top: st.top,
                left: st.left,
                width: `${st.size}px`,
                height: `${st.size}px`,
                opacity: st.opacity,
              }}
              aria-hidden="true"
            />
          ))}

          <div className="astral-poster-head">
            <span className="astral-poster-eyebrow">CARTA ASTRAL DORULET</span>
            <h3>{title}</h3>
          </div>

          <div className="astral-poster-art">
            <svg viewBox={`0 0 ${graph.width} ${graph.height}`} className="astral-poster-svg">
              <defs>
                <linearGradient id="astralGoldLine" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#F2B84B" />
                  <stop offset="100%" stopColor="#E87A5D" />
                </linearGradient>
                <radialGradient id="astralNodeHalo" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#F2B84B" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#F2B84B" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Minimalist Astronomical Coordinate Circle */}
              <circle
                cx={cx}
                cy={cy}
                r={ringR}
                fill="none"
                stroke="rgba(248, 250, 252, 0.14)"
                strokeWidth="1"
              />
              <circle
                cx={cx}
                cy={cy}
                r={ringR - 9}
                fill="none"
                stroke="rgba(248, 250, 252, 0.06)"
                strokeWidth="0.75"
                strokeDasharray="2 5"
              />

              {/* Cardinal Marks N · E · S · O */}
              <text x={cx} y={cy - ringR - 6} textAnchor="middle" fill="rgba(248,250,252,0.48)" fontSize="9" fontWeight="700">
                N
              </text>
              <text x={cx} y={cy + ringR + 13} textAnchor="middle" fill="rgba(248,250,252,0.48)" fontSize="9" fontWeight="700">
                S
              </text>
              <text x={cx - ringR - 10} y={cy + 3} textAnchor="middle" fill="rgba(248,250,252,0.48)" fontSize="9" fontWeight="700">
                O
              </text>
              <text x={cx + ringR + 10} y={cy + 3} textAnchor="middle" fill="rgba(248,250,252,0.48)" fontSize="9" fontWeight="700">
                E
              </text>

              {/* Pure Geometric Lines */}
              {graph.edges.map((ed) => (
                <line
                  key={ed.id}
                  x1={ed.x1}
                  y1={ed.y1}
                  x2={ed.x2}
                  y2={ed.y2}
                  stroke={ed.involvesDoru ? 'url(#astralGoldLine)' : 'rgba(139, 133, 245, 0.5)'}
                  strokeWidth={ed.involvesDoru ? 1.65 : 1.15}
                  strokeLinecap="round"
                />
              ))}

              {/* Pure Geometric Nodes (Doru 8-point compass stars + Recuerdo dots) */}
              {graph.nodes.map((nd) => (
                <g key={nd.id} transform={`translate(${nd.x}, ${nd.y})`}>
                  {nd.isDoru ? (
                    <>
                      <circle cx={0} cy={0} r={16} fill="url(#astralNodeHalo)" />
                      <g transform="scale(0.1) translate(-100, -100)">
                        <path
                          d="M 100 74 L 144 56 L 126 100 L 144 144 L 100 126 L 56 144 L 74 100 L 56 56 Z"
                          fill="#DE6B4F"
                        />
                        <path
                          d="M 98.5 22 Q 100 18.5 101.5 22 C 107 73 127 93 178 98.5 Q 181.5 100 178 101.5 C 127 107 107 127 101.5 178 Q 100 181.5 98.5 178 C 93 127 73 107 22 101.5 Q 18.5 100 22 98.5 C 73 93 93 73 98.5 22 Z"
                          fill="url(#astralGoldLine)"
                        />
                      </g>
                    </>
                  ) : (
                    <circle
                      cx={0}
                      cy={0}
                      r={3.2}
                      fill="#F8FAFC"
                      stroke="#8B85F5"
                      strokeWidth={1.1}
                    />
                  )}
                </g>
              ))}
            </svg>
          </div>

          <div className="astral-poster-foot">
            <div className="astral-poster-metrics tabular">
              <span>
                <strong>{graph.nodes.length}</strong>{' '}
                {graph.nodes.length === 1 ? 'estrella' : 'estrellas'}
              </span>
              <em>·</em>
              <span className="astral-metric-gold">
                <strong>{graph.dorusCount}</strong> {graph.dorusCount === 1 ? 'Doru' : 'Dorus'}
              </span>
              <em>·</em>
              <span>
                <strong>{formatKm(graph.totalKm)}</strong> trazados
              </span>
            </div>
            <span className="astral-poster-mode-tag">
              {mode === 'astronomical' ? 'Trazo Astronómico' : 'Ruta Cronológica'}
            </span>
            <div className="astral-poster-brand">
              <DoruletLogo size={16} mode="static" />
              <span>Dorulet</span>
            </div>
          </div>
        </div>

        {/* Share CTA or Desktop Fallback Buttons */}
        <div className="astral-actions-bar">
          {!fallbackUrl ? (
            <button
              type="button"
              className="btn-gold full-width"
              disabled={exporting}
              onClick={handleExportAndShare}
            >
              <Share2 size={16} strokeWidth={1.85} />
              <span>{exporting ? 'Generando Carta Astral...' : 'Compartir Carta Astral (9:16)'}</span>
            </button>
          ) : (
            <div className="astral-desktop-share">
              <button type="button" className="btn-gold btn-sm" onClick={triggerDownload}>
                <Download size={14} strokeWidth={1.85} /> Descargar PNG
              </button>
              <a
                className="btn-ghost btn-sm"
                href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                WhatsApp
              </a>
              <a
                className="btn-ghost btn-sm"
                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                X
              </a>
              <a
                className="btn-ghost btn-sm"
                href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Facebook
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
