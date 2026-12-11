// Cinderloom — core engine types. Framework-free, plain serialisable data only.

export type Order = 'pyrebound' | 'tideglass' | 'thornward' | 'gildspire' | 'unbound';
/** Orders that accumulate attunement when their cards are Kindled. */
export type AttunedOrder = Exclude<Order, 'unbound'>;
export type ShrineId = 'verdant' | 'crown' | 'cinder';
export type SlotId = 'vanguard' | 'sanctum';
export type DialPhase = 'dawn' | 'zenith' | 'eclipse';
export type Keyword = 'swift' | 'volley' | 'armor' | 'aegis' | 'quickblade' | 'stalwart' | 'tether' | 'resonance';
/** Card set: the launch catalog or the first expansion, "Embers of the Long Eclipse". */
export type CardSet = 'core' | 'eclipse';
export const CARD_SETS: readonly CardSet[] = ['core', 'eclipse'];
export const CARD_SET_NAMES: Readonly<Record<CardSet, string>> = { core: 'Core', eclipse: 'Embers of the Long Eclipse' };
export type CardType = 'unit' | 'spell';
export type Rarity = 'common' | 'rare' | 'mythic';
export type PlayerIndex = 0 | 1;
export type GamePhase = 'mulligan' | 'playing' | 'gameover';

export const ORDERS: readonly Order[] = ['pyrebound', 'tideglass', 'thornward', 'gildspire', 'unbound'];
export const ATTUNED_ORDERS: readonly AttunedOrder[] = ['pyrebound', 'tideglass', 'thornward', 'gildspire'];
/** Board order, left to right. Used for every deterministic tie-break ("leftmost"). */
export const SHRINES: readonly ShrineId[] = ['verdant', 'crown', 'cinder'];
export const SLOTS: readonly SlotId[] = ['vanguard', 'sanctum'];
export const DIAL_ORDER: readonly DialPhase[] = ['dawn', 'zenith', 'eclipse'];
export const SHRINE_NAMES: Readonly<Record<ShrineId, string>> = {
  verdant: 'Verdant Cairn',
  crown: 'Crown Spire',
  cinder: 'Cinder Vault',
};
export const ADJACENT_SHRINES: Readonly<Record<ShrineId, readonly ShrineId[]>> = {
  verdant: ['crown'],
  crown: ['verdant', 'cinder'],
  cinder: ['crown'],
};

/**
 * Radiance needed to win. Raised 18 → 24 in the pacing pass alongside cheaper
 * Claims (2 → 1): Shrine control stays the main engine, matches last ~7–9 turns
 * per player, and 5–6 cost Mythics reliably reach the table.
 */
export const RADIANCE_TO_WIN = 24;
/** Radiance per Shrine you control at the end of your turn. */
export const SHRINE_RADIANCE = 1;
/** Bonus Radiance for controlling all three Shrines at the end of your turn. */
export const TRIAD_BONUS = 1;
/** Claim value: no enemy unit at the Shrine / only an enemy Sanctum unit / extra during Eclipse. */
export const CLAIM_RADIANCE = { open: 1, screened: 1, eclipseBonus: 1 } as const;
export const HAND_CAP = 8;
export const DECK_SIZE = 24;
export const MAX_LOOM_CAP = 8;
/**
 * Opening hand size per seat (before mulligan). Both seats draw 5; the starting
 * player (index 0) then skips their Turn 1 draw while player 2 draws normally on
 * their first turn (6 cards). Neither seat gets bonus starting Loom.
 */
export const OPENING_HAND: Readonly<Record<PlayerIndex, number>> = { 0: 5, 1: 5 };

export interface ArtSpec {
  motif: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
}

