// Cinderloom — the battle FX director.
//
// Every engine action yields an ordered `GameEvent[]`. The director turns that
// list into a short timeline of visual beats played on a fixed overlay:
//
//   commit(): director.prepare(before, events)   ← DOM still shows `before`:
//             capture source rects (hand cards, dying tiles) + clone ghosts,
//             hold HUD counters at their old values
//   setGame(after) → React renders → useLayoutEffect: director.run()
//             ← DOM shows `after`: read target rects, hide freshly deployed
//               tiles until their card lands, then schedule every beat
//
// Game state is never delayed: input stays live, and a new action simply
// settles (fast-forwards) whatever is still playing. The AI playback waits for
// `remainingMs()` so the Warden's moves read one at a time; Skip settles
// instantly. New effects hook in by handling an event type in `plan()` and
// aiming at an anchor from `anchors.ts`.
import { useSyncExternalStore } from 'react';
import { getCard, type GameEvent, type GameState, type PlayerIndex, type ShrineId } from '../../../engine';
import { ORDER_META } from '../../../art';
import { eventToSound, playEventsAudio, soundEngine, type SoundEffect } from '../../../audio';
import { boxOf, fxBox, fxEl, type Box } from './anchors';
import {
  boxGlow,
  burnCard,
  burst,
  cardBack,
  dissolve,
  fadeIn,
  flash,
  floatText,
  flyCard,
  glideFrom,
  landing,
  lunge,
  motes,
  plantBanner,
  pop,
  projectile,
  resonancePulse,
  shake,
  shatter,
  slash,
  sweep,
  tetherChain,
  triadConvergence,
} from './effects';
import { FxStage, centerOf, sanitizeClone, type Pt } from './primitives';
import { getAnimMode, type AnimMode } from './settings';

export interface FxBatchOptions {
  /** Play no animation at all (Skip, mulligan): just settle and play the batch's sound. */
  instant?: boolean;
  /** Time scale (1 = normal; < 1 = faster, e.g. AI at 2x). */
  scale?: number;
  /** Local player's seat. */
  perspective?: PlayerIndex;
  /** Display names per seat, for set-piece titles ("Morwen holds all three Shrines!"). */
  names?: readonly [string, string];
}

interface Captured {
  box: Box;
  clone: HTMLElement | null;
}

interface Pending {
  before: GameState;
  events: GameEvent[];
  scale: number;
  mode: AnimMode;
  perspective: PlayerIndex;
  names: readonly [string, string];
  hands: Map<string, Captured>;
  units: Map<string, Captured>;
  handBefore: Set<string>;
}

const SCORE_COLOR: Readonly<Record<'me' | 'foe', { color: string; core: string; glow: string; flag: string }>> = {
  me: { color: '#fbbf24', core: '#fffbeb', glow: 'rgba(252,211,77,0.9)', flag: '#d97706' },
  foe: { color: '#fb7185', core: '#fff1f2', glow: 'rgba(251,113,133,0.9)', flag: '#be123c' },
};

/** Tether chains are glass-blue; Resonance rings are eclipse-violet. */
export const TETHER_COLOR = '#7dd3fc';
export const RESONANCE_COLOR = '#c4b5fd';
const SHRINE_ORDER = ['verdant', 'crown', 'cinder'] as const;

export const DIAL_SWEEP: Readonly<Record<string, string>> = { dawn: '#fda4af', zenith: '#fde047', eclipse: '#a78bfa' };

// ---------------------------------------------------------------- held HUD values

type HoldListener = () => void;

/**
 * While motes / embers are in flight, HUD counters keep showing their old value
 * and tick up when the effect lands. Components read through `useFxHold`.
 */
class HoldStore {
  private values = new Map<string, unknown>();
  private listeners = new Set<HoldListener>();
  subscribe = (l: HoldListener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  get(key: string): unknown {
    return this.values.get(key);
  }
  set(key: string, v: unknown): void {
    this.values.set(key, v);
    this.emit();
  }
  clear(key?: string): void {
    if (key === undefined) {
      if (this.values.size === 0) return;
      this.values.clear();
    } else if (!this.values.delete(key)) return;
    this.emit();
  }
  private emit(): void {
    for (const l of this.listeners) l();
  }
}

// ---------------------------------------------------------------- director

export class FxDirector {
  readonly stage = new FxStage();
  readonly holds = new HoldStore();
  private pending: Pending | null = null;
  private busyUntil = 0;

