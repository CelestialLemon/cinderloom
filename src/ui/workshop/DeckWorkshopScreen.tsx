// Cinderloom — Deck Workshop: browse the full catalog, tune starter lists and
// craft, import, export and save custom decks.
// Sunstone Agora: a sunlit stone folio — carved marble filter pills, a warm
// cream search slab, and a Deck Ledger with terracotta/bronze cost columns.
import { useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import {
  CARDS,
  DECK_SIZE,
  MAX_DECK_ORDERS,
  ORDERS,
  STARTER_DECKS,
  cardSet,
  decodeDeckCode,
  encodeDeckCode,
  getCard,
  hasCard,
  validateDeck,
  type CardDef,
  type CardSet,
  type DialPhase,
  type Order,
} from '../../engine';
import { DialPhaseIconSvg, ORDER_META, OrderEmblemSvg } from '../../art';
import { soundEngine } from '../../audio';
import { PinIcon, SaveIcon, ScrollIcon, SwordIcon } from '../components/UiIcons';
import { CardView } from '../components/CardView';
import { OrderPill } from '../components/OrderPill';
import { makeId, type CustomDeck } from '../storage';

export interface DeckWorkshopScreenProps {
  customDecks: CustomDeck[];
  /** A starter deck id or a saved custom deck id to open on entry. */
  initialDeckId?: string;
  onSaveDeck: (deck: CustomDeck) => void;
  onDeleteDeck: (id: string) => void;
  onPlayDeck: (cards: string[], deckName: string) => void;
  onBack: () => void;
  onOpenRules: () => void;
}

interface Draft {
  /** Saved deck id this edit belongs to (null until first save). */
  id: string | null;
  name: string;
  cards: string[];
  origin: NonNullable<CustomDeck['origin']>;
}

type CostFilter = 'all' | 1 | 2 | 3 | 4 | 5;
type TypeFilter = 'all' | 'unit' | 'spell';
type PhaseFilter = 'all' | DialPhase;
type SetFilter = 'all' | CardSet;

const copyCap = (c: CardDef): number => (c.rarity === 'mythic' ? 1 : 2);
const PHASES: readonly DialPhase[] = ['dawn', 'zenith', 'eclipse'];
const PHASE_LABEL: Readonly<Record<DialPhase, string>> = { dawn: 'Dawn', zenith: 'Zenith', eclipse: 'Eclipse' };

function countMap(ids: readonly string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const id of ids) m.set(id, (m.get(id) ?? 0) + 1);
  return m;
}

function nonUnboundOrders(ids: readonly string[]): Set<Order> {
  const s = new Set<Order>();
  for (const id of ids) {
    if (!hasCard(id)) continue;
    const o = getCard(id).order;
    if (o !== 'unbound') s.add(o);
  }
  return s;
}

/** Why a card can't be added right now, or null if it can. */
function addBlocker(card: CardDef, cards: readonly string[], counts: Map<string, number>): string | null {
  if (cards.length >= DECK_SIZE) return `Deck is full (${DECK_SIZE}).`;
  if ((counts.get(card.id) ?? 0) >= copyCap(card)) return card.rarity === 'mythic' ? 'Mythics are limited to 1 copy.' : 'Limited to 2 copies.';
  if (card.order !== 'unbound') {
    const orders = nonUnboundOrders(cards);
    if (!orders.has(card.order) && orders.size >= MAX_DECK_ORDERS) return `Decks may use at most ${MAX_DECK_ORDERS} Orders besides Unbound.`;
  }
  return null;
}

function draftFromId(id: string | undefined, customDecks: readonly CustomDeck[]): Draft {
  if (id) {
    const custom = customDecks.find((d) => d.id === id);
    if (custom) return { id: custom.id, name: custom.name, cards: custom.cards.filter(hasCard), origin: custom.origin ?? 'custom' };
    const starter = STARTER_DECKS.find((d) => d.id === id);
    if (starter) return { id: null, name: `${starter.name} (Tuned)`, cards: [...starter.cards], origin: 'starter-copy' };
  }
  return { id: null, name: 'New Deck', cards: [], origin: 'custom' };
}

