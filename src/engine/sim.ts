// Headless balance & stress simulation harness.
//
//   npm run sim            # one schedule pass (SCHEDULE_PASS_GAMES games)
//   npm run sim -- 960     # scale up (rounded up to whole passes)
//   npm run sim -- 960 --cards   # add per-card play / Kindle / win-rate tables
//
// Exercises full AI-vs-AI matches and verifies there are no crashes, no
// illegal actions and no turn-limit timeouts.

import { chooseAiAction, chooseAiMulligan } from './ai';
import { STARTER_DECKS, WARDENS, WARDEN_TIERS, type WardenTier } from './decks';
import { applyAction, createGame, getCardCost, getLegalActions, isLegalAction } from './rules';
import { getCard } from './cards';
import { findUnit } from './effects';
import type { GameAction, GameEvent, GameState, PlayerIndex, RadianceSource } from './types';

export const SIM_TURN_LIMIT = 50;
const MAX_ACTIONS_PER_TURN = 200;

export interface MatchSide {
  label: string;
  deck: string[];
  tier: WardenTier;
  /** Play this seat with a scripted bot instead of the search AI (`tier` is then ignored). */
  bot?: BotKind;
  /** Stable deck key for per-deck aggregation (defaults to `label`). */
  deckId?: string;
}

const RADIANCE_SOURCES: readonly RadianceSource[] = ['shrine', 'triad', 'claim', 'ability', 'fatigue'];

/** Per-seat instrumentation gathered from the event stream of one match. */
export interface SideStats {
  /** Radiance gained by source. `claim` includes Claim-triggered bonuses (see claimBonus). */
  radiance: Record<RadianceSource, number>;
  /** Part of `radiance.claim` granted by "after this unit Claims" effects rather than the Claim itself. */
  claimBonus: number;
  claims: number;
  eclipseClaims: number;
  triads: number;
  /** Global turn number of this seat's first Triad Convergence (null if none). */
  firstTriadTurn: number | null;
  turnsTaken: number;
  /** Cards played (units deployed from hand + spells cast), keyed by card id. */
  plays: Record<string, number>;
  kindles: Record<string, number>;
}

const emptySideStats = (): SideStats => ({
  radiance: { shrine: 0, triad: 0, claim: 0, ability: 0, fatigue: 0 },
  claimBonus: 0,
  claims: 0,
  eclipseClaims: 0,
  triads: 0,
  firstTriadTurn: null,
  turnsTaken: 0,
  plays: {},
  kindles: {},
});

function recordEvents(stats: [SideStats, SideStats], state: GameState, events: readonly GameEvent[]): void {
  let pendingClaim = 0;
  for (const e of events) {
    switch (e.type) {
      case 'RADIANCE_GAINED': {
        const st = stats[e.player];
        st.radiance[e.source] += e.amount;
        if (e.source === 'claim') {
          if (pendingClaim > 0) pendingClaim = 0;
          else st.claimBonus += e.amount;
        }
        break;
      }
      case 'SHRINE_CLAIMED':
        stats[e.player].claims++;
        if (state.dial === 'eclipse') stats[e.player].eclipseClaims++;
        pendingClaim = e.amount;
        break;
      case 'TRIAD_CONVERGENCE': {
        const st = stats[e.player];
        st.triads++;
        if (st.firstTriadTurn === null) st.firstTriadTurn = state.turnNumber;
        break;
      }
      case 'TURN_ENDED':
        stats[e.player].turnsTaken++;
        break;
      case 'CARD_KINDLED':
        stats[e.player].kindles[e.cardId] = (stats[e.player].kindles[e.cardId] ?? 0) + 1;
        break;
      case 'UNIT_DEPLOYED':
      case 'SPELL_CAST':
        stats[e.player].plays[e.cardId] = (stats[e.player].plays[e.cardId] ?? 0) + 1;
        break;
      default:
        break;
    }
  }
}

export type MatchCategory = 'starter-vs-warden' | 'mirror' | 'skill-gap' | 'bot-matrix';

export interface MatchSpec {
  category: MatchCategory;
  seed: number;
  sides: [MatchSide, MatchSide];
  /** Extra tags used for aggregation (e.g. starter deck id, warden id). */
  tags: Record<string, string>;
}

