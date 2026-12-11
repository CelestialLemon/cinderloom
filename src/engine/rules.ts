// Cinderloom rules: game creation, legality, and pure state transitions.
//
// Purity: `applyAction` never mutates its input. It deep-clones the state into
// a private draft, resolves the action against the draft, and returns the new
// state plus the ordered list of events. All randomness comes from the seeded
// mulberry32 state stored in `GameState.rngState`.
//
// Turn 1 rule: both players are dealt 5 cards. The starting player (index 0)
// skips the turn-start draw on the very first turn of the game, so they begin
// Turn 1 with 5 cards and 1 Loom. Player 2 draws normally on their first turn,
// beginning it with 6 cards and 1 Loom. Neither seat gets starting surgeLoom;
// the single extra card is the whole second-seat compensation (tuned in
// M2-Tune: the old 4/5 split + P2 surgeLoom gave P2 ~68% of wins).

import { getCard, hasCard } from './cards';
import {
  clearTempBuffs,
  dealDamage,
  drawCards,
  findUnit,
  gainRadiance,
  getEffectiveArmor,
  getEffectivePower,
  hasKeyword,
  healUnit,
  isOver,
  isUnitReady,
  killUnit,
  listUnits,
  opponentOf,
  relocateUnit,
  tetherGuard,
  turnDial,
  unitsAtShrine,
} from './effects';
import {
  applySetupModifiers,
  gildedCostDelta,
  onKindled,
  onUnitDeployed,
  openingHandBonus,
  parseDeckEntry,
  scorchBonus,
  triadBonus,
} from './modifiers';
import { normalizeSeed, shuffleInPlace } from './rng';
import {
  ADJACENT_SHRINES,
  ATTUNED_ORDERS,
  CLAIM_RADIANCE,
  MAX_LOOM_CAP,
  OPENING_HAND,
  SHRINE_RADIANCE,
  SHRINES,
  SLOTS,
  TRIAD_BONUS,
  type ActionResult,
  type AttunedOrder,
  type Board,
  type CardDef,
  type CardInstance,
  type EffectContext,
  type GameAction,
  type GameState,
  type MatchModifiers,
  type PlayerIndex,
  type PlayerState,
  type ShrineId,
  type SlotId,
  type SpellTarget,
  type UnitState,
} from './types';

export class IllegalActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IllegalActionError';
  }
}

// ---------------------------------------------------------------- creation

export interface CreateGameOptions {
  seed: number;
  decks: [string[], string[]];
  playerNames?: [string, string];
  /**
   * Optional run-mode modifiers (Sanctum Trial relics / Ascendant bout). Deck
   * entries may also carry the Gilded suffix (`card-id+`); see modifiers.ts.
   */
  modifiers?: MatchModifiers;
}

const emptyBoard = (): Board => ({
  verdant: { vanguard: null, sanctum: null },
  crown: { vanguard: null, sanctum: null },
  cinder: { vanguard: null, sanctum: null },
});

const emptyAttunement = (): Record<AttunedOrder, number> => ({ pyrebound: 0, tideglass: 0, thornward: 0, gildspire: 0 });

function makeContext(state: GameState): EffectContext {
  return { state, events: [], getCard };
}

/**
 * Create a new game in the `mulligan` phase. Decks are shuffled with the seed;
 * both players draw OPENING_HAND (4) cards and start with 1 Loom, 0 surgeLoom.
 * Deck legality is not enforced here (see validateDeck) so tests and
 * puzzles may use arbitrary lists; unknown card ids throw.
 */
export function createGame(opts: CreateGameOptions): GameState {
  const names = opts.playerNames ?? ['Player 1', 'Player 2'];
  const state: GameState = {
    phase: 'mulligan',
    players: [makePlayer(0, names[0]), makePlayer(1, names[1])],
    activePlayer: 0,
    turnNumber: 0,
    roundNumber: 0,
    dial: 'dawn',
    seed: opts.seed,
    rngState: normalizeSeed(opts.seed),
    nextInstanceId: 1,
    winner: null,
  };
  const gilded: string[] = [];
  for (const p of [0, 1] as const) {
    const player = state.players[p];
    for (const entry of opts.decks[p]) {
      const { cardId, gilded: isGilded } = parseDeckEntry(entry);
      if (!hasCard(cardId)) throw new Error(`Unknown card id in deck: ${entry}`);
      const instanceId = `c${state.nextInstanceId++}`;
      if (isGilded) gilded.push(instanceId);
      player.deck.push({ instanceId, cardId, owner: p });
    }
    shuffleInPlace(state, player.deck);
  }
  if (opts.modifiers || gilded.length > 0) {
    applySetupModifiers(state, { ...(opts.modifiers ?? { seats: [{}, {}] }), gilded });
  }
  const ctx = makeContext(state);
  drawCards(ctx, 0, OPENING_HAND[0] + openingHandBonus(opts.modifiers, 0));
  drawCards(ctx, 1, OPENING_HAND[1] + openingHandBonus(opts.modifiers, 1));
  return state;
}

