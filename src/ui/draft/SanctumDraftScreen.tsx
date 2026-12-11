// Cinderloom — Sanctum Draft: choose an Order pairing, take 12 pair picks,
// and walk straight into battle with a guaranteed-legal 24-card deck.
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  DECK_SIZE,
  DRAFT_MYTHIC_ROUNDS,
  DRAFT_ROUNDS,
  WARDENS,
  createDraft,
  getCard,
  getSuggestedOrderPairs,
  pickDraftPair,
  type CardDef,
  type DraftPreset,
  type DraftState,
  type Order,
} from '../../engine';
import { ORDER_META, OrderEmblemSvg, WardenPortraitSvg } from '../../art';
import { soundEngine } from '../../audio';
import { CardView } from '../components/CardView';
import { OrderPill } from '../components/OrderPill';
import { DiceIcon, SaveIcon, ScrollIcon, SparkIcon, SwordIcon } from '../components/UiIcons';
import { makeId, type CustomDeck } from '../storage';
import { TIER_META } from '../hub/TitleHub';

export interface SanctumDraftScreenProps {
  onStartDraftBattle: (cards: string[], deckName: string, wardenId: string) => void;
  onSaveDeck: (deck: CustomDeck) => void;
  onBack: () => void;
  onOpenRules: () => void;
  /** Sanctum Trial: the finished deck starts a Trial run instead of a single battle. */
  onBeginTrial?: (cards: string[], deckName: string) => void;
}

const CURVE_BUCKETS = ['1', '2', '3', '4', '5', '6+'] as const;

function curveOf(cards: readonly CardDef[]): number[] {
  const out = CURVE_BUCKETS.map(() => 0);
  for (const c of cards) out[Math.min(Math.max(c.cost, 1), 6) - 1]! += 1;
  return out;
}

function CostCurve({ cards, height = 72 }: { cards: readonly CardDef[]; height?: number }) {
  const curve = curveOf(cards);
  const max = Math.max(4, ...curve);
  return (
    <div className="flex items-end gap-1.5" style={{ height: height + 30 }}>
      {curve.map((n, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-0.5">
          <span className="text-[10px] font-semibold text-[#cfc3aa]">{n || ''}</span>
          <div
            className="w-full rounded-t-sm transition-all duration-300"
            style={{
              height: Math.max(2, (n / max) * height),
              background: n ? 'linear-gradient(180deg,#67e8f9,#0e7490)' : 'rgba(255,255,255,0.06)',
              boxShadow: n ? '0 0 10px -3px rgba(103,232,249,0.7)' : undefined,
            }}
          />
          <span className="font-display text-[10px] text-[#8a7f6c]">{CURVE_BUCKETS[i]}</span>
        </div>
      ))}
    </div>
  );
}

