// Cinderloom — Sanctum Trial: a single-player gauntlet run.
//
// A run takes one deck up a five-bout ladder of Wardens: Vaelen, then two of Sera,
// Oren and Morwen (chosen and ordered by the seed), then Malakor, then Malakor again as the
// Ascendant (who starts with 3 Radiance and an extra opening card). Lose once
// and the run ends, unless you spend the run's single Ember of Second Chance to
// replay that bout. After each win you take one of up to three Boons: a Relic
// (a run-long passive), a new card, removing a card, or Gilding a card.
//
// Everything here is pure and deterministic: boon offers are derived from the
// run seed and bout index only, so the same run always sees the same offers.

import { CARDS, getCard, hasCard } from './cards';
import { GILDED_SUFFIX, gildEntry, parseDeckEntry } from './modifiers';
import { mulberry32Step, normalizeSeed } from './rng';
import { ATTUNED_ORDERS, type AttunedOrder, type CardDef, type MatchModifiers, type SeatModifiers } from './types';

// ---------------------------------------------------------------- relics

export type RelicId = 'ember-hearth' | 'cairn-ward' | 'sun-sigil' | 'brass-ledger' | 'gleaners-satchel' | 'dawnstone' | 'tinder-pouch' | 'spire-buckler' | 'attuned-prism' | 'cinder-brand';

export interface RelicDef {
  id: RelicId;
  name: string;
  /** Exact rules text. */
  text: string;
  flavor: string;
  /** Accent colour for the icon. */
  color: string;
}

export const RELICS: readonly RelicDef[] = [
  { id: 'ember-hearth', name: 'Ember Hearth', text: 'Start each match with +1 max Loom.', flavor: 'A coal that never quite goes out.', color: '#fb923c' },
  { id: 'cairn-ward', name: 'Cairn Ward', text: 'The first unit you deploy each match gains Aegis.', flavor: 'Stacked stones remember who stood first.', color: '#7dd3fc' },
  { id: 'sun-sigil', name: 'Sun-Sigil', text: 'The Sundial starts each match at Zenith (for both players).', flavor: 'Noon, whenever you arrive.', color: '#fde047' },
  { id: 'brass-ledger', name: 'Brass Ledger', text: 'Triad Convergence gives you +1 more Radiance.', flavor: 'Three columns, all in your favour.', color: '#e8c97a' },
  { id: 'gleaners-satchel', name: "Gleaner's Satchel", text: 'Draw 1 extra card in your opening hand.', flavor: 'Deep pockets, deeper plans.', color: '#a3e635' },
  { id: 'dawnstone', name: 'Dawnstone', text: 'Start each match with 2 Radiance.', flavor: 'It glows before the sun does.', color: '#fcd34d' },
  { id: 'tinder-pouch', name: 'Tinder Pouch', text: 'The first time you Kindle each match, draw a card.', flavor: 'Dry moss, flint, and a spare idea.', color: '#f97316' },
  { id: 'spire-buckler', name: 'Spire Buckler', text: 'Vanguards you deploy at the Crown Spire gain Armor 1.', flavor: 'Hammered from a fallen bell.', color: '#cbd5e1' },
  { id: 'attuned-prism', name: 'Attuned Prism', text: "Start each match with +1 Attunement in your deck's main Order.", flavor: 'It bends light toward what you love.', color: '#c4b5fd' },
  { id: 'cinder-brand', name: 'Cinder Brand', text: 'Your Scorch blessing deals 2 damage instead of 1.', flavor: 'The Vault burns hotter for the faithful.', color: '#f43f5e' },
];

const RELIC_IDS = new Set<string>(RELICS.map((r) => r.id));

export function getRelic(id: RelicId): RelicDef {
  const r = RELICS.find((x) => x.id === id);
  if (!r) throw new Error(`Unknown relic: ${id}`);
  return r;
}