export interface MatchResult {
  spec: MatchSpec;
  winner: PlayerIndex | null;
  turns: number;
  crashed: boolean;
  error?: string;
  illegalActions: number;
  timedOut: boolean;
  aiCalls: number;
  aiTimeMs: number;
  aiMaxMs: number;
  aiTimeByTier: Partial<Record<WardenTier, { calls: number; ms: number; maxMs: number }>>;
  stats: [SideStats, SideStats];
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Play one full AI-vs-AI match. Never throws: crashes are reported in the result. */
export function simulateMatch(spec: MatchSpec, turnLimit = SIM_TURN_LIMIT): MatchResult {
  const result: MatchResult = {
    spec,
    winner: null,
    turns: 0,
    crashed: false,
    illegalActions: 0,
    timedOut: false,
    aiCalls: 0,
    aiTimeMs: 0,
    aiMaxMs: 0,
    aiTimeByTier: {},
    stats: [emptySideStats(), emptySideStats()],
  };
  try {
    let s: GameState = createGame({
      seed: spec.seed,
      decks: [spec.sides[0].deck, spec.sides[1].deck],
      playerNames: [spec.sides[0].label, spec.sides[1].label],
    });
    for (const p of [0, 1] as const) {
      const swap = spec.sides[p].bot ? [] : chooseAiMulligan(s, p, spec.sides[p].tier);
      s = applyAction(s, { type: 'mulligan', playerIndex: p, cardInstanceIds: swap }).state;
    }
    let actionsThisTurn = 0;
    let lastTurn = s.turnNumber;
    while (s.phase === 'playing') {
      if (s.turnNumber > turnLimit) {
        result.timedOut = true;
        break;
      }
      const side = spec.sides[s.activePlayer];
      let action: GameAction;
      if (side.bot) action = chooseBotAction(s, side.bot);
      else {
        const t0 = now();
        action = chooseAiAction(s, side.tier, spec.seed + s.turnNumber * 31 + actionsThisTurn);
        const dt = now() - t0;
        result.aiCalls++;
        result.aiTimeMs += dt;
        result.aiMaxMs = Math.max(result.aiMaxMs, dt);
        const bucket = (result.aiTimeByTier[side.tier] ??= { calls: 0, ms: 0, maxMs: 0 });
        bucket.calls++;
        bucket.ms += dt;
        bucket.maxMs = Math.max(bucket.maxMs, dt);
      }
      if (!isLegalAction(s, action)) {
        result.illegalActions++;
        throw new Error(`Illegal AI action on turn ${s.turnNumber}: ${JSON.stringify(action)}`);
      }
      const res = applyAction(s, action);
      // Events are attributed to the state the action was taken in (its dial and turn number).
      recordEvents(result.stats, s, res.events);
      s = res.state;
      if (s.turnNumber !== lastTurn) {
        lastTurn = s.turnNumber;
        actionsThisTurn = 0;
      } else if (++actionsThisTurn > MAX_ACTIONS_PER_TURN) {
        throw new Error(`Turn ${s.turnNumber} exceeded ${MAX_ACTIONS_PER_TURN} actions.`);
      }
    }
    result.winner = s.winner;
    result.turns = s.turnNumber;
    // The winning turn never reaches TURN_ENDED; count it for the winner.
    if (s.winner !== null) result.stats[s.activePlayer].turnsTaken++;
  } catch (e) {
    result.crashed = true;
    result.error = e instanceof Error ? e.message : String(e);
  }
  return result;
}


// ---------------------------------------------------------------- scripted bots
//
// Deliberately naive, deterministic opponents for adversarial AI testing. Each
// is a pure function of the state and always returns an action from
// getLegalActions(state). They keep their opening hand.
//
//   rush     Kindle a spare card, deploy every affordable unit (cheapest first)
//            into an open Vanguard slot (Shrines with no enemy Vanguard first),
//            Claim with every Vanguard that can. Never Strikes, never casts spells.
//   wall     Kindle a spare card, deploy units by Vitality (highest first) into
//            Sanctum slots first, then Vanguard slots. Units never act.
//   kindler  Kindle the cheapest card every turn, then play the most expensive
//            affordable card again and again; units Claim, else Strike.
//   blitz    A sharper rush, closer to how a person plays it: Kindle only a card
//            it cannot cast, fill open Vanguards (then Sanctums behind them),
//            Claim with every Vanguard that can and Strike with the rest.

export type BotKind = 'rush' | 'wall' | 'kindler' | 'blitz';
export const BOT_KINDS: readonly BotKind[] = ['rush', 'wall', 'kindler', 'blitz'];

type PlayUnit = Extract<GameAction, { type: 'play_unit' }>;
type PlaySpell = Extract<GameAction, { type: 'play_spell' }>;

const handCardId = (s: GameState, instanceId: string): string =>
  s.players[s.activePlayer].hand.find((c) => c.instanceId === instanceId)?.cardId ?? '';

/** Stable sort helper: lowest key first, ties keep legal-action order. */
function byKey<T>(items: T[], key: (t: T) => number): T[] {
  return items.map((t, i) => ({ t, i, k: key(t) })).sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.t);
}

/** Kindle when the hand has a spare card; `pick` orders candidates (lowest key is kindled). */
function botKindle(s: GameState, legal: GameAction[], key: (cardId: string) => number, minHand: number): GameAction | null {
  if (s.players[s.activePlayer].hand.length < minHand) return null;
  const kindles = legal.filter((a): a is Extract<GameAction, { type: 'kindle' }> => a.type === 'kindle');
  return byKey(kindles, (a) => key(handCardId(s, a.cardInstanceId)))[0] ?? null;
}

/** Prefer enemy targets for anything that can hit the enemy. */
function preferEnemyTarget(s: GameState, a: PlayUnit | PlaySpell): number {
  const id = a.type === 'play_unit' ? a.targetId : a.target?.kind === 'unit' ? a.target.unitId : undefined;
  if (!id) return 0;
  const def = getCard(handCardId(s, a.cardInstanceId));
  const enemy = findUnit(s, id)?.owner !== s.activePlayer;
  return def.target?.kind === 'unit' && def.target.side === 'friendly' ? 0 : enemy ? 0 : 1;
}

function rushBot(s: GameState, legal: GameAction[]): GameAction {
  const me = s.activePlayer;
  const foe = s.players[me === 0 ? 1 : 0];
  // Kindle spells first, then the most expensive card.
  const k = botKindle(s, legal, (id) => (getCard(id).type === 'spell' ? -100 : -getCard(id).cost), 2);
  if (k) return k;
  const deploys = legal.filter((a): a is PlayUnit => a.type === 'play_unit' && a.slot === 'vanguard');
  const d = byKey(deploys, (a) => getCardCost(s, handCardId(s, a.cardInstanceId)) * 10 + (foe.board[a.shrine].vanguard ? 1 : 0) + preferEnemyTarget(s, a) * 5)[0];
  if (d) return d;
  const claim = legal.find((a) => a.type === 'claim');
  return claim ?? { type: 'end_turn' };
}