/** Target requirement for a card's Deploy effect or Spell. */
export type TargetSpec =
  | {
      kind: 'unit';
      side: 'enemy' | 'friendly' | 'any';
      /** Restrict to units in this slot. */
      slot?: SlotId;
      /** Deploy only: restrict to units at the Shrine the unit is deployed to. */
      sameShrine?: boolean;
      /** Exclude Stalwart units (used by enemy freeze / displacement effects). */
      excludeStalwart?: boolean;
      /** Only units whose card base cost is at most this. */
      maxCost?: number;
      /** Only Vanguards whose Sanctum at the same Shrine is empty. */
      requireEmptySanctum?: boolean;
    }
  | { kind: 'shrine' };

export type SpellTarget = { kind: 'unit'; unitId: string } | { kind: 'shrine'; shrine: ShrineId };

export interface CardInstance {
  instanceId: string;
  cardId: string;
  owner: PlayerIndex;
}

export interface UnitState {
  instanceId: string;
  cardId: string;
  owner: PlayerIndex;
  shrine: ShrineId;
  slot: SlotId;
  /** Permanent base power (may be raised by buffs). */
  power: number;
  maxVitality: number;
  /** Current vitality. Unit dies at 0 or below. */
  vitality: number;
  /** Permanent armor. */
  armor: number;
  keywords: Keyword[];
  tempPower: number;
  tempVitality: number;
  tempArmor: number;
  actedThisTurn: boolean;
  summonedThisTurn: boolean;
  frozen: number;
}

export type ShrineBoard = Record<SlotId, UnitState | null>;
export type Board = Record<ShrineId, ShrineBoard>;

export interface PlayerState {
  index: PlayerIndex;
  name: string;
  /** Index 0 is the top of the deck. */
  deck: CardInstance[];
  hand: CardInstance[];
  discard: CardInstance[];
  kindlePile: CardInstance[];
  board: Board;
  radiance: number;
  maxLoom: number;
  currentLoom: number;
  /** Bonus Loom added at the start of this player's next turn, then reset. */
  surgeLoom: number;
  hasKindledThisTurn: boolean;
  attunement: Record<AttunedOrder, number>;
  mulliganDone: boolean;
  /** Units deployed / cards Kindled this match. Only tracked in matches with `modifiers`. */
  deployCount?: number;
  kindleCount?: number;
}

export interface GameState {
  phase: GamePhase;
  players: [PlayerState, PlayerState];
  activePlayer: PlayerIndex;
  /** 0 during mulligan; 1 on the first turn. */
  turnNumber: number;
  /** A round is one turn of each player. */
  roundNumber: number;
  dial: DialPhase;
  seed: number;
  rngState: number;
  nextInstanceId: number;
  winner: PlayerIndex | null;
  /** Optional run-mode modifiers (Sanctum Trial). Absent in normal matches. */
  modifiers?: MatchModifiers;
}

// ---------------------------------------------------------------- Actions

export type GameAction =
  | { type: 'mulligan'; playerIndex: PlayerIndex; cardInstanceIds: string[] }
  | { type: 'kindle'; cardInstanceId: string }
  | { type: 'play_unit'; cardInstanceId: string; shrine: ShrineId; slot: SlotId; targetId?: string }
  | { type: 'play_spell'; cardInstanceId: string; target?: SpellTarget }
  | { type: 'strike'; unitId: string; targetUnitId: string }
  | { type: 'volley'; unitId: string; targetUnitId: string }
  | { type: 'claim'; unitId: string }
  | { type: 'channel'; unitId: string }
  | { type: 'march'; unitId: string; destShrine: ShrineId; destSlot: SlotId }
  | { type: 'end_turn' };

export type ActionType = GameAction['type'];

// ---------------------------------------------------------------- Events

export interface Position {
  shrine: ShrineId;
  slot: SlotId;
}

export type RadianceSource = 'claim' | 'shrine' | 'triad' | 'fatigue' | 'ability';

