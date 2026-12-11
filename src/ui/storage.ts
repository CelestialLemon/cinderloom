// Cinderloom — local persistence for custom decks, match history, the
// player's last Quick Battle selection and the Sanctum Trial run. Every accessor is guarded so it is a
// safe no-op outside the browser (SSR, Node, Vitest) or with storage blocked.

import { isTrialRun, summarizeRun, type TrialRun } from '../engine/trial';

export interface CustomDeck {
  id: string;
  name: string;
  cards: string[];
  updatedAt: number;
  origin?: 'custom' | 'draft' | 'starter-copy';
}

export interface MatchRecord {
  id: string;
  timestamp: number;
  playerDeckName: string;
  wardenId: string;
  won: boolean;
  turns: number;
  playerRadiance: number;
  aiRadiance: number;
  mode: 'quick' | 'draft' | 'trial';
}

export interface LastSelection {
  deckId: string;
  wardenId: string;
}

const KEYS = {
  decks: 'cinderloom.customDecks.v1',
  history: 'cinderloom.matchHistory.v1',
  last: 'cinderloom.lastSelection.v1',
  coach: 'cinderloom.coach.v1',
  trialRun: 'cinderloom.trialRun.v1',
  trialBest: 'cinderloom.trialBest.v1',
} as const;

/** Most recent matches kept on disk. */
const MAX_HISTORY = 50;

function storage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function readJson<T>(key: string): T | null {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded or storage disabled — persistence is best-effort.
  }
}

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

function isCustomDeck(v: unknown): v is CustomDeck {
  if (!v || typeof v !== 'object') return false;
  const d = v as Record<string, unknown>;
  return typeof d.id === 'string' && typeof d.name === 'string' && isStringArray(d.cards) && typeof d.updatedAt === 'number';
}

function isMatchRecord(v: unknown): v is MatchRecord {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.timestamp === 'number' &&
    typeof r.playerDeckName === 'string' &&
    typeof r.wardenId === 'string' &&
    typeof r.won === 'boolean' &&
    typeof r.turns === 'number' &&
    typeof r.playerRadiance === 'number' &&
    typeof r.aiRadiance === 'number' &&
    (r.mode === 'quick' || r.mode === 'draft' || r.mode === 'trial')
  );
}

// ---------------------------------------------------------------- decks

/** Saved custom decks, most recently updated first. */
export function loadCustomDecks(): CustomDeck[] {
  const raw = readJson<unknown>(KEYS.decks);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isCustomDeck).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Insert or replace (by id) a custom deck. */
export function saveCustomDeck(deck: CustomDeck): void {
  const decks = loadCustomDecks().filter((d) => d.id !== deck.id);
  decks.unshift({ ...deck, cards: [...deck.cards] });
  writeJson(KEYS.decks, decks);
}

export function deleteCustomDeck(id: string): void {
  writeJson(
    KEYS.decks,
    loadCustomDecks().filter((d) => d.id !== id),
  );
}

// ---------------------------------------------------------------- history

/** Match history, newest first. */
export function loadMatchHistory(): MatchRecord[] {
  const raw = readJson<unknown>(KEYS.history);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isMatchRecord).sort((a, b) => b.timestamp - a.timestamp);
}

export function recordMatchResult(record: MatchRecord): void {
  const history = loadMatchHistory().filter((r) => r.id !== record.id);
  history.unshift(record);
  writeJson(KEYS.history, history.slice(0, MAX_HISTORY));
}

/** Ids of every Warden the player has beaten at least once. */
export function getDefeatedWardenIds(): string[] {
  const ids = new Set<string>();
  for (const r of loadMatchHistory()) if (r.won) ids.add(r.wardenId);
  return [...ids];
}

// ---------------------------------------------------------------- last selection

export function loadLastSelection(): LastSelection | null {
  const raw = readJson<unknown>(KEYS.last);
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.deckId !== 'string' || typeof r.wardenId !== 'string') return null;
  return { deckId: r.deckId, wardenId: r.wardenId };
}

export function saveLastSelection(sel: LastSelection): void {
  writeJson(KEYS.last, { deckId: sel.deckId, wardenId: sel.wardenId });
}

// ---------------------------------------------------------------- battle coach

/** First-match guidance: whether tips are shown, and which ones were already learned. */
export interface CoachPrefs {
  enabled: boolean;
  seen: string[];
}

export function loadCoachPrefs(): CoachPrefs {
  const raw = readJson<unknown>(KEYS.coach);
  if (!raw || typeof raw !== 'object') return { enabled: true, seen: [] };
  const r = raw as Record<string, unknown>;
  return { enabled: r.enabled !== false, seen: isStringArray(r.seen) ? r.seen : [] };
}

export function saveCoachPrefs(prefs: CoachPrefs): void {
  writeJson(KEYS.coach, { enabled: prefs.enabled, seen: [...new Set(prefs.seen)] });
}

/** Short random id for decks / match records. */
export function makeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

// ---------------------------------------------------------------- Sanctum Trial

/** The in-progress (or just-finished, not yet dismissed) Trial run. */
export function loadTrialRun(): TrialRun | null {
  const raw = readJson<unknown>(KEYS.trialRun);
  return isTrialRun(raw) ? raw : null;
}

export function saveTrialRun(run: TrialRun): void {
  writeJson(KEYS.trialRun, run);
}

export function clearTrialRun(): void {
  const s = storage();
  try {
    s?.removeItem(KEYS.trialRun);
  } catch {
    // ignore
  }
}

/** Best Trial result across runs. */
export interface TrialBest {
  /** Most bouts won in a single run. */
  boutsWon: number;
  totalBouts: number;
  victories: number;
  runs: number;
  deckName: string;
  timestamp: number;
}

export function loadTrialBest(): TrialBest | null {
  const raw = readJson<unknown>(KEYS.trialBest);
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.boutsWon !== 'number' || typeof r.runs !== 'number' || typeof r.victories !== 'number') return null;
  return {
    boutsWon: r.boutsWon,
    totalBouts: typeof r.totalBouts === 'number' ? r.totalBouts : 5,
    victories: r.victories,
    runs: r.runs,
    deckName: typeof r.deckName === 'string' ? r.deckName : '',
    timestamp: typeof r.timestamp === 'number' ? r.timestamp : 0,
  };
}

/** Fold a finished run (victory or defeat) into the best record. Returns the new record. */
export function recordTrialEnd(run: TrialRun): TrialBest {
  const sum = summarizeRun(run);
  const prev = loadTrialBest();
  const better = !prev || sum.boutsWon > prev.boutsWon;
  const next: TrialBest = {
    boutsWon: better ? sum.boutsWon : prev!.boutsWon,
    totalBouts: sum.totalBouts,
    victories: (prev?.victories ?? 0) + (sum.victory ? 1 : 0),
    runs: (prev?.runs ?? 0) + 1,
    deckName: better ? run.deckName : prev!.deckName,
    timestamp: better ? (run.endedAt ?? Date.now()) : prev!.timestamp,
  };
  writeJson(KEYS.trialBest, next);
  return next;
}
