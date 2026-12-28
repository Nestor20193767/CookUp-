const STORAGE_KEY = 'dorulet_sound_enabled';

class DoruletSoundEngine {
  private ctx: AudioContext | null = null;
  private masterVolume = 0.22;
  private lastMedalSpinAt = 0;

  // Sustained warm low-pass pad nodes for Wrapped Story Mode (monthly & annual)
  private ambienceOscs: OscillatorNode[] = [];
  private ambienceGain: GainNode | null = null;
  private ambienceRunning = false;
  private ambienceMode: 'monthly' | 'annual' | null = null;

  public isEnabled(): boolean {
    if (typeof window === 'undefined') return false;
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === null ? true : saved === 'true';
  }

  public setEnabled(enabled: boolean): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, String(enabled));
    if (!enabled) {
      this.stopWrappedAmbience();
      this.stopAnnualAmbience();
    }
  }

  /** Pre-unlocks AudioContext inside a direct user gesture (helps iOS Safari before async saves). */
  public unlock(): void {
    this.getContext();
  }

  /** Subtle Android/Capacitor haptic feedback synchronized with UI micro-interactions. */
  public haptic(pattern: number | number[] = 8): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // ignore unsupported browsers (e.g. iOS Safari)
    }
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

  /** Clic ultra corto y suave (22ms) para chips de filtros, categorías y barras de gráficos */
  public playChipTick(): void {
    this.haptic(8);
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(520, ctx.currentTime, 0.022, 'sine', 0.085, 380);
  }

  /** Clic orgánico de ruleta para la Brújula (440Hz–560Hz, 15ms) */
  public playRouletteTick(step = 0): void {
    this.haptic(6);
    const ctx = this.getContext();
    if (!ctx) return;
    const freq = 440 + ((step * 24) % 120);
    this.playTone(freq, ctx.currentTime, 0.016, 'triangle', 0.075, freq * 0.85);
  }

  private lastScratchAt = 0;

  /** Grano sutil de Polvo Estelar (ruido blanco filtrado, throttle 70ms, vol 0.03) */
  public playScratchGrain(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastScratchAt < 70) return;
    this.lastScratchAt = nowMs;
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const len = Math.floor(ctx.sampleRate * 0.035);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, ctx.currentTime);
      filter.Q.setValueAtTime(1.8, ctx.currentTime);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.032, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.035);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(ctx.currentTime);
    } catch {
      // ignore
    }
  }

  /** Choque metálico-cristalino breve y elegante al abrir Sincronía (espadas chocando) */
  public playSwordClash(): void {
    this.haptic([14, 24, 10]);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    try {
      // Short bright metallic scrape transient (~40ms)
      const len = Math.floor(ctx.sampleRate * 0.045);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(3800, now);
      hp.Q.setValueAtTime(2.6, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.08, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      src.connect(hp);
      hp.connect(nGain);
      nGain.connect(ctx.destination);
      src.start(now);

      // Refined crystalline blade ring harmonics (1320Hz + 1980Hz + 2790Hz, 160ms decay)
      this.playTone(1320, now, 0.16, 'triangle', 0.085, 1290);
      this.playTone(1980, now + 0.006, 0.14, 'sine', 0.07, 1940);
      this.playTone(2790, now + 0.01, 0.11, 'sine', 0.045, 2720);
    } catch {
      // ignore
    }
  }

  /** Enfoque óptico suave (160ms) + 3 destellos celesta ascendentes al aparecer las estrellas del Telescopio */
  public playTelescopeFocus(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Soft precision lens turn glide at 160ms
    this.playTone(260, now + 0.16, 0.09, 'sine', 0.045, 340);
    // 3 tiny ascending celesta twinkles (A5, C6, E6) synced with the 3 stars (420ms, 510ms, 600ms)
    const stars = [
      { freq: 880.0, delay: 0.42 },
      { freq: 1046.5, delay: 0.51 },
      { freq: 1318.51, delay: 0.6 },
    ];
    stars.forEach((st) => {
      this.playTone(st.freq, now + st.delay, 0.095, 'sine', 0.05);
      this.playTone(st.freq * 2, now + st.delay, 0.06, 'triangle', 0.014);
    });
  }

  /** Micro-tics de pivote magnético (340ms, 490ms) + timbre cristalino al fijar el Norte en Brújula (650ms) */
  public playCompassLock(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Subtle magnetic bearing ticks while oscillating
    this.playTone(540, now + 0.34, 0.018, 'sine', 0.04, 460);
    this.playTone(480, now + 0.49, 0.018, 'sine', 0.038, 410);
    // Crystalline North-lock chime (G5 + D6) at 650ms
    this.playTone(783.99, now + 0.65, 0.14, 'sine', 0.065);
    this.playTone(1174.66, now + 0.67, 0.13, 'triangle', 0.032);
    window.setTimeout(() => this.haptic(8), 650);
  }

  /** Sonido orgánico de interruptor (45ms) para toggles de Ajustes, tema y filtros */
  public playSwitch(isOn: boolean): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (isOn) {
      this.playTone(360, now, 0.045, 'sine', 0.1, 540);
    } else {
      this.playTone(480, now, 0.045, 'sine', 0.095, 320);
    }
  }

  /** Doble pulso grave y suave (60ms c/u) únicamente para validación de campos vacíos o PIN */
  public playSoftError(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(190, now, 0.06, 'sine', 0.11);
    this.playTone(165, now + 0.075, 0.06, 'sine', 0.11);
  }

  /** Destello cristalino al cruzar el umbral de 9.0 (Doru desbloqueado) */
  public playDoruThreshold(): void {
    this.haptic([15, 40, 25]);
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

  /* ========================================================================
     WRAPPED STORY MODE — AMBIENCE & STORY CHOREOGRAPHY SOUNDS
     ======================================================================== */

  /** Transición suave tipo whoosh discreto al avanzar o retroceder de lámina */
  public playStorySlide(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(250, now, 0.12, 'sine', 0.075, 430);
    this.playTone(500, now + 0.02, 0.1, 'triangle', 0.02, 680);
  }

  /** Micro-tick sutil sincronizado con los count-up numéricos */
  public playCountTick(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(680, ctx.currentTime, 0.032, 'sine', 0.055, 560);
  }

  /** 3 toques suaves escalonados (60ms) al desplegar el abanico de fotos */
  public playCardFan(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [390, 470, 560].forEach((freq, i) => {
      this.playTone(freq, now + i * 0.06, 0.065, 'sine', 0.085, freq * 0.72);
    });
  }

  /** Nota ascendente tipo celesta al aparecer cada logro o escalón del podio */
  public playBadgePop(index = 0): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const freq = scale[Math.max(0, index) % scale.length];
    const now = ctx.currentTime;
    this.playTone(freq, now, 0.24, 'sine', 0.1);
    this.playTone(freq * 2, now, 0.14, 'triangle', 0.02);
  }

  /** Timbre metálico/cristalino muy sutil al impulsar un giro rápido de medalla 3D (cooldown 350ms) */
  public playMedalSpin(intensity = 1): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastMedalSpinAt < 350) return;
    const ctx = this.getContext();
    if (!ctx) return;
    this.lastMedalSpinAt = nowMs;

    const clamped = Math.max(0.35, Math.min(1.2, intensity));
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2100 + clamped * 500, now);
    filter.Q.setValueAtTime(3.2, now);
    filter.connect(ctx.destination);

    [1567.98, 2349.32].forEach((freq, i) => {
      const start = now + i * 0.022;
      const dur = 0.14 + clamped * 0.06;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.04, start + dur);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.075 * clamped, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    });
  }

  /** Nota pentatónica en timbre de celesta al encender cada estrella de la constelación */
  public playConstellationStep(index = 0, isDoru = false): void {
    const ctx = this.getContext();
    if (!ctx) return;
    // C major pentatonic across two registers (warm nocturnal celesta)
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const freq = pentatonic[Math.max(0, index) % pentatonic.length];
    const now = ctx.currentTime;

    this.playTone(freq, now, isDoru ? 0.56 : 0.3, 'sine', isDoru ? 0.13 : 0.09);
    this.playTone(freq * 2, now, isDoru ? 0.34 : 0.16, 'triangle', isDoru ? 0.032 : 0.016);
    if (isDoru) {
      // Shimmering fifth + crystal octave accent for Doru stars (9.0+)
      this.playTone(freq * 1.498, now + 0.045, 0.48, 'sine', 0.075);
      this.playTone(freq * 3, now + 0.03, 0.24, 'sine', 0.014);
    }
  }

  /** Ignición cristalina de estrella Doru durante el Recorrido 3D de la Constelación */
  public playConstellationDoruIgnite(index = 0): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const base = pentatonic[Math.max(0, index) % pentatonic.length];
    const now = ctx.currentTime;
    this.playTone(base, now, 0.62, 'sine', 0.11);
    this.playTone(base * 1.5, now + 0.04, 0.54, 'sine', 0.085);
    this.playTone(base * 2, now + 0.08, 0.44, 'triangle', 0.032);
    this.playTone(base * 3, now + 0.11, 0.26, 'sine', 0.016);
  }

  /** Estela ultra suave de estrella fugaz al entrar cada avatar en el Wrapped de Órbita */
  public playShootingStarEntry(index = 0): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const startFreq = 760 + (index % 5) * 90;
    this.playTone(startFreq, now, 0.11, 'sine', 0.045, startFreq * 1.48);
    this.playTone(startFreq * 2, now + 0.025, 0.08, 'triangle', 0.015, startFreq * 2.1);
  }

  /** Clic magnético muy sutil al encajar la medalla 3D en 0° o 180° */
  public playMedalSnap(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(680, ctx.currentTime, 0.018, 'sine', 0.052, 540);
  }

  /** Toque ultra suave (14ms) al cambiar de pestaña en la barra inferior */
  public playTabTick(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(440, ctx.currentTime, 0.015, 'sine', 0.055, 340);
  }

  /** Gotita luminosa al fijar una ubicación o GPS en el buscador de lugares */
  public playPinDrop(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(420, now, 0.045, 'sine', 0.075, 640);
    this.playTone(840, now + 0.02, 0.04, 'triangle', 0.02, 960);
  }

  /** Clic suave tipo obturador Polaroid al adjuntar una foto */
  public playPhotoShutter(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(880, ctx.currentTime, 0.022, 'triangle', 0.06, 260);
  }

  /** Acorde luminoso expansivo al revelar el arquetipo o el Recuerdo #1 */
  public playWrappedReveal(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = [440.0, 554.37, 659.25, 880.0];
    chord.forEach((freq, i) => {
      const t = now + i * 0.055;
      this.playTone(freq, t, 0.65, 'sine', 0.1);
      this.playTone(freq * 2, t, 0.35, 'triangle', 0.018);
    });
  }

  /** Pad ambiental cálido y minimalista (vol 0.04, lowpass) para Modo Story Mensual */
  public startWrappedAmbience(): void {
    if (this.ambienceRunning && this.ambienceMode === 'monthly') return;
    if (this.ambienceRunning) this.stopWrappedAmbience();
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, now);
    filter.Q.setValueAtTime(0.7, now);

    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(0.04, now + 0.65);

    filter.connect(master);
    master.connect(ctx.destination);

    // Warm Cmaj7 chord in low-mid register (C3, G3, B3, E4)
    const freqs = [130.81, 196.0, 246.94, 329.63];
    const oscs: OscillatorNode[] = freqs.map((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(idx === 0 ? 0.45 : 0.22, now);
      osc.connect(subGain);
      subGain.connect(filter);
      osc.start(now);
      return osc;
    });

    this.ambienceOscs = oscs;
    this.ambienceGain = master;
    this.ambienceRunning = true;
    this.ambienceMode = 'monthly';
  }

  /** Detiene suavemente el pad ambiental al pausar, mutear o cerrar Story */
  public stopWrappedAmbience(): void {
    if (!this.ambienceRunning) return;
    this.ambienceRunning = false;
    this.ambienceMode = null;

    const ctx = this.ctx;
    const gain = this.ambienceGain;
    const oscs = this.ambienceOscs;
    this.ambienceGain = null;
    this.ambienceOscs = [];

    if (ctx && gain) {
      const now = ctx.currentTime;
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
      } catch {
        // ignore if context closed
      }
      window.setTimeout(() => {
        oscs.forEach((o) => {
          try {
            o.stop();
            o.disconnect();
          } catch {
            // ignore
          }
        });
        try {
          gain.disconnect();
        } catch {
          // ignore
        }
      }, 360);
    } else {
      oscs.forEach((o) => {
        try {
          o.stop();
          o.disconnect();
        } catch {
          // ignore
        }
      });
    }
  }

  /* ========================================================================
     ANNUAL CONSTELLATION EDITION — SPACIOUS COSMIC AUDIO
     ======================================================================== */

  /** Pad espacial cálido y profundo (quinta justa + novena suave, vol 0.04, lowpass) */
  public startAnnualAmbience(): void {
    if (this.ambienceRunning && this.ambienceMode === 'annual') return;
    if (this.ambienceRunning) this.stopWrappedAmbience();
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.Q.setValueAtTime(0.85, now);

    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(0.04, now + 0.9);

    filter.connect(master);
    master.connect(ctx.destination);

    // Deep open 5th + warm 9th (C2, G2, D3, G3, B3)
    const freqs = [65.41, 98.0, 146.83, 196.0, 246.94];
    const oscs: OscillatorNode[] = freqs.map((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx < 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(idx === 0 ? 0.38 : idx === 1 ? 0.28 : 0.14, now);
      osc.connect(subGain);
      subGain.connect(filter);
      osc.start(now);
      return osc;
    });

    this.ambienceOscs = oscs;
    this.ambienceGain = master;
    this.ambienceRunning = true;
    this.ambienceMode = 'annual';
  }

  public stopAnnualAmbience(): void {
    this.stopWrappedAmbience();
  }

  /** Barrido suave de profundidad al cruzar entre láminas del Wrapped Anual (Portal 3D) */
  public playAnnualPortal(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(190, now, 0.24, 'sine', 0.08, 390);
    this.playTone(587.33, now + 0.05, 0.22, 'triangle', 0.025, 880);
  }

  /** Pulso ascendente suave (850ms) durante la anticipación del #1 del año */
  public playAnnualSuspense(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(174.61, now, 0.85, 'sine', 0.075, 392.0);
    this.playTone(261.63, now + 0.12, 0.72, 'triangle', 0.025, 523.25);
  }

  /** Acorde arpegiado amplio y brillante para la revelación del momento del año */
  public playAnnualFinale(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const arp = [261.63, 392.0, 493.88, 587.33, 659.25, 783.99, 1046.5];
    arp.forEach((freq, i) => {
      const t = now + i * 0.058;
      this.playTone(freq, t, 0.95, 'sine', 0.11);
      this.playTone(freq * 2, t, 0.52, 'triangle', 0.02);
    });
  }

  /* ========================================================================
     ÓRBITAS (SHARED SPACES) — CONTEXT SWITCH, COPY CODE & ORBITAL RITUALS
     ======================================================================== */

  /** Barrido aéreo suave (340Hz -> 480Hz, 65ms) al cambiar entre Mi Álbum y una Órbita */
  public playCircleSwitch(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(340, ctx.currentTime, 0.065, 'sine', 0.09, 480);
  }

  /** Doble tic cristalino muy corto (620Hz + 780Hz) al copiar código o enlace de Órbita */
  public playCopyCode(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(620, now, 0.022, 'sine', 0.085);
    this.playTone(780, now + 0.036, 0.028, 'sine', 0.095);
  }

  /**
   * Ritual de creación / unión a una Órbita:
   * - 0–520ms: barrido orbital continuo en dos voces (acompaña el viaje en espiral)
   * - 550ms: acorde cálido de celesta sincronizado con el encaje del anillo
   *   ('pareja': dúo íntimo E5–G5–C6 | 'grupal': tríada abierta C5–E5–G5–C6)
   */
  public playCircleCreate(variant: 'pareja' | 'grupal' = 'pareja'): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Orbital spiral convergence sweep (0–520ms)
    this.playTone(261.63, now, 0.52, 'sine', 0.055, 523.25);
    this.playTone(392.0, now + 0.04, 0.48, 'triangle', 0.028, 587.33);

    // 2. Ring lock-in celesta chord at 550ms
    const lockAt = now + 0.54;
    const notes =
      variant === 'pareja'
        ? [659.25, 783.99, 1046.5] // E5, G5, C6 (intimate couple harmonic)
        : [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6 (3-star orbital triad)

    notes.forEach((freq, i) => {
      const t = lockAt + i * 0.045;
      this.playTone(freq, t, 0.58, 'sine', 0.11);
      this.playTone(freq * 2, t, 0.32, 'triangle', 0.022);
    });
  }

  /** Arpegio cálido de apertura para "Constelación de la Órbita" (Wrapped Blend) */
  public playOrbitBlendIntro(isCouple = true): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Gentle orbital whoosh + warm ascending Cmaj9 celesta arpeggio
    this.playTone(261.63, now, 0.45, 'sine', 0.05, 523.25);
    const notes = isCouple
      ? [523.25, 659.25, 783.99, 987.77, 1046.5]
      : [440.0, 523.25, 659.25, 783.99, 987.77, 1174.66];
    notes.forEach((freq, i) => {
      const t = now + 0.28 + i * 0.062;
      this.playTone(freq, t, 0.65, 'sine', 0.1);
      this.playTone(freq * 2, t, 0.34, 'triangle', 0.02);
    });
  }

  /** Alias semántico al unirse a una Órbita */
  public playCircleJoin(variant: 'pareja' | 'grupal' = 'pareja'): void {
    this.playCircleCreate(variant);
  }

  /**
   * Ritual de salida / eliminación de Órbita (0–650ms):
   * - 0–280ms: descenso suave con filtro lowpass cerrándose (pérdida de brillo y arcos)
   * - 280–620ms: polvo estelar en ruido filtrado bandpass descendente (gravedad suave)
   */
  public playCircleDissolve(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Act 1: Dimming lowpass descent (0–280ms)
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(340, now + 0.36);
    lp.connect(ctx.destination);

    [783.99, 587.33, 523.25].forEach((freq, i) => {
      const start = now + i * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.095, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(gain);
      gain.connect(lp);
      osc.start(start);
      osc.stop(start + 0.26);
    });

    // Act 2: Synthesized soft stardust noise (280–620ms, zero external MP3)
    try {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.floor(sampleRate * 0.34);
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, now + 0.26);
      bp.frequency.exponentialRampToValueAtTime(700, now + 0.6);
      bp.Q.setValueAtTime(1.8, now + 0.26);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now + 0.26);
      nGain.gain.linearRampToValueAtTime(0.036, now + 0.31);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now + 0.26);
      noise.stop(now + 0.62);
    } catch {
      // ignore audio buffer restriction on older WebKit
    }
  }
}

export const soundEngine = new DoruletSoundEngine();
