import { describe, expect, it } from 'vitest';
import { CARDS, STARTER_DECKS, WARDENS, decodeDeckCode, encodeDeckCode, getCard, validateDeck } from '../index';

const pyreDeck = STARTER_DECKS.find((d) => d.id === 'furnace-blitz')!.cards;

describe('validateDeck', () => {
  it('accepts a legal 24-card deck and reports its orders', () => {
    const r = validateDeck(pyreDeck);
    expect(r).toEqual({ valid: true, errors: [], orders: ['pyrebound'], totalCards: 24 });
  });

  it('rejects decks that are not exactly 24 cards', () => {
    expect(validateDeck(pyreDeck.slice(0, 23)).valid).toBe(false);
    expect(validateDeck([...pyreDeck, 'unb-relic-hound']).errors.join()).toMatch(/exactly 24/);
    expect(validateDeck([]).totalCards).toBe(0);
  });

  it('allows at most 2 non-unbound Orders, with Unbound free', () => {
    const three = [
      ...Array(2).fill('pyre-kilnspark-imp'),
      ...Array(2).fill('tide-glassmere-skimmer'),
      ...Array(2).fill('thorn-mossback-sentry'),
      ...pyreDeck.slice(0, 18),
    ];
    const r = validateDeck(three);
    expect(r.valid).toBe(false);
    expect(r.orders).toEqual(['pyrebound', 'thornward', 'tideglass']);
    expect(r.errors.some((e) => /at most 2 Orders/.test(e))).toBe(true);

    const withUnbound = validateDeck(STARTER_DECKS.find((d) => d.id === 'cinderbriar')!.cards.slice(0, 22).concat(['unb-prism-wisp', 'unb-prism-wisp']));
    expect(withUnbound.orders).toEqual(['pyrebound', 'thornward']);
  });

  it('caps commons/rares at 2 copies and mythics at 1', () => {
    const tooManyCommon = pyreDeck.slice(0, 23).concat('pyre-kilnspark-imp');
    const r1 = validateDeck(tooManyCommon);
    expect(r1.valid).toBe(false);
    expect(r1.errors.join()).toMatch(/Kilnspark Imp exceeds the common copy limit of 2/);

    const twoMythic = pyreDeck.filter((id) => id !== 'pyre-kilnspark-imp').concat(['pyre-ignatra-crucible-queen', 'unb-relic-hound']);
    expect(twoMythic).toHaveLength(24);
    const r2 = validateDeck(twoMythic);
    expect(r2.valid).toBe(false);
    expect(r2.errors.join()).toMatch(/mythic copy limit of 1/);
  });

  it('rejects unknown card ids', () => {
    const r = validateDeck([...pyreDeck.slice(0, 23), 'not-a-card']);
    expect(r.valid).toBe(false);
    expect(r.errors).toContain('Unknown card id: not-a-card');
  });

  it.each(STARTER_DECKS.map((d) => [d.name, d] as const))('starter deck %s is valid', (_name, deck) => {
    const r = validateDeck(deck.cards);
    expect(r.errors).toEqual([]);
    expect(r.valid).toBe(true);
    expect(r.orders).toEqual([...deck.orders].sort());
  });

  it('Sundial manipulation is woven into Mirror Eclipse, Sera and Malakor', () => {
    const count = (ids: readonly string[], id: string) => ids.filter((x) => x === id).length;
    expect(count(STARTER_DECKS.find((d) => d.id === 'mirror-eclipse')!.cards, 'unb-dialwrights-key')).toBe(2);
    expect(count(WARDENS.find((w) => w.id === 'sera')!.deck, 'unb-dialwrights-key')).toBe(2);
    const mal = WARDENS.find((w) => w.id === 'malakor')!.deck;
    expect(count(mal, 'unb-hourglass-drifter')).toBe(1);
    expect(count(mal, 'unb-gnomon-engine')).toBe(1);
  });

  it.each(WARDENS.map((w) => [w.name, w] as const))('warden deck %s is valid', (_name, w) => {
    const r = validateDeck(w.deck);
    expect(r.errors).toEqual([]);
    expect(r.orders).toEqual([...w.orders].sort());
  });
});

