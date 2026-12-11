// Cinderloom Warden AI: static evaluation + turn-sequence beam search.
//
// The AI is stateless and deterministic for a given (state, tier, seed). Each
// call plans the rest of the active player's turn as a sequence of actions and
// returns the first action of the best sequence. Because every action consumes
// something (the Kindle, a card, a unit's readiness), a turn always terminates.

import { getCard } from './cards';
import type { WardenTier } from './decks';
import { getEffectivePower, getEffectiveArmor, hasKeyword, listUnits, nextDialPhase, opponentOf, tetherGuard, unitsAtShrine } from './effects';
import { mulberry32Step, normalizeSeed } from './rng';
import {
  applyActionUnchecked,
  getCardCost,
  getLegalActions,
  getShrinePower,
  meetsAttunement,
} from './rules';
import {
  ATTUNED_ORDERS,
  CLAIM_RADIANCE,
  HAND_CAP,
  RADIANCE_TO_WIN,
  SHRINE_RADIANCE,
  SHRINES,
  TRIAD_BONUS,
  type AttunedOrder,
  type GameAction,
  type GameState,
  type PlayerIndex,
  type ShrineId,
  type UnitState,
} from './types';


// ---------------------------------------------------------------- tier tuning

export interface AiWeights {
  radiance: number;
  power: number;
  vitality: number;
  armor: number;
  aegis: number;
  quickblade: number;
  volley: number;
  swift: number;
  stalwart: number;
  frozen: number;
  engine: number;
  dialEngine: number;
  sanctumGrowth: number;
  hand: number;
  /** Premium on strong cards in hand that are close to castable (see handValue). */
  handQuality: number;
  loom: number;
  attunement: number;
  surge: number;
  verdant: number;
  crown: number;
  cinder: number;
  /** How strongly to fear the opponent's next-turn Claims / Shrine control. */
  threat: number;
  /** Bonus multiplier on lethal / anti-lethal terms. */
  lethal: number;
  /** Fear of the waiting player's next-turn Strikes on our exposed front units. */
  exposure: number;
  /** Multiplier on Resonance triggers expected at Shrines a side controls. */
  resonance: number;
  /** A Tether unit guarding a friendly Vanguard. */
  tether: number;
}

const BASE_WEIGHTS: AiWeights = {
  radiance: 1,
  power: 3,
  vitality: 1.5,
  armor: 2.5,
  aegis: 3,
  quickblade: 2,
  volley: 2.5,
  swift: 0.3,
  stalwart: 1,
  frozen: 1.5,
  engine: 3,
  dialEngine: 2,
  sanctumGrowth: 0.8,
  hand: 2.5,
  handQuality: 1,
  loom: 4,
  attunement: 1.2,
  surge: 1.5,
  verdant: 1,
  crown: 1.5,
  cinder: 2,
  threat: 0.6,
  lethal: 1,
  exposure: 1.5,
  resonance: 1,
  tether: 2,
};

interface TierConfig {
  depth: number;
  beamWidth: number;
  kindleCap: number;
  placementCap: number;
  spellTargetCap: number;
  marchCap: number;
  /** Simulate end_turn when ranking the best leaf sequences. */
  endTurnSim: number;
  /**
   * Of those, how many of the best also get a greedy simulated reply turn by the
   * rival (one-ply, small candidate caps) before being scored. 0 = off.
   */
  replySim: number;
  /** Pick randomly among the top-N root actions within `noiseMargin`. */
  noiseTop: number;
  noiseMargin: number;
  weights: AiWeights;
}

