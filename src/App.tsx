// Cinderloom — top-level screen state machine: Hub → Draft / Workshop → Battle.
//
// The Hub and Field Guide ship in the entry chunk; the Draft, Workshop and
// Battlefield screens are lazy-loaded so each lands in its own chunk (and the
// production build stays under Vite's chunk-size warning limit). Imports go to
// the concrete modules rather than the `./ui` barrel so Rollup/Rolldown can
// actually split them.
import { Suspense, lazy, useCallback, useEffect, useState, type ReactElement } from 'react';
import { WARDENS } from './engine';
import { RulesModal } from './ui/RulesModal';
import { TitleHub } from './ui/hub/TitleHub';
import {
  deleteCustomDeck,
  getDefeatedWardenIds,
  loadCustomDecks,
  loadLastSelection,
  loadMatchHistory,
  recordMatchResult,
  saveCustomDeck,
  type CustomDeck,
  type MatchRecord,
} from './ui/storage';

const loadDraft = () => import('./ui/draft/SanctumDraftScreen');
const loadWorkshop = () => import('./ui/workshop/DeckWorkshopScreen');
const loadBattle = () => import('./ui/battle/BattlefieldScreen');

const SanctumDraftScreen = lazy(() => loadDraft().then((m) => ({ default: m.SanctumDraftScreen })));
const DeckWorkshopScreen = lazy(() => loadWorkshop().then((m) => ({ default: m.DeckWorkshopScreen })));
const BattlefieldScreen = lazy(() => loadBattle().then((m) => ({ default: m.BattlefieldScreen })));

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
  mode: 'quick' | 'draft';
  seed: number;
  /** Bumped for every new match so the Battlefield remounts cleanly. */
  nonce: number;
}

type Screen =
  | { name: 'hub' }
  | { name: 'draft' }
  | { name: 'workshop'; initialDeckId?: string }
  | { name: 'battle'; battle: BattleConfig };

const freshSeed = (): number => (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;

export default function App(): ReactElement {
  const [screen, setScreen] = useState<Screen>({ name: 'hub' });
  const [rulesOpen, setRulesOpen] = useState(false);
  const [customDecks, setCustomDecks] = useState<CustomDeck[]>(() => loadCustomDecks());
  const [matchHistory, setMatchHistory] = useState<MatchRecord[]>(() => loadMatchHistory());
  const [defeatedWardenIds, setDefeatedWardenIds] = useState<string[]>(() => getDefeatedWardenIds());
  const [nonce, setNonce] = useState(1);

  // Warm the secondary screen chunks once the Hub is idle so navigation stays instant.
  useEffect(() => {
    const warm = () => {
      void loadBattle();
      void loadDraft();
      void loadWorkshop();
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

  const handleMatchComplete = useCallback((record: MatchRecord) => {
    recordMatchResult(record);
    setMatchHistory(loadMatchHistory());
    setDefeatedWardenIds(getDefeatedWardenIds());
  }, []);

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
          onMatchComplete={handleMatchComplete}
          onRematch={() => startBattle(b.cards, b.deckName, b.wardenId, b.mode)}
          onNextWarden={(wardenId) => startBattle(b.cards, b.deckName, wardenId, b.mode)}
          onExit={goHub}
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
