const STORAGE_KEY = 'dorulet_sound_enabled';

class DoruletSoundEngine {
  private ctx: AudioContext | null = null;
  private masterVolume = 0.22;

  public isEnabled(): boolean {
    if (typeof window === 'undefined') return false;
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === null ? true : saved === 'true';
  }

  public setEnabled(enabled: boolean): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, String(enabled));
  }

  /** Pre-unlocks AudioContext inside a direct user gesture (helps iOS Safari before async saves). */
  public unlock(): void {
    this.getContext();
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined' || !this.isEnabled()) return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  private playTone(
    freq: number,
    startTime: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = this.masterVolume,
    endFreq?: number
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  /** Toque táctil suave al abrir creación */
  public playTap(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(320, ctx.currentTime, 0.045, 'sine', 0.14, 180);
  }

  /** Destello cristalino al cruzar el umbral de 9.0 (Doru desbloqueado) */
  public playDoruThreshold(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(880, now, 0.26, 'sine', 0.14);
    this.playTone(1760, now, 0.22, 'sine', 0.04);
  }

  /** Confirmación ágil de 2 notas al guardar un Recuerdo (< 9.0) */
  public playSaveRecuerdo(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(523.25, now, 0.18, 'sine', 0.16);
    this.playTone(783.99, now + 0.075, 0.22, 'sine', 0.18);
  }

  /** Barrido energético (0–520ms) + acorde cálido Cmaj9 al nacer la estrella Doru */
  public playSaveDoru(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    this.playTone(220, now, 0.52, 'sine', 0.05, 520);

    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
    const ignition = now + 0.52;

    notes.forEach((freq, i) => {
      const t = ignition + i * 0.048;
      this.playTone(freq, t, 0.72, 'sine', 0.14);
      this.playTone(freq * 2, t, 0.45, 'triangle', 0.025);
    });
  }

  /** Salida rápida y neutra al eliminar un Recuerdo (< 9.0) */
  public playDeleteRecuerdo(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(300, ctx.currentTime, 0.14, 'sine', 0.13, 170);
  }

  /** Dos notas descendentes filtradas ("estrella que se apaga") al eliminar un Doru */
  public playDeleteDoru(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + 0.42);
    filter.connect(ctx.destination);

    [783.99, 659.25].forEach((freq, i) => {
      const start = now + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + 0.35);
    });
  }
}

export const soundEngine = new DoruletSoundEngine();
