import { describe, expect, it } from 'vitest';
import {
  ASCENDANT_SEAT,
  CARDS,
  RELICS,
  STARTER_DECKS,
  TRIAL_BOUTS,
  TRIAL_MIN_DECK,
  acceptDefeat,
  applyAction,
  beginBout,
  boutSetup,
  buildLadder,
  canAddCard,
  chooseBoon,
  copiesInDeck,
  createGame,
  currentBout,
  deckMainOrder,
  deckOrders,
  encodeDeckCode,
  forfeitBout,
  generateBoonOffer,
  getCard,
  getCardCost,
  getLegalActions,
  gildCardInDeck,
  gildedCardDef,
  isGildedEntry,
  isTrialRun,
  lastBoutForfeited,
  parseDeckEntry,
  recordBoutResult,
  relicModifiers,
  removeCardFromDeck,
  skipBoon,
  startTrialRun,
  summarizeRun,
  useEmber,
  type GameState,
  type MatchModifiers,
  type RelicId,
  type TrialRun,
} from '../index';
import { give, place, types } from './helpers';

const BLITZ = STARTER_DECKS[0]!.cards; // Furnace Blitz (Pyrebound)
const OTHER = STARTER_DECKS[1]!.cards;

function newRun(seed = 11, deck: readonly string[] = BLITZ): TrialRun {
  return startTrialRun({ id: 'run-test', seed, deck, deckName: 'Test Deck', origin: 'starter', now: 1000 });
}

const WIN = { won: true, turns: 14, playerRadiance: 24, aiRadiance: 12 };
const LOSS = { won: false, turns: 16, playerRadiance: 15, aiRadiance: 24 };

/** A started match with the given modifiers; both seats keep their hands, P1 on Turn 1. */
function modded(mods: MatchModifiers, decks: [string[], string[]] = [[...BLITZ], [...OTHER]], seed = 7): GameState {
  let s = createGame({ seed, decks, modifiers: mods });
  s = applyAction(s, { type: 'mulligan', playerIndex: 0, cardInstanceIds: [] }).state;
  s = applyAction(s, { type: 'mulligan', playerIndex: 1, cardInstanceIds: [] }).state;
  return s;
}

/** Modifiers for the player seat holding exactly these relics. */
function withRelics(relics: RelicId[], deck: readonly string[] = BLITZ): MatchModifiers {
  const { seat, startDial } = relicModifiers(relics, deck);
  return { seats: [seat, {}], ...(startDial ? { startDial } : {}) };
}

/** Clear both boards and hands, and give the active player plenty of Loom. */
function clearBoard(s: GameState): GameState {
  for (const p of s.players) {
    p.hand = [];
    for (const shrine of ['verdant', 'crown', 'cinder'] as const) p.board[shrine] = { vanguard: null, sanctum: null };
  }
  s.players[0].currentLoom = 8;
  return s;
}

// ---------------------------------------------------------------- ladder & run progression

describe('Trial ladder', () => {
  it('is Vaelen → two of Sera/Oren/Morwen → Malakor → Ascendant Malakor', () => {
    for (let seed = 0; seed < 20; seed++) {
      const ladder = buildLadder(seed);
      expect(ladder).toHaveLength(TRIAL_BOUTS);
      expect(ladder[0]!.wardenId).toBe('vaelen');
      expect(ladder[1]!.wardenId).not.toBe(ladder[2]!.wardenId);
      for (const b of [ladder[1]!, ladder[2]!]) expect(['sera', 'oren', 'morwen']).toContain(b.wardenId);
      expect(ladder[3]).toEqual({ wardenId: 'malakor', ascendant: false });
      expect(ladder[4]).toEqual({ wardenId: 'malakor', ascendant: true });
    }
  });

  it('uses every middle pairing and order across seeds and is deterministic per seed', () => {
    const pairs = new Set(Array.from({ length: 120 }, (_, i) => buildLadder(i)).map((l) => `${l[1]!.wardenId}>${l[2]!.wardenId}`));
    expect(pairs).toEqual(new Set(['sera>oren', 'oren>sera', 'sera>morwen', 'morwen>sera', 'oren>morwen', 'morwen>oren']));
    expect(buildLadder(1234)).toEqual(buildLadder(1234));
  });
});

