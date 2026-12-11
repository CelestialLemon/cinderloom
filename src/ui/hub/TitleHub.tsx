// Cinderloom — Title / Sanctum Hub. Two clicks to battle: pick a deck, pick a
// Warden, begin. Draft and Workshop are optional side paths.
// Sunstone Agora: a sunlit Mediterranean sanctuary entrance — carved marble
// tablets, bronze sunburst medallions and terracotta CTA slabs on travertine.
import { useMemo, useState, type ReactElement } from 'react';
import { CARDS, DECK_SIZE, DRAFT_ROUNDS, RADIANCE_TO_WIN, STARTER_DECKS, WARDENS, getCard, hasCard, validateDeck, type Order, type Warden, type WardenTier } from '../../engine';
import { LoomIconSvg, ORDER_META, OrderEmblemSvg, RadianceIconSvg, SUNSTONE_WORLD_ART, WardenPortraitSvg, resolveSunstoneAsset } from '../../art';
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

/** Crisp light-mode tier pigments: olive stone, Aegean azure, terracotta, burnished bronze-gold. */
export const TIER_META: Readonly<Record<WardenTier, { label: string; color: string; bg: string }>> = {
  standard: { label: 'Standard', color: '#4F5D28', bg: 'rgba(107,122,58,0.16)' },
  tactician: { label: 'Tactician', color: '#2E6E9E', bg: 'rgba(46,110,158,0.14)' },
  stalwart: { label: 'Stalwart', color: '#C0532E', bg: 'rgba(192,83,46,0.14)' },
  zealot: { label: 'Zealot', color: '#8E5A7A', bg: 'rgba(142,90,122,0.16)' },
  master: { label: 'Master', color: '#7E5A26', bg: 'rgba(194,145,58,0.18)' },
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
      className={`inline-flex items-center gap-1 rounded-full border border-[#C2913A] px-1.5 py-[1px] font-display text-[9px] font-bold tracking-wider text-[#3B2A1E] uppercase shadow-[0_1px_4px_rgba(169,123,58,0.4)] ${className}`}
      style={{ background: 'linear-gradient(180deg,#F7E4B4,#E8C97A 55%,#C2913A)' }}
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
    <div className="flex items-center gap-2 rounded-full border border-[rgba(169,123,58,0.35)] bg-[#FBF8F1]/80 py-1 pr-3 pl-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]">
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
        className="flex h-7 w-7 items-center justify-center rounded-full text-sm text-[#7E5A26] hover:bg-[#F0D49A]/40"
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
        className="h-1 w-20 cursor-pointer accent-[#A97B3A]"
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
      className={`group relative flex w-full min-w-0 shrink-0 items-center gap-2.5 overflow-hidden rounded-xl border px-2.5 py-1.5 text-left transition-all duration-150 ${
        selected
          ? 'border-[#C2913A] bg-gradient-to-r from-[#F7E09E]/45 to-[#FBF8F1] shadow-[0_0_20px_-6px_rgba(194,145,58,0.7)]'
          : 'border-[#D9CCB3] bg-[#FBF8F1]/70 hover:border-[#B88A44] hover:bg-[#F6F0E4]'
      }`}
      aria-pressed={selected}
    >
      <div className={`relative h-[44px] w-[44px] shrink-0 overflow-hidden rounded-lg border ${selected ? 'border-[#C2913A]' : 'border-[#D9CCB3]'}`}>
        <WardenPortraitSvg warden={warden.id} className="h-full w-full" />
        {defeated && (
          <span className="absolute top-0.5 left-1/2 -translate-x-1/2 text-[#C2913A] drop-shadow-[0_1px_2px_rgba(255,255,255,0.8)]" aria-hidden>
            <CrownIcon className="h-3.5 w-3.5" />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-display text-[14.5px] leading-tight font-bold text-[#3B2A1E]">{warden.name}</span>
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
              <span key={i} className={`h-1.5 w-2.5 rounded-full ${i <= warden.difficulty ? 'bg-[#C2913A]' : 'bg-[#D9CCB3]'}`} />
            ))}
          </span>
          <span className="flex shrink-0 gap-0.5">
            {warden.orders.map((o) => (
              <OrderEmblemSvg key={o} order={o} className="h-4 w-4" />
            ))}
          </span>
        </div>
        <div className="truncate font-lore text-[12.5px] leading-tight text-[#735844] italic">{warden.title}</div>
        <p className="truncate font-lore text-[12.5px] leading-snug text-[#735844] italic" title={warden.quotes.greeting}>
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
      className={`agora-panel group relative flex items-center gap-4 overflow-hidden rounded-2xl px-5 py-2 text-left transition-all hover:border-[#B88A44] ${
        active ? 'border-[#C2913A] shadow-[0_0_22px_-8px_rgba(194,145,58,0.7)]' : ''
      }`}
    >
      <div className="pointer-events-none absolute -bottom-12 -left-8 h-40 w-40 rounded-full bg-[#C0532E]/10 blur-2xl" />
      <div className="relative flex shrink-0 -space-x-4">
        {(['vaelen', 'oren', 'malakor'] as const).map((id, i) => (
          <span key={id} className="transition-transform duration-200 group-hover:-translate-y-1" style={{ transitionDelay: `${i * 50}ms` }}>
            <WardenPortraitSvg warden={id} className="h-11 w-11 rounded-full border border-[#C9B896] shadow-md" />
          </span>
        ))}
      </div>
      <div className="relative min-w-0">
        <h3 className="flex items-center gap-2 font-display text-lg font-bold text-[#3B2A1E]">
          Sanctum Trial
          {active && <span className="rounded-full bg-[#C0532E] px-1.5 py-[1px] font-display text-[9px] font-bold tracking-wider text-[#FFF6EA] uppercase">In progress</span>}
        </h3>
        <p className="text-[13px] leading-snug text-[#735844]">Climb five bouts with one deck — Relics and Gilded cards for every win.</p>
        {status && (
          <p className={`mt-0.5 truncate text-[12px] font-semibold ${active ? 'text-[#C0532E]' : 'text-[#735844]'}`} data-testid="hub-trial-status">
            {status}
          </p>
        )}
      </div>
      <span className="relative ml-auto font-display text-2xl text-[#A97B3A]/70 transition-transform group-hover:translate-x-1">›</span>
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

/** Sunlit marble & Greek-key temple portico hero banner. */
function HeroBanner(): ReactElement {
  const hero = resolveSunstoneAsset(SUNSTONE_WORLD_ART.hubHero);
  return (
    <div className="agora-panel relative overflow-hidden rounded-2xl">
      {hero ? (
        <img src={hero} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div className="absolute inset-0" aria-hidden>
          {/* Sunlit marble pediment + bronze sunburst medallion + harmonized Order emblems. */}
          <div
            className="absolute inset-x-0 top-0 h-10"
            style={{ background: 'linear-gradient(180deg,#FBF8F1,#F2EADA)', borderBottom: '1px solid #D9CCB3', clipPath: 'polygon(0 0, 100% 0, 96% 100%, 4% 100%)' }}
          />
          <div
            className="absolute inset-x-0 top-0 h-[7px]"
            style={{ backgroundImage: 'var(--agora-meander-tex)', backgroundRepeat: 'repeat-x', backgroundSize: '14px 7px', opacity: 0.55 }}
          />
          <div className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-6 opacity-70">
            {(['pyrebound', 'tideglass', 'thornward', 'gildspire'] as const).map((o) => (
              <OrderEmblemSvg key={o} order={o} className="h-9 w-9" />
            ))}
          </div>
        </div>
      )}
      {/* Warm sunlit travertine scrim so the carved inscription reads on any backdrop. */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#FBF8F1]/80 via-[#FBF8F1]/45 to-[#F6F0E4]" />
      <div className="relative flex items-center gap-4 px-5 py-2">
        <div className="agora-drachma relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full">
          <RadianceIconSvg className="h-7 w-7 animate-float text-[#7E5A26]" />
        </div>
        <div className="min-w-0">
          <h1 className="font-display text-2xl leading-none font-bold tracking-[0.18em] text-[#3B2A1E] [text-shadow:0_1px_0_rgba(255,255,255,0.7)] sm:text-3xl">CINDERLOOM</h1>
          <p className="mt-1 font-lore text-[14px] text-[#735844] italic">Kindle the Loom. Turn the Sundial. Claim the Shrines.</p>
        </div>
      </div>
    </div>
  );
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
    <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-2 px-4 py-2 sm:px-6 lg:py-3">
      {/* Hero sanctuary banner */}
      <HeroBanner />

      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span
            className="flex items-center gap-1.5 rounded-full border border-[#C2913A]/50 bg-[#F7E09E]/30 px-3 py-1.5 font-display text-[12px] font-semibold text-[#7E5A26]"
            title={`${wins} victories recorded`}
          >
            <CrownIcon className="h-3.5 w-3.5 text-[#C2913A]" />
            {vanquished} / {WARDENS.length} Wardens Vanquished
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AudioControls />
          <button
            type="button"
            onClick={() => {
              click();
              onOpenRules();
            }}
            className="agora-btn-bronze rounded-full px-4 py-1.5 text-[13px]"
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
      <section className="agora-panel relative animate-rise-in overflow-hidden rounded-2xl">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_70%_at_50%_0%,rgba(192,83,46,0.1),transparent_70%)]" />
        <div className="relative flex flex-wrap items-baseline justify-between gap-2 border-b border-[rgba(169,123,58,0.25)] px-5 py-2">
          <h2 className="font-display text-lg font-bold tracking-widest text-[#3B2A1E] uppercase">Quick Battle</h2>
          <p className="text-[12.5px] text-[#735844]">
            Pick a deck, pick a Warden — first to <span className="font-semibold text-[#C2913A]">{RADIANCE_TO_WIN} Radiance</span> wins.
          </p>
        </div>
        <div className="relative grid gap-4 px-4 py-2.5 sm:px-5 lg:grid-cols-2">
          {/* Decks */}
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex h-[26px] items-center justify-between gap-2">
              <h3 className="font-display text-[13px] font-bold tracking-widest text-[#A97B3A] uppercase">1 · Choose Your Deck</h3>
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
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[#D4C6AC] bg-[#EFE7D7]/60 p-6 text-center">
                  <p className="font-lore text-[15px] text-[#735844] italic">No saved decks yet.</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={onOpenDraft} className="agora-btn-marble rounded-full px-3 py-1.5 text-[12px]">
                      Draft one in {DRAFT_ROUNDS} picks
                    </button>
                    <button type="button" onClick={() => onOpenWorkshop()} className="agora-btn-marble rounded-full px-3 py-1.5 text-[12px]">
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
                        ? 'border-[#C2913A] shadow-[0_0_20px_-6px_rgba(194,145,58,0.7)]'
                        : 'border-[#D9CCB3] hover:border-[#B88A44]'
                    }`}
                    style={{ background: `linear-gradient(90deg, ${ORDER_META[lead].primary}${sel ? '30' : '14'}, #FBF8F1 60%)` }}
                  >
                    <div className="flex shrink-0 -space-x-3">
                      {(d.orders.length > 0 ? d.orders : (['unbound'] as Order[])).map((o) => (
                        <OrderEmblemSvg key={o} order={o} className="h-10 w-10 drop-shadow-md" />
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-display text-[14.5px] font-bold text-[#3B2A1E]">{d.name}</span>
                        {d.orders.map((o) => (
                          <OrderPill key={o} order={o} size="xs" />
                        ))}
                        {!d.valid && <span className="rounded bg-[#C0532E]/15 px-1.5 text-[10px] font-semibold text-[#C0532E]">Incomplete</span>}
                      </div>
                      <p className="mt-0.5 truncate text-[12px] leading-snug text-[#735844]" title={d.tagline}>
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
                      className="agora-btn-marble shrink-0 rounded-full px-2.5 py-1 text-[11px] opacity-80 group-hover:opacity-100"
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
              <h3 className="font-display text-[13px] font-bold tracking-widest text-[#A97B3A] uppercase">2 · Choose Your Warden</h3>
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
        <div className="relative flex flex-col items-center gap-3 border-t border-[rgba(169,123,58,0.25)] bg-[#F2EADA]/60 px-5 py-2 sm:flex-row sm:justify-between">
          <div className="flex items-center gap-3 text-[13px] text-[#735844]">
            <div className="flex -space-x-2">
              {(selectedDeck.orders.length > 0 ? selectedDeck.orders : (['unbound'] as Order[])).map((o) => (
                <OrderEmblemSvg key={o} order={o} className="h-8 w-8" />
              ))}
            </div>
            <span>
              <span className="font-display font-bold text-[#3B2A1E]">{selectedDeck.name}</span>
              <span className="mx-2 text-[#A97B3A]/70">vs</span>
              <span className="font-display font-bold text-[#3B2A1E]">{selectedWarden.name}</span>
            </span>
            <div className="h-8 w-8 overflow-hidden rounded-full border border-[#D9CCB3]">
              <WardenPortraitSvg warden={selectedWarden.id} className="h-full w-full" />
            </div>
          </div>
          <button
            type="button"
            onClick={begin}
            disabled={!selectedDeck.valid}
            className="agora-btn-terracotta inline-flex w-full items-center justify-center gap-2 rounded-xl px-10 py-2.5 text-lg tracking-[0.14em] uppercase sm:w-auto"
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
          className="agora-panel group relative flex items-center gap-4 overflow-hidden rounded-2xl px-5 py-2 text-left transition-all hover:border-[#B88A44]"
        >
          <div className="pointer-events-none absolute -right-10 -bottom-10 h-40 w-40 rounded-full bg-[#C0532E]/10 blur-2xl" />
          <div className="flex shrink-0 -space-x-4">
            {(['pyrebound', 'tideglass', 'gildspire'] as const).map((o, i) => (
              <span key={o} className="transition-transform duration-200 group-hover:-translate-y-1" style={{ transitionDelay: `${i * 50}ms` }}>
                <OrderEmblemSvg order={o} className="h-11 w-11 drop-shadow-lg" />
              </span>
            ))}
          </div>
          <div className="relative">
            <h3 className="font-display text-lg font-bold text-[#3B2A1E]">Sanctum Draft</h3>
            <p className="text-[13px] leading-snug text-[#735844]">Forge a {DECK_SIZE}-card deck in {DRAFT_ROUNDS} rapid pair picks — no manual deckbuilding.</p>
          </div>
          <span className="relative ml-auto font-display text-2xl text-[#A97B3A]/70 transition-transform group-hover:translate-x-1">›</span>
        </button>
        <button
          type="button"
          onClick={() => {
            click();
            onOpenWorkshop();
          }}
          className="agora-panel group relative flex items-center gap-4 overflow-hidden rounded-2xl px-5 py-2 text-left transition-all hover:border-[#B88A44]"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2E6E9E]/40 bg-[#F5FAFD]">
            <LoomIconSvg className="h-8 w-8 text-[#2E6E9E]" />
          </div>
          <div className="relative">
            <h3 className="font-display text-lg font-bold text-[#3B2A1E]">Deck Workshop</h3>
            <p className="text-[13px] leading-snug text-[#735844]">Browse all {CARDS.length} cards, tune starter lists, or craft custom decks.</p>
          </div>
          <span className="relative ml-auto font-display text-2xl text-[#A97B3A]/70 transition-transform group-hover:translate-x-1">›</span>
        </button>
      </section>

      {/* Chronicle */}
      {matchHistory.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-display text-[12px] font-bold tracking-widest text-[#735844] uppercase">Recent Chronicle</h3>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {matchHistory.slice(0, 12).map((m) => {
              const w = WARDENS.find((x) => x.id === m.wardenId);
              return (
                <div
                  key={m.id}
                  className={`flex shrink-0 items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-[12px] ${
                    m.won ? 'border-[#C2913A]/50 bg-[#F7E09E]/30' : 'border-[#D9CCB3] bg-[#F2EADA]/70'
                  }`}
                  title={`${m.playerDeckName} vs ${w?.name ?? m.wardenId} — ${m.playerRadiance}–${m.aiRadiance} Radiance in ${m.turns} turns`}
                >
                  <span className="h-6 w-6 overflow-hidden rounded-full border border-[#D9CCB3]">
                    <WardenPortraitSvg warden={m.wardenId} className="h-full w-full" />
                  </span>
                  <span className={`font-display font-bold ${m.won ? 'text-[#C2913A]' : 'text-[#735844]'}`}>{m.won ? 'Victory' : 'Defeat'}</span>
                  <span className="text-[#735844]">
                    {m.playerRadiance}–{m.aiRadiance}
                  </span>
                  <span className="max-w-[110px] truncate text-[#8A7F6C]">{m.playerDeckName}</span>
                  {m.mode === 'draft' && <span className="rounded bg-[#C0532E]/15 px-1 text-[10px] text-[#C0532E]">Draft</span>}
                  {m.mode === 'trial' && <span className="rounded bg-[#C2913A]/20 px-1 text-[10px] text-[#7E5A26]">Trial</span>}
                  <span className="text-[10px] text-[#8A7F6C]">{timeAgo(m.timestamp)}</span>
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