// Cinderloom — top-level screen state machine: Hub → Draft / Workshop / Trial → Battle.
//
// The Hub and Field Guide ship in the entry chunk; the Draft, Workshop and
// Battlefield screens are lazy-loaded so each lands in its own chunk (and the
// production build stays under Vite's chunk-size warning limit). Imports go to
// the concrete modules rather than the `./ui` barrel so Rollup/Rolldown can
// actually split them.
import { Suspense, lazy, useCallback, useEffect, useState, type ReactElement } from 'react';
import { WARDENS } from './engine';
import {
  acceptDefeat,
  beginBout,
  boutSetup,
  chooseBoon,
  forfeitBout,
  getRelic,
  recordBoutResult,
  skipBoon,
  startTrialRun,
  useEmber,
  type BoonPick,
  type MatchModifiers,
  type TrialOrigin,
  type TrialRun,
} from './engine';
import { RulesModal } from './ui/RulesModal';
import { TitleHub } from './ui/hub/TitleHub';
import {
  clearTrialRun,
  deleteCustomDeck,
  loadTrialBest,
  loadTrialRun,
  recordTrialEnd,
  saveTrialRun,
  getDefeatedWardenIds,
  loadCustomDecks,
  loadLastSelection,
  loadMatchHistory,
  recordMatchResult,
  saveCustomDeck,
  type CustomDeck,
  type MatchRecord,
  type TrialBest,
} from './ui/storage';

const loadDraft = () => import('./ui/draft/SanctumDraftScreen');
const loadWorkshop = () => import('./ui/workshop/DeckWorkshopScreen');
const loadBattle = () => import('./ui/battle/BattlefieldScreen');
const loadTrial = () => import('./ui/trial/TrialScreen');

const SanctumDraftScreen = lazy(() => loadDraft().then((m) => ({ default: m.SanctumDraftScreen })));
const DeckWorkshopScreen = lazy(() => loadWorkshop().then((m) => ({ default: m.DeckWorkshopScreen })));
const BattlefieldScreen = lazy(() => loadBattle().then((m) => ({ default: m.BattlefieldScreen })));
const TrialScreen = lazy(() => loadTrial().then((m) => ({ default: m.TrialScreen })));

/** Shown for the instant a lazily-loaded screen chunk is fetched. */
function ScreenFallback(): ReactElement {
  return (
    <div className="flex h-screen w-full items-center justify-center" role="status" aria-live="polite">
      <span className="font-display text-[13px] tracking-[0.3em] text-amber-200/70 uppercase animate-pulse">Kindling…</span>
    </div>
  );
}

interface BattleConfig {
  cards: string[];
  deckName: string;
  wardenId: string;
  mode: 'quick' | 'draft' | 'trial';
  seed: number;
  modifiers?: MatchModifiers;
  /** Sanctum Trial bout details (header chip, leave warning, summary). */
  trial?: { label: string; ascendant: boolean; relicSummary: string[]; forfeitNote: string };
  /** Bumped for every new match so the Battlefield remounts cleanly. */
  nonce: number;
}

type Screen =
  | { name: 'hub' }
  | { name: 'draft' }
  | { name: 'workshop'; initialDeckId?: string }
  | { name: 'trial' }
  | { name: 'trialDraft' }
  | { name: 'battle'; battle: BattleConfig };

