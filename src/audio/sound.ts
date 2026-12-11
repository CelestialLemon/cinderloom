// Cinderloom — procedural Web Audio tabletop SFX. No audio files: every cue is
// synthesised from oscillators, filtered noise and a small generated reverb.
// Safe in Node/Vitest: without `AudioContext` every call is a silent no-op.
import type { GameEvent, PlayerIndex } from '../engine';

export type SoundEffect =
  | 'cardDraw'
  | 'cardPlay'
  | 'kindle'
  | 'strike'
  | 'volley'
  | 'aegisBreak'
  | 'freeze'
  | 'heal'
  | 'buff'
  | 'channel'
  | 'claim'
  | 'dialTurn'
  | 'shrineScore'
  | 'triad'
  | 'victory'
  | 'defeat'
  | 'uiClick'
  | 'mote'
  | 'slash'
  | 'impact'
  | 'death'
  | 'plant'
  | 'triadSwell'
  | 'tether'
  | 'resonance';

export const SOUND_EFFECTS: readonly SoundEffect[] = [
  'cardDraw',
  'cardPlay',
  'kindle',
  'strike',
  'volley',
  'aegisBreak',
  'freeze',
  'heal',
  'buff',
  'channel',
  'claim',
  'dialTurn',
  'shrineScore',
  'triad',
  'victory',
  'defeat',
  'uiClick',
  'mote',
  'slash',
  'impact',
  'death',
  'plant',
  'triadSwell',
  'tether',
  'resonance',
];

const STORAGE_MUTED = 'cinderloom.sfx.muted';
const STORAGE_VOLUME = 'cinderloom.sfx.volume';
const DEFAULT_VOLUME = 0.6;
/** Same cue can't retrigger faster than this (seconds). */
const RETRIGGER_GAP = 0.06;

type AudioCtor = new () => AudioContext;

function getAudioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function readStored(key: string): string | null {
  try {
    return safeStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  try {
    safeStorage()?.setItem(key, value);
  } catch {
    /* storage full / blocked — ignore */
  }
}

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : DEFAULT_VOLUME);

/** Semitone ratio helper. */
const st = (base: number, semis: number): number => base * Math.pow(2, semis / 12);

interface ToneOpts {
  type?: OscillatorType;
  attack?: number;
  freqEnd?: number;
  detune?: number;
  filter?: number;
}

interface NoiseOpts {
  type?: BiquadFilterType;
  freq: number;
  freqEnd?: number;
  q?: number;
  attack?: number;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private dry: GainNode | null = null;
  private wet: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted: boolean;
  private volume: number;
  private lastPlayed = new Map<SoundEffect, number>();
  private unlockBound = false;
  private failed = false;

  constructor() {
    this.muted = readStored(STORAGE_MUTED) === '1';
    const v = readStored(STORAGE_VOLUME);
    this.volume = v === null ? DEFAULT_VOLUME : clamp01(parseFloat(v));
    this.bindUnlock();
  }

  // ---------------------------------------------------------------- public API

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    writeStored(STORAGE_MUTED, muted ? '1' : '0');
    this.applyGain();
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(vol: number): void {
    this.volume = clamp01(vol);
    writeStored(STORAGE_VOLUME, String(this.volume));
    this.applyGain();
  }

  /**
   * The shared AudioContext (created lazily), for other voices such as the
   * ambient music engine. Null when audio is unsupported.
   */
  getContext(): AudioContext | null {
    return this.ensureContext();
  }

  /** True when the platform can produce sound at all. */
  isSupported(): boolean {
    return getAudioCtor() !== null;
  }