function makePlayer(index: PlayerIndex, name: string): PlayerState {
  return {
    index,
    name,
    deck: [],
    hand: [],
    discard: [],
    kindlePile: [],
    board: emptyBoard(),
    radiance: 0,
    maxLoom: 1,
    currentLoom: 1,
    surgeLoom: 0,
    hasKindledThisTurn: false,
    attunement: emptyAttunement(),
    mulliganDone: false,
  };
}

/** Build a fresh unit from its card definition (used on deploy; exported for tooling/tests). */
export function createUnitState(def: CardDef, owner: PlayerIndex, instanceId: string, shrine: ShrineId, slot: SlotId): UnitState {
  if (def.type !== 'unit') throw new Error(`${def.id} is not a unit`);
  return {
    instanceId,
    cardId: def.id,
    owner,
    shrine,
    slot,
    power: def.power ?? 0,
    maxVitality: Math.max(1, def.vitality ?? 1),
    vitality: Math.max(1, def.vitality ?? 1),
    armor: def.armor ?? 0,
    keywords: [...(def.keywords ?? [])],
    tempPower: 0,
    tempVitality: 0,
    tempArmor: 0,
    actedThisTurn: false,
    summonedThisTurn: true,
    frozen: 0,
  };
}

// ---------------------------------------------------------------- queries

/** Current Loom cost. Pass the card's instance id so a Gilded copy's discount applies. */
export function getCardCost(state: GameState, cardId: string, instanceId?: string): number {
  const def = getCard(cardId);
  const base = Math.max(0, def.cost - gildedCostDelta(state, def, instanceId));
  if (def.type === 'spell' && state.dial === 'eclipse') return Math.max(Math.min(base, 1), base - 1);
  return base;
}

/** Attunement check. Unbound cards check the player's total attunement across all Orders. */
export function meetsAttunement(player: PlayerState, def: CardDef): boolean {
  if (def.attunementReq <= 0) return true;
  if (def.order === 'unbound') {
    const total = ATTUNED_ORDERS.reduce((sum, o) => sum + player.attunement[o], 0);
    return total >= def.attunementReq;
  }
  return player.attunement[def.order] >= def.attunementReq;
}

function handCard(state: GameState, cardInstanceId: string): CardInstance | undefined {
  return state.players[state.activePlayer].hand.find((c) => c.instanceId === cardInstanceId);
}

/**
 * Valid targets for a card in the active player's hand. Units: pass the
 * Shrine they would be deployed to (needed for "at this Shrine" effects).
 */
export function getValidTargets(state: GameState, cardInstanceId: string, shrine?: ShrineId): SpellTarget[] {
  const card = handCard(state, cardInstanceId);
  if (!card) return [];
  const def = getCard(card.cardId);
  const spec = def.target;
  if (!spec) return [];
  if (spec.kind === 'shrine') return SHRINES.map((s) => ({ kind: 'shrine', shrine: s }));
  const me = state.activePlayer;
  const sides: PlayerIndex[] = spec.side === 'enemy' ? [opponentOf(me)] : spec.side === 'friendly' ? [me] : [me, opponentOf(me)];
  const out: SpellTarget[] = [];
  for (const side of sides) {
    for (const u of listUnits(state, side)) {
      if (spec.slot && u.slot !== spec.slot) continue;
      if (spec.sameShrine && u.shrine !== shrine) continue;
      if (spec.excludeStalwart && u.owner !== me && hasKeyword(u, 'stalwart')) continue;
      if (spec.maxCost !== undefined && getCard(u.cardId).cost > spec.maxCost) continue;
      if (spec.requireEmptySanctum && state.players[u.owner].board[u.shrine].sanctum) continue;
      out.push({ kind: 'unit', unitId: u.instanceId });
    }
  }
  return out;
}

const sameTarget = (a: SpellTarget, b: SpellTarget): boolean =>
  a.kind === 'unit' ? b.kind === 'unit' && a.unitId === b.unitId : b.kind === 'shrine' && a.shrine === b.shrine;