/** The attuned Order with the most cards in the deck (ties: catalog Order order). Null for all-Unbound decks. */
export function deckMainOrder(deck: readonly string[]): AttunedOrder | null {
  const counts = new Map<AttunedOrder, number>();
  for (const e of deck) {
    const o = getCard(parseDeckEntry(e).cardId).order;
    if (o !== 'unbound') counts.set(o, (counts.get(o) ?? 0) + 1);
  }
  let best: AttunedOrder | null = null;
  for (const o of ATTUNED_ORDERS) if ((counts.get(o) ?? 0) > (best ? counts.get(best)! : 0)) best = o;
  return best;
}

/** Fold a set of relics into the player's seat modifiers (plus match-wide ones such as the start dial). */
export function relicModifiers(relics: readonly RelicId[], deck: readonly string[]): { seat: SeatModifiers; startDial?: 'zenith' } {
  const seat: SeatModifiers = {};
  let startDial: 'zenith' | undefined;
  const add = (k: 'bonusMaxLoom' | 'openingHandBonus' | 'startRadiance' | 'firstKindleDraw' | 'triadBonus' | 'scorchBonus' | 'crownVanguardArmor', n: number) => {
    seat[k] = (seat[k] ?? 0) + n;
  };
  for (const id of relics) {
    switch (id) {
      case 'ember-hearth':
        add('bonusMaxLoom', 1);
        break;
      case 'cairn-ward':
        seat.firstUnitAegis = true;
        break;
      case 'sun-sigil':
        startDial = 'zenith';
        break;
      case 'brass-ledger':
        add('triadBonus', 1);
        break;
      case 'gleaners-satchel':
        add('openingHandBonus', 1);
        break;
      case 'dawnstone':
        add('startRadiance', 2);
        break;
      case 'tinder-pouch':
        add('firstKindleDraw', 1);
        break;
      case 'spire-buckler':
        add('crownVanguardArmor', 1);
        break;
      case 'attuned-prism': {
        const o = deckMainOrder(deck);
        if (o) seat.startAttunement = { ...seat.startAttunement, [o]: (seat.startAttunement?.[o] ?? 0) + 1 };
        break;
      }
      case 'cinder-brand':
        add('scorchBonus', 1);
        break;
    }
  }
  return { seat, startDial };
}

// ---------------------------------------------------------------- ladder

export interface TrialBout {
  wardenId: string;
  /** The final bout: the Warden fights with the Ascendant twist. */
  ascendant: boolean;
}

export const TRIAL_BOUTS = 5;
/** The Ascendant twist for the final bout. */
export const ASCENDANT_SEAT: Readonly<SeatModifiers> = { startRadiance: 3, openingHandBonus: 1 };
export const ASCENDANT_TEXT = 'Ascendant: Malakor starts with 3 Radiance and 1 extra card in his opening hand.';
export const TRIAL_EMBERS = 1;
export const TRIAL_MIN_DECK = 18;
export const TRIAL_MAX_DECK = 32;

/** The mid-ladder pool: bouts 2 and 3 are two of these three Wardens, chosen and ordered by the run seed. */
export const TRIAL_MIDDLE_WARDENS: readonly string[] = ['sera', 'oren', 'morwen'];

/** Vaelen → two of Sera / Oren / Morwen (from the seed) → Malakor → Ascendant Malakor. */
export function buildLadder(seed: number): TrialBout[] {
  const [r] = mulberry32Step(normalizeSeed(seed ^ 0x51a7));
  // Six ordered pairs of the three mid-tier Wardens, one picked uniformly.
  const pool = TRIAL_MIDDLE_WARDENS;
  const k = Math.min(5, Math.floor(r * 6));
  const first = pool[Math.floor(k / 2)]!;
  const rest = pool.filter((id) => id !== first);
  const middle = [first, rest[k % 2]!];
  return [
    { wardenId: 'vaelen', ascendant: false },
    { wardenId: middle[0]!, ascendant: false },
    { wardenId: middle[1]!, ascendant: false },
    { wardenId: 'malakor', ascendant: false },
    { wardenId: 'malakor', ascendant: true },
  ];
}

// ---------------------------------------------------------------- boons

export type BoonOption = { kind: 'relic'; relicId: RelicId } | { kind: 'add'; cards: string[] } | { kind: 'remove' } | { kind: 'gild' };

export type BoonKind = BoonOption['kind'];