const TIERS: Record<WardenTier, TierConfig> = {
  standard: {
    depth: 3,
    beamWidth: 3,
    kindleCap: 2,
    placementCap: 3,
    spellTargetCap: 3,
    marchCap: 1,
    endTurnSim: 0,
    replySim: 0,
    noiseTop: 3,
    noiseMargin: 4,
    weights: { ...BASE_WEIGHTS, threat: 0.35, lethal: 0.5 },
  },
  tactician: {
    depth: 3,
    beamWidth: 6,
    kindleCap: 2,
    placementCap: 3,
    spellTargetCap: 3,
    marchCap: 2,
    endTurnSim: 0,
    replySim: 0,
    noiseTop: 1,
    noiseMargin: 0,
    weights: { ...BASE_WEIGHTS, frozen: 3, volley: 4, hand: 3.2, threat: 0.65 },
  },
  stalwart: {
    depth: 3,
    beamWidth: 8,
    kindleCap: 2,
    placementCap: 3,
    spellTargetCap: 3,
    marchCap: 2,
    endTurnSim: 4,
    replySim: 2,
    noiseTop: 1,
    noiseMargin: 0,
    weights: { ...BASE_WEIGHTS, armor: 3.5, vitality: 2.1, verdant: 2.5, sanctumGrowth: 1.8, stalwart: 2, threat: 0.75 },
  },
  // Morwen's personality: a shrine-hungry zealot. Searches a little wider than the
  // Tactician with a short end-of-turn and reply look-ahead, and prizes Power, Cinder
  // Scorch, Resonance (holding a Shrine for a whole turn) and Tether walls.
  zealot: {
    depth: 3,
    beamWidth: 7,
    kindleCap: 2,
    placementCap: 4,
    spellTargetCap: 3,
    marchCap: 2,
    endTurnSim: 3,
    replySim: 1,
    noiseTop: 1,
    noiseMargin: 0,
    weights: { ...BASE_WEIGHTS, radiance: 1.2, power: 3.3, cinder: 2.5, resonance: 1.5, tether: 1.8, threat: 0.75, lethal: 1.3 },
  },
  master: {
    depth: 4,
    beamWidth: 12,
    kindleCap: 3,
    placementCap: 6,
    spellTargetCap: 5,
    marchCap: 3,
    endTurnSim: 10,
    replySim: 4,
    noiseTop: 1,
    noiseMargin: 0,
    weights: { ...BASE_WEIGHTS, radiance: 1.3, dialEngine: 3.5, threat: 0.8, lethal: 1.5 },
  },
};

export function getAiTierConfig(tier: WardenTier): Readonly<TierConfig> {
  return TIERS[tier];
}

// ---------------------------------------------------------------- card feature cache

interface CardFeatures {
  cost: number;
  engine: number;
  dial: boolean;
  channel: boolean;
  /** Estimated value of one Resonance trigger, in evaluation points (0 = none). */
  resonance: number;
}

/**
 * Value of one Resonance trigger, in evaluation points (≈ 10 per Radiance,
 * 3 per Power, 2.5 per card in hand). Unlisted Resonance cards get the default.
 */
const RESONANCE_VALUE: Readonly<Record<string, number>> = {
  'gild-aurelith-last-bell': 11,
  'tide-nyxara-unsetting-moon': 4.5,
  'pyre-sunderflame-champion': 3,
  'pyre-kindleclaw-raider': 2.5,
  'tide-tidelock-oracle': 2.5,
  'thorn-cairnmoss-shepherd': 2,
  'thorn-wyrdoak-bastion': 1.5,
  'gild-crownlight-vigil': 2,
  'unb-shrinebell-orrery': 1.5,
};
const DEFAULT_RESONANCE_VALUE = 2.5;

const featureCache = new Map<string, CardFeatures>();

function features(cardId: string): CardFeatures {
  let f = featureCache.get(cardId);
  if (!f) {
    const def = getCard(cardId);
    const fx = def.effects;
    f = {
      cost: def.cost,
      engine: (fx.turnStart ? 1 : 0) + (fx.friendlySpell ? 0.5 : 0) + (fx.claim ? 0.7 : 0) + (fx.death ? 0.4 : 0),
      dial: !!fx.dialTurn,
      channel: !!fx.channel,
      resonance: fx.resonance ? (RESONANCE_VALUE[cardId] ?? DEFAULT_RESONANCE_VALUE) : 0,
    };
    featureCache.set(cardId, f);
  }
  return f;
}

// ---------------------------------------------------------------- evaluation

const WIN = 100000;
const OWN_CLAIM_HOPE = 0.5;

/** Radiance value curve: escalates sharply over the last 6 Radiance before RADIANCE_TO_WIN. */
function radianceValue(r: number): number {
  const x = Math.min(r, RADIANCE_TO_WIN);
  const knee = RADIANCE_TO_WIN - 6;
  return 10 * x + (x > knee ? 4 * (x - knee) * (x - knee) : 0);
}