function OrderSplit({ cards }: { cards: readonly CardDef[] }) {
  const counts = new Map<Order, number>();
  for (const c of cards) counts.set(c.order, (counts.get(c.order) ?? 0) + 1);
  const total = cards.length || 1;
  const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return <div className="h-2 rounded-full bg-white/5" />;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex h-2 overflow-hidden rounded-full bg-white/5">
        {entries.map(([o, n]) => (
          <div key={o} style={{ width: `${(n / total) * 100}%`, background: ORDER_META[o].primary }} title={`${ORDER_META[o].name}: ${n}`} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {entries.map(([o, n]) => (
          <span key={o} className="flex items-center gap-1 text-[11px] text-[#cfc3aa]">
            <OrderEmblemSvg order={o} className="h-3.5 w-3.5" />
            {ORDER_META[o].name} <span className="font-semibold text-[#f3ead8]">{n}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Groups card ids into `[def, count]` sorted by cost then name. */
function groupDeck(ids: readonly string[]): Array<[CardDef, number]> {
  const m = new Map<string, number>();
  for (const id of ids) m.set(id, (m.get(id) ?? 0) + 1);
  return [...m.entries()]
    .map(([id, n]) => [getCard(id), n] as [CardDef, number])
    .sort((a, b) => a[0].cost - b[0].cost || a[0].name.localeCompare(b[0].name));
}

function presetName(state: DraftState): string {
  const p = getSuggestedOrderPairs().find((x) => x.orders.length === state.orders.length && x.orders.every((o) => state.orders.includes(o)));
  return p?.name ?? state.orders.map((o) => ORDER_META[o].name).join(' & ');
}

function TopBar({ title, subtitle, onBack, onOpenRules, backLabel }: { title: string; subtitle?: string; onBack: () => void; onOpenRules: () => void; backLabel: string }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            soundEngine.play('uiClick');
            onBack();
          }}
          className="btn-brass rounded-full px-3 py-1.5 text-[13px] font-semibold"
        >
          ‹ {backLabel}
        </button>
        <div>
          <h1 className="font-display text-2xl leading-none font-bold tracking-wider text-gilded">{title}</h1>
          {subtitle && <p className="mt-1 font-lore text-[14px] text-[#a89d86] italic">{subtitle}</p>}
        </div>
      </div>
      <button
        type="button"
        onClick={() => {
          soundEngine.play('uiClick');
          onOpenRules();
        }}
        className="btn-brass rounded-full px-4 py-1.5 font-display text-[13px] font-semibold"
      >
        <span className="inline-flex items-center gap-1.5">
          <ScrollIcon className="h-4 w-4" />
          Field Guide
        </span>
      </button>
    </header>
  );
}

// ---------------------------------------------------------------- stage 1

function ChooseOrders({ onPick }: { onPick: (p: DraftPreset) => void }) {
  const presets = getSuggestedOrderPairs();
  return (
    <div className="flex animate-rise-in flex-col gap-5">
      <div className="panel-brass flex flex-col items-center gap-3 rounded-2xl p-5 text-center sm:flex-row sm:text-left">
        <div className="flex-1">
          <h2 className="font-display text-lg font-bold text-[#fbf3e0]">Choose your Orders</h2>
          <p className="text-[13px] text-[#b5a890]">
            Each of the {DRAFT_ROUNDS} rounds offers three pairs of cards from your Orders plus Unbound. Pick one pair per round — {DECK_SIZE} cards, always
            legal. Rounds {DRAFT_MYTHIC_ROUNDS.join(' and ')} are Mythic Convergences.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onPick(presets[Math.floor(Math.random() * presets.length)]!)}
          className="btn-ember inline-flex shrink-0 items-center gap-2 rounded-xl px-6 py-2.5 font-display font-bold tracking-wider"
        >
          <DiceIcon className="h-5 w-5" />
          Fate’s Choice (Random)
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {presets.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onPick(p)}
            className="group relative flex flex-col items-center gap-2 overflow-hidden rounded-2xl border border-[rgba(201,162,75,0.22)] p-4 text-center transition-all duration-150 hover:-translate-y-1 hover:border-amber-300/70 hover:shadow-[0_0_26px_-8px_rgba(232,201,122,0.8)]"
            style={{
              background: `linear-gradient(160deg, ${ORDER_META[p.orders[0]].primary}33, #141219 55%, ${ORDER_META[p.orders[1] ?? p.orders[0]].primary}22)`,
            }}
          >
            <div className="flex -space-x-3">
              {p.orders.map((o) => (
                <OrderEmblemSvg key={o} order={o} className="h-14 w-14 drop-shadow-lg transition-transform group-hover:scale-105" />
              ))}
            </div>
            <div className="font-display text-[15px] font-bold text-[#fbf3e0]">{p.name}</div>
            <div className="flex flex-wrap justify-center gap-1">
              {p.orders.map((o) => (
                <OrderPill key={o} order={o} size="xs" />
              ))}
            </div>
            <p className="font-lore text-[13.5px] leading-snug text-[#c9bca2] italic">{p.tagline}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- stage 2

function DeckTracker({ ids, title, compact }: { ids: readonly string[]; title: string; compact?: boolean }) {
  const defs = ids.map(getCard);
  const groups = groupDeck(ids);
  return (
    <aside className={`panel-brass flex min-h-0 flex-col rounded-2xl ${compact ? 'gap-3 p-3' : 'gap-4 p-4'}`}>
      <div className="flex items-baseline justify-between">
        <h3 className="font-display text-[13px] font-bold tracking-widest text-amber-200/90 uppercase">{title}</h3>
        <span className="font-display text-lg font-bold text-[#fbf3e0]">
          {ids.length}
          <span className="text-[13px] text-[#8a7f6c]"> / {DECK_SIZE}</span>
        </span>
      </div>
      <div>
        <div className="mb-1 text-[10px] font-semibold tracking-widest text-[#8a7f6c] uppercase">Loom Cost Curve</div>
        <CostCurve cards={defs} height={compact ? 40 : 56} />
      </div>
      <div>
        <div className="mb-1 text-[10px] font-semibold tracking-widest text-[#8a7f6c] uppercase">Order Split</div>
        <OrderSplit cards={defs} />
      </div>
      <div className={`flex min-h-0 flex-col gap-1 overflow-y-auto pr-1 ${compact ? 'flex-1' : 'max-h-[44vh]'}`}>
        {groups.length === 0 && <p className="font-lore text-[14px] text-[#8a7f6c] italic">Your picks will gather here.</p>}
        {groups.map(([def, n]) => (
          <CardView key={def.id} card={def} size="compact" countBadge={n > 1 ? `×${n}` : undefined} className="animate-fade-in" />
        ))}
      </div>
    </aside>
  );
}

function Drafting({ draft, onPick, onRestart }: { draft: DraftState; onPick: (i: 0 | 1 | 2) => void; onRestart: () => void }) {
  const [hovered, setHovered] = useState<CardDef | null>(null);
  const mythic = DRAFT_MYTHIC_ROUNDS.includes(draft.round);
  const progress = (draft.pickedCardIds.length / DECK_SIZE) * 100;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_244px]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="panel-brass flex flex-col gap-2.5 rounded-2xl px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-display text-lg font-bold text-[#fbf3e0]">
                Round {draft.round} <span className="text-[#8a7f6c]">/ {draft.totalRounds}</span>
              </span>
              {draft.orders.map((o) => (
                <OrderPill key={o} order={o} size="sm" />
              ))}
              <OrderPill order="unbound" size="sm" />
            </div>
            <button type="button" onClick={onRestart} className="text-[12px] text-[#8a7f6c] underline-offset-2 hover:text-[#f3ead8] hover:underline">
              Restart draft
            </button>
          </div>
          <div className="relative h-2.5 overflow-hidden rounded-full bg-black/50 ring-1 ring-[rgba(201,162,75,0.25)]">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${progress}%`, background: 'linear-gradient(90deg,#c9a24b,#fb923c)', boxShadow: '0 0 12px rgba(249,115,22,0.6)' }}
            />
            {DRAFT_MYTHIC_ROUNDS.map((r) => (
              <span key={r} className="absolute top-0 h-full w-0.5 bg-amber-200/70" style={{ left: `${(r / draft.totalRounds) * 100}%` }} title={`Mythic round ${r}`} />
            ))}
          </div>
          {mythic && (
            <div
              className="flex animate-pop-in items-center justify-center gap-2 rounded-lg border border-amber-200/70 py-1.5 font-display text-[14px] font-bold tracking-[0.16em] text-[#2a1a04] uppercase shadow-[0_0_28px_-4px_rgba(252,211,77,0.85)] card-mythic"
              style={{ background: 'linear-gradient(90deg,#a8822f,#fde68a 35%,#fff1c7 50%,#fde68a 65%,#a8822f)' }}
            >
              <SparkIcon className="h-3.5 w-3.5" />
              <span>
                Mythic Convergence — Round {draft.round} / {draft.totalRounds}
              </span>
              <SparkIcon className="h-3.5 w-3.5" />
            </div>
          )}
        </div>

        {draft.options && (
          <div key={draft.round} className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="draft-pedestals">
            {draft.options.map((pair, i) => (
              <div
                key={`${pair[0]}-${pair[1]}-${i}`}
                className="group relative flex min-w-0 animate-rise-in flex-col items-center gap-2 rounded-2xl border border-[rgba(201,162,75,0.25)] p-2.5 transition-all hover:border-amber-300/70 hover:shadow-[0_0_30px_-10px_rgba(232,201,122,0.9)]"
                style={{
                  animationDelay: `${i * 70}ms`,
                  background: 'radial-gradient(ellipse 80% 60% at 50% 100%, rgba(201,162,75,0.14), transparent 70%), linear-gradient(180deg,#1c1822,#121016)',
                }}
              >
                <div className="font-display text-[11px] font-bold tracking-[0.2em] text-amber-200/70 uppercase">Pedestal {['I', 'II', 'III'][i]}</div>
                <div className="flex w-full flex-1 items-stretch justify-center gap-1.5">
                  {pair.map((id, j) => {
                    const def = getCard(id);
                    return (
                      <CardView
                        key={`${id}-${j}`}
                        card={def}
                        size="draft"
                        onMouseEnter={() => setHovered(def)}
                        onMouseLeave={() => setHovered((h) => (h?.id === def.id ? null : h))}
                        onClick={() => onPick(i as 0 | 1 | 2)}
                      />
                    );
                  })}
                </div>
                <div className="h-1 w-3/4 rounded-full bg-gradient-to-r from-transparent via-amber-400/40 to-transparent" />
                <button
                  type="button"
                  onClick={() => onPick(i as 0 | 1 | 2)}
                  className="btn-ember w-full max-w-[240px] rounded-lg py-1.5 font-display text-[14px] font-bold tracking-wider"
                >
                  Choose Pair
                </button>
              </div>
            ))}
          </div>
        )}
        <p className="text-center text-[12px] text-[#8a7f6c]">Hover a card to inspect it. Click a card or “Choose Pair” to draft both.</p>
      </div>

      {/* Drafted Deck rail — the hover inspector floats over it so the layout never shifts. */}
      <div className="relative flex min-h-0 flex-col lg:sticky lg:top-4 lg:max-h-[calc(100vh-7rem)] lg:self-start" data-testid="draft-rail">
        <DeckTracker ids={draft.pickedCardIds} title="Drafted Deck" compact />
        {hovered ? (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex animate-fade-in justify-center drop-shadow-[0_12px_30px_rgba(0,0,0,0.85)]">
            <CardView card={hovered} size="inspector" maxWidth={244} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- stage 3

function Complete({
  draft,
  onStart,
  onSave,
  onRestart,
  onBeginTrial,
}: {
  onBeginTrial?: (name: string) => void;
  draft: DraftState;
  onStart: (name: string, wardenId: string) => void;
  onSave: (name: string) => void;
  onRestart: () => void;
}) {
  const [wardenId, setWardenId] = useState(WARDENS[0]!.id);
  const [name, setName] = useState(() => `${presetName(draft)} Draft`);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [inspect, setInspect] = useState<CardDef | null>(null);
  const defs = draft.pickedCardIds.map(getCard);
  const groups = groupDeck(draft.pickedCardIds);
  const units = defs.filter((d) => d.type === 'unit').length;

  useEffect(() => {
    if (savedAt === null) return;
    const t = window.setTimeout(() => setSavedAt(null), 2600);
    return () => window.clearTimeout(t);
  }, [savedAt]);

  return (
    <div className="grid animate-rise-in gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="panel-brass flex flex-col gap-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold text-gilded">Draft Complete</h2>
            <p className="text-[13px] text-[#b5a890]">
              {defs.length} cards · {units} units · {defs.length - units} spells
            </p>
          </div>
          <div className="flex gap-1">
            {draft.orders.map((o) => (
              <OrderPill key={o} order={o} size="md" />
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-1 text-[10px] font-semibold tracking-widest text-[#8a7f6c] uppercase">Loom Cost Curve</div>
            <CostCurve cards={defs} />
          </div>
          <div>
            <div className="mb-1 text-[10px] font-semibold tracking-widest text-[#8a7f6c] uppercase">Order Split</div>
            <OrderSplit cards={defs} />
          </div>
        </div>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {groups.map(([def, n]) => (
            <CardView
              key={def.id}
              card={def}
              size="compact"
              countBadge={n > 1 ? `×${n}` : undefined}
              onMouseEnter={() => setInspect(def)}
              onClick={() => setInspect(def)}
            />
          ))}
        </div>
        {inspect && (
          <div className="flex justify-center">
            <CardView card={inspect} size="inspector" />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-4">
        {onBeginTrial ? (
          <div className="panel-brass flex flex-col gap-3 rounded-2xl p-4">
            <h3 className="font-display text-[13px] font-bold tracking-widest text-amber-200/90 uppercase">Sanctum Trial</h3>
            <p className="text-[13px] leading-snug text-[#cfc3aa]">
              Take this deck up the ladder: five bouts, Boons after every win, one Ember of Second Chance.
            </p>
            <div className="flex justify-center -space-x-3">
              {['vaelen', 'sera', 'oren', 'malakor'].map((id) => (
                <WardenPortraitSvg key={id} warden={id} className="h-12 w-12 rounded-full border border-amber-200/30" />
              ))}
            </div>
            <button
              type="button"
              onClick={() => onBeginTrial(name.trim() || `${presetName(draft)} Draft`)}
              className="btn-ember mt-1 inline-flex items-center justify-center gap-2 rounded-xl px-3 py-3 font-display text-[14px] font-bold tracking-wide uppercase"
              data-testid="draft-begin-trial"
            >
              <SwordIcon className="h-4 w-4" />
              Begin the Trial with this Deck
            </button>
          </div>
        ) : (
        <div className="panel-brass flex flex-col gap-3 rounded-2xl p-4">
          <h3 className="font-display text-[13px] font-bold tracking-widest text-amber-200/90 uppercase">Choose Your Warden</h3>
          <div className="grid grid-cols-2 gap-2">
            {WARDENS.map((w) => {
              const sel = w.id === wardenId;
              const tier = TIER_META[w.tier];
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('uiClick');
                    setWardenId(w.id);
                  }}
                  aria-pressed={sel}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center transition-all ${
                    sel ? 'border-amber-300/90 bg-amber-500/10 shadow-[0_0_20px_-6px_rgba(232,201,122,0.8)]' : 'border-white/10 bg-black/25 hover:border-[rgba(201,162,75,0.5)]'
                  }`}
                >
                  <WardenPortraitSvg warden={w.id} className="h-16 w-16 rounded-lg" />
                  <span className="font-display text-[12px] leading-tight font-bold text-[#fbf3e0]">{w.name}</span>
                  <span className="rounded-full px-2 py-0.5 font-display text-[9px] font-bold tracking-wider uppercase" style={{ color: tier.color, background: tier.bg }}>
                    {tier.label}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => onStart(name.trim() || `${presetName(draft)} Draft`, wardenId)}
            className="btn-ember mt-1 inline-flex items-center justify-center gap-2 rounded-xl px-3 py-3 font-display text-[14px] font-bold tracking-wide uppercase"
          >
            <SwordIcon className="h-4 w-4" />
            Enter Battle with Drafted Deck
          </button>
        </div>
        )}

        <div className="panel-brass flex flex-col gap-2 rounded-2xl p-4">
          <h3 className="font-display text-[13px] font-bold tracking-widest text-amber-200/90 uppercase">Save to Workshop</h3>
          <div className="flex gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              className="min-w-0 flex-1 rounded-lg border border-[rgba(201,162,75,0.3)] bg-black/40 px-3 py-2 text-[14px] text-[#f3ead8] outline-none focus:border-amber-300/70"
              placeholder="Deck name"
              aria-label="Deck name"
            />
            <button
              type="button"
              onClick={() => {
                onSave(name.trim() || `${presetName(draft)} Draft`);
                setSavedAt(Date.now());
              }}
              className="btn-brass inline-flex shrink-0 items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-semibold"
            >
              <SaveIcon className="h-4 w-4" />
              Save
            </button>
          </div>
          {savedAt !== null && (
            <div className="animate-pop-in rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-[12.5px] text-emerald-100">
              ✓ Saved — find it under <b>Saved Decks</b> in the hub and the Workshop.
            </div>
          )}
          <button type="button" onClick={onRestart} className="mt-1 self-start text-[12px] text-[#8a7f6c] hover:text-[#f3ead8] hover:underline">
            Draft again
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- screen

/** Sanctum Draft — three stages: Orders → pair picks → battle / save. */
export function SanctumDraftScreen({ onStartDraftBattle, onSaveDeck, onBack, onOpenRules, onBeginTrial }: SanctumDraftScreenProps): ReactElement {
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [savedId, setSavedId] = useState(() => makeId('draft'));

  const stage = !draft ? 'orders' : draft.completed ? 'complete' : 'drafting';
  const subtitle = useMemo(() => {
    if (stage === 'orders') return `Forge a ${DECK_SIZE}-card deck in ${DRAFT_ROUNDS} rapid pair picks.`;
    if (stage === 'drafting') return `${presetName(draft!)} — take one pair each round.`;
    return onBeginTrial ? 'Your deck is forged. The Trial awaits.' : 'Your deck is forged. Choose a foe.';
  }, [stage, draft, onBeginTrial]);

  const start = (p: DraftPreset) => {
    soundEngine.resume();
    soundEngine.play('cardDraw');
    setSavedId(makeId('draft'));
    setDraft(createDraft(p.orders, (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0));
  };

  const pick = (i: 0 | 1 | 2) => {
    if (!draft || draft.completed) return;
    const next = pickDraftPair(draft, i);
    soundEngine.play(next.completed ? 'triad' : 'cardPlay');
    setDraft(next);
  };

  const restart = () => {
    soundEngine.play('uiClick');
    setDraft(null);
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1500px] flex-col gap-3 px-4 py-4 sm:px-6">
      <TopBar
        title={onBeginTrial ? 'Trial Draft' : 'Sanctum Draft'}
        subtitle={subtitle}
        onBack={stage === 'drafting' ? restart : onBack}
        backLabel={stage === 'drafting' ? 'Orders' : 'Hub'}
        onOpenRules={onOpenRules}
      />
      <div className="divider-brass" />
      {stage === 'orders' && <ChooseOrders onPick={start} />}
      {stage === 'drafting' && <Drafting draft={draft!} onPick={pick} onRestart={restart} />}
      {stage === 'complete' && (
        <Complete
          draft={draft!}
          onRestart={restart}
          onBeginTrial={
            onBeginTrial
              ? (name) => {
                  soundEngine.play('cardPlay');
                  onBeginTrial([...draft!.pickedCardIds], name);
                }
              : undefined
          }
          onSave={(name) => {
            soundEngine.play('claim');
            onSaveDeck({ id: savedId, name, cards: [...draft!.pickedCardIds], updatedAt: Date.now(), origin: 'draft' });
          }}
          onStart={(name, wardenId) => {
            soundEngine.play('cardPlay');
            onStartDraftBattle([...draft!.pickedCardIds], name, wardenId);
          }}
        />
      )}
    </div>
  );
}

export default SanctumDraftScreen;
