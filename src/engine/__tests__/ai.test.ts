import { describe, expect, it } from 'vitest';
import {
  RADIANCE_TO_WIN,
  STARTER_DECKS,
  WARDENS,
  applyAction,
  chooseAiAction,
  chooseAiMulligan,
  createGame,
  evaluateState,
  getLegalActions,
  type GameAction,
  type GameState,
  type WardenTier,
} from '../index';
import { simulateMatch } from '../sim';
import { give, place, sandbox, unit } from './helpers';

const TIERS: WardenTier[] = ['standard', 'tactician', 'stalwart', 'master'];

const isListedLegal = (s: GameState, a: GameAction) => getLegalActions(s).some((l) => JSON.stringify(l) === JSON.stringify(a));

/** Let the AI play out the rest of the active player's turn (stops at turn end or game over). */
function playTurn(s: GameState, tier: WardenTier): GameState {
  const me = s.activePlayer;
  for (let i = 0; i < 60 && s.phase === 'playing' && s.activePlayer === me; i++) {
    const a = chooseAiAction(s, tier, 1);
    expect(isListedLegal(s, a)).toBe(true);
    s = applyAction(s, a).state;
    if (a.type === 'end_turn') break;
  }
  return s;
}

/** Sandbox with generous attunement; the active player (P1) has `loom` Loom. */
function arena(loom: number): GameState {
  const s = sandbox();
  s.dial = 'dawn';
  s.players[0].currentLoom = loom;
  s.players[0].maxLoom = loom;
  s.players[0].attunement = { pyrebound: 3, tideglass: 3, thornward: 3, gildspire: 3 };
  return s;
}

describe('AI mulligan', () => {
  it('keeps a cheap curve and swaps expensive drops', () => {
    const s = createGame({ seed: 3, decks: [STARTER_DECKS[0]!.cards, STARTER_DECKS[1]!.cards] });
    s.players[0].hand = [];
    const cheap = give(s, 0, 'pyre-kilnspark-imp');
    const cheap2 = give(s, 0, 'unb-relic-hound');
    const big = give(s, 0, 'pyre-ignatra-crucible-queen');
    for (const tier of TIERS) {
      const swap = chooseAiMulligan(s, 0, tier);
      expect(swap).toContain(big);
      expect(swap).not.toContain(cheap);
      expect(swap).not.toContain(cheap2);
    }
  });

  it('chooseAiAction returns a legal mulligan during the mulligan phase', () => {
    let s = createGame({ seed: 11, decks: [STARTER_DECKS[2]!.cards, STARTER_DECKS[3]!.cards] });
    for (const tier of ['master', 'standard'] as const) {
      const a = chooseAiAction(s, tier);
      expect(a.type).toBe('mulligan');
      expect(isListedLegal(s, a)).toBe(true);
      s = applyAction(s, a).state;
    }
    expect(s.phase).toBe('playing');
  });
});

describe('evaluateState', () => {
  it('scores wins and losses at the extremes and prefers more Radiance', () => {
    const s = arena(3);
    const base = evaluateState(s, 0, 'tactician');
    s.players[0].radiance = 6;
    expect(evaluateState(s, 0, 'tactician')).toBeGreaterThan(base);
    expect(evaluateState(s, 1, 'tactician')).toBeLessThan(-base);
    const won = structuredClone(s);
    won.winner = 0;
    expect(evaluateState(won, 0, 'master')).toBe(100000);
    expect(evaluateState(won, 1, 'master')).toBe(-100000);
  });

  it('values board presence and penalises frozen units', () => {
    const s = arena(3);
    const before = evaluateState(s, 0, 'stalwart');
    const u = place(s, 'thorn-cairnstone-golem', 0, 'verdant', 'sanctum');
    const withUnit = evaluateState(s, 0, 'stalwart');
    expect(withUnit).toBeGreaterThan(before);
    u.frozen = 1;
    expect(evaluateState(s, 0, 'tactician')).toBeLessThan(withUnit + 1000);
    const frozenScore = evaluateState(s, 0, 'tactician');
    u.frozen = 0;
    expect(evaluateState(s, 0, 'tactician')).toBeGreaterThan(frozenScore);
  });

  it('applies tier personalities', () => {
    const s = arena(3);
    place(s, 'thorn-maelith-heart-of-thicket', 0, 'verdant', 'sanctum'); // Armor-heavy
    expect(evaluateState(s, 0, 'stalwart')).toBeGreaterThan(evaluateState(s, 0, 'standard'));
  });
});

