// Cinderloom — top-level screen state machine: Hub → Draft / Workshop → Battle.
import { useCallback, useState, type ReactElement } from 'react';
import { WARDENS } from './engine';
import {
  BattlefieldScreen,
  DeckWorkshopScreen,
  RulesModal,
  SanctumDraftScreen,
  TitleHub,
  deleteCustomDeck,
  getDefeatedWardenIds,
  loadCustomDecks,
  loadLastSelection,
  loadMatchHistory,
  recordMatchResult,
  saveCustomDeck,
  type CustomDeck,
  type MatchRecord,
} from './ui';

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
      {content}
      <RulesModal isOpen={rulesOpen} onClose={() => setRulesOpen(false)} />
    </>
  );
}