function wallBot(s: GameState, legal: GameAction[]): GameAction {
  const vit = (id: string) => (getCard(id).type === 'unit' ? getCard(id).vitality ?? 0 : -1);
  // Kindle spells first, then the lowest-Vitality unit.
  const k = botKindle(s, legal, (id) => vit(id), 2);
  if (k) return k;
  const deploys = legal.filter((a): a is PlayUnit => a.type === 'play_unit');
  const d = byKey(deploys, (a) => -vit(handCardId(s, a.cardInstanceId)) * 10 + (a.slot === 'sanctum' ? 0 : 5) + preferEnemyTarget(s, a))[0];
  return d ?? { type: 'end_turn' };
}

function kindlerBot(s: GameState, legal: GameAction[]): GameAction {
  const k = botKindle(s, legal, (id) => getCard(id).cost, 1);
  if (k) return k;
  const plays = legal.filter((a): a is PlayUnit | PlaySpell => a.type === 'play_unit' || a.type === 'play_spell');
  const p = byKey(plays, (a) => -getCardCost(s, handCardId(s, a.cardInstanceId)) * 10 + (a.type === 'play_unit' && a.slot === 'sanctum' ? 1 : 0) + preferEnemyTarget(s, a) * 2)[0];
  if (p) return p;
  const claim = legal.find((a) => a.type === 'claim');
  if (claim) return claim;
  const strike = legal.find((a) => a.type === 'strike');
  return strike ?? { type: 'end_turn' };
}

function blitzBot(s: GameState, legal: GameAction[]): GameAction {
  const me = s.activePlayer;
  const p = s.players[me];
  const foe = s.players[me === 0 ? 1 : 0];
  const castable = (id: string) => getCardCost(s, id) <= p.currentLoom && legal.some((a) => (a.type === 'play_unit' || a.type === 'play_spell') && handCardId(s, a.cardInstanceId) === id);
  if (!p.hasKindledThisTurn && p.hand.some((c) => !castable(c.cardId))) {
    const k = botKindle(s, legal, (id) => (castable(id) ? 1000 : 0) + (getCard(id).type === 'spell' ? -100 : -getCard(id).cost), 1);
    if (k) return k;
  }
  const deploys = legal.filter((a): a is PlayUnit => a.type === 'play_unit');
  const d = byKey(deploys, (a) => {
    const cost = getCardCost(s, handCardId(s, a.cardInstanceId));
    const slot = a.slot === 'vanguard' ? (foe.board[a.shrine].vanguard ? 1 : 0) : p.board[a.shrine].vanguard ? 2 : 3;
    return slot * 100 + cost * 10 + preferEnemyTarget(s, a) * 5;
  })[0];
  if (d) return d;
  const claim = legal.find((a) => a.type === 'claim');
  if (claim) return claim;
  const strike = legal.find((a) => a.type === 'strike');
  return strike ?? { type: 'end_turn' };
}

/** The scripted bot's next action. Always one of getLegalActions(state). */
export function chooseBotAction(state: GameState, bot: BotKind): GameAction {
  const legal = getLegalActions(state);
  if (state.phase === 'mulligan') {
    const pending = state.players.find((p) => !p.mulliganDone)!;
    return { type: 'mulligan', playerIndex: pending.index, cardInstanceIds: [] };
  }
  if (bot === 'rush') return rushBot(state, legal);
  if (bot === 'wall') return wallBot(state, legal);
  if (bot === 'blitz') return blitzBot(state, legal);
  return kindlerBot(state, legal);
}

// ---------------------------------------------------------------- schedule

/**
 * Games in one schedule pass: starters × Wardens × 4, plus 4 mirrors and 4
 * skill-gap games per starter (5 starters × 5 Wardens → 140).
 */
export const SCHEDULE_PASS_GAMES = STARTER_DECKS.length * WARDENS.length * 4 + STARTER_DECKS.length * 8;

/** Build the match schedule. One pass = SCHEDULE_PASS_GAMES games; `passes` repeats with fresh seeds. */
export function buildSchedule(passes = 1, baseSeed = 1000): MatchSpec[] {
  const specs: MatchSpec[] = [];
  let seed = baseSeed;
  for (let pass = 0; pass < passes; pass++) {
    // 1. Every starter deck vs every Warden, from both seats, 2 seeds each (64 games).
    for (const deck of STARTER_DECKS) {
      for (const w of WARDENS) {
        for (let rep = 0; rep < 2; rep++) {
          for (const starterSeat of [0, 1] as const) {
            const starter: MatchSide = { label: deck.name, deckId: deck.id, deck: deck.cards, tier: 'tactician' };
            const warden: MatchSide = { label: w.name, deckId: `warden:${w.id}`, deck: w.deck, tier: w.tier };
            specs.push({
              category: 'starter-vs-warden',
              seed: seed++,
              sides: starterSeat === 0 ? [starter, warden] : [warden, starter],
              tags: { starter: deck.id, warden: w.id, starterSeat: String(starterSeat) },
            });
          }
        }
      }
    }
    // 2. Mirror matches: each starter deck against itself, 4 seeds (16 games).
    for (const deck of STARTER_DECKS) {
      for (let rep = 0; rep < 4; rep++) {
        const side: MatchSide = { label: deck.name, deckId: deck.id, deck: deck.cards, tier: 'tactician' };
        specs.push({ category: 'mirror', seed: seed++, sides: [side, { ...side }], tags: { starter: deck.id } });
      }
    }
    // 3. Skill gap: master vs standard with identical decks, both seats (16 games).
    for (const deck of STARTER_DECKS) {
      for (let rep = 0; rep < 2; rep++) {
        for (const masterSeat of [0, 1] as const) {
          const master: MatchSide = { label: `${deck.name} (master)`, deckId: deck.id, deck: deck.cards, tier: 'master' };
          const standard: MatchSide = { label: `${deck.name} (standard)`, deckId: deck.id, deck: deck.cards, tier: 'standard' };
          specs.push({
            category: 'skill-gap',
            seed: seed++,
            sides: masterSeat === 0 ? [master, standard] : [standard, master],
            tags: { starter: deck.id, masterSeat: String(masterSeat) },
          });
        }
      }
    }
  }
  return specs;
}