const freshSeed = (): number => (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;

/** Test-only: `?trialDebug` exposes `window.__cinderloomTrialForce(won)` during a Trial bout to skip playing it out. */
const TRIAL_DEBUG = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('trialDebug');

type TrialDebugWindow = Window & { __cinderloomTrialForce?: (won: boolean) => void };

/**
 * Load the saved Trial run. A run still marked `boutInProgress` means the
 * player reloaded or closed the tab mid-bout: that bout is forfeited (a loss)
 * before anything else sees the run, so a bout can't be retried for free.
 */
function loadTrialRunResolvingForfeit(): TrialRun | null {
  const run = loadTrialRun();
  if (!run?.boutInProgress) return run;
  const next = forfeitBout(run, Date.now());
  saveTrialRun(next);
  if (next.stage === 'defeat') recordTrialEnd(next);
  return next;
}

const makeRunId = (): string => `trial-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export default function App(): ReactElement {
  const [screen, setScreen] = useState<Screen>({ name: 'hub' });
  const [rulesOpen, setRulesOpen] = useState(false);
  const [customDecks, setCustomDecks] = useState<CustomDeck[]>(() => loadCustomDecks());
  const [matchHistory, setMatchHistory] = useState<MatchRecord[]>(() => loadMatchHistory());
  const [defeatedWardenIds, setDefeatedWardenIds] = useState<string[]>(() => getDefeatedWardenIds());
  const [nonce, setNonce] = useState(1);
  const [trialRun, setTrialRun] = useState<TrialRun | null>(() => loadTrialRunResolvingForfeit());
  const [trialBest, setTrialBest] = useState<TrialBest | null>(() => loadTrialBest());

  // Warm the secondary screen chunks once the Hub is idle so navigation stays instant.
  useEffect(() => {
    const warm = () => {
      void loadBattle();
      void loadDraft();
      void loadWorkshop();
      void loadTrial();
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(warm);
    else window.setTimeout(warm, 600);
  }, []);

  const openRules = useCallback(() => setRulesOpen(true), []);
  const goHub = useCallback(() => setScreen({ name: 'hub' }), []);

  const handleSaveDeck = useCallback((deck: CustomDeck) => {
    saveCustomDeck(deck);
    setCustomDecks(loadCustomDecks());
  }, []);

  const handleDeleteDeck = useCallback((id: string) => {
    deleteCustomDeck(id);
    setCustomDecks(loadCustomDecks());
  }, []);

  // ------------------------------------------------ Sanctum Trial
  /** Persist a run transition; record the best result when a run ends. */
  const updateTrial = useCallback((run: TrialRun | null) => {
    setTrialRun(run);
    if (!run) {
      clearTrialRun();
      return;
    }
    saveTrialRun(run);
    if (run.stage === 'victory' || run.stage === 'defeat') setTrialBest(recordTrialEnd(run));
  }, []);

  /** Apply a finished Trial bout to the run immediately (so a reload cannot replay it). */
  const applyTrialResult = useCallback(
    (won: boolean, turns: number, playerRadiance: number, aiRadiance: number) => {
      const run = loadTrialRun();
      if (!run || run.stage !== 'map') return;
      updateTrial(recordBoutResult(run, { won, turns, playerRadiance, aiRadiance }, Date.now()));
    },
    [updateTrial],
  );

  const handleMatchComplete = useCallback(
    (record: MatchRecord) => {
      recordMatchResult(record);
      setMatchHistory(loadMatchHistory());
      setDefeatedWardenIds(getDefeatedWardenIds());
      if (record.mode === 'trial') applyTrialResult(record.won, record.turns, record.playerRadiance, record.aiRadiance);
    },
    [applyTrialResult],
  );

  const goTrial = useCallback(() => {
    setScreen({ name: 'trial' });
    window.scrollTo?.(0, 0);
  }, []);

  /** Leave a Trial battle. Without a recorded result the bout is forfeited. */
  const exitTrialBattle = useCallback(() => {
    const run = loadTrialRun();
    if (run?.boutInProgress) updateTrial(forfeitBout(run, Date.now()));
    goTrial();
  }, [updateTrial, goTrial]);

  const startTrial = useCallback(
    (deck: string[], deckName: string, origin: TrialOrigin) => {
      updateTrial(startTrialRun({ id: makeRunId(), seed: freshSeed(), deck, deckName, origin, now: Date.now() }));
      goTrial();
    },
    [updateTrial, goTrial],
  );

  const beginTrialBout = useCallback(() => {
    const run = trialRun;
    if (!run || run.stage !== 'map') return;
    updateTrial(beginBout(run));
    const setup = boutSetup(run);
    const n = nonce + 1;
    setNonce(n);
    setScreen({
      name: 'battle',
      battle: {
        cards: setup.deck,
        deckName: run.deckName,
        wardenId: setup.wardenId,
        mode: 'trial',
        seed: setup.seed,
        nonce: n,
        modifiers: setup.modifiers,
        trial: {
          label: `Bout ${run.boutIndex + 1} of ${run.ladder.length}`,
          ascendant: setup.ascendant,
          relicSummary: run.relics.map((id) => `${getRelic(id).name}: ${getRelic(id).text}`),
          forfeitNote:
            run.embers > 0
              ? 'It counts as a loss: your Ember of Second Chance is spent and the bout is offered again.'
              : 'It counts as a loss, and with no Ember left your Trial run ends.',
        },
      },
    });
    window.scrollTo?.(0, 0);
  }, [trialRun, nonce, updateTrial]);

  // Test-only fast-forward for the e2e suite (never enabled without the URL flag).
  useEffect(() => {
    if (!TRIAL_DEBUG) return;
    const w = window as TrialDebugWindow;
    if (screen.name === 'battle' && screen.battle.mode === 'trial') {
      w.__cinderloomTrialForce = (won: boolean) => {
        applyTrialResult(won, 12, won ? 24 : 15, won ? 14 : 24);
        goTrial();
      };
    } else {
      delete w.__cinderloomTrialForce;
    }
  }, [screen, applyTrialResult, goTrial]);

  const startBattle = useCallback(
    (cards: string[], deckName: string, wardenId: string, mode: 'quick' | 'draft') => {
      const n = nonce + 1;
      setNonce(n);
      setScreen({ name: 'battle', battle: { cards: [...cards], deckName, wardenId, mode, seed: freshSeed(), nonce: n } });
      window.scrollTo?.(0, 0);
    },
    [nonce],
  );

  let content: ReactElement;
  switch (screen.name) {
    case 'trial':
      content = (
        <TrialScreen
          run={trialRun}
          best={trialBest}
          customDecks={customDecks}
          onStartRun={startTrial}
          onDraftDeck={() => setScreen({ name: 'trialDraft' })}
          onBeginBout={beginTrialBout}
          onChooseBoon={(i: number, pick: BoonPick) => trialRun && updateTrial(chooseBoon(trialRun, i, pick))}
          onSkipBoon={() => trialRun && updateTrial(skipBoon(trialRun))}
          onUseEmber={() => trialRun && updateTrial(useEmber(trialRun))}
          onAcceptDefeat={() => trialRun && updateTrial(acceptDefeat(trialRun, Date.now()))}
          onAbandon={() => {
            if (trialRun) setTrialBest(recordTrialEnd({ ...trialRun, stage: 'defeat', endedAt: Date.now() }));
            updateTrial(null);
          }}
          onFinish={(again) => {
            updateTrial(null);
            if (!again) goHub();
          }}
          onBack={goHub}
          onOpenRules={openRules}
        />
      );
      break;
    case 'trialDraft':
      content = (
        <SanctumDraftScreen
          onStartDraftBattle={(cards, deckName, wardenId) => startBattle(cards, deckName, wardenId, 'draft')}
          onBeginTrial={(cards, deckName) => startTrial(cards, deckName, 'draft')}
          onSaveDeck={handleSaveDeck}
          onBack={goTrial}
          onOpenRules={openRules}
        />
      );
      break;
    case 'draft':
      content = (
        <SanctumDraftScreen
          onStartDraftBattle={(cards, deckName, wardenId) => startBattle(cards, deckName, wardenId, 'draft')}
          onSaveDeck={handleSaveDeck}
          onBack={goHub}
          onOpenRules={openRules}
        />
      );
      break;
    case 'workshop':
      content = (
        <DeckWorkshopScreen
          customDecks={customDecks}
          initialDeckId={screen.initialDeckId}
          onSaveDeck={handleSaveDeck}
          onDeleteDeck={handleDeleteDeck}
          onPlayDeck={(cards, deckName) => startBattle(cards, deckName, loadLastSelection()?.wardenId ?? WARDENS[0]!.id, 'quick')}
          onBack={goHub}
          onOpenRules={openRules}
        />
      );
      break;
    case 'battle': {
      const b = screen.battle;
      content = (
        <BattlefieldScreen
          key={b.nonce}
          playerDeck={b.cards}
          playerDeckName={b.deckName}
          wardenId={b.wardenId}
          mode={b.mode}
          seed={b.seed}
          modifiers={b.modifiers}
          trial={b.trial ? { ...b.trial, onContinue: exitTrialBattle } : undefined}
          onMatchComplete={handleMatchComplete}
          onRematch={() => (b.mode === 'trial' ? exitTrialBattle() : startBattle(b.cards, b.deckName, b.wardenId, b.mode))}
          onNextWarden={(wardenId) => (b.mode === 'trial' ? exitTrialBattle() : startBattle(b.cards, b.deckName, wardenId, b.mode))}
          onExit={b.mode === 'trial' ? exitTrialBattle : goHub}
          onOpenRules={openRules}
        />
      );
      break;
    }
    default:
      content = (
        <TitleHub
          customDecks={customDecks}
          matchHistory={matchHistory}
          defeatedWardenIds={defeatedWardenIds}
          onStartQuickBattle={(cards, deckName, wardenId) => startBattle(cards, deckName, wardenId, 'quick')}
          onOpenDraft={() => setScreen({ name: 'draft' })}
          onOpenTrial={goTrial}
          trialRun={trialRun}
          trialBest={trialBest}
          onOpenWorkshop={(initialDeckId) => setScreen({ name: 'workshop', initialDeckId })}
          onOpenRules={openRules}
        />
      );
  }

  return (
    <>
      <Suspense fallback={<ScreenFallback />}>{content}</Suspense>
      <RulesModal isOpen={rulesOpen} onClose={() => setRulesOpen(false)} />
    </>
  );
}