describe('Trial run progression', () => {
  it('starts on the map at the first bout with one Ember', () => {
    const run = newRun();
    expect(run.stage).toBe('map');
    expect(run.boutIndex).toBe(0);
    expect(run.embers).toBe(1);
    expect(currentBout(run).wardenId).toBe('vaelen');
    expect(run.deck).toEqual(BLITZ);
  });

  it('a win offers Boons; taking one advances to the next bout', () => {
    let run = recordBoutResult(newRun(), WIN, 2000);
    expect(run.stage).toBe('boon');
    expect(run.boonOffer!.length).toBeGreaterThan(0);
    const relicIdx = run.boonOffer!.findIndex((o) => o.kind === 'relic');
    expect(relicIdx).toBeGreaterThanOrEqual(0);
    const offered = run.boonOffer![relicIdx]!;
    run = chooseBoon(run, relicIdx);
    expect(run.stage).toBe('map');
    expect(run.boutIndex).toBe(1);
    expect(run.relics).toEqual([offered.kind === 'relic' ? offered.relicId : null]);
    expect(run.log).toHaveLength(1);
  });

  it('winning all five bouts is a victory with no Boon after the last', () => {
    let run = newRun();
    for (let i = 0; i < TRIAL_BOUTS - 1; i++) {
      run = recordBoutResult(run, WIN, 2000 + i);
      run = skipBoon(run);
    }
    expect(currentBout(run).ascendant).toBe(true);
    run = recordBoutResult(run, WIN, 9000);
    expect(run.stage).toBe('victory');
    expect(run.endedAt).toBe(9000);
    expect(run.boonOffer).toBeNull();
    expect(summarizeRun(run)).toMatchObject({ boutsWon: 5, victory: true, totalBouts: 5, embersSpent: 0 });
  });

  it('a loss offers the Ember once; a second loss ends the run', () => {
    let run = recordBoutResult(newRun(), LOSS, 2000);
    expect(run.stage).toBe('ember');
    run = useEmber(run);
    expect(run.stage).toBe('map');
    expect(run.embers).toBe(0);
    expect(run.boutIndex).toBe(0);
    run = recordBoutResult(run, LOSS, 3000);
    expect(run.stage).toBe('defeat');
    expect(run.endedAt).toBe(3000);
    expect(summarizeRun(run)).toMatchObject({ boutsWon: 0, victory: false, embersSpent: 1 });
  });

  it('declining the Ember ends the run', () => {
    const run = acceptDefeat(recordBoutResult(newRun(), LOSS, 2000), 2500);
    expect(run.stage).toBe('defeat');
    expect(run.embers).toBe(1);
  });

  it('rejects out-of-stage transitions', () => {
    const run = newRun();
    expect(() => chooseBoon(run, 0)).toThrow();
    expect(() => useEmber(run)).toThrow();
    const boon = recordBoutResult(run, WIN, 1);
    expect(() => recordBoutResult(boon, WIN, 2)).toThrow();
  });

  it('a retried bout gets a fresh match seed', () => {
    const run = newRun();
    const first = boutSetup(run);
    const retry = boutSetup(useEmber(recordBoutResult(run, LOSS, 1)));
    expect(retry.wardenId).toBe(first.wardenId);
    expect(retry.seed).not.toBe(first.seed);
  });

  it('starting a bout marks it in progress; recording its result clears the mark', () => {
    const started = beginBout(newRun());
    expect(started.boutInProgress).toBe(true);
    expect(started.stage).toBe('map');
    const done = recordBoutResult(started, WIN, 2000);
    expect(done.boutInProgress).toBe(false);
    expect(forfeitBout(done, 2001)).toBe(done);
    expect(() => beginBout(done)).toThrow();
  });

  it('leaving a started bout forfeits it: the Ember is spent automatically and the bout is replayed', () => {
    const run = forfeitBout(beginBout(newRun()), 2000);
    expect(run.stage).toBe('map');
    expect(run.boutIndex).toBe(0);
    expect(run.embers).toBe(0);
    expect(run.boutInProgress).toBe(false);
    expect(run.results).toHaveLength(1);
    expect(run.results[0]).toMatchObject({ won: false, forfeit: true, wardenId: 'vaelen' });
    expect(lastBoutForfeited(run)).toBe(true);
    // The replay is a fresh attempt with its own seed.
    expect(boutSetup(run).seed).not.toBe(boutSetup(newRun()).seed);
    expect(lastBoutForfeited(recordBoutResult(beginBout(run), WIN, 2500))).toBe(false);
  });

  it('forfeiting with no Ember left ends the run', () => {
    let run = useEmber(recordBoutResult(newRun(), LOSS, 2000));
    run = forfeitBout(beginBout(run), 3000);
    expect(run.stage).toBe('defeat');
    expect(run.endedAt).toBe(3000);
    expect(lastBoutForfeited(run)).toBe(true);
    expect(summarizeRun(run)).toMatchObject({ boutsWon: 0, victory: false, embersSpent: 1 });
  });

  it('forfeit is a no-op when no bout was started', () => {
    const run = newRun();
    expect(forfeitBout(run, 1)).toBe(run);
    const boon = recordBoutResult(run, WIN, 1);
    expect(forfeitBout({ ...boon, boutInProgress: true }, 2)).toEqual({ ...boon, boutInProgress: true });
  });

  it('accepts runs saved with or without the in-progress flag', () => {
    const copy = JSON.parse(JSON.stringify(beginBout(newRun())));
    expect(isTrialRun(copy)).toBe(true);
    delete copy.boutInProgress;
    expect(isTrialRun(copy)).toBe(true);
    expect(isTrialRun({ ...copy, boutInProgress: 'yes' })).toBe(false);
  });

  it('survives a JSON round trip and validates', () => {
    const run = recordBoutResult(newRun(), WIN, 2000);
    const copy = JSON.parse(JSON.stringify(run));
    expect(isTrialRun(copy)).toBe(true);
    expect(copy).toEqual(run);
    expect(isTrialRun({ ...copy, relics: ['not-a-relic'] })).toBe(false);
    expect(isTrialRun({ ...copy, deck: ['nope'] })).toBe(false);
    expect(isTrialRun(null)).toBe(false);
  });
});