const AI_TIERS: readonly WardenTier[] = WARDEN_TIERS;

/**
 * Bot matrix: every AI tier vs every scripted bot. One pass plays every
 * (AI starter deck × bot starter deck) pairing from both seats: 5 tiers × 4 bots
 * × 25 deck pairs × 2 seats = 1000 games.
 */
export const BOT_PASS_GAMES = AI_TIERS.length * BOT_KINDS.length * STARTER_DECKS.length * STARTER_DECKS.length * 2;
export function buildBotSchedule(passes = 1, baseSeed = 1000): MatchSpec[] {
  const specs: MatchSpec[] = [];
  let seed = baseSeed;
  for (let pass = 0; pass < passes; pass++) {
    for (const tier of AI_TIERS) {
      for (const bot of BOT_KINDS) {
        for (const aiDeck of STARTER_DECKS) {
          for (const botDeck of STARTER_DECKS) {
            for (const aiSeat of [0, 1] as const) {
              const ai: MatchSide = { label: `${aiDeck.name} (${tier})`, deckId: aiDeck.id, deck: aiDeck.cards, tier };
              const b: MatchSide = { label: `${botDeck.name} (${bot})`, deckId: `bot:${botDeck.id}`, deck: botDeck.cards, tier: 'standard', bot };
              specs.push({
                category: 'bot-matrix',
                seed: seed++,
                sides: aiSeat === 0 ? [ai, b] : [b, ai],
                tags: { tier, bot, aiSeat: String(aiSeat), aiDeck: aiDeck.id, botDeck: botDeck.id },
              });
            }
          }
        }
      }
    }
  }
  return specs;
}

export interface BotMatrix {
  /** tier → bot → AI record (draws/timeouts count as non-wins). */
  cells: Record<string, Record<string, WinRec & { radFor: number; radAgainst: number; botClaimRad: number }>>;
  games: number;
  crashes: number;
  illegalActions: number;
  timeouts: number;
}

export function summarizeBots(results: readonly MatchResult[]): BotMatrix {
  const m: BotMatrix = { cells: {}, games: results.length, crashes: 0, illegalActions: 0, timeouts: 0 };
  for (const r of results) {
    if (r.crashed) m.crashes++;
    if (r.timedOut) m.timeouts++;
    m.illegalActions += r.illegalActions;
    const { tier, bot, aiSeat } = r.spec.tags;
    const seat = Number(aiSeat) as PlayerIndex;
    const c = ((m.cells[tier!] ??= {})[bot!] ??= { wins: 0, games: 0, radFor: 0, radAgainst: 0, botClaimRad: 0 });
    c.games++;
    if (r.winner === seat) c.wins++;
    const mine = r.stats[seat].radiance;
    const theirs = r.stats[seat === 0 ? 1 : 0].radiance;
    c.radFor += mine.shrine + mine.triad + mine.claim + mine.ability;
    c.radAgainst += theirs.shrine + theirs.triad + theirs.claim + theirs.ability;
    c.botClaimRad += theirs.claim;
  }
  return m;
}

export function formatBotMatrix(m: BotMatrix, latency?: SimSummary['aiLatency'], elapsedMs?: number): string {
  const lines: string[] = [];
  const rule = '─'.repeat(64);
  lines.push(rule, ' CINDERLOOM AI vs SCRIPTED BOTS (AI win %, avg Radiance AI:bot, bot Claim Radiance)', rule);
  lines.push(`Games ${m.games}   crashes ${m.crashes}   illegal ${m.illegalActions}   timeouts ${m.timeouts}${elapsedMs !== undefined ? `   wall ${(elapsedMs / 1000).toFixed(1)}s` : ''}`);
  lines.push(`  ${'tier'.padEnd(10)}${BOT_KINDS.map((b) => b.padStart(26)).join('')}`);
  for (const tier of AI_TIERS) {
    const row = m.cells[tier] ?? {};
    const cells = BOT_KINDS.map((b) => {
      const c = row[b];
      if (!c) return 'n/a'.padStart(26);
      const g = Math.max(1, c.games);
      return `${pct(c.wins, c.games).padStart(6)} ${(c.radFor / g).toFixed(1).padStart(5)}:${(c.radAgainst / g).toFixed(1).padEnd(5)} c${(c.botClaimRad / g).toFixed(1).padStart(4)}`.padStart(26);
    });
    lines.push(`  ${tier.padEnd(10)}${cells.join('')}`);
  }
  if (latency) {
    lines.push('', 'chooseAiAction latency');
    for (const tier of AI_TIERS) {
      const t = latency.byTier[tier];
      if (t) lines.push(`  ${tier.padEnd(9)} ${t.avgMs.toFixed(2)} ms avg over ${t.calls} calls (max ${t.maxMs.toFixed(1)} ms)`);
    }
  }
  lines.push(rule);
  return lines.join('\n');
}