/** The unit a Vanguard must Strike: the enemy Vanguard at its Shrine, else the enemy Sanctum unit. */
export function getStrikeTarget(state: GameState, attacker: UnitState): UnitState | null {
  const foe = state.players[opponentOf(attacker.owner)].board[attacker.shrine];
  return foe.vanguard ?? foe.sanctum ?? null;
}

/** Radiance a Claim by this unit would currently grant (0 if Claim is not allowed). */
export function getClaimValue(state: GameState, unit: UnitState): number {
  const foe = state.players[opponentOf(unit.owner)].board[unit.shrine];
  if (unit.slot !== 'vanguard' || foe.vanguard) return 0;
  let amount: number = foe.sanctum ? CLAIM_RADIANCE.screened : CLAIM_RADIANCE.open;
  if (amount <= 0) return 0;
  if (state.dial === 'eclipse') amount += CLAIM_RADIANCE.eclipseBonus;
  return amount;
}

export function getShrinePower(state: GameState, player: PlayerIndex, shrine: ShrineId): number {
  return unitsAtShrine(state, player, shrine).reduce((sum, u) => sum + getEffectivePower(u), 0);
}

export function canPlayCard(state: GameState, cardInstanceId: string): boolean {
  return getLegalActions(state).some(
    (a) => (a.type === 'play_unit' || a.type === 'play_spell') && a.cardInstanceId === cardInstanceId,
  );
}

// ---------------------------------------------------------------- validation

/** Returns null when the action is legal, otherwise a human-readable reason. */
export function validateAction(state: GameState, action: GameAction): string | null {
  if (state.phase === 'gameover') return 'The game is over.';
  if (action.type === 'mulligan') {
    if (state.phase !== 'mulligan') return 'Mulligan is only allowed during the mulligan phase.';
    const p = state.players[action.playerIndex];
    if (!p) return 'Invalid player.';
    if (p.mulliganDone) return 'This player has already mulliganed.';
    const ids = new Set(action.cardInstanceIds);
    if (ids.size !== action.cardInstanceIds.length) return 'Duplicate cards in mulligan.';
    for (const id of ids) if (!p.hand.some((c) => c.instanceId === id)) return `Card ${id} is not in hand.`;
    return null;
  }
  if (state.phase !== 'playing') return 'Actions are only allowed during play.';
  const me = state.activePlayer;
  const player = state.players[me];

  switch (action.type) {
    case 'end_turn':
      return null;
    case 'kindle': {
      if (player.hasKindledThisTurn) return 'Already Kindled this turn.';
      if (!handCard(state, action.cardInstanceId)) return 'Card is not in hand.';
      return null;
    }
    case 'play_unit':
    case 'play_spell': {
      const card = handCard(state, action.cardInstanceId);
      if (!card) return 'Card is not in hand.';
      const def = getCard(card.cardId);
      if (action.type === 'play_unit' && def.type !== 'unit') return 'Card is not a unit.';
      if (action.type === 'play_spell' && def.type !== 'spell') return 'Card is not a spell.';
      if (getCardCost(state, card.cardId, card.instanceId) > player.currentLoom) return 'Not enough Loom.';
      if (!meetsAttunement(player, def)) return 'Attunement requirement not met.';
      if (action.type === 'play_unit') {
        if (!SHRINES.includes(action.shrine) || !SLOTS.includes(action.slot)) return 'Invalid slot.';
        if (player.board[action.shrine][action.slot]) return 'Slot is occupied.';
        const targets = getValidTargets(state, card.instanceId, action.shrine);
        if (action.targetId !== undefined) {
          if (!targets.some((t) => t.kind === 'unit' && t.unitId === action.targetId)) return 'Invalid deploy target.';
        } else if (targets.length > 0) {
          return 'A deploy target is required.';
        }
        return null;
      }
      if (def.target) {
        if (!action.target) return 'A target is required.';
        const targets = getValidTargets(state, card.instanceId);
        if (!targets.some((t) => sameTarget(t, action.target!))) return 'Invalid spell target.';
      } else if (action.target) {
        return 'This spell takes no target.';
      }
      return null;
    }
    case 'strike':
    case 'volley':
    case 'claim':
    case 'channel':
    case 'march': {
      const u = findUnit(state, action.unitId);
      if (!u || u.owner !== me) return 'Not a friendly unit.';
      if (!isUnitReady(u)) return 'Unit is not ready.';
      if (action.type === 'strike') {
        if (u.slot !== 'vanguard') return 'Only Vanguards can Strike.';
        const t = getStrikeTarget(state, u);
        if (!t) return 'No enemy at this Shrine to Strike.';
        if (t.instanceId !== action.targetUnitId) return 'Must Strike the enemy Vanguard if present, otherwise the enemy Sanctum.';
        return null;
      }
      if (action.type === 'volley') {
        if (!hasKeyword(u, 'volley')) return 'Unit lacks Volley.';
        const t = findUnit(state, action.targetUnitId);
        if (!t || t.owner === me || t.shrine !== u.shrine) return 'Volley target must be an enemy unit at the same Shrine.';
        return null;
      }
      if (action.type === 'claim') {
        if (u.slot !== 'vanguard') return 'Only Vanguards can Claim.';
        if (getClaimValue(state, u) <= 0) return 'Cannot Claim while an enemy Vanguard holds this Shrine.';
        return null;
      }
      if (action.type === 'channel') {
        return u.slot === 'sanctum' ? null : 'Only Sanctum units can Channel.';
      }
      // march
      if (!SHRINES.includes(action.destShrine) || !SLOTS.includes(action.destSlot)) return 'Invalid destination.';
      if (player.board[action.destShrine][action.destSlot]) return 'Destination is occupied.';
      const sameShrineSwap = action.destShrine === u.shrine && action.destSlot !== u.slot;
      const adjacent = ADJACENT_SHRINES[u.shrine].includes(action.destShrine);
      if (!sameShrineSwap && !adjacent) return 'March must swap rows or move to an adjacent Shrine.';
      return null;
    }
    default:
      return 'Unknown action.';
  }
}

