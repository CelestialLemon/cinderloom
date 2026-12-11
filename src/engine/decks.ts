// Deck validation, shareable deck codes, starter decks and AI Wardens.

import { CARDS, cardIndex, getCard, hasCard } from './cards';
import { DECK_SIZE, type CardSet, type Order } from './types';

export interface DeckValidation {
  valid: boolean;
  errors: string[];
  orders: Order[];
  totalCards: number;
}

export const MAX_DECK_ORDERS = 2;

export function validateDeck(cardIds: readonly string[]): DeckValidation {
  const errors: string[] = [];
  const counts = new Map<string, number>();
  const orders = new Set<Order>();
  for (const id of cardIds) {
    if (!hasCard(id)) {
      errors.push(`Unknown card id: ${id}`);
      continue;
    }
    counts.set(id, (counts.get(id) ?? 0) + 1);
    const o = getCard(id).order;
    if (o !== 'unbound') orders.add(o);
  }
  if (cardIds.length !== DECK_SIZE) errors.push(`Deck must contain exactly ${DECK_SIZE} cards (found ${cardIds.length}).`);
  if (orders.size > MAX_DECK_ORDERS) errors.push(`Deck may include at most ${MAX_DECK_ORDERS} Orders besides Unbound (found ${orders.size}).`);
  for (const [id, n] of counts) {
    const def = getCard(id);
    const cap = def.rarity === 'mythic' ? 1 : 2;
    if (n > cap) errors.push(`${def.name} exceeds the ${def.rarity} copy limit of ${cap} (found ${n}).`);
  }
  return { valid: errors.length === 0, errors, orders: [...orders].sort(), totalCards: cardIds.length };
}

// ---------------------------------------------------------------- deck codes
//
// Format: "CL1-" + sorted catalog indices (2 base-36 chars each) + "-" + checksum
// (1 base-36 char). Sorting makes the code independent of list order.

const CODE_PREFIX = 'CL1-';

function checksum(indices: readonly number[]): string {
  let sum = 0;
  indices.forEach((v, i) => (sum = (sum + (i + 1) * (v + 7)) % 36));
  return sum.toString(36);
}

export function encodeDeckCode(cardIds: readonly string[]): string {
  const indices = cardIds.map((id) => {
    const i = cardIndex(id);
    if (i < 0) throw new Error(`Unknown card id: ${id}`);
    return i;
  });
  indices.sort((a, b) => a - b);
  const body = indices.map((i) => i.toString(36).padStart(2, '0')).join('');
  return `${CODE_PREFIX}${body}-${checksum(indices)}`;
}

export type DecodeResult = { ok: true; cardIds: string[] } | { ok: false; error: string };

export function decodeDeckCode(code: string): DecodeResult {
  if (typeof code !== 'string') return { ok: false, error: 'Deck code must be a string.' };
  const trimmed = code.trim();
  const match = /^CL1-([0-9a-z]*)-([0-9a-z])$/.exec(trimmed);
  if (!match) return { ok: false, error: 'Malformed deck code.' };
  const body = match[1]!;
  if (body.length === 0 || body.length % 2 !== 0) return { ok: false, error: 'Malformed deck code body.' };
  const indices: number[] = [];
  for (let i = 0; i < body.length; i += 2) {
    const v = parseInt(body.slice(i, i + 2), 36);
    if (!Number.isFinite(v) || v < 0 || v >= CARDS.length) return { ok: false, error: `Invalid card index in deck code.` };
    indices.push(v);
  }
  for (let i = 1; i < indices.length; i++) {
    if (indices[i]! < indices[i - 1]!) return { ok: false, error: 'Deck code indices are not canonical.' };
  }
  if (checksum(indices) !== match[2]) return { ok: false, error: 'Deck code checksum mismatch.' };
  return { ok: true, cardIds: indices.map((i) => CARDS[i]!.id) };
}

// ---------------------------------------------------------------- deck lists

type DeckSpec = ReadonlyArray<readonly [cardId: string, copies: number]>;

function expand(spec: DeckSpec): string[] {
  return spec.flatMap(([id, n]) => Array.from({ length: n }, () => id));
}

export interface StarterDeck {
  id: string;
  name: string;
  description: string;
  orders: Order[];
  cards: string[];
}

