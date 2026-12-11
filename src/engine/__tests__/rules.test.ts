import { describe, expect, it } from 'vitest';
import {
  CLAIM_RADIANCE,
  IllegalActionError,
  OPENING_HAND,
  RADIANCE_TO_WIN,
  STARTER_DECKS,
  applyAction,
  createGame,
  getCardCost,
  getLegalActions,
  getValidTargets,
  isLegalAction,
  canPlayCard,
  listUnits,
  mulberry32,
  type GameState,
} from '../index';
import { act, give, passRound, place, sandbox, startedGame, types, unit } from './helpers';

const decks = (): [string[], string[]] => [STARTER_DECKS[0]!.cards, STARTER_DECKS[1]!.cards];

describe('rng', () => {
  it('mulberry32 is deterministic per seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const c = mulberry32(43);
    const seqA = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(seqA);
    expect([c(), c(), c()]).not.toEqual(seqA);
    for (const v of seqA) expect(v >= 0 && v < 1).toBe(true);
  });
});

describe('game creation & mulligan', () => {
  it('deals 5 cards to each player with no starting surgeLoom, in mulligan phase', () => {
    const s = createGame({ seed: 1, decks: decks() });
    expect(s.phase).toBe('mulligan');
    expect(OPENING_HAND).toEqual({ 0: 5, 1: 5 });
    for (const p of s.players) {
      expect(p.hand).toHaveLength(5);
      expect(p.deck).toHaveLength(19);
      expect(p.surgeLoom).toBe(0);
    }
    for (const p of s.players) {
      expect(p.maxLoom).toBe(1);
      expect(p.currentLoom).toBe(1);
    }
    expect(s.dial).toBe('dawn');
  });

  it('is deterministic for a seed and varies across seeds', () => {
    const a = createGame({ seed: 99, decks: decks() });
    const b = createGame({ seed: 99, decks: decks() });
    const c = createGame({ seed: 100, decks: decks() });
    expect(a).toEqual(b);
    expect(c.players[0].deck.map((x) => x.cardId)).not.toEqual(a.players[0].deck.map((x) => x.cardId));
  });

  it('throws on unknown card ids', () => {
    expect(() => createGame({ seed: 1, decks: [['bogus'], []] })).toThrow(/Unknown card/);
  });

  it('only allows mulligan actions during the mulligan phase', () => {
    const s = createGame({ seed: 1, decks: decks() });
    const legal = getLegalActions(s);
    expect(legal.length).toBeGreaterThan(0);
    expect(legal.every((a) => a.type === 'mulligan')).toBe(true);
    expect(() => applyAction(s, { type: 'end_turn' })).toThrow(IllegalActionError);
    expect(() => applyAction(s, { type: 'kindle', cardInstanceId: s.players[0].hand[0]!.instanceId })).toThrow(IllegalActionError);
  });

  it('replaces exactly the mulliganed cards, once per player', () => {
    const s = createGame({ seed: 5, decks: decks() });
    const toss = s.players[1].hand.slice(0, 3).map((c) => c.instanceId);
    const kept = s.players[1].hand.slice(3).map((c) => c.instanceId);
    const r = applyAction(s, { type: 'mulligan', playerIndex: 1, cardInstanceIds: toss });
    const p = r.state.players[1];
    expect(p.hand).toHaveLength(5);
    expect(p.deck).toHaveLength(19);
    for (const id of kept) expect(p.hand.some((c) => c.instanceId === id)).toBe(true);
    expect(p.surgeLoom).toBe(0);
    expect(r.state.phase).toBe('mulligan');
    expect(types(r.events).filter((t) => t === 'CARD_DRAWN')).toHaveLength(3);
    expect(() => applyAction(r.state, { type: 'mulligan', playerIndex: 1, cardInstanceIds: [] })).toThrow(/already/);
    expect(() => applyAction(r.state, { type: 'mulligan', playerIndex: 0, cardInstanceIds: ['nope'] })).toThrow(/not in hand/);
  });

  it('starts Turn 1 after both mulligans: P1 skips the first draw (5 cards, 1 Loom); P2 draws on its first turn (6 cards, 1 Loom)', () => {
    let s = createGame({ seed: 3, decks: decks() });
    s = applyAction(s, { type: 'mulligan', playerIndex: 1, cardInstanceIds: [] }).state;
    const r = applyAction(s, { type: 'mulligan', playerIndex: 0, cardInstanceIds: [] });
    s = r.state;
    expect(s.phase).toBe('playing');
    expect(types(r.events)).toContain('TURN_STARTED');
    expect(s.activePlayer).toBe(0);
    expect(s.turnNumber).toBe(1);
    expect(s.roundNumber).toBe(1);
    expect(s.players[0].hand).toHaveLength(5);
    expect(s.players[0].currentLoom).toBe(1);
    expect(s.players[1].surgeLoom).toBe(0);
    expect(s.players[1].hand).toHaveLength(5);

    const r2 = applyAction(s, { type: 'end_turn' });
    const p2 = r2.state.players[1];
    expect(r2.state.activePlayer).toBe(1);
    expect(p2.hand).toHaveLength(6);
    expect(p2.currentLoom).toBe(1);
    expect(p2.surgeLoom).toBe(0);
    expect(r2.state.dial).toBe('dawn');
  });
});

describe('purity', () => {
  it('applyAction never mutates the input state', () => {
    const s = startedGame();
    const snapshot = structuredClone(s);
    applyAction(s, { type: 'kindle', cardInstanceId: s.players[0].hand[0]!.instanceId });
    applyAction(s, { type: 'end_turn' });
    expect(s).toEqual(snapshot);
  });
});

