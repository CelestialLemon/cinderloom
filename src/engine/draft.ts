// Sanctum Draft: a fast, deterministic, replayable 12-round pair draft.
//
// Each round offers three distinct card pairs drawn from the chosen Order(s)
// plus Unbound. Picking a pair adds both cards to the deck, so 12 picks always
// yield exactly DECK_SIZE (24) cards. Every offered pair respects copy limits
// against the cards already picked, so the finished deck is always legal.
// Rounds 6 and 12 are "Mythic rounds": each offered pair contains a Mythic
// whenever the remaining Mythic pool allows it.

import { CARDS } from './cards';
import { mulberry32Step, normalizeSeed } from './rng';
import { DECK_SIZE, type AttunedOrder, type CardDef } from './types';

export const DRAFT_ROUNDS = 12;
export const DRAFT_MYTHIC_ROUNDS: readonly number[] = [6, 12];

export type DraftPair = [string, string];
export type DraftOptions = [DraftPair, DraftPair, DraftPair];

export interface DraftState {
  orders: AttunedOrder[];
  seed: number;
  rngState: number;
  /** Current round, 1..12 (stays at 12 once completed). */
  round: number;
  totalRounds: 12;
  pickedCardIds: string[];
  options: DraftOptions | null;
  completed: boolean;
}

const copyCap = (def: CardDef): number => (def.rarity === 'mythic' ? 1 : 2);

function draftPool(orders: readonly AttunedOrder[]): CardDef[] {
  return CARDS.filter((c) => c.order === 'unbound' || orders.includes(c.order as AttunedOrder));
}

function remainingCopies(def: CardDef, picked: readonly string[]): number {
  let n = 0;
  for (const id of picked) if (id === def.id) n++;
  return copyCap(def) - n;
}

/** Base offer weight: commons show up most, mythics least; units slightly favoured. */
function offerWeight(def: CardDef, picked: readonly string[], round: number): number {
  let w = def.rarity === 'common' ? 3 : def.rarity === 'rare' ? 2 : 0.7;
  if (def.type === 'unit') w *= 1.15;
  // Gentle curve shaping: cheap cards early, top-end later.
  if (round <= 4 && def.cost <= 3) w *= 1.25;
  if (round >= 8 && def.cost >= 5) w *= 1.2;
  // Slightly discourage a third duplicate offer of something already taken.
  if (picked.includes(def.id)) w *= 0.8;
  return w;
}

interface Rng {
  state: number;
}

function rand(r: Rng): number {
  const [v, next] = mulberry32Step(r.state);
  r.state = next;
  return v;
}

function weightedPick(r: Rng, items: readonly CardDef[], weights: readonly number[]): CardDef {
  let total = 0;
  for (const w of weights) total += w;
  let x = rand(r) * total;
  for (let i = 0; i < items.length; i++) {
    x -= weights[i]!;
    if (x < 0) return items[i]!;
  }
  return items[items.length - 1]!;
}

const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Can this pair be added on top of `picked` without breaking copy limits? */
function pairFits(a: CardDef, b: CardDef, picked: readonly string[]): boolean {
  if (a.id === b.id) return remainingCopies(a, picked) >= 2;
  return remainingCopies(a, picked) >= 1 && remainingCopies(b, picked) >= 1;
}

function generateOptions(orders: readonly AttunedOrder[], picked: readonly string[], round: number, rng: Rng): DraftOptions {
  const pool = draftPool(orders);
  const available = pool.filter((d) => remainingCopies(d, picked) >= 1);
  const mythicRound = DRAFT_MYTHIC_ROUNDS.includes(round);
  const mythics = available.filter((d) => d.rarity === 'mythic');
  const out: DraftPair[] = [];
  const seen = new Set<string>();

  const tryAdd = (a: CardDef, b: CardDef): boolean => {
    if (a.id === b.id || !pairFits(a, b, picked)) return false;
    const key = pairKey(a.id, b.id);
    if (seen.has(key)) return false;
    // Mythic rounds aside, avoid offering two Mythics in one pair.
    if (!mythicRound && a.rarity === 'mythic' && b.rarity === 'mythic') return false;
    seen.add(key);
    out.push([a.id, b.id]);
    return true;
  };

  const weights = available.map((d) => offerWeight(d, picked, round));
  const usedMythicsThisRound = new Set<string>();
  for (let attempt = 0; attempt < 200 && out.length < 3; attempt++) {
    let first: CardDef;
    if (mythicRound && mythics.length > 0) {
      // Spread distinct Mythics across the three offers when possible.
      const fresh = mythics.filter((m) => !usedMythicsThisRound.has(m.id));
      const from = fresh.length > 0 ? fresh : mythics;
      first = from[Math.floor(rand(rng) * from.length)]!;
    } else {
      first = weightedPick(rng, available, weights);
    }
    const others = available.filter((d) => d.id !== first.id && (mythicRound || d.rarity !== 'mythic' || first.rarity !== 'mythic'));
    if (others.length === 0) continue;
    const second = weightedPick(rng, others, others.map((d) => offerWeight(d, picked, round)));
    if (tryAdd(first, second) && first.rarity === 'mythic') usedMythicsThisRound.add(first.id);
  }

  // Deterministic exhaustive fallback (only reached with a nearly exhausted pool).
  if (out.length < 3) {
    const ordered = mythicRound ? [...mythics, ...available.filter((d) => d.rarity !== 'mythic')] : available;
    for (let i = 0; i < ordered.length && out.length < 3; i++) {
      for (let j = i + 1; j < ordered.length && out.length < 3; j++) tryAdd(ordered[i]!, ordered[j]!);
    }
  }
  if (out.length < 3) {
    // Last resort: allow a doubled Common/Rare pair.
    for (const d of available) {
      if (out.length >= 3) break;
      const key = pairKey(d.id, d.id);
      if (!seen.has(key) && pairFits(d, d, picked)) {
        seen.add(key);
        out.push([d.id, d.id]);
      }
    }
  }
  if (out.length < 3) throw new Error('Draft pool exhausted — cannot offer three legal pairs.');
  return [out[0]!, out[1]!, out[2]!];
}