describe('starter decks & wardens metadata', () => {
  it('ships the 5 named starter decks', () => {
    expect(STARTER_DECKS.map((d) => d.name)).toEqual(['Furnace Blitz', 'Mirror Eclipse', 'Root & Spire', 'Cinderbriar', 'Tethered Dusk']);
  });

  it('gives Root & Spire, Cinderbriar and the Tethered Dusk showcase expansion cards', () => {
    const xpCount = (id: string) => STARTER_DECKS.find((d) => d.id === id)!.cards.filter((c) => getCard(c).set === 'eclipse').length;
    expect(xpCount('root-and-spire')).toBe(4);
    expect(xpCount('mirror-eclipse')).toBe(0);
    expect(xpCount('tethered-dusk')).toBeGreaterThanOrEqual(12);
    expect(xpCount('furnace-blitz')).toBe(0);
    expect(xpCount('cinderbriar')).toBe(2);
  });

  it('ships 5 distinct wardens with lore, quotes and rising difficulty', () => {
    expect(WARDENS.map((w) => `${w.name}, ${w.title}`)).toEqual([
      'Vaelen, Hearth-Apprentice',
      'Sera of the Glass Tide, Tactician of the Mirror Lake',
      'Bramble-Lord Oren, Keeper of the Verdant Cairn',
      'Morwen Ashglass, Heir of the Long Eclipse',
      'Archon Malakor, the Bell-Breaker',
    ]);
    expect(WARDENS.map((w) => w.tier)).toEqual(['standard', 'tactician', 'stalwart', 'zealot', 'master']);
    expect(WARDENS.map((w) => w.difficulty)).toEqual([1, 2, 3, 3, 4]);
    for (const w of WARDENS) {
      expect(w.lore.length).toBeGreaterThan(20);
      for (const q of Object.values(w.quotes)) expect(q.length).toBeGreaterThan(5);
    }
    // Oren is Thornward-mono (Unbound allowed).
    const oren = WARDENS.find((w) => w.id === 'oren')!;
    expect(new Set(oren.deck.map((id) => getCard(id).order).filter((o) => o !== 'unbound'))).toEqual(new Set(['thornward']));
    // Morwen is the expansion Warden: Pyrebound + Tideglass, built around Resonance and Tether.
    const morwen = WARDENS.find((w) => w.id === 'morwen')!;
    expect(morwen.set).toBe('eclipse');
    expect(new Set(morwen.deck.map((id) => getCard(id).order).filter((o) => o !== 'unbound'))).toEqual(new Set(['pyrebound', 'tideglass']));
    expect(morwen.deck.filter((id) => getCard(id).set === 'eclipse').length).toBeGreaterThanOrEqual(12);
  });
});

describe('deck codes', () => {
  it('round-trips every starter and warden deck', () => {
    for (const cards of [...STARTER_DECKS.map((d) => d.cards), ...WARDENS.map((w) => w.deck)]) {
      const code = encodeDeckCode(cards);
      expect(code).toMatch(/^CL1-[0-9a-z]{48}-[0-9a-z]$/);
      const decoded = decodeDeckCode(code);
      expect(decoded.ok).toBe(true);
      if (decoded.ok) expect([...decoded.cardIds].sort()).toEqual([...cards].sort());
    }
  });

  it('is deterministic and independent of card order', () => {
    const shuffled = [...pyreDeck].reverse();
    expect(encodeDeckCode(shuffled)).toBe(encodeDeckCode(pyreDeck));
  });

  it('distinguishes different decks', () => {
    expect(encodeDeckCode(STARTER_DECKS[0]!.cards)).not.toBe(encodeDeckCode(STARTER_DECKS[1]!.cards));
  });

  it('encodes every catalog card', () => {
    const all = CARDS.map((c) => c.id);
    const d = decodeDeckCode(encodeDeckCode(all));
    expect(d.ok && d.cardIds).toEqual(all);
  });

  it('throws when encoding unknown cards', () => {
    expect(() => encodeDeckCode(['nope'])).toThrow(/Unknown card/);
  });

  it.each([
    ['empty', ''],
    ['garbage', 'hello world'],
    ['wrong prefix', 'CL2-0001-0'],
    ['missing checksum', 'CL1-0001'],
    ['odd body', 'CL1-001-0'],
    ['uppercase', 'CL1-00AA-0'],
    ['out of range index', 'CL1-zz-0'],
  ])('rejects malformed code (%s)', (_label, code) => {
    expect(decodeDeckCode(code).ok).toBe(false);
  });

  it('rejects a tampered checksum or non-canonical order', () => {
    const code = encodeDeckCode(pyreDeck);
    const sum = code.slice(-1);
    const bad = code.slice(0, -1) + (sum === '0' ? '1' : '0');
    expect(decodeDeckCode(bad)).toEqual({ ok: false, error: 'Deck code checksum mismatch.' });
    expect(decodeDeckCode('CL1-0100-0').ok).toBe(false);
  });
});