describe('Loom & Kindling', () => {
  it('raises max Loom, grants +1 Loom now, adds attunement, and only once per turn', () => {
    const s = sandbox();
    s.players[0].maxLoom = 1;
    s.players[0].currentLoom = 1;
    const a = give(s, 0, 'pyre-kilnspark-imp');
    const b = give(s, 0, 'pyre-bellows-runner');
    const r = act(s, { type: 'kindle', cardInstanceId: a });
    const p = r.state.players[0];
    expect(p.maxLoom).toBe(2);
    expect(p.currentLoom).toBe(2);
    expect(p.attunement.pyrebound).toBe(1);
    expect(p.kindlePile.map((c) => c.instanceId)).toEqual([a]);
    expect(p.hand.map((c) => c.instanceId)).toEqual([b]);
    expect(p.hasKindledThisTurn).toBe(true);
    expect(types(r.events)).toEqual(expect.arrayContaining(['CARD_KINDLED', 'ATTUNEMENT_GAINED', 'KINDLE_ECHO']));
    expect(isLegalAction(r.state, { type: 'kindle', cardInstanceId: b })).toBe(false);
    // Resets next turn.
    const next = passRound(r.state).state;
    expect(next.players[0].hasKindledThisTurn).toBe(false);
    expect(next.players[0].currentLoom).toBe(2);
  });

  it('caps max Loom at 8 but still grants +1 immediate Loom', () => {
    const s = sandbox();
    s.players[0].maxLoom = 8;
    s.players[0].currentLoom = 3;
    const id = give(s, 0, 'thorn-mossback-sentry');
    const p = act(s, { type: 'kindle', cardInstanceId: id }).state.players[0];
    expect(p.maxLoom).toBe(8);
    expect(p.currentLoom).toBe(4);
  });

  it('Unbound cards give no attunement', () => {
    const s = sandbox();
    const id = give(s, 0, 'unb-prism-wisp');
    const r = act(s, { type: 'kindle', cardInstanceId: id });
    expect(r.state.players[0].attunement).toEqual({ pyrebound: 0, tideglass: 0, thornward: 0, gildspire: 0 });
    expect(types(r.events)).not.toContain('ATTUNEMENT_GAINED');
    expect(r.state.players[0].surgeLoom).toBe(1); // Prism Wisp echo
  });

  it('triggers the Kindle Echo', () => {
    const s = sandbox();
    const foe = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard'); // 2/4 armor 1
    const weak = place(s, 'unb-prism-wisp', 1, 'verdant', 'vanguard', { power: 0 });
    const id = give(s, 0, 'pyre-ignatra-crucible-queen'); // Echo: 1 damage to each enemy Vanguard
    const r = act(s, { type: 'kindle', cardInstanceId: id });
    expect(unit(r.state, foe.instanceId)!.vitality).toBe(4); // armor absorbs 1
    expect(unit(r.state, weak.instanceId)).toBeNull();
  });

  it('enforces Loom cost and attunement requirement for playing cards', () => {
    const s = sandbox();
    s.players[0].currentLoom = 2;
    const bolt = give(s, 0, 'pyre-flarecallers-bolt'); // cost 2, attunement 1
    place(s, 'unb-relic-hound', 1, 'crown', 'vanguard');
    expect(canPlayCard(s, bolt)).toBe(false);
    s.players[0].attunement.pyrebound = 1;
    expect(canPlayCard(s, bolt)).toBe(true);
    s.players[0].currentLoom = 1;
    expect(canPlayCard(s, bolt)).toBe(false);
  });

  it('Unbound attunement requirements check total attunement', () => {
    const s = sandbox();
    const key = give(s, 0, 'unb-dialwrights-key');
    expect(canPlayCard(s, key)).toBe(false);
    s.players[0].attunement.tideglass = 1;
    expect(canPlayCard(s, key)).toBe(true);
  });

  it('spends Loom when playing cards', () => {
    const s = sandbox();
    s.players[0].currentLoom = 3;
    const id = give(s, 0, 'unb-relic-hound');
    const r = act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'crown', slot: 'vanguard' });
    expect(r.state.players[0].currentLoom).toBe(1);
    expect(r.state.players[0].board.crown.vanguard?.cardId).toBe('unb-relic-hound');
    expect(() => act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'crown', slot: 'vanguard', targetId: 'x' })).toThrow(/target/);
  });
});