/** The player's follow-up pick for a Boon: the card to add, remove or Gild. */
export interface BoonPick {
  cardId?: string;
}

// ---------------------------------------------------------------- run state

export type TrialStage = 'map' | 'boon' | 'ember' | 'victory' | 'defeat';
export type TrialOrigin = 'starter' | 'draft' | 'saved';

export interface TrialBoutResult {
  wardenId: string;
  ascendant: boolean;
  won: boolean;
  turns: number;
  playerRadiance: number;
  aiRadiance: number;
  /** The player left the bout before it ended; it counts as a loss. */
  forfeit?: boolean;
}

export interface TrialLogEntry {
  /** Bout index the boon followed. */
  bout: number;
  text: string;
}

export interface TrialRun {
  version: 1;
  id: string;
  seed: number;
  startedAt: number;
  endedAt?: number;
  deckName: string;
  origin: TrialOrigin;
  /** Deck entries; Gilded copies carry the `+` suffix. */
  deck: string[];
  relics: RelicId[];
  ladder: TrialBout[];
  /** Index of the current (next unplayed / being played) bout. */
  boutIndex: number;
  stage: TrialStage;
  boonOffer: BoonOption[] | null;
  embers: number;
  results: TrialBoutResult[];
  log: TrialLogEntry[];
  /**
   * Set when the current bout's battle starts and cleared when its result is
   * recorded. Still set on the next load (the player left or reloaded mid-bout)
   * means the bout is forfeited — see {@link forfeitBout}.
   */
  boutInProgress?: boolean;
}

export interface StartTrialOptions {
  id: string;
  seed: number;
  deck: readonly string[];
  deckName: string;
  origin: TrialOrigin;
  now: number;
}

export function startTrialRun(opts: StartTrialOptions): TrialRun {
  for (const e of opts.deck) if (!hasCard(parseDeckEntry(e).cardId)) throw new Error(`Unknown card id in Trial deck: ${e}`);
  return {
    version: 1,
    id: opts.id,
    seed: opts.seed >>> 0,
    startedAt: opts.now,
    deckName: opts.deckName,
    origin: opts.origin,
    deck: [...opts.deck],
    relics: [],
    ladder: buildLadder(opts.seed),
    boutIndex: 0,
    stage: 'map',
    boonOffer: null,
    embers: TRIAL_EMBERS,
    results: [],
    log: [],
  };
}

export function currentBout(run: TrialRun): TrialBout {
  return run.ladder[Math.min(run.boutIndex, run.ladder.length - 1)]!;
}

export function boutsWon(run: TrialRun): number {
  return run.results.filter((r) => r.won).length;
}

export interface BoutSetup {
  wardenId: string;
  ascendant: boolean;
  deck: string[];
  modifiers: MatchModifiers;
  /** Deterministic match seed for this attempt. */
  seed: number;
}

/** Everything the battle screen needs to start the current bout. */
export function boutSetup(run: TrialRun): BoutSetup {
  const bout = currentBout(run);
  const { seat, startDial } = relicModifiers(run.relics, run.deck);
  const modifiers: MatchModifiers = { seats: [seat, bout.ascendant ? { ...ASCENDANT_SEAT } : {}] };
  if (startDial) modifiers.startDial = startDial;
  const attempt = run.results.length;
  return { wardenId: bout.wardenId, ascendant: bout.ascendant, deck: [...run.deck], modifiers, seed: (Math.imul(run.seed ^ 0x2c1b3c6d, 31) + run.boutIndex * 7919 + attempt * 104729) >>> 0 };
}

/** Mark the current bout as started (so leaving it without a result forfeits it). */
export function beginBout(run: TrialRun): TrialRun {
  if (run.stage !== 'map') throw new Error('No bout is ready to start.');
  return { ...run, boutInProgress: true };
}

/**
 * The player left a started bout without a result (Leave, reload, closed tab):
 * it counts as a loss. An unspent Ember of Second Chance is spent automatically
 * and the bout is offered again; with no Ember the run ends. No-op when no bout
 * is in progress.
 */