export type GameEvent =
  | { type: 'GAME_STARTED'; seed: number }
  | { type: 'MULLIGAN'; player: PlayerIndex; count: number }
  | { type: 'PHASE_CHANGED'; phase: GamePhase }
  | { type: 'CARD_DRAWN'; player: PlayerIndex; instanceId: string; cardId: string }
  | { type: 'CARD_BURNED'; player: PlayerIndex; instanceId: string; cardId: string }
  | { type: 'FATIGUE_TRIGGERED'; player: PlayerIndex }
  | { type: 'CARD_KINDLED'; player: PlayerIndex; instanceId: string; cardId: string; maxLoom: number; currentLoom: number }
  | { type: 'ATTUNEMENT_GAINED'; player: PlayerIndex; order: AttunedOrder; total: number }
  | { type: 'KINDLE_ECHO'; player: PlayerIndex; cardId: string }
  | { type: 'LOOM_SPENT'; player: PlayerIndex; amount: number }
  | { type: 'LOOM_GAINED'; player: PlayerIndex; amount: number }
  | { type: 'SURGE_GAINED'; player: PlayerIndex; amount: number }
  | { type: 'UNIT_DEPLOYED'; player: PlayerIndex; unitId: string; cardId: string; shrine: ShrineId; slot: SlotId }
  | { type: 'SPELL_CAST'; player: PlayerIndex; instanceId: string; cardId: string; target?: SpellTarget }
  | { type: 'COMBAT_STRIKE'; attackerId: string; defenderId: string; attackerDamage: number; defenderDamage: number; quickblade: boolean }
  | { type: 'VOLLEY_FIRED'; unitId: string; targetId: string; damage: number }
  | { type: 'UNIT_DAMAGED'; unitId: string; amount: number; prevented: number; vitality: number }
  /** A Tether unit took damage meant for the friendly Vanguard at its Shrine. */
  | { type: 'TETHER_GUARDED'; tetherId: string; vanguardId: string; amount: number }
  /** A Resonance ability triggered at a Shrine its owner controls at end of turn. */
  | { type: 'RESONANCE_TRIGGERED'; player: PlayerIndex; unitId: string; cardId: string; shrine: ShrineId }
  | { type: 'AEGIS_BROKEN'; unitId: string }
  | { type: 'UNIT_HEALED'; unitId: string; amount: number; vitality: number }
  | { type: 'UNIT_BUFFED'; unitId: string; power: number; vitality: number; armor: number; temporary: boolean }
  | { type: 'KEYWORD_GAINED'; unitId: string; keyword: Keyword }
  | { type: 'UNIT_DIED'; unitId: string; cardId: string; owner: PlayerIndex; shrine: ShrineId; slot: SlotId }
  | { type: 'UNIT_MARCHED'; unitId: string; from: Position; to: Position }
  | { type: 'UNIT_DISPLACED'; unitId: string; from: Position; to: Position | 'hand' }
  | { type: 'UNIT_FROZEN'; unitId: string }
  | { type: 'EFFECT_RESISTED'; unitId: string; reason: 'stalwart' }
  | { type: 'UNIT_CHANNELED'; unitId: string; custom: boolean }
  | { type: 'SHRINE_CLAIMED'; player: PlayerIndex; unitId: string; shrine: ShrineId; amount: number }
  | { type: 'DIAL_TURNED'; from: DialPhase; to: DialPhase }
  | { type: 'DAWN_BLESSING'; player: PlayerIndex; unitIds: string[] }
  | { type: 'SHRINE_SCORED'; player: PlayerIndex; shrine: ShrineId; power: number; enemyPower: number }
  | { type: 'SHRINE_BLESSING'; player: PlayerIndex; shrine: ShrineId }
  | { type: 'RADIANCE_GAINED'; player: PlayerIndex; amount: number; total: number; source: RadianceSource }
  | { type: 'TRIAD_CONVERGENCE'; player: PlayerIndex }
  | { type: 'TURN_STARTED'; player: PlayerIndex; turnNumber: number; roundNumber: number; dial: DialPhase }
  | { type: 'TURN_ENDED'; player: PlayerIndex }
  | { type: 'GAME_OVER'; winner: PlayerIndex; reason: 'radiance' };