describe('turn flow', () => {
  it('draws at turn start, refreshes Loom with surge and readies units', () => {
    const s = sandbox();
    const u = place(s, 'unb-relic-hound', 1, 'verdant', 'sanctum', { actedThisTurn: true, summonedThisTurn: true });
    s.players[1].surgeLoom = 2;
    s.players[1].maxLoom = 3;
    const handBefore = s.players[1].hand.length;
    const r = act(s, { type: 'end_turn' });
    const p = r.state.players[1];
    expect(p.hand).toHaveLength(handBefore + 1);
    expect(p.currentLoom).toBe(5);
    expect(p.surgeLoom).toBe(0);
    const ready = unit(r.state, u.instanceId)!;
    expect(ready.actedThisTurn).toBe(false);
    expect(ready.summonedThisTurn).toBe(false);
    expect(r.events.at(-1)!.type).toBe('TURN_STARTED');
  });

  it('units cannot act the turn they are deployed unless Swift', () => {
    const s = sandbox();
    place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard');
    const hound = give(s, 0, 'unb-relic-hound');
    const wisp = give(s, 0, 'unb-prism-wisp');
    let r = act(s, { type: 'play_unit', cardInstanceId: hound, shrine: 'crown', slot: 'vanguard' });
    r = act(r.state, { type: 'play_unit', cardInstanceId: wisp, shrine: 'verdant', slot: 'vanguard' });
    expect(isLegalAction(r.state, { type: 'claim', unitId: hound })).toBe(false);
    expect(isLegalAction(r.state, { type: 'claim', unitId: wisp })).toBe(true);
  });

  it('a unit may only act once per turn', () => {
    const s = sandbox();
    const u = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    const r = act(s, { type: 'claim', unitId: u.instanceId });
    expect(isLegalAction(r.state, { type: 'claim', unitId: u.instanceId })).toBe(false);
    expect(isLegalAction(r.state, { type: 'march', unitId: u.instanceId, destShrine: 'crown', destSlot: 'sanctum' })).toBe(false);
  });

  it('requires a deploy target when one exists, and allows none when none exist', () => {
    const s = sandbox();
    const h = give(s, 0, 'pyre-ashbrand-hurler');
    expect(isLegalAction(s, { type: 'play_unit', cardInstanceId: h, shrine: 'crown', slot: 'vanguard' })).toBe(true);
    const foe = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard');
    expect(isLegalAction(s, { type: 'play_unit', cardInstanceId: h, shrine: 'crown', slot: 'vanguard' })).toBe(false);
    expect(isLegalAction(s, { type: 'play_unit', cardInstanceId: h, shrine: 'crown', slot: 'vanguard', targetId: foe.instanceId })).toBe(true);
    // Different shrine: no same-shrine target, so no target needed.
    expect(isLegalAction(s, { type: 'play_unit', cardInstanceId: h, shrine: 'verdant', slot: 'vanguard' })).toBe(true);
    expect(isLegalAction(s, { type: 'play_unit', cardInstanceId: h, shrine: 'verdant', slot: 'vanguard', targetId: foe.instanceId })).toBe(false);
  });

  it('rejects occupied slots and targeted spells without targets', () => {
    const s = sandbox();
    place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    const h = give(s, 0, 'unb-prism-wisp');
    expect(() => act(s, { type: 'play_unit', cardInstanceId: h, shrine: 'crown', slot: 'vanguard' })).toThrow(/occupied/);
    s.players[0].attunement.pyrebound = 3;
    const bolt = give(s, 0, 'pyre-flarecallers-bolt');
    expect(canPlayCard(s, bolt)).toBe(false); // no enemy units
    expect(() => act(s, { type: 'play_spell', cardInstanceId: bolt })).toThrow(/target/);
  });
});

describe('Sundial', () => {
  it('advances dawn → zenith → eclipse → dawn each new round and emits DIAL_TURNED', () => {
    let s = startedGame();
    expect(s.dial).toBe('dawn');
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = passRound(s);
      s = r.state;
      expect(types(r.events)).toContain('DIAL_TURNED');
      seen.push(s.dial);
    }
    expect(seen).toEqual(['zenith', 'eclipse', 'dawn']);
    expect(s.roundNumber).toBe(4);
    expect(s.turnNumber).toBe(7);
  });

  it('does not turn on the second player\'s turn start', () => {
    const r = act(startedGame(), { type: 'end_turn' });
    expect(types(r.events)).not.toContain('DIAL_TURNED');
  });

  it('triggers On Dial Turn abilities on both sides', () => {
    const s = sandbox();
    const colossus = place(s, 'thorn-thrumgarde-briar-colossus', 1, 'verdant', 'sanctum');
    const chronarch = place(s, 'tide-drowned-chronarch', 0, 'cinder', 'sanctum');
    const hand0 = s.players[0].hand.length;
    const r = passRound(s);
    const c = unit(r.state, colossus.instanceId)!;
    expect(c.power).toBe(4);
    expect(c.armor).toBe(2);
    // P0 drew 1 for turn start + 1 for Chronarch.
    expect(r.state.players[0].hand.length).toBe(hand0 + 2);
    expect(unit(r.state, chronarch.instanceId)).not.toBeNull();
  });

  it('Dawn: active player\'s Sanctum units gain +1 max Vitality and heal 1 at end of turn', () => {
    const s = sandbox();
    const back = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'sanctum', { vitality: 2 });
    const front = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'vanguard', { vitality: 2 });
    const foeBack = place(s, 'unb-cogwork-sentinel', 1, 'verdant', 'sanctum', { vitality: 2 });
    const r = act(s, { type: 'end_turn' });
    expect(unit(r.state, back.instanceId)).toMatchObject({ maxVitality: 5, vitality: 3 });
    expect(unit(r.state, front.instanceId)).toMatchObject({ maxVitality: 4, vitality: 2 });
    expect(unit(r.state, foeBack.instanceId)).toMatchObject({ maxVitality: 4, vitality: 2 });
    expect(types(r.events)).toContain('DAWN_BLESSING');
  });

  it('Dawn blessing does not apply in other phases', () => {
    const s = sandbox();
    s.dial = 'zenith';
    const back = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'sanctum', { vitality: 2 });
    const r = act(s, { type: 'end_turn' });
    expect(unit(r.state, back.instanceId)).toMatchObject({ maxVitality: 4, vitality: 2 });
  });

  it('Zenith: Vanguard Strikes deal +1 damage (counter-damage unaffected)', () => {
    const s = sandbox();
    const a = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard', { keywords: [] }); // 3/2
    const d = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', { armor: 0, keywords: [] }); // 2/4
    const base = act(s, { type: 'strike', unitId: a.instanceId, targetUnitId: d.instanceId }).state;
    expect(unit(base, d.instanceId)!.vitality).toBe(1);
    s.dial = 'zenith';
    const r = act(s, { type: 'strike', unitId: a.instanceId, targetUnitId: d.instanceId });
    expect(unit(r.state, d.instanceId)).toBeNull();
    expect(unit(r.state, a.instanceId)).toBeNull(); // simultaneous: took 2
    expect(r.events.find((e) => e.type === 'COMBAT_STRIKE')).toMatchObject({ attackerDamage: 4, defenderDamage: 2 });
  });

  it('Eclipse: spells cost 1 less (min 1), units unaffected', () => {
    const s = sandbox();
    expect(getCardCost(s, 'gild-solar-decree')).toBe(5);
    s.dial = 'eclipse';
    expect(getCardCost(s, 'gild-solar-decree')).toBe(4);
    expect(getCardCost(s, 'tide-frostglass-lance')).toBe(1);
    expect(getCardCost(s, 'pyre-forgeheart-berserker')).toBe(4);
    s.players[0].currentLoom = 1;
    s.players[0].attunement.gildspire = 1;
    const tithe = give(s, 0, 'gild-tithe-of-brass');
    const r = act(s, { type: 'play_spell', cardInstanceId: tithe });
    expect(r.state.players[0].currentLoom).toBe(0);
  });
});

