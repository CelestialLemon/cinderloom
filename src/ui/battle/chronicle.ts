// Cinderloom — pure translation of engine `GameEvent[]` batches into what the
// Battlefield shows: Battle Chronicle lines, transient callouts (damage pops,
// Radiance pops, Sundial banners), the Enemy Reveal toast and match stats.
// Framework-free so it can be unit tested in Node.
import {
  KEYWORD_LABELS,
} from '../../art';
import {
  SHRINE_NAMES,
  getCard,
  hasCard,
  type DialPhase,
  type GameEvent,
  type GameState,
  type PlayerIndex,
  type Position,
  type RadianceSource,
  type ShrineId,
  type SlotId,
  type SpellTarget,
} from '../../engine';

// ---------------------------------------------------------------- types

export type ChronicleTone = 'system' | 'player' | 'enemy' | 'combat' | 'radiance' | 'dial' | 'death' | 'victory';

export interface ChronicleEntry {
  id: number;
  turn: number;
  /** Acting player, or null for neutral/system lines. */
  player: PlayerIndex | null;
  text: string;
  tone: ChronicleTone;
}

export type UnitCalloutTone = 'damage' | 'blocked' | 'heal' | 'buff' | 'aegis' | 'freeze' | 'keyword' | 'death' | 'resist';

export type Callout =
  | {
      id: number;
      kind: 'unit';
      unitId: string;
      /** Where the unit stood when the callout fired (used for death popups on empty slots). */
      pos: { owner: PlayerIndex; shrine: ShrineId; slot: SlotId } | null;
      text: string;
      tone: UnitCalloutTone;
    }
  | { id: number; kind: 'radiance'; player: PlayerIndex; amount: number; source: RadianceSource }
  | { id: number; kind: 'dial'; to: DialPhase }
  | { id: number; kind: 'triad'; player: PlayerIndex }
  | { id: number; kind: 'shrine'; player: PlayerIndex; shrine: ShrineId };

export interface EnemyReveal {
  cardId: string;
  action: 'played' | 'kindled';
  turn: number;
  /** Monotonic id so the UI can re-trigger its entrance animation. */
  id: number;
}

export interface RadianceBreakdown {
  claims: number;
  shrines: number;
  triad: number;
  /** Card abilities plus opponent fatigue. */
  abilities: number;
}

export interface MatchStats {
  turns: number;
  radiance: [RadianceBreakdown, RadianceBreakdown];
  cardsKindled: [number, number];
  cardsPlayed: [number, number];
  /** Enemy units destroyed by each seat. */
  unitsSlain: [number, number];
  dialTurns: number;
}

export interface ChronicleBatch {
  entries: ChronicleEntry[];
  callouts: Callout[];
  reveal: EnemyReveal | null;
  nextId: number;
}

export interface DescribeOptions {
  /** Display names for seat 0 / seat 1 (seat 0 is shown as "You"). */
  names?: [string, string];
  /** Seat of the local human. Default 0. */
  perspective?: PlayerIndex;
}

// ---------------------------------------------------------------- helpers

export const DIAL_LABEL: Readonly<Record<DialPhase, string>> = { dawn: 'Dawn', zenith: 'Zenith', eclipse: 'Eclipse' };
const SLOT_LABEL: Readonly<Record<SlotId, string>> = { vanguard: 'Vanguard', sanctum: 'Sanctum' };

export const posLabel = (p: Position): string => `${SHRINE_NAMES[p.shrine]} ${SLOT_LABEL[p.slot]}`;

const emptyBreakdown = (): RadianceBreakdown => ({ claims: 0, shrines: 0, triad: 0, abilities: 0 });

export function emptyStats(): MatchStats {
  return {
    turns: 0,
    radiance: [emptyBreakdown(), emptyBreakdown()],
    cardsKindled: [0, 0],
    cardsPlayed: [0, 0],
    unitsSlain: [0, 0],
    dialTurns: 0,
  };
}

export const totalRadiance = (b: RadianceBreakdown): number => b.claims + b.shrines + b.triad + b.abilities;

/** Map every known instance id (board, hand, deck, piles) to its card id. */
export function indexInstances(...states: Array<GameState | null | undefined>): Map<string, string> {
  const map = new Map<string, string>();
  for (const s of states) {
    if (!s) continue;
    for (const p of s.players) {
      for (const pile of [p.deck, p.hand, p.discard, p.kindlePile]) for (const c of pile) map.set(c.instanceId, c.cardId);
      for (const shrine of Object.keys(p.board) as ShrineId[]) {
        for (const slot of ['vanguard', 'sanctum'] as const) {
          const u = p.board[shrine][slot];
          if (u) map.set(u.instanceId, u.cardId);
        }
      }
    }
  }
  return map;
}