export function isLegalAction(state: GameState, action: GameAction): boolean {
  return validateAction(state, action) === null;
}

/** Enumerate every legal action for the current decision point. */
export function getLegalActions(state: GameState): GameAction[] {
  const out: GameAction[] = [];
  const push = (a: GameAction) => {
    if (validateAction(state, a) === null) out.push(a);
  };
  if (state.phase === 'gameover') return out;
  if (state.phase === 'mulligan') {
    // Enumerating every subset is combinatorial; expose keep-all and per-card swaps.
    for (const p of [0, 1] as const) {
      const pl = state.players[p];
      if (pl.mulliganDone) continue;
      push({ type: 'mulligan', playerIndex: p, cardInstanceIds: [] });
      push({ type: 'mulligan', playerIndex: p, cardInstanceIds: pl.hand.map((c) => c.instanceId) });
      for (const c of pl.hand) push({ type: 'mulligan', playerIndex: p, cardInstanceIds: [c.instanceId] });
    }
    return out;
  }
  const me = state.activePlayer;
  const player = state.players[me];
  for (const c of player.hand) {
    push({ type: 'kindle', cardInstanceId: c.instanceId });
    const def = getCard(c.cardId);
    if (getCardCost(state, c.cardId, c.instanceId) > player.currentLoom || !meetsAttunement(player, def)) continue;
    if (def.type === 'unit') {
      for (const shrine of SHRINES) {
        for (const slot of SLOTS) {
          if (player.board[shrine][slot]) continue;
          const targets = def.target ? getValidTargets(state, c.instanceId, shrine) : [];
          if (targets.length === 0) push({ type: 'play_unit', cardInstanceId: c.instanceId, shrine, slot });
          for (const t of targets) {
            if (t.kind === 'unit') push({ type: 'play_unit', cardInstanceId: c.instanceId, shrine, slot, targetId: t.unitId });
          }
        }
      }
    } else if (def.target) {
      for (const t of getValidTargets(state, c.instanceId)) push({ type: 'play_spell', cardInstanceId: c.instanceId, target: t });
    } else {
      push({ type: 'play_spell', cardInstanceId: c.instanceId });
    }
  }
  for (const u of listUnits(state, me)) {
    if (!isUnitReady(u)) continue;
    const strikeTarget = getStrikeTarget(state, u);
    if (strikeTarget) push({ type: 'strike', unitId: u.instanceId, targetUnitId: strikeTarget.instanceId });
    if (hasKeyword(u, 'volley')) {
      for (const t of unitsAtShrine(state, opponentOf(me), u.shrine)) push({ type: 'volley', unitId: u.instanceId, targetUnitId: t.instanceId });
    }
    push({ type: 'claim', unitId: u.instanceId });
    push({ type: 'channel', unitId: u.instanceId });
    for (const shrine of SHRINES) for (const slot of SLOTS) push({ type: 'march', unitId: u.instanceId, destShrine: shrine, destSlot: slot });
  }
  out.push({ type: 'end_turn' });
  return out;
}