function unitValue(state: GameState, u: UnitState, w: AiWeights, activeOwner: boolean): number {
  const f = features(u.cardId);
  const power = getEffectivePower(u);
  let v = power * w.power + Math.max(0, u.vitality) * w.vitality + getEffectiveArmor(u) * w.armor;
  if (hasKeyword(u, 'aegis')) v += w.aegis;
  if (hasKeyword(u, 'quickblade')) v += w.quickblade * (u.slot === 'vanguard' ? 1 : 0.5);
  if (hasKeyword(u, 'volley')) v += w.volley;
  if (hasKeyword(u, 'swift')) v += w.swift;
  if (hasKeyword(u, 'stalwart')) v += w.stalwart;
  if (u.frozen > 0) v -= w.frozen * (1 + power * 0.5);
  v += f.engine * w.engine;
  if (f.dial) v += w.dialEngine;
  if (f.channel && u.slot === 'sanctum') v += w.engine * 0.7;
  if (u.slot === 'sanctum' && state.dial === 'dawn' && activeOwner) v += w.sanctumGrowth;
  // Resonance: a small standing premium (the Shrine bonus itself is valued in shrineOutlook).
  if (f.resonance > 0) v += f.resonance * w.resonance * 0.25;
  // Tether: worth more while it actually guards a Vanguard.
  if (u.slot === 'sanctum' && hasKeyword(u, 'tether') && state.players[u.owner].board[u.shrine].vanguard) v += w.tether;
  return v;
}

interface ShrineOutlook {
  /** Radiance the player gains if they end the turn with the current board. */
  control: number;
  blessing: number;
}

function shrineOutlook(state: GameState, player: PlayerIndex, w: AiWeights): ShrineOutlook {
  const foe = opponentOf(player);
  let control = 0;
  let held = 0;
  let blessing = 0;
  for (const shrine of SHRINES) {
    if (getShrinePower(state, player, shrine) <= getShrinePower(state, foe, shrine)) continue;
    held++;
    blessing += shrineBlessingValue(state, player, shrine, w);
    for (const u of unitsAtShrine(state, player, shrine)) {
      const r = features(u.cardId).resonance;
      if (r > 0) blessing += r * w.resonance;
    }
  }
  control = held * SHRINE_RADIANCE + (held === SHRINES.length ? TRIAD_BONUS : 0);
  return { control, blessing };
}

function shrineBlessingValue(state: GameState, player: PlayerIndex, shrine: ShrineId, w: AiWeights): number {
  if (shrine === 'verdant') {
    let missing = 0;
    for (const u of unitsAtShrine(state, player, 'verdant')) missing += Math.min(1, u.maxVitality - u.vitality);
    return w.verdant * (0.5 + missing);
  }
  if (shrine === 'crown') return w.crown;
  const fb = state.players[opponentOf(player)].board;
  return fb.crown.vanguard || fb.crown.sanctum || fb.cinder.vanguard || fb.cinder.sanctum ? w.cinder : 0;
}

/** The dial phase during `player`'s next turn (the Sundial turns at the start of seat 0's turns from round 2). */
function nextTurnDial(state: GameState, player: PlayerIndex) {
  return player === 0 && state.turnNumber >= 1 ? nextDialPhase(state.dial) : state.dial;
}

/**
 * Radiance `player` could Claim on their next turn with the current board:
 * Vanguards facing an empty enemy Vanguard slot, valued at that turn's dial
 * phase (Eclipse Claims are worth more).
 */
function claimThreat(state: GameState, player: PlayerIndex, dial = nextTurnDial(state, player)): number {
  const foeBoard = state.players[opponentOf(player)].board;
  const eclipse = dial === 'eclipse' ? CLAIM_RADIANCE.eclipseBonus : 0;
  let total = 0;
  for (const shrine of SHRINES) {
    const u = state.players[player].board[shrine].vanguard;
    if (!u || u.frozen > 0) continue;
    const fb = foeBoard[shrine];
    if (fb.vanguard) continue;
    const base = fb.sanctum ? CLAIM_RADIANCE.screened : CLAIM_RADIANCE.open;
    if (base > 0) total += base + eclipse;
  }
  return total;
}

/**
 * Value the active player stands to lose to the waiting player's next-turn
 * Strikes: each enemy Vanguard that is ready next turn hits our front unit at its
 * Shrine (Vanguard, else Sanctum). Temporary buffs on our side expire at end of
 * turn, so they are ignored; Zenith adds +1 to the waiting player's Strikes.
 */