export type GameEventType = GameEvent['type'];

export interface ActionResult {
  state: GameState;
  events: GameEvent[];
}

// ---------------------------------------------------------------- Card definitions

/**
 * Mutable resolution context. `applyAction` deep-clones the incoming state, so
 * effects may mutate `ctx.state` freely without touching the caller's state.
 */
export interface EffectContext {
  state: GameState;
  events: GameEvent[];
  getCard: (cardId: string) => CardDef;
}

export interface EffectArgs {
  /** The player who owns the effect (card controller / unit owner). */
  player: PlayerIndex;
  /** The unit whose ability triggered (for onDeath: the unit that just died). */
  selfId?: string;
  /** Chosen target (deploy targetId is passed as a unit target). */
  target?: SpellTarget;
  /** Position of the source unit (onDeath: where it died). */
  shrine?: ShrineId;
  slot?: SlotId;
}

export type CardEffect = (ctx: EffectContext, args: EffectArgs) => void;

export interface CardEffects {
  deploy?: CardEffect;
  channel?: CardEffect;
  dialTurn?: CardEffect;
  turnStart?: CardEffect;
  death?: CardEffect;
  /** After this unit Claims. */
  claim?: CardEffect;
  /** After its owner casts a spell (unit on board). */
  friendlySpell?: CardEffect;
  /** Resonance: at the end of its owner's turn, if they control this unit's Shrine. */
  resonance?: CardEffect;
  spell?: CardEffect;
  kindleEcho: CardEffect;
}

export interface CardDef {
  id: string;
  name: string;
  /** Which set the card belongs to (absent = 'core'). */
  set?: CardSet;
  order: Order;
  type: CardType;
  rarity: Rarity;
  cost: number;
  attunementReq: number;
  phaseTag?: DialPhase;
  power?: number;
  vitality?: number;
  keywords?: Keyword[];
  armor?: number;
  /** Deploy (units) or spell (spells) target requirement. */
  target?: TargetSpec;
  abilityText: string;
  kindleText: string;
  flavorText: string;
  artSpec: ArtSpec;
  effects: CardEffects;
}

// ---------------------------------------------------------------- match modifiers
//
// Optional, run-mode-only tweaks (Sanctum Trial relics, the Ascendant bout).
// A normal match has no `modifiers` at all and behaves exactly as before. All
// fields are plain data, so modified matches stay serialisable and
// deterministic; the hooks live in `modifiers.ts`.

/** Per-seat modifiers. Every field is optional and additive. */
export interface SeatModifiers {
  /** Extra max (and current) Loom at match start. */
  bonusMaxLoom?: number;
  /** Extra cards drawn into the opening hand. */
  openingHandBonus?: number;
  /** Radiance at match start. */
  startRadiance?: number;
  /** Attunement at match start. */
  startAttunement?: Partial<Record<AttunedOrder, number>>;
  /** The first unit this seat deploys each match gains Aegis. */
  firstUnitAegis?: boolean;
  /** Cards drawn the first time this seat Kindles each match. */
  firstKindleDraw?: number;
  /** Extra Radiance on each Triad Convergence. */
  triadBonus?: number;
  /** Extra damage dealt by this seat's Scorch blessing. */
  scorchBonus?: number;
  /** Permanent Armor for Vanguards this seat deploys at the Crown Spire. */
  crownVanguardArmor?: number;
}

export interface MatchModifiers {
  seats: [SeatModifiers, SeatModifiers];
  /** Sundial phase at match start (default Dawn). */
  startDial?: DialPhase;
  /** Instance ids of Gilded cards (units: +1 Power; spells: cost −1, min 0). Filled by createGame. */
  gilded?: string[];
}