// ---------------------------------------------------------------- transitions

const cloneUnit = (u: UnitState | null): UnitState | null => (u ? { ...u, keywords: [...u.keywords] } : null);
const cloneCards = (cards: CardInstance[]): CardInstance[] => cards.map((c) => ({ ...c }));

/** Fast deep clone of a GameState (equivalent to structuredClone for this plain-data shape). */
export function cloneState(state: GameState): GameState {
  const players = state.players.map((p) => {
    const board = {} as Board;
    for (const shrine of SHRINES) board[shrine] = { vanguard: cloneUnit(p.board[shrine].vanguard), sanctum: cloneUnit(p.board[shrine].sanctum) };
    return {
      ...p,
      deck: cloneCards(p.deck),
      hand: cloneCards(p.hand),
      discard: cloneCards(p.discard),
      kindlePile: cloneCards(p.kindlePile),
      board,
      attunement: { ...p.attunement },
    };
  }) as [PlayerState, PlayerState];
  return { ...state, players };
}

export function applyAction(state: GameState, action: GameAction): ActionResult {
  const reason = validateAction(state, action);
  if (reason) throw new IllegalActionError(`${action.type}: ${reason}`);
  return applyActionUnchecked(state, action);
}

/**
 * Apply an action already known to be legal (e.g. one taken from getLegalActions)
 * without re-validating it. Used by search-based AI; prefer applyAction elsewhere.
 */
export function applyActionUnchecked(state: GameState, action: GameAction): ActionResult {
  const draft: GameState = cloneState(state);
  const ctx = makeContext(draft);
  resolve(ctx, action);
  return { state: draft, events: ctx.events };
}

/** Like applyAction but returns null instead of throwing on illegal actions. */
export function tryApplyAction(state: GameState, action: GameAction): ActionResult | null {
  return isLegalAction(state, action) ? applyAction(state, action) : null;
}

function resolve(ctx: EffectContext, action: GameAction): void {
  const s = ctx.state;
  switch (action.type) {
    case 'mulligan':
      return resolveMulligan(ctx, action.playerIndex, action.cardInstanceIds);
    case 'kindle':
      return resolveKindle(ctx, action.cardInstanceId);
    case 'play_unit':
      return resolvePlayUnit(ctx, action.cardInstanceId, action.shrine, action.slot, action.targetId);
    case 'play_spell':
      return resolvePlaySpell(ctx, action.cardInstanceId, action.target);
    case 'strike':
      return resolveStrike(ctx, action.unitId, action.targetUnitId);
    case 'volley': {
      const u = findUnit(s, action.unitId)!;
      u.actedThisTurn = true;
      const damage = getEffectivePower(u);
      ctx.events.push({ type: 'VOLLEY_FIRED', unitId: u.instanceId, targetId: action.targetUnitId, damage });
      dealDamage(ctx, action.targetUnitId, damage);
      return;
    }
    case 'claim':
      return resolveClaim(ctx, action.unitId);
    case 'channel':
      return resolveChannel(ctx, action.unitId);
    case 'march': {
      const u = findUnit(s, action.unitId)!;
      const from = { shrine: u.shrine, slot: u.slot };
      relocateUnit(s, u, action.destShrine, action.destSlot);
      u.actedThisTurn = true;
      ctx.events.push({ type: 'UNIT_MARCHED', unitId: u.instanceId, from, to: { shrine: action.destShrine, slot: action.destSlot } });
      return;
    }
    case 'end_turn':
      return resolveEndTurn(ctx);
  }
}

function resolveMulligan(ctx: EffectContext, playerIndex: PlayerIndex, ids: string[]): void {
  const s = ctx.state;
  const p = s.players[playerIndex];
  const chosen = new Set(ids);
  const returned = p.hand.filter((c) => chosen.has(c.instanceId));
  p.hand = p.hand.filter((c) => !chosen.has(c.instanceId));
  p.deck.push(...returned);
  shuffleInPlace(s, p.deck);
  drawCards(ctx, playerIndex, returned.length);
  p.mulliganDone = true;
  ctx.events.push({ type: 'MULLIGAN', player: playerIndex, count: returned.length });
  if (s.players[0].mulliganDone && s.players[1].mulliganDone) {
    s.phase = 'playing';
    ctx.events.push({ type: 'PHASE_CHANGED', phase: 'playing' });
    startTurn(ctx, 0);
  }
}

