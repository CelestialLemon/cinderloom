// Cinderloom — procedural ambient music. Slow, modal and atmospheric: a warm
// drone bed (detuned pads + sub) under sparse plucked-harp and bell motifs
// that wander a mode chosen by the Sundial phase. Everything is synthesised
// live on the shared AudioContext; no audio files.
//
// Music never starts on its own: `start()` waits for a user gesture (browser
// autoplay policy and good manners), and the player can mute it or set its
// volume independently of the sound effects. Safe in Node/Vitest (no-op).
import { soundEngine, type SoundEngine } from './sound';

export type MusicMood = 'dawn' | 'zenith' | 'eclipse';

const STORAGE_MUTED = 'cinderloom.music.muted';
const STORAGE_VOLUME = 'cinderloom.music.volume';
const DEFAULT_VOLUME = 0.45;
/** Overall music level relative to the SFX bus (music sits well underneath). */
const MUSIC_HEADROOM = 0.32;

interface MoodDef {
  /** Drone root (Hz). */
  root: number;
  /** Mode as semitone offsets from the root. */
  scale: number[];
  /** Drone chord (semitones above root) — root, fifth, colour tone. */
  drone: number[];
  /** Pad brightness (lowpass cutoff Hz). */
  cutoff: number;
  /** Seconds between motif steps, and the chance a step plays a note. */
  step: number;
  density: number;
  /** Motif register: octaves above the root. */
  octave: number;
  bellChance: number;
}

// D-centred modes: Dawn = Dorian (warm, hopeful), Zenith = Lydian (bright,
// suspended), Eclipse = Phrygian a fourth lower (dark, veiled).
const MOODS: Readonly<Record<MusicMood, MoodDef>> = {
  dawn: { root: 73.42, scale: [0, 2, 3, 5, 7, 9, 10], drone: [0, 7, 14], cutoff: 900, step: 0.62, density: 0.42, octave: 3, bellChance: 0.18 },
  zenith: { root: 73.42, scale: [0, 2, 4, 6, 7, 9, 11], drone: [0, 7, 16], cutoff: 1500, step: 0.5, density: 0.5, octave: 3, bellChance: 0.26 },
  eclipse: { root: 55.0, scale: [0, 1, 3, 5, 7, 8, 10], drone: [0, 7, 15], cutoff: 560, step: 0.82, density: 0.3, octave: 3, bellChance: 0.12 },
};

function readStored(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? (window.localStorage?.getItem(key) ?? null) : null;
  } catch {
    return null;
  }
}
function writeStored(key: string, v: string): void {
  try {
    window.localStorage?.setItem(key, v);
  } catch {
    /* ignore */
  }
}
const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : DEFAULT_VOLUME);
const st = (base: number, semis: number): number => base * Math.pow(2, semis / 12);

interface DroneVoice {
  oscs: OscillatorNode[];
  gain: GainNode;
}

type Listener = () => void;

export class MusicEngine {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private bus: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private wet: GainNode | null = null;
  private lfo: OscillatorNode | null = null;
  private drone: DroneVoice | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private nextStep = 0;
  private degree = 0;
  private phraseLeft = 0;
  private mood: MusicMood = 'dawn';
  private wanted = false;
  private running = false;
  private muted: boolean;
  private volume: number;
  private gestureBound = false;
  private listeners = new Set<Listener>();

  constructor(private readonly sfx: Pick<SoundEngine, 'getContext'> = soundEngine) {
    this.muted = readStored(STORAGE_MUTED) === '1';
    const v = readStored(STORAGE_VOLUME);
    this.volume = v === null ? DEFAULT_VOLUME : clamp01(parseFloat(v));
  }

  // ---------------------------------------------------------------- settings

  isMuted(): boolean {
    return this.muted;
  }
  getVolume(): number {
    return this.volume;
  }
  setMuted(m: boolean): void {
    this.muted = m;
    writeStored(STORAGE_MUTED, m ? '1' : '0');
    this.applyGain();
    if (!m && this.wanted) this.tryStart();
    this.emit();
  }
  setVolume(v: number): void {
    this.volume = clamp01(v);
    writeStored(STORAGE_VOLUME, String(this.volume));
    this.applyGain();
    this.emit();
  }
  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  private emit(): void {
    for (const l of this.listeners) l();
  }

  // ---------------------------------------------------------------- lifecycle