function exposureRisk(state: GameState, active: PlayerIndex, w: AiWeights): number {
  const waiting = opponentOf(active);
  const zenith = nextTurnDial(state, waiting) === 'zenith' ? 1 : 0;
  let risk = 0;
  for (const shrine of SHRINES) {
    const attacker = state.players[waiting].board[shrine].vanguard;
    if (!attacker || attacker.frozen > 0) continue;
    const mine = state.players[active].board[shrine];
    const front = mine.vanguard ?? mine.sanctum;
    if (!front) continue;
    // A Tether behind our Vanguard takes the blow instead.
    const target = tetherGuard(state, front) ?? front;
    if (hasKeyword(target, 'aegis')) continue;
    const dmg = Math.max(0, attacker.power + attacker.tempPower + zenith - target.armor);
    if (dmg <= 0) continue;
    const vit = Math.max(1, Math.min(target.vitality - target.tempVitality, target.maxVitality));
    if (dmg >= vit) {
      // Lethal Strike: we lose the unit (and the Shrine Power it held), less what the counter-blow does back.
      const counter = target.power >= attacker.vitality && !hasKeyword(attacker, 'quickblade') ? 0.5 : 1;
      risk += counter * (unitValue(state, target, w, false) * 0.6 + target.power * 2);
    } else {
      risk += dmg * w.vitality * 0.5;
    }
  }
  return risk * w.exposure;
}

function ordersInPlay(state: GameState, player: PlayerIndex): Set<AttunedOrder> {
  const set = new Set<AttunedOrder>();
  const p = state.players[player];
  for (const list of [p.hand, p.deck]) {
    for (const c of list) {
      const o = getCard(c.cardId).order;
      if (o !== 'unbound') set.add(o);
    }
  }
  return set;
}

/**
 * Cards in hand: a flat value each, plus a premium for strong cards (rares and
 * Mythics) that are close to castable, so the AI doesn't Kindle away its
 * finisher just because it was the last card in hand.
 */
function handValue(state: GameState, player: PlayerIndex, w: AiWeights): number {
  const hand = state.players[player].hand;
  let v = 0;
  for (let i = 0; i < hand.length && i < HAND_CAP; i++) {
    const cardId = hand[i]!.cardId;
    const reach = turnsUntilCastable(state, cardId, player);
    const soon = reach <= 1 ? 1 : reach === 2 ? 0.6 : reach === 3 ? 0.3 : 0;
    v += w.hand * (1 + (RARITY_KEEP[getCard(cardId).rarity] ?? 0) * soon * w.handQuality);
  }
  return v;
}

function sideValue(state: GameState, player: PlayerIndex, w: AiWeights): number {
  const p = state.players[player];
  const active = state.activePlayer === player;
  let v = 0;
  for (const u of listUnits(state, player)) v += unitValue(state, u, w, active);
  v += handValue(state, player, w);
  v += Math.min(p.maxLoom, 6) * w.loom + Math.max(0, p.maxLoom - 6) * 0.5;
  v += p.surgeLoom * w.surge;
  const orders = ordersInPlay(state, player);
  for (const o of ATTUNED_ORDERS) if (orders.has(o)) v += Math.min(p.attunement[o], 3) * w.attunement;
  if (p.deck.length === 0) v -= 6;
  return v;
}

/**
 * Static evaluation from `perspective`'s point of view. Positive is good.
 * The active player's end-of-turn Shrine scoring is treated as (nearly) certain;
 * the waiting player's Claims and Shrine control are treated as threats.
 */
export function evaluateState(state: GameState, perspective: PlayerIndex, tier: WardenTier): number {
  const w = TIERS[tier].weights;
  if (state.winner !== null) return state.winner === perspective ? WIN : -WIN;
  const me = perspective;
  const foe = opponentOf(me);
  const active = state.activePlayer;
  const waiting = opponentOf(active);
  const rad: Record<PlayerIndex, number> = { 0: state.players[0].radiance, 1: state.players[1].radiance };

  let score = sideValue(state, me, w) - sideValue(state, foe, w);

  if (state.phase === 'playing') {
    const act = shrineOutlook(state, active, w);
    const wait = shrineOutlook(state, waiting, w);
    const threat = claimThreat(state, waiting);
    const projected: Record<PlayerIndex, number> = { 0: rad[0], 1: rad[1] };
    projected[active] += act.control * 0.95;
    projected[waiting] += wait.control * w.threat * 0.6 + threat * w.threat;
    // Our own Claims next turn (the dial will have turned once by then), heavily discounted: the rival moves first.
    projected[active] += claimThreat(state, active, nextDialPhase(state.dial)) * OWN_CLAIM_HOPE;

    const sign = (p: PlayerIndex) => (p === me ? 1 : -1);
    score += sign(active) * act.blessing * 0.9 + sign(waiting) * wait.blessing * 0.4;
    score -= sign(active) * exposureRisk(state, active, w);
    score += w.radiance * (radianceValue(projected[me]) - radianceValue(projected[foe]));

    // Lethal awareness.
    if (rad[active] + act.control >= RADIANCE_TO_WIN) score += sign(active) * 60000;
    else if (rad[waiting] + wait.control + threat >= RADIANCE_TO_WIN) score += sign(waiting) * 4000 * w.lethal;
    else if (rad[waiting] + threat >= RADIANCE_TO_WIN - 1) score += sign(waiting) * 800 * w.lethal;
  } else {
    score += w.radiance * (radianceValue(rad[me]) - radianceValue(rad[foe]));
  }
  return score;
}