// ---------------------------------------------------------------- reporting

type WinRec = { wins: number; games: number };

export interface CardStat {
  cardId: string;
  /** Total times played from hand (units deployed + spells cast). */
  plays: number;
  kindles: number;
  /** Decided games in which the card was played at least once by a seat. */
  gamesPlayed: number;
  winsPlayed: number;
  /**
   * Win rate when played minus the expected win rate of the decks that played it
   * (each deck's overall win rate in this run). Positive = the card over-performs.
   */
  winRateDelta: number;
}

export interface SimSummary {
  games: number;
  crashes: number;
  illegalActions: number;
  timeouts: number;
  p1Wins: number;
  p2Wins: number;
  draws: number;
  starterWinRate: Record<string, WinRec>;
  /** Starter deck win rate split by the seat the starter deck sat in. */
  starterSeatWinRate: Record<string, [WinRec, WinRec]>;
  /** Starter deck × Warden id. */
  starterVsWarden: Record<string, Record<string, WinRec>>;
  wardenWinRate: Record<string, WinRec>;
  masterVsStandard: { masterWins: number; games: number };
  /** Global turn count (each seat's turn counts once). */
  turns: { avg: number; min: number; max: number };
  /** Rounds = turns per player (ceil(turns / 2)). */
  rounds: { avg: number; median: number; histogram: Record<number, number> };
  /** Share of decided games that ended within N rounds (turns per player). */
  endedByRound: Record<number, number>;
  /** All seats, all decided games: Radiance by source. */
  radianceSources: Record<RadianceSource | 'claimBonus', number>;
  /** Radiance by source for starter decks only (starter-vs-warden games), per deck. */
  starterRadiance: Record<string, Record<RadianceSource | 'claimBonus', number>>;
  claims: { total: number; eclipse: number; perSeatPerGame: number };
  triad: { gamesWithTriad: number; avgFirstTriadRound: number; earlyTriadGames: number; earlyTriadWins: number };
  kindles: number;
  plays: number;
  starterKindleRatio: Record<string, { kindles: number; plays: number }>;
  cards: CardStat[];
  aiLatency: { calls: number; avgMs: number; maxMs: number; byTier: Record<string, { calls: number; avgMs: number; maxMs: number }> };
  errors: string[];
}

const emptySources = (): Record<RadianceSource | 'claimBonus', number> => ({ shrine: 0, triad: 0, claim: 0, ability: 0, fatigue: 0, claimBonus: 0 });