export function forfeitBout(run: TrialRun, now: number): TrialRun {
  if (!run.boutInProgress || run.stage !== 'map') return run;
  const lost = recordBoutResult(run, { won: false, turns: 0, playerRadiance: 0, aiRadiance: 0, forfeit: true }, now);
  return lost.stage === 'ember' ? useEmber(lost) : lost;
}

/** The last bout was forfeited (for the "Bout forfeited" notice). */
export function lastBoutForfeited(run: TrialRun): boolean {
  return run.results.at(-1)?.forfeit === true;
}

/** Record a finished bout. Wins lead to a Boon (or victory); losses to the Ember choice (or defeat). */
export function recordBoutResult(run: TrialRun, result: Omit<TrialBoutResult, 'wardenId' | 'ascendant'>, now: number): TrialRun {
  if (run.stage !== 'map') throw new Error('No bout is in progress.');
  const bout = currentBout(run);
  const results = [...run.results, { ...result, wardenId: bout.wardenId, ascendant: bout.ascendant }];
  run = { ...run, boutInProgress: false };
  if (result.won) {
    if (run.boutIndex >= run.ladder.length - 1) return { ...run, results, stage: 'victory', endedAt: now, boonOffer: null };
    const next = { ...run, results };
    return { ...next, stage: 'boon', boonOffer: generateBoonOffer(next) };
  }
  if (run.embers > 0) return { ...run, results, stage: 'ember' };
  return { ...run, results, stage: 'defeat', endedAt: now };
}

/** Spend the Ember of Second Chance to replay the bout just lost. */
export function useEmber(run: TrialRun): TrialRun {
  if (run.stage !== 'ember' || run.embers <= 0) throw new Error('No Ember to spend.');
  return { ...run, embers: run.embers - 1, stage: 'map' };
}

/** Decline the Ember (or end the run after a loss). */
export function acceptDefeat(run: TrialRun, now: number): TrialRun {
  if (run.stage !== 'ember') throw new Error('The run has not been lost.');
  return { ...run, stage: 'defeat', endedAt: now };
}

// ---------------------------------------------------------------- deck editing

const baseId = (entry: string): string => parseDeckEntry(entry).cardId;
const copyCap = (def: CardDef): number => (def.rarity === 'mythic' ? 1 : 2);

export function copiesInDeck(deck: readonly string[], cardId: string): number {
  return deck.reduce((n, e) => n + (baseId(e) === cardId ? 1 : 0), 0);
}

/** Can this card be added without breaking the copy limits (Mythic 1, others 2)? */
export function canAddCard(deck: readonly string[], cardId: string): boolean {
  return hasCard(cardId) && copiesInDeck(deck, cardId) < copyCap(getCard(cardId)) && deck.length < TRIAL_MAX_DECK;
}

export function addCardToDeck(deck: readonly string[], cardId: string): string[] {
  if (!canAddCard(deck, cardId)) throw new Error(`Cannot add ${cardId}.`);
  return [...deck, cardId];
}

/** Remove one copy of an entry (exact match, so `id+` removes a Gilded copy). */
export function removeCardFromDeck(deck: readonly string[], entry: string): string[] {
  if (deck.length <= TRIAL_MIN_DECK) throw new Error('The Trial deck is already at its minimum size.');
  const i = deck.indexOf(entry);
  if (i < 0) throw new Error(`${entry} is not in the deck.`);
  return [...deck.slice(0, i), ...deck.slice(i + 1)];
}

/** Gild one un-Gilded copy of a card. */
export function gildCardInDeck(deck: readonly string[], cardId: string): string[] {
  const i = deck.indexOf(cardId);
  if (i < 0 || cardId.endsWith(GILDED_SUFFIX)) throw new Error(`No un-Gilded ${cardId} in the deck.`);
  const out = [...deck];
  out[i] = gildEntry(cardId);
  return out;
}

export const isGildedEntry = (entry: string): boolean => parseDeckEntry(entry).gilded;

/** The Orders the deck is built around (attuned Orders with at least 3 cards). */
export function deckOrders(deck: readonly string[]): AttunedOrder[] {
  const counts = new Map<AttunedOrder, number>();
  for (const e of deck) {
    const o = getCard(baseId(e)).order;
    if (o !== 'unbound') counts.set(o, (counts.get(o) ?? 0) + 1);
  }
  return ATTUNED_ORDERS.filter((o) => (counts.get(o) ?? 0) >= 3);
}

