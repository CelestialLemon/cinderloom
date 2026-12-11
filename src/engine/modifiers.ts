// Cinderloom — optional match modifiers (Sanctum Trial relics, the Ascendant
// bout, Gilded cards). Everything here is a no-op when `state.modifiers` is
// absent, so normal matches are untouched. `rules.ts` calls these small hooks
// at match setup, on deploy, on Kindle, on Triad Convergence and on Scorch.

import { drawCards, grantKeyword } from './effects';
import {
  MAX_LOOM_CAP,
  type AttunedOrder,
  type CardDef,
  type EffectContext,
  type GameState,
  type MatchModifiers,
  type PlayerIndex,
  type SeatModifiers,
  type UnitState,
} from './types';

/** Deck-list suffix marking a Gilded copy, e.g. `pyre-kilnspark-imp+`. Normal decks never use it. */
export const GILDED_SUFFIX = '+';

export interface DeckEntry {
  cardId: string;
  gilded: boolean;
}

export function parseDeckEntry(entry: string): DeckEntry {
  return entry.endsWith(GILDED_SUFFIX) ? { cardId: entry.slice(0, -GILDED_SUFFIX.length), gilded: true } : { cardId: entry, gilded: false };
}

export function gildEntry(cardId: string): string {
  return `${parseDeckEntry(cardId).cardId}${GILDED_SUFFIX}`;
}

/** The card as a Gilded copy reads: units +1 Power, spells cost 1 less (min 0). */
export function gildedCardDef(def: CardDef): CardDef {
  if (def.type === 'unit') return { ...def, power: (def.power ?? 0) + 1 };
  return { ...def, cost: Math.max(0, def.cost - 1) };
}

export const GILDED_RULE_TEXT = 'Gilded: units gain +1 Power, spells cost 1 less.';

export function isGildedInstance(state: GameState, instanceId: string | undefined): boolean {
  return !!instanceId && !!state.modifiers?.gilded?.includes(instanceId);
}

function seat(state: GameState, player: PlayerIndex): SeatModifiers | undefined {
  return state.modifiers?.seats[player];
}

/** Cards each seat draws for its opening hand, including bonuses. */
export function openingHandBonus(mods: MatchModifiers | undefined, player: PlayerIndex): number {
  return Math.max(0, mods?.seats[player]?.openingHandBonus ?? 0);
}

/** Apply setup modifiers to a freshly created state (before opening hands are dealt). */
export function applySetupModifiers(state: GameState, mods: MatchModifiers): void {
  state.modifiers = { ...mods, seats: [{ ...mods.seats[0] }, { ...mods.seats[1] }], gilded: [...(mods.gilded ?? [])] };
  if (mods.startDial) state.dial = mods.startDial;
  for (const p of [0, 1] as const) {
    const m = mods.seats[p];
    const player = state.players[p];
    player.deployCount = 0;
    player.kindleCount = 0;
    if (m.bonusMaxLoom) {
      player.maxLoom = Math.min(MAX_LOOM_CAP, player.maxLoom + m.bonusMaxLoom);
      player.currentLoom = player.maxLoom;
    }
    if (m.startRadiance) player.radiance += m.startRadiance;
    if (m.startAttunement) {
      for (const [order, n] of Object.entries(m.startAttunement) as Array<[AttunedOrder, number]>) player.attunement[order] += n;
    }
  }
}

/** Unit deploy hook: Gilded power, first-unit Aegis, Crown Spire armor. */
export function onUnitDeployed(ctx: EffectContext, unit: UnitState): void {
  const s = ctx.state;
  if (!s.modifiers) return;
  if (isGildedInstance(s, unit.instanceId)) unit.power += 1;
  const p = s.players[unit.owner];
  const m = seat(s, unit.owner);
  const first = (p.deployCount ?? 0) === 0;
  p.deployCount = (p.deployCount ?? 0) + 1;
  if (!m) return;
  if (m.crownVanguardArmor && unit.shrine === 'crown' && unit.slot === 'vanguard') {
    unit.armor += m.crownVanguardArmor;
    ctx.events.push({ type: 'UNIT_BUFFED', unitId: unit.instanceId, power: 0, vitality: 0, armor: m.crownVanguardArmor, temporary: false });
  }
  if (m.firstUnitAegis && first) grantKeyword(ctx, unit.instanceId, 'aegis');
}

/** Kindle hook: draw on the first Kindle of the match. */
export function onKindled(ctx: EffectContext, player: PlayerIndex): void {
  const s = ctx.state;
  if (!s.modifiers) return;
  const p = s.players[player];
  const first = (p.kindleCount ?? 0) === 0;
  p.kindleCount = (p.kindleCount ?? 0) + 1;
  const draw = seat(s, player)?.firstKindleDraw ?? 0;
  if (first && draw > 0) drawCards(ctx, player, draw);
}

export function triadBonus(state: GameState, player: PlayerIndex): number {
  return Math.max(0, seat(state, player)?.triadBonus ?? 0);
}

export function scorchBonus(state: GameState, player: PlayerIndex): number {
  return Math.max(0, seat(state, player)?.scorchBonus ?? 0);
}

/** Loom discount for a Gilded spell instance (0 for everything else). */
export function gildedCostDelta(state: GameState, def: CardDef, instanceId: string | undefined): number {
  return def.type === 'spell' && isGildedInstance(state, instanceId) ? 1 : 0;
}
