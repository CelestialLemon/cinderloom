import { describe, expect, it } from 'vitest';
import { STARTER_DECKS, applyAction, evaluateState, getLegalActions, type GameAction, type GameState } from '../index';
import { BOT_KINDS, BOT_PASS_GAMES, buildBotSchedule, chooseBotAction, simulateMatch, summarizeBots, type BotKind } from '../sim';
import { give, place, sandbox } from './helpers';

const isListedLegal = (s: GameState, a: GameAction) => getLegalActions(s).some((l) => JSON.stringify(l) === JSON.stringify(a));

/** Run the active player's whole turn with a bot; returns the actions taken (end_turn last). */
function botTurn(s: GameState, bot: BotKind): { state: GameState; actions: GameAction[] } {
  const me = s.activePlayer;
  const actions: GameAction[] = [];
  for (let i = 0; i < 60 && s.phase === 'playing' && s.activePlayer === me; i++) {
    const a = chooseBotAction(s, bot);
    expect(isListedLegal(s, a)).toBe(true);
    actions.push(a);
    s = applyAction(s, a).state;
    if (a.type === 'end_turn') break;
  }
  return { state: s, actions };
}

describe('scripted bots', () => {
  it.each(BOT_KINDS)('%s plays full games against every other bot with only legal actions', (bot) => {
    let seed = 40;
    for (const other of BOT_KINDS) {
      const r = simulateMatch({
        category: 'bot-matrix',
        seed: seed++,
        sides: [
          { label: bot, deck: STARTER_DECKS[0]!.cards, tier: 'standard', bot },
          { label: other, deck: STARTER_DECKS[2]!.cards, tier: 'standard', bot: other },
        ],
        tags: {},
      });
      expect(r.crashed, r.error).toBe(false);
      expect(r.illegalActions).toBe(0);
      expect(r.aiCalls).toBe(0); // bots never call the search AI
    }
  });

  it('rush deploys into open Vanguards (enemy-free Shrines first) and Claims, never Strikes', () => {
    const s = sandbox();
    s.players[0].hasKindledThisTurn = true;
    s.players[0].currentLoom = 2;
    const blocker = place(s, 'unb-shardglass-golem', 1, 'verdant', 'vanguard');
    const ready = place(s, 'pyre-kilnspark-imp', 0, 'verdant', 'vanguard');
    place(s, 'pyre-kilnspark-imp', 0, 'cinder', 'vanguard');
    give(s, 0, 'pyre-kilnspark-imp');
    const { actions } = botTurn(s, 'rush');
    expect(actions[0]).toMatchObject({ type: 'play_unit', shrine: 'crown', slot: 'vanguard' });
    expect(actions.some((a) => a.type === 'strike')).toBe(false);
    expect(actions.filter((a) => a.type === 'claim').length).toBeGreaterThanOrEqual(2); // cinder + Swift imp at crown
    expect(actions.some((a) => a.type === 'claim' && a.unitId === ready.instanceId)).toBe(false); // blocked by the Golem
    expect(blocker).toBeTruthy();
  });

  it('wall stacks Sanctums first and its units never act', () => {
    const s = sandbox();
    s.players[0].hasKindledThisTurn = true;
    s.players[0].attunement = { pyrebound: 3, tideglass: 3, thornward: 3, gildspire: 3 };
    place(s, 'thorn-mossback-sentry', 0, 'crown', 'vanguard');
    place(s, 'pyre-kilnspark-imp', 1, 'crown', 'vanguard');
    give(s, 0, 'unb-shardglass-golem');
    const { actions } = botTurn(s, 'wall');
    expect(actions[0]).toMatchObject({ type: 'play_unit', slot: 'sanctum' });
    expect(actions.every((a) => a.type === 'play_unit' || a.type === 'end_turn')).toBe(true);
  });

  it('kindler Kindles its cheapest card first, then plays the most expensive one it can afford', () => {
    const s = sandbox();
    s.players[0].currentLoom = 3;
    s.players[0].maxLoom = 3;
    s.players[0].attunement = { pyrebound: 3, tideglass: 3, thornward: 3, gildspire: 3 };
    const cheap = give(s, 0, 'pyre-kilnspark-imp');
    const big = give(s, 0, 'unb-shardglass-golem');
    give(s, 0, 'thorn-mossback-sentry');
    const { actions } = botTurn(s, 'kindler');
    expect(actions[0]).toEqual({ type: 'kindle', cardInstanceId: cheap });
    expect(actions[1]).toMatchObject({ type: 'play_unit', cardInstanceId: big });
  });

  it('bot schedule covers every tier × bot pairing from both seats', () => {
    const specs = buildBotSchedule(1, 1);
    expect(specs.length).toBe(5 * BOT_KINDS.length * 25 * 2);
    expect(specs.length).toBe(BOT_PASS_GAMES);
    const keys = new Set(specs.map((s) => `${s.tags.tier}:${s.tags.bot}:${s.tags.aiSeat}`));
    expect(keys.size).toBe(5 * BOT_KINDS.length * 2);
    for (const s of specs) expect(s.sides[Number(s.tags.aiSeat)]!.bot).toBeUndefined();
  });

  it('every AI tier beats rush and blitz in a small deterministic sample', () => {
    const specs = buildBotSchedule(1, 2024).filter((s) => (s.tags.bot === 'rush' || s.tags.bot === 'blitz') && s.tags.aiDeck === s.tags.botDeck);
    const m = summarizeBots(specs.map((s) => simulateMatch(s)));
    expect(m.crashes).toBe(0);
    expect(m.illegalActions).toBe(0);
    for (const tier of ['standard', 'tactician', 'stalwart', 'zealot', 'master']) {
      for (const bot of ['rush', 'blitz']) {
        const c = m.cells[tier]![bot]!;
        expect(c.games).toBe(10);
        expect(c.wins / c.games, `${tier} vs ${bot}`).toBeGreaterThanOrEqual(0.75);
      }
    }
  }, 30_000);
});

describe('AI threat evaluation', () => {
  it('penalises leaving a front unit where the rival Vanguard can kill it next turn', () => {
    // Identical boards; only the dial differs. P2 moves next without a dial turn, so at
    // Zenith its 1-Power Vanguard Strikes for 2 and kills our 2-Vitality Vanguard.
    const at = (dial: 'dawn' | 'zenith') => {
      const s = sandbox();
      s.dial = dial;
      place(s, 'unb-shardglass-golem', 0, 'crown', 'vanguard', { power: 2, vitality: 2, maxVitality: 2 });
      place(s, 'unb-shardglass-golem', 1, 'crown', 'vanguard', { power: 1, vitality: 3, maxVitality: 3 });
      return s;
    };
    for (const tier of ['standard', 'tactician', 'stalwart', 'master'] as const) {
      expect(evaluateState(at('zenith'), 0, tier)).toBeLessThan(evaluateState(at('dawn'), 0, tier));
    }
  });

  it('values the rival\'s next-turn Claim more when that turn falls at Eclipse', () => {
    const at = (dial: 'dawn' | 'zenith') => {
      const s = sandbox();
      s.dial = dial;
      s.activePlayer = 1; // P1 (index 0) moves next: the dial turns at the start of that turn
      place(s, 'pyre-kilnspark-imp', 0, 'crown', 'vanguard');
      return evaluateState(s, 1, 'tactician');
    };
    // From Zenith the dial turns to Eclipse for P1's Claim, which is worth +1.
    expect(at('zenith')).toBeLessThan(at('dawn'));
  });
});