export const STARTER_DECKS: readonly StarterDeck[] = [
  {
    id: 'furnace-blitz',
    name: 'Furnace Blitz',
    description: 'Pyrebound aggression: swift strikers, Quickblade duelists and burn to clear the way to the Shrines.',
    orders: ['pyrebound'],
    cards: expand([
      ['pyre-kilnspark-imp', 2], ['pyre-ashbrand-hurler', 2], ['pyre-bellows-runner', 2], ['pyre-smelters-offering', 2],
      ['pyre-flarecallers-bolt', 2], ['pyre-slagforged-duelist', 2], ['pyre-cinderwake-zealot', 2], ['pyre-zenith-brand', 1],
      ['pyre-forgeheart-berserker', 2], ['pyre-furnace-volley', 2], ['pyre-vorrak-ember-tithe', 1], ['pyre-ignatra-crucible-queen', 1],
      ['unb-relic-hound', 2], ['unb-shatterlight-pulse', 1],
    ]),
  },
  {
    id: 'mirror-eclipse',
    name: 'Mirror Eclipse',
    description: 'Tideglass control with Gildspire finishers: freeze the front line, out-draw the rival, and cash in at Eclipse.',
    orders: ['gildspire', 'tideglass'],
    cards: expand([
      ['tide-glassmere-skimmer', 2], ['tide-rimecoil-adept', 1], ['tide-mirrorpool-seer', 2], ['tide-frostglass-lance', 2],
      ['tide-ebbing-pull', 1], ['tide-tidewright-archer', 2], ['tide-chronomirror-echo', 2], ['tide-tidecaller-siren', 1],
      ['tide-hoarfrost-warden', 1], ['tide-ilvessa-mirror-of-ages', 1],
      ['gild-brasswing-acolyte', 2], ['tide-recall-current', 1], ['gild-solar-decree', 2], ['gild-gilded-lancer', 2],
      ['unb-dialwrights-key', 2],
    ]),
  },
  {
    id: 'root-and-spire',
    name: 'Root & Spire',
    description: 'Thornward walls behind Gildspire Aegis: hold the Shrines, grow in the Sanctum, and Claim relentlessly.',
    orders: ['gildspire', 'thornward'],
    cards: expand([
      ['thorn-mossback-sentry', 2], ['thorn-briarhide-grunt', 2], ['thorn-rootweave-mender', 1], ['thorn-barkskin-ritual', 2],
      ['thorn-thornsworn-bulwark', 2], ['thorn-gloamroot-druid', 2], ['thorn-cairnstone-golem', 1], ['thorn-maelith-heart-of-thicket', 1],
      ['gild-gilded-lancer', 1], ['gild-sunwrought-herald', 1], ['gild-bellward-squire', 1], ['gild-crownlight-vigil', 1], ['gild-halo-warden', 2], ['gild-gleam-of-favor', 1], ['gild-sunless-tithe', 1],
      ['gild-claimwright-paladin', 2], ['gild-aurelith-last-bell', 1],
    ]),
  },
  {
    id: 'cinderbriar',
    name: 'Cinderbriar',
    description: 'Pyrebound fire behind Thornward bark: armored fronts that burn back harder than they are hit.',
    orders: ['pyrebound', 'thornward'],
    cards: expand([
      ['thorn-cairnmoss-shepherd', 2], ['pyre-bellows-runner', 2], ['pyre-ashbrand-hurler', 2], ['pyre-flarecallers-bolt', 2],
      ['pyre-cinderwake-zealot', 2], ['pyre-forgeheart-berserker', 2], ['pyre-ignatra-crucible-queen', 1],
      ['thorn-mossback-sentry', 2], ['thorn-briarhide-grunt', 2], ['thorn-barkskin-ritual', 2], ['thorn-thornsworn-bulwark', 2],
      ['thorn-cairnstone-golem', 2], ['thorn-thrumgarde-briar-colossus', 1],
    ]),
  },
  {
    // Expansion showcase: Tideglass + Thornward had no starter. Tether walls keep the
    // Vanguards alive long enough for Resonance (draw, growth, the Dial) to pay off.
    id: 'tethered-dusk',
    name: 'Tethered Dusk',
    description: 'Embers of the Long Eclipse: Tether guardians shield the front line while Resonance draws, grows and turns the Dial at every Shrine you hold.',
    orders: ['thornward', 'tideglass'],
    cards: expand([
      ['thorn-mossback-sentry', 2], ['thorn-cairnmoss-shepherd', 2], ['thorn-barkbound-keeper', 2], ['thorn-rootbinding', 1],
      ['thorn-briarhide-grunt', 2], ['thorn-wyrdoak-bastion', 1], ['thorn-cairnstone-golem', 1],
      ['tide-rimewell-tender', 2], ['tide-glassmere-skimmer', 2], ['tide-frostglass-lance', 2], ['tide-tidelock-oracle', 2],
      ['tide-tidewright-archer', 1], ['tide-nyxara-unsetting-moon', 1],
      ['unb-gloam-tetherling', 2], ['unb-shrinebell-orrery', 1],
    ]),
  },
];

