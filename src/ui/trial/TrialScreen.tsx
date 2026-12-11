// Cinderloom — Sanctum Trial: run setup, the ladder map, Boon choice, the
// Ember of Second Chance, the deck viewer and the run-end summary. The run
// itself lives in App (persisted to localStorage); this screen only renders it
// and reports the player's choices.
// Sunstone Agora: full light-mode marble panels — sunlit travertine setup,
// terracotta-bronze brazier Ember badge, marble Boon pedestals and carved
// victory/defeat tablets.
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import {
  ASCENDANT_TEXT,
  RELICS,
  STARTER_DECKS,
  TRIAL_MIN_DECK,
  WARDENS,
  boutsWon,
  canAddCard,
  currentBout,
  getCard,
  getRelic,
  getWarden,
  gildedCardDef,
  isGildedEntry,
  lastBoutForfeited,
  parseDeckEntry,
  summarizeRun,
  validateDeck,
  type BoonOption,
  type BoonPick,
  type CardDef,
  type Order,
  type TrialOrigin,
  type TrialRun,
  type WardenTier,
} from '../../engine';
import { ORDER_META, OrderEmblemSvg, RadianceIconSvg, WardenPortraitSvg } from '../../art';
import { soundEngine } from '../../audio';
import { CardView } from '../components/CardView';
import { OrderPill } from '../components/OrderPill';
import { CrownIcon, FlameIcon, ScrollIcon, SparkIcon, SwordIcon } from '../components/UiIcons';
import { TIER_META } from '../hub/TitleHub';
import type { CustomDeck, TrialBest } from '../storage';
import { RelicIcon } from './RelicIcon';
import { TrialJourney } from './TrialJourney';

export interface TrialScreenProps {
  run: TrialRun | null;
  best: TrialBest | null;
  customDecks: CustomDeck[];
  onStartRun: (deck: string[], deckName: string, origin: TrialOrigin) => void;
  onDraftDeck: () => void;
  onBeginBout: () => void;
  onChooseBoon: (optionIndex: number, pick: BoonPick) => void;
  onSkipBoon: () => void;
  onUseEmber: () => void;
  onAcceptDefeat: () => void;
  onAbandon: () => void;
  /** Leave a finished run (clears it). `again` starts the setup screen. */
  onFinish: (again: boolean) => void;
  onBack: () => void;
  onOpenRules: () => void;
}

const click = () => soundEngine.play('uiClick');

// ---------------------------------------------------------------- helpers

/** Group deck entries into `[entry, def, count]` (Gilded copies listed separately), by cost then name. */
function groupEntries(deck: readonly string[]): Array<{ entry: string; def: CardDef; gilded: boolean; count: number }> {
  const m = new Map<string, number>();
  for (const e of deck) m.set(e, (m.get(e) ?? 0) + 1);
  return [...m.entries()]
    .map(([entry, count]) => {
      const { cardId, gilded } = parseDeckEntry(entry);
      return { entry, def: getCard(cardId), gilded, count };
    })
    .sort((a, b) => a.def.cost - b.def.cost || a.def.name.localeCompare(b.def.name) || Number(a.gilded) - Number(b.gilded));
}

function ordersOf(deck: readonly string[]): Order[] {
  const s = new Set<Order>();
  for (const e of deck) s.add(getCard(parseDeckEntry(e).cardId).order);
  const list = [...s].filter((o) => o !== 'unbound');
  return list.length ? list : ['unbound'];
}

function TopBar({ subtitle, onBack, backLabel, onOpenRules, right }: { subtitle: string; onBack: () => void; backLabel: string; onOpenRules: () => void; right?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => {
            click();
            onBack();
          }}
          className="agora-btn-marble shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold"
        >
          ‹ {backLabel}
        </button>
        <div className="min-w-0">
          <h1 className="font-display text-2xl leading-none font-bold tracking-wider text-gilded">Sanctum Trial</h1>
          <p className="mt-1 truncate font-lore text-[14px] text-[#735844] italic">{subtitle}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {right}
        <button
          type="button"
          onClick={() => {
            click();
            onOpenRules();
          }}
          className="agora-btn-marble rounded-full px-4 py-1.5 font-display text-[13px] font-semibold"
        >
          <span className="inline-flex items-center gap-1.5">
            <ScrollIcon className="h-4 w-4" />
            Field Guide
          </span>
        </button>
      </div>
    </header>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="font-display text-[12px] font-bold tracking-widest text-[#A97B3A] uppercase">{children}</h3>;
}