function sortCards(a: CardDef, b: CardDef): number {
  return a.cost - b.cost || (a.type === b.type ? 0 : a.type === 'unit' ? -1 : 1) || a.name.localeCompare(b.name);
}

// ---------------------------------------------------------------- small pieces

function FilterRow<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: ReactNode }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-12 shrink-0 text-[10px] font-semibold tracking-widest text-[#8A7F6C] uppercase">{label}</span>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          data-active={value === o.value}
          onClick={() => onChange(o.value)}
          className="pill-toggle flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function MiniCurve({ cards }: { cards: readonly CardDef[] }) {
  const buckets = [0, 0, 0, 0, 0, 0];
  for (const c of cards) buckets[Math.min(Math.max(c.cost, 1), 6) - 1]! += 1;
  const max = Math.max(4, ...buckets);
  return (
    <div className="flex h-16 items-end gap-1">
      {buckets.map((n, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-0.5">
          <span className="text-[9px] text-[#735844]">{n || ''}</span>
          <div
            className="w-full rounded-t-sm transition-all duration-300"
            style={{ height: Math.max(2, (n / max) * 40), background: n ? 'linear-gradient(180deg,#D66A43,#C0532E)' : 'rgba(205,189,158,0.4)' }}
          />
          <span className="font-display text-[9px] text-[#8A7F6C]">{i === 5 ? '6+' : i + 1}</span>
        </div>
      ))}
    </div>
  );
}