// ---------------------------------------------------------------- boons

describe('Boon generation', () => {
  it('is deterministic for the same run and bout', () => {
    const a = recordBoutResult(newRun(77), WIN, 1);
    const b = recordBoutResult(newRun(77), WIN, 5);
    expect(a.boonOffer).toEqual(b.boonOffer);
    expect(generateBoonOffer(a)).toEqual(a.boonOffer);
  });

  it('varies with the seed and the bout', () => {
    const offers = new Set<string>();
    for (let seed = 0; seed < 12; seed++) offers.add(JSON.stringify(recordBoutResult(newRun(seed), WIN, 1).boonOffer));
    expect(offers.size).toBeGreaterThan(6);
    const run = newRun(5);
    expect(generateBoonOffer({ ...run, boutIndex: 1 })).not.toEqual(generateBoonOffer({ ...run, boutIndex: 2 }));
  });

  it('offers one Relic plus two distinct deck Boons, three cards for Add', () => {
    for (let seed = 0; seed < 40; seed++) {
      const offer = generateBoonOffer(newRun(seed));
      expect(offer).toHaveLength(3);
      expect(offer[0]!.kind).toBe('relic');
      const kinds = offer.slice(1).map((o) => o.kind);
      expect(new Set(kinds).size).toBe(2);
      for (const o of offer) if (o.kind === 'add') expect(new Set(o.cards).size).toBe(3);
    }
  });

  it('never offers an owned Relic', () => {
    const owned = RELICS.slice(0, 9).map((r) => r.id);
    for (let seed = 0; seed < 20; seed++) {
      const offer = generateBoonOffer({ ...newRun(seed), relics: owned });
      expect(offer[0]).toEqual({ kind: 'relic', relicId: RELICS[9]!.id });
    }
    const all = generateBoonOffer({ ...newRun(3), relics: RELICS.map((r) => r.id) });
    expect(all.some((o) => o.kind === 'relic')).toBe(false);
  });

  it('respects deck size limits for Remove', () => {
    const small = newRun(1, BLITZ.slice(0, TRIAL_MIN_DECK));
    for (let seed = 0; seed < 20; seed++) expect(generateBoonOffer({ ...small, seed }).some((o) => o.kind === 'remove')).toBe(false);
    expect(() => removeCardFromDeck(small.deck, small.deck[0]!)).toThrow();
  });

  it('weights added cards toward the deck Orders and respects copy limits', () => {
    let inOrder = 0;
    let total = 0;
    expect(deckOrders(BLITZ)).toEqual(['pyrebound']);
    const orders = deckOrders(OTHER);
    expect(orders).toEqual(['tideglass', 'gildspire']);
    for (let seed = 0; seed < 60; seed++) {
      const offer = generateBoonOffer(newRun(seed, OTHER));
      for (const o of offer) {
        if (o.kind !== 'add') continue;
        for (const id of o.cards) {
          expect(canAddCard(OTHER, id)).toBe(true);
          const order = getCard(id).order;
          total++;
          if (order === 'unbound' || (orders as string[]).includes(order)) inOrder++;
        }
      }
    }
    expect(total).toBeGreaterThan(30);
    // Off-Order cards are 2/3 of the catalog but should be a small minority of offers.
    expect(inOrder / total).toBeGreaterThan(0.75);
  });

  it('applies Add, Remove and Gild picks to the deck', () => {
    const run = recordBoutResult(newRun(), WIN, 1);
    const add = { ...run, boonOffer: [{ kind: 'add' as const, cards: ['unb-prism-wisp', 'pyre-kilnspark-imp', 'tide-glassmere-skimmer'] }] };
    const added = chooseBoon(add, 0, { cardId: 'unb-prism-wisp' });
    expect(added.deck).toHaveLength(BLITZ.length + 1);
    expect(copiesInDeck(added.deck, 'unb-prism-wisp')).toBe(1);
    expect(() => chooseBoon(add, 0, { cardId: 'pyre-zenith-brand' })).toThrow();

    const removed = chooseBoon({ ...run, boonOffer: [{ kind: 'remove' }] }, 0, { cardId: 'pyre-kilnspark-imp' });
    expect(removed.deck).toHaveLength(BLITZ.length - 1);
    expect(copiesInDeck(removed.deck, 'pyre-kilnspark-imp')).toBe(1);

    const gilded = chooseBoon({ ...run, boonOffer: [{ kind: 'gild' }] }, 0, { cardId: 'pyre-kilnspark-imp' });
    expect(gilded.deck).toHaveLength(BLITZ.length);
    expect(gilded.deck.filter(isGildedEntry)).toEqual(['pyre-kilnspark-imp+']);
    expect(gilded.log.at(-1)!.text).toBe('Gilded Kilnspark Imp');
  });

  it('a copy-capped card cannot be added (Gilded copies count)', () => {
    const deck = gildCardInDeck(BLITZ, 'pyre-kilnspark-imp');
    expect(copiesInDeck(deck, 'pyre-kilnspark-imp')).toBe(2);
    expect(canAddCard(deck, 'pyre-kilnspark-imp')).toBe(false);
    expect(canAddCard(deck, 'pyre-ignatra-crucible-queen')).toBe(false); // Mythic already in deck
  });
});