// ---------------------------------------------------------------- candidate generation

function actionKey(state: GameState, a: GameAction): string {
  switch (a.type) {
    case 'kindle':
      return `k:${cardIdOf(state, a.cardInstanceId)}`;
    case 'play_unit':
      return `u:${cardIdOf(state, a.cardInstanceId)}:${a.shrine}:${a.slot}:${a.targetId ?? ''}`;
    case 'play_spell':
      return `s:${cardIdOf(state, a.cardInstanceId)}:${a.target ? (a.target.kind === 'unit' ? a.target.unitId : a.target.shrine) : ''}`;
    case 'strike':
    case 'volley':
      return `${a.type}:${a.unitId}:${a.targetUnitId}`;
    case 'claim':
    case 'channel':
      return `${a.type}:${a.unitId}`;
    case 'march':
      return `m:${a.unitId}:${a.destShrine}:${a.destSlot}`;
    case 'mulligan':
      return `mul:${a.playerIndex}:${a.cardInstanceIds.join(',')}`;
    case 'end_turn':
      return 'end';
  }
}

function cardIdOf(state: GameState, instanceId: string): string {
  const c = state.players[state.activePlayer].hand.find((h) => h.instanceId === instanceId);
  return c ? c.cardId : instanceId;
}

function findUnitFast(state: GameState, id: string): UnitState | null {
  for (const p of state.players) {
    for (const shrine of SHRINES) {
      const b = p.board[shrine];
      if (b.vanguard?.instanceId === id) return b.vanguard;
      if (b.sanctum?.instanceId === id) return b.sanctum;
    }
  }
  return null;
}

/** Turns of Kindling (one per turn) before this card could be cast: Loom and Attunement gaps. */
function turnsUntilCastable(state: GameState, cardId: string, player: PlayerIndex = state.activePlayer): number {
  const p = state.players[player];
  const def = getCard(cardId);
  const loomGap = Math.max(0, def.cost - p.maxLoom);
  let attGap = 0;
  if (def.attunementReq > 0) {
    const have = def.order === 'unbound' ? ATTUNED_ORDERS.reduce((n, o) => n + p.attunement[o], 0) : p.attunement[def.order];
    attGap = Math.max(0, def.attunementReq - have);
  }
  return Math.max(loomGap, attGap);
}

const RARITY_KEEP: Record<string, number> = { common: 0.5, rare: 1.5, mythic: 3 };

/**
 * Higher = better Kindle fodder. Kindle cards that are far from castable, duplicates,
 * and cards whose Order the rest of the hand needs; keep cheap plays and the
 * strong cards (rares/Mythics) that will come online within a few turns.
 */
function kindlePreScore(state: GameState, cardId: string): number {
  const me = state.activePlayer;
  const p = state.players[me];
  const def = getCard(cardId);
  const reach = turnsUntilCastable(state, cardId);
  let s = 0;
  if (reach >= 4) s += 2.5;
  else if (reach >= 2) s += 0.5;
  s -= (RARITY_KEEP[def.rarity] ?? 0.5) * (reach <= 3 ? 1 : 0.3);
  if (p.hand.filter((c) => c.cardId === cardId).length > 1) s += 1.5;
  if (getCardCost(state, cardId) <= p.currentLoom && meetsAttunement(p, def)) s -= 2;
  if (def.order !== 'unbound') {
    if (p.attunement[def.order] < 2) s += 0.5;
    let helps = 0;
    for (const c of p.hand) {
      if (c.cardId === cardId) continue;
      const other = getCard(c.cardId);
      if (other.order === def.order && p.attunement[def.order] < other.attunementReq) helps++;
    }
    s += Math.min(2, helps);
  }
  return s;
}

