// Cinderloom — Title / Sanctum Hub. Two clicks to battle: pick a deck, pick a
// Warden, begin. Draft and Workshop are optional side paths.
import { useMemo, useState, type ReactElement } from 'react';
import { CARDS, DECK_SIZE, DRAFT_ROUNDS, RADIANCE_TO_WIN, STARTER_DECKS, WARDENS, getCard, hasCard, validateDeck, type Order, type Warden, type WardenTier } from '../../engine';
import { LoomIconSvg, ORDER_META, OrderEmblemSvg, RadianceIconSvg, WardenPortraitSvg } from '../../art';
import { soundEngine } from '../../audio';
import { OrderPill } from '../components/OrderPill';
import { CrownIcon, ScrollIcon, SoundLowIcon, SoundMutedIcon, SoundOnIcon, SwordIcon } from '../components/UiIcons';
import { loadLastSelection, saveLastSelection, type CustomDeck, type MatchRecord, type TrialBest } from '../storage';
import type { TrialRun } from '../../engine/trial';

export interface TitleHubProps {
  customDecks: CustomDeck[];
  matchHistory: MatchRecord[];
  defeatedWardenIds: string[];
  onStartQuickBattle: (cards: string[], deckName: string, wardenId: string) => void;
  onOpenDraft: () => void;
  /** Sanctum Trial entry (start or resume a run). */
  onOpenTrial?: () => void;
  trialRun?: TrialRun | null;
  trialBest?: TrialBest | null;
  onOpenWorkshop: (initialStarterOrDeckId?: string) => void;
  onOpenRules: () => void;
}

export const TIER_META: Readonly<Record<WardenTier, { label: string; color: string; bg: string }>> = {
  standard: { label: 'Standard', color: '#bbf7d0', bg: 'rgba(22,163,74,0.18)' },
  tactician: { label: 'Tactician', color: '#bae6fd', bg: 'rgba(14,165,233,0.18)' },
  stalwart: { label: 'Stalwart', color: '#fde68a', bg: 'rgba(217,119,6,0.2)' },
  zealot: { label: 'Zealot', color: '#fdba74', bg: 'rgba(234,88,12,0.2)' },
  master: { label: 'Master', color: '#fecaca', bg: 'rgba(220,38,38,0.22)' },
};

interface DeckChoice {
  id: string;
  name: string;
  tagline: string;
  orders: Order[];
  cards: string[];
  kind: 'starter' | 'custom';
  valid: boolean;
}

function deckOrders(cards: readonly string[]): Order[] {
  const set = new Set<Order>();
  for (const id of cards) if (hasCard(id)) set.add(getCard(id).order);
  const list = [...set].filter((o) => o !== 'unbound');
  return list.length > 0 ? list : set.has('unbound') ? ['unbound'] : [];
}

function CrownBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-amber-200/80 px-1.5 py-[1px] font-display text-[9px] font-bold tracking-wider text-[#2a1a04] uppercase shadow-[0_0_14px_-2px_rgba(252,211,77,0.8)] ${className}`}
      style={{ background: 'linear-gradient(180deg,#fff1c7,#e8c97a 45%,#a8822f)' }}
      title="You have vanquished this Warden"
    >
      <CrownIcon className="h-3 w-3" />
      Vanquished
    </span>
  );
}

function AudioControls() {
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const [volume, setVolume] = useState(() => soundEngine.getVolume());
  return (
    <div className="flex items-center gap-2 rounded-full border border-[rgba(201,162,75,0.28)] bg-black/30 py-1 pr-3 pl-1">
      <button
        type="button"
        onClick={() => {
          const next = !muted;
          soundEngine.setMuted(next);
          setMuted(next);
          if (!next) {
            soundEngine.resume();
            soundEngine.play('uiClick');
          }
        }}
        className="flex h-7 w-7 items-center justify-center rounded-full text-sm text-[#f3ead8] hover:bg-white/10"
        aria-label={muted ? 'Unmute sound' : 'Mute sound'}
        title={muted ? 'Unmute sound' : 'Mute sound'}
      >
        {muted ? <SoundMutedIcon className="h-4 w-4" /> : volume < 0.4 ? <SoundLowIcon className="h-4 w-4" /> : <SoundOnIcon className="h-4 w-4" />}
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={muted ? 0 : volume}
        aria-label="Volume"
        onChange={(e) => {
          const v = Number(e.target.value);
          soundEngine.setVolume(v);
          setVolume(v);
          if (muted && v > 0) {
            soundEngine.setMuted(false);
            setMuted(false);
          }
        }}
        onPointerUp={() => soundEngine.play('uiClick')}
        className="h-1 w-20 cursor-pointer accent-amber-400"
      />
    </div>
  );
}