describe('chooseAiAction', () => {
  it.each(TIERS.map((t) => [t] as const))('%s always returns an action from getLegalActions', (tier) => {
    for (const seed of [1, 2, 3]) {
      let s = createGame({ seed, decks: [STARTER_DECKS[seed % 4]!.cards, WARDENS[seed % 4]!.deck] });
      s = applyAction(s, { type: 'mulligan', playerIndex: 0, cardInstanceIds: [] }).state;
      s = applyAction(s, { type: 'mulligan', playerIndex: 1, cardInstanceIds: [] }).state;
      for (let i = 0; i < 80 && s.phase === 'playing'; i++) {
        const a = chooseAiAction(s, tier, seed);
        expect(isListedLegal(s, a)).toBe(true);
        s = applyAction(s, a).state;
      }
    }
  });

  it('throws when the game is over', () => {
    const s = arena(1);
    s.winner = 0;
    s.phase = 'gameover';
    expect(() => chooseAiAction(s, 'master')).toThrow();
  });

  it.each(TIERS.map((t) => [t] as const))('%s takes an immediate lethal Claim', (tier) => {
    const s = arena(1);
    s.players[0].radiance = RADIANCE_TO_WIN - 1;
    place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    place(s, 'thorn-cairnstone-golem', 1, 'verdant', 'vanguard');
    const a = chooseAiAction(s, tier, 5);
    expect(a.type).toBe('claim');
    expect(applyAction(s, a).state.winner).toBe(0);
  });

  it.each(['tactician', 'master'] as const)('%s finds Ebbing Pull → Claim for lethal', (tier) => {
    const s = arena(1);
    s.players[0].radiance = RADIANCE_TO_WIN - 1;
    place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    place(s, 'unb-riftstone-colossus', 1, 'crown', 'vanguard'); // blocks the Claim until displaced
    for (const sh of ['verdant', 'cinder'] as const) place(s, 'unb-riftstone-colossus', 1, sh, 'sanctum');
    give(s, 0, 'tide-ebbing-pull');
    const end = playTurn(s, tier);
    expect(end.winner).toBe(0);
  });

  it.each(['tactician', 'master'] as const)('%s turns the Dial to Eclipse before a lethal Claim', (tier) => {
    const s = arena(3);
    s.dial = 'zenith';
    s.players[0].radiance = RADIANCE_TO_WIN - 2;
    place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    for (const sh of ['verdant', 'crown', 'cinder'] as const) place(s, 'unb-riftstone-colossus', 1, sh, 'sanctum');
    give(s, 0, 'unb-hourglass-drifter');
    const first = chooseAiAction(s, tier, 1);
    expect(first.type).toBe('play_unit'); // Hourglass Drifter first: Claim at Eclipse is worth 2 here, not 1
    const end = playTurn(s, tier);
    expect(end.winner).toBe(0);
  });

  it.each(['tactician', 'stalwart', 'master'] as const)('%s Kindles to unlock a card it could not otherwise play', (tier) => {
    const s = arena(2);
    s.players[0].attunement = { pyrebound: 0, tideglass: 0, thornward: 0, gildspire: 0 };
    const l1 = give(s, 0, 'gild-gilded-lancer');
    const l2 = give(s, 0, 'gild-gilded-lancer');
    const first = chooseAiAction(s, tier, 1);
    expect(first.type).toBe('kindle');
    const end = playTurn(s, tier);
    expect([l1, l2].filter((id) => unit(end, id)).length).toBe(1);
  });

  it.each(['tactician', 'stalwart', 'master'] as const)('%s buffs a Quickblade unit before Striking for a clean kill', (tier) => {
    const s = arena(2);
    const hound = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard'); // 3/2 Quickblade
    const golem = place(s, 'unb-shardglass-golem', 1, 'crown', 'vanguard'); // 4/4
    give(s, 0, 'pyre-zenith-brand'); // +2 Power at Dawn
    const after = playTurn(s, tier);
    expect(unit(after, golem.instanceId)).toBeNull();
    expect(unit(after, hound.instanceId)).not.toBeNull();
  });

  it('master beats standard more often than not with identical decks, quickly', () => {
    let masterWins = 0;
    let games = 0;
    let calls = 0;
    let ms = 0;
    for (let i = 0; i < 8; i++) {
      const deck = STARTER_DECKS[i % 4]!.cards;
      const masterSeat = (i % 2) as 0 | 1;
      const sides = masterSeat === 0
        ? ([{ label: 'M', deck, tier: 'master' }, { label: 'S', deck, tier: 'standard' }] as const)
        : ([{ label: 'S', deck, tier: 'standard' }, { label: 'M', deck, tier: 'master' }] as const);
      const r = simulateMatch({ category: 'skill-gap', seed: 500 + i, sides: [{ ...sides[0] }, { ...sides[1] }], tags: {} });
      expect(r.crashed, r.error).toBe(false);
      expect(r.illegalActions).toBe(0);
      expect(r.timedOut).toBe(false);
      expect(r.winner).not.toBeNull();
      games++;
      if (r.winner === masterSeat) masterWins++;
      calls += r.aiCalls;
      ms += r.aiTimeMs;
    }
    expect(masterWins / games).toBeGreaterThanOrEqual(0.5);
    expect(ms / calls).toBeLessThan(40);
  });

  it('smoke: every tier pairing completes full matches without crashes or timeouts', () => {
    let seed = 900;
    for (const a of TIERS) {
      for (const b of TIERS) {
        const r = simulateMatch({
          category: 'mirror',
          seed: seed++,
          sides: [
            { label: a, deck: WARDENS[TIERS.indexOf(a)]!.deck, tier: a },
            { label: b, deck: STARTER_DECKS[TIERS.indexOf(b)]!.cards, tier: b },
          ],
          tags: {},
        });
        expect(r.crashed, r.error).toBe(false);
        expect(r.timedOut).toBe(false);
        expect(r.illegalActions).toBe(0);
        expect(r.winner).not.toBeNull();
        expect(r.aiTimeMs / r.aiCalls).toBeLessThan(40);
      }
    }
  });
});