describe('Claim', () => {
  it('grants 1 Radiance whether or not an enemy Sanctum remains, and is blocked by an enemy Vanguard', () => {
    const s = sandbox();
    const v = place(s, 'unb-relic-hound', 0, 'verdant', 'vanguard');
    const c = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    const x = place(s, 'unb-relic-hound', 0, 'cinder', 'vanguard');
    place(s, 'unb-cogwork-sentinel', 1, 'crown', 'sanctum');
    place(s, 'unb-cogwork-sentinel', 1, 'cinder', 'vanguard');
    expect(CLAIM_RADIANCE).toEqual({ open: 1, screened: 1, eclipseBonus: 1 });
    let r = act(s, { type: 'claim', unitId: v.instanceId });
    expect(r.state.players[0].radiance).toBe(1);
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'SHRINE_CLAIMED', amount: 1 }));
    r = act(r.state, { type: 'claim', unitId: c.instanceId });
    expect(r.state.players[0].radiance).toBe(2);
    expect(unit(r.state, c.instanceId)!.actedThisTurn).toBe(true);
    expect(() => act(r.state, { type: 'claim', unitId: x.instanceId })).toThrow(/enemy Vanguard/);
  });

  it('grants +1 extra during Eclipse', () => {
    const s = sandbox();
    s.dial = 'eclipse';
    const v = place(s, 'unb-relic-hound', 0, 'verdant', 'vanguard');
    const c = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    place(s, 'unb-cogwork-sentinel', 1, 'crown', 'sanctum');
    let r = act(s, { type: 'claim', unitId: v.instanceId });
    expect(r.state.players[0].radiance).toBe(2);
    r = act(r.state, { type: 'claim', unitId: c.instanceId });
    expect(r.state.players[0].radiance).toBe(4);
  });

  it('only Vanguards may Claim', () => {
    const s = sandbox();
    const b = place(s, 'unb-relic-hound', 0, 'verdant', 'sanctum');
    expect(isLegalAction(s, { type: 'claim', unitId: b.instanceId })).toBe(false);
  });
});

