import React, { useEffect, useState } from 'react';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';

interface FeatureHeroArtProps {
  variant: 'telescope' | 'compass' | 'sincronia';
}

const TELE_DUST = [
  { top: '18%', left: '54%', delay: '440ms', size: 3.5, color: '#F2B84B' },
  { top: '34%', left: '66%', delay: '500ms', size: 4, color: '#F8FAFC' },
  { top: '12%', left: '72%', delay: '540ms', size: 3, color: '#E87A5D' },
  { top: '46%', left: '78%', delay: '590ms', size: 3.5, color: '#F6CE7C' },
  { top: '26%', left: '84%', delay: '630ms', size: 3, color: '#F2B84B' },
  { top: '54%', left: '62%', delay: '470ms', size: 2.5, color: '#F8FAFC' },
];

const CLASH_SPARKS = [
  { dx: '-46px', dy: '-34px', size: 4.5, color: '#F2B84B', delay: '440ms' },
  { dx: '48px', dy: '-32px', size: 4.5, color: '#F8FAFC', delay: '445ms' },
  { dx: '-56px', dy: '4px', size: 4, color: '#F8FAFC', delay: '450ms' },
  { dx: '56px', dy: '6px', size: 4, color: '#F2B84B', delay: '455ms' },
  { dx: '-40px', dy: '38px', size: 3.5, color: '#E87A5D', delay: '460ms' },
  { dx: '42px', dy: '36px', size: 3.5, color: '#8B85F5', delay: '465ms' },
  { dx: '0px', dy: '-52px', size: 5, color: '#F2B84B', delay: '440ms' },
  { dx: '0px', dy: '48px', size: 3.5, color: '#F8FAFC', delay: '470ms' },
];