// ---------------------------------------------------------------- Gilded cards

describe('Gilded cards', () => {
  it('round-trip through deck entries without touching normal decks', () => {
    expect(parseDeckEntry('pyre-kilnspark-imp+')).toEqual({ cardId: 'pyre-kilnspark-imp', gilded: true });
    expect(parseDeckEntry('pyre-kilnspark-imp')).toEqual({ cardId: 'pyre-kilnspark-imp', gilded: false });
    expect(() => gildCardInDeck(['pyre-kilnspark-imp+'], 'pyre-kilnspark-imp+')).toThrow();
    // Normal decks: same deck code, no modifiers on the game state.
    expect(encodeDeckCode(BLITZ)).toBe(encodeDeckCode([...BLITZ]));
    expect(createGame({ seed: 3, decks: [[...BLITZ], [...OTHER]] }).modifiers).toBeUndefined();
  });

  it('Gilded card defs read +1 Power (units) / −1 cost (spells)', () => {
    const unit = getCard('pyre-kilnspark-imp');
    const spell = getCard('tide-chronomirror-echo');
    expect(gildedCardDef(unit).power).toBe((unit.power ?? 0) + 1);
    expect(gildedCardDef(unit).cost).toBe(unit.cost);
    expect(gildedCardDef(spell).cost).toBe(spell.cost - 1);
  });

  it('a Gilded unit deploys with +1 Power', () => {
    const deck = Array.from({ length: 24 }, () => 'thorn-mossback-sentry+');
    const s = modded({ seats: [{}, {}] }, [deck, [...OTHER]]);
    const card = s.players[0].hand[0]!;
    expect(s.modifiers!.gilded).toContain(card.instanceId);
    const r = applyAction(s, { type: 'play_unit', cardInstanceId: card.instanceId, shrine: 'verdant', slot: 'vanguard' });
    expect(r.state.players[0].board.verdant.vanguard!.power).toBe(2);
  });

  it('a Gilded spell costs 1 less (and stacks with Eclipse down to 1)', () => {
    const deck = Array.from({ length: 24 }, () => 'tide-chronomirror-echo+');
    const s = createGame({ seed: 4, decks: [deck, [...OTHER]] });
    const c = s.players[0].hand[0]!;
    expect(getCardCost(s, c.cardId, c.instanceId)).toBe(2);
    expect(getCardCost(s, c.cardId)).toBe(3);
    expect(getCardCost({ ...s, dial: 'eclipse' }, c.cardId, c.instanceId)).toBe(1);
    const started = modded({ seats: [{}, {}] }, [deck, [...OTHER]]);
    started.players[0].currentLoom = 2;
    started.players[0].attunement.tideglass = 1;
    const id = started.players[0].hand[0]!.instanceId;
    expect(getLegalActions(started).some((a) => a.type === 'play_spell' && a.cardInstanceId === id)).toBe(true);
  });
});