describe('Shrine control', () => {
  it('scores each controlled Shrine and applies Verdant/Crown/Cinder blessings', () => {
    const s = sandbox();
    const v = place(s, 'unb-cogwork-sentinel', 0, 'verdant', 'vanguard', { vitality: 2 }); // 2 power
    place(s, 'unb-relic-hound', 0, 'crown', 'vanguard'); // 3 power
    place(s, 'unb-prism-wisp', 1, 'crown', 'vanguard'); // 1 power
    // Cinder: tie 3 vs 3 → nobody controls.
    place(s, 'unb-relic-hound', 0, 'cinder', 'vanguard');
    place(s, 'unb-relic-hound', 1, 'cinder', 'vanguard');
    const r = act(s, { type: 'end_turn' });
    const scored = r.events.filter((e) => e.type === 'SHRINE_SCORED').map((e) => (e as { shrine: string }).shrine);
    expect(scored).toEqual(['verdant', 'crown']);
    expect(r.state.players[0].radiance).toBe(2);
    expect(unit(r.state, v.instanceId)!.vitality).toBe(3); // Verdant blessing heal
    expect(r.events).toContainEqual({ type: 'SURGE_GAINED', player: 0, amount: 1 });
    expect(r.state.players[0].surgeLoom).toBe(1);
    expect(types(r.events)).not.toContain('TRIAD_CONVERGENCE');
  });

  it('Cinder blessing hits enemy Crown Vanguard, else Crown Sanctum, else Cinder Vanguard, else Cinder Sanctum', () => {
    const setup = () => {
      const s = sandbox();
      place(s, 'unb-riftstone-colossus', 0, 'cinder', 'vanguard', { armor: 0, keywords: [] });
      return s;
    };
    const s1 = setup();
    const cv = place(s1, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', { armor: 0, keywords: [] });
    place(s1, 'unb-cogwork-sentinel', 1, 'crown', 'sanctum', { armor: 0, keywords: [] });
    expect(unit(act(s1, { type: 'end_turn' }).state, cv.instanceId)!.vitality).toBe(3);

    const s2 = setup();
    const cs = place(s2, 'unb-cogwork-sentinel', 1, 'crown', 'sanctum', { armor: 0, keywords: [] });
    expect(unit(act(s2, { type: 'end_turn' }).state, cs.instanceId)!.vitality).toBe(3);

    const s3 = setup();
    const xv = place(s3, 'unb-prism-wisp', 1, 'cinder', 'vanguard');
    place(s3, 'unb-prism-wisp', 1, 'cinder', 'sanctum');
    const r3 = act(s3, { type: 'end_turn' });
    expect(unit(r3.state, xv.instanceId)).toBeNull();

    const s4 = setup();
    const xs = place(s4, 'unb-prism-wisp', 1, 'cinder', 'sanctum');
    expect(unit(act(s4, { type: 'end_turn' }).state, xs.instanceId)).toBeNull();
  });

  it('awards Triad Convergence for controlling all three Shrines', () => {
    const s = sandbox();
    place(s, 'unb-prism-wisp', 0, 'verdant', 'vanguard');
    place(s, 'unb-prism-wisp', 0, 'crown', 'sanctum');
    place(s, 'unb-prism-wisp', 0, 'cinder', 'vanguard');
    const r = act(s, { type: 'end_turn' });
    expect(types(r.events)).toContain('TRIAD_CONVERGENCE');
    expect(r.state.players[0].radiance).toBe(4);
  });

  it('only the active player scores', () => {
    const s = sandbox();
    place(s, 'unb-prism-wisp', 1, 'verdant', 'vanguard');
    const r = act(s, { type: 'end_turn' });
    expect(r.state.players[1].radiance).toBe(0);
  });
});

describe('combat', () => {
  it('must Strike the enemy Vanguard when present, else the enemy Sanctum', () => {
    const s = sandbox();
    const a = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    const front = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard');
    const back = place(s, 'unb-prism-wisp', 1, 'crown', 'sanctum');
    expect(isLegalAction(s, { type: 'strike', unitId: a.instanceId, targetUnitId: back.instanceId })).toBe(false);
    expect(isLegalAction(s, { type: 'strike', unitId: a.instanceId, targetUnitId: front.instanceId })).toBe(true);
    s.players[1].board.crown.vanguard = null;
    expect(isLegalAction(s, { type: 'strike', unitId: a.instanceId, targetUnitId: back.instanceId })).toBe(true);
    s.players[1].board.crown.sanctum = null;
    expect(getLegalActions(s).some((x) => x.type === 'strike')).toBe(false);
  });

  it('only Vanguards strike', () => {
    const s = sandbox();
    const a = place(s, 'unb-relic-hound', 0, 'crown', 'sanctum');
    const t = place(s, 'unb-prism-wisp', 1, 'crown', 'vanguard');
    expect(isLegalAction(s, { type: 'strike', unitId: a.instanceId, targetUnitId: t.instanceId })).toBe(false);
  });

  it('without Quickblade, damage is simultaneous', () => {
    const s = sandbox();
    const a = place(s, 'unb-shardglass-golem', 0, 'crown', 'vanguard'); // 4/4
    const d = place(s, 'unb-relic-hound', 1, 'crown', 'vanguard'); // 3/2
    const r = act(s, { type: 'strike', unitId: a.instanceId, targetUnitId: d.instanceId });
    expect(unit(r.state, d.instanceId)).toBeNull();
    expect(unit(r.state, a.instanceId)!.vitality).toBe(1);
    expect(r.state.players[1].discard.map((c) => c.instanceId)).toContain(d.instanceId);
    expect(types(r.events)).toEqual(expect.arrayContaining(['COMBAT_STRIKE', 'UNIT_DAMAGED', 'UNIT_DIED']));
  });

  it('non-Quickblade combat: counter-damage breaks Aegis BEFORE On Death triggers resolve', () => {
    const s = sandbox();
    s.dial = 'dawn';
    const lancer = place(s, 'gild-gilded-lancer', 0, 'crown', 'vanguard', { vitality: 2, maxVitality: 2 }); // 3/2 Aegis
    const zealot = place(s, 'pyre-cinderwake-zealot', 1, 'crown', 'vanguard'); // 3/2, On Death: 2 dmg to enemy Vanguard here
    const r = act(s, { type: 'strike', unitId: lancer.instanceId, targetUnitId: zealot.instanceId });
    const ev = r.events;
    const aegisIdx = ev.findIndex((e) => e.type === 'AEGIS_BROKEN' && e.unitId === lancer.instanceId);
    const zealotDeathIdx = ev.findIndex((e) => e.type === 'UNIT_DIED' && e.unitId === zealot.instanceId);
    const lancerHitIdx = ev.findIndex((e) => e.type === 'UNIT_DAMAGED' && e.unitId === lancer.instanceId && e.amount === 2);
    expect(aegisIdx).toBeGreaterThan(-1);
    expect(zealotDeathIdx).toBeGreaterThan(aegisIdx);
    // The Aegis was spent on the 3 combat damage, so the 2 On-Death damage lands and kills the Lancer.
    expect(lancerHitIdx).toBeGreaterThan(zealotDeathIdx);
    expect(ev.find((e) => e.type === 'AEGIS_BROKEN' && e.unitId === lancer.instanceId)).toBeDefined();
    expect(unit(r.state, zealot.instanceId)).toBeNull();
    expect(unit(r.state, lancer.instanceId)).toBeNull();
    // Both combat hits are applied before any death resolves.
    const firstDeath = ev.findIndex((e) => e.type === 'UNIT_DIED');
    const combatHits = ev.filter((e, i) => i < firstDeath && (e.type === 'UNIT_DAMAGED' || e.type === 'AEGIS_BROKEN'));
    expect(combatHits.some((e) => e.type === 'UNIT_DAMAGED' && e.unitId === zealot.instanceId)).toBe(true);
    expect(combatHits.some((e) => e.type === 'AEGIS_BROKEN' && e.unitId === lancer.instanceId)).toBe(true);
  });

  it('simultaneous combat: counter-damage and On Death damage both land on the attacker', () => {
    const s = sandbox();
    s.dial = 'dawn';
    const a = place(s, 'unb-shardglass-golem', 0, 'crown', 'vanguard'); // 4/4
    const z = place(s, 'pyre-cinderwake-zealot', 1, 'crown', 'vanguard'); // 3/2
    const r = act(s, { type: 'strike', unitId: a.instanceId, targetUnitId: z.instanceId });
    // 3 counter-damage then 2 On Death = 5 > 4 vitality.
    expect(unit(r.state, a.instanceId)).toBeNull();
    expect(unit(r.state, z.instanceId)).toBeNull();
  });

  it('Quickblade kills first and takes no counter-damage', () => {
    const s = sandbox();
    const a = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard'); // 3/2 quickblade
    const d = place(s, 'pyre-bellows-runner', 1, 'crown', 'vanguard'); // 3/2
    const r = act(s, { type: 'strike', unitId: a.instanceId, targetUnitId: d.instanceId });
    expect(unit(r.state, d.instanceId)).toBeNull();
    expect(unit(r.state, a.instanceId)!.vitality).toBe(2);
  });

  it('Quickblade still takes counter-damage if the defender survives', () => {
    const s = sandbox();
    const a = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard'); // 3/2
    const d = place(s, 'thorn-cairnstone-golem', 1, 'crown', 'vanguard'); // 4/6 armor 1
    const r = act(s, { type: 'strike', unitId: a.instanceId, targetUnitId: d.instanceId });
    expect(unit(r.state, d.instanceId)!.vitality).toBe(4);
    expect(unit(r.state, a.instanceId)).toBeNull();
  });

  it('Armor reduces each damage instance (min 0)', () => {
    const s = sandbox();
    const a = place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard'); // 1/1
    const d = place(s, 'thorn-maelith-heart-of-thicket', 1, 'crown', 'vanguard'); // armor 2
    const r = act(s, { type: 'strike', unitId: a.instanceId, targetUnitId: d.instanceId });
    expect(unit(r.state, d.instanceId)!.vitality).toBe(8);
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'UNIT_DAMAGED', unitId: d.instanceId, amount: 0, prevented: 1 }));
  });

  it('Aegis blocks the first damage instance and is then removed', () => {
    const s = sandbox();
    const a = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard', { keywords: [] });
    const d = place(s, 'gild-gilded-lancer', 1, 'crown', 'vanguard', { vitality: 2, maxVitality: 2 }); // 3/2 aegis
    let r = act(s, { type: 'strike', unitId: a.instanceId, targetUnitId: d.instanceId });
    expect(types(r.events)).toContain('AEGIS_BROKEN');
    expect(unit(r.state, d.instanceId)!.vitality).toBe(2);
    expect(unit(r.state, d.instanceId)!.keywords).not.toContain('aegis');
    expect(unit(r.state, a.instanceId)).toBeNull(); // took 3 counter
    // Second hit lands.
    const s2 = r.state;
    s2.players[0].board.verdant.vanguard = null;
    const b = place(s2, 'unb-relic-hound', 0, 'crown', 'vanguard');
    r = act(s2, { type: 'strike', unitId: b.instanceId, targetUnitId: d.instanceId });
    expect(unit(r.state, d.instanceId)).toBeNull();
  });

  it('Volley hits any enemy unit at the same Shrine without retaliation, from either row', () => {
    const s = sandbox();
    const archer = place(s, 'tide-tidewright-archer', 0, 'crown', 'sanctum'); // 2/4 volley
    const front = place(s, 'unb-relic-hound', 1, 'crown', 'vanguard');
    const back = place(s, 'unb-prism-wisp', 1, 'crown', 'sanctum');
    const other = place(s, 'unb-prism-wisp', 1, 'cinder', 'sanctum');
    expect(isLegalAction(s, { type: 'volley', unitId: archer.instanceId, targetUnitId: other.instanceId })).toBe(false);
    const r = act(s, { type: 'volley', unitId: archer.instanceId, targetUnitId: back.instanceId });
    expect(unit(r.state, back.instanceId)).toBeNull();
    expect(unit(r.state, archer.instanceId)!.vitality).toBe(4);
    expect(unit(r.state, front.instanceId)!.vitality).toBe(2);
    expect(types(r.events)).toContain('VOLLEY_FIRED');
    // Units without Volley cannot volley.
    const hound = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    expect(isLegalAction(s, { type: 'volley', unitId: hound.instanceId, targetUnitId: back.instanceId })).toBe(false);
  });
});