// ---------------------------------------------------------------- boon generation

interface Rng {
  state: number;
}

function rand(r: Rng): number {
  const [v, next] = mulberry32Step(r.state);
  r.state = next;
  return v;
}

function weighted<T>(r: Rng, items: readonly T[], weights: readonly number[]): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let x = rand(r) * total;
  for (let i = 0; i < items.length; i++) {
    x -= weights[i]!;
    if (x < 0) return i;
  }
  return items.length - 1;
}

/** Card-offer weight: strongly favours the deck's Orders, then Unbound; rarer cards grow likelier up the ladder. */
export function addCardWeight(def: CardDef, orders: readonly AttunedOrder[], boutIndex: number): number {
  const orderW = def.order === 'unbound' ? 2 : orders.includes(def.order as AttunedOrder) ? 6 : 0.25;
  const rarityW = def.rarity === 'common' ? 3 : def.rarity === 'rare' ? 2 + boutIndex * 0.25 : 0.6 + boutIndex * 0.35;
  return orderW * rarityW;
}

/** Three distinct addable cards, weighted toward the deck's Orders. */
export function rollCardChoices(deck: readonly string[], boutIndex: number, r: Rng, count = 3): string[] {
  const orders = deckOrders(deck);
  let pool = CARDS.filter((c) => canAddCard(deck, c.id));
  const out: string[] = [];
  while (out.length < count && pool.length > 0) {
    const i = weighted(
      r,
      pool,
      pool.map((c) => addCardWeight(c, orders, boutIndex)),
    );
    out.push(pool[i]!.id);
    pool = pool.filter((_, j) => j !== i);
  }
  return out;
}

/** Deterministic Boon offer for the bout just won: one Relic (when any remain) plus two of add / remove / Gild. */
export function generateBoonOffer(run: TrialRun): BoonOption[] {
  const r: Rng = { state: normalizeSeed((run.seed ^ Math.imul(run.boutIndex + 1, 0x9e3779b1)) >>> 0) };
  const out: BoonOption[] = [];
  const freeRelics = RELICS.filter((x) => !run.relics.includes(x.id));
  if (freeRelics.length > 0) out.push({ kind: 'relic', relicId: freeRelics[Math.floor(rand(r) * freeRelics.length)]!.id });

  const candidates: Array<['add' | 'remove' | 'gild', number, boolean]> = [
    ['add', 3, run.deck.length < TRIAL_MAX_DECK],
    ['gild', 3, run.deck.some((e) => !isGildedEntry(e))],
    ['remove', 2, run.deck.length > TRIAL_MIN_DECK],
  ];
  const kinds = candidates.filter((c) => c[2]).map((c) => c[0]);
  const weights = candidates.filter((c) => c[2]).map((c) => c[1]);
  while (out.length < 3 && kinds.length > 0) {
    const i = weighted(r, kinds, weights);
    const k = kinds[i]!;
    kinds.splice(i, 1);
    weights.splice(i, 1);
    out.push(k === 'add' ? { kind: 'add', cards: rollCardChoices(run.deck, run.boutIndex, r) } : { kind: k });
  }
  // A second Relic fills the row when the deck cannot be edited further.
  if (out.length < 3 && freeRelics.length > 1) {
    const rest = freeRelics.filter((x) => !out.some((o) => o.kind === 'relic' && o.relicId === x.id));
    out.push({ kind: 'relic', relicId: rest[Math.floor(rand(r) * rest.length)]!.id });
  }
  return out;
}

/** Human-readable label for a Boon option (used in the run log). */
export function describeBoon(option: BoonOption, pick?: BoonPick): string {
  switch (option.kind) {
    case 'relic':
      return `Took the ${getRelic(option.relicId).name}`;
    case 'add':
      return pick?.cardId ? `Added ${getCard(baseId(pick.cardId)).name}` : 'Add a card';
    case 'remove':
      return pick?.cardId ? `Removed ${getCard(baseId(pick.cardId)).name}${isGildedEntry(pick.cardId) ? ' (Gilded)' : ''}` : 'Remove a card';
    case 'gild':
      return pick?.cardId ? `Gilded ${getCard(baseId(pick.cardId)).name}` : 'Gild a card';
  }
}