export const FeatureHeroArt: React.FC<FeatureHeroArtProps> = ({ variant }) => {
  const [replayKey, setReplayKey] = useState(0);

  // Sync sword clash sound + haptic right at 440ms impact for Sincronía (on mount & tap replay)
  useEffect(() => {
    if (variant !== 'sincronia') return;
    const t = window.setTimeout(() => {
      soundEngine.playSwordClash();
      soundEngine.haptic([12, 30, 22]);
    }, 430);
    return () => window.clearTimeout(t);
  }, [variant, replayKey]);

  if (variant === 'telescope') {
    return (
      <div className="frameless-hero-arena hero-arena-telescope" aria-hidden="true">
        <div className="frameless-hero-halo" />

        <div className="tele-scene-box">
          {/* Volumetric golden light beam */}
          <svg className="tele-solid-svg" viewBox="0 0 240 128" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="teleVolBeam" x1="104" y1="68" x2="226" y2="10" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F2B84B" stopOpacity="0.42" />
                <stop offset="55%" stopColor="#E87A5D" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#F2B84B" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="teleBodyDark" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#334155" />
                <stop offset="52%" stopColor="#1E293B" />
                <stop offset="100%" stopColor="#0F172A" />
              </linearGradient>
              <linearGradient id="teleBodyBevel" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#64748B" />
                <stop offset="100%" stopColor="#334155" />
              </linearGradient>
              <linearGradient id="teleAccentGold" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#F6CE7C" />
                <stop offset="55%" stopColor="#F2B84B" />
                <stop offset="100%" stopColor="#E87A5D" />
              </linearGradient>
            </defs>

            {/* Golden volumetric light cone */}
            <polygon
              className="tele-vol-beam"
              points="106,56 226,4 236,88 112,73"
              fill="url(#teleVolBeam)"
            />

            {/* Solid geometric tripod */}
            <g className="tele-solid-tripod">
              <polygon points="75,78 79,78 63,118 57,118" fill="#334155" />
              <polygon points="75,78 79,78 96,118 90,118" fill="#1E293B" />
              <rect x="74" y="79" width="5" height="39" rx="2.5" fill="#475569" opacity="0.7" />
              <circle cx="77" cy="77" r="6" fill="url(#teleAccentGold)" />
              <circle cx="77" cy="77" r="2.5" fill="#0E1320" />
            </g>

            {/* Solid beveled telescope tube */}
            <g className="tele-solid-tube">
              {/* Eyepiece */}
              <path d="M 30 89 L 44 82 L 48 91 L 34 97 Z" fill="#475569" />
              <rect x="27" y="88" width="5" height="10" rx="2" transform="rotate(-24 29 93)" fill="url(#teleAccentGold)" />
              {/* Lower bevel body */}
              <path d="M 42 81 L 106 52 L 114 73 L 49 95 Z" fill="url(#teleBodyDark)" />
              {/* Upper lit bevel plane */}
              <path d="M 42 81 L 106 52 L 109 60 L 45 87 Z" fill="url(#teleBodyBevel)" opacity="0.85" />
              {/* Gold collar rings */}
              <path d="M 69 68 L 75 65 L 82 84 L 76 86 Z" fill="url(#teleAccentGold)" />
              {/* Front objective lens bezel */}
              <path d="M 102 50 L 112 46 L 121 75 L 111 77 Z" fill="url(#teleAccentGold)" />
              <ellipse cx="115" cy="61" rx="3.2" ry="13" transform="rotate(-18 115 61)" fill="#FEF3C7" opacity="0.85" />
            </g>
          </svg>

          {/* 3 Real <DoruletLogo /> stars igniting with 2-layer offset inside the light cone */}
          <div className="tele-doru-star tele-doru-1">
            <DoruletLogo size={32} mode="static" className="hero-birth-logo" />
          </div>
          <div className="tele-doru-star tele-doru-2">
            <DoruletLogo size={22} mode="static" className="hero-birth-logo" />
          </div>
          <div className="tele-doru-star tele-doru-3">
            <DoruletLogo size={18} mode="static" className="hero-birth-logo" />
          </div>

          {/* Stardust specks */}
          {TELE_DUST.map((d, i) => (
            <span
              key={i}
              className="tele-dust-dot"
              style={
                {
                  top: d.top,
                  left: d.left,
                  width: `${d.size}px`,
                  height: `${d.size}px`,
                  background: d.color,
                  animationDelay: d.delay,
                } as React.CSSProperties
              }
            />
          ))}

          <span className="hero-sheen-overlay tele-sheen" />
        </div>
      </div>
    );
  }

  if (variant === 'compass') {
    return (
      <div className="frameless-hero-arena hero-arena-compass" aria-hidden="true">
        <div className="frameless-hero-halo" />
        <span className="hero-impact-ring comp-impact-ring" />

        <div className="comp-emblem-shell">
          <svg className="comp-bezel-svg" viewBox="0 0 132 132" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="compMetalGold" x1="12%" y1="8%" x2="88%" y2="92%">
                <stop offset="0%" stopColor="#F6CE7C" />
                <stop offset="50%" stopColor="#F2B84B" />
                <stop offset="100%" stopColor="#E87A5D" />
              </linearGradient>
              <radialGradient id="compDialFace" cx="50%" cy="45%" r="55%">
                <stop offset="0%" stopColor="#222D48" />
                <stop offset="100%" stopColor="#0E1320" />
              </radialGradient>
            </defs>

            {/* Outer subtle orbital dotted track */}
            <circle
              cx="66"
              cy="66"
              r="61"
              stroke="#8B85F5"
              strokeOpacity="0.34"
              strokeWidth="1.4"
              strokeDasharray="3 6"
            />
            {/* Solid metallic outer bezel */}
            <circle cx="66" cy="66" r="52" fill="url(#compDialFace)" stroke="url(#compMetalGold)" strokeWidth="3.5" />
            {/* Inner precision dial ring */}
            <circle cx="66" cy="66" r="44" stroke="#F2B84B" strokeOpacity="0.24" strokeWidth="1" />

            {/* North pointer wedge */}
            <polygon points="66,15 70,22 62,22" fill="#F2B84B" />

            {/* Cardinal letters N E S O */}
            <g fontFamily="'Plus Jakarta Sans', sans-serif" fontSize="9.5" fontWeight="800" textAnchor="middle">
              <text x="66" y="33" fill="#F2B84B">N</text>
              <text x="102" y="69.5" fill="#94A3B8">E</text>
              <text x="66" y="106" fill="#94A3B8">S</text>
              <text x="30" y="69.5" fill="#94A3B8">O</text>
            </g>
          </svg>

          {/* Real <DoruletLogo /> acting as the magnetic compass rose */}
          <div className="comp-logo-needle">
            <DoruletLogo size={62} mode="static" className="comp-doru-star" />
          </div>

          <span className="hero-sheen-overlay comp-sheen" />
        </div>
      </div>
    );
  }

  // variant === 'sincronia' — Solid Beveled Geometric Swords with <DoruletLogo /> Pommels + Clash Impact!
  return (
    <div
      key={replayKey}
      className="frameless-hero-arena hero-arena-sincronia"
      role="button"
      tabIndex={0}
      aria-label="Repetir animación de choque de espadas"
      title="Toca para repetir el choque"
      onClick={() => setReplayKey((k) => k + 1)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setReplayKey((k) => k + 1);
        }
      }}
    >
      <div className="frameless-hero-halo" />
      <span className="hero-impact-ring sync-impact-ring" />

      {/* 8 short clash sparks radiating from the intersection at 440ms */}
      <div className="sync-clash-sparks" aria-hidden="true">
        {CLASH_SPARKS.map((sp, i) => (
          <span
            key={i}
            className="sync-clash-spark"
            style={
              {
                '--sdx': sp.dx,
                '--sdy': sp.dy,
                '--ssize': `${sp.size}px`,
                '--scolor': sp.color,
                '--sdelay': sp.delay,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <div className="sync-swords-stage">
        {/* LEFT SWORD: Beveled Gold Blade (#F2B84B -> #F6CE7C) + <DoruletLogo /> Pommel */}
        <div className="sync-blade-actor sync-blade-left">
          <svg className="sync-blade-svg" viewBox="0 0 132 132" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="goldBladeLit" x1="20%" y1="15%" x2="90%" y2="85%">
                <stop offset="0%" stopColor="#FEF3C7" />
                <stop offset="45%" stopColor="#F2B84B" />
                <stop offset="100%" stopColor="#E87A5D" />
              </linearGradient>
              <linearGradient id="goldBladeShade" x1="20%" y1="15%" x2="90%" y2="85%">
                <stop offset="0%" stopColor="#D99335" />
                <stop offset="100%" stopColor="#B84B39" />
              </linearGradient>
            </defs>
            {/* Pointed beveled blade (top-right pointing down-left OR top-left down-right) */}
            {/* Upper lit bevel */}
            <polygon points="108,22 95,28 38,85 45,91 108,22" fill="url(#goldBladeLit)" />
            {/* Lower shaded bevel */}
            <polygon points="108,22 103,35 46,92 38,85 108,22" fill="url(#goldBladeShade)" />
            {/* Sculpted geometric crossguard */}
            <path d="M 32 76 L 56 100 L 50 105 L 27 82 Z" fill="#F2B84B" />
            <path d="M 32 76 L 44 88 L 39 93 L 27 82 Z" fill="#FEF3C7" opacity="0.65" />
            {/* Grip */}
            <polygon points="36,90 42,96 29,109 23,103" fill="#1E293B" stroke="#F2B84B" strokeWidth="1.2" />
          </svg>
          {/* Official <DoruletLogo /> integrated at the pommel tip */}
          <span className="sword-pommel-star sword-pommel-left">
            <DoruletLogo size={22} mode="static" />
          </span>
        </div>

        {/* RIGHT SWORD: Beveled Lavender-Silver Blade (#8B85F5 -> #E2E8F0) + <DoruletLogo /> Pommel */}
        <div className="sync-blade-actor sync-blade-right">
          <svg className="sync-blade-svg" viewBox="0 0 132 132" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="silverBladeLit" x1="80%" y1="15%" x2="10%" y2="85%">
                <stop offset="0%" stopColor="#F8FAFC" />
                <stop offset="48%" stopColor="#CBD5E1" />
                <stop offset="100%" stopColor="#8B85F5" />
              </linearGradient>
              <linearGradient id="silverBladeShade" x1="80%" y1="15%" x2="10%" y2="85%">
                <stop offset="0%" stopColor="#8B85F5" />
                <stop offset="100%" stopColor="#5B54C6" />
              </linearGradient>
            </defs>
            {/* Upper lit bevel */}
            <polygon points="24,22 37,28 94,85 87,91 24,22" fill="url(#silverBladeLit)" />
            {/* Lower shaded bevel */}
            <polygon points="24,22 29,35 86,92 94,85 24,22" fill="url(#silverBladeShade)" />
            {/* Sculpted geometric crossguard */}
            <path d="M 100 76 L 76 100 L 82 105 L 105 82 Z" fill="#E2E8F0" />
            <path d="M 100 76 L 88 88 L 93 93 L 105 82 Z" fill="#8B85F5" opacity="0.8" />
            {/* Grip */}
            <polygon points="96,90 90,96 103,109 109,103" fill="#1E293B" stroke="#8B85F5" strokeWidth="1.2" />
          </svg>
          {/* Official <DoruletLogo /> integrated at the pommel tip */}
          <span className="sword-pommel-star sword-pommel-right">
            <DoruletLogo size={22} mode="static" />
          </span>
        </div>

        {/* Center Crown Star pulsing right above the crossed blades + Diagonal Sheen */}
        <div className="sync-center-crown">
          <DoruletLogo size={28} mode="static" className="hero-birth-logo" />
        </div>
        <span className="hero-sheen-overlay sync-sheen" />
      </div>
    </div>
  );
};
