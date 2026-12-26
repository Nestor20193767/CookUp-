import React, { useId } from 'react';

interface DoruletLogoProps {
  size?: number;
  mode?: 'static' | 'loading' | 'launching';
  className?: string;
}

/**
 * Official Dorulet 8-point compass star mark (zero strokes, pure Bezier curves).
 * - Layer 1 (dorulet-back-rays): 4 independent diagonal rays that rotate 90deg
 *   while separating outward radially and smoothly reuniting in a seamless loop.
 * - Layer 2 (dorulet-front-star): 4 elongated concave cardinal points with a gentle
 *   warm breathing pulse.
 * - Supports Twitter/X iOS launch animation (anticipation squeeze -> 28x zoom burst).
 */
export const DoruletLogo: React.FC<DoruletLogoProps> = ({
  size = 36,
  mode = 'static',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const frontGradId = `dorulet-front-${uid}`;
  const backGradId = `dorulet-back-${uid}`;

  const modeClass =
    mode === 'loading'
      ? 'is-loading'
      : mode === 'launching'
      ? 'is-launching'
      : '';

  return (
    <svg
      className={`dorulet-logo ${modeClass} ${className}`}
      style={{ width: size, height: size }}
      viewBox="0 0 200 200"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={frontGradId} x1="15%" y1="10%" x2="85%" y2="90%">
          <stop offset="0%" stopColor="#F2B84B" />
          <stop offset="55%" stopColor="#F0944D" />
          <stop offset="100%" stopColor="#E87A5D" />
        </linearGradient>

        <radialGradient id={backGradId} cx="50%" cy="50%" r="50%">
          <stop offset="35%" stopColor="#A83E32" />
          <stop offset="72%" stopColor="#DE6B4F" />
          <stop offset="100%" stopColor="#EC8261" />
        </radialGradient>
      </defs>

      {/* Layer 1: 4 independent diagonal rays (spin + radial split & reunite) */}
      <g className="dorulet-back-rays">
        {/* Top-Right ray */}
        <path
          className="dorulet-ray dorulet-ray-tr"
          d="M 100 100 L 100 74 L 144 56 L 126 100 Z"
          fill={`url(#${backGradId})`}
        />
        {/* Bottom-Right ray */}
        <path
          className="dorulet-ray dorulet-ray-br"
          d="M 100 100 L 126 100 L 144 144 L 100 126 Z"
          fill={`url(#${backGradId})`}
        />
        {/* Bottom-Left ray */}
        <path
          className="dorulet-ray dorulet-ray-bl"
          d="M 100 100 L 100 126 L 56 144 L 74 100 Z"
          fill={`url(#${backGradId})`}
        />
        {/* Top-Left ray */}
        <path
          className="dorulet-ray dorulet-ray-tl"
          d="M 100 100 L 74 100 L 56 56 L 100 74 Z"
          fill={`url(#${backGradId})`}
        />
      </g>

      {/* Layer 2: Front 4-point concave cardinal star */}
      <path
        className="dorulet-front-star"
        d="M 98.5 22
           Q 100 18.5 101.5 22
           C 107 73 127 93 178 98.5
           Q 181.5 100 178 101.5
           C 127 107 107 127 101.5 178
           Q 100 181.5 98.5 178
           C 93 127 73 107 22 101.5
           Q 18.5 100 22 98.5
           C 73 93 93 73 98.5 22 Z"
        fill={`url(#${frontGradId})`}
      />
    </svg>
  );
};