  /** Resume a suspended context (call from any user gesture). */
  resume(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => undefined);
    }
  }

  play(sfx: SoundEffect, delay = 0): void {
    if (this.muted || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
      const t = ctx.currentTime + 0.01 + Math.max(0, delay);
      const last = this.lastPlayed.get(sfx);
      if (last !== undefined && Math.abs(t - last) < RETRIGGER_GAP) return;
      this.lastPlayed.set(sfx, t);
      this.render(sfx, t);
    } catch {
      /* never let audio break gameplay */
    }
  }

  // ---------------------------------------------------------------- context

  private bindUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    this.unlockBound = true;
    const unlock = () => this.resume();
    try {
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock);
      window.addEventListener('touchstart', unlock, { passive: true });
    } catch {
      /* ignore */
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (this.failed) return null;
    const Ctor = getAudioCtor();
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
      master.connect(comp);
      comp.connect(ctx.destination);

      const dry = ctx.createGain();
      dry.gain.value = 1;
      dry.connect(master);

      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      const verb = ctx.createConvolver();
      verb.buffer = this.makeImpulse(ctx, 1.9, 2.6);
      wet.connect(verb);
      verb.connect(master);

      this.ctx = ctx;
      this.master = master;
      this.dry = dry;
      this.wet = wet;
      this.noiseBuf = this.makeNoise(ctx);
      this.applyGain();
      return ctx;
    } catch {
      this.failed = true;
      return null;
    }
  }

  private applyGain(): void {
    if (!this.ctx || !this.master) return;
    const target = this.muted ? 0 : this.volume * 0.8;
    try {
      this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    } catch {
      this.master.gain.value = target;
    }
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 1.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }
    return buf;
  }

  private makeImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let seed = 99991 + ch * 7919;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        d[i] = ((seed / 4294967296) * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }

  // ---------------------------------------------------------------- voices

  /** Envelope gain node routed to dry + reverb send. */
  private env(t: number, peak: number, attack: number, dur: number, send = 0.5): GainNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.max(0.002, attack));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, dur));
    g.connect(this.dry!);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(this.wet!);
    }
    return g;
  }

  private tone(freq: number, t: number, dur: number, peak: number, o: ToneOpts = {}, send = 0.5): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, t + dur);
    if (o.detune) osc.detune.value = o.detune;
    const g = this.env(t, peak, o.attack ?? 0.005, dur, send);
    if (o.filter) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.filter;
      osc.connect(f);
      f.connect(g);
    } else {
      osc.connect(g);
    }
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private noise(t: number, dur: number, peak: number, o: NoiseOpts, send = 0.4): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    f.frequency.setValueAtTime(o.freq, t);
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, t + dur);
    f.Q.value = o.q ?? 1;
    const g = this.env(t, peak, o.attack ?? 0.003, dur, send);
    src.connect(f);
    f.connect(g);
    src.start(t, Math.random() * 1.2);
    src.stop(t + dur + 0.05);
  }

  /** Inharmonic struck bell. */
  private bell(freq: number, t: number, dur: number, peak: number, bright = 1): void {
    const partials: Array<[number, number, number]> = [
      [0.5, 0.35, 1.3],
      [1, 1, 1],
      [1.19, 0.35, 0.8],
      [1.56, 0.3, 0.6],
      [2, 0.45 * bright, 0.55],
      [2.74, 0.25 * bright, 0.35],
      [3.76, 0.12 * bright, 0.25],
    ];
    for (const [ratio, amp, life] of partials) {
      this.tone(freq * ratio, t, dur * life, peak * amp, { attack: 0.003 }, 0.8);
    }
  }

  /** Warm harp-like pluck. */
  private pluck(freq: number, t: number, peak: number, dur = 0.9): void {
    this.tone(freq, t, dur, peak, { type: 'triangle', attack: 0.003, filter: 2800 }, 0.6);
    this.tone(freq * 2, t, dur * 0.5, peak * 0.3, { attack: 0.002 }, 0.6);
    this.tone(freq * 3, t, dur * 0.25, peak * 0.12, { attack: 0.002 }, 0.6);
  }

  // ---------------------------------------------------------------- cue designs

  private render(sfx: SoundEffect, t: number): void {
    switch (sfx) {
      case 'uiClick':
        this.noise(t, 0.04, 0.25, { type: 'bandpass', freq: 2400, q: 3 }, 0.1);
        this.tone(520, t, 0.05, 0.12, { type: 'triangle', freqEnd: 380 }, 0.1);
        break;
      case 'cardDraw':
        this.noise(t, 0.12, 0.22, { type: 'highpass', freq: 3200, freqEnd: 1800, q: 0.7 }, 0.2);
        this.noise(t + 0.03, 0.06, 0.16, { type: 'bandpass', freq: 5200, q: 2 }, 0.1);
        break;
      case 'cardPlay':
        this.noise(t, 0.05, 0.28, { type: 'bandpass', freq: 3800, q: 1.5 }, 0.15);
        this.tone(150, t + 0.02, 0.18, 0.4, { freqEnd: 90 }, 0.3);
        this.noise(t + 0.02, 0.1, 0.2, { type: 'lowpass', freq: 600, q: 1 }, 0.3);
        break;
      case 'kindle':
        this.noise(t, 0.6, 0.3, { type: 'lowpass', freq: 400, freqEnd: 2400, q: 1.2, attack: 0.15 }, 0.4);
        for (let i = 0; i < 6; i++) this.noise(t + 0.05 + i * 0.07, 0.025, 0.12, { type: 'highpass', freq: 3000, q: 1 }, 0.1);
        this.tone(st(220, 0), t + 0.2, 0.9, 0.12, { type: 'triangle', attack: 0.1 }, 0.7);
        this.tone(st(220, 7), t + 0.3, 0.9, 0.1, { type: 'triangle', attack: 0.1 }, 0.7);
        this.tone(st(440, 7), t + 0.35, 0.7, 0.05, { attack: 0.08 }, 0.8);
        break;
      case 'strike':
        this.noise(t, 0.09, 0.45, { type: 'bandpass', freq: 2600, freqEnd: 900, q: 1.5 }, 0.3);
        this.tone(1800, t, 0.35, 0.08, { type: 'square', freqEnd: 1700, filter: 4200 }, 0.5);
        this.tone(2690, t, 0.25, 0.05, { filter: 5000 }, 0.5);
        this.tone(110, t, 0.15, 0.35, { freqEnd: 60 }, 0.2);
        break;
      case 'volley':
        this.noise(t, 0.28, 0.24, { type: 'bandpass', freq: 1400, freqEnd: 4200, q: 6 }, 0.3);
        this.tone(160, t, 0.08, 0.2, { type: 'triangle', freqEnd: 90 }, 0.2);
        this.noise(t + 0.28, 0.08, 0.35, { type: 'lowpass', freq: 900, q: 1 }, 0.3);
        this.tone(120, t + 0.28, 0.12, 0.3, { freqEnd: 70 }, 0.2);
        break;
      case 'aegisBreak':
        [1568, 2093, 2637, 3136].forEach((f, i) => this.tone(f, t + i * 0.035, 0.8 - i * 0.1, 0.12, { attack: 0.002 }, 0.9));
        this.noise(t, 0.18, 0.2, { type: 'highpass', freq: 5000, q: 0.8 }, 0.6);
        break;
      case 'freeze':
        this.noise(t, 0.7, 0.14, { type: 'bandpass', freq: 6000, freqEnd: 2500, q: 4, attack: 0.08 }, 0.8);
        [st(1320, 0), st(1320, 3), st(1320, 7), st(1320, 12)].forEach((f, i) =>
          this.tone(f, t + i * 0.06, 1, 0.07, { attack: 0.01, detune: (i % 2 ? 1 : -1) * 6 }, 0.9),
        );
        break;
      case 'heal':
        [0, 4, 7, 12].forEach((s, i) => this.pluck(st(392, s), t + i * 0.08, 0.18));
        break;
      case 'buff':
        [0, 7, 12].forEach((s, i) => this.pluck(st(330, s), t + i * 0.06, 0.18, 0.7));
        this.tone(st(330, 19), t + 0.2, 0.6, 0.04, { attack: 0.05 }, 0.8);
        break;
      case 'channel':
        this.bell(st(392, 0), t, 2.2, 0.12, 0.8);
        this.tone(st(196, 0), t, 1.4, 0.08, { type: 'triangle', attack: 0.15 }, 0.7);
        break;
      case 'claim':
        this.bell(st(330, 0), t, 2.4, 0.13);
        this.bell(st(330, 7), t + 0.12, 2, 0.08);
        break;
      case 'dialTurn':
        this.noise(t, 0.6, 0.22, { type: 'lowpass', freq: 220, freqEnd: 120, q: 2, attack: 0.08 }, 0.3);
        this.noise(t, 0.5, 0.1, { type: 'bandpass', freq: 500, freqEnd: 300, q: 3, attack: 0.1 }, 0.3);
        this.bell(st(98, 0), t + 0.18, 3.8, 0.2, 0.7);
        this.tone(49, t + 0.18, 2.2, 0.15, { attack: 0.02 }, 0.4);
        break;
      case 'shrineScore':
        [0, 4, 7].forEach((s, i) => this.tone(st(523.25, s), t + i * 0.05, 1.4, 0.08, { type: 'sawtooth', filter: 2400, attack: 0.02 }, 0.7));
        this.bell(st(1046.5, 0), t + 0.1, 1.6, 0.06);
        break;
      case 'triad':
        [0, 4, 7, 12, 16].forEach((s, i) => this.tone(st(392, s), t + i * 0.09, 2.2, 0.07, { type: 'sawtooth', filter: 2600, attack: 0.04 }, 0.8));
        this.bell(st(784, 0), t + 0.45, 2.4, 0.08);
        this.bell(st(784, 7), t + 0.55, 2.2, 0.05);
        break;
      case 'mote':
        // Glassy little chime as Radiance / embers land on a counter.
        this.tone(st(1318.5, Math.floor(Math.random() * 3) * 2), t, 0.35, 0.07, { attack: 0.004 }, 0.8);
        this.tone(st(2637, 0), t + 0.02, 0.18, 0.025, { attack: 0.002 }, 0.9);
        break;
      case 'slash':
        // Quickblade: a fast airy swish with a bright edge.
        this.noise(t, 0.12, 0.32, { type: 'bandpass', freq: 1800, freqEnd: 6500, q: 3, attack: 0.01 }, 0.2);
        this.tone(3200, t + 0.05, 0.12, 0.04, { freqEnd: 2400 }, 0.4);
        break;
      case 'impact':
        // Non-combat damage (spell / Scorch): a dull thump.
        this.noise(t, 0.12, 0.38, { type: 'lowpass', freq: 900, freqEnd: 300, q: 1 }, 0.3);
        this.tone(90, t, 0.18, 0.35, { freqEnd: 50 }, 0.2);
        break;
      case 'death':
        // Crumble into ash: crackle + falling tone.
        this.noise(t, 0.5, 0.22, { type: 'bandpass', freq: 1200, freqEnd: 300, q: 0.8, attack: 0.02 }, 0.5);
        for (let i = 0; i < 5; i++) this.noise(t + 0.04 + i * 0.06, 0.03, 0.12, { type: 'highpass', freq: 2500, q: 1 }, 0.2);
        this.tone(st(220, 0), t, 0.6, 0.1, { type: 'triangle', freqEnd: st(110, 0), attack: 0.01 }, 0.6);
        break;
      case 'plant':
        // A banner pole driven into stone.
        this.noise(t, 0.08, 0.3, { type: 'lowpass', freq: 700, q: 1.5 }, 0.3);
        this.tone(140, t, 0.2, 0.32, { freqEnd: 70 }, 0.3);
        this.tone(st(660, 0), t + 0.01, 0.5, 0.04, { type: 'triangle', attack: 0.003 }, 0.7);
        break;
      case 'triadSwell':
        // Sustained choir-like swell under the Triad beams.
        [0, 7, 12, 16, 19].forEach((s, i) =>
          this.tone(st(196, s), t + i * 0.03, 2.4, 0.045, { type: 'sawtooth', filter: 1600, attack: 0.5, detune: (i % 2 ? 1 : -1) * 7 }, 0.9),
        );
        this.tone(st(98, 0), t, 2.4, 0.12, { type: 'sine', attack: 0.4 }, 0.6);
        break;
      case 'tether':
        // A glass chain snapping taut: bright metallic clinks over a short low tug.
        [0, 0.035, 0.07].forEach((d, i) => this.tone(st(2093, i * 3), t + d, 0.22, 0.05, { type: 'triangle', attack: 0.002 }, 0.6));
        this.noise(t, 0.1, 0.18, { type: 'bandpass', freq: 4200, q: 4 }, 0.3);
        this.tone(130, t + 0.02, 0.16, 0.22, { freqEnd: 85 }, 0.2);
        break;
      case 'resonance':
        // The Shrine hums: a soft bell fifth with a slow shimmer.
        this.bell(st(587.3, 0), t, 2, 0.1, 0.9);
        this.bell(st(587.3, 7), t + 0.08, 1.8, 0.06, 0.9);
        this.tone(st(293.7, 0), t, 1.2, 0.06, { type: 'triangle', attack: 0.12 }, 0.8);
        break;
      case 'victory':
        [
          [0, 0],
          [4, 0.14],
          [7, 0.28],
          [12, 0.42],
        ].forEach(([s, d]) => this.tone(st(392, s), t + d, 0.6, 0.09, { type: 'sawtooth', filter: 2200, attack: 0.02 }, 0.6));
        [0, 4, 7, 12, 16].forEach((s) => this.tone(st(392, s), t + 0.62, 2.6, 0.07, { type: 'sawtooth', filter: 2800, attack: 0.05 }, 0.8));
        this.tone(st(98, 0), t + 0.62, 2.4, 0.18, { type: 'triangle', attack: 0.05 }, 0.5);
        this.bell(st(784, 0), t + 0.66, 2.6, 0.08);
        break;
      case 'defeat':
        this.bell(st(82.4, 0), t, 4.2, 0.22, 0.5);
        [0, 3, 7].forEach((s, i) => this.tone(st(196, s), t + 0.3 + i * 0.25, 2.2, 0.06, { type: 'triangle', attack: 0.2, filter: 1200 }, 0.8));
        this.tone(st(196, -2), t + 1.3, 2.4, 0.06, { type: 'triangle', attack: 0.3, filter: 900, freqEnd: st(196, -3) }, 0.8);
        break;
    }
  }
}

