// Effect primitives shared by rules and card abilities. These operate on the
// mutable draft held by an EffectContext (see applyAction, which clones first).

import {
  DIAL_ORDER,
  HAND_CAP,
  RADIANCE_TO_WIN,
  SHRINES,
  SLOTS,
  type DialPhase,
  type EffectContext,
  type GameState,
  type Keyword,
  type PlayerIndex,
  type RadianceSource,
  type ShrineId,
  type SlotId,
  type UnitState,
} from './types';

// ---------------------------------------------------------------- queries

export const opponentOf = (p: PlayerIndex): PlayerIndex => (p === 0 ? 1 : 0);

/** All units of a player (or both, player 0 first) in board order: verdant→cinder, vanguard→sanctum. */
export function listUnits(state: GameState, player?: PlayerIndex): UnitState[] {
  const players: PlayerIndex[] = player === undefined ? [0, 1] : [player];
  const out: UnitState[] = [];
  for (const p of players) {
    for (const shrine of SHRINES) {
      for (const slot of SLOTS) {
        const u = state.players[p].board[shrine][slot];
        if (u) out.push(u);
      }
    }
  }
  return out;
}

export function findUnit(state: GameState, unitId: string): UnitState | null {
  for (const p of state.players) {
    for (const shrine of SHRINES) {
      for (const slot of SLOTS) {
        const u = p.board[shrine][slot];
        if (u && u.instanceId === unitId) return u;
      }
    }
  }
  return null;
}

export function unitsAtShrine(state: GameState, player: PlayerIndex, shrine: ShrineId): UnitState[] {
  const b = state.players[player].board[shrine];
  return [b.vanguard, b.sanctum].filter((u): u is UnitState => u !== null);
}

export const getEffectivePower = (u: UnitState): number => Math.max(0, u.power + u.tempPower);
export const getEffectiveArmor = (u: UnitState): number => Math.max(0, u.armor + u.tempArmor);
export const getEffectiveMaxVitality = (u: UnitState): number => u.maxVitality + u.tempVitality;
export const hasKeyword = (u: UnitState, k: Keyword): boolean => u.keywords.includes(k);

/**
 * Tether: a Sanctum unit with Tether takes all damage that would be dealt to the
 * friendly Vanguard at its Shrine (its own Armor and Aegis apply). Returns that
 * Tether unit, or null when `u` is not a guarded Vanguard.
 */
export function tetherGuard(state: GameState, u: UnitState): UnitState | null {
  if (u.slot !== 'vanguard') return null;
  const back = state.players[u.owner].board[u.shrine].sanctum;
  return back && back.instanceId !== u.instanceId && back.keywords.includes('tether') ? back : null;
}

export function isUnitReady(u: UnitState): boolean {
  return !u.actedThisTurn && u.frozen === 0 && (!u.summonedThisTurn || hasKeyword(u, 'swift'));
}

/** Highest effective power; ties broken by board order (first in list). */
export function pickHighestPower(units: UnitState[]): UnitState | null {
  let best: UnitState | null = null;
  for (const u of units) if (!best || getEffectivePower(u) > getEffectivePower(best)) best = u;
  return best;
}

/** Lowest current vitality; ties broken by board order (first in list). */
export function pickLowestVitality(units: UnitState[]): UnitState | null {
  let best: UnitState | null = null;
  for (const u of units) if (!best || u.vitality < best.vitality) best = u;
  return best;
}

export function vanguards(state: GameState, player: PlayerIndex): UnitState[] {
  return listUnits(state, player).filter((u) => u.slot === 'vanguard');
}

export function sanctums(state: GameState, player: PlayerIndex): UnitState[] {
  return listUnits(state, player).filter((u) => u.slot === 'sanctum');
}

export const isOver = (state: GameState): boolean => state.winner !== null;

// ---------------------------------------------------------------- radiance / loom

export function gainRadiance(ctx: EffectContext, player: PlayerIndex, amount: number, source: RadianceSource): void {
  const s = ctx.state;
  if (amount <= 0 || isOver(s)) return;
  const p = s.players[player];
  p.radiance += amount;
  ctx.events.push({ type: 'RADIANCE_GAINED', player, amount, total: p.radiance, source });
  if (p.radiance >= RADIANCE_TO_WIN) {
    s.winner = player;
    s.phase = 'gameover';
    ctx.events.push({ type: 'GAME_OVER', winner: player, reason: 'radiance' });
  }
}

/** Bonus Loom at the start of the player's next turn. */
export function gainSurge(ctx: EffectContext, player: PlayerIndex, amount: number): void {
  if (amount <= 0) return;
  ctx.state.players[player].surgeLoom += amount;
  ctx.events.push({ type: 'SURGE_GAINED', player, amount });
}

/** Loom usable immediately this turn. */
export function gainLoom(ctx: EffectContext, player: PlayerIndex, amount: number): void {
  if (amount <= 0) return;
  ctx.state.players[player].currentLoom += amount;
  ctx.events.push({ type: 'LOOM_GAINED', player, amount });
}