function resolveKindle(ctx: EffectContext, cardInstanceId: string): void {
  const s = ctx.state;
  const me = s.activePlayer;
  const p = s.players[me];
  const idx = p.hand.findIndex((c) => c.instanceId === cardInstanceId);
  const [card] = p.hand.splice(idx, 1);
  const def = getCard(card!.cardId);
  p.kindlePile.push(card!);
  p.hasKindledThisTurn = true;
  if (p.maxLoom < MAX_LOOM_CAP) p.maxLoom += 1;
  p.currentLoom += 1;
  ctx.events.push({ type: 'CARD_KINDLED', player: me, instanceId: card!.instanceId, cardId: def.id, maxLoom: p.maxLoom, currentLoom: p.currentLoom });
  if (def.order !== 'unbound') {
    p.attunement[def.order] += 1;
    ctx.events.push({ type: 'ATTUNEMENT_GAINED', player: me, order: def.order, total: p.attunement[def.order] });
  }
  ctx.events.push({ type: 'KINDLE_ECHO', player: me, cardId: def.id });
  def.effects.kindleEcho(ctx, { player: me });
  if (s.modifiers && !isOver(s)) onKindled(ctx, me);
}

function spendForCard(ctx: EffectContext, cardInstanceId: string): CardDef {
  const s = ctx.state;
  const me = s.activePlayer;
  const p = s.players[me];
  const idx = p.hand.findIndex((c) => c.instanceId === cardInstanceId);
  const card = p.hand[idx]!;
  const cost = getCardCost(s, card.cardId, card.instanceId);
  p.hand.splice(idx, 1);
  p.currentLoom -= cost;
  ctx.events.push({ type: 'LOOM_SPENT', player: me, amount: cost });
  return getCard(card.cardId);
}

function resolvePlayUnit(ctx: EffectContext, cardInstanceId: string, shrine: ShrineId, slot: SlotId, targetId?: string): void {
  const s = ctx.state;
  const me = s.activePlayer;
  const def = spendForCard(ctx, cardInstanceId);
  const unit = createUnitState(def, me, cardInstanceId, shrine, slot);
  s.players[me].board[shrine][slot] = unit;
  ctx.events.push({ type: 'UNIT_DEPLOYED', player: me, unitId: unit.instanceId, cardId: def.id, shrine, slot });
  if (s.modifiers) onUnitDeployed(ctx, unit);
  def.effects.deploy?.(ctx, {
    player: me,
    selfId: unit.instanceId,
    shrine,
    slot,
    target: targetId ? { kind: 'unit', unitId: targetId } : undefined,
  });
}

function resolvePlaySpell(ctx: EffectContext, cardInstanceId: string, target?: SpellTarget): void {
  const s = ctx.state;
  const me = s.activePlayer;
  const def = spendForCard(ctx, cardInstanceId);
  s.players[me].discard.push({ instanceId: cardInstanceId, cardId: def.id, owner: me });
  ctx.events.push({ type: 'SPELL_CAST', player: me, instanceId: cardInstanceId, cardId: def.id, target });
  def.effects.spell?.(ctx, { player: me, target });
  for (const u of listUnits(s, me)) {
    if (isOver(s)) return;
    const fx = getCard(u.cardId).effects.friendlySpell;
    if (fx && findUnit(s, u.instanceId)) fx(ctx, { player: me, selfId: u.instanceId, shrine: u.shrine, slot: u.slot });
  }
}

function resolveStrike(ctx: EffectContext, unitId: string, targetUnitId: string): void {
  const s = ctx.state;
  const attacker = findUnit(s, unitId)!;
  const defender = findUnit(s, targetUnitId)!;
  attacker.actedThisTurn = true;
  const zenithBonus = s.dial === 'zenith' && attacker.owner === s.activePlayer ? 1 : 0;
  const attackerDamage = getEffectivePower(attacker) + zenithBonus;
  const defenderDamage = getEffectivePower(defender);
  const quickblade = hasKeyword(attacker, 'quickblade');
  ctx.events.push({ type: 'COMBAT_STRIKE', attackerId: unitId, defenderId: targetUnitId, attackerDamage, defenderDamage, quickblade });

  if (quickblade) {
    // Quickblade: the attacker's blow fully resolves (including death triggers) first.
    dealDamage(ctx, targetUnitId, attackerDamage);
    if (!findUnit(s, targetUnitId) || isOver(s)) return;
    if (!findUnit(s, unitId)) return;
    dealDamage(ctx, unitId, defenderDamage);
    return;
  }

  // Simultaneous combat: both blows land before any death / On Death trigger resolves.
  // Tether may redirect either blow to a Sanctum unit; every unit hit is checked for death.
  const hitDefender = applyCombatDamage(ctx, defender, attackerDamage);
  const hitAttacker = applyCombatDamage(ctx, attacker, defenderDamage);
  for (const u of [hitDefender, hitAttacker]) {
    if (isOver(s)) return;
    if (u.vitality <= 0) killUnit(ctx, u);
  }
}