export const soundEngine = new SoundEngine();

// ---------------------------------------------------------------- event mapping

export interface EventsAudioOptions {
  /** Whose point of view decides victory vs defeat. Default 0 (local player). */
  perspective?: PlayerIndex;
  /** Maximum distinct cues per batch. Default 3. */
  maxCues?: number;
  /** Gap between staggered cues, seconds. Default 0.09. */
  stagger?: number;
  engine?: Pick<SoundEngine, 'play'>;
}

const PRIORITY: Readonly<Record<SoundEffect, number>> = {
  victory: 100,
  defeat: 100,
  triad: 90,
  shrineScore: 80,
  dialTurn: 75,
  aegisBreak: 62,
  freeze: 60,
  claim: 56,
  channel: 55,
  resonance: 54,
  tether: 53,
  volley: 52,
  strike: 50,
  kindle: 45,
  cardPlay: 40,
  heal: 32,
  buff: 30,
  cardDraw: 12,
  uiClick: 5,
  // Beat-level cues only the FX director schedules; never picked from a batch.
  triadSwell: 0,
  death: 0,
  slash: 0,
  impact: 0,
  plant: 0,
  mote: 0,
};

export function eventToSound(event: GameEvent, perspective: PlayerIndex = 0): SoundEffect | null {
  switch (event.type) {
    case 'GAME_OVER':
      return event.winner === perspective ? 'victory' : 'defeat';
    case 'TRIAD_CONVERGENCE':
      return 'triad';
    case 'SHRINE_SCORED':
      return 'shrineScore';
    case 'DIAL_TURNED':
      return 'dialTurn';
    case 'AEGIS_BROKEN':
      return 'aegisBreak';
    case 'UNIT_FROZEN':
      return 'freeze';
    case 'SHRINE_CLAIMED':
      return 'claim';
    case 'UNIT_CHANNELED':
      return 'channel';
    case 'VOLLEY_FIRED':
      return 'volley';
    case 'COMBAT_STRIKE':
      return 'strike';
    case 'TETHER_GUARDED':
      return 'tether';
    case 'RESONANCE_TRIGGERED':
      return 'resonance';
    case 'CARD_KINDLED':
      return 'kindle';
    case 'UNIT_DEPLOYED':
    case 'SPELL_CAST':
    case 'UNIT_MARCHED':
    case 'UNIT_DISPLACED':
      return 'cardPlay';
    case 'UNIT_HEALED':
      return 'heal';
    case 'UNIT_BUFFED':
    case 'KEYWORD_GAINED':
    case 'DAWN_BLESSING':
      return 'buff';
    case 'CARD_DRAWN':
      return 'cardDraw';
    default:
      return null;
  }
}