function ownerIndex(...states: Array<GameState | null | undefined>): Map<string, { owner: PlayerIndex; shrine: ShrineId; slot: SlotId }> {
  const map = new Map<string, { owner: PlayerIndex; shrine: ShrineId; slot: SlotId }>();
  for (const s of states) {
    if (!s) continue;
    for (const p of s.players) {
      for (const shrine of Object.keys(p.board) as ShrineId[]) {
        for (const slot of ['vanguard', 'sanctum'] as const) {
          const u = p.board[shrine][slot];
          if (u && !map.has(u.instanceId)) map.set(u.instanceId, { owner: u.owner, shrine, slot });
        }
      }
    }
  }
  return map;
}

const cardName = (cardId: string | undefined): string => (cardId && hasCard(cardId) ? getCard(cardId).name : 'a unit');

// ---------------------------------------------------------------- stats

/** Pure: returns a new MatchStats with the batch folded in. */
export function accumulateStats(stats: MatchStats, events: readonly GameEvent[]): MatchStats {
  const next: MatchStats = {
    turns: stats.turns,
    radiance: [{ ...stats.radiance[0] }, { ...stats.radiance[1] }],
    cardsKindled: [...stats.cardsKindled] as [number, number],
    cardsPlayed: [...stats.cardsPlayed] as [number, number],
    unitsSlain: [...stats.unitsSlain] as [number, number],
    dialTurns: stats.dialTurns,
  };
  for (const e of events) {
    switch (e.type) {
      case 'TURN_STARTED':
        next.turns = Math.max(next.turns, e.turnNumber);
        break;
      case 'RADIANCE_GAINED': {
        const b = next.radiance[e.player];
        if (e.source === 'claim') b.claims += e.amount;
        else if (e.source === 'shrine') b.shrines += e.amount;
        else if (e.source === 'triad') b.triad += e.amount;
        else b.abilities += e.amount;
        break;
      }
      case 'CARD_KINDLED':
        next.cardsKindled[e.player] += 1;
        break;
      case 'UNIT_DEPLOYED':
      case 'SPELL_CAST':
        next.cardsPlayed[e.player] += 1;
        break;
      case 'UNIT_DIED':
        next.unitsSlain[e.owner === 0 ? 1 : 0] += 1;
        break;
      case 'DIAL_TURNED':
        next.dialTurns += 1;
        break;
      default:
        break;
    }
  }
  return next;
}

// ---------------------------------------------------------------- translation

/**
 * Translate one action's event batch. `before` is the state the action was
 * applied to, `after` the resulting state; both are only read to resolve
 * unit names and positions.
 */
