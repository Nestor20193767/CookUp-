import React from 'react';

interface FeatureHeroArtProps {
  variant: 'telescope' | 'compass' | 'sincronia';
}

const DORU_FRONT_PATH =
  'M 98.5 22 Q 100 18.5 101.5 22 C 107 73 127 93 178 98.5 Q 181.5 100 178 101.5 C 127 107 107 127 101.5 178 Q 100 181.5 98.5 178 C 93 127 73 107 22 101.5 Q 18.5 100 22 98.5 C 73 93 93 73 98.5 22 Z';
const DORU_BACK_PATH =
  'M 100 74 L 144 56 L 126 100 L 144 144 L 100 126 L 56 144 L 74 100 L 56 56 Z';

export const FeatureHeroArt: React.FC<FeatureHeroArtProps> = ({ variant }) => {
  if (variant === 'telescope') {
    return (
      <div className="feature-hero-stage" aria-hidden="true">
        <svg
          className="feature-hero-svg hero-telescope-svg"
          viewBox="0 0 220 96"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="teleBeam" x1="88" y1="54" x2="188" y2="12" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F2B84B" stopOpacity="0.34" />
              <stop offset="65%" stopColor="#E87A5D" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#F2B84B" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="teleGold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F2B84B" />
              <stop offset="100%" stopColor="#E87A5D" />
            </linearGradient>
          </defs>

          {/* Soft golden light beam projected from lens */}
          <polygon
            className="tele-beam"
            points="100,45 192,4 202,60 104,54"
            fill="url(#teleBeam)"
          />

          {/* 3 mini official 8-point Dorulet stars emerging inside/around the beam */}
          <g className="tele-star tele-star-1" transform="translate(154 22) scale(0.14)">
            <path d={DORU_BACK_PATH} fill="#DE6B4F" />
            <path d={DORU_FRONT_PATH} fill="url(#teleGold)" />
          </g>
          <g className="tele-star tele-star-2" transform="translate(178 40) scale(0.10)">
            <path d={DORU_BACK_PATH} fill="#DE6B4F" />
            <path d={DORU_FRONT_PATH} fill="url(#teleGold)" />
          </g>
          <g className="tele-star tele-star-3" transform="translate(132 10) scale(0.085)">
            <path d={DORU_BACK_PATH} fill="#8B85F5" />
            <path d={DORU_FRONT_PATH} fill="url(#teleGold)" />
          </g>

          {/* Minimalist Tripod */}
          <g className="tele-tripod" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <line x1="76" y1="62" x2="62" y2="88" opacity="0.65" />
            <line x1="76" y1="62" x2="76" y2="89" opacity="0.5" />
            <line x1="76" y1="62" x2="90" y2="88" opacity="0.65" />
            <circle cx="76" cy="61" r="3" fill="#F2B84B" stroke="none" />
          </g>

          {/* Focusing Telescope Tube */}
          <g className="tele-tube">
            <path
              d="M 48 68 L 96 42 L 103 55 L 54 76 Z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
              fill="rgba(242, 184, 75, 0.1)"
            />
            <line x1="42" y1="73" x2="50" y2="69" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            <line x1="94" y1="40" x2="104" y2="57" stroke="url(#teleGold)" strokeWidth="2.6" strokeLinecap="round" />
            <line x1="72" y1="54" x2="78" y2="65" stroke="#F2B84B" strokeWidth="1.4" opacity="0.7" />
          </g>
        </svg>
      </div>
    );
  }

  if (variant === 'compass') {
    return (
      <div className="feature-hero-stage" aria-hidden="true">
        <svg
          className="feature-hero-svg hero-compass-svg"
          viewBox="0 0 220 96"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="compGold" x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#F2B84B" />
              <stop offset="100%" stopColor="#E87A5D" />
            </linearGradient>
          </defs>

          {/* Stylized folded map + dotted route in background */}
          <g className="comp-map-bg">
            <path
              d="M 38 24 L 84 16 L 136 26 L 182 16 L 182 76 L 136 84 L 84 74 L 38 82 Z"
              stroke="currentColor"
              strokeOpacity="0.24"
              strokeWidth="1.5"
              strokeLinejoin="round"
              fill="rgba(139, 133, 245, 0.06)"
            />
            <line x1="84" y1="16" x2="84" y2="74" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1.2" />
            <line x1="136" y1="26" x2="136" y2="84" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1.2" />
            <path
              d="M 52 64 Q 78 36 110 48 T 168 34"
              stroke="#8B85F5"
              strokeOpacity="0.5"
              strokeWidth="1.6"
              strokeDasharray="3 4"
              strokeLinecap="round"
            />
            <circle cx="52" cy="64" r="2.6" fill="#8B85F5" opacity="0.7" />
            <circle cx="168" cy="34" r="2.6" fill="#F2B84B" opacity="0.85" />
          </g>

          {/* Outer compass ring drawn with stroke-dashoffset */}
          <circle
            className="comp-ring"
            cx="110"
            cy="48"
            r="32"
            stroke="url(#compGold)"
            strokeWidth="2"
            fill="rgba(14, 19, 32, 0.55)"
          />
          <circle
            cx="110"
            cy="48"
            r="26"
            stroke="currentColor"
            strokeOpacity="0.18"
            strokeWidth="1"
            strokeDasharray="2 3"
          />

          {/* Cardinal ticks N E S O */}
          <g fill="currentColor" opacity="0.65" fontSize="6.5" fontWeight="700" textAnchor="middle">
            <text x="110" y="23.5" fill="#F2B84B">N</text>
            <text x="137" y="50">E</text>
            <text x="110" y="77.5">S</text>
            <text x="83" y="50">O</text>
          </g>

          {/* Official 8-point Dorulet star oscillating magnetically to North */}
          <g className="comp-needle-pivot">
            <g transform="translate(88 26) scale(0.22)">
              <path d={DORU_BACK_PATH} fill="#DE6B4F" />
              <path d={DORU_FRONT_PATH} fill="url(#compGold)" />
            </g>
          </g>
        </svg>
      </div>
    );
  }

  // variant === 'sincronia' — Crossed swords clashing below + Dorulet Star crowning above with 6 spark rays (matching user's sketch!)
  return (
    <div className="feature-hero-stage" aria-hidden="true">
      <svg
        className="feature-hero-svg hero-sincronia-svg"
        viewBox="0 0 220 104"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="swordGold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F2B84B" />
            <stop offset="100%" stopColor="#E87A5D" />
          </linearGradient>
          <linearGradient id="swordIndigo" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="55%" stopColor="#8B85F5" />
            <stop offset="100%" stopColor="#F2B84B" />
          </linearGradient>
        </defs>

        {/* Top Crown: Official 8-point Dorulet Star igniting right at the sword clash */}
        <g className="sync-crown-star">
          <g transform="translate(91 4) scale(0.19)">
            <path d={DORU_BACK_PATH} fill="#DE6B4F" />
            <path d={DORU_FRONT_PATH} fill="url(#swordGold)" />
          </g>
        </g>

        {/* 6 Radiating Golden Spark Rays (3 left, 3 right — directly matching sketch) */}
        <g className="sync-spark-rays" stroke="#F2B84B" strokeWidth="1.9" strokeLinecap="round">
          {/* Left 3 rays */}
          <line x1="70" y1="15" x2="82" y2="18" />
          <line x1="67" y1="24" x2="79" y2="24" />
          <line x1="71" y1="33" x2="82" y2="29" />
          {/* Right 3 rays */}
          <line x1="150" y1="15" x2="138" y2="18" />
          <line x1="153" y1="24" x2="141" y2="24" />
          <line x1="149" y1="33" x2="138" y2="29" />
        </g>

        {/* Left Sword (Hilt top-left, blade pointing bottom-right) */}
        <g className="sync-sword-left">
          {/* Pommel & Grip */}
          <path
            d="M 65 40 C 60 35 67 28 73 33 L 82 42 L 74 49 Z"
            stroke="url(#swordGold)"
            strokeWidth="2"
            strokeLinejoin="round"
            fill="rgba(242, 184, 75, 0.16)"
          />
          {/* Crossguard */}
          <line x1="66" y1="56" x2="89" y2="38" stroke="#F2B84B" strokeWidth="2.6" strokeLinecap="round" />
          {/* Tapered Blade crossing center */}
          <path
            d="M 80 46 L 143 92 L 136 96 L 75 51 Z"
            stroke="url(#swordGold)"
            strokeWidth="1.9"
            strokeLinejoin="round"
            fill="rgba(242, 184, 75, 0.18)"
          />
        </g>

        {/* Right Sword (Hilt top-right, blade pointing bottom-left) */}
        <g className="sync-sword-right">
          {/* Pommel & Grip */}
          <path
            d="M 155 40 C 160 35 153 28 147 33 L 138 42 L 146 49 Z"
            stroke="url(#swordIndigo)"
            strokeWidth="2"
            strokeLinejoin="round"
            fill="rgba(139, 133, 245, 0.18)"
          />
          {/* Crossguard */}
          <line x1="154" y1="56" x2="131" y2="38" stroke="#E87A5D" strokeWidth="2.6" strokeLinecap="round" />
          {/* Tapered Blade crossing center */}
          <path
            d="M 140 46 L 77 92 L 84 96 L 145 51 Z"
            stroke="url(#swordIndigo)"
            strokeWidth="1.9"
            strokeLinejoin="round"
            fill="rgba(139, 133, 245, 0.2)"
          />
        </g>

        {/* Center Clash Flash at intersection */}
        <circle className="sync-clash-flash" cx="110" cy="70" r="6" fill="#F2B84B" />
      </svg>
    </div>
  );
};