// ---------------------------------------------------------------- relics

describe('Relics', () => {
  it('has ten distinct relics with rules text', () => {
    expect(RELICS).toHaveLength(10);
    expect(new Set(RELICS.map((r) => r.id)).size).toBe(10);
    for (const r of RELICS) expect(r.text.length).toBeGreaterThan(10);
  });

  it('no relics → no player modifiers', () => {
    expect(relicModifiers([], BLITZ)).toEqual({ seat: {}, startDial: undefined });
  });

  it('Ember Hearth: start with +1 max Loom', () => {
    const s = modded(withRelics(['ember-hearth']));
    expect(s.players[0].maxLoom).toBe(2);
    expect(s.players[0].currentLoom).toBe(2);
    expect(s.players[1].maxLoom).toBe(1);
  });

  it('Cairn Ward: only the first unit deployed gains Aegis', () => {
    const s = clearBoard(modded(withRelics(['cairn-ward'])));
    const a = give(s, 0, 'thorn-mossback-sentry');
    const b = give(s, 0, 'thorn-mossback-sentry');
    const r1 = applyAction(s, { type: 'play_unit', cardInstanceId: a, shrine: 'verdant', slot: 'vanguard' });
    expect(r1.state.players[0].board.verdant.vanguard!.keywords).toContain('aegis');
    expect(types(r1.events)).toContain('KEYWORD_GAINED');
    const r2 = applyAction(r1.state, { type: 'play_unit', cardInstanceId: b, shrine: 'crown', slot: 'vanguard' });
    expect(r2.state.players[0].board.crown.vanguard!.keywords).not.toContain('aegis');
  });

  it('Sun-Sigil: the Sundial starts at Zenith and turns on from there', () => {
    const s = modded(withRelics(['sun-sigil']));
    expect(s.dial).toBe('zenith');
    const r = applyAction(applyAction(s, { type: 'end_turn' }).state, { type: 'end_turn' });
    expect(r.state.dial).toBe('eclipse');
  });

  it('Brass Ledger: Triad Convergence gives +1 more Radiance', () => {
    const plain = clearBoard(modded({ seats: [{}, {}] }));
    const ledger = clearBoard(modded(withRelics(['brass-ledger'])));
    for (const s of [plain, ledger]) {
      place(s, 'unb-prism-wisp', 0, 'verdant', 'vanguard');
      place(s, 'unb-prism-wisp', 0, 'crown', 'sanctum');
      place(s, 'unb-prism-wisp', 0, 'cinder', 'vanguard');
    }
    const a = applyAction(plain, { type: 'end_turn' }).state.players[0].radiance;
    const b = applyAction(ledger, { type: 'end_turn' }).state.players[0].radiance;
    expect(b).toBe(a + 1);
  });

  it("Gleaner's Satchel: one extra card in the opening hand", () => {
    const s = createGame({ seed: 9, decks: [[...BLITZ], [...OTHER]], modifiers: withRelics(['gleaners-satchel']) });
    const base = createGame({ seed: 9, decks: [[...BLITZ], [...OTHER]] });
    expect(s.players[0].hand.length).toBe(base.players[0].hand.length + 1);
    expect(s.players[1].hand.length).toBe(base.players[1].hand.length);
  });

  it('Dawnstone: start with 2 Radiance', () => {
    const s = modded(withRelics(['dawnstone']));
    expect(s.players[0].radiance).toBe(2);
    expect(s.players[1].radiance).toBe(0);
  });

  it('Tinder Pouch: the first Kindle each match draws a card, later ones do not', () => {
    /** Hand size after Kindling a lone Kilnspark Imp on two consecutive own turns. */
    const twoKindles = (mods: MatchModifiers): [number, number] => {
      let s = modded(mods);
      s.players[0].hand = [];
      const a = give(s, 0, 'pyre-kilnspark-imp');
      s = applyAction(s, { type: 'kindle', cardInstanceId: a }).state;
      const first = s.players[0].hand.length;
      s = applyAction(applyAction(s, { type: 'end_turn' }).state, { type: 'end_turn' }).state;
      s.players[0].hand = [];
      const b = give(s, 0, 'pyre-kilnspark-imp');
      s = applyAction(s, { type: 'kindle', cardInstanceId: b }).state;
      return [first, s.players[0].hand.length];
    };
    const plain = twoKindles({ seats: [{}, {}] });
    const pouch = twoKindles(withRelics(['tinder-pouch']));
    expect(pouch[0]).toBe(plain[0] + 1);
    expect(pouch[1]).toBe(plain[1]);
  });

  it('Spire Buckler: Vanguards deployed at the Crown Spire gain Armor 1', () => {
    const s = clearBoard(modded(withRelics(['spire-buckler'])));
    const a = give(s, 0, 'thorn-mossback-sentry');
    const b = give(s, 0, 'thorn-mossback-sentry');
    const c = give(s, 0, 'thorn-mossback-sentry');
    let st = applyAction(s, { type: 'play_unit', cardInstanceId: a, shrine: 'crown', slot: 'vanguard' }).state;
    st = applyAction(st, { type: 'play_unit', cardInstanceId: b, shrine: 'crown', slot: 'sanctum' }).state;
    st = applyAction(st, { type: 'play_unit', cardInstanceId: c, shrine: 'verdant', slot: 'vanguard' }).state;
    expect(st.players[0].board.crown.vanguard!.armor).toBe(1);
    expect(st.players[0].board.crown.sanctum!.armor).toBe(0);
    expect(st.players[0].board.verdant.vanguard!.armor).toBe(0);
  });

  it("Attuned Prism: +1 Attunement in the deck's main Order", () => {
    expect(deckMainOrder(BLITZ)).toBe('pyrebound');
    const s = modded(withRelics(['attuned-prism']));
    expect(s.players[0].attunement).toEqual({ pyrebound: 1, tideglass: 0, thornward: 0, gildspire: 0 });
    expect(s.players[1].attunement.pyrebound).toBe(0);
  });

  it('Cinder Brand: Scorch deals 2 damage', () => {
    const run = (mods: MatchModifiers) => {
      const s = clearBoard(modded(mods));
      place(s, 'unb-prism-wisp', 0, 'cinder', 'vanguard');
      place(s, 'thorn-cairnstone-golem', 1, 'crown', 'vanguard', { armor: 0, keywords: [] });
      const after = applyAction(s, { type: 'end_turn' }).state;
      return after.players[1].board.crown.vanguard?.vitality ?? 0;
    };
    const golemVit = getCard('thorn-cairnstone-golem').vitality!;
    expect(run({ seats: [{}, {}] })).toBe(golemVit - 1);
    expect(run(withRelics(['cinder-brand']))).toBe(golemVit - 2);
  });

  it('relics stack and compose into one modifier set', () => {
    const m = relicModifiers(['ember-hearth', 'dawnstone', 'sun-sigil', 'cairn-ward'], BLITZ);
    expect(m).toEqual({ seat: { bonusMaxLoom: 1, startRadiance: 2, firstUnitAegis: true }, startDial: 'zenith' });
  });
});