export function summarize(results: readonly MatchResult[]): SimSummary {
  const sum: SimSummary = {
    games: results.length,
    crashes: 0,
    illegalActions: 0,
    timeouts: 0,
    p1Wins: 0,
    p2Wins: 0,
    draws: 0,
    starterWinRate: {},
    starterSeatWinRate: {},
    starterVsWarden: {},
    wardenWinRate: {},
    masterVsStandard: { masterWins: 0, games: 0 },
    turns: { avg: 0, min: Infinity, max: 0 },
    rounds: { avg: 0, median: 0, histogram: {} },
    endedByRound: {},
    radianceSources: emptySources(),
    starterRadiance: {},
    claims: { total: 0, eclipse: 0, perSeatPerGame: 0 },
    triad: { gamesWithTriad: 0, avgFirstTriadRound: 0, earlyTriadGames: 0, earlyTriadWins: 0 },
    kindles: 0,
    plays: 0,
    starterKindleRatio: {},
    cards: [],
    aiLatency: { calls: 0, avgMs: 0, maxMs: 0, byTier: {} },
    errors: [],
  };
  const bump = (rec: Record<string, WinRec>, key: string, won: boolean) => {
    const r = (rec[key] ??= { wins: 0, games: 0 });
    r.games++;
    if (won) r.wins++;
  };
  let turnTotal = 0;
  let totalMs = 0;
  let firstTriadRoundTotal = 0;
  const roundList: number[] = [];
  const tierAgg: Record<string, { calls: number; ms: number; maxMs: number }> = {};
  const decided: MatchResult[] = [];
  for (const r of results) {
    if (r.crashed) {
      sum.crashes++;
      sum.errors.push(`seed ${r.spec.seed} (${r.spec.sides[0].label} vs ${r.spec.sides[1].label}): ${r.error}`);
    }
    sum.illegalActions += r.illegalActions;
    if (r.timedOut) sum.timeouts++;
    sum.aiLatency.calls += r.aiCalls;
    sum.aiLatency.maxMs = Math.max(sum.aiLatency.maxMs, r.aiMaxMs);
    totalMs += r.aiTimeMs;
    for (const [tier, b] of Object.entries(r.aiTimeByTier)) {
      const t = (tierAgg[tier] ??= { calls: 0, ms: 0, maxMs: 0 });
      t.calls += b!.calls;
      t.ms += b!.ms;
      t.maxMs = Math.max(t.maxMs, b!.maxMs);
    }
    if (r.crashed || r.timedOut || r.winner === null) {
      sum.draws++;
      continue;
    }
    decided.push(r);
    turnTotal += r.turns;
    sum.turns.min = Math.min(sum.turns.min, r.turns);
    sum.turns.max = Math.max(sum.turns.max, r.turns);
    const rounds = Math.ceil(r.turns / 2);
    roundList.push(rounds);
    sum.rounds.histogram[rounds] = (sum.rounds.histogram[rounds] ?? 0) + 1;
    if (r.winner === 0) sum.p1Wins++;
    else sum.p2Wins++;

    let triadSeen = false;
    let firstTriad: { turn: number; player: PlayerIndex } | null = null;
    for (const p of [0, 1] as const) {
      const st = r.stats[p];
      for (const src of RADIANCE_SOURCES) sum.radianceSources[src] += st.radiance[src];
      sum.radianceSources.claimBonus += st.claimBonus;
      sum.claims.total += st.claims;
      sum.claims.eclipse += st.eclipseClaims;
      for (const n of Object.values(st.kindles)) sum.kindles += n;
      for (const n of Object.values(st.plays)) sum.plays += n;
      if (st.firstTriadTurn !== null) {
        triadSeen = true;
        if (!firstTriad || st.firstTriadTurn < firstTriad.turn) firstTriad = { turn: st.firstTriadTurn, player: p };
      }
    }
    if (triadSeen && firstTriad) {
      sum.triad.gamesWithTriad++;
      const round = Math.ceil(firstTriad.turn / 2);
      firstTriadRoundTotal += round;
      if (round <= 4) {
        sum.triad.earlyTriadGames++;
        if (r.winner === firstTriad.player) sum.triad.earlyTriadWins++;
      }
    }

    const { category, tags } = r.spec;
    if (category === 'starter-vs-warden') {
      const starterSeat = Number(tags.starterSeat) as PlayerIndex;
      const starterWon = r.winner === starterSeat;
      bump(sum.starterWinRate, tags.starter!, starterWon);
      const seats = (sum.starterSeatWinRate[tags.starter!] ??= [{ wins: 0, games: 0 }, { wins: 0, games: 0 }]);
      seats[starterSeat].games++;
      if (starterWon) seats[starterSeat].wins++;
      bump((sum.starterVsWarden[tags.starter!] ??= {}), tags.warden!, starterWon);
      bump(sum.wardenWinRate, tags.warden!, !starterWon);
      const st = r.stats[starterSeat];
      const src = (sum.starterRadiance[tags.starter!] ??= emptySources());
      for (const k of RADIANCE_SOURCES) src[k] += st.radiance[k];
      src.claimBonus += st.claimBonus;
      const kr = (sum.starterKindleRatio[tags.starter!] ??= { kindles: 0, plays: 0 });
      for (const n of Object.values(st.kindles)) kr.kindles += n;
      for (const n of Object.values(st.plays)) kr.plays += n;
    } else if (category === 'skill-gap') {
      sum.masterVsStandard.games++;
      if (r.winner === Number(tags.masterSeat)) sum.masterVsStandard.masterWins++;
    }
  }
  const n = decided.length;
  sum.turns.avg = n ? turnTotal / n : 0;
  if (!Number.isFinite(sum.turns.min)) sum.turns.min = 0;
  sum.rounds.avg = n ? roundList.reduce((a, b) => a + b, 0) / n : 0;
  roundList.sort((a, b) => a - b);
  sum.rounds.median = n ? roundList[Math.floor(n / 2)]! : 0;
  for (const cut of [4, 5, 6, 7, 8, 9, 10, 12]) sum.endedByRound[cut] = n ? roundList.filter((x) => x <= cut).length / n : 0;
  sum.claims.perSeatPerGame = n ? sum.claims.total / (2 * n) : 0;
  sum.triad.avgFirstTriadRound = sum.triad.gamesWithTriad ? firstTriadRoundTotal / sum.triad.gamesWithTriad : 0;
  sum.aiLatency.avgMs = sum.aiLatency.calls ? totalMs / sum.aiLatency.calls : 0;
  for (const [tier, t] of Object.entries(tierAgg)) sum.aiLatency.byTier[tier] = { calls: t.calls, avgMs: t.calls ? t.ms / t.calls : 0, maxMs: t.maxMs };

  // Per-card stats, with a deck-relative win-rate delta.
  const deckRec: Record<string, WinRec> = {};
  for (const r of decided) for (const p of [0, 1] as const) bump(deckRec, r.spec.sides[p].deckId ?? r.spec.sides[p].label, r.winner === p);
  const cards = new Map<string, CardStat & { expected: number }>();
  const cardRec = (id: string) => {
    let c = cards.get(id);
    if (!c) cards.set(id, (c = { cardId: id, plays: 0, kindles: 0, gamesPlayed: 0, winsPlayed: 0, winRateDelta: 0, expected: 0 }));
    return c;
  };
  for (const r of decided) {
    for (const p of [0, 1] as const) {
      const st = r.stats[p];
      const dr = deckRec[r.spec.sides[p].deckId ?? r.spec.sides[p].label]!;
      for (const [id, k] of Object.entries(st.kindles)) cardRec(id).kindles += k;
      for (const [id, k] of Object.entries(st.plays)) {
        const c = cardRec(id);
        c.plays += k;
        c.gamesPlayed++;
        c.expected += dr.wins / dr.games;
        if (r.winner === p) c.winsPlayed++;
      }
    }
  }
  sum.cards = [...cards.values()].map(({ expected, ...c }) => ({ ...c, winRateDelta: c.gamesPlayed ? (c.winsPlayed - expected) / c.gamesPlayed : 0 }));
  return sum;
}