function Modal({ title, onClose, children, wide, testId }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; testId?: string }) {
  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-[#3B2A1E]/35 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div
        className={`agora-panel flex max-h-[92vh] w-full ${wide ? 'max-w-[1100px]' : 'max-w-[560px]'} animate-pop-in flex-col gap-3 overflow-hidden rounded-2xl p-4`}
        onClick={(e) => e.stopPropagation()}
        data-testid={testId}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold tracking-wider text-[#3B2A1E]">{title}</h2>
          <button type="button" onClick={onClose} className="agora-btn-marble rounded-full px-3 py-1 text-[12px] font-semibold" aria-label="Close">
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- deck grid (viewer + pickers)

function DeckGrid({
  deck,
  onPick,
  pickLabel,
  disabledEntry,
}: {
  deck: readonly string[];
  onPick?: (entry: string) => void;
  pickLabel?: string;
  disabledEntry?: (entry: string) => boolean;
}) {
  const groups = useMemo(() => groupEntries(deck), [deck]);
  const [inspect, setInspect] = useState<{ def: CardDef; gilded: boolean } | null>(null);
  return (
    <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-[minmax(0,1fr)_250px]">
      <div className="grid min-h-0 content-start gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3" data-testid="trial-deck-grid">
        {groups.map((g) => {
          const disabled = disabledEntry?.(g.entry) ?? false;
          return (
            <CardView
              key={g.entry}
              card={g.def}
              size="compact"
              gilded={g.gilded}
              countBadge={g.count > 1 ? `×${g.count}` : undefined}
              disabled={disabled}
              onMouseEnter={() => setInspect({ def: g.def, gilded: g.gilded })}
              onClick={
                onPick && !disabled
                  ? () => {
                      click();
                      onPick(g.entry);
                    }
                  : () => setInspect({ def: g.def, gilded: g.gilded })
              }
              className={onPick && !disabled ? 'hover:border-[#C2913A]' : ''}
            />
          );
        })}
      </div>
      <div className="hidden min-h-0 flex-col items-center gap-2 overflow-y-auto md:flex">
        {inspect ? (
          <CardView card={inspect.def} gilded={inspect.gilded} size="inspector" maxWidth={240} />
        ) : (
          <p className="mt-8 px-4 text-center font-lore text-[14px] text-[#8A7F6C] italic">Hover a card to inspect it{pickLabel ? `, click to ${pickLabel}` : ''}.</p>
        )}
      </div>
    </div>
  );
}

function DeckViewer({ run, onClose }: { run: TrialRun; onClose: () => void }) {
  const gilded = run.deck.filter(isGildedEntry).length;
  return (
    <Modal title={`${run.deckName} · ${run.deck.length} cards${gilded ? ` · ${gilded} Gilded` : ''}`} onClose={onClose} wide testId="trial-deck-viewer">
      <DeckGrid deck={run.deck} />
    </Modal>
  );
}

// ---------------------------------------------------------------- setup

interface DeckOption {
  id: string;
  name: string;
  tagline: string;
  cards: string[];
  origin: TrialOrigin;
}

function Setup({ best, customDecks, onStart, onDraft }: { best: TrialBest | null; customDecks: CustomDeck[]; onStart: TrialScreenProps['onStartRun']; onDraft: () => void }) {
  const options = useMemo<DeckOption[]>(
    () => [
      ...STARTER_DECKS.map((d) => ({ id: d.id, name: d.name, tagline: d.description, cards: d.cards, origin: 'starter' as const })),
      ...customDecks
        .filter((d) => validateDeck(d.cards).valid)
        .map((d) => ({ id: d.id, name: d.name, tagline: d.origin === 'draft' ? 'Forged in the Sanctum Draft.' : 'A saved deck.', cards: d.cards, origin: 'saved' as const })),
    ],
    [customDecks],
  );
  const [sel, setSel] = useState(options[0]!.id);
  const chosen = options.find((o) => o.id === sel) ?? options[0]!;

  return (
    <div className="grid animate-rise-in gap-4 lg:grid-cols-[minmax(0,1fr)_400px]" data-testid="trial-setup">
      <section className="agora-panel flex min-w-0 flex-col gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <SectionTitle>1 · Choose your Trial deck</SectionTitle>
          <span className="text-[12px] text-[#735844]">Your deck changes as you climb: Boons add, remove and Gild cards.</span>
        </div>
        <div className="flex flex-col gap-1.5">
          {options.map((d) => {
            const on = d.id === chosen.id;
            const orders = ordersOf(d.cards);
            return (
              <button
                key={d.id}
                type="button"
                aria-pressed={on}
                data-testid="trial-deck-option"
                onClick={() => {
                  click();
                  setSel(d.id);
                }}
                className={`flex items-center gap-3 rounded-xl border px-2.5 py-2 text-left transition-all ${
                  on ? 'border-[#C2913A] shadow-[0_0_24px_-6px_rgba(194,145,58,0.7)]' : 'border-[#D9CCB3] hover:border-[#C2913A]/70'
                }`}
                style={{ background: `linear-gradient(90deg, ${ORDER_META[orders[0]!].primary}${on ? '30' : '14'}, #FBF8F1 60%)` }}
              >
                <span className="flex shrink-0 -space-x-3">
                  {orders.map((o) => (
                    <OrderEmblemSvg key={o} order={o} className="h-9 w-9 drop-shadow-sm" />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-display text-[14px] font-bold text-[#3B2A1E]">{d.name}</span>
                    {orders.map((o) => (
                      <OrderPill key={o} order={o} size="xs" />
                    ))}
                    {d.origin === 'saved' && <span className="rounded bg-[#2E6E9E]/15 px-1.5 text-[10px] font-semibold text-[#2E6E9E]">Saved</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] text-[#735844]">{d.tagline}</span>
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              click();
              onDraft();
            }}
            data-testid="trial-draft-deck"
            className="flex items-center gap-3 rounded-xl border border-dashed border-[#C2913A]/50 bg-[#F3EBDC] px-2.5 py-2 text-left transition-all hover:border-[#C2913A] hover:bg-[#EFE7D7]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#C2913A]/50 bg-[#F7E09E]/40 font-display text-lg text-[#A97B3A]">+</span>
            <span className="min-w-0 flex-1">
              <span className="font-display text-[14px] font-bold text-[#7E5A26]">Draft a fresh deck</span>
              <span className="block text-[12px] text-[#735844]">Twelve Sanctum Draft picks, then straight onto the ladder.</span>
            </span>
            <span className="font-display text-xl text-[#C2913A]/80">›</span>
          </button>
        </div>
      </section>

      <aside className="flex flex-col gap-4">
        <section className="agora-panel flex flex-col gap-3 rounded-2xl p-4">
          <SectionTitle>2 · The ladder</SectionTitle>
          <div className="flex items-center justify-between gap-1">
            {[
              ['vaelen', 'Bout 1'],
              ['sera', '2–3'],
              ['oren', '2–3'],
              ['malakor', 'Bout 4'],
              ['malakor', 'Ascendant'],
            ].map(([id, label], i) => (
              <div key={i} className="flex flex-col items-center gap-1">
                <WardenPortraitSvg
                  warden={id!}
                  className={`h-12 w-12 rounded-full border ${i === 4 ? 'border-[#8E5A7A]/70 shadow-[0_0_14px_rgba(142,90,122,0.5)]' : 'border-[#D9CCB3]'}`}
                />
                <span className={`text-[10px] font-semibold tracking-wider uppercase ${i === 4 ? 'text-[#8E5A7A]' : 'text-[#735844]'}`}>{label}</span>
              </div>
            ))}
          </div>
          <ul className="flex flex-col gap-1.5 text-[12.5px] leading-snug text-[#735844]">
            <li>
              <b className="text-[#3B2A1E]">Five bouts.</b> Bouts 2 and 3 are two of Sera, Oren and Morwen, in a random order. The last bout is Malakor <span className="text-[#8E5A7A]">Ascendant</span>: he starts with 3 Radiance and an extra opening card.
            </li>
            <li>
              <b className="text-[#3B2A1E]">Boons.</b> After each win, take one: a <span className="text-[#A97B3A]">Relic</span>, a new card, removing a card, or <span className="text-[#A97B3A]">Gilding</span> a card (+1 Power, or −1 cost for spells).
            </li>
            <li>
              <b className="text-[#3B2A1E]">One loss ends the run</b>, unless you spend your single <span className="text-[#C0532E]">Ember of Second Chance</span> to replay the bout.
            </li>
          </ul>
          {best && (
            <div className="flex items-center gap-2 rounded-lg border border-[#C2913A]/40 bg-[#F7E09E]/30 px-3 py-2 text-[12.5px] text-[#7E5A26]" data-testid="trial-best">
              <CrownIcon className="h-4 w-4 shrink-0 text-[#C2913A]" />
              Best: {best.boutsWon}/{best.totalBouts} bouts{best.deckName ? ` with ${best.deckName}` : ''} · {best.victories} Trial{best.victories === 1 ? '' : 's'} won in {best.runs} run{best.runs === 1 ? '' : 's'}
            </div>
          )}
          <button
            type="button"
            data-testid="trial-begin-run"
            onClick={() => {
              soundEngine.resume();
              soundEngine.play('cardPlay');
              onStart([...chosen.cards], chosen.name, chosen.origin);
            }}
            className="agora-btn-terracotta inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 font-display text-[15px] font-bold tracking-[0.12em] uppercase"
          >
            <SwordIcon className="h-5 w-5" />
            Begin the Trial
          </button>
          <p className="-mt-1 text-center text-[11.5px] text-[#8A7F6C]">with {chosen.name}</p>
        </section>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- map

function RelicTray({ run, compact }: { run: TrialRun; compact?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5" data-testid="trial-relics">
      {run.relics.length === 0 ? (
        <p className="font-lore text-[13px] text-[#8A7F6C] italic">No Relics yet — win a bout to be offered one.</p>
      ) : (
        run.relics.map((id) => {
          const r = getRelic(id);
          return (
            <div key={id} className="flex items-center gap-2" data-testid="trial-relic">
              <RelicIcon relic={id} className={compact ? 'h-7 w-7 shrink-0' : 'h-9 w-9 shrink-0'} />
              <div className="min-w-0 leading-tight">
                <div className="font-display text-[12.5px] font-bold text-[#3B2A1E]">{r.name}</div>
                <div className="text-[11.5px] text-[#735844]">{r.text}</div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

/** Bout results and Boons in order; fills the rest of the sidebar. */
function RunChronicle({ run }: { run: TrialRun }) {
  const rows: ReactNode[] = [];
  let bout = 0;
  run.results.forEach((r, i) => {
    const w = getWarden(r.wardenId);
    rows.push(
      <li key={`r${i}`} className="flex items-center gap-2 text-[12px]">
        <span className="w-6 shrink-0 font-display text-[10px] text-[#8A7F6C]">B{bout + 1}</span>
        <span className={`shrink-0 rounded px-1 font-display text-[9.5px] font-bold tracking-wider uppercase ${r.won ? 'bg-[#C2913A]/20 text-[#7E5A26]' : 'bg-[#8E5A7A]/15 text-[#8E5A7A]'}`}>
          {r.won ? 'Won' : r.forfeit ? 'Forfeit' : 'Lost'}
        </span>
        <span className="min-w-0 flex-1 truncate text-[#735844]">{w?.name ?? r.wardenId}</span>
        {!r.forfeit && (
          <span className="shrink-0 text-[11px] text-[#8A7F6C]">
            {r.playerRadiance}–{r.aiRadiance}
          </span>
        )}
      </li>,
    );
    if (r.won) {
      for (const [j, l] of run.log.entries())
        if (l.bout === bout)
          rows.push(
            <li key={`l${j}`} className="flex items-center gap-2 pl-8 text-[12px] text-[#735844]">
              <SparkIcon className="h-3 w-3 shrink-0 text-[#C2913A]/80" />
              <span className="min-w-0 truncate">{l.text}</span>
            </li>,
          );
      bout++;
    }
  });
  return (
    <section className="agora-panel flex min-h-0 flex-1 flex-col gap-1.5 rounded-2xl p-3" data-testid="trial-chronicle">
      <SectionTitle>Run chronicle</SectionTitle>
      {rows.length ? (
        <ul className="flex flex-col gap-1">{rows}</ul>
      ) : (
        <p className="font-lore text-[13px] text-[#8A7F6C] italic">Unwritten as yet. Every bout and Boon is recorded here.</p>
      )}
      <ul className="mt-auto flex flex-col gap-1 border-t border-[#D9CCB3] pt-2 text-[11.5px] leading-snug text-[#8A7F6C]">
        <li>· Win a bout to choose a Boon.</li>
        <li>· One loss ends the run, unless the Ember rekindles it.</li>
        <li>· Leaving or reloading mid-bout forfeits it.</li>
      </ul>
    </section>
  );
}

function RunSidebar({ run, onViewDeck }: { run: TrialRun; onViewDeck: () => void }) {
  const gilded = run.deck.filter(isGildedEntry).length;
  return (
    <aside className="flex min-w-0 flex-col gap-3">
      <section className="agora-panel flex flex-col gap-2 rounded-2xl p-3">
        <SectionTitle>Trial Deck</SectionTitle>
        <div className="flex items-center gap-3">
          <span className="flex shrink-0 -space-x-3">
            {ordersOf(run.deck).map((o) => (
              <OrderEmblemSvg key={o} order={o} className="h-9 w-9" />
            ))}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate font-display text-[14px] font-bold text-[#3B2A1E]">{run.deckName}</div>
            <div className="text-[12px] text-[#735844]">
              <span data-testid="trial-deck-size">{run.deck.length}</span> cards
              {gilded > 0 && (
                <>
                  {' '}
                  · <span className="text-[#A97B3A]" data-testid="trial-gilded-count">{gilded} Gilded</span>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              click();
              onViewDeck();
            }}
            className="agora-btn-marble shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold"
            data-testid="trial-view-deck"
          >
            View
          </button>
        </div>
      </section>
      <section className="agora-panel flex flex-col gap-2 rounded-2xl p-3">
        <div className="flex items-center justify-between">
          <SectionTitle>Relics</SectionTitle>
          <span className="text-[11px] text-[#8A7F6C]">
            {run.relics.length} / {RELICS.length}
          </span>
        </div>
        <RelicTray run={run} compact />
      </section>
      <section className="agora-panel flex items-center gap-3 rounded-2xl p-3" data-testid="trial-ember">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
            run.embers > 0
              ? 'animate-ember-pulse border-[#C0532E]/60 bg-[#C0532E]/15 text-[#C0532E]'
              : 'border-[#D9CCB3] bg-[#EFE7D7] text-[#8A7F6C]'
          }`}
        >
          <FlameIcon className="h-5 w-5" />
        </span>
        <div className="leading-tight">
          <div className="font-display text-[12.5px] font-bold text-[#3B2A1E]">Ember of Second Chance</div>
          <div className="text-[11.5px] text-[#735844]">{run.embers > 0 ? 'Unspent: replay one lost bout.' : 'Spent. The next loss ends the run.'}</div>
        </div>
      </section>
      <RunChronicle run={run} />
    </aside>
  );
}

/** How each Warden tier plays, for the "Next bout" card. */
const TIER_BLURB: Readonly<Record<WardenTier, string>> = {
  standard: 'Plays honestly and forgives a loose turn or two. A good place to learn your deck.',
  tactician: 'Thinks a turn ahead: freezes and repositions to steal Shrines you leave thin.',
  stalwart: 'Digs in. Heavy Vanguards hold Shrines and trade slowly — plan to out-grind or go wide.',
  zealot: 'Hungry for Shrines: every one she holds at nightfall burns, draws or freezes. Break her Tethers and take ground back fast.',
  master: 'Searches deep, spots lethal and rarely wastes a Kindle. Expect your mistakes to be punished.',
};

/** "Bout forfeited": shown after the player left (or reloaded) a bout before it ended. */
function ForfeitNotice({ run }: { run: TrialRun }) {
  if (!lastBoutForfeited(run)) return null;
  const last = run.results.at(-1)!;
  const warden = getWarden(last.wardenId);
  const ended = run.stage === 'defeat';
  return (
    <div className="relative flex items-start gap-3 rounded-xl border border-[#8E5A7A]/50 bg-[#8E5A7A]/10 px-3 py-2 shadow-[0_0_30px_-10px_rgba(142,90,122,0.5)]" role="status" data-testid="trial-forfeit-notice">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#8E5A7A]/60 bg-[#8E5A7A] font-bold text-[#FFF6EA]">!</span>
      <div className="min-w-0 text-left leading-snug">
        <div className="font-display text-[13px] font-bold tracking-[0.18em] text-[#8E5A7A] uppercase">Bout forfeited</div>
        <p className="text-[12.5px] text-[#735844]">
          You left Bout {run.boutIndex + 1}
          {warden ? ` against ${warden.name}` : ''} before it ended, so it counts as a loss.{' '}
          {ended ? 'With no Ember left, the run is over.' : 'Your Ember of Second Chance was spent — this replay is your last chance.'}
        </p>
      </div>
    </div>
  );
}

function NextBoutCard({ run, onBeginBout }: { run: TrialRun; onBeginBout: () => void }) {
  const bout = currentBout(run);
  const warden = getWarden(bout.wardenId) ?? WARDENS[0]!;
  const tier = TIER_META[warden.tier];
  const lastResult = run.results.at(-1);
  const retry = lastResult && !lastResult.won && run.stage === 'map';
  return (
    <div
      className={`relative grid items-center gap-x-4 gap-y-3 rounded-xl border bg-gradient-to-r p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] ${
        bout.ascendant ? 'border-[#8E5A7A]/40 from-[#8E5A7A]/10 via-[#FBF8F1] to-[#F2EADA]' : 'border-[#C2913A]/40 from-[#C2913A]/10 via-[#FBF8F1] to-[#F2EADA]'
      }`}
      data-testid="trial-next-bout"
    >
      <div
        className={`relative h-[104px] w-[104px] shrink-0 overflow-hidden rounded-2xl border-2 [@media(max-height:760px)]:h-[84px] [@media(max-height:760px)]:w-[84px] ${
          bout.ascendant ? 'border-[#8E5A7A]/80 shadow-[0_0_24px_-4px_rgba(142,90,122,0.6)]' : 'border-[#C2913A]/70 shadow-[0_0_24px_-6px_rgba(194,145,58,0.6)]'
        }`}
      >
        <WardenPortraitSvg warden={warden.id} className="h-full w-full" />
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="font-display text-[11px] font-bold tracking-widest text-[#A97B3A] uppercase">
          {retry ? 'Rekindled — replay' : 'Next'} · Bout {run.boutIndex + 1} of {run.ladder.length}
        </div>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-display text-xl leading-tight font-bold text-[#3B2A1E]">{warden.name}</span>
          <span className="font-lore text-[15px] text-[#735844] italic">{warden.title}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-1.5" data-testid="trial-next-tier">
            <span className="rounded-full border px-1.5 py-[1px] font-display text-[9.5px] font-bold tracking-wider uppercase" style={{ color: tier.color, background: tier.bg, borderColor: `${tier.color}55` }}>
              {tier.label}
            </span>
            <span className="flex gap-0.5" aria-label={`Difficulty ${warden.difficulty} of 4`}>
              {[1, 2, 3, 4].map((i) => (
                <span key={i} className={`h-1.5 w-2.5 rounded-full ${i <= warden.difficulty ? 'bg-[#C2913A]' : 'bg-[#D9CCB3]'}`} />
              ))}
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-1" data-testid="trial-next-orders">
            <span className="text-[11px] tracking-wider text-[#8A7F6C] uppercase">Deck</span>
            {warden.orders.map((o) => (
              <OrderPill key={o} order={o} size="xs" />
            ))}
          </span>
        </div>
        <p className="text-[12.5px] leading-snug text-[#735844]">{TIER_BLURB[warden.tier]}</p>
        <p className="truncate font-lore text-[14px] leading-snug text-[#3B2A1E] italic" title={warden.quotes.greeting}>
          “{warden.quotes.greeting}”
        </p>
        {bout.ascendant ? (
          <p className="rounded-md border border-[#8E5A7A]/40 bg-[#8E5A7A]/10 px-2 py-1 text-[12.5px] text-[#8E5A7A]" data-testid="trial-ascendant-note">
            {ASCENDANT_TEXT}
          </p>
        ) : (
          <p className="text-[11.5px] text-[#8E5A7A]/80">
            <span className="font-display font-bold tracking-wider uppercase">Final bout · </span>
            Malakor Ascendant awaits at the summit: {ASCENDANT_TEXT.replace(/^Ascendant: Malakor starts/, 'he starts')}
          </p>
        )}
      </div>
      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            soundEngine.resume();
            soundEngine.play('cardPlay');
            onBeginBout();
          }}
          className="agora-btn-terracotta inline-flex shrink-0 items-center gap-2 rounded-xl px-7 py-3 font-display text-[15px] font-bold tracking-[0.12em] uppercase"
          data-testid="trial-begin-bout"
        >
          <SwordIcon className="h-5 w-5" />
          {retry ? 'Replay Bout' : 'Begin Bout'}
        </button>
        <span className="max-w-[200px] text-center text-[11px] leading-tight text-[#8A7F6C]">Leaving mid-bout forfeits it.</span>
      </div>
    </div>
  );
}

function MapView({ run, onBeginBout, onViewDeck }: { run: TrialRun; onBeginBout: () => void; onViewDeck: () => void }) {
  return (
    <div className="grid flex-1 animate-rise-in gap-4 lg:grid-cols-[minmax(0,1fr)_320px]" data-testid="trial-map">
      <section className="agora-panel relative flex min-w-0 flex-col gap-3 overflow-hidden rounded-2xl p-4 [@media(max-height:760px)]:gap-2.5 [@media(max-height:760px)]:p-3">
        <div className="relative flex items-baseline justify-between gap-2">
          <SectionTitle>The Ladder</SectionTitle>
          <span className="text-[12px] text-[#735844]">
            {boutsWon(run)} of {run.ladder.length} bouts won · the Sanctum waits at the summit
          </span>
        </div>
        <ForfeitNotice run={run} />
        <div className="relative min-h-[270px] flex-1 overflow-x-auto [@media(max-height:760px)]:min-h-[236px]">
          <div className="h-full min-w-[760px]">
            <TrialJourney run={run} />
          </div>
        </div>
        <NextBoutCard run={run} onBeginBout={onBeginBout} />
      </section>
      <RunSidebar run={run} onViewDeck={onViewDeck} />
    </div>
  );
}

// ---------------------------------------------------------------- boons

const BOON_META: Readonly<Record<BoonOption['kind'], { title: string; blurb: string; color: string }>> = {
  relic: { title: 'Relic', blurb: 'A passive that lasts the whole run.', color: '#A97B3A' },
  add: { title: 'Recruit', blurb: 'Add one of three cards to your deck.', color: '#4F5D28' },
  remove: { title: 'Prune', blurb: 'Remove one card from your deck.', color: '#C0532E' },
  gild: { title: 'Gild', blurb: 'Upgrade a card: units +1 Power, spells cost 1 less.', color: '#C2913A' },
};

function BoonGlyph({ option }: { option: BoonOption }) {
  if (option.kind === 'relic') return <RelicIcon relic={option.relicId} className="h-16 w-16" />;
  const c = BOON_META[option.kind].color;
  return (
    <svg viewBox="0 0 48 48" className="h-16 w-16" aria-hidden>
      <defs>
        <radialGradient id={`boon-bronze-${option.kind}`} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#F7E4B4" />
          <stop offset="0.55" stopColor="#D9A440" />
          <stop offset="1" stopColor="#A97B3A" />
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="22.5" fill={`url(#boon-bronze-${option.kind})`} stroke="#7E5A26" strokeWidth="1.5" />
      <circle cx="24" cy="24" r="20" fill="none" stroke="#F0D49A" strokeWidth="0.6" opacity="0.7" />
      {option.kind === 'add' && (
        <>
          <rect x="14" y="11" width="16" height="22" rx="2" fill="none" stroke={c} strokeWidth="2" transform="rotate(-8 22 22)" />
          <path d="M30 26v12M24 32h12" stroke={c} strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
      {option.kind === 'remove' && (
        <>
          <rect x="15" y="11" width="16" height="22" rx="2" fill="none" stroke={c} strokeWidth="2" />
          <path d="M12 36L36 12" stroke={c} strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
      {option.kind === 'gild' && (
        <>
          <rect x="15" y="11" width="18" height="25" rx="2.5" fill="none" stroke={c} strokeWidth="2.4" />
          <path d="M24 16l2 5 5 .5-3.8 3.4 1.2 5-4.4-2.7-4.4 2.7 1.2-5-3.8-3.4 5-.5z" fill={c} />
        </>
      )}
    </svg>
  );
}

/** Compact read of the current deck (curve, Orders, mix) so the Boon choice is informed. */
function DeckGlance({ run }: { run: TrialRun }) {
  const stats = useMemo(() => {
    const curve = Array.from({ length: 8 }, () => ({ unit: 0, spell: 0 }));
    const orders = new Map<Order, number>();
    let units = 0;
    let total = 0;
    for (const e of run.deck) {
      const { cardId, gilded } = parseDeckEntry(e);
      const base = getCard(cardId);
      const def = gilded ? gildedCardDef(base) : base;
      const b = curve[Math.min(7, Math.max(0, def.cost))]!;
      if (def.type === 'unit') {
        b.unit++;
        units++;
      } else b.spell++;
      total += def.cost;
      orders.set(def.order, (orders.get(def.order) ?? 0) + 1);
    }
    const peak = Math.max(1, ...curve.map((c) => c.unit + c.spell));
    const orderList = [...orders.entries()].sort((a, b) => b[1] - a[1]);
    return { curve, peak, units, spells: run.deck.length - units, avg: run.deck.length ? total / run.deck.length : 0, orderList };
  }, [run.deck]);
  const groups = useMemo(() => groupEntries(run.deck), [run.deck]);
  const next = run.ladder[run.boutIndex + 1];
  const nextWarden = next ? getWarden(next.wardenId) : null;
  const gilded = run.deck.filter(isGildedEntry).length;

  return (
    <div className="relative grid gap-3 rounded-xl border border-[#D9CCB3] bg-[#F3EBDC] p-3 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)]" data-testid="trial-deck-glance">
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <SectionTitle>Your curve</SectionTitle>
          <span className="text-[11px] text-[#8A7F6C]">avg {stats.avg.toFixed(1)} Loom</span>
        </div>
        <div
          className="flex h-[84px] items-end gap-1.5 [@media(max-height:760px)]:h-[64px]"
          role="img"
          aria-label={`Cost curve: ${stats.curve.map((c, i) => `${c.unit + c.spell} at ${i === 7 ? '7+' : i}`).join(', ')}`}
        >
          {stats.curve.map((c, i) => {
            const n = c.unit + c.spell;
            return (
              <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-0.5">
                <span className="text-[10px] leading-none text-[#735844]">{n || ''}</span>
                <div className="flex w-full flex-col justify-end overflow-hidden rounded-t-[4px]" style={{ height: `${(n / stats.peak) * 100}%`, minHeight: n ? 3 : 0 }}>
                  <div className="w-full bg-gradient-to-b from-[#5B93BD] to-[#2E6E9E]" style={{ flexGrow: c.spell }} />
                  <div className="w-full bg-gradient-to-b from-[#D66A43] to-[#C0532E]" style={{ flexGrow: c.unit }} />
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex gap-1.5 border-t border-[#D9CCB3] pt-0.5">
          {stats.curve.map((_, i) => (
            <span key={i} className="flex-1 text-center font-display text-[10px] text-[#8A7F6C]">
              {i === 7 ? '7+' : i}
            </span>
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <SectionTitle>Orders</SectionTitle>
        <div className="flex flex-col gap-1">
          {stats.orderList.map(([o, n]) => (
            <div key={o} className="flex items-center gap-2">
              <OrderEmblemSvg order={o} className="h-5 w-5 shrink-0" />
              <span className="w-[70px] shrink-0 truncate text-[12px] text-[#3B2A1E]">{ORDER_META[o].name}</span>
              <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[#D9CCB3]/60">
                <span className="block h-full rounded-full" style={{ width: `${(n / run.deck.length) * 100}%`, background: ORDER_META[o].accent }} />
              </span>
              <span className="w-5 shrink-0 text-right text-[12px] text-[#735844]">{n}</span>
            </div>
          ))}
        </div>
        <div className="mt-auto flex flex-wrap gap-x-3 text-[11.5px] text-[#735844]">
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#C0532E] align-middle" />
            {stats.units} units
          </span>
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#2E6E9E] align-middle" />
            {stats.spells} spells
          </span>
          {gilded > 0 && <span className="text-[#A97B3A]">{gilded} Gilded</span>}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <SectionTitle>Up next</SectionTitle>
        {nextWarden && next ? (
          <div className="flex items-center gap-2.5">
            <WardenPortraitSvg warden={nextWarden.id} className={`h-12 w-12 shrink-0 rounded-full border ${next.ascendant ? 'border-[#8E5A7A]/70' : 'border-[#C2913A]/50'}`} />
            <div className="min-w-0 leading-tight">
              <div className="font-display text-[10px] font-bold tracking-widest text-[#A97B3A] uppercase">
                Bout {run.boutIndex + 2}
                {next.ascendant ? ' · Ascendant' : ''}
              </div>
              <div className="truncate font-display text-[13.5px] font-bold text-[#3B2A1E]">{nextWarden.name}</div>
              <div className="mt-0.5 flex flex-wrap gap-1">
                {nextWarden.orders.map((o) => (
                  <OrderPill key={o} order={o} size="xs" />
                ))}
              </div>
            </div>
          </div>
        ) : null}
        <p className="mt-auto text-[11.5px] leading-snug text-[#8A7F6C]">
          {run.deck.length} cards now. Prune to sharpen draws, Recruit to fill gaps in the curve, Gild what you always want to play.
        </p>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5 border-t border-[#D9CCB3] pt-2 md:col-span-3">
        <div className="flex items-baseline justify-between gap-2">
          <SectionTitle>Your deck</SectionTitle>
          <span className="text-[11px] text-[#8A7F6C]">by cost</span>
        </div>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-3 xl:grid-cols-4" data-testid="trial-deck-list">
          {groups.map((g) => {
            const def = g.gilded ? gildedCardDef(g.def) : g.def;
            return (
              <li key={g.entry} className="flex min-w-0 items-center gap-1.5 text-[12px] leading-5">
                <span className="agora-drachma flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-display text-[10px] font-bold text-[#3B2A1E]">{def.cost}</span>
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: ORDER_META[def.order].accent }} />
                <span className={`min-w-0 truncate ${g.gilded ? 'text-[#A97B3A]' : 'text-[#3B2A1E]'}`} title={def.name}>
                  {def.name}
                  {g.gilded ? ' ✦' : ''}
                </span>
                {g.count > 1 && <span className="shrink-0 text-[11px] text-[#8A7F6C]">×{g.count}</span>}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function BoonView({
  run,
  onChoose,
  onSkip,
  onViewDeck,
}: {
  run: TrialRun;
  onChoose: (i: number, pick: BoonPick) => void;
  onSkip: () => void;
  onViewDeck: () => void;
}) {
  const offer = run.boonOffer ?? [];
  const [active, setActive] = useState<number | null>(null);
  const opt = active !== null ? offer[active] : null;
  const won = run.results.at(-1);
  const beaten = won ? getWarden(won.wardenId) : null;

  return (
    <div className="grid animate-rise-in gap-4 lg:grid-cols-[minmax(0,1fr)_320px]" data-testid="trial-boons">
      <section className="agora-panel relative flex min-w-0 flex-col gap-4 overflow-hidden rounded-2xl p-4">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(194,145,58,0.16),transparent_70%)]" />
        <div className="relative flex flex-wrap items-center gap-3">
          {beaten && <WardenPortraitSvg warden={beaten.id} className="h-12 w-12 rounded-full border border-[#C2913A]/60 grayscale-[0.5]" />}
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl font-bold tracking-wider text-gilded">Choose a Boon</h2>
            <p className="text-[13px] text-[#735844]">
              {beaten ? `${beaten.name} is defeated` : 'Victory'}
              {won ? ` (${won.playerRadiance}–${won.aiRadiance} in ${won.turns} turns)` : ''}. Take one reward before Bout {run.boutIndex + 2}.
            </p>
          </div>
          <button type="button" onClick={onSkip} className="text-[12px] text-[#8A7F6C] hover:text-[#3B2A1E] hover:underline" data-testid="trial-skip-boon">
            Skip
          </button>
        </div>
        <div className="relative grid gap-3 md:grid-cols-3">
          {offer.map((o, i) => {
            const meta = BOON_META[o.kind];
            const on = active === i;
            const relic = o.kind === 'relic' ? getRelic(o.relicId) : null;
            return (
              <button
                key={i}
                type="button"
                data-testid="trial-boon-option"
                data-kind={o.kind}
                aria-pressed={on}
                onClick={() => {
                  click();
                  if (o.kind === 'relic') onChoose(i, {});
                  else setActive(on ? null : i);
                }}
                className={`group flex flex-col items-center gap-2 rounded-2xl border px-3 py-4 text-center transition-all hover:-translate-y-0.5 ${
                  on ? 'border-[#C2913A] bg-[#F7E09E]/30 shadow-[0_0_26px_-6px_rgba(194,145,58,0.7)]' : 'border-[#D9CCB3] bg-[#FBF8F1] hover:border-[#C2913A]/70'
                }`}
              >
                <BoonGlyph option={o} />
                <span className="font-display text-[10px] font-bold tracking-[0.25em] uppercase" style={{ color: meta.color }}>
                  {meta.title}
                </span>
                <span className="font-display text-[16px] font-bold text-[#3B2A1E]">{relic ? relic.name : o.kind === 'add' ? 'Recruit a card' : o.kind === 'remove' ? 'Prune a card' : 'Gild a card'}</span>
                <span className="text-[12.5px] leading-snug text-[#735844]">{relic ? relic.text : meta.blurb}</span>
                {relic && <span className="font-lore text-[13px] text-[#8A7F6C] italic">{relic.flavor}</span>}
                <span className="mt-auto rounded-full border border-[#C2913A]/50 px-3 py-0.5 font-display text-[11px] font-semibold text-[#7E5A26] group-hover:border-[#C2913A]">
                  {o.kind === 'relic' ? 'Take Relic' : on ? 'Choosing…' : 'Choose'}
                </span>
              </button>
            );
          })}
        </div>

        {opt?.kind === 'add' && (
          <div className="relative flex flex-col gap-2 rounded-xl border border-[#6B7A3A]/40 bg-[#EAF0D8]/50 p-3" data-testid="trial-add-pick">
            <SectionTitle>Pick a card to add</SectionTitle>
            <div className="flex justify-center gap-3">
              {opt.cards.map((id) => (
                <CardView
                  key={id}
                  card={getCard(id)}
                  size="draft"
                  maxWidth={190}
                  disabled={!canAddCard(run.deck, id)}
                  onClick={() => {
                    soundEngine.play('cardPlay');
                    onChoose(active!, { cardId: id });
                  }}
                  className="trial-card-pick"
                />
              ))}
            </div>
          </div>
        )}
        {(opt?.kind === 'remove' || opt?.kind === 'gild') && (
          <div className="relative flex h-[340px] flex-col gap-2 rounded-xl border border-[#C2913A]/40 bg-[#F3EBDC] p-3" data-testid="trial-deck-pick">
            <SectionTitle>{opt.kind === 'remove' ? `Pick a card to remove (minimum ${TRIAL_MIN_DECK} cards)` : 'Pick a card to Gild'}</SectionTitle>
            <DeckGrid
              deck={run.deck}
              pickLabel={opt.kind === 'remove' ? 'remove it' : 'Gild it'}
              disabledEntry={opt.kind === 'gild' ? isGildedEntry : undefined}
              onPick={(entry) => {
                soundEngine.play(opt.kind === 'gild' ? 'triad' : 'kindle');
                onChoose(active!, { cardId: entry });
              }}
            />
          </div>
        )}
        {opt?.kind !== 'remove' && opt?.kind !== 'gild' && <DeckGlance run={run} />}
      </section>
      <RunSidebar run={run} onViewDeck={onViewDeck} />
    </div>
  );
}

// ---------------------------------------------------------------- ember

function EmberView({ run, onUse, onDecline }: { run: TrialRun; onUse: () => void; onDecline: () => void }) {
  const bout = currentBout(run);
  const warden = getWarden(bout.wardenId)!;
  const last = run.results.at(-1);
  return (
    <div className="flex animate-rise-in justify-center" data-testid="trial-ember-choice">
      <section className="agora-panel relative flex w-full max-w-[640px] flex-col items-center gap-4 overflow-hidden rounded-2xl px-6 py-6 text-center shadow-[0_0_80px_-10px_rgba(192,83,46,0.4)]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_60%_at_50%_30%,rgba(192,83,46,0.16),transparent_70%)]" />
        <div className="relative flex h-20 w-20 animate-ember-pulse items-center justify-center rounded-full border border-[#C0532E]/60 bg-[#C0532E]/15 text-[#C0532E]">
          <FlameIcon className="h-11 w-11" />
        </div>
        <h2 className="relative font-display text-2xl font-bold tracking-[0.2em] text-[#C0532E] uppercase">The Ember Stirs</h2>
        <p className="relative font-lore text-[17px] leading-snug text-[#3B2A1E] italic">
          {warden.name} has bested you{last ? `, ${last.aiRadiance}–${last.playerRadiance}` : ''}. Your Ember of Second Chance can rekindle the bout — once per run.
        </p>
        <div className="relative flex flex-wrap justify-center gap-2">
          <button type="button" onClick={onUse} className="agora-btn-terracotta rounded-xl px-6 py-2.5 font-display text-[14px] font-bold tracking-widest uppercase" data-testid="trial-ember-use">
            Spend the Ember · Replay
          </button>
          <button type="button" onClick={onDecline} className="agora-btn-marble rounded-xl px-5 py-2.5 font-display text-[13px] font-bold tracking-wider" data-testid="trial-ember-decline">
            Accept Defeat
          </button>
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- run end

function RunEnd({ run, best, onFinish, onViewDeck }: { run: TrialRun; best: TrialBest | null; onFinish: (again: boolean) => void; onViewDeck: () => void }) {
  const sum = summarizeRun(run);
  const victory = run.stage === 'victory';
  const stats: Array<[string, ReactNode]> = [
    ['Bouts Won', `${sum.boutsWon} / ${sum.totalBouts}`],
    ['Turns Played', sum.turns],
    ['Radiance Earned', sum.radiance],
    ['Relics', sum.relics],
    ['Gilded Cards', sum.gilded],
    ['Final Deck', `${sum.deckSize} cards`],
  ];
  return (
    <div className="flex animate-rise-in justify-center" data-testid="trial-end" data-result={victory ? 'victory' : 'defeat'}>
      <section
        className={`agora-panel relative flex w-full max-w-[860px] flex-col items-center gap-4 overflow-hidden rounded-2xl px-6 py-5 ${
          victory ? 'shadow-[0_0_80px_-10px_rgba(194,145,58,0.5)]' : 'shadow-[0_0_80px_-10px_rgba(142,90,122,0.35)]'
        }`}
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: victory ? 'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(194,145,58,0.18), transparent 70%)' : 'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(142,90,122,0.12), transparent 70%)',
          }}
        />
        <h2 className={`relative font-display text-4xl font-bold tracking-[0.22em] uppercase ${victory ? 'text-gilded' : 'text-[#8E5A7A]'}`}>{victory ? 'Trial Complete' : 'The Trial Ends'}</h2>
        <p className="relative -mt-2 font-lore text-[16px] text-[#735844] italic">
          {victory ? 'Malakor Ascendant falls. The Sanctum remembers your name.' : `${run.deckName} fell at Bout ${run.boutIndex + 1}.`}
        </p>
        <ForfeitNotice run={run} />
        <div className="relative flex items-center gap-2">
          {run.ladder.map((b, i) => {
            const won = i < sum.boutsWon;
            const fell = !victory && i === run.boutIndex;
            return (
              <div key={i} className="relative">
                <WardenPortraitSvg
                  warden={b.wardenId}
                  className={`h-14 w-14 rounded-full border-2 ${won ? 'border-[#C2913A]' : fell ? 'border-[#8E5A7A] grayscale' : 'border-[#D9CCB3] opacity-40 grayscale'}`}
                />
                {won && <CrownIcon className="absolute -right-1 -bottom-1 h-5 w-5 rounded-full bg-[#C2913A] p-0.5 text-[#3B2A1E]" />}
              </div>
            );
          })}
        </div>
        <div className="relative grid w-full grid-cols-3 gap-2 sm:grid-cols-6">
          {stats.map(([k, v]) => (
            <div key={k} className="rounded-lg border border-[#D9CCB3] bg-[#F3EBDC] px-2 py-1.5 text-center">
              <div className="font-display text-lg font-bold text-[#3B2A1E]">{v}</div>
              <div className="text-[10px] tracking-wider text-[#8A7F6C] uppercase">{k}</div>
            </div>
          ))}
        </div>
        {run.relics.length > 0 && (
          <div className="relative flex flex-wrap justify-center gap-1.5">
            {run.relics.map((id) => (
              <RelicIcon key={id} relic={id} className="h-9 w-9" />
            ))}
          </div>
        )}
        {best && (
          <div className="relative flex items-center gap-2 text-[12.5px] text-[#7E5A26]" data-testid="trial-best">
            <CrownIcon className="h-4 w-4 text-[#C2913A]" />
            Best run: {best.boutsWon}/{best.totalBouts} bouts · {best.victories} Trial{best.victories === 1 ? '' : 's'} won in {best.runs} run{best.runs === 1 ? '' : 's'}
          </div>
        )}
        <div className="relative flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => onFinish(true)} className="agora-btn-terracotta rounded-xl px-6 py-2 font-display text-[14px] font-bold tracking-widest uppercase" data-testid="trial-new-run">
            New Trial
          </button>
          <button type="button" onClick={onViewDeck} className="agora-btn-marble rounded-xl px-5 py-2 font-display text-[13px] font-bold tracking-wider">
            View Final Deck
          </button>
          <button type="button" onClick={() => onFinish(false)} className="agora-btn-marble rounded-xl px-5 py-2 font-display text-[13px] font-bold tracking-wider" data-testid="trial-return-hub">
            Return to Sanctum
          </button>
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- screen

export function TrialScreen(props: TrialScreenProps): ReactElement {
  const { run, best, customDecks, onOpenRules, onBack } = props;
  const [deckOpen, setDeckOpen] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const active = run && (run.stage === 'map' || run.stage === 'boon' || run.stage === 'ember');

  let subtitle = 'Five bouts. One deck. Boons for every victory.';
  if (run?.stage === 'map') subtitle = `Bout ${run.boutIndex + 1} of ${run.ladder.length} · ${run.deckName}`;
  else if (run?.stage === 'boon') subtitle = 'Victory — claim your Boon.';
  else if (run?.stage === 'ember') subtitle = 'Defeat… but the Ember still glows.';
  else if (run?.stage === 'victory') subtitle = 'The ladder is conquered.';
  else if (run?.stage === 'defeat') subtitle = 'The run is over.';

  const abandon = active ? (
    confirmAbandon ? (
      <span className="flex items-center gap-1 rounded-full border border-[#C0532E]/50 bg-[#C0532E]/10 py-0.5 pr-1 pl-2 text-[12px]">
        Abandon this run?
        <button
          type="button"
          onClick={() => {
            setConfirmAbandon(false);
            props.onAbandon();
          }}
          className="rounded-full bg-[#C0532E] px-2 py-0.5 font-bold text-[#FFF6EA] hover:bg-[#A8431F]"
          data-testid="trial-confirm-abandon"
        >
          Abandon
        </button>
        <button type="button" onClick={() => setConfirmAbandon(false)} className="rounded-full bg-[#EFE7D7] px-2 py-0.5 hover:bg-[#E6DAC4]">
          Keep going
        </button>
      </span>
    ) : (
      <button type="button" onClick={() => setConfirmAbandon(true)} className="agora-btn-marble rounded-full px-3 py-1.5 text-[12px] font-semibold text-[#C0532E]" data-testid="trial-abandon">
        Abandon Run
      </button>
    )
  ) : null;

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1400px] flex-col gap-3 px-4 py-4 sm:px-6" data-testid="trial-screen">
      <TopBar subtitle={subtitle} onBack={onBack} backLabel="Hub" onOpenRules={onOpenRules} right={abandon} />
      <div className="divider-brass" />
      {!run && <Setup best={best} customDecks={customDecks} onStart={props.onStartRun} onDraft={props.onDraftDeck} />}
      {run?.stage === 'map' && <MapView run={run} onBeginBout={props.onBeginBout} onViewDeck={() => setDeckOpen(true)} />}
      {run?.stage === 'boon' && <BoonView run={run} onChoose={props.onChooseBoon} onSkip={props.onSkipBoon} onViewDeck={() => setDeckOpen(true)} />}
      {run?.stage === 'ember' && <EmberView run={run} onUse={props.onUseEmber} onDecline={props.onAcceptDefeat} />}
      {(run?.stage === 'victory' || run?.stage === 'defeat') && <RunEnd run={run} best={best} onFinish={props.onFinish} onViewDeck={() => setDeckOpen(true)} />}
      {run && deckOpen && <DeckViewer run={run} onClose={() => setDeckOpen(false)} />}
      {run?.stage === 'map' && (
        <p className="text-center text-[11.5px] text-[#8A7F6C]">
          <SparkIcon className="mr-1 inline h-3 w-3" />
          Your run is saved automatically — close the tab and resume it from the Hub.
          <RadianceIconSvg className="ml-1 inline h-3 w-3 text-[#C2913A]/70" />
        </p>
      )}
    </div>
  );
}

export default TrialScreen;