// Cinderloom — first-match guidance. A small, pure rule table: given what the
// player is looking at right now, pick at most one contextual tip. Tips are
// learned (never shown again) once dismissed or once the player has clearly
// done the thing the tip explains. Framework-free so it can be unit tested.
import { OPENING_HAND, openingHandBonus, type MatchModifiers, type PlayerIndex } from '../../engine';

/** The engine always lets seat 0 act first; that seat skips its turn-1 draw. */
const FIRST_SEAT: PlayerIndex = 0;

/**
 * Cards a seat holds when its first turn begins: the opening hand (plus any
 * Trial/Ascendant bonus) and, for the seat going second, its first draw.
 */
export function firstTurnHandSize(seat: PlayerIndex, modifiers?: MatchModifiers): number {
  return OPENING_HAND[seat] + openingHandBonus(modifiers, seat) + (seat === FIRST_SEAT ? 0 : 1);
}

/** Mulligan-overlay tip line describing how a seat's first turn starts. */
export function openingHandTipLead(seat: PlayerIndex, modifiers?: MatchModifiers): string {
  const n = firstTurnHandSize(seat, modifiers);
  return seat === FIRST_SEAT ? `You go first: you start Turn 1 with ${n} cards (no draw) and 1 Loom.` : `You go second: you draw on your first turn, so you start it with ${n} cards and 1 Loom.`;
}

export type CoachTipId = 'goal' | 'kindle' | 'deploy' | 'attune' | 'ready' | 'aiTurn' | 'score';

export interface CoachTip {
  id: CoachTipId;
  title: string;
  text: string;
}

/** Everything the rule table needs, already derived by the Battlefield. */
export interface CoachContext {
  myTurn: boolean;
  turnNumber: number;
  radianceToWin: number;
  /** A hand card is selected: is it a unit, and is its Attunement unmet? */
  selectedHand: { isUnit: boolean; attunementUnmet: boolean; orderName: string; playable: boolean } | null;
  /** A board unit of ours is selected. */
  unitSelected: boolean;
  hasKindledThisTurn: boolean;
  kindledEver: boolean;
  anyPlayable: boolean;
  readyUnits: number;
  unitsOnBoard: number;
  /** Radiance the active player would score by ending the turn now. */
  projectedRadiance: number;
  wardenName: string;
}

/** Ordered by priority: contextual tips (about what is selected) win. */
export function pickCoachTip(ctx: CoachContext, seen: ReadonlySet<string>): CoachTip | null {
  const want = (id: CoachTipId): boolean => !seen.has(id);
  if (!ctx.myTurn) return null;

  const sel = ctx.selectedHand;
  if (sel && sel.attunementUnmet && want('attune')) {
    return {
      id: 'attune',
      title: 'Attunement',
      text: `The small pips under a card's cost are its Attunement requirement. Kindle ${sel.orderName} cards to raise your ${sel.orderName} Attunement and unlock it.`,
    };
  }
  if (sel && sel.isUnit && sel.playable && want('deploy')) {
    return {
      id: 'deploy',
      title: 'Vanguard or Sanctum?',
      text: 'A Vanguard (front row) can Strike the enemy across from it or Claim an undefended Shrine. A Sanctum unit (back row) is shielded and can Channel to empower its Vanguard. New units rest until your next turn unless they are Swift.',
    };
  }
  if (sel) return null;

  if (want('goal') && ctx.turnNumber <= 4) {
    return {
      id: 'goal',
      title: 'How to win',
      text: `First to ${ctx.radianceToWin} Radiance wins. When you end your turn, you score Radiance at every Shrine where your total Power is higher than ${ctx.wardenName}'s. The line between the armies shows what each Shrine would score right now.`,
    };
  }
  if (want('kindle') && !ctx.hasKindledThisTurn && !ctx.kindledEver && !ctx.anyPlayable) {
    return {
      id: 'kindle',
      title: 'Short on Loom?',
      text: 'Click a card you can’t afford and choose Kindle. The card is used up, but you get +1 max Loom (and 1 Loom right now), +1 Attunement in its Order, and its ember Kindle Echo. Once per turn.',
    };
  }
  if (want('ready') && ctx.readyUnits > 0 && !ctx.unitSelected) {
    return {
      id: 'ready',
      title: 'Your units are ready',
      text: 'Units with a green outline can act once this turn. Click one to see its options: Strike, Claim (instant Radiance when nothing guards the Shrine), Channel or March.',
    };
  }
  if (want('aiTurn') && ctx.turnNumber >= 3 && ctx.turnNumber <= 8) {
    return {
      id: 'aiTurn',
      title: 'What did the Warden do?',
      text: 'During the Warden’s turn, the bar above your hand narrates each move. The Battle Chronicle keeps the full log, and Enemy Reveal shows its last card. Use the speed button (top right) or Skip to set the pace.',
    };
  }
  if (want('score') && ctx.projectedRadiance > 0 && !ctx.anyPlayable && ctx.readyUnits === 0 && ctx.hasKindledThisTurn) {
    return {
      id: 'score',
      title: 'Ready to score',
      text: `Nothing left to do this turn. End Turn now to score +${ctx.projectedRadiance} Radiance — the End Turn button always shows what you’ll get.`,
    };
  }
  return null;
}

/** Tips the player has visibly mastered, so they are retired without a click. */
export function learnedCoachTips(ctx: CoachContext): CoachTipId[] {
  const out: CoachTipId[] = [];
  if (ctx.kindledEver) out.push('kindle');
  if (ctx.unitsOnBoard > 0) out.push('deploy');
  if (ctx.unitSelected) out.push('ready');
  if (ctx.turnNumber > 4) out.push('goal');
  if (ctx.turnNumber > 8) out.push('aiTurn');
  return out;
}