function placementPreScore(state: GameState, a: Extract<GameAction, { type: 'play_unit' }>, cardId: string): number {
  const me = state.activePlayer;
  const foe = opponentOf(me);
  const def = getCard(cardId);
  const fb = state.players[foe].board[a.shrine];
  const mb = state.players[me].board[a.shrine];
  const power = def.power ?? 0;
  let s = 0;
  if (a.slot === 'vanguard') {
    if (!fb.vanguard) s += 2;
    else if (power >= fb.vanguard.vitality) s += 1;
    if (mb.sanctum) s += 0.5;
  } else {
    const f = features(cardId);
    if (f.channel || def.keywords?.includes('volley') || f.engine > 0) s += 1.5;
    if (mb.vanguard) s += 1;
    else if (power >= 3) s -= 1;
    // Tether belongs behind a Vanguard.
    if (def.keywords?.includes('tether')) s += mb.vanguard ? 2.5 : -0.5;
  }
  if (a.slot === 'vanguard' && def.keywords?.includes('tether')) s -= 1;
  // Resonance wants a Shrine it can actually hold.
  if (features(cardId).resonance > 0) {
    const lead = getShrinePower(state, me, a.shrine) + power - getShrinePower(state, foe, a.shrine);
    s += lead > 0 ? 1 : -0.5;
  }
  const mine = getShrinePower(state, me, a.shrine);
  const theirs = getShrinePower(state, foe, a.shrine);
  if (mine <= theirs && mine + power > theirs) s += 2;
  if (a.targetId) {
    const t = findUnitFast(state, a.targetId);
    if (t) s += t.owner === me ? (t.slot === 'vanguard' ? 0.5 : 0) : getEffectivePower(t) * 0.3;
  }
  return s;
}

function spellTargetPreScore(state: GameState, a: Extract<GameAction, { type: 'play_spell' }>): number {
  if (!a.target) return 0;
  if (a.target.kind === 'shrine') return 0;
  const t = findUnitFast(state, a.target.unitId);
  if (!t) return 0;
  if (t.owner === state.activePlayer) return (t.slot === 'vanguard' ? 1 : 0) + getEffectivePower(t) * 0.2;
  return getEffectivePower(t) + (t.slot === 'vanguard' ? 0.5 : 0);
}

function marchPreScore(state: GameState, a: Extract<GameAction, { type: 'march' }>): number {
  const me = state.activePlayer;
  const u = findUnitFast(state, a.unitId);
  if (!u) return -10;
  const fb = state.players[opponentOf(me)].board[a.destShrine];
  let s = 0;
  if (a.destSlot === 'vanguard') {
    if (!fb.vanguard) s += 3;
    else if (getEffectivePower(u) >= fb.vanguard.vitality) s += 1;
  } else {
    if (u.vitality <= 1) s += 0.5;
    if (features(u.cardId).channel) s += 1;
  }
  return s;
}

function topN<T>(items: T[], score: (t: T) => number, n: number): T[] {
  if (items.length <= n) return items;
  return items
    .map((t, i) => ({ t, s: score(t), i }))
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .slice(0, n)
    .map((x) => x.t);
}

/** Pruned, de-duplicated candidate actions (excluding end_turn). */
function candidateActions(state: GameState, cfg: TierConfig): GameAction[] {
  const legal = getLegalActions(state);
  const seen = new Set<string>();
  const kindles: GameAction[] = [];
  const units = new Map<string, Extract<GameAction, { type: 'play_unit' }>[]>();
  const spells = new Map<string, Extract<GameAction, { type: 'play_spell' }>[]>();
  const marches = new Map<string, Extract<GameAction, { type: 'march' }>[]>();
  const direct: GameAction[] = [];
  for (const a of legal) {
    if (a.type === 'end_turn' || a.type === 'mulligan') continue;
    const key = actionKey(state, a);
    if (seen.has(key)) continue;
    seen.add(key);
    switch (a.type) {
      case 'kindle':
        kindles.push(a);
        break;
      case 'play_unit': {
        const cid = cardIdOf(state, a.cardInstanceId);
        const list = units.get(cid) ?? [];
        list.push(a);
        units.set(cid, list);
        break;
      }
      case 'play_spell': {
        const cid = cardIdOf(state, a.cardInstanceId);
        const list = spells.get(cid) ?? [];
        list.push(a);
        spells.set(cid, list);
        break;
      }
      case 'march': {
        const list = marches.get(a.unitId) ?? [];
        list.push(a);
        marches.set(a.unitId, list);
        break;
      }
      default:
        direct.push(a);
    }
  }
  const out: GameAction[] = [...direct];
  for (const [cid, list] of units) out.push(...topN(list, (a) => placementPreScore(state, a, cid), cfg.placementCap));
  for (const list of spells.values()) out.push(...topN(list, (a) => spellTargetPreScore(state, a), cfg.spellTargetCap));
  for (const list of marches.values()) out.push(...topN(list, (a) => marchPreScore(state, a), cfg.marchCap));
  out.push(...topN(kindles, (a) => (a.type === 'kindle' ? kindlePreScore(state, cardIdOf(state, a.cardInstanceId)) : 0), cfg.kindleCap));
  return out;
}