// ---------------------------------------------------------------- cards

export function drawCards(ctx: EffectContext, player: PlayerIndex, count: number): void {
  for (let i = 0; i < count; i++) {
    if (isOver(ctx.state)) return;
    const p = ctx.state.players[player];
    const card = p.deck.shift();
    if (!card) {
      ctx.events.push({ type: 'FATIGUE_TRIGGERED', player });
      gainRadiance(ctx, opponentOf(player), 1, 'fatigue');
      continue;
    }
    if (p.hand.length >= HAND_CAP) {
      p.discard.push(card);
      ctx.events.push({ type: 'CARD_BURNED', player, instanceId: card.instanceId, cardId: card.cardId });
    } else {
      p.hand.push(card);
      ctx.events.push({ type: 'CARD_DRAWN', player, instanceId: card.instanceId, cardId: card.cardId });
    }
  }
}

// ---------------------------------------------------------------- damage / healing

/**
 * Deal damage to a unit. Armor reduces the amount (min 0); if any damage
 * remains and the unit has Aegis, the Aegis is removed and the damage is
 * prevented entirely. Returns the damage actually dealt.
 */
export function dealDamage(ctx: EffectContext, unitId: string, amount: number): number {
  const u = findUnit(ctx.state, unitId);
  if (!u || amount <= 0) return 0;
  const guard = tetherGuard(ctx.state, u);
  if (guard) {
    ctx.events.push({ type: 'TETHER_GUARDED', tetherId: guard.instanceId, vanguardId: u.instanceId, amount });
    return dealDamage(ctx, guard.instanceId, amount);
  }
  const armor = getEffectiveArmor(u);
  const afterArmor = Math.max(0, amount - armor);
  if (afterArmor <= 0) {
    ctx.events.push({ type: 'UNIT_DAMAGED', unitId, amount: 0, prevented: amount, vitality: u.vitality });
    return 0;
  }
  if (hasKeyword(u, 'aegis')) {
    u.keywords = u.keywords.filter((k) => k !== 'aegis');
    ctx.events.push({ type: 'AEGIS_BROKEN', unitId });
    ctx.events.push({ type: 'UNIT_DAMAGED', unitId, amount: 0, prevented: amount, vitality: u.vitality });
    return 0;
  }
  u.vitality -= afterArmor;
  ctx.events.push({ type: 'UNIT_DAMAGED', unitId, amount: afterArmor, prevented: amount - afterArmor, vitality: u.vitality });
  if (u.vitality <= 0) killUnit(ctx, u);
  return afterArmor;
}

export function killUnit(ctx: EffectContext, u: UnitState): void {
  const s = ctx.state;
  const owner = s.players[u.owner];
  if (owner.board[u.shrine][u.slot]?.instanceId !== u.instanceId) return;
  owner.board[u.shrine][u.slot] = null;
  owner.discard.push({ instanceId: u.instanceId, cardId: u.cardId, owner: u.owner });
  ctx.events.push({ type: 'UNIT_DIED', unitId: u.instanceId, cardId: u.cardId, owner: u.owner, shrine: u.shrine, slot: u.slot });
  const death = ctx.getCard(u.cardId).effects.death;
  if (death && !isOver(s)) death(ctx, { player: u.owner, selfId: u.instanceId, shrine: u.shrine, slot: u.slot });
}

export function healUnit(ctx: EffectContext, unitId: string, amount: number): number {
  const u = findUnit(ctx.state, unitId);
  if (!u || amount <= 0) return 0;
  const healed = Math.max(0, Math.min(amount, getEffectiveMaxVitality(u) - u.vitality));
  if (healed <= 0) return 0;
  u.vitality += healed;
  ctx.events.push({ type: 'UNIT_HEALED', unitId, amount: healed, vitality: u.vitality });
  return healed;
}

// ---------------------------------------------------------------- buffs

/** Permanent stat gain. Vitality gain raises both max and current Vitality. */
export function buffUnit(ctx: EffectContext, unitId: string, power: number, vitality: number, armor = 0): void {
  const u = findUnit(ctx.state, unitId);
  if (!u) return;
  u.power += power;
  u.maxVitality += vitality;
  u.vitality += vitality;
  u.armor += armor;
  if (armor > 0 && !u.keywords.includes('armor')) u.keywords.push('armor');
  ctx.events.push({ type: 'UNIT_BUFFED', unitId, power, vitality, armor, temporary: false });
}

/** Until end of turn. Temp Vitality raises current Vitality too. */
export function tempBuffUnit(ctx: EffectContext, unitId: string, power: number, vitality = 0, armor = 0): void {
  const u = findUnit(ctx.state, unitId);
  if (!u) return;
  u.tempPower += power;
  u.tempVitality += vitality;
  u.vitality += vitality;
  u.tempArmor += armor;
  ctx.events.push({ type: 'UNIT_BUFFED', unitId, power, vitality, armor, temporary: true });
}

