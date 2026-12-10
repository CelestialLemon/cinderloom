// Headless balance & stress simulation harness.
//
//   npm run sim            # default 96 games
//   npm run sim -- 192     # scale up (rounded up to whole schedule passes)
//
// Exercises full AI-vs-AI matches and verifies there are no crashes, no
// illegal actions and no turn-limit timeouts.

import { chooseAiAction, chooseAiMulligan } from './ai';
import { STARTER_DECKS, WARDENS, type WardenTier } from './decks';
import { applyAction, createGame, isLegalAction } from './rules';
import type { GameState, PlayerIndex } from './types';

export const SIM_TURN_LIMIT = 50;
const MAX_ACTIONS_PER_TURN = 200;

export interface MatchSide {
  label: string;
  deck: string[];
  tier: WardenTier;
}

export type MatchCategory = 'starter-vs-warden' | 'mirror' | 'skill-gap';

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
  aiTimeByTier: Partial<Record<WardenTier, { calls: number; ms: number }>>;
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
    aiTimeByTier: {},
  };
  try {
    let s: GameState = createGame({
      seed: spec.seed,
      decks: [spec.sides[0].deck, spec.sides[1].deck],
      playerNames: [spec.sides[0].label, spec.sides[1].label],
    });
    for (const p of [0, 1] as const) {
      const swap = chooseAiMulligan(s, p, spec.sides[p].tier);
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
      const t0 = now();
      const action = chooseAiAction(s, side.tier, spec.seed + s.turnNumber * 31 + actionsThisTurn);
      const dt = now() - t0;
      result.aiCalls++;
      result.aiTimeMs += dt;
      const bucket = (result.aiTimeByTier[side.tier] ??= { calls: 0, ms: 0 });
      bucket.calls++;
      bucket.ms += dt;
      if (!isLegalAction(s, action)) {
        result.illegalActions++;
        throw new Error(`Illegal AI action on turn ${s.turnNumber}: ${JSON.stringify(action)}`);
      }
      s = applyAction(s, action).state;
      if (s.turnNumber !== lastTurn) {
        lastTurn = s.turnNumber;
        actionsThisTurn = 0;
      } else if (++actionsThisTurn > MAX_ACTIONS_PER_TURN) {
        throw new Error(`Turn ${s.turnNumber} exceeded ${MAX_ACTIONS_PER_TURN} actions.`);
      }
    }
    result.winner = s.winner;
    result.turns = s.turnNumber;
  } catch (e) {
    result.crashed = true;
    result.error = e instanceof Error ? e.message : String(e);
  }
  return result;
}

// ---------------------------------------------------------------- schedule