// ---------------------------------------------------------------- search

interface Node {
  state: GameState;
  first: GameAction | null;
  keys: string[];
  score: number;
  depth: number;
}

/** Compact position fingerprint used to merge transpositions within a turn search. */
function fingerprint(s: GameState): string {
  let out = `${s.dial}${s.winner ?? '-'}${s.rngState}`;
  for (const p of s.players) {
    out += `|${p.radiance},${p.currentLoom},${p.maxLoom},${p.surgeLoom},${p.hasKindledThisTurn ? 1 : 0},${p.hand.length},${p.deck.length}`;
    for (const c of p.hand) out += `,${c.instanceId}`;
    for (const shrine of SHRINES) {
      for (const u of [p.board[shrine].vanguard, p.board[shrine].sanctum]) {
        out += u
          ? `;${u.instanceId}:${u.power}.${u.tempPower}.${u.vitality}.${u.maxVitality}.${u.tempVitality}.${u.armor}.${u.tempArmor}.${u.keywords.join('')}.${u.actedThisTurn ? 1 : 0}${u.frozen}`
          : ';_';
      }
    }
  }
  return out;
}

function seededFloat(seedState: { s: number }): number {
  const [v, next] = mulberry32Step(seedState.s);
  seedState.s = next;
  return v;
}

/** Choose the AI's next action. Always returns an action from getLegalActions(state). */
export function chooseAiAction(state: GameState, tier: WardenTier, seed?: number): GameAction {
  const legal = getLegalActions(state);
  if (legal.length === 0) throw new Error('No legal actions: the game is over.');

  if (state.phase === 'mulligan') {
    const pending = state.players.find((p) => !p.mulliganDone)!;
    const swap = new Set(chooseAiMulligan(state, pending.index, tier));
    const mine = legal.filter((a): a is Extract<GameAction, { type: 'mulligan' }> => a.type === 'mulligan' && a.playerIndex === pending.index);
    const exact = mine.find((a) => a.cardInstanceIds.length === swap.size && a.cardInstanceIds.every((id) => swap.has(id)));
    if (exact) return exact;
    const single = mine.find((a) => a.cardInstanceIds.length === 1 && swap.has(a.cardInstanceIds[0]!));
    return single ?? mine[0] ?? legal[0]!;
  }

  const endTurn = legal.find((a) => a.type === 'end_turn')!;
  if (legal.length === 1) return endTurn;

  const cfg = TIERS[tier];
  const me = state.activePlayer;
  const rootScore = evaluateState(state, me, tier);
  const root: Node = { state, first: null, keys: [], score: rootScore, depth: 0 };
  const all: Node[] = [root];
  let frontier: Node[] = [root];
  const seenSeq = new Set<string>();

  for (let d = 1; d <= cfg.depth && frontier.length > 0; d++) {
    const children: Node[] = [];
    for (const node of frontier) {
      for (const a of candidateActions(node.state, cfg)) {
        const keys = [...node.keys, actionKey(node.state, a)];
        const next = applyActionUnchecked(node.state, a).state;
        // Transpositions (same resulting position via a different order) are explored once.
        const fp = fingerprint(next);
        if (seenSeq.has(fp)) continue;
        seenSeq.add(fp);
        const child: Node = { state: next, first: node.first ?? a, keys, score: evaluateState(next, me, tier), depth: d };
        // Immediate lethal: take the winning line right away.
        if (next.winner === me) return child.first!;
        children.push(child);
        all.push(child);
      }
    }
    children.sort((x, y) => y.score - x.score);
    frontier = children.filter((c) => c.state.winner === null && c.state.activePlayer === me).slice(0, cfg.beamWidth);
  }

  // Stalwart / Master: re-rank the best leaves by simulating the end of turn, and
  // for the very best few, the rival's greedy reply turn as well.
  if (cfg.endTurnSim > 0) {
    const ranked = [...all].sort((x, y) => y.score - x.score);
    const picks: Node[] = [];
    const firstSeen = new Set<string>();
    for (const n of ranked) {
      if (picks.length >= cfg.endTurnSim) break;
      const fk = n.first ? actionKey(state, n.first) : 'end';
      if (firstSeen.has(fk) && n !== root) continue;
      firstSeen.add(fk);
      picks.push(n);
    }
    if (!picks.includes(root)) picks.push(root);
    const scored = picks.map((n) => {
      if (n.state.winner !== null || n.state.phase !== 'playing' || n.state.activePlayer !== me) return { n, sc: n.score, after: null };
      const after = applyActionUnchecked(n.state, { type: 'end_turn' }).state;
      return { n, sc: 0.6 * evaluateState(after, me, tier) + 0.4 * n.score, after };
    });
    if (cfg.replySim > 0) {
      scored.sort((x, y) => y.sc - x.sc);
      scored.length = Math.min(scored.length, cfg.replySim);
      for (const e of scored) {
        if (!e.after || e.after.winner !== null) continue;
        const replied = greedyReply(e.after, tier);
        e.sc = 0.8 * evaluateState(replied, me, tier) + 0.2 * e.sc;
      }
    }
    let best: Node | null = null;
    let bestScore = -Infinity;
    for (const { n, sc } of scored) {
      if (sc > bestScore) {
        bestScore = sc;
        best = n;
      }
    }
    return best?.first ?? endTurn;
  }

  // Standard: mild seeded noise among the top root options.
  if (cfg.noiseTop > 1) {
    // Score each first action by the best line it leads to, then pick among the top few.
    const bestByFirst = new Map<string, Node>();
    for (const n of all) {
      const k = n.first ? actionKey(state, n.first) : 'end';
      const cur = bestByFirst.get(k);
      if (!cur || n.score > cur.score) bestByFirst.set(k, n);
    }
    const rootOptions = [...bestByFirst.values()].sort((x, y) => y.score - x.score);
    const top = rootOptions[0]!;
    const pool = rootOptions.slice(0, cfg.noiseTop).filter((n) => n.score >= top.score - cfg.noiseMargin);
    const rng = { s: normalizeSeed((seed ?? state.rngState) ^ (state.turnNumber * 7919) ^ (state.players[me].hand.length * 104729)) };
    const pick = pool[Math.floor(seededFloat(rng) * pool.length)] ?? top;
    return pick.first ?? endTurn;
  }

  let best = root;
  for (const n of all) if (n.score > best.score) best = n;
  return best.first ?? endTurn;
}