function WardenCard({ warden, selected, defeated, onSelect }: { warden: Warden; selected: boolean; defeated: boolean; onSelect: () => void }) {
  const tier = TIER_META[warden.tier];
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative flex w-full min-w-0 shrink-0 items-center gap-3 overflow-hidden rounded-xl border px-2.5 py-2 text-left transition-all duration-150 ${
        selected
          ? 'border-amber-300/90 bg-gradient-to-r from-amber-500/18 to-transparent shadow-[0_0_24px_-6px_rgba(232,201,122,0.8)]'
          : 'border-[rgba(201,162,75,0.2)] bg-black/25 hover:border-[rgba(201,162,75,0.5)] hover:bg-black/40'
      }`}
      aria-pressed={selected}
    >
      <div className={`relative h-[52px] w-[52px] shrink-0 overflow-hidden rounded-lg border ${selected ? 'border-amber-200/80' : 'border-white/10'}`}>
        <WardenPortraitSvg warden={warden.id} className="h-full w-full" />
        {defeated && (
          <span className="absolute top-0.5 left-1/2 -translate-x-1/2 text-amber-300 drop-shadow-[0_0_6px_rgba(252,211,77,0.9)]" aria-hidden>
            <CrownIcon className="h-3.5 w-3.5" />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-display text-[14.5px] leading-tight font-bold text-[#fbf3e0]">{warden.name}</span>
          {defeated && <CrownBadge className="shrink-0" />}
          <span className="flex-1" />
          <span
            className="shrink-0 rounded-full border px-1.5 py-[1px] font-display text-[9.5px] font-bold tracking-wider uppercase"
            style={{ color: tier.color, background: tier.bg, borderColor: `${tier.color}55` }}
          >
            {tier.label}
          </span>
          <span className="flex shrink-0 gap-0.5" aria-label={`Difficulty ${warden.difficulty} of 4`}>
            {[1, 2, 3, 4].map((i) => (
              <span key={i} className={`h-1.5 w-2.5 rounded-full ${i <= warden.difficulty ? 'bg-amber-400' : 'bg-white/10'}`} />
            ))}
          </span>
          <span className="flex shrink-0 gap-0.5">
            {warden.orders.map((o) => (
              <OrderEmblemSvg key={o} order={o} className="h-4 w-4" />
            ))}
          </span>
        </div>
        <div className="truncate font-lore text-[12.5px] leading-tight text-[#b5a890] italic">{warden.title}</div>
        <p className="truncate font-lore text-[12.5px] leading-snug text-[#cfc3aa] italic" title={warden.quotes.greeting}>
          “{warden.quotes.greeting}”
        </p>
      </div>
    </button>
  );
}

/** Hub card for the Sanctum Trial: start, resume, or see the best result. */
function TrialEntry({ run, best, onOpen }: { run: TrialRun | null; best: TrialBest | null; onOpen: () => void }) {
  const active = run && (run.stage === 'map' || run.stage === 'boon' || run.stage === 'ember');
  const ended = run && !active;
  const status = active
    ? `Resume · Bout ${run.boutIndex + 1} of ${run.ladder.length} · ${run.deckName}`
    : ended
      ? 'Your last run has ended — see the results.'
      : best
        ? `Best: ${best.boutsWon}/${best.totalBouts} bouts · ${best.victories} won`
        : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="hub-trial"
      className={`panel-brass group relative flex items-center gap-4 overflow-hidden rounded-2xl px-5 py-3 text-left transition-all hover:border-amber-300/60 ${
        active ? 'border-amber-300/60 shadow-[0_0_26px_-8px_rgba(252,211,77,0.75)]' : ''
      }`}
    >
      <div className="pointer-events-none absolute -bottom-12 -left-8 h-40 w-40 rounded-full bg-rose-500/10 blur-2xl" />
      <div className="relative flex shrink-0 -space-x-4">
        {(['vaelen', 'oren', 'malakor'] as const).map((id, i) => (
          <span key={id} className="transition-transform duration-200 group-hover:-translate-y-1" style={{ transitionDelay: `${i * 50}ms` }}>
            <WardenPortraitSvg warden={id} className="h-11 w-11 rounded-full border border-amber-200/40 shadow-lg" />
          </span>
        ))}
      </div>
      <div className="relative min-w-0">
        <h3 className="flex items-center gap-2 font-display text-lg font-bold text-[#fbf3e0]">
          Sanctum Trial
          {active && <span className="rounded-full bg-amber-400 px-1.5 py-[1px] font-display text-[9px] font-bold tracking-wider text-[#2a1a04] uppercase">In progress</span>}
        </h3>
        <p className="text-[13px] leading-snug text-[#b5a890]">Climb five bouts with one deck — Relics and Gilded cards for every win.</p>
        {status && (
          <p className={`mt-0.5 truncate text-[12px] font-semibold ${active ? 'text-amber-200' : 'text-[#cfc3aa]'}`} data-testid="hub-trial-status">
            {status}
          </p>
        )}
      </div>
      <span className="relative ml-auto font-display text-2xl text-amber-300/70 transition-transform group-hover:translate-x-1">›</span>
    </button>
  );
}

function timeAgo(ts: number): string {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** The game's landing screen. */
export function TitleHub({
  customDecks,
  matchHistory,
  defeatedWardenIds,
  onStartQuickBattle,
  onOpenDraft,
  onOpenTrial,
  trialRun,
  trialBest,
  onOpenWorkshop,
  onOpenRules,
}: TitleHubProps): ReactElement {
  const starterChoices = useMemo<DeckChoice[]>(
    () =>
      STARTER_DECKS.map((d) => ({
        id: d.id,
        name: d.name,
        tagline: d.description,
        orders: d.orders,
        cards: d.cards,
        kind: 'starter',
        valid: validateDeck(d.cards).valid,
      })),
    [],
  );
  const customChoices = useMemo<DeckChoice[]>(
    () =>
      customDecks.map((d) => ({
        id: d.id,
        name: d.name,
        tagline:
          d.origin === 'draft' ? 'Forged in the Sanctum Draft.' : d.origin === 'starter-copy' ? 'A tuned curated list.' : 'Crafted in the Deck Workshop.',
        orders: deckOrders(d.cards),
        cards: d.cards,
        kind: 'custom',
        valid: validateDeck(d.cards).valid,
      })),
    [customDecks],
  );

  const initial = useMemo(() => {
    const last = loadLastSelection();
    const deckOk = last && [...starterChoices, ...customChoices].some((d) => d.id === last.deckId && d.valid);
    const wardenOk = last && WARDENS.some((w) => w.id === last.wardenId);
    return {
      deckId: deckOk ? last!.deckId : starterChoices[0]!.id,
      wardenId: wardenOk ? last!.wardenId : WARDENS[0]!.id,
    };
    // Resolved once, on first render.
  }, []);

  const [deckId, setDeckId] = useState(initial.deckId);
  const [wardenId, setWardenId] = useState(initial.wardenId);
  const [deckTab, setDeckTab] = useState<'curated' | 'saved'>(() =>
    customChoices.some((d) => d.id === initial.deckId) ? 'saved' : 'curated',
  );

  const allChoices = [...starterChoices, ...customChoices];
  const selectedDeck = allChoices.find((d) => d.id === deckId) ?? starterChoices[0]!;
  const selectedWarden = WARDENS.find((w) => w.id === wardenId) ?? WARDENS[0]!;
  const defeated = new Set(defeatedWardenIds);
  const vanquished = WARDENS.filter((w) => defeated.has(w.id)).length;
  const wins = matchHistory.filter((m) => m.won).length;

  const click = () => soundEngine.play('uiClick');

  const begin = () => {
    if (!selectedDeck.valid) return;
    soundEngine.resume();
    soundEngine.play('cardPlay');
    saveLastSelection({ deckId: selectedDeck.id, wardenId: selectedWarden.id });
    onStartQuickBattle([...selectedDeck.cards], selectedDeck.name, selectedWarden.id);
  };

  const shown = deckTab === 'curated' ? starterChoices : customChoices;

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:py-4">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="relative flex h-12 w-12 items-center justify-center rounded-full border border-amber-300/50 bg-gradient-to-b from-[#2a1d0e] to-[#0f0d13] shadow-[0_0_30px_-6px_rgba(249,115,22,0.7)]">
            <RadianceIconSvg className="h-7 w-7 animate-float text-amber-300" />
          </div>
          <div>
            <h1 className="font-display text-3xl leading-none font-bold tracking-[0.18em] text-gilded sm:text-4xl">CINDERLOOM</h1>
            <p className="mt-0.5 font-lore text-[14px] text-[#b5a890] italic">Kindle the Loom. Turn the Sundial. Claim the Shrines.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-500/10 px-3 py-1.5 font-display text-[12px] font-semibold text-amber-100"
            title={`${wins} victories recorded`}
          >
            <CrownIcon className="h-3.5 w-3.5 text-amber-300" />
            {vanquished} / {WARDENS.length} Wardens Vanquished
          </span>
          <AudioControls />
          <button
            type="button"
            onClick={() => {
              click();
              onOpenRules();
            }}
            className="btn-brass rounded-full px-4 py-1.5 font-display text-[13px] font-semibold"
          >
            <span className="inline-flex items-center gap-1.5">
              <ScrollIcon className="h-4 w-4" />
              Field Guide
            </span>
          </button>
        </div>
      </header>

      <div className="divider-brass" />

      {/* Quick Battle arena */}
      <section className="panel-brass relative animate-rise-in overflow-hidden rounded-2xl">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_70%_at_50%_0%,rgba(249,115,22,0.12),transparent_70%)]" />
        <div className="relative flex flex-wrap items-baseline justify-between gap-2 border-b border-[rgba(201,162,75,0.2)] px-5 py-2">
          <h2 className="font-display text-lg font-bold tracking-widest text-[#fbf3e0] uppercase">Quick Battle</h2>
          <p className="text-[12.5px] text-[#a89d86]">
            Pick a deck, pick a Warden — first to <span className="font-semibold text-amber-200">{RADIANCE_TO_WIN} Radiance</span> wins.
          </p>
        </div>
        <div className="relative grid gap-5 px-4 py-3 sm:px-5 lg:grid-cols-2">
          {/* Decks */}
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex h-[26px] items-center justify-between gap-2">
              <h3 className="font-display text-[13px] font-bold tracking-widest text-amber-200/90 uppercase">1 · Choose Your Deck</h3>
              <div className="flex gap-1">
                {(['curated', 'saved'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    data-active={deckTab === t}
                    onClick={() => {
                      click();
                      setDeckTab(t);
                    }}
                    className="pill-toggle rounded-full px-3 py-1 font-display text-[11px] font-semibold"
                  >
                    {t === 'curated' ? 'Curated Decks' : `Saved Decks (${customChoices.length})`}
                  </button>
                ))}
              </div>
            </div>
            <div className="relative min-h-0 flex-1">
            <div className="flex max-h-[360px] flex-col gap-1.5 overflow-y-auto pr-1 lg:absolute lg:inset-0 lg:max-h-none" data-testid="hub-deck-list">
              {shown.length === 0 && (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[rgba(201,162,75,0.3)] p-6 text-center">
                  <p className="font-lore text-[15px] text-[#b5a890] italic">No saved decks yet.</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={onOpenDraft} className="btn-brass rounded-full px-3 py-1.5 text-[12px] font-semibold">
                      Draft one in {DRAFT_ROUNDS} picks
                    </button>
                    <button type="button" onClick={() => onOpenWorkshop()} className="btn-brass rounded-full px-3 py-1.5 text-[12px] font-semibold">
                      Open Workshop
                    </button>
                  </div>
                </div>
              )}
              {shown.map((d) => {
                const sel = d.id === selectedDeck.id;
                const lead = d.orders[0] ?? 'unbound';
                return (
                  <div
                    key={d.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={sel}
                    onClick={() => {
                      click();
                      setDeckId(d.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setDeckId(d.id);
                      }
                    }}
                    className={`group relative flex shrink-0 cursor-pointer items-center gap-3 overflow-hidden rounded-xl border px-2.5 py-2 transition-all duration-150 ${
                      sel
                        ? 'border-amber-300/90 shadow-[0_0_24px_-6px_rgba(232,201,122,0.8)]'
                        : 'border-[rgba(201,162,75,0.2)] hover:border-[rgba(201,162,75,0.5)]'
                    }`}
                    style={{ background: `linear-gradient(90deg, ${ORDER_META[lead].primary}${sel ? '40' : '22'}, rgba(15,13,19,0.6) 60%)` }}
                  >
                    <div className="flex shrink-0 -space-x-3">
                      {(d.orders.length > 0 ? d.orders : (['unbound'] as Order[])).map((o) => (
                        <OrderEmblemSvg key={o} order={o} className="h-10 w-10 drop-shadow-md" />
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-display text-[14.5px] font-bold text-[#fbf3e0]">{d.name}</span>
                        {d.orders.map((o) => (
                          <OrderPill key={o} order={o} size="xs" />
                        ))}
                        {!d.valid && <span className="rounded bg-rose-500/20 px-1.5 text-[10px] font-semibold text-rose-200">Incomplete</span>}
                      </div>
                      <p className="mt-0.5 truncate text-[12px] leading-snug text-[#b5a890]" title={d.tagline}>
                        {d.tagline}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        click();
                        onOpenWorkshop(d.id);
                      }}
                      className="btn-brass shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold opacity-80 group-hover:opacity-100"
                      title="Open this deck in the Deck Workshop"
                    >
                      {d.kind === 'starter' ? 'Tweak in Workshop' : 'Edit'}
                    </button>
                  </div>
                );
              })}
            </div>
            </div>
          </div>

          {/* Wardens */}
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex h-[26px] items-center">
              <h3 className="font-display text-[13px] font-bold tracking-widest text-amber-200/90 uppercase">2 · Choose Your Warden</h3>
            </div>
            <div className="flex flex-col gap-1.5" data-testid="hub-warden-list">
              {WARDENS.map((w) => (
                <WardenCard
                  key={w.id}
                  warden={w}
                  selected={w.id === selectedWarden.id}
                  defeated={defeated.has(w.id)}
                  onSelect={() => {
                    click();
                    setWardenId(w.id);
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* CTA */}
        <div className="relative flex flex-col items-center gap-3 border-t border-[rgba(201,162,75,0.2)] bg-black/20 px-5 py-2.5 sm:flex-row sm:justify-between">
          <div className="flex items-center gap-3 text-[13px] text-[#cfc3aa]">
            <div className="flex -space-x-2">
              {(selectedDeck.orders.length > 0 ? selectedDeck.orders : (['unbound'] as Order[])).map((o) => (
                <OrderEmblemSvg key={o} order={o} className="h-8 w-8" />
              ))}
            </div>
            <span>
              <span className="font-display font-bold text-[#fbf3e0]">{selectedDeck.name}</span>
              <span className="mx-2 text-amber-300/70">vs</span>
              <span className="font-display font-bold text-[#fbf3e0]">{selectedWarden.name}</span>
            </span>
            <div className="h-8 w-8 overflow-hidden rounded-full border border-white/15">
              <WardenPortraitSvg warden={selectedWarden.id} className="h-full w-full" />
            </div>
          </div>
          <button
            type="button"
            onClick={begin}
            disabled={!selectedDeck.valid}
            className="btn-ember inline-flex w-full items-center justify-center gap-2 rounded-xl px-10 py-2.5 font-display text-lg font-bold tracking-[0.14em] uppercase sm:w-auto"
          >
            <SwordIcon className="h-5 w-5" />
            Begin Battle
          </button>
        </div>
      </section>

      {/* Secondary modes */}
      <section className={`grid animate-rise-in gap-3 ${onOpenTrial ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
        {onOpenTrial && (
          <TrialEntry
            run={trialRun ?? null}
            best={trialBest ?? null}
            onOpen={() => {
              click();
              onOpenTrial();
            }}
          />
        )}
        <button
          type="button"
          onClick={() => {
            click();
            onOpenDraft();
          }}
          className="panel-brass group relative flex items-center gap-4 overflow-hidden rounded-2xl px-5 py-3 text-left transition-all hover:border-amber-300/60"
        >
          <div className="pointer-events-none absolute -right-10 -bottom-10 h-40 w-40 rounded-full bg-orange-500/10 blur-2xl" />
          <div className="flex shrink-0 -space-x-4">
            {(['pyrebound', 'tideglass', 'gildspire'] as const).map((o, i) => (
              <span key={o} className="transition-transform duration-200 group-hover:-translate-y-1" style={{ transitionDelay: `${i * 50}ms` }}>
                <OrderEmblemSvg order={o} className="h-11 w-11 drop-shadow-lg" />
              </span>
            ))}
          </div>
          <div className="relative">
            <h3 className="font-display text-lg font-bold text-[#fbf3e0]">Sanctum Draft</h3>
            <p className="text-[13px] leading-snug text-[#b5a890]">Forge a {DECK_SIZE}-card deck in {DRAFT_ROUNDS} rapid pair picks — no manual deckbuilding.</p>
          </div>
          <span className="relative ml-auto font-display text-2xl text-amber-300/70 transition-transform group-hover:translate-x-1">›</span>
        </button>
        <button
          type="button"
          onClick={() => {
            click();
            onOpenWorkshop();
          }}
          className="panel-brass group relative flex items-center gap-4 overflow-hidden rounded-2xl px-5 py-3 text-left transition-all hover:border-amber-300/60"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-300/40 bg-cyan-500/10">
            <LoomIconSvg className="h-8 w-8 text-cyan-300" />
          </div>
          <div className="relative">
            <h3 className="font-display text-lg font-bold text-[#fbf3e0]">Deck Workshop</h3>
            <p className="text-[13px] leading-snug text-[#b5a890]">Browse all {CARDS.length} cards, tune starter lists, or craft custom decks.</p>
          </div>
          <span className="relative ml-auto font-display text-2xl text-amber-300/70 transition-transform group-hover:translate-x-1">›</span>
        </button>
      </section>

      {/* Chronicle */}
      {matchHistory.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-display text-[12px] font-bold tracking-widest text-[#a89d86] uppercase">Recent Chronicle</h3>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {matchHistory.slice(0, 12).map((m) => {
              const w = WARDENS.find((x) => x.id === m.wardenId);
              return (
                <div
                  key={m.id}
                  className={`flex shrink-0 items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-[12px] ${
                    m.won ? 'border-amber-300/50 bg-amber-500/10' : 'border-white/10 bg-black/30'
                  }`}
                  title={`${m.playerDeckName} vs ${w?.name ?? m.wardenId} — ${m.playerRadiance}–${m.aiRadiance} Radiance in ${m.turns} turns`}
                >
                  <span className="h-6 w-6 overflow-hidden rounded-full border border-white/15">
                    <WardenPortraitSvg warden={m.wardenId} className="h-full w-full" />
                  </span>
                  <span className={`font-display font-bold ${m.won ? 'text-amber-200' : 'text-[#8a7f6c]'}`}>{m.won ? 'Victory' : 'Defeat'}</span>
                  <span className="text-[#b5a890]">
                    {m.playerRadiance}–{m.aiRadiance}
                  </span>
                  <span className="max-w-[110px] truncate text-[#8a7f6c]">{m.playerDeckName}</span>
                  {m.mode === 'draft' && <span className="rounded bg-orange-500/20 px-1 text-[10px] text-orange-200">Draft</span>}
                  {m.mode === 'trial' && <span className="rounded bg-amber-500/20 px-1 text-[10px] text-amber-200">Trial</span>}
                  <span className="text-[10px] text-[#6f6656]">{timeAgo(m.timestamp)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

export default TitleHub;