/** Build the match schedule. One pass = 96 games; `passes` repeats with fresh seeds. */
export function buildSchedule(passes = 1, baseSeed = 1000): MatchSpec[] {
  const specs: MatchSpec[] = [];
  let seed = baseSeed;
  for (let pass = 0; pass < passes; pass++) {
    // 1. Every starter deck vs every Warden, from both seats, 2 seeds each (64 games).
    for (const deck of STARTER_DECKS) {
      for (const w of WARDENS) {
        for (let rep = 0; rep < 2; rep++) {
          for (const starterSeat of [0, 1] as const) {
            const starter: MatchSide = { label: deck.name, deck: deck.cards, tier: 'tactician' };
            const warden: MatchSide = { label: w.name, deck: w.deck, tier: w.tier };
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
        const side: MatchSide = { label: deck.name, deck: deck.cards, tier: 'tactician' };
        specs.push({ category: 'mirror', seed: seed++, sides: [side, { ...side }], tags: { starter: deck.id } });
      }
    }
    // 3. Skill gap: master vs standard with identical decks, both seats (16 games).
    for (const deck of STARTER_DECKS) {
      for (let rep = 0; rep < 2; rep++) {
        for (const masterSeat of [0, 1] as const) {
          const master: MatchSide = { label: `${deck.name} (master)`, deck: deck.cards, tier: 'master' };
          const standard: MatchSide = { label: `${deck.name} (standard)`, deck: deck.cards, tier: 'standard' };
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

// ---------------------------------------------------------------- reporting

export interface SimSummary {
  games: number;
  crashes: number;
  illegalActions: number;
  timeouts: number;
  p1Wins: number;
  p2Wins: number;
  draws: number;
  starterWinRate: Record<string, { wins: number; games: number }>;
  wardenWinRate: Record<string, { wins: number; games: number }>;
  masterVsStandard: { masterWins: number; games: number };
  turns: { avg: number; min: number; max: number };
  aiLatency: { calls: number; avgMs: number; byTier: Record<string, { calls: number; avgMs: number }> };
  errors: string[];
}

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
    wardenWinRate: {},
    masterVsStandard: { masterWins: 0, games: 0 },
    turns: { avg: 0, min: Infinity, max: 0 },
    aiLatency: { calls: 0, avgMs: 0, byTier: {} },
    errors: [],
  };
  const bump = (rec: Record<string, { wins: number; games: number }>, key: string, won: boolean) => {
    const r = (rec[key] ??= { wins: 0, games: 0 });
    r.games++;
    if (won) r.wins++;
  };
  let turnTotal = 0;
  let turnGames = 0;
  let totalMs = 0;
  const tierAgg: Record<string, { calls: number; ms: number }> = {};
  for (const r of results) {
    if (r.crashed) {
      sum.crashes++;
      sum.errors.push(`seed ${r.spec.seed} (${r.spec.sides[0].label} vs ${r.spec.sides[1].label}): ${r.error}`);
    }
    sum.illegalActions += r.illegalActions;
    if (r.timedOut) sum.timeouts++;
    sum.aiLatency.calls += r.aiCalls;
    totalMs += r.aiTimeMs;
    for (const [tier, b] of Object.entries(r.aiTimeByTier)) {
      const t = (tierAgg[tier] ??= { calls: 0, ms: 0 });
      t.calls += b!.calls;
      t.ms += b!.ms;
    }
    if (r.crashed || r.timedOut || r.winner === null) {
      sum.draws++;
      continue;
    }
    turnTotal += r.turns;
    turnGames++;
    sum.turns.min = Math.min(sum.turns.min, r.turns);
    sum.turns.max = Math.max(sum.turns.max, r.turns);
    if (r.winner === 0) sum.p1Wins++;
    else sum.p2Wins++;
    const { category, tags } = r.spec;
    if (category === 'starter-vs-warden') {
      const starterSeat = Number(tags.starterSeat) as PlayerIndex;
      const starterWon = r.winner === starterSeat;
      bump(sum.starterWinRate, tags.starter!, starterWon);
      bump(sum.wardenWinRate, tags.warden!, !starterWon);
    } else if (category === 'skill-gap') {
      sum.masterVsStandard.games++;
      if (r.winner === Number(tags.masterSeat)) sum.masterVsStandard.masterWins++;
    }
  }
  sum.turns.avg = turnGames ? turnTotal / turnGames : 0;
  if (!Number.isFinite(sum.turns.min)) sum.turns.min = 0;
  sum.aiLatency.avgMs = sum.aiLatency.calls ? totalMs / sum.aiLatency.calls : 0;
  for (const [tier, t] of Object.entries(tierAgg)) sum.aiLatency.byTier[tier] = { calls: t.calls, avgMs: t.calls ? t.ms / t.calls : 0 };
  return sum;
}

const pct = (w: number, g: number): string => (g ? `${((100 * w) / g).toFixed(1)}%` : 'n/a');

export function formatSummary(sum: SimSummary, elapsedMs?: number): string {
  const lines: string[] = [];
  const rule = '─'.repeat(56);
  lines.push(rule, ' CINDERLOOM BALANCE SIMULATION', rule);
  lines.push(`Total games            ${sum.games}`);
  lines.push(`Crashes                ${sum.crashes}`);
  lines.push(`Illegal actions        ${sum.illegalActions}`);
  lines.push(`Turn-limit timeouts    ${sum.timeouts}  (cap ${SIM_TURN_LIMIT} turns)`);
  if (elapsedMs !== undefined) lines.push(`Wall time              ${(elapsedMs / 1000).toFixed(2)}s`);
  lines.push('', 'Win rate by Starter Deck (vs all Wardens, both seats)');
  for (const d of STARTER_DECKS) {
    const r = sum.starterWinRate[d.id] ?? { wins: 0, games: 0 };
    lines.push(`  ${d.name.padEnd(22)} ${String(r.wins).padStart(3)}/${String(r.games).padEnd(3)}  ${pct(r.wins, r.games)}`);
  }
  lines.push('', 'Win rate by Warden (vs all Starter Decks, both seats)');
  for (const w of WARDENS) {
    const r = sum.wardenWinRate[w.id] ?? { wins: 0, games: 0 };
    lines.push(`  ${`${w.name} [${w.tier}]`.padEnd(36)} ${String(r.wins).padStart(3)}/${String(r.games).padEnd(3)}  ${pct(r.wins, r.games)}`);
  }
  const decided = sum.p1Wins + sum.p2Wins;
  lines.push('', 'Seat balance (all decided games)');
  lines.push(`  P1 wins  ${sum.p1Wins}/${decided}  ${pct(sum.p1Wins, decided)}`);
  lines.push(`  P2 wins  ${sum.p2Wins}/${decided}  ${pct(sum.p2Wins, decided)}`);
  lines.push('', 'AI skill gap (identical decks)');
  lines.push(`  Master vs Standard  ${sum.masterVsStandard.masterWins}/${sum.masterVsStandard.games}  ${pct(sum.masterVsStandard.masterWins, sum.masterVsStandard.games)}`);
  lines.push('', 'Game length (turns)');
  lines.push(`  avg ${sum.turns.avg.toFixed(1)}   min ${sum.turns.min}   max ${sum.turns.max}`);
  lines.push('', 'chooseAiAction latency');
  lines.push(`  overall  ${sum.aiLatency.avgMs.toFixed(2)} ms avg over ${sum.aiLatency.calls} calls`);
  for (const tier of ['standard', 'tactician', 'stalwart', 'master']) {
    const t = sum.aiLatency.byTier[tier];
    if (t) lines.push(`  ${tier.padEnd(9)} ${t.avgMs.toFixed(2)} ms avg over ${t.calls} calls`);
  }
  if (sum.errors.length) {
    lines.push('', 'Errors');
    for (const e of sum.errors.slice(0, 20)) lines.push(`  ${e}`);
  }
  lines.push(rule);
  return lines.join('\n');
}

export function runSimulation(games = 96, baseSeed = 1000): { summary: SimSummary; results: MatchResult[]; elapsedMs: number } {
  const passes = Math.max(1, Math.ceil(games / 96));
  const t0 = now();
  const results = buildSchedule(passes, baseSeed).map((spec) => simulateMatch(spec));
  return { summary: summarize(results), results, elapsedMs: now() - t0 };
}

// ---------------------------------------------------------------- CLI

const isMain = (() => {
  if (typeof process === 'undefined' || !process.argv?.[1]) return false;
  try {
    return import.meta.url === new URL(`file://${process.argv[1]}`).href || process.argv[1].endsWith('sim.ts');
  } catch {
    return false;
  }
})();

if (isMain) {
  const arg = Number(process.argv[2]);
  const games = Number.isFinite(arg) && arg > 0 ? arg : 96;
  const { summary, elapsedMs } = runSimulation(games);
  console.log(formatSummary(summary, elapsedMs));
  const ok = summary.crashes === 0 && summary.illegalActions === 0 && summary.timeouts === 0;
  if (!ok) process.exitCode = 1;
}