const pct = (w: number, g: number): string => (g ? `${((100 * w) / g).toFixed(1)}%` : 'n/a');
const share = (x: number, total: number): string => (total ? `${((100 * x) / total).toFixed(1)}%` : 'n/a');

export interface FormatOptions {
  /** Print the per-card tables (top/bottom by win-rate delta, most-Kindled). */
  cards?: boolean;
  /** Minimum games-played for a card to appear in the win-rate tables. */
  minCardGames?: number;
}

export function formatSummary(sum: SimSummary, elapsedMs?: number, opts: FormatOptions = {}): string {
  const lines: string[] = [];
  const rule = '─'.repeat(64);
  const decided = sum.p1Wins + sum.p2Wins;
  lines.push(rule, ' CINDERLOOM BALANCE SIMULATION', rule);
  lines.push(`Total games            ${sum.games}`);
  lines.push(`Crashes                ${sum.crashes}`);
  lines.push(`Illegal actions        ${sum.illegalActions}`);
  lines.push(`Turn-limit timeouts    ${sum.timeouts}  (cap ${SIM_TURN_LIMIT} turns)`);
  if (elapsedMs !== undefined) lines.push(`Wall time              ${(elapsedMs / 1000).toFixed(2)}s`);
  lines.push('', 'Win rate by Starter Deck (vs all Wardens, both seats)        as P1    as P2');
  for (const d of STARTER_DECKS) {
    const r = sum.starterWinRate[d.id] ?? { wins: 0, games: 0 };
    const seats = sum.starterSeatWinRate[d.id];
    const seatTxt = seats ? `  ${pct(seats[0].wins, seats[0].games).padStart(6)}  ${pct(seats[1].wins, seats[1].games).padStart(6)}` : '';
    lines.push(`  ${d.name.padEnd(22)} ${String(r.wins).padStart(4)}/${String(r.games).padEnd(4)}  ${pct(r.wins, r.games).padStart(6)}            ${seatTxt}`);
  }
  lines.push('', `Starter deck × Warden (starter win %)   ${WARDENS.map((w) => w.name.split(' ')[0]!.padStart(8)).join('')}`);
  for (const d of STARTER_DECKS) {
    const row = sum.starterVsWarden[d.id] ?? {};
    lines.push(`  ${d.name.padEnd(37)} ${WARDENS.map((w) => pct(row[w.id]?.wins ?? 0, row[w.id]?.games ?? 0).padStart(8)).join('')}`);
  }
  lines.push('', 'Win rate by Warden (vs all Starter Decks, both seats)');
  for (const w of WARDENS) {
    const r = sum.wardenWinRate[w.id] ?? { wins: 0, games: 0 };
    lines.push(`  ${`${w.name} [${w.tier}]`.padEnd(36)} ${String(r.wins).padStart(4)}/${String(r.games).padEnd(4)}  ${pct(r.wins, r.games)}`);
  }
  lines.push('', 'Seat balance (all decided games)');
  lines.push(`  P1 wins  ${sum.p1Wins}/${decided}  ${pct(sum.p1Wins, decided)}`);
  lines.push(`  P2 wins  ${sum.p2Wins}/${decided}  ${pct(sum.p2Wins, decided)}`);
  lines.push('', 'AI skill gap (identical decks)');
  lines.push(`  Master vs Standard  ${sum.masterVsStandard.masterWins}/${sum.masterVsStandard.games}  ${pct(sum.masterVsStandard.masterWins, sum.masterVsStandard.games)}`);
  lines.push('', 'Game length');
  lines.push(`  total turns        avg ${sum.turns.avg.toFixed(1)}   min ${sum.turns.min}   max ${sum.turns.max}`);
  lines.push(`  turns per player   avg ${sum.rounds.avg.toFixed(2)}   median ${sum.rounds.median}`);
  lines.push(`  ended within N turns/player  ${Object.entries(sum.endedByRound).map(([k, v]) => `≤${k}: ${(100 * v).toFixed(0)}%`).join('  ')}`);
  const hist = Object.entries(sum.rounds.histogram).sort((a, b) => Number(a[0]) - Number(b[0]));
  lines.push(`  histogram          ${hist.map(([k, v]) => `${k}:${v}`).join(' ')}`);
  const rs = sum.radianceSources;
  const radTotal = rs.shrine + rs.triad + rs.claim + rs.ability + rs.fatigue;
  lines.push('', 'Radiance sources (all seats, decided games)');
  lines.push(
    `  Shrine control ${share(rs.shrine, radTotal)}   Triad ${share(rs.triad, radTotal)}   Claims ${share(rs.claim - rs.claimBonus, radTotal)}` +
      ` (+${share(rs.claimBonus, radTotal)} Claim bonus)   Card effects ${share(rs.ability, radTotal)}   Fatigue ${share(rs.fatigue, radTotal)}`,
  );
  lines.push(
    `  Claims per seat per game ${sum.claims.perSeatPerGame.toFixed(2)}  (${share(sum.claims.eclipse, sum.claims.total)} at Eclipse)` +
      `   Triad in ${share(sum.triad.gamesWithTriad, decided)} of games, first at turn/player ${sum.triad.avgFirstTriadRound.toFixed(1)}`,
  );
  lines.push(`  Early Triad (by turn/player 4): ${sum.triad.earlyTriadGames} games, that seat won ${pct(sum.triad.earlyTriadWins, sum.triad.earlyTriadGames)}`);
  lines.push('  Per starter deck (as starter):      Shrine   Triad   Claim   Bonus  Effect   Kindle:Play');
  for (const d of STARTER_DECKS) {
    const r = sum.starterRadiance[d.id];
    const k = sum.starterKindleRatio[d.id];
    if (!r || !k) continue;
    const tot = r.shrine + r.triad + r.claim + r.ability + r.fatigue;
    lines.push(
      `    ${d.name.padEnd(32)}${[r.shrine, r.triad, r.claim - r.claimBonus, r.claimBonus, r.ability].map((x) => share(x, tot).padStart(8)).join('')}   ${(k.kindles / Math.max(1, k.plays)).toFixed(2)}`,
    );
  }
  lines.push(`  Kindle : play ratio (all seats)  ${sum.kindles} : ${sum.plays}  = ${(sum.kindles / Math.max(1, sum.plays)).toFixed(2)}`);
  if (opts.cards) {
    const min = opts.minCardGames ?? Math.max(10, Math.round(decided / 40));
    const eligible = sum.cards.filter((c) => c.gamesPlayed >= min);
    const row = (c: CardStat) =>
      `    ${getCard(c.cardId).name.padEnd(32)} played ${String(c.plays).padStart(5)}  kindled ${String(c.kindles).padStart(5)}  WR ${pct(c.winsPlayed, c.gamesPlayed).padStart(6)}  Δ ${(c.winRateDelta >= 0 ? '+' : '') + (100 * c.winRateDelta).toFixed(1)}`;
    const byDelta = [...eligible].sort((a, b) => b.winRateDelta - a.winRateDelta);
    lines.push('', `Cards: top 10 by win-rate-when-played Δ vs their decks (≥${min} games)`);
    for (const c of byDelta.slice(0, 10)) lines.push(row(c));
    lines.push('Cards: bottom 10');
    for (const c of byDelta.slice(-10).reverse()) lines.push(row(c));
    lines.push('Cards: most often Kindled instead of played (kindle share)');
    const byKindle = sum.cards.filter((c) => c.plays + c.kindles >= min).sort((a, b) => b.kindles / (b.plays + b.kindles) - a.kindles / (a.plays + a.kindles));
    for (const c of byKindle.slice(0, 10)) lines.push(`${row(c)}  kindle ${share(c.kindles, c.plays + c.kindles)}`);
  }
  lines.push('', 'chooseAiAction latency');
  lines.push(`  overall  ${sum.aiLatency.avgMs.toFixed(2)} ms avg over ${sum.aiLatency.calls} calls (max ${sum.aiLatency.maxMs.toFixed(1)} ms)`);
  for (const tier of WARDEN_TIERS) {
    const t = sum.aiLatency.byTier[tier];
    if (t) lines.push(`  ${tier.padEnd(9)} ${t.avgMs.toFixed(2)} ms avg over ${t.calls} calls (max ${t.maxMs.toFixed(1)} ms)`);
  }
  if (sum.errors.length) {
    lines.push('', 'Errors');
    for (const e of sum.errors.slice(0, 20)) lines.push(`  ${e}`);
  }
  lines.push(rule);
  return lines.join('\n');
}