/**
 * Pick the cues for an engine event batch: dedupe, keep the highest-priority
 * `maxCues`, then play them in the order they happened, slightly staggered so
 * they read as a sequence rather than a cacophony. Returns the chosen cues.
 */
export function selectEventCues(events: readonly GameEvent[], options: EventsAudioOptions = {}): SoundEffect[] {
  const perspective = options.perspective ?? 0;
  const maxCues = Math.max(1, options.maxCues ?? 3);
  const firstIndex = new Map<SoundEffect, number>();
  events.forEach((e, i) => {
    const s = eventToSound(e, perspective);
    if (s && !firstIndex.has(s)) firstIndex.set(s, i);
  });
  let cues = [...firstIndex.keys()];
  // A game-ending cue drowns out everything else.
  const ending = cues.find((s) => s === 'victory' || s === 'defeat');
  if (ending) return [ending];
  cues = cues.sort((a, b) => PRIORITY[b] - PRIORITY[a]).slice(0, maxCues);
  return cues.sort((a, b) => firstIndex.get(a)! - firstIndex.get(b)!);
}

export function playEventsAudio(events: readonly GameEvent[], options: EventsAudioOptions = {}): SoundEffect[] {
  const cues = selectEventCues(events, options);
  const engine = options.engine ?? soundEngine;
  const gap = options.stagger ?? 0.09;
  cues.forEach((s, i) => {
    try {
      engine.play(s, i * gap);
    } catch {
      /* ignore */
    }
  });
  return cues;
}