/** Take one of the offered Boons and advance to the next bout. */
export function chooseBoon(run: TrialRun, optionIndex: number, pick: BoonPick = {}): TrialRun {
  if (run.stage !== 'boon' || !run.boonOffer) throw new Error('No Boon is on offer.');
  const option = run.boonOffer[optionIndex];
  if (!option) throw new Error(`Invalid Boon option: ${optionIndex}`);
  let { deck, relics } = run;
  switch (option.kind) {
    case 'relic':
      relics = [...relics, option.relicId];
      break;
    case 'add':
      if (!pick.cardId || !option.cards.includes(pick.cardId)) throw new Error('Pick one of the offered cards.');
      deck = addCardToDeck(deck, pick.cardId);
      break;
    case 'remove':
      if (!pick.cardId) throw new Error('Pick a card to remove.');
      deck = removeCardFromDeck(deck, pick.cardId);
      break;
    case 'gild':
      if (!pick.cardId) throw new Error('Pick a card to Gild.');
      deck = gildCardInDeck(deck, pick.cardId);
      break;
  }
  return advance({ ...run, deck, relics }, describeBoon(option, pick));
}

/** Pass on every Boon this time. */
export function skipBoon(run: TrialRun): TrialRun {
  if (run.stage !== 'boon') throw new Error('No Boon is on offer.');
  return advance(run, 'Passed on the Boons');
}

function advance(run: TrialRun, text: string): TrialRun {
  return { ...run, log: [...run.log, { bout: run.boutIndex, text }], boonOffer: null, boutIndex: run.boutIndex + 1, stage: 'map' };
}

// ---------------------------------------------------------------- summary & validation

export interface TrialSummary {
  boutsWon: number;
  totalBouts: number;
  victory: boolean;
  turns: number;
  radiance: number;
  relics: number;
  gilded: number;
  deckSize: number;
  embersSpent: number;
}

export function summarizeRun(run: TrialRun): TrialSummary {
  return {
    boutsWon: boutsWon(run),
    totalBouts: run.ladder.length,
    victory: run.stage === 'victory',
    turns: run.results.reduce((n, r) => n + r.turns, 0),
    radiance: run.results.reduce((n, r) => n + r.playerRadiance, 0),
    relics: run.relics.length,
    gilded: run.deck.filter(isGildedEntry).length,
    deckSize: run.deck.length,
    embersSpent: TRIAL_EMBERS - run.embers,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';

/** Shape check for a run loaded from storage (rejects unknown cards / relics). */
export function isTrialRun(v: unknown): v is TrialRun {
  if (!isObj(v) || v.version !== 1) return false;
  const stages: readonly string[] = ['map', 'boon', 'ember', 'victory', 'defeat'];
  if (typeof v.id !== 'string' || typeof v.seed !== 'number' || typeof v.deckName !== 'string' || typeof v.startedAt !== 'number') return false;
  if (typeof v.boutIndex !== 'number' || typeof v.embers !== 'number' || !stages.includes(v.stage as string)) return false;
  if (!Array.isArray(v.deck) || !v.deck.every((e) => typeof e === 'string' && hasCard(parseDeckEntry(e).cardId))) return false;
  if (!Array.isArray(v.relics) || !v.relics.every((r) => typeof r === 'string' && RELIC_IDS.has(r))) return false;
  if (!Array.isArray(v.ladder) || v.ladder.length !== TRIAL_BOUTS || !v.ladder.every((b) => isObj(b) && typeof b.wardenId === 'string')) return false;
  if (!Array.isArray(v.results) || !Array.isArray(v.log)) return false;
  if (v.boonOffer !== null && !Array.isArray(v.boonOffer)) return false;
  if (v.boutInProgress !== undefined && typeof v.boutInProgress !== 'boolean') return false;
  return v.boutIndex >= 0 && v.boutIndex < TRIAL_BOUTS;
}
