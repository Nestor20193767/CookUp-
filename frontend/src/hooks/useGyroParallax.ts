import { useEffect, useRef } from 'react';

interface DeviceOrientationEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

let gyroPermissionState: 'unknown' | 'granted' | 'denied' = 'unknown';

/**
 * Silently requests iOS 13+ DeviceOrientation permission on a user gesture
 * (e.g. toggling Constellation, launching 3D Flythrough or opening Annual Story).
 * Fails silently without alerts if denied or unsupported.
 */
export async function requestGyroPermission(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  if (gyroPermissionState === 'granted') return true;
  if (gyroPermissionState === 'denied') return false;

  const DOE = window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission | undefined;
  if (!DOE) return false;

  if (typeof DOE.requestPermission === 'function') {
    try {
      const res = await DOE.requestPermission();
      gyroPermissionState = res === 'granted' ? 'granted' : 'denied';
      return res === 'granted';
    } catch {
      gyroPermissionState = 'denied';
      return false;
    }
  }

  gyroPermissionState = 'granted';
  return true;
}

/**
 * 60fps zero-re-render Gyroscope + Desktop Mousemove Parallax Hook.
 * Writes normalized CSS custom properties `--gyro-x` and `--gyro-y` in [-1, 1]
 * directly onto the target element inside requestAnimationFrame with 0.08 lerp.
 *
 * - Calibrates neutral baseline on first DeviceOrientation reading (works at any holding angle)
 * - Clamps tilt delta to +/-25deg
 * - Falls back subtly to desktop mousemove when no gyroscope events arrive
 * - Completely disabled when prefers-reduced-motion: reduce is active
 */
export function useGyroParallax<T extends HTMLElement = HTMLDivElement>(
  enabled: boolean,
  externalRef?: React.RefObject<T>
): React.RefObject<T> {
  const internalRef = useRef<T>(null);
  const targetRef = externalRef ?? internalRef;

  useEffect(() => {
    const el = targetRef.current;
    if (!el || typeof window === 'undefined') return;

    const resetVars = () => {
      el.style.setProperty('--gyro-x', '0');
      el.style.setProperty('--gyro-y', '0');
    };

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!enabled || reducedMotion) {
      resetVars();
      return;
    }

    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let baseBeta: number | null = null;
    let baseGamma: number | null = null;
    let hasGyroData = false;
    let rafId = 0;

    const MAX_TILT_DEG = 25;
    const LERP = 0.08;

    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.beta == null || ev.gamma == null) return;
      if (!Number.isFinite(ev.beta) || !Number.isFinite(ev.gamma)) return;

      hasGyroData = true;
      if (baseBeta === null || baseGamma === null) {
        baseBeta = ev.beta;
        baseGamma = ev.gamma;
      }

      const dGamma = clamp(ev.gamma - baseGamma, -MAX_TILT_DEG, MAX_TILT_DEG);
      const dBeta = clamp(ev.beta - baseBeta, -MAX_TILT_DEG, MAX_TILT_DEG);

      targetX = dGamma / MAX_TILT_DEG;
      targetY = dBeta / MAX_TILT_DEG;
    };

    const onMouseMove = (ev: MouseEvent) => {
      if (hasGyroData) return;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      // Gentle desktop parallax (capped to 0.75 intensity)
      targetX = clamp(((ev.clientX / vw) * 2 - 1) * 0.75, -1, 1);
      targetY = clamp(((ev.clientY / vh) * 2 - 1) * 0.75, -1, 1);
    };

    const onMouseLeave = () => {
      if (hasGyroData) return;
      targetX = 0;
      targetY = 0;
    };

    const tick = () => {
      currentX += (targetX - currentX) * LERP;
      currentY += (targetY - currentY) * LERP;

      // Avoid tiny floating-point noise when settled
      const outX = Math.abs(currentX) < 0.001 ? 0 : currentX;
      const outY = Math.abs(currentY) < 0.001 ? 0 : currentY;

      el.style.setProperty('--gyro-x', outX.toFixed(4));
      el.style.setProperty('--gyro-y', outY.toFixed(4));
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('deviceorientation', onOrientation, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('deviceorientation', onOrientation);
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseleave', onMouseLeave);
      resetVars();
    };
  }, [enabled, targetRef]);

  return targetRef;
}
