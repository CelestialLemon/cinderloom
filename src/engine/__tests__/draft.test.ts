import { describe, expect, it } from 'vitest';
import {
  ATTUNED_ORDERS,
  DRAFT_MYTHIC_ROUNDS,
  createDraft,
  getCard,
  getSuggestedOrderPairs,
  mulberry32,
  pickDraftPair,
  validateDeck,
  type AttunedOrder,
  type DraftState,
} from '../index';

const DUALS: [AttunedOrder, AttunedOrder][] = [];
for (let i = 0; i < ATTUNED_ORDERS.length; i++)
  for (let j = i + 1; j < ATTUNED_ORDERS.length; j++) DUALS.push([ATTUNED_ORDERS[i]!, ATTUNED_ORDERS[j]!]);

const cap = (id: string) => (getCard(id).rarity === 'mythic' ? 1 : 2);

/** Check every invariant of the current offer, then pick. */
function checkOffer(d: DraftState): void {
  expect(d.options).not.toBeNull();
  const keys = d.options!.map(([a, b]) => [a, b].sort().join('|'));
  expect(new Set(keys).size).toBe(3);
  for (const pair of d.options!) {
    for (const id of new Set(pair)) {
      const def = getCard(id);
      expect(def.order === 'unbound' || d.orders.includes(def.order as AttunedOrder)).toBe(true);
      const already = d.pickedCardIds.filter((x) => x === id).length;
      const inPair = pair.filter((x) => x === id).length;
      expect(already + inPair).toBeLessThanOrEqual(cap(id));
    }
  }
}

function runDraft(orders: [AttunedOrder, AttunedOrder] | [AttunedOrder], seed: number, choose: (round: number) => 0 | 1 | 2): DraftState {
  let d = createDraft(orders, seed);
  for (let round = 1; round <= 12; round++) {
    expect(d.round).toBe(round);
    expect(d.completed).toBe(false);
    checkOffer(d);
    d = pickDraftPair(d, choose(round));
  }
  return d;
}