function CodeModal({
  code,
  onImport,
  onClose,
}: {
  code: string | null;
  onImport: (cards: string[]) => void;
  onClose: () => void;
}) {
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-[#3B2A1E]/35 p-4 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true">
      <div className="agora-panel flex w-full max-w-lg animate-pop-in flex-col gap-4 rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-gilded">Deck Code</h2>
          <button type="button" onClick={onClose} className="agora-btn-marble rounded-full px-3 py-1 text-sm" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[11px] font-semibold tracking-widest text-[#8A7F6C] uppercase">Export</span>
          {code ? (
            <div className="flex gap-2">
              <input readOnly value={code} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-lg border border-[#D4C6AC] bg-[#FAF6EC] px-3 py-2 font-mono text-[12px] text-[#3B2A1E]" />
              <button
                type="button"
                className="agora-btn-bronze shrink-0 rounded-lg px-3 text-[12px] font-semibold"
                onClick={() => {
                  try {
                    void navigator.clipboard?.writeText(code).then(() => setCopied(true));
                  } catch {
                    /* clipboard unavailable */
                  }
                }}
              >
                {copied ? '✓ Copied' : 'Copy'}
              </button>
            </div>
          ) : (
            <p className="text-[12.5px] text-[#8A7F6C]">Add some cards to generate a code.</p>
          )}
        </div>
        <div className="divider-brass" />
        <div className="flex flex-col gap-2">
          <span className="text-[11px] font-semibold tracking-widest text-[#8A7F6C] uppercase">Import</span>
          <textarea
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setError(null);
            }}
            rows={3}
            placeholder="Paste a CL1-… code"
            className="rounded-lg border border-[#D4C6AC] bg-[#FAF6EC] px-3 py-2 font-mono text-[12px] text-[#3B2A1E] outline-none focus:border-[#B88A44]"
          />
          {error && <p className="text-[12px] text-[#9A2B1E]">{error}</p>}
          <button
            type="button"
            className="agora-btn-terracotta self-end rounded-lg px-5 py-2 text-[13px] font-bold"
            disabled={!input.trim()}
            onClick={() => {
              const r = decodeDeckCode(input);
              if (!r.ok) {
                setError(r.error);
                return;
              }
              onImport(r.cardIds);
            }}
          >
            Import Deck
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- screen

/** Deck Workshop — full catalog browser and deck editor. */
export function DeckWorkshopScreen({
  customDecks,
  initialDeckId,
  onSaveDeck,
  onDeleteDeck,
  onPlayDeck,
  onBack,
  onOpenRules,
}: DeckWorkshopScreenProps): ReactElement {
  const [deck, setDeck] = useState<Draft>(() => draftFromId(initialDeckId, customDecks));
  const [dirty, setDirty] = useState(false);
  const [orderF, setOrderF] = useState<'all' | Order>('all');
  const [typeF, setTypeF] = useState<TypeFilter>('all');
  const [costF, setCostF] = useState<CostFilter>('all');
  const [phaseF, setPhaseF] = useState<PhaseFilter>('all');
  const [setF, setSetF] = useState<SetFilter>('all');
  const [search, setSearch] = useState('');
  const [hovered, setHovered] = useState<CardDef | null>(null);
  const [pinned, setPinned] = useState<CardDef | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 2200);
    return () => window.clearTimeout(t);
  }, [notice]);

  const counts = useMemo(() => countMap(deck.cards), [deck.cards]);
  const validation = useMemo(() => validateDeck(deck.cards), [deck.cards]);
  const deckDefs = useMemo(() => deck.cards.filter(hasCard).map(getCard), [deck.cards]);
  const rows = useMemo(
    () =>
      [...counts.entries()]
        .filter(([id]) => hasCard(id))
        .map(([id, n]) => [getCard(id), n] as [CardDef, number])
        .sort((a, b) => sortCards(a[0], b[0])),
    [counts],
  );

  const library = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CARDS.filter((c) => {
      if (orderF !== 'all' && c.order !== orderF) return false;
      if (typeF !== 'all' && c.type !== typeF) return false;
      if (costF !== 'all' && (costF === 5 ? c.cost < 5 : c.cost !== costF)) return false;
      if (phaseF !== 'all' && c.phaseTag !== phaseF) return false;
      if (setF !== 'all' && cardSet(c) !== setF) return false;
      if (q && !`${c.name} ${c.abilityText} ${c.kindleText} ${(c.keywords ?? []).join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [orderF, typeF, costF, phaseF, setF, search]);

  const setCards = (cards: string[]) => {
    setDeck((d) => ({ ...d, cards }));
    setDirty(true);
  };

  const add = (card: CardDef) => {
    const blocker = addBlocker(card, deck.cards, counts);
    if (blocker) {
      setNotice(blocker);
      return;
    }
    soundEngine.play('cardDraw');
    setCards([...deck.cards, card.id]);
  };

  const remove = (card: CardDef) => {
    const i = deck.cards.lastIndexOf(card.id);
    if (i < 0) return;
    soundEngine.play('uiClick');
    const next = [...deck.cards];
    next.splice(i, 1);
    setCards(next);
  };

  const switchTo = (value: string) => {
    if (dirty && deck.cards.length > 0 && typeof window !== 'undefined' && !window.confirm('Discard unsaved changes to this deck?')) return;
    soundEngine.play('uiClick');
    if (value === '__new') setDeck(draftFromId(undefined, customDecks));
    else setDeck(draftFromId(value, customDecks));
    setDirty(false);
  };

  const save = () => {
    const id = deck.id ?? makeId('deck');
    onSaveDeck({ id, name: deck.name.trim() || 'Untitled Deck', cards: [...deck.cards], updatedAt: Date.now(), origin: deck.origin });
    setDeck((d) => ({ ...d, id, name: d.name.trim() || 'Untitled Deck' }));
    setDirty(false);
    soundEngine.play('claim');
    setToast('Deck saved.');
  };

  const del = () => {
    if (!deck.id) return;
    if (typeof window !== 'undefined' && !window.confirm(`Delete “${deck.name}”? This cannot be undone.`)) return;
    onDeleteDeck(deck.id);
    setDeck(draftFromId(undefined, customDecks));
    setDirty(false);
    setToast('Deck deleted.');
  };

  const exportCode = useMemo(() => {
    try {
      return deck.cards.length > 0 ? encodeDeckCode(deck.cards.filter(hasCard)) : null;
    } catch {
      return null;
    }
  }, [deck.cards]);

  const units = deckDefs.filter((d) => d.type === 'unit').length;
  const phaseCounts = PHASES.map((p) => deckDefs.filter((d) => d.phaseTag === p).length);
  const inspectorCard = pinned ?? hovered;
  const deckOrders = [...nonUnboundOrders(deck.cards)];
  const currentSelectValue = deck.id && customDecks.some((d) => d.id === deck.id) ? deck.id : '';

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1600px] flex-col gap-3 px-4 py-4 sm:px-6 lg:h-screen lg:min-h-0 lg:overflow-hidden">
      {/* Top bar */}
      <header className="agora-panel flex shrink-0 flex-wrap items-center gap-3 rounded-2xl px-4 py-2.5">
        <button
          type="button"
          onClick={() => {
            soundEngine.play('uiClick');
            onBack();
          }}
          className="agora-btn-marble rounded-full px-3 py-1.5 text-[13px]"
        >
          ‹ Hub
        </button>
        <h1 className="font-display text-xl font-bold tracking-wider text-gilded">Deck Workshop</h1>
        <select
          value={currentSelectValue}
          onChange={(e) => switchTo(e.target.value)}
          className="max-w-[220px] rounded-lg border border-[#D4C6AC] bg-[#FAF6EC] px-2.5 py-1.5 text-[13px] text-[#3B2A1E] outline-none focus:border-[#B88A44]"
          aria-label="Switch deck"
        >
          <option value="" disabled>
            {deck.id ? 'Switch deck…' : 'Unsaved deck — switch…'}
          </option>
          <option value="__new">＋ New Empty Deck</option>
          <optgroup label="Copy a Starter Deck">
            {STARTER_DECKS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </optgroup>
          {customDecks.length > 0 && (
            <optgroup label="Saved Decks">
              {customDecks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <input
          value={deck.name}
          onChange={(e) => {
            setDeck((d) => ({ ...d, name: e.target.value }));
            setDirty(true);
          }}
          maxLength={40}
          aria-label="Deck name"
          className="min-w-[140px] flex-1 rounded-lg border border-[#D4C6AC] bg-[#FAF6EC] px-3 py-1.5 font-sans text-[14px] font-semibold text-[#3B2A1E] normal-case outline-none placeholder:text-[#8A7F6C] focus:border-[#B88A44]"
          placeholder="Deck name"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setCodeOpen(true)} className="agora-btn-marble rounded-lg px-3 py-1.5 text-[12.5px] font-semibold">
            ⇅ Import / Export
          </button>
          {deck.id && (
            <button type="button" onClick={del} className="agora-btn-marble rounded-lg px-3 py-1.5 text-[12.5px] font-semibold text-[#9A2B1E]">
              Delete
            </button>
          )}
          <button type="button" onClick={save} className="agora-btn-bronze inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold">
            <SaveIcon className="h-4 w-4" />
            Save Deck{dirty ? ' •' : ''}
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.resume();
              soundEngine.play('cardPlay');
              onPlayDeck([...deck.cards], deck.name.trim() || 'Untitled Deck');
            }}
            disabled={!validation.valid}
            className="agora-btn-terracotta inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-[13px] font-bold tracking-wider"
            title={validation.valid ? 'Battle with this deck' : validation.errors[0]}
          >
            <SwordIcon className="h-4 w-4" />
            Play This Deck
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.play('uiClick');
              onOpenRules();
            }}
            className="agora-btn-marble rounded-full px-3 py-1.5 text-[12.5px] font-semibold"
            aria-label="Field Guide"
            title="Field Guide"
          >
            <ScrollIcon className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[minmax(0,1fr)]">
        {/* Library */}
        <section className="flex min-h-0 min-w-0 flex-col gap-3">
          <div className="agora-panel flex shrink-0 flex-col gap-2 rounded-2xl p-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search names, abilities, keywords…"
                aria-label="Search cards"
                className="min-w-[200px] flex-1 rounded-lg border border-[#D4C6AC] bg-[#FAF6EC] px-3 py-1.5 text-[13px] text-[#3B2A1E] outline-none placeholder:text-[#8A7F6C] focus:border-[#B88A44]"
              />
              <span className="text-[12px] text-[#8A7F6C]">
                {library.length} / {CARDS.length} cards
              </span>
            </div>
            <FilterRow<'all' | Order>
              label="Order"
              value={orderF}
              onChange={setOrderF}
              options={[
                { value: 'all', label: 'All' },
                ...ORDERS.map((o) => ({
                  value: o,
                  label: (
                    <>
                      <OrderEmblemSvg order={o} className="h-3.5 w-3.5" />
                      {ORDER_META[o].name}
                    </>
                  ),
                })),
              ]}
            />
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <FilterRow<TypeFilter>
                label="Type"
                value={typeF}
                onChange={setTypeF}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'unit', label: 'Unit' },
                  { value: 'spell', label: 'Spell' },
                ]}
              />
              <FilterRow<CostFilter>
                label="Cost"
                value={costF}
                onChange={setCostF}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 1, label: '1' },
                  { value: 2, label: '2' },
                  { value: 3, label: '3' },
                  { value: 4, label: '4' },
                  { value: 5, label: '5+' },
                ]}
              />
              <FilterRow<PhaseFilter>
                label="Phase"
                value={phaseF}
                onChange={setPhaseF}
                options={[
                  { value: 'all', label: 'All' },
                  ...PHASES.map((p) => ({
                    value: p,
                    label: (
                      <>
                        <DialPhaseIconSvg phase={p} className="h-3.5 w-3.5" />
                        {PHASE_LABEL[p]}
                      </>
                    ),
                  })),
                ]}
              />
              <FilterRow<SetFilter>
                label="Set"
                value={setF}
                onChange={setSetF}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'core', label: 'Core' },
                  {
                    value: 'eclipse',
                    label: (
                      <span className="flex items-center gap-1" title="Embers of the Long Eclipse" data-testid="set-filter-eclipse">
                        <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden>
                          <circle cx="6" cy="6" r="5" fill="#f59e0b" />
                          <circle cx="7.4" cy="5" r="4.2" fill="#1e1530" stroke="#c4b5fd" strokeWidth="0.8" />
                        </svg>
                        Embers
                      </span>
                    ),
                  },
                ]}
              />
            </div>
          </div>

          {notice && (
            <div className="shrink-0 animate-pop-in rounded-lg border border-[#9A2B1E]/40 bg-[#9A2B1E]/10 px-3 py-1.5 text-[12.5px] text-[#9A2B1E]">{notice}</div>
          )}

          <div className="flex min-h-0 flex-1 flex-col gap-3 lg:overflow-y-auto lg:px-1 lg:pt-1 lg:pb-3">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(184px,1fr))] justify-items-center gap-3">
            {library.length === 0 && <p className="col-span-full py-10 font-lore text-[16px] text-[#8A7F6C] italic">No cards match these filters.</p>}
            {library.map((c) => {
              const n = counts.get(c.id) ?? 0;
              const cap = copyCap(c);
              const blocker = addBlocker(c, deck.cards, counts);
              return (
                <div key={c.id} className="group relative">
                  <CardView
                    card={c}
                    size="library"
                    countBadge={`${n}/${cap}`}
                    selected={pinned?.id === c.id}
                    disabled={!!blocker && n === 0}
                    onClick={() => add(c)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      remove(c);
                    }}
                    onMouseEnter={() => setHovered(c)}
                    onMouseLeave={() => setHovered((h) => (h?.id === c.id ? null : h))}
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-[-6px] z-30 flex justify-center gap-1.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => remove(c)}
                      disabled={n === 0}
                      className="agora-btn-marble pointer-events-auto h-7 w-7 rounded-full text-[15px] leading-none font-bold"
                      aria-label={`Remove ${c.name}`}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      onClick={() => setPinned((p) => (p?.id === c.id ? null : c))}
                      className="agora-btn-marble pointer-events-auto h-7 rounded-full px-2 text-[11px] font-semibold"
                      aria-label={`Pin ${c.name} in inspector`}
                    >
                      {pinned?.id === c.id ? 'Unpin' : 'Pin'}
                    </button>
                    <button
                      type="button"
                      onClick={() => add(c)}
                      disabled={!!blocker}
                      title={blocker ?? undefined}
                      className="agora-btn-marble pointer-events-auto h-7 w-7 rounded-full text-[15px] leading-none font-bold"
                      aria-label={`Add ${c.name}`}
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-center text-[11.5px] text-[#8A7F6C]">Left-click to add · right-click to remove · hover for the inspector · Pin to keep it open.</p>
          </div>
        </section>

        {/* Right rail */}
        <aside className="flex min-h-0 flex-col gap-3" data-testid="workshop-rail">
          {inspectorCard && (
            <div className="relative flex max-h-[46%] shrink-0 animate-fade-in justify-center overflow-y-auto rounded-2xl">
              <CardView card={inspectorCard} size="inspector" />
              {pinned && (
                <button
                  type="button"
                  onClick={() => setPinned(null)}
                  className="agora-btn-marble absolute top-2 right-2 z-10 rounded-full px-2 py-0.5 text-[11px]"
                  aria-label="Unpin inspector"
                >
                  <span className="inline-flex items-center gap-1">
                    <PinIcon className="h-3 w-3" />✕
                  </span>
                </button>
              )}
            </div>
          )}

          <div className="agora-panel flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl">
            <div className="flex shrink-0 flex-col gap-3 px-4 pt-4 pb-3">
            <div className="flex items-baseline justify-between">
              <h2 className="truncate font-display text-[14px] font-bold text-[#3B2A1E]" title={deck.name}>
                {deck.name || 'Untitled Deck'}
              </h2>
              <span className={`font-display text-xl font-bold ${deck.cards.length === DECK_SIZE ? 'text-[#4F5D28]' : 'text-[#3B2A1E]'}`}>
                {deck.cards.length}
                <span className="text-[13px] text-[#8A7F6C]"> / {DECK_SIZE}</span>
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(205,189,158,0.5)', boxShadow: 'inset 0 1px 2px rgba(59,42,30,0.2)' }}>
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, (deck.cards.length / DECK_SIZE) * 100)}%`,
                  background: deck.cards.length === DECK_SIZE ? 'linear-gradient(90deg,#8BA052,#6B7A3A)' : 'linear-gradient(90deg,#C2913A,#C0532E)',
                }}
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {deckOrders.length === 0 ? (
                <span className="text-[11.5px] text-[#8A7F6C]">Up to {MAX_DECK_ORDERS} Orders + Unbound</span>
              ) : (
                deckOrders.map((o) => <OrderPill key={o} order={o} size="xs" />)
              )}
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <MiniCurve cards={deckDefs} />
              <div className="flex flex-col justify-center gap-1 text-[11.5px] text-[#735844]">
                <span>
                  Units <b className="text-[#3B2A1E]">{units}</b>
                </span>
                <span>
                  Spells <b className="text-[#3B2A1E]">{deckDefs.length - units}</b>
                </span>
                {PHASES.map((p, i) => (
                  <span key={p} className="flex items-center gap-1">
                    <DialPhaseIconSvg phase={p} className="h-3 w-3 text-[#C2913A]" />
                    {PHASE_LABEL[p]} <b className="text-[#3B2A1E]">{phaseCounts[i]}</b>
                  </span>
                ))}
              </div>
            </div>

            <div
              className={`rounded-lg border px-3 py-2 text-[12px] ${
                validation.valid ? 'border-[#6B7A3A]/50 bg-[#EAF0D8] text-[#4A5624]' : 'border-[#C2913A]/40 bg-[#F7E09E]/25 text-[#7E5A26]'
              }`}
            >
              {validation.valid ? (
                <span>✓ Deck is legal and ready for battle.</span>
              ) : (
                <ul className="flex list-none flex-col gap-0.5">
                  {validation.errors.slice(0, 4).map((e) => (
                    <li key={e}>• {e}</li>
                  ))}
                </ul>
              )}
            </div>

            </div>

            <div className="flex min-h-[96px] flex-1 flex-col gap-1 overflow-y-auto px-4 pb-2" data-testid="workshop-deck-list">
              {rows.length === 0 && <p className="py-4 text-center font-lore text-[14px] text-[#8A7F6C] italic">Click cards in the library to add them.</p>}
              {rows.map(([c, n]) => (
                <div key={c.id} className="flex items-center gap-1">
                  <CardView
                    card={c}
                    size="compact"
                    countBadge={`×${n}`}
                    className="min-w-0 flex-1"
                    onMouseEnter={() => setHovered(c)}
                    onMouseLeave={() => setHovered((h) => (h?.id === c.id ? null : h))}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      remove(c);
                    }}
                    onClick={() => setPinned((p) => (p?.id === c.id ? null : c))}
                  />
                  <button
                    type="button"
                    onClick={() => remove(c)}
                    className="agora-btn-marble h-7 w-7 shrink-0 rounded-md text-[14px] leading-none font-bold"
                    aria-label={`Remove ${c.name}`}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => add(c)}
                    disabled={!!addBlocker(c, deck.cards, counts)}
                    className="agora-btn-marble h-7 w-7 shrink-0 rounded-md text-[14px] leading-none font-bold"
                    aria-label={`Add ${c.name}`}
                  >
                    +
                  </button>
                </div>
              ))}
            </div>
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[rgba(169,123,58,0.25)] bg-[#F2EADA]/60 px-4 py-2" data-testid="workshop-rail-footer">
              <span className="text-[11px] text-[#8A7F6C]">
                {rows.length} unique · {deck.cards.length} / {DECK_SIZE}
              </span>
              <button
                type="button"
                disabled={deck.cards.length === 0}
                onClick={() => {
                  if (typeof window === 'undefined' || window.confirm('Remove every card from this deck?')) setCards([]);
                }}
                className="rounded-md px-2 py-0.5 text-[11.5px] font-semibold text-[#735844] enabled:hover:bg-[#C0532E]/10 enabled:hover:text-[#C0532E] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Clear deck
              </button>
            </div>
          </div>
        </aside>
      </div>

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 animate-pop-in rounded-full border border-[#6B7A3A]/50 bg-[#EAF0D8] px-5 py-2 text-[13px] text-[#4A5624] shadow-xl">
          ✓ {toast}
        </div>
      )}

      {codeOpen && (
        <CodeModal
          code={exportCode}
          onClose={() => setCodeOpen(false)}
          onImport={(cards) => {
            setCards(cards);
            setDeck((d) => ({ ...d, id: null, name: 'Imported Deck', cards, origin: 'custom' }));
            setCodeOpen(false);
            soundEngine.play('cardDraw');
            setToast(`Imported ${cards.length} cards.`);
          }}
        />
      )}
    </div>
  );
}

export default DeckWorkshopScreen;