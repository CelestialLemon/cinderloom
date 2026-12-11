import { describe, expect, it } from 'vitest';
import { learnedCoachTips, pickCoachTip, type CoachContext } from '../coach';

const base: CoachContext = {
  myTurn: true,
  turnNumber: 1,
  radianceToWin: 20,
  selectedHand: null,
  unitSelected: false,
  hasKindledThisTurn: false,
  kindledEver: false,
  anyPlayable: false,
  readyUnits: 0,
  unitsOnBoard: 0,
  projectedRadiance: 0,
  wardenName: 'Vaelen',
};

describe('pickCoachTip', () => {
  it('opens with the win condition, quoting the live Radiance target', () => {
    const tip = pickCoachTip(base, new Set());
    expect(tip?.id).toBe('goal');
    expect(tip?.text).toContain('20 Radiance');
  });

  it('shows nothing during the Warden turn', () => {
    expect(pickCoachTip({ ...base, myTurn: false }, new Set())).toBeNull();
  });

  it('suggests Kindling once the goal is learned and nothing is affordable', () => {
    expect(pickCoachTip(base, new Set(['goal']))?.id).toBe('kindle');
    expect(pickCoachTip({ ...base, anyPlayable: true }, new Set(['goal']))?.id).not.toBe('kindle');
  });

  it('prefers contextual tips about the selected card', () => {
    const unmet = { isUnit: true, attunementUnmet: true, orderName: 'Pyrebound', playable: false };
    expect(pickCoachTip({ ...base, selectedHand: unmet }, new Set())?.id).toBe('attune');
    const unit = { isUnit: true, attunementUnmet: false, orderName: 'Pyrebound', playable: true };
    expect(pickCoachTip({ ...base, selectedHand: unit }, new Set())?.id).toBe('deploy');
    // A selected card with no matching tip hides the generic ones.
    expect(pickCoachTip({ ...base, selectedHand: unit }, new Set(['deploy']))).toBeNull();
  });

  it('never repeats a tip that was seen', () => {
    const all = new Set(['goal', 'kindle', 'deploy', 'attune', 'ready', 'aiTurn', 'score']);
    expect(pickCoachTip({ ...base, readyUnits: 2, turnNumber: 5, projectedRadiance: 3, hasKindledThisTurn: true }, all)).toBeNull();
  });

  it('points at End Turn when only scoring is left', () => {
    const ctx = { ...base, turnNumber: 9, hasKindledThisTurn: true, kindledEver: true, projectedRadiance: 2 };
    expect(pickCoachTip(ctx, new Set(['goal']))?.text).toContain('+2 Radiance');
  });
});

describe('learnedCoachTips', () => {
  it('retires tips the player has acted on', () => {
    expect(learnedCoachTips(base)).toEqual([]);
    expect(learnedCoachTips({ ...base, kindledEver: true, unitsOnBoard: 1, unitSelected: true, turnNumber: 9 })).toEqual(
      expect.arrayContaining(['kindle', 'deploy', 'ready', 'goal', 'aiTurn']),
    );
  });
});

describe('openingHandTipLead', () => {
  it('quotes engine hand sizes for both seats (the second seat draws on its first turn)', async () => {
    const { OPENING_HAND } = await import('../../../engine');
    const { firstTurnHandSize, openingHandTipLead } = await import('../coach');
    expect(firstTurnHandSize(0)).toBe(OPENING_HAND[0]);
    expect(firstTurnHandSize(1)).toBe(OPENING_HAND[1] + 1);
    expect(openingHandTipLead(0)).toContain(`Turn 1 with ${OPENING_HAND[0]} cards`);
    expect(openingHandTipLead(1)).toContain(`${OPENING_HAND[1] + 1} cards`);
    expect(firstTurnHandSize(0, { seats: [{ openingHandBonus: 1 }, {}] })).toBe(OPENING_HAND[0] + 1);
  });
});