export function runSimulation(games = SCHEDULE_PASS_GAMES, baseSeed = 1000): { summary: SimSummary; results: MatchResult[]; elapsedMs: number } {
  const passes = Math.max(1, Math.ceil(games / SCHEDULE_PASS_GAMES));
  const t0 = now();
  const results = buildSchedule(passes, baseSeed).map((spec) => simulateMatch(spec));
  return { summary: summarize(results), results, elapsedMs: now() - t0 };
}

// ---------------------------------------------------------------- CLI
//
//   npm run sim -- 960            # games (rounded up to whole schedule passes)
//   npm run sim -- 960 --cards    # also print per-card tables
//   npm run sim -- 960 --seed 5000
//   npm run sim -- 512 --bots     # AI tiers vs scripted bots (rounded up to whole BOT_PASS_GAMES passes)

const isMain = (() => {
  if (typeof process === 'undefined' || !process.argv?.[1]) return false;
  try {
    return import.meta.url === new URL(`file://${process.argv[1]}`).href || process.argv[1].endsWith('sim.ts');
  } catch {
    return false;
  }
})();

if (isMain) {
  const args = process.argv.slice(2);
  const num = args.find((a) => /^\d+$/.test(a));
  const games = num ? Number(num) : SCHEDULE_PASS_GAMES;
  const seedIdx = args.indexOf('--seed');
  const baseSeed = seedIdx >= 0 ? Number(args[seedIdx + 1]) || 1000 : 1000;
  if (args.includes('--bots')) {
    const t0 = now();
    const results = buildBotSchedule(Math.max(1, Math.ceil(games / BOT_PASS_GAMES)), baseSeed).map((spec) => simulateMatch(spec));
    const m = summarizeBots(results);
    console.log(formatBotMatrix(m, summarize(results).aiLatency, now() - t0));
    if (m.crashes || m.illegalActions) process.exitCode = 1;
  } else {
    const { summary, elapsedMs } = runSimulation(games, baseSeed);
    console.log(formatSummary(summary, elapsedMs, { cards: args.includes('--cards') }));
    const ok = summary.crashes === 0 && summary.illegalActions === 0 && summary.timeouts === 0;
    if (!ok) process.exitCode = 1;
  }
}