export type WardenTier = 'standard' | 'tactician' | 'stalwart' | 'zealot' | 'master';
/** Every AI tier, gentlest first. */
export const WARDEN_TIERS: readonly WardenTier[] = ['standard', 'tactician', 'stalwart', 'zealot', 'master'];

export interface Warden {
  id: string;
  name: string;
  title: string;
  tier: WardenTier;
  /** 1 (gentle) – 4 (hardest). */
  difficulty: 1 | 2 | 3 | 4;
  /** Card set the Warden debuted in (absent = Core). */
  set?: CardSet;
  orders: Order[];
  lore: string;
  quotes: { greeting: string; victory: string; defeat: string; taunt: string };
  deck: string[];
}

export const WARDENS: readonly Warden[] = [
  {
    id: 'vaelen',
    name: 'Vaelen',
    title: 'Hearth-Apprentice',
    tier: 'standard',
    difficulty: 1,
    orders: ['pyrebound', 'thornward'],
    lore: 'A smith\'s apprentice from the village below the Cinder Vault, Vaelen tends a forge whose fire is fed by briar-wood. Eager, honest, and a little reckless.',
    quotes: {
      greeting: 'Master says I should practise on someone patient. Are you patient?',
      victory: 'Ha! Wait until I tell the forge!',
      defeat: 'Right. Back to sweeping ash, then.',
      taunt: 'Careful — that Shrine is getting warm!',
    },
    deck: expand([
      ['pyre-kilnspark-imp', 2], ['pyre-bellows-runner', 2], ['unb-relic-hound', 2], ['pyre-slagforged-duelist', 2],
      ['pyre-flarecallers-bolt', 2], ['pyre-forgeheart-berserker', 2],
      ['thorn-mossback-sentry', 2], ['thorn-briarhide-grunt', 2], ['thorn-rootweave-mender', 2], ['thorn-thornsworn-bulwark', 2],
      ['thorn-cairnstone-golem', 2], ['thorn-elderbark-matron', 2],
    ]),
  },
  {
    id: 'sera',
    name: 'Sera of the Glass Tide',
    title: 'Tactician of the Mirror Lake',
    tier: 'tactician',
    difficulty: 2,
    orders: ['gildspire', 'tideglass'],
    lore: 'Sera charts battles in the reflections of the Glassmere, where every move appears a heartbeat before it is made. She freezes what she cannot outpace.',
    quotes: {
      greeting: 'I have already seen this match. Shall we see if you agree?',
      victory: 'The reflection was right, as always.',
      defeat: 'A ripple I did not foresee. How delightful.',
      taunt: 'Your Vanguard looks cold. Let me help with that.',
    },
    deck: expand([
      ['tide-glassmere-skimmer', 2], ['tide-rimecoil-adept', 2], ['tide-frostglass-lance', 2], ['tide-ebbing-pull', 1],
      ['tide-recall-current', 1], ['tide-tidewright-archer', 2], ['tide-hoarfrost-warden', 2], ['tide-drowned-chronarch', 1],
      ['tide-ilvessa-mirror-of-ages', 1],
      ['gild-brasswing-acolyte', 2], ['gild-halo-warden', 2], ['tide-tidecaller-siren', 1], ['gild-gilded-lancer', 1], ['gild-sanctified-banner', 1],
      ['gild-seraph-of-ninefold-bells', 1], ['unb-dialwrights-key', 2],
    ]),
  },
  {
    id: 'oren',
    name: 'Bramble-Lord Oren',
    title: 'Keeper of the Verdant Cairn',
    tier: 'stalwart',
    difficulty: 3,
    orders: ['thornward'],
    lore: 'Oren has not left the Verdant Cairn in a hundred winters; the briars grew through his armour and he let them. He wins by refusing to lose.',
    quotes: {
      greeting: 'Root yourself, challenger. This will take a while.',
      victory: 'The thicket closes. It always does.',
      defeat: 'Even oaks fall. Then they become soil.',
      taunt: 'Strike again. The bark grows back thicker.',
    },
    deck: expand([
      ['thorn-mossback-sentry', 2], ['thorn-briarhide-grunt', 2], ['thorn-rootweave-mender', 2], ['unb-dialwrights-key', 2],
      ['thorn-thornsworn-bulwark', 2], ['thorn-sapsurge', 2], ['thorn-gloamroot-druid', 2], ['thorn-cairnstone-golem', 1],
      ['thorn-verdant-oath', 2], ['unb-mending-lantern', 1], ['thorn-thrumgarde-briar-colossus', 1],
      ['thorn-maelith-heart-of-thicket', 1], ['unb-cogwork-sentinel', 2], ['unb-wandering-lampwright', 1], ['unb-hourglass-drifter', 1],
    ]),
  },
  {
    id: 'morwen',
    name: 'Morwen Ashglass',
    title: 'Heir of the Long Eclipse',
    tier: 'zealot',
    difficulty: 3,
    set: 'eclipse',
    orders: ['pyrebound', 'tideglass'],
    lore: 'When the sun went dark over the Cinder Vault, Morwen tethered her embers to the Shrines with threads of frozen glass. She holds ground the way a fire holds a hearth: hungrily, and every turn she keeps it, it burns hotter.',
    quotes: {
      greeting: 'The eclipse is long, challenger. Long enough to watch you burn out.',
      victory: 'Every Shrine I held rang for me. Did you hear them?',
      defeat: 'The thread snapped… so the sun returns. For now.',
      taunt: 'Leave that Shrine to me one more night. Just one.',
    },
    deck: expand([
      ['pyre-forgeheart-berserker', 2], ['pyre-kindleclaw-raider', 2], ['pyre-slagchain-thrall', 2], ['pyre-bellows-runner', 2],
      ['pyre-flarecallers-bolt', 2], ['pyre-ashfall-reckoning', 2], ['pyre-sunderflame-champion', 2], ['pyre-ignatra-crucible-queen', 1],
      ['tide-rimewell-tender', 2], ['tide-frostglass-lance', 2], ['tide-tidelock-oracle', 2], ['tide-tidewright-archer', 1],
      ['tide-nyxara-unsetting-moon', 1], ['unb-unthread', 1],
    ]),
  },
  {
    id: 'malakor',
    name: 'Archon Malakor',
    title: 'the Bell-Breaker',
    tier: 'master',
    difficulty: 4,
    orders: ['gildspire', 'pyrebound'],
    lore: 'Once the high bell-warden of the Crown Spire, Malakor shattered the nine bells to forge a blade of molten brass. He now claims every Shrine as tribute.',
    quotes: {
      greeting: 'Kneel at the Spire, or burn beneath it.',
      victory: 'Toll the broken bells. Another crown is mine.',
      defeat: 'Impossible… the light should have answered me.',
      taunt: 'Every Shrine you hold is a debt I will collect.',
    },
    deck: expand([
      ['pyre-kilnspark-imp', 2], ['pyre-bellows-runner', 2], ['unb-relic-hound', 2], ['pyre-cinderwake-zealot', 2],
      ['gild-sanctified-banner', 1], ['pyre-forgeheart-berserker', 2], ['pyre-vorrak-ember-tithe', 1],
      ['pyre-ignatra-crucible-queen', 1],
      ['gild-halo-warden', 2], ['gild-gilded-lancer', 2], ['gild-claimwright-paladin', 2], ['unb-shardglass-golem', 1], ['unb-riftstone-colossus', 1],
      ['gild-solenne-gilt-sovereign', 1],
      ['unb-hourglass-drifter', 1], ['unb-gnomon-engine', 1],
    ]),
  },
];

export function getStarterDeck(id: string): StarterDeck | undefined {
  return STARTER_DECKS.find((d) => d.id === id);
}

export function getWarden(id: string): Warden | undefined {
  return WARDENS.find((w) => w.id === id);
}