export function grantKeyword(ctx: EffectContext, unitId: string, keyword: Keyword): void {
  const u = findUnit(ctx.state, unitId);
  if (!u || u.keywords.includes(keyword)) return;
  u.keywords.push(keyword);
  ctx.events.push({ type: 'KEYWORD_GAINED', unitId, keyword });
}

/** Clear end-of-turn buffs on every unit; Vitality is clamped to max (never below 1). */
export function clearTempBuffs(state: GameState): void {
  for (const u of listUnits(state)) {
    u.tempPower = 0;
    u.tempArmor = 0;
    u.tempVitality = 0;
    u.vitality = Math.max(1, Math.min(u.vitality, u.maxVitality));
  }
}

// ---------------------------------------------------------------- control effects

function resisted(ctx: EffectContext, u: UnitState, byPlayer: PlayerIndex): boolean {
  if (u.owner !== byPlayer && hasKeyword(u, 'stalwart')) {
    ctx.events.push({ type: 'EFFECT_RESISTED', unitId: u.instanceId, reason: 'stalwart' });
    return true;
  }
  return false;
}

/** Freeze: the unit skips its owner's next turn. Stalwart units ignore enemy freezes. */
export function freezeUnit(ctx: EffectContext, unitId: string, byPlayer: PlayerIndex): boolean {
  const u = findUnit(ctx.state, unitId);
  if (!u || resisted(ctx, u, byPlayer)) return false;
  u.frozen = Math.max(u.frozen, 1);
  ctx.events.push({ type: 'UNIT_FROZEN', unitId });
  return true;
}

/** Relocate a unit to an empty slot on its owner's side (no legality checks). */
export function relocateUnit(state: GameState, u: UnitState, shrine: ShrineId, slot: SlotId): void {
  const board = state.players[u.owner].board;
  board[u.shrine][u.slot] = null;
  u.shrine = shrine;
  u.slot = slot;
  board[shrine][slot] = u;
}

/** Forced move by an effect. Stalwart units ignore enemy displacement. */
export function displaceUnit(ctx: EffectContext, unitId: string, shrine: ShrineId, slot: SlotId, byPlayer: PlayerIndex): boolean {
  const u = findUnit(ctx.state, unitId);
  if (!u || resisted(ctx, u, byPlayer)) return false;
  if (ctx.state.players[u.owner].board[shrine][slot]) return false;
  const from = { shrine: u.shrine, slot: u.slot };
  relocateUnit(ctx.state, u, shrine, slot);
  ctx.events.push({ type: 'UNIT_DISPLACED', unitId, from, to: { shrine, slot } });
  return true;
}

/** Return a unit to its owner's hand (burned if the hand is full). Stalwart resists enemies. */
export function returnUnitToHand(ctx: EffectContext, unitId: string, byPlayer: PlayerIndex): boolean {
  const u = findUnit(ctx.state, unitId);
  if (!u || resisted(ctx, u, byPlayer)) return false;
  const owner = ctx.state.players[u.owner];
  owner.board[u.shrine][u.slot] = null;
  const card = { instanceId: u.instanceId, cardId: u.cardId, owner: u.owner };
  ctx.events.push({ type: 'UNIT_DISPLACED', unitId, from: { shrine: u.shrine, slot: u.slot }, to: 'hand' });
  if (owner.hand.length >= HAND_CAP) {
    owner.discard.push(card);
    ctx.events.push({ type: 'CARD_BURNED', player: u.owner, instanceId: card.instanceId, cardId: card.cardId });
  } else {
    owner.hand.push(card);
  }
  return true;
}

// ---------------------------------------------------------------- sundial

export const nextDialPhase = (d: DialPhase): DialPhase => DIAL_ORDER[(DIAL_ORDER.indexOf(d) + 1) % DIAL_ORDER.length]!;

/**
 * Turn the Sundial forward one phase and trigger every unit's On Dial Turn
 * ability (active player's units first, then the opponent's, in board order).
 */
export function turnDial(ctx: EffectContext): void {
  const s = ctx.state;
  if (isOver(s)) return;
  const from = s.dial;
  s.dial = nextDialPhase(from);
  ctx.events.push({ type: 'DIAL_TURNED', from, to: s.dial });
  const order: PlayerIndex[] = [s.activePlayer, opponentOf(s.activePlayer)];
  const ids = order.flatMap((p) => listUnits(s, p).map((u) => u.instanceId));
  for (const id of ids) {
    if (isOver(s)) return;
    const u = findUnit(s, id);
    if (!u) continue;
    const fx = ctx.getCard(u.cardId).effects.dialTurn;
    if (fx) fx(ctx, { player: u.owner, selfId: u.instanceId, shrine: u.shrine, slot: u.slot });
  }
}