describe('Channel', () => {
  it('baseline: empowers the friendly Vanguard at the same Shrine until end of turn', () => {
    const s = sandbox();
    const back = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'sanctum');
    const front = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    const r = act(s, { type: 'channel', unitId: back.instanceId });
    expect(unit(r.state, front.instanceId)).toMatchObject({ tempPower: 1, tempVitality: 1, vitality: 3 });
    expect(unit(r.state, back.instanceId)!.actedThisTurn).toBe(true);
    expect(r.events).toContainEqual({ type: 'UNIT_CHANNELED', unitId: back.instanceId, custom: false });
    const after = act(r.state, { type: 'end_turn' }).state;
    expect(unit(after, front.instanceId)).toMatchObject({ tempPower: 0, tempVitality: 0, vitality: 2 });
  });

  it('baseline with no Vanguard: heals self 1 and gains +1 Power this turn', () => {
    const s = sandbox();
    const back = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'sanctum', { vitality: 2 });
    const r = act(s, { type: 'channel', unitId: back.instanceId });
    expect(unit(r.state, back.instanceId)).toMatchObject({ vitality: 3, tempPower: 1 });
  });

  it('custom Channel replaces the baseline', () => {
    const s = sandbox();
    const seer = place(s, 'tide-mirrorpool-seer', 0, 'verdant', 'sanctum');
    const front = place(s, 'unb-relic-hound', 0, 'verdant', 'vanguard');
    const hand = s.players[0].hand.length;
    const r = act(s, { type: 'channel', unitId: seer.instanceId });
    expect(r.state.players[0].hand.length).toBe(hand + 1);
    expect(unit(r.state, front.instanceId)!.tempPower).toBe(0);
    expect(r.events).toContainEqual({ type: 'UNIT_CHANNELED', unitId: seer.instanceId, custom: true });
  });

  it('Vanguards cannot Channel', () => {
    const s = sandbox();
    const f = place(s, 'tide-mirrorpool-seer', 0, 'verdant', 'vanguard');
    expect(isLegalAction(s, { type: 'channel', unitId: f.instanceId })).toBe(false);
  });

  it('clearing temp Vitality never kills a surviving unit', () => {
    const s = sandbox();
    const back = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'sanctum');
    const front = place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard'); // 1/1
    const foe = place(s, 'unb-prism-wisp', 1, 'crown', 'vanguard'); // 1/1
    let r = act(s, { type: 'channel', unitId: back.instanceId }); // front: 2/2
    r = act(r.state, { type: 'strike', unitId: front.instanceId, targetUnitId: foe.instanceId });
    expect(unit(r.state, front.instanceId)!.vitality).toBe(1);
    r = act(r.state, { type: 'end_turn' });
    expect(unit(r.state, front.instanceId)).toMatchObject({ vitality: 1, maxVitality: 1, tempVitality: 0 });
  });
});