describe('Sanctum Draft', () => {
  it('creates a 12-round draft with three pair options', () => {
    const d = createDraft(['pyrebound'], 42);
    expect(d).toMatchObject({ orders: ['pyrebound'], seed: 42, round: 1, totalRounds: 12, pickedCardIds: [], completed: false });
    expect(d.options).toHaveLength(3);
    for (const p of d.options!) expect(p).toHaveLength(2);
  });

  it.each(ATTUNED_ORDERS.map((o) => [o] as const))('mono-Order %s drafts always yield a legal 24-card deck', (order) => {
    for (let seed = 1; seed <= 25; seed++) {
      const rng = mulberry32(seed * 13);
      const d = runDraft([order], seed, () => Math.floor(rng() * 3) as 0 | 1 | 2);
      expect(d.completed).toBe(true);
      expect(d.options).toBeNull();
      expect(d.pickedCardIds).toHaveLength(24);
      const v = validateDeck(d.pickedCardIds);
      expect(v.errors).toEqual([]);
      expect(v.valid).toBe(true);
      expect(v.orders.every((o) => o === order)).toBe(true);
    }
  });

  it.each(DUALS.map((p) => [p.join('+'), p] as const))('dual-Order %s drafts always yield a legal 24-card deck', (_n, orders) => {
    for (let seed = 1; seed <= 25; seed++) {
      const rng = mulberry32(seed * 7 + 3);
      const d = runDraft(orders, seed, () => Math.floor(rng() * 3) as 0 | 1 | 2);
      const v = validateDeck(d.pickedCardIds);
      expect(v.valid, v.errors.join('; ')).toBe(true);
      expect(v.orders.every((o) => orders.includes(o as AttunedOrder))).toBe(true);
    }
  });

  it('greedy Mythic-hoarding picks still never break copy limits', () => {
    for (const orders of [['gildspire'], ['pyrebound', 'tideglass']] as const) {
      for (let seed = 1; seed <= 20; seed++) {
        let d = createDraft([...orders] as [AttunedOrder] | [AttunedOrder, AttunedOrder], seed);
        while (!d.completed) {
          checkOffer(d);
          const score = (i: number) => d.options![i]!.filter((id) => getCard(id).rarity === 'mythic').length;
          const best = ([0, 1, 2] as const).reduce((a, b) => (score(b) > score(a) ? b : a));
          d = pickDraftPair(d, best);
        }
        expect(validateDeck(d.pickedCardIds).valid).toBe(true);
      }
    }
  });

  it('rounds 6 and 12 offer a Mythic in every pair', () => {
    expect(DRAFT_MYTHIC_ROUNDS).toEqual([6, 12]);
    for (const orders of [['thornward'], ['gildspire', 'pyrebound'], ['tideglass', 'thornward']] as const) {
      for (let seed = 1; seed <= 30; seed++) {
        let d = createDraft([...orders] as [AttunedOrder] | [AttunedOrder, AttunedOrder], seed);
        // Avoid Mythics outside the Mythic rounds so the pool is never exhausted.
        while (!d.completed) {
          if (DRAFT_MYTHIC_ROUNDS.includes(d.round)) {
            for (const pair of d.options!) expect(pair.some((id) => getCard(id).rarity === 'mythic'), `seed ${seed} round ${d.round}`).toBe(true);
          }
          const mythics = (i: number) => d.options![i]!.filter((id) => getCard(id).rarity === 'mythic').length;
          const pick = ([0, 1, 2] as const).reduce((a, b) => (mythics(b) < mythics(a) ? b : a));
          d = pickDraftPair(d, pick);
        }
      }
    }
  });

  it('is deterministic for the same seed and picks, and varies with the seed', () => {
    const a = runDraft(['gildspire', 'tideglass'], 99, (r) => (r % 3) as 0 | 1 | 2);
    const b = runDraft(['gildspire', 'tideglass'], 99, (r) => (r % 3) as 0 | 1 | 2);
    expect(b).toEqual(a);
    const c = runDraft(['gildspire', 'tideglass'], 100, (r) => (r % 3) as 0 | 1 | 2);
    expect(c.pickedCardIds).not.toEqual(a.pickedCardIds);
    expect(createDraft(['pyrebound'], 5).options).toEqual(createDraft(['pyrebound'], 5).options);
  });

  it('pickDraftPair is a pure transition', () => {
    const d = createDraft(['thornward'], 3);
    const snapshot = structuredClone(d);
    const next = pickDraftPair(d, 1);
    expect(d).toEqual(snapshot);
    expect(next.round).toBe(2);
    expect(next.pickedCardIds).toEqual([...d.options![1]]);
  });

  it('marks completion after round 12 and rejects further picks', () => {
    const d = runDraft(['pyrebound'], 8, () => 0);
    expect(d.completed).toBe(true);
    expect(d.options).toBeNull();
    expect(d.round).toBe(12);
    expect(() => pickDraftPair(d, 0)).toThrow(/complete/);
  });

  it('rejects invalid Order selections', () => {
    expect(() => createDraft([] as unknown as [AttunedOrder], 1)).toThrow();
  });

  it('exposes suggested Order presets that all draft cleanly', () => {
    const presets = getSuggestedOrderPairs();
    expect(presets.length).toBeGreaterThanOrEqual(8);
    expect(new Set(presets.map((p) => p.id)).size).toBe(presets.length);
    for (const p of presets) {
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.tagline.length).toBeGreaterThan(0);
      expect(p.orders.length).toBeGreaterThanOrEqual(1);
      expect(p.orders.length).toBeLessThanOrEqual(2);
      const d = runDraft(p.orders, 1, () => 2);
      expect(validateDeck(d.pickedCardIds).valid).toBe(true);
    }
  });
});