describe('Bout setup', () => {
  it('feeds the deck, relics and the Ascendant twist into createGame', () => {
    let run = newRun();
    run = { ...run, relics: ['dawnstone'], deck: gildCardInDeck(run.deck, 'pyre-kilnspark-imp') };
    const normal = boutSetup(run);
    expect(normal.ascendant).toBe(false);
    expect(normal.modifiers.seats[1]).toEqual({});
    expect(normal.modifiers.seats[0]).toEqual({ startRadiance: 2 });

    const final = boutSetup({ ...run, boutIndex: 4 });
    expect(final.wardenId).toBe('malakor');
    expect(final.ascendant).toBe(true);
    expect(final.modifiers.seats[1]).toEqual(ASCENDANT_SEAT);
    const g = createGame({ seed: final.seed, decks: [final.deck, [...OTHER]], modifiers: final.modifiers });
    expect(g.players[1].radiance).toBe(3);
    expect(g.players[1].hand.length).toBe(createGame({ seed: final.seed, decks: [final.deck, [...OTHER]] }).players[1].hand.length + 1);
    expect(g.players[0].radiance).toBe(2);
    expect(g.modifiers!.gilded).toHaveLength(1);
  });

  it('every catalog card can appear as a Gilded deck entry', () => {
    const deck = CARDS.slice(0, 24).map((c) => `${c.id}+`);
    const g = createGame({ seed: 1, decks: [deck, [...OTHER]] });
    expect(g.modifiers!.gilded).toHaveLength(24);
  });
});