  /** Ask for music. It begins once the page has had a user gesture. */
  start(mood: MusicMood = this.mood): void {
    this.mood = mood;
    this.wanted = true;
    this.bindVisibility();
    this.tryStart();
  }

  private visBound = false;
  /** Pause the voices while the tab is hidden (no CPU for an unheard drone). */
  private bindVisibility(): void {
    if (this.visBound || typeof document === 'undefined') return;
    this.visBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.running) this.halt(0.2);
      } else if (this.wanted) this.tryStart();
    });
  }

  /** Fade out and release every voice. */
  stop(): void {
    this.wanted = false;
    this.halt(1.2);
  }

  /** Cross-fade the drone and motif mode to a new Sundial phase. */
  setMood(mood: MusicMood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    if (!this.running || !this.ctx) return;
    try {
      const def = MOODS[mood];
      const t = this.ctx.currentTime;
      this.padFilter?.frequency.setTargetAtTime(def.cutoff, t, 1.2);
      this.swapDrone(def, 3.5);
      this.degree = 0;
      // A low bell marks the turn of the dial.
      this.bell(st(def.root, 24), t + 0.4, 0.05);
    } catch {
      /* ignore */
    }
  }

  private hasGesture(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    return ua ? ua.hasBeenActive : true;
  }

  private tryStart(): void {
    if (this.running || !this.wanted || this.muted || this.volume <= 0) return;
    if (typeof window === 'undefined') return;
    if (!this.hasGesture()) {
      this.bindGesture();
      return;
    }
    const ctx = this.sfx.getContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
      this.build(ctx);
      this.running = true;
      this.nextStep = ctx.currentTime + 1.2;
      this.phraseLeft = 4;
      this.schedule();
    } catch {
      this.running = false;
    }
  }

  private bindGesture(): void {
    if (this.gestureBound) return;
    this.gestureBound = true;
    const go = () => {
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
      this.gestureBound = false;
      this.tryStart();
    };
    window.addEventListener('pointerdown', go, { passive: true });
    window.addEventListener('keydown', go);
  }

  private build(ctx: AudioContext): void {
    this.ctx = ctx;
    const out = ctx.createGain();
    out.gain.value = 0.0001;
    out.connect(ctx.destination);
    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(out);
    // Long, dark hall for the motifs.
    const verb = ctx.createConvolver();
    verb.buffer = this.makeImpulse(ctx, 4.2, 2.2);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    const verbTone = ctx.createBiquadFilter();
    verbTone.type = 'lowpass';
    verbTone.frequency.value = 3200;
    wet.connect(verb);
    verb.connect(verbTone);
    verbTone.connect(out);

    const def = MOODS[this.mood];
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = def.cutoff;
    padFilter.Q.value = 0.7;
    padFilter.connect(bus);
    // Slow breathing on the pad cutoff.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.045;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 260;
    lfo.connect(lfoAmt);
    lfoAmt.connect(padFilter.frequency);
    lfo.start();

    this.out = out;
    this.bus = bus;
    this.wet = wet;
    this.padFilter = padFilter;
    this.lfo = lfo;
    this.swapDrone(def, 4);
    this.applyGain(3);
  }

  private swapDrone(def: MoodDef, fade: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.padFilter) return;
    const t = ctx.currentTime;
    const old = this.drone;
    if (old) {
      old.gain.gain.cancelScheduledValues(t);
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0.0001, t + fade);
      for (const o of old.oscs) o.stop(t + fade + 0.1);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(1, t + fade);
    gain.connect(this.padFilter);
    const send = ctx.createGain();
    send.gain.value = 0.25;
    gain.connect(send);
    if (this.wet) send.connect(this.wet);
    const oscs: OscillatorNode[] = [];
    const voice = (freq: number, type: OscillatorType, level: number, detune: number) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = level;
      o.connect(g);
      g.connect(gain);
      o.start(t);
      oscs.push(o);
    };
    voice(def.root / 2, 'sine', 0.22, 0);
    def.drone.forEach((s, i) => {
      const f = st(def.root, s);
      voice(f, 'sawtooth', 0.05 / (i + 1), -7);
      voice(f, 'sawtooth', 0.05 / (i + 1), 6);
      voice(f, 'triangle', 0.09 / (i + 1), 0);
    });
    this.drone = { oscs, gain };
  }

  private schedule(): void {
    if (!this.running || !this.ctx) return;
    const ctx = this.ctx;
    // Look ahead ~0.6s; the timer wakes every 250ms.
    try {
      while (this.nextStep < ctx.currentTime + 0.6) {
        this.playStep(this.nextStep);
        const def = MOODS[this.mood];
        this.nextStep += def.step * (Math.random() < 0.15 ? 2 : 1);
      }
    } catch {
      /* ignore */
    }
    this.timer = setTimeout(() => this.schedule(), 250);
  }

  private playStep(t: number): void {
    const def = MOODS[this.mood];
    if (this.phraseLeft <= 0) {
      // Breathe between phrases.
      this.phraseLeft = 3 + Math.floor(Math.random() * 5);
      this.nextStep += def.step * (2 + Math.floor(Math.random() * 3));
      return;
    }
    this.phraseLeft--;
    if (Math.random() > def.density) return;
    // Gentle random walk on the mode, gravitating home.
    const move = [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)]!;
    this.degree = Math.max(-2, Math.min(9, this.degree + move + (this.degree > 6 ? -1 : 0)));
    const n = def.scale.length;
    const oct = Math.floor(this.degree / n);
    const semis = def.scale[((this.degree % n) + n) % n]! + oct * 12;
    const f = st(def.root, def.octave * 12 + semis);
    const vel = 0.045 + Math.random() * 0.03;
    if (Math.random() < def.bellChance) this.bell(f * (Math.random() < 0.5 ? 1 : 2), t, vel * 0.8);
    else this.pluck(f, t, vel);
    // Occasional low answering note.
    if (Math.random() < 0.12) this.pluck(st(def.root, 12 + def.drone[1]!), t + def.step * 0.5, 0.04);
  }

  private pluck(freq: number, t: number, peak: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.bus || !this.wet) return;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3200, t);
    f.frequency.exponentialRampToValueAtTime(600, t + 1.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    const g2 = ctx.createGain();
    g2.gain.value = 0.25;
    o.connect(f);
    o2.connect(g2);
    g2.connect(f);
    f.connect(g);
    g.connect(this.bus);
    g.connect(this.wet);
    o.start(t);
    o2.start(t);
    o.stop(t + 2.3);
    o2.stop(t + 2.3);
  }

  private bell(freq: number, t: number, peak: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.bus || !this.wet) return;
    for (const [ratio, amp, life] of [
      [1, 1, 3.2],
      [2.01, 0.4, 2],
      [2.76, 0.22, 1.3],
      [5.4, 0.08, 0.7],
    ] as const) {
      const o = ctx.createOscillator();
      o.frequency.value = freq * ratio;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak * amp, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + life);
      o.connect(g);
      g.connect(this.wet);
      const d = ctx.createGain();
      d.gain.value = 0.5;
      g.connect(d);
      d.connect(this.bus);
      o.start(t);
      o.stop(t + life + 0.05);
    }
  }

  private applyGain(fade = 0.4): void {
    if (!this.ctx || !this.out) return;
    const target = this.muted ? 0.0001 : Math.max(0.0001, this.volume * MUSIC_HEADROOM);
    try {
      const t = this.ctx.currentTime;
      this.out.gain.cancelScheduledValues(t);
      this.out.gain.setValueAtTime(Math.max(0.0001, this.out.gain.value), t);
      this.out.gain.linearRampToValueAtTime(target, t + fade);
    } catch {
      this.out.gain.value = target;
    }
    if (this.muted) {
      // Keep the CPU idle while muted: release the voices after the fade.
      const ctx = this.ctx;
      setTimeout(() => {
        if (this.muted && this.ctx === ctx) this.halt(0);
      }, fade * 1000 + 50);
    }
  }

  private halt(fade: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const ctx = this.ctx;
    const out = this.out;
    const drone = this.drone;
    const lfo = this.lfo;
    this.running = false;
    this.ctx = null;
    this.out = null;
    this.bus = null;
    this.wet = null;
    this.padFilter = null;
    this.drone = null;
    this.lfo = null;
    if (!ctx || !out) return;
    try {
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), t);
      out.gain.linearRampToValueAtTime(0.0001, t + Math.max(0.02, fade));
      for (const o of drone?.oscs ?? []) o.stop(t + fade + 0.1);
      lfo?.stop(t + fade + 0.1);
      setTimeout(() => {
        try {
          out.disconnect();
        } catch {
          /* ignore */
        }
      }, (fade + 0.3) * 1000);
    } catch {
      /* ignore */
    }
  }

  private makeImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let seed = 424243 + ch * 7027;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        d[i] = ((seed / 4294967296) * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }
}

export const musicEngine = new MusicEngine();