/** Armor → Aegis → Vitality, without resolving death (see resolveStrike). */
function applyCombatDamage(ctx: EffectContext, target: UnitState, amount: number): UnitState {
  if (amount <= 0) return target;
  const guard = tetherGuard(ctx.state, target);
  if (guard) ctx.events.push({ type: 'TETHER_GUARDED', tetherId: guard.instanceId, vanguardId: target.instanceId, amount });
  const u = guard ?? target;
  const afterArmor = Math.max(0, amount - getEffectiveArmor(u));
  if (afterArmor <= 0) {
    ctx.events.push({ type: 'UNIT_DAMAGED', unitId: u.instanceId, amount: 0, prevented: amount, vitality: u.vitality });
    return u;
  }
  if (hasKeyword(u, 'aegis')) {
    u.keywords = u.keywords.filter((k) => k !== 'aegis');
    ctx.events.push({ type: 'AEGIS_BROKEN', unitId: u.instanceId });
    ctx.events.push({ type: 'UNIT_DAMAGED', unitId: u.instanceId, amount: 0, prevented: amount, vitality: u.vitality });
    return u;
  }
  u.vitality -= afterArmor;
  ctx.events.push({ type: 'UNIT_DAMAGED', unitId: u.instanceId, amount: afterArmor, prevented: amount - afterArmor, vitality: u.vitality });
  return u;
}

function resolveClaim(ctx: EffectContext, unitId: string): void {
  const s = ctx.state;
  const u = findUnit(s, unitId)!;
  const amount = getClaimValue(s, u);
  u.actedThisTurn = true;
  ctx.events.push({ type: 'SHRINE_CLAIMED', player: u.owner, unitId, shrine: u.shrine, amount });
  gainRadiance(ctx, u.owner, amount, 'claim');
  const fx = getCard(u.cardId).effects.claim;
  if (fx && !isOver(s)) fx(ctx, { player: u.owner, selfId: u.instanceId, shrine: u.shrine, slot: u.slot });
}

function resolveChannel(ctx: EffectContext, unitId: string): void {
  const s = ctx.state;
  const u = findUnit(s, unitId)!;
  u.actedThisTurn = true;
  const custom = getCard(u.cardId).effects.channel;
  ctx.events.push({ type: 'UNIT_CHANNELED', unitId, custom: !!custom });
  if (custom) {
    custom(ctx, { player: u.owner, selfId: u.instanceId, shrine: u.shrine, slot: u.slot });
    return;
  }
  // Baseline Channel.
  const front = s.players[u.owner].board[u.shrine].vanguard;
  if (front) {
    front.tempPower += 1;
    front.tempVitality += 1;
    front.vitality += 1;
    ctx.events.push({ type: 'UNIT_BUFFED', unitId: front.instanceId, power: 1, vitality: 1, armor: 0, temporary: true });
  } else {
    healUnit(ctx, u.instanceId, 1);
    u.tempPower += 1;
    ctx.events.push({ type: 'UNIT_BUFFED', unitId: u.instanceId, power: 1, vitality: 0, armor: 0, temporary: true });
  }
}

// ---------------------------------------------------------------- turn structure