  attach(root: HTMLElement | null): void {
    this.stage.root = root;
    if (!root) this.settle();
  }

  /** Milliseconds until the current timeline's last meaningful beat. */
  remainingMs(): number {
    return Math.max(0, this.busyUntil - now());
  }

  /** Fast-forward everything currently playing to its end state. */
  settle(): void {
    this.stage.settle();
    this.holds.clear();
    this.busyUntil = 0;
    this.pending = null;
  }

  /**
   * Call with the *pre-action* state while the DOM still shows it. Returns true
   * when the director took over the batch's sound (so the caller must not
   * play it again).
   */
  prepare(before: GameState, events: readonly GameEvent[], opts: FxBatchOptions = {}): boolean {
    this.settle();
    const perspective = opts.perspective ?? 0;
    const mode = getAnimMode();
    if (opts.instant || !this.stage.root || before.phase === 'mulligan' || events.length === 0 || typeof document === 'undefined') {
      playEventsAudio(events, { perspective });
      return true;
    }
    const p: Pending = {
      before,
      events: [...events],
      scale: Math.max(0.2, opts.scale ?? 1),
      mode,
      perspective,
      names: opts.names ?? ['You', 'Warden'],
      hands: new Map(),
      units: new Map(),
      handBefore: new Set(before.players[perspective].hand.map((c) => c.instanceId)),
    };
    const leaving = new Set<string>();
    const touched = new Set<string>();
    const handIds = new Set<string>();
    for (const e of events) {
      switch (e.type) {
        case 'UNIT_DEPLOYED':
          handIds.add(e.unitId);
          break;
        case 'SPELL_CAST':
        case 'CARD_KINDLED':
          handIds.add(e.instanceId);
          break;
        case 'COMBAT_STRIKE':
          touched.add(e.attackerId).add(e.defenderId);
          break;
        case 'VOLLEY_FIRED':
          touched.add(e.unitId).add(e.targetId);
          break;
        case 'UNIT_DIED':
          leaving.add(e.unitId);
          break;
        case 'UNIT_MARCHED':
          touched.add(e.unitId);
          break;
        case 'UNIT_DISPLACED':
          touched.add(e.unitId);
          if (e.to === 'hand') leaving.add(e.unitId);
          break;
        default:
          break;
      }
    }
    for (const id of handIds) {
      const el = fxEl({ kind: 'hand', id });
      const box = boxOf(el);
      if (el && box) p.hands.set(id, { box, clone: mode === 'full' ? sanitizeClone(el.cloneNode(true) as HTMLElement) : null });
    }
    for (const id of new Set([...touched, ...leaving])) {
      const el = fxEl({ kind: 'unit', id });
      const box = boxOf(el);
      if (el && box) p.units.set(id, { box, clone: leaving.has(id) ? sanitizeClone(el.cloneNode(true) as HTMLElement) : null });
    }
    // Hold HUD counters at their pre-action values until the motes land.
    if (mode === 'full') {
      for (const seat of [0, 1] as const) {
        if (events.some((e) => e.type === 'RADIANCE_GAINED' && e.player === seat)) this.holds.set(`radiance:${seat}`, before.players[seat].radiance);
        if (events.some((e) => e.type === 'CARD_KINDLED' && e.player === seat)) {
          const pl = before.players[seat];
          this.holds.set(`loom:${seat}`, [pl.currentLoom, pl.maxLoom]);
        }
      }
    }
    this.pending = p;
    if (mode === 'reduced') playEventsAudio(events, { perspective });
    return true;
  }

  /** Call after React committed the post-action DOM (layout effect). */
  run(): void {
    const p = this.pending;
    this.pending = null;
    if (!p || !this.stage.root) return;
    this.stage.k = p.scale;
    let end = 0;
    try {
      end = p.mode === 'full' ? this.planFull(p) : this.planReduced(p);
    } catch {
      this.settle();
      return;
    }
    this.busyUntil = now() + end * p.scale;
  }

  // ---------------------------------------------------------------- ghosts