/** Start a new Sanctum Draft for one or two Orders (Unbound is always included). */
export function createDraft(orders: [AttunedOrder, AttunedOrder] | [AttunedOrder], seed: number): DraftState {
  const uniq = [...new Set(orders)] as AttunedOrder[];
  if (uniq.length < 1 || uniq.length > 2) throw new Error('A draft needs one or two Orders.');
  const rng: Rng = { state: normalizeSeed(seed) };
  const options = generateOptions(uniq, [], 1, rng);
  return {
    orders: uniq,
    seed,
    rngState: rng.state,
    round: 1,
    totalRounds: DRAFT_ROUNDS,
    pickedCardIds: [],
    options,
    completed: false,
  };
}

/** Pure transition: take one of the three offered pairs and advance the draft. */
export function pickDraftPair(state: DraftState, optionIndex: 0 | 1 | 2): DraftState {
  if (state.completed || !state.options) throw new Error('The draft is already complete.');
  const pair = state.options[optionIndex];
  if (!pair) throw new Error(`Invalid draft option: ${optionIndex}`);
  const pickedCardIds = [...state.pickedCardIds, pair[0], pair[1]];
  if (state.round >= state.totalRounds || pickedCardIds.length >= DECK_SIZE) {
    return { ...state, orders: [...state.orders], pickedCardIds, options: null, completed: true };
  }
  const rng: Rng = { state: state.rngState };
  const round = state.round + 1;
  const options = generateOptions(state.orders, pickedCardIds, round, rng);
  return { ...state, orders: [...state.orders], rngState: rng.state, round, pickedCardIds, options };
}

export interface DraftPreset {
  id: string;
  name: string;
  orders: [AttunedOrder, AttunedOrder] | [AttunedOrder];
  tagline: string;
}

const DRAFT_PRESETS: readonly DraftPreset[] = [
  { id: 'pyre', name: 'Pure Pyrebound', orders: ['pyrebound'], tagline: 'All-in fire: swift strikers, Quickblade and burn.' },
  { id: 'tide', name: 'Pure Tideglass', orders: ['tideglass'], tagline: 'Freeze, draw, and Volley from behind the glass.' },
  { id: 'thorn', name: 'Pure Thornward', orders: ['thornward'], tagline: 'Armored walls that grow until they cannot be moved.' },
  { id: 'gild', name: 'Pure Gildspire', orders: ['gildspire'], tagline: 'Aegis, Claims and Radiance straight from the Spire.' },
  { id: 'pyre-thorn', name: 'Cinderbriar', orders: ['pyrebound', 'thornward'], tagline: 'Burning bark: armored fronts that hit back hard.' },
  { id: 'gild-tide', name: 'Mirror Eclipse', orders: ['gildspire', 'tideglass'], tagline: 'Turn the Dial, freeze the line, cash in at Eclipse.' },
  { id: 'gild-thorn', name: 'Root & Spire', orders: ['gildspire', 'thornward'], tagline: 'Hold every Shrine and Claim relentlessly.' },
  { id: 'pyre-gild', name: 'Bell-Breaker', orders: ['pyrebound', 'gildspire'], tagline: 'Zenith strikes and molten-brass Radiance racing.' },
  { id: 'pyre-tide', name: 'Steam & Sparks', orders: ['pyrebound', 'tideglass'], tagline: 'Freeze their blockers, then burn straight through.' },
  { id: 'tide-thorn', name: 'Frostroot', orders: ['tideglass', 'thornward'], tagline: 'Patient control: stall, out-draw, and outlast.' },
];

export function getSuggestedOrderPairs(): ReadonlyArray<DraftPreset> {
  return DRAFT_PRESETS;
}