function startTurn(ctx: EffectContext, player: PlayerIndex): void {
  const s = ctx.state;
  s.activePlayer = player;
  s.turnNumber += 1;
  s.roundNumber = Math.ceil(s.turnNumber / 2);
  if (player === 0 && s.roundNumber > 1) turnDial(ctx);
  if (isOver(s)) return;

  const p = s.players[player];
  p.currentLoom = p.maxLoom + p.surgeLoom;
  p.surgeLoom = 0;
  p.hasKindledThisTurn = false;

  // The starting player skips the draw on the very first turn of the game.
  if (s.turnNumber > 1) drawCards(ctx, player, 1);
  if (isOver(s)) return;

  for (const u of listUnits(s, player)) {
    u.summonedThisTurn = false;
    if (u.frozen > 0) {
      u.frozen -= 1;
      u.actedThisTurn = true;
    } else {
      u.actedThisTurn = false;
    }
  }

  for (const u of listUnits(s, player)) {
    if (isOver(s)) return;
    const fx = getCard(u.cardId).effects.turnStart;
    if (fx && findUnit(s, u.instanceId)) fx(ctx, { player, selfId: u.instanceId, shrine: u.shrine, slot: u.slot });
  }
  if (isOver(s)) return;
  ctx.events.push({ type: 'TURN_STARTED', player, turnNumber: s.turnNumber, roundNumber: s.roundNumber, dial: s.dial });
}

function resolveEndTurn(ctx: EffectContext): void {
  const s = ctx.state;
  const me = s.activePlayer;
  const foe = opponentOf(me);

  // 1. Dawn blessing on the active player's Sanctum units.
  if (s.dial === 'dawn') {
    const blessed = listUnits(s, me).filter((u) => u.slot === 'sanctum');
    if (blessed.length > 0) {
      ctx.events.push({ type: 'DAWN_BLESSING', player: me, unitIds: blessed.map((u) => u.instanceId) });
      for (const u of blessed) {
        u.maxVitality += 1;
        healUnit(ctx, u.instanceId, 1);
      }
    }
  }

  // 2. Shrine control (evaluated for all Shrines before any blessing resolves).
  const controlled = SHRINES.filter((shrine) => getShrinePower(s, me, shrine) > getShrinePower(s, foe, shrine));
  const powers = new Map(SHRINES.map((sh) => [sh, [getShrinePower(s, me, sh), getShrinePower(s, foe, sh)] as const]));
  for (const shrine of controlled) {
    if (isOver(s)) return;
    const [power, enemyPower] = powers.get(shrine)!;
    ctx.events.push({ type: 'SHRINE_SCORED', player: me, shrine, power, enemyPower });
    gainRadiance(ctx, me, SHRINE_RADIANCE, 'shrine');
    if (isOver(s)) return;
    ctx.events.push({ type: 'SHRINE_BLESSING', player: me, shrine });
    applyShrineBlessing(ctx, me, shrine);
    triggerResonance(ctx, me, shrine);
  }
  if (controlled.length === SHRINES.length && !isOver(s)) {
    ctx.events.push({ type: 'TRIAD_CONVERGENCE', player: me });
    gainRadiance(ctx, me, TRIAD_BONUS + triadBonus(s, me), 'triad');
  }
  if (isOver(s)) return;

  // 3. Expire temporary buffs.
  clearTempBuffs(s);

  // 4. Victory check (radiance gains already end the game immediately).
  if (isOver(s)) return;

  // 5. Next player's turn.
  ctx.events.push({ type: 'TURN_ENDED', player: me });
  startTurn(ctx, foe);
}

/** Resonance: each of the player's units at a Shrine they control triggers (Vanguard first). */
function triggerResonance(ctx: EffectContext, player: PlayerIndex, shrine: ShrineId): void {
  const s = ctx.state;
  const ids = unitsAtShrine(s, player, shrine).map((u) => u.instanceId);
  for (const id of ids) {
    if (isOver(s)) return;
    const u = findUnit(s, id);
    if (!u || u.shrine !== shrine) continue;
    const fx = getCard(u.cardId).effects.resonance;
    if (!fx) continue;
    ctx.events.push({ type: 'RESONANCE_TRIGGERED', player, unitId: id, cardId: u.cardId, shrine });
    fx(ctx, { player, selfId: id, shrine, slot: u.slot });
  }
}

function applyShrineBlessing(ctx: EffectContext, player: PlayerIndex, shrine: ShrineId): void {
  const s = ctx.state;
  if (shrine === 'verdant') {
    for (const u of unitsAtShrine(s, player, 'verdant')) healUnit(ctx, u.instanceId, 1);
  } else if (shrine === 'crown') {
    s.players[player].surgeLoom += 1;
    ctx.events.push({ type: 'SURGE_GAINED', player, amount: 1 });
  } else {
    const foe = s.players[opponentOf(player)].board;
    const target = foe.crown.vanguard ?? foe.crown.sanctum ?? foe.cinder.vanguard ?? foe.cinder.sanctum;
    if (target) dealDamage(ctx, target.instanceId, 1 + scorchBonus(s, player));
  }
}