  private placeGhost(cap: Captured): HTMLElement | null {
    if (!cap.clone) return null;
    const g = document.createElement('div');
    Object.assign(g.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      width: `${cap.box.w}px`,
      height: `${cap.box.h}px`,
      transform: `translate(${cap.box.x}px, ${cap.box.y}px)`,
      pointerEvents: 'none',
      willChange: 'transform, opacity',
    });
    g.appendChild(cap.clone);
    this.stage.adopt(g);
    return g;
  }

  // ---------------------------------------------------------------- reduced: fades only

  private planReduced(p: Pending): number {
    const s = this.stage;
    for (const e of p.events) {
      if (e.type === 'UNIT_DEPLOYED' || e.type === 'UNIT_MARCHED') fadeIn(s, fxEl({ kind: 'unit', id: e.unitId }), { dur: 220 });
      else if (e.type === 'UNIT_DIED' || (e.type === 'UNIT_DISPLACED' && e.to === 'hand')) {
        const cap = p.units.get(e.unitId);
        const g = cap ? this.placeGhost(cap) : null;
        s.play(g, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
      } else if (e.type === 'SHRINE_SCORED' || e.type === 'SHRINE_CLAIMED') {
        const b = fxBox({ kind: 'shrine', shrine: e.shrine });
        if (b) boxGlow(s, b, { color: SCORE_COLOR[e.player === p.perspective ? 'me' : 'foe'].glow, radius: 12, dur: 520, fill: true });
      } else if (e.type === 'TETHER_GUARDED' || e.type === 'RESONANCE_TRIGGERED') {
        const id = e.type === 'TETHER_GUARDED' ? e.tetherId : e.unitId;
        const b = fxBox({ kind: 'unit', id }) ?? p.units.get(id)?.box ?? null;
        if (b) boxGlow(s, b, { color: e.type === 'TETHER_GUARDED' ? TETHER_COLOR : RESONANCE_COLOR, dur: 520, strength: 16 });
      }
    }
    return 120;
  }

  // ---------------------------------------------------------------- full choreography

  private planFull(p: Pending): number {
    const s = this.stage;
    const me = p.perspective;
    const ghosts = new Map<string, HTMLElement>();
    for (const [id, cap] of p.units) {
      if (cap.clone && !fxEl({ kind: 'unit', id })) {
        const g = this.placeGhost(cap);
        if (g) ghosts.set(id, g);
      }
    }
    const unitEl = (id: string): HTMLElement | null => fxEl({ kind: 'unit', id }) ?? ghosts.get(id) ?? null;
    const unitBox = (id: string): Box | null => boxOf(fxEl({ kind: 'unit', id })) ?? p.units.get(id)?.box ?? null;
    const sfx = (cue: SoundEffect | null, ms: number) => {
      if (cue) s.at(ms, () => soundEngine.play(cue));
    };
    const tone = (player: PlayerIndex) => SCORE_COLOR[player === me ? 'me' : 'foe'];
    const originBox = (player: PlayerIndex): Box | null => fxBox({ kind: 'origin', player });

    let t = 0;
    let end = 0;
    const bump = (ms: number) => {
      end = Math.max(end, ms);
    };
    /** Set-piece beats (Triad) that the Warden must not cut short with its next move. */
    let floor = 0;
    /** When each unit's next incoming blow lands (set by strikes / volleys). */
    const hitAt = new Map<string, number>();
    const lastHit = new Map<string, number>();
    const aegisBroken = new Set<string>();
    let scoringShrine: ShrineId | null = null;
    let claimShrine: ShrineId | null = null;
    let triadAt = -1;
    /** A Sundial turn in the same batch waits for the Triad set-piece to clear the board centre. */
    let afterTriad = 0;
    const lastRadianceIdx = new Map<PlayerIndex, number>();
    const radianceSum = new Map<PlayerIndex, number>();
    p.events.forEach((e, i) => {
      if (e.type !== 'RADIANCE_GAINED') return;
      lastRadianceIdx.set(e.player, i);
      radianceSum.set(e.player, (radianceSum.get(e.player) ?? 0) + e.amount);
    });
    /** Where the Triad beams converge (Triad Radiance motes rise from here). */
    const triadHeart = (): Pt | null => {
      const board = fxBox({ kind: 'board' });
      return board ? { x: board.x + board.w / 2, y: board.y + board.h * 0.5 } : null;
    };
    let drawIdx = 0;

    p.events.forEach((e, idx) => {
      switch (e.type) {
        // ------------------------------------------------ cards
        case 'UNIT_DEPLOYED': {
          const dest = fxBox({ kind: 'slot', owner: e.player, shrine: e.shrine, slot: e.slot }) ?? unitBox(e.unitId);
          const tile = fxEl({ kind: 'unit', id: e.unitId });
          const cap = p.hands.get(e.unitId);
          const src = cap?.box ?? originBox(e.player);
          const FLY = src ? 300 : 0;
          if (dest && src) {
            const def = getCard(e.cardId);
            const el = cap?.clone ?? cardBack(def.name, ORDER_META[def.order].primary, ORDER_META[def.order].accent);
            const from = cap ? src : { x: centerOf(src).x - 42, y: centerOf(src).y - 20, w: 84, h: 118 };
            const start = t;
            s.at(start, () => flyCard(s, el, from, dest, { dur: FLY, endOpacity: 0.1 }));
          }
          fadeIn(s, tile, { delay: t + FLY - 30, dur: 220, from: 'translateY(-8px) scale(1.1)' });
          const land = t + FLY;
          if (dest) s.at(land, () => landing(s, dest));
          sfx('cardPlay', Math.max(0, land - 40));
          t = land + 90;
          bump(t + 120);
          break;
        }
        case 'SPELL_CAST': {
          const def = getCard(e.cardId);
          const meta = ORDER_META[def.order];
          const cap = p.hands.get(e.instanceId);
          const src = cap?.box ?? originBox(e.player);
          let dest: Box | null = null;
          if (e.target?.kind === 'unit') dest = unitBox(e.target.unitId);
          else if (e.target?.kind === 'shrine') dest = fxBox({ kind: 'shrine', shrine: e.target.shrine });
          if (!dest) {
            const board = fxBox({ kind: 'board' });
            if (board) dest = { x: board.x + board.w / 2 - 50, y: board.y + board.h / 2 - 40, w: 100, h: 80 };
          }
          const FLY = 280;
          if (src && dest) {
            const el = cap?.clone ?? cardBack(def.name, meta.primary, meta.accent);
            const from = cap ? src : { x: centerOf(src).x - 42, y: centerOf(src).y - 20, w: 84, h: 118 };
            const d = dest;
            s.at(t, () => flyCard(s, el, from, { x: centerOf(d).x - 30, y: centerOf(d).y - 40, w: 60, h: 80 }, { dur: FLY, endOpacity: 0 }));
            s.at(t + FLY, () => {
              flash(s, centerOf(d), { size: 90, color: meta.accent });
              burst(s, centerOf(d), { count: 14, colors: [meta.accent, meta.primary, '#ffffff'], size: [3, 6], dist: [24, 64], dur: [380, 620] });
            });
          }
          sfx('cardPlay', t);
          t += FLY + 60;
          bump(t + 200);
          break;
        }
        case 'CARD_KINDLED': {
          const def = getCard(e.cardId);
          const cap = p.hands.get(e.instanceId);
          const src = cap?.box ?? originBox(e.player);
          const loom = fxEl({ kind: 'loom', player: e.player });
          const attune = def.order !== 'unbound' ? fxEl({ kind: 'attune', player: e.player, order: def.order }) : null;
          const seat = e.player;
          if (src) {
            const b = cap ? src : { x: centerOf(src).x - 42, y: centerOf(src).y - 20, w: 84, h: 118 };
            s.at(t, () => burnCard(s, cap?.clone ?? null, b));
            const from = { x: b.x + b.w / 2, y: b.y + b.h * 0.45 };
            const lb = boxOf(loom);
            const ab = boxOf(attune);
            if (lb) s.at(t + 140, () => motes(s, from, { x: lb.x + Math.min(lb.w, 60) / 2, y: lb.y + lb.h / 2 }, { count: 7, color: '#fb923c', core: '#fff7ed', dur: 480, stagger: 28, size: 6, spreadFrom: b.w * 0.3, lift: 60 }));
            if (ab) s.at(t + 180, () => motes(s, from, centerOf(ab), { count: 4, color: ORDER_META[def.order].accent, core: '#ffffff', dur: 480, stagger: 34, size: 6, spreadFrom: b.w * 0.3, lift: 80 }));
          }
          const arrive = t + 140 + 480 + 60;
          s.at(arrive, () => {
            this.holds.clear(`loom:${seat}`);
            pop(s, loom, 1.18, 320);
            pop(s, attune, 1.4, 320);
          });
          sfx('kindle', t);
          sfx('mote', arrive);
          t += 260;
          bump(arrive + 100);
          break;
        }
        // ------------------------------------------------ combat
        case 'COMBAT_STRIKE': {
          const a = unitEl(e.attackerId);
          const ab = unitBox(e.attackerId);
          const db = unitBox(e.defenderId);
          if (!ab || !db) break;
          const ac = centerOf(ab);
          const dc = centerOf(db);
          const counters = p.events.slice(idx + 1).some((x) => x.type === 'UNIT_DAMAGED' && x.unitId === e.attackerId);
          if (e.quickblade) {
            const impact = t + 90;
            s.at(t, () => lunge(s, a, ac, dc, { dur: 220, impactAt: 0.4, reach: 60 }));
            s.at(t + 55, () => slash(s, db, -28));
            s.at(t + 95, () => slash(s, db, 24, '#e0f2fe'));
            sfx('slash', t + 40);
            hitAt.set(e.defenderId, impact);
            if (counters) {
              const d = unitEl(e.defenderId);
              const cImpact = t + 330;
              s.at(t + 250, () => lunge(s, d, dc, ac, { dur: 220, impactAt: 0.4, reach: 36 }));
              hitAt.set(e.attackerId, cImpact);
              sfx('strike', cImpact - 10);
              t = cImpact + 60;
            } else t = impact + 120;
          } else {
            const impact = t + 135;
            s.at(t, () => lunge(s, a, ac, dc, { dur: 300, impactAt: 0.45 }));
            hitAt.set(e.defenderId, impact);
            if (counters) hitAt.set(e.attackerId, impact + 20);
            sfx('strike', impact - 15);
            t = impact + 110;
          }
          bump(t + 200);
          break;
        }
        case 'VOLLEY_FIRED': {
          const ab = unitBox(e.unitId);
          const db = unitBox(e.targetId);
          if (!ab || !db) break;
          const a = unitEl(e.unitId);
          const from = centerOf(ab);
          const to = centerOf(db);
          s.at(t, () => lunge(s, a, to, from, { dur: 200, impactAt: 0.4, reach: 8 }));
          s.at(t + 60, () => projectile(s, from, to, { dur: 300, color: '#22d3ee', core: '#ecfeff' }));
          sfx('volley', t + 60);
          hitAt.set(e.targetId, t + 360);
          t += 400;
          bump(t + 200);
          break;
        }
        case 'TETHER_GUARDED': {
          // The blow meant for the Vanguard lands on the Tether guardian instead.
          const incoming = hitAt.get(e.vanguardId);
          hitAt.delete(e.vanguardId);
          const tb = unitBox(e.tetherId);
          const vb = unitBox(e.vanguardId);
          const when = incoming ?? t;
          const chainAt = Math.max(0, when - 130);
          if (tb && vb) s.at(chainAt, () => tetherChain(s, tb, vb, TETHER_COLOR));
          sfx('tether', chainAt);
          if (incoming !== undefined) hitAt.set(e.tetherId, when + 40);
          else {
            // Spell / Scorch damage: let the chain snap taut before the hit.
            t += 150;
          }
          bump(chainAt + 820);
          break;
        }
        case 'RESONANCE_TRIGGERED': {
          const when = t;
          const shrine = e.shrine;
          const id = e.unitId;
          s.at(when, () => resonancePulse(s, fxBox({ kind: 'shrineHead', shrine }), unitBox(id), RESONANCE_COLOR));
          sfx('resonance', when);
          t += 380;
          bump(when + 1000);
          break;
        }
        case 'AEGIS_BROKEN': {
          const when = hitAt.get(e.unitId) ?? t;
          const b = unitBox(e.unitId);
          aegisBroken.add(e.unitId);
          if (b) {
            s.at(when, () => {
              shatter(s, b);
              floatText(s, { x: b.x + b.w / 2, y: b.y + b.h * 0.35 }, 'Aegis!', { color: '#bae6fd', outline: '#082f49', size: 17 });
            });
          }
          sfx('aegisBreak', when);
          bump(when + 500);
          break;
        }
        case 'UNIT_DAMAGED': {
          const combat = hitAt.has(e.unitId);
          const when = hitAt.get(e.unitId) ?? t;
          hitAt.delete(e.unitId);
          lastHit.set(e.unitId, when);
          const b = unitBox(e.unitId);
          const el = unitEl(e.unitId);
          if (b) {
            const c = centerOf(b);
            const top = { x: c.x, y: b.y + b.h * 0.38 };
            const wasAegis = aegisBroken.has(e.unitId);
            aegisBroken.delete(e.unitId);
            s.at(when, () => {
              if (e.amount > 0) {
                flash(s, c, { size: Math.min(110, b.w * 0.8), color: 'rgba(255,170,90,0.85)' });
                burst(s, c, { count: 7, colors: ['#fde68a', '#fb923c', '#ffffff'], size: [2.5, 4.5], dist: [18, 44], dur: [260, 420] });
                shake(s, el, 4, 240);
                floatText(s, top, `-${e.amount}`, { color: '#ff5a5a', outline: '#2a0505', size: 24 });
                if (e.prevented > 0) floatText(s, { x: top.x, y: top.y + 22 }, `${e.prevented} blocked`, { color: '#cbd5e1', outline: '#0f172a', size: 12, dur: 900 });
              } else if (!wasAegis) {
                flash(s, c, { size: Math.min(80, b.w * 0.6), color: 'rgba(203,213,225,0.7)' });
                shake(s, el, 2, 180);
                floatText(s, top, 'Blocked', { color: '#cbd5e1', outline: '#0f172a', size: 16 });
              }
            });
          }
          if (!combat) {
            sfx('impact', when);
            t += 140;
          }
          bump(when + 600);
          break;
        }
        case 'UNIT_DIED': {
          const g = ghosts.get(e.unitId) ?? null;
          const b = p.units.get(e.unitId)?.box ?? null;
          const when = Math.max(t, (lastHit.get(e.unitId) ?? t - 120) + 140);
          if (b) s.at(when, () => dissolve(s, g, b));
          else if (g) s.remove(g);
          sfx('death', when);
          t = Math.max(t, when - 60);
          bump(when + 620);
          break;
        }
        case 'UNIT_DISPLACED':
        case 'UNIT_MARCHED': {
          const cap = p.units.get(e.unitId);
          if (e.type === 'UNIT_DISPLACED' && e.to === 'hand') {
            const g = ghosts.get(e.unitId) ?? null;
            if (g && cap) s.at(t, () => s.play(g, [{ transform: `translate(${cap.box.x}px, ${cap.box.y}px) scale(1)`, opacity: 1 }, { transform: `translate(${cap.box.x}px, ${cap.box.y + 30}px) scale(0.7)`, opacity: 0 }], { duration: 320, easing: 'ease-in' }));
          } else if (cap) {
            const el = fxEl({ kind: 'unit', id: e.unitId });
            s.at(t, () => glideFrom(s, el, cap.box, 300));
          }
          sfx('cardPlay', t);
          t += 240;
          bump(t + 100);
          break;
        }
        case 'UNIT_HEALED':
        case 'UNIT_BUFFED':
        case 'KEYWORD_GAINED':
        case 'UNIT_FROZEN':
        case 'UNIT_CHANNELED':
        case 'EFFECT_RESISTED': {
          const b = unitBox(e.unitId);
          const color =
            e.type === 'UNIT_HEALED' ? 'rgba(134,239,172,0.9)' : e.type === 'UNIT_FROZEN' ? 'rgba(165,243,252,0.95)' : e.type === 'UNIT_CHANNELED' ? 'rgba(103,232,249,0.9)' : e.type === 'EFFECT_RESISTED' ? 'rgba(253,230,138,0.9)' : 'rgba(252,211,77,0.9)';
          const when = t;
          if (b)
            s.at(when, () => {
              boxGlow(s, b, { color, dur: 460, strength: 18 });
              burst(s, { x: b.x + b.w / 2, y: b.y + b.h * 0.7 }, { count: e.type === 'UNIT_FROZEN' ? 10 : 5, colors: [color, '#ffffff'], size: [2.5, 4.5], dist: [16, 36], dur: [380, 600], angle: -Math.PI / 2, spread: e.type === 'UNIT_FROZEN' ? Math.PI * 2 : Math.PI * 0.6, gravity: e.type === 'UNIT_FROZEN' ? 0 : -16, jitter: b.w * 0.3 });
            });
          sfx(eventToSound(e, me), when);
          t += e.type === 'UNIT_CHANNELED' ? 180 : 40;
          bump(when + 460);
          break;
        }
        case 'DAWN_BLESSING': {
          const when = t;
          for (const id of e.unitIds) {
            const b = unitBox(id);
            if (b) s.at(when, () => boxGlow(s, b, { color: 'rgba(253,164,175,0.85)', dur: 520, strength: 16, fill: true }));
          }
          sfx('buff', when);
          t += 160;
          bump(t + 400);
          break;
        }
        // ------------------------------------------------ Shrines & Radiance
        case 'SHRINE_CLAIMED': {
          const head = fxBox({ kind: 'shrineHead', shrine: e.shrine });
          const col = tone(e.player);
          claimShrine = e.shrine;
          if (head) s.at(t, () => plantBanner(s, { x: head.x + head.w / 2, y: head.y + head.h + 4 }, col.flag, col.glow));
          const shrineBox = fxBox({ kind: 'shrine', shrine: e.shrine });
          if (shrineBox) s.at(t + 260, () => boxGlow(s, shrineBox, { color: col.glow, radius: 12, dur: 560, strength: 26, fill: true }));
          sfx('plant', t + 240);
          sfx('claim', t + 280);
          t += 340;
          bump(t + 900);
          break;
        }
        case 'SHRINE_SCORED': {
          scoringShrine = e.shrine;
          const b = fxBox({ kind: 'shrine', shrine: e.shrine });
          const head = fxBox({ kind: 'shrineHead', shrine: e.shrine });
          const col = tone(e.player);
          if (b) s.at(t, () => boxGlow(s, b, { color: col.glow, radius: 12, dur: 640, strength: 30, fill: true }));
          if (head) s.at(t + 40, () => burst(s, centerOf(head), { count: 8, colors: [col.color, col.core], size: [2.5, 5], dist: [16, 40], dur: [360, 560] }));
          sfx('shrineScore', t);
          t += 150;
          bump(t + 500);
          break;
        }
        case 'TRIAD_CONVERGENCE': {
          const col = tone(e.player);
          t += 120;
          s.at(t, () => {
            // Read the crests at play time so a resize mid-batch still lines up.
            const crestEls = SHRINE_ORDER.map((sh) => fxEl({ kind: 'shrineCrest', shrine: sh }));
            const crests = SHRINE_ORDER.map((sh, i) => boxOf(crestEls[i]) ?? fxBox({ kind: 'shrineHead', shrine: sh }))
              .filter((b): b is Box => !!b)
              .map(centerOf);
            const title = e.player === me ? 'You hold all three Shrines!' : `${p.names[e.player]} holds all three Shrines!`;
            triadConvergence(s, { crests, sigils: crestEls.map((el) => el?.querySelector('svg') ?? null), board: fxBox({ kind: 'board' }), color: col.color, core: col.core, glow: col.glow, subtitle: title });
            for (const el of crestEls) pop(s, el, 1.5, 420);
          });
          for (const sh of SHRINE_ORDER) {
            const b = fxBox({ kind: 'shrine', shrine: sh });
            if (b) s.at(t + 320, () => boxGlow(s, b, { color: col.glow, radius: 12, dur: 900, strength: 34, fill: true }));
          }
          sfx('triad', t);
          sfx('triadSwell', t + 280);
          triadAt = t + 700;
          floor = Math.max(floor, t + 1600);
          afterTriad = t + 1700;
          t += 760;
          bump(t + 1300);
          break;
        }
        case 'RADIANCE_GAINED': {
          const col = tone(e.player);
          const seat = e.player;
          const target = (): HTMLElement | null => fxEl({ kind: 'radianceNum', player: seat }) ?? fxEl({ kind: 'radiance', player: seat });
          let from: Pt | null = null;
          const shrineSrc = e.source === 'shrine' ? scoringShrine : e.source === 'claim' ? claimShrine : null;
          if (shrineSrc) {
            const head = fxBox({ kind: 'shrineHead', shrine: shrineSrc });
            if (head) from = centerOf(head);
          }
          if (!from && e.source === 'triad') from = triadHeart();
          if (!from) {
            const board = fxBox({ kind: 'board' });
            if (board) from = { x: board.x + board.w / 2, y: board.y + board.h / 2 };
          }
          const depart = Math.max(t, e.source === 'triad' ? triadAt : t);
          const DUR = 520;
          const arrive = depart + DUR + 60;
          if (from) {
            const f = from;
            s.at(depart, () => {
              const tb = boxOf(target());
              if (tb) motes(s, f, centerOf(tb), { count: Math.min(7, 2 + e.amount * 2), color: col.color, core: col.core, dur: DUR, stagger: 40, size: e.source === 'triad' ? 9 : 7, lift: 90 });
            });
          }
          const last = lastRadianceIdx.get(seat) === idx;
          const total = e.total;
          const sum = radianceSum.get(seat) ?? e.amount;
          s.at(arrive, () => {
            if (last) this.holds.clear(`radiance:${seat}`);
            else this.holds.set(`radiance:${seat}`, total);
            const el = target();
            pop(s, el, 1.35, 320);
            const tb = boxOf(el);
            if (!tb) return;
            burst(s, centerOf(tb), { count: 6, colors: [col.color, col.core], size: [2.5, 4], dist: [10, 26], dur: [260, 420] });
            // One label per batch with the batch's total, popped beside the counter
            // (over the bar's growing end) so it never stacks or leaves the HUD row.
            if (last) floatText(s, { x: tb.x - 14, y: tb.y + tb.h / 2 - 8 }, `+${sum}`, { color: col.color, outline: '#1a0f02', size: 17, dur: 900, rise: 0.4 });
          });
          sfx('mote', arrive - 20);
          t += 110;
          bump(arrive + 80);
          break;
        }
        case 'DIAL_TURNED': {
          t = Math.max(t, afterTriad);
          const board = fxBox({ kind: 'board' });
          const color = DIAL_SWEEP[e.to] ?? '#fde68a';
          if (board) s.at(t, () => sweep(s, board, color));
          const dial = fxEl({ kind: 'dial' });
          s.at(t + 120, () => pop(s, dial, 1.06, 420));
          // The "Sundial turns" banner mounted with the batch: hold its entrance for this beat.
          const banner = document.querySelector<HTMLElement>('[data-fx-banner="dial"]');
          if (banner && t > 0) banner.style.animationDelay = `${Math.round(t * p.scale)}ms`;
          sfx('dialTurn', t);
          t += 320;
          bump(t + 500);
          break;
        }
        // ------------------------------------------------ hand & turn flow
        case 'CARD_DRAWN': {
          if (e.player !== me || p.handBefore.has(e.instanceId)) break;
          const el = fxEl({ kind: 'hand', id: e.instanceId });
          fadeIn(s, el, { delay: t + drawIdx * 70, dur: 280, from: 'translateY(40px) scale(0.92)' });
          if (drawIdx === 0) sfx('cardDraw', t);
          drawIdx++;
          break;
        }
        case 'GAME_OVER':
          sfx(e.winner === me ? 'victory' : 'defeat', t);
          break;
        default:
          break;
      }
    });
    // Ghosts with no death beat (e.g. an Abyss effect removing a unit) still fade.
    for (const [id, g] of ghosts) {
      if (!p.events.some((e) => (e.type === 'UNIT_DIED' || e.type === 'UNIT_DISPLACED') && e.unitId === id)) s.play(g, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 });
    }
    // Safety: never let a hold outlive its timeline.
    s.at(end + 200, () => this.holds.clear());
    return Math.max(t, Math.min(end, t + 260), floor);
  }
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** The Battlefield's director (one battle screen exists at a time). */
export const fxDirector = new FxDirector();

// Dev-only handle for poking the director from the console / capture scripts.
if (import.meta.env?.DEV && typeof window !== 'undefined') (window as unknown as { __cinderloomFx?: FxDirector }).__cinderloomFx = fxDirector;

/** HUD value that lags behind the game state while an FX is in flight. */
export function useFxHold<T>(key: string, value: T): T {
  const held = useSyncExternalStore(
    fxDirector.holds.subscribe,
    () => fxDirector.holds.get(key),
    () => undefined,
  );
  return held === undefined ? value : (held as T);
}