export function describeEvents(
  events: readonly GameEvent[],
  before: GameState | null,
  after: GameState | null,
  startId: number,
  opts: DescribeOptions = {},
): ChronicleBatch {
  const me = opts.perspective ?? 0;
  const names = opts.names ?? ['You', 'Warden'];
  const who = (p: PlayerIndex): string => (p === me ? 'You' : names[p]);
  const whose = (p: PlayerIndex): string => (p === me ? 'your' : `${names[p]}'s`);
  const cards = indexInstances(before, after);
  const positions = ownerIndex(before, after);
  for (const e of events) {
    if (e.type === 'UNIT_DEPLOYED') {
      cards.set(e.unitId, e.cardId);
      positions.set(e.unitId, { owner: e.player, shrine: e.shrine, slot: e.slot });
    } else if (e.type === 'UNIT_DIED') cards.set(e.unitId, e.cardId);
  }
  const unitName = (id: string): string => cardName(cards.get(id));

  let id = startId;
  let turn = before?.turnNumber ?? 0;
  let actor: PlayerIndex | null = before && before.phase === 'playing' ? before.activePlayer : null;
  const entries: ChronicleEntry[] = [];
  const callouts: Callout[] = [];
  let reveal: EnemyReveal | null = null;
  /** True while resolving damage that a Strike/Volley line already summarised. */
  let combat = false;

  const push = (text: string, tone: ChronicleTone, player: PlayerIndex | null = actor) => {
    entries.push({ id: id++, turn, player, text, tone });
  };
  const toneFor = (p: PlayerIndex | null): ChronicleTone => (p === null ? 'system' : p === me ? 'player' : 'enemy');
  const unitCallout = (unitId: string, text: string, tone: UnitCalloutTone, pos?: { owner: PlayerIndex; shrine: ShrineId; slot: SlotId }) => {
    callouts.push({ id: id++, kind: 'unit', unitId, pos: pos ?? positions.get(unitId) ?? null, text, tone });
  };
  const targetLabel = (t?: SpellTarget): string => {
    if (!t) return '';
    return t.kind === 'unit' ? ` → ${unitName(t.unitId)}` : ` → ${SHRINE_NAMES[t.shrine]}`;
  };

  for (const e of events) {
    const combatEvent = e.type === 'UNIT_DAMAGED' || e.type === 'AEGIS_BROKEN' || e.type === 'UNIT_DIED' || e.type === 'TETHER_GUARDED';
    if (!combatEvent) combat = false;
    switch (e.type) {
      case 'MULLIGAN':
        push(e.count === 0 ? `${who(e.player)} ${e.player === me ? 'keep' : 'keeps'} the opening hand` : `${who(e.player)} ${e.player === me ? 'redraw' : 'redraws'} ${e.count} card${e.count === 1 ? '' : 's'}`, 'system', e.player);
        break;
      case 'TURN_STARTED':
        turn = e.turnNumber;
        actor = e.player;
        push(`Turn ${e.turnNumber} · ${e.player === me ? 'Your turn' : `${names[e.player]}'s turn`} (${DIAL_LABEL[e.dial]})`, 'system', e.player);
        break;
      case 'CARD_KINDLED':
        push(`${who(e.player)} ${e.player === me ? 'Kindle' : 'Kindles'} ${cardName(e.cardId)} (+1 Loom, Echo)`, toneFor(e.player), e.player);
        if (e.player !== me) reveal = { cardId: e.cardId, action: 'kindled', turn, id: id++ };
        break;
      case 'UNIT_DEPLOYED':
        push(`${who(e.player)} ${e.player === me ? 'deploy' : 'deploys'} ${cardName(e.cardId)} to ${posLabel(e)}`, toneFor(e.player), e.player);
        if (e.player !== me) reveal = { cardId: e.cardId, action: 'played', turn, id: id++ };
        break;
      case 'SPELL_CAST':
        push(`${who(e.player)} ${e.player === me ? 'cast' : 'casts'} ${cardName(e.cardId)}${targetLabel(e.target)}`, toneFor(e.player), e.player);
        if (e.player !== me) reveal = { cardId: e.cardId, action: 'played', turn, id: id++ };
        break;
      case 'COMBAT_STRIKE':
        push(
          `${unitName(e.attackerId)} strikes ${unitName(e.defenderId)} (${e.attackerDamage} ⇄ ${e.defenderDamage})${e.quickblade ? ' · Quickblade' : ''}`,
          'combat',
        );
        combat = true;
        break;
      case 'VOLLEY_FIRED':
        push(`${unitName(e.unitId)} volleys ${unitName(e.targetId)} for ${e.damage}`, 'combat');
        combat = true;
        break;
      case 'UNIT_DAMAGED':
        if (e.amount > 0) {
          unitCallout(e.unitId, `-${e.amount}`, 'damage');
          if (!combat) push(`${unitName(e.unitId)} takes ${e.amount} damage`, 'combat');
        } else if (e.prevented > 0) {
          // An Aegis break already emitted its own callout just before this.
          const prev = callouts[callouts.length - 1];
          const aegisJustBroke = prev && prev.kind === 'unit' && prev.unitId === e.unitId && prev.tone === 'aegis';
          if (!aegisJustBroke) unitCallout(e.unitId, 'Blocked', 'blocked');
        }
        break;
      case 'TETHER_GUARDED':
        unitCallout(e.tetherId, 'TETHER', 'keyword');
        push(`${unitName(e.tetherId)} takes the blow for ${unitName(e.vanguardId)} (Tether, ${e.amount})`, 'combat');
        break;
      case 'RESONANCE_TRIGGERED':
        unitCallout(e.unitId, 'RESONANCE', 'keyword');
        push(`${whose(e.player)[0]!.toUpperCase()}${whose(e.player).slice(1)} ${cardName(e.cardId)} resonates at ${SHRINE_NAMES[e.shrine]}`, 'dial', e.player);
        break;
      case 'AEGIS_BROKEN':
        unitCallout(e.unitId, 'AEGIS!', 'aegis');
        push(`${unitName(e.unitId)}'s Aegis shatters`, 'combat');
        break;
      case 'UNIT_DIED':
        unitCallout(e.unitId, 'Slain', 'death', { owner: e.owner, shrine: e.shrine, slot: e.slot });
        push(`${whose(e.owner)[0]!.toUpperCase()}${whose(e.owner).slice(1)} ${cardName(e.cardId)} is slain`, 'death', e.owner);
        break;
      case 'UNIT_HEALED':
        unitCallout(e.unitId, `+${e.amount}`, 'heal');
        push(`${unitName(e.unitId)} heals ${e.amount}`, 'system');
        break;
      case 'UNIT_BUFFED': {
        const parts: string[] = [];
        if (e.power || e.vitality) parts.push(`${e.power >= 0 ? '+' : ''}${e.power}/${e.vitality >= 0 ? '+' : ''}${e.vitality}`);
        if (e.armor) parts.push(`+${e.armor} Armor`);
        const label = parts.join(' ') || 'Empowered';
        unitCallout(e.unitId, label, 'buff');
        push(`${unitName(e.unitId)} gains ${label}${e.temporary ? ' this turn' : ''}`, 'system');
        break;
      }
      case 'KEYWORD_GAINED':
        unitCallout(e.unitId, KEYWORD_LABELS[e.keyword], 'keyword');
        push(`${unitName(e.unitId)} gains ${KEYWORD_LABELS[e.keyword]}`, 'system');
        break;
      case 'UNIT_FROZEN':
        unitCallout(e.unitId, 'FROZEN', 'freeze');
        push(`${unitName(e.unitId)} is Frozen`, 'combat');
        break;
      case 'EFFECT_RESISTED':
        unitCallout(e.unitId, 'Stalwart', 'resist');
        push(`${unitName(e.unitId)} resists (Stalwart)`, 'system');
        break;
      case 'UNIT_MARCHED':
        push(`${unitName(e.unitId)} marches to ${posLabel(e.to)}`, toneFor(actor));
        break;
      case 'UNIT_DISPLACED':
        push(e.to === 'hand' ? `${unitName(e.unitId)} is returned to hand` : `${unitName(e.unitId)} is pushed to ${posLabel(e.to)}`, 'combat');
        break;
      case 'UNIT_CHANNELED':
        push(`${unitName(e.unitId)} Channels`, toneFor(actor));
        break;
      case 'SHRINE_CLAIMED':
        push(`${unitName(e.unitId)} claims ${SHRINE_NAMES[e.shrine]} (+${e.amount} Radiance)`, 'radiance', e.player);
        break;
      case 'DIAL_TURNED':
        callouts.push({ id: id++, kind: 'dial', to: e.to });
        push(`The Sundial turns to ${DIAL_LABEL[e.to]}`, 'dial', null);
        break;
      case 'DAWN_BLESSING':
        push(`Dawn blesses ${e.unitIds.length} ${whose(e.player)} Sanctum unit${e.unitIds.length === 1 ? '' : 's'}`, 'dial', e.player);
        break;
      case 'SHRINE_SCORED':
        callouts.push({ id: id++, kind: 'shrine', player: e.player, shrine: e.shrine });
        push(`${who(e.player)} ${e.player === me ? 'hold' : 'holds'} ${SHRINE_NAMES[e.shrine]} (${e.power} vs ${e.enemyPower})`, 'radiance', e.player);
        break;
      case 'TRIAD_CONVERGENCE':
        callouts.push({ id: id++, kind: 'triad', player: e.player });
        push(`Triad Convergence! ${who(e.player)} ${e.player === me ? 'hold' : 'holds'} all three Shrines`, 'radiance', e.player);
        break;
      case 'RADIANCE_GAINED':
        callouts.push({ id: id++, kind: 'radiance', player: e.player, amount: e.amount, source: e.source });
        if (e.source === 'ability') push(`${who(e.player)} ${e.player === me ? 'gain' : 'gains'} ${e.amount} Radiance`, 'radiance', e.player);
        else if (e.source === 'fatigue') push(`${who(e.player)} ${e.player === me ? 'gain' : 'gains'} ${e.amount} Radiance from Fatigue`, 'radiance', e.player);
        break;
      case 'FATIGUE_TRIGGERED':
        push(`${who(e.player)} ${e.player === me ? 'are' : 'is'} out of cards — Fatigue!`, 'death', e.player);
        break;
      case 'CARD_BURNED':
        push(`${cardName(e.cardId)} burns — ${whose(e.player)} hand is full`, 'death', e.player);
        break;
      case 'SURGE_GAINED':
        push(`${who(e.player)} ${e.player === me ? 'gain' : 'gains'} +${e.amount} Surge Loom`, toneFor(e.player), e.player);
        break;
      case 'LOOM_GAINED':
        push(`${who(e.player)} ${e.player === me ? 'gain' : 'gains'} +${e.amount} Loom`, toneFor(e.player), e.player);
        break;
      case 'GAME_OVER':
        push(e.winner === me ? 'Victory! The Shrines answer to you.' : `Defeat. ${names[e.winner]} claims the Shrines.`, 'victory', e.winner);
        break;
      default:
        break;
    }
  }
  return { entries, callouts, reveal, nextId: id };
}