const REPLY_CFG: TierConfig = {
  depth: 1,
  beamWidth: 1,
  kindleCap: 1,
  placementCap: 2,
  spellTargetCap: 2,
  marchCap: 1,
  endTurnSim: 0,
  replySim: 0,
  noiseTop: 1,
  noiseMargin: 0,
  weights: BASE_WEIGHTS,
};
const REPLY_STEPS = 8;

/**
 * Play the rival's whole turn greedily (best single action by our evaluation
 * from their side, until ending the turn looks best), then end it. Returns the
 * state at the start of our next turn (or a finished game).
 */
function greedyReply(state: GameState, tier: WardenTier): GameState {
  const foe = state.activePlayer;
  let s = state;
  for (let i = 0; i < REPLY_STEPS && s.winner === null && s.activePlayer === foe; i++) {
    let best: GameState | null = null;
    let bestScore = evaluateState(s, foe, tier);
    for (const a of candidateActions(s, REPLY_CFG)) {
      const next = applyActionUnchecked(s, a).state;
      const sc = evaluateState(next, foe, tier);
      if (sc > bestScore) {
        bestScore = sc;
        best = next;
      }
    }
    if (!best) break;
    s = best;
  }
  if (s.winner === null && s.activePlayer === foe && s.phase === 'playing') s = applyActionUnchecked(s, { type: 'end_turn' }).state;
  return s;
}

// ---------------------------------------------------------------- mulligan

/** Instance ids the AI wants to swap away from its opening hand. */
export function chooseAiMulligan(state: GameState, playerIndex: PlayerIndex, tier: WardenTier): string[] {
  const hand = state.players[playerIndex].hand;
  const expensive = tier === 'standard' ? 5 : 4;
  const cheapCount = hand.filter((c) => {
    const d = getCard(c.cardId);
    return d.cost <= 3 && d.attunementReq <= 1;
  }).length;
  const swap: string[] = [];
  const seen = new Map<string, number>();
  for (const c of hand) {
    const d = getCard(c.cardId);
    const dup = (seen.get(c.cardId) ?? 0) + 1;
    seen.set(c.cardId, dup);
    if (d.cost >= 5) swap.push(c.instanceId);
    else if (d.cost >= expensive && cheapCount < 2) swap.push(c.instanceId);
    else if (dup > 1 && d.cost >= 3) swap.push(c.instanceId);
    else if (d.attunementReq >= 3) swap.push(c.instanceId);
  }
  return swap;
}