describe('March', () => {
  it('swaps between Vanguard and Sanctum at the same Shrine', () => {
    const s = sandbox();
    const u = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    const r = act(s, { type: 'march', unitId: u.instanceId, destShrine: 'crown', destSlot: 'sanctum' });
    expect(r.state.players[0].board.crown.sanctum?.instanceId).toBe(u.instanceId);
    expect(r.state.players[0].board.crown.vanguard).toBeNull();
    expect(unit(r.state, u.instanceId)!.actedThisTurn).toBe(true);
    expect(types(r.events)).toContain('UNIT_MARCHED');
  });

  it('moves to an open slot at an adjacent Shrine and rejects non-adjacent or occupied destinations', () => {
    const s = sandbox();
    const u = place(s, 'unb-relic-hound', 0, 'verdant', 'vanguard');
    expect(isLegalAction(s, { type: 'march', unitId: u.instanceId, destShrine: 'crown', destSlot: 'sanctum' })).toBe(true);
    expect(isLegalAction(s, { type: 'march', unitId: u.instanceId, destShrine: 'cinder', destSlot: 'vanguard' })).toBe(false);
    expect(isLegalAction(s, { type: 'march', unitId: u.instanceId, destShrine: 'verdant', destSlot: 'vanguard' })).toBe(false);
    place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard');
    expect(isLegalAction(s, { type: 'march', unitId: u.instanceId, destShrine: 'crown', destSlot: 'vanguard' })).toBe(false);
    const mid = place(s, 'unb-prism-wisp', 0, 'crown', 'sanctum');
    s.players[0].board.crown.sanctum = mid;
    expect(isLegalAction(s, { type: 'march', unitId: mid.instanceId, destShrine: 'cinder', destSlot: 'sanctum' })).toBe(true);
  });
});

describe('Freeze & Stalwart', () => {
  it('a Frozen unit skips its owner\'s next turn, then recovers', () => {
    let s = sandbox();
    const foe = place(s, 'unb-relic-hound', 1, 'crown', 'vanguard');
    const lance = give(s, 0, 'tide-frostglass-lance');
    s = act(s, { type: 'play_spell', cardInstanceId: lance, target: { kind: 'unit', unitId: foe.instanceId } }).state;
    expect(unit(s, foe.instanceId)).toMatchObject({ frozen: 1, vitality: 1 });
    s = act(s, { type: 'end_turn' }).state; // P2's turn
    expect(unit(s, foe.instanceId)).toMatchObject({ frozen: 0, actedThisTurn: true });
    expect(isLegalAction(s, { type: 'claim', unitId: foe.instanceId })).toBe(false);
    expect(isLegalAction(s, { type: 'march', unitId: foe.instanceId, destShrine: 'crown', destSlot: 'sanctum' })).toBe(false);
    s = passRound(s).state; // back to P2
    expect(isLegalAction(s, { type: 'claim', unitId: foe.instanceId })).toBe(true);
  });

  it('Stalwart units ignore enemy Freeze (damage still applies)', () => {
    const s = sandbox();
    const foe = place(s, 'thorn-mossback-sentry', 1, 'crown', 'vanguard');
    const lance = give(s, 0, 'tide-frostglass-lance');
    const r = act(s, { type: 'play_spell', cardInstanceId: lance, target: { kind: 'unit', unitId: foe.instanceId } });
    expect(unit(r.state, foe.instanceId)).toMatchObject({ frozen: 0, vitality: 2 });
    expect(r.events).toContainEqual({ type: 'EFFECT_RESISTED', unitId: foe.instanceId, reason: 'stalwart' });
  });

  it('Stalwart units cannot be targeted by enemy freeze-on-deploy or displacement', () => {
    const s = sandbox();
    const stal = place(s, 'thorn-thornsworn-bulwark', 1, 'crown', 'vanguard');
    const adept = give(s, 0, 'tide-rimecoil-adept');
    const pull = give(s, 0, 'tide-ebbing-pull');
    expect(getValidTargets(s, adept, 'crown')).toEqual([]);
    expect(getValidTargets(s, pull)).toEqual([]);
    expect(isLegalAction(s, { type: 'play_spell', cardInstanceId: pull, target: { kind: 'unit', unitId: stal.instanceId } })).toBe(false);
  });

  it('Stalwart units ignore enemy return-to-hand and freeze effects even when untargeted', () => {
    const s = sandbox();
    s.players[0].attunement.tideglass = 3;
    const stal = place(s, 'thorn-mossback-sentry', 1, 'crown', 'vanguard');
    const plain = place(s, 'unb-relic-hound', 1, 'verdant', 'vanguard');
    const ilvessa = give(s, 0, 'tide-ilvessa-mirror-of-ages');
    const r = act(s, { type: 'play_unit', cardInstanceId: ilvessa, shrine: 'cinder', slot: 'vanguard' });
    expect(unit(r.state, stal.instanceId)!.frozen).toBe(0);
    expect(unit(r.state, plain.instanceId)!.frozen).toBe(1);
  });

  it('Stalwart does not stop its owner from marching', () => {
    const s = sandbox();
    const u = place(s, 'thorn-mossback-sentry', 0, 'crown', 'vanguard');
    expect(isLegalAction(s, { type: 'march', unitId: u.instanceId, destShrine: 'cinder', destSlot: 'vanguard' })).toBe(true);
  });
});

describe('deck & hand limits', () => {
  it('drawing from an empty deck grants the opponent +1 Radiance', () => {
    const s = sandbox();
    s.players[1].deck = [];
    const r = act(s, { type: 'end_turn' });
    expect(r.state.players[0].radiance).toBe(1);
    expect(types(r.events)).toEqual(expect.arrayContaining(['FATIGUE_TRIGGERED', 'RADIANCE_GAINED']));
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'RADIANCE_GAINED', player: 0, source: 'fatigue' }));
  });

  it('draws beyond 8 cards in hand are burned', () => {
    const s = sandbox();
    for (let i = 0; i < 8; i++) give(s, 1, 'unb-prism-wisp');
    const top = s.players[1].deck[0]!;
    const r = act(s, { type: 'end_turn' });
    expect(r.state.players[1].hand).toHaveLength(8);
    expect(r.state.players[1].discard.map((c) => c.instanceId)).toContain(top.instanceId);
    expect(r.events).toContainEqual({ type: 'CARD_BURNED', player: 1, instanceId: top.instanceId, cardId: top.cardId });
  });
});

describe('victory', () => {
  it('targets 24 Radiance', () => {
    expect(RADIANCE_TO_WIN).toBe(24);
  });

  it('ends the game immediately when a Claim reaches RADIANCE_TO_WIN', () => {
    const s = sandbox();
    s.players[0].radiance = RADIANCE_TO_WIN - 1;
    const v = place(s, 'unb-relic-hound', 0, 'verdant', 'vanguard');
    const w = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    const r = act(s, { type: 'claim', unitId: v.instanceId });
    expect(r.state.phase).toBe('gameover');
    expect(r.state.winner).toBe(0);
    expect(r.events.at(-1)).toEqual({ type: 'GAME_OVER', winner: 0, reason: 'radiance' });
    expect(getLegalActions(r.state)).toEqual([]);
    expect(() => act(r.state, { type: 'claim', unitId: w.instanceId })).toThrow(/over/);
  });

  it('ends the game mid end-of-turn scoring without starting the next turn', () => {
    const s = sandbox();
    s.players[0].radiance = RADIANCE_TO_WIN - 1;
    place(s, 'unb-prism-wisp', 0, 'verdant', 'vanguard');
    place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard');
    const r = act(s, { type: 'end_turn' });
    expect(r.state.winner).toBe(0);
    expect(r.state.players[0].radiance).toBe(RADIANCE_TO_WIN);
    expect(types(r.events)).not.toContain('TURN_STARTED');
    expect(r.state.activePlayer).toBe(0);
  });

  it('fatigue can hand the opponent the win', () => {
    const s = sandbox();
    s.players[0].radiance = RADIANCE_TO_WIN - 1;
    s.players[1].deck = [];
    const r = act(s, { type: 'end_turn' });
    expect(r.state.winner).toBe(0);
  });
});

describe('random playouts (fuzz)', () => {
  function invariants(s: GameState) {
    for (const p of s.players) {
      expect(p.hand.length).toBeLessThanOrEqual(8);
      expect(p.maxLoom).toBeLessThanOrEqual(8);
      expect(p.currentLoom).toBeGreaterThanOrEqual(0);
      const total = p.hand.length + p.deck.length + p.discard.length + p.kindlePile.length + listUnits(s, p.index).length;
      expect(total).toBe(24);
    }
    for (const u of listUnits(s)) {
      expect(u.vitality).toBeGreaterThan(0);
      expect(s.players[u.owner].board[u.shrine][u.slot]).toBe(u);
    }
  }

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('seed %i plays to completion using only legal actions', (seed) => {
    const allDecks = [...STARTER_DECKS.map((d) => d.cards)];
    const rand = mulberry32(seed * 977);
    let s = createGame({ seed, decks: [allDecks[seed % 4]!, allDecks[(seed + 1) % 4]!] });
    let steps = 0;
    while (s.phase !== 'gameover' && steps < 3000) {
      const legal = getLegalActions(s);
      expect(legal.length).toBeGreaterThan(0);
      // Bias towards ending turns occasionally so games progress.
      const action = rand() < 0.15 ? legal.find((a) => a.type === 'end_turn') ?? legal[0]! : legal[Math.floor(rand() * legal.length)]!;
      s = applyAction(s, action).state;
      invariants(s);
      steps++;
    }
    expect(s.phase).toBe('gameover');
    expect(s.winner).not.toBeNull();
  });
});
