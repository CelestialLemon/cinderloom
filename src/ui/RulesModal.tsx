// Cinderloom — Field Guide: an illustrated, tabbed rules reference.
// Sunstone Agora: a carved Parian-marble temple folio over a warm translucent
// backdrop, with a Greek-key header band and sunlit umber typography.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import {
  DECK_SIZE,
  HAND_CAP,
  MAX_LOOM_CAP,
  OPENING_HAND,
  RADIANCE_TO_WIN,
  CARD_SET_NAMES,
  RULES_GLOSSARY,
  SHRINE_NAMES,
  SHRINES,
  type DialPhase,
  type Keyword,
  type ShrineId,
} from '../engine';
import {
  DialPhaseIconSvg,
  KEYWORD_LABELS,
  KeywordIconSvg,
  LoomIconSvg,
  ORDER_META,
  OrderEmblemSvg,
  PHASE_COLOR,
  RadianceIconSvg,
  SHRINE_COLORS,
  ShrineCrestSvg,
} from '../art';
import { soundEngine } from '../audio';
import { FlameIcon } from './components/UiIcons';

export interface RulesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type TabId = 'objective' | 'loom' | 'sundial' | 'combat';

const TABS: ReadonlyArray<{ id: TabId; label: string; icon: ReactNode }> = [
  { id: 'objective', label: 'Objective & Shrines', icon: <RadianceIconSvg className="h-4 w-4 text-[#C2913A]" /> },
  { id: 'loom', label: 'Loom & Kindling', icon: <LoomIconSvg className="h-4 w-4 text-[#2E6E9E]" /> },
  { id: 'sundial', label: 'The Sundial', icon: <DialPhaseIconSvg phase="zenith" className="h-4 w-4 text-[#C2913A]" /> },
  { id: 'combat', label: 'Combat & Keywords', icon: <KeywordIconSvg keyword="quickblade" className="h-4 w-4 text-[#C0532E]" /> },
];

const SHRINE_BLESSINGS: Readonly<Record<ShrineId, { name: string; text: string }>> = {
  verdant: { name: 'Verdant Mend', text: 'Heal 1 Vitality on each of your units at the Verdant Cairn.' },
  crown: { name: 'Crown Surge', text: 'Gain +1 bonus Loom at the start of your next turn.' },
  cinder: {
    name: 'Cinder Scorch',
    text: 'Deal 1 damage to an enemy at the Crown Spire (Vanguard first), or at the Cinder Vault if the Crown is empty.',
  },
};

const PHASES: ReadonlyArray<{ phase: DialPhase; name: string; color: string; text: string }> = [
  {
    phase: 'dawn',
    name: 'Dawn',
    color: PHASE_COLOR.dawn,
    text: 'At the end of your turn, each of your Sanctum units gains +1 max Vitality and heals 1. A patient phase for building your back line.',
  },
  {
    phase: 'zenith',
    name: 'Zenith',
    color: PHASE_COLOR.zenith,
    text: 'The active player’s Strikes deal +1 damage. The sun is high — push your Vanguards forward.',
  },
  {
    phase: 'eclipse',
    name: 'Eclipse',
    color: PHASE_COLOR.eclipse,
    text: 'Spells cost 1 less Loom (minimum 1), and every Claim grants +1 extra Radiance. The phase to cash in.',
  },
];

const KEYWORDS: readonly Keyword[] = ['swift', 'volley', 'armor', 'aegis', 'quickblade', 'stalwart'];
/** Mechanics introduced by the Embers of the Long Eclipse expansion. */
const EXPANSION_KEYWORDS: readonly Keyword[] = ['tether', 'resonance'];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-display text-sm font-bold tracking-widest text-[#A97B3A] uppercase">{title}</h3>
      {children}
    </section>
  );
}

function P({ children }: { children: ReactNode }) {
  return <p className="text-[13.5px] leading-relaxed text-[#3B2A1E]">{children}</p>;
}

function B({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-[#7E5A26]">{children}</strong>;
}

function ObjectiveTab() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-4 rounded-xl border border-[#C2913A]/40 bg-gradient-to-r from-[#F7E09E]/40 via-[#F7E09E]/15 to-transparent p-4">
        <RadianceIconSvg className="h-12 w-12 shrink-0 text-[#C2913A] drop-shadow-[0_0_10px_rgba(194,145,58,0.5)]" />
        <div>
          <div className="font-display text-xl font-bold text-gilded">First to {RADIANCE_TO_WIN} Radiance wins.</div>
          <P>
            Radiance is earned by <B>holding Shrines</B> at the end of your turn and by <B>Claiming</B> undefended Shrines with your
            Vanguards. The instant a player reaches {RADIANCE_TO_WIN}, the match ends.
          </P>
        </div>
      </div>

      <Section title="The Three Shrines">
        <P>
          The battlefield is three Shrines, left to right. Each side has two slots per Shrine: a <B>Vanguard</B> in front and a{' '}
          <B>Sanctum</B> behind. At the end of your turn, you <B>control</B> every Shrine where your total unit Power is strictly greater
          than your rival’s. Each controlled Shrine grants <B>+1 Radiance</B> and its Blessing.
        </P>
        <div className="grid gap-3 sm:grid-cols-3">
          {SHRINES.map((s) => (
            <div
              key={s}
              className="flex flex-col items-center gap-2 rounded-xl border p-3 text-center"
              style={{ borderColor: `${SHRINE_COLORS[s].primary}55`, background: `linear-gradient(180deg, #FBF8F1, ${SHRINE_COLORS[s].accent}55)` }}
            >
              <ShrineCrestSvg shrine={s} className="h-16 w-16" />
              <div className="font-display text-sm font-bold" style={{ color: SHRINE_COLORS[s].deep }}>
                {SHRINE_NAMES[s]}
              </div>
              <div className="font-display text-[11px] font-semibold tracking-wider text-[#3B2A1E] uppercase">{SHRINE_BLESSINGS[s].name}</div>
              <p className="text-[12px] leading-snug text-[#735844]">{SHRINE_BLESSINGS[s].text}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Triad Convergence">
        <div className="flex items-start gap-3 rounded-lg border border-[#C2913A]/35 bg-[#F3EBDC] p-3">
          <div className="flex -space-x-2">
            {SHRINES.map((s) => (
              <ShrineCrestSvg key={s} shrine={s} className="h-8 w-8" />
            ))}
          </div>
          <P>
            Control <B>all three Shrines</B> at the end of your turn to trigger a Triad Convergence: <B>+1 bonus Radiance</B> on top of the
            three you already earn.
          </P>
        </div>
      </Section>

      <Section title="Setup & Fatigue">
        <P>
          Decks are exactly <B>{DECK_SIZE} cards</B> from up to two Orders plus Unbound (max 2 copies of a card, 1 of a Mythic).{' '}
          {OPENING_HAND[0] === OPENING_HAND[1]
            ? `Both players open with ${OPENING_HAND[0]} cards, and the first player skips their first draw.`
            : `The first player opens with ${OPENING_HAND[0]} cards and skips their first draw; the second opens with ${OPENING_HAND[1]}.`}{' '}
          Your hand
          holds at most {HAND_CAP} cards — extra draws burn. Drawing from an empty deck is <B>Fatigue</B>: your rival gains 1 Radiance.
        </P>
      </Section>
    </div>
  );
}

function LoomTab() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-4 rounded-xl border border-[#2E6E9E]/35 bg-gradient-to-r from-[#2E6E9E]/12 via-[#2E6E9E]/5 to-transparent p-4">
        <LoomIconSvg className="h-12 w-12 shrink-0 text-[#2E6E9E] drop-shadow-[0_0_10px_rgba(46,110,158,0.4)]" />
        <div>
          <div className="font-display text-xl font-bold text-[#2E6E9E]">Every card is two cards.</div>
          <P>
            Each card in hand can be <B>played</B> for its Loom cost — or <B>Kindled</B> into the Loom to grow your resources.
          </P>
        </div>
      </div>

      <Section title="Kindling (once per turn)">
        <ul className="grid gap-2 sm:grid-cols-3">
          {[
            { icon: <LoomIconSvg className="h-6 w-6 text-[#2E6E9E]" />, title: '+1 Loom', text: `Your maximum Loom grows by 1 (up to ${MAX_LOOM_CAP}) and you gain 1 Loom to spend right now.` },
            {
              icon: <OrderEmblemSvg order="gildspire" className="h-6 w-6" />,
              title: '+1 Attunement',
              text: 'Kindling an Order card adds 1 Attunement to that Order — unlocking powerful cards that require it.',
            },
            { icon: <FlameIcon className="h-6 w-6 text-[#C0532E]" />, title: 'Kindle Echo', text: 'The card’s Kindle Echo — the ember strip on every card — resolves immediately.' },
          ].map((x) => (
            <li key={x.title} className="flex flex-col gap-1.5 rounded-lg border border-[#D9CCB3] bg-[#F3EBDC] p-3">
              <div className="flex items-center gap-2">
                {x.icon}
                <span className="font-display text-sm font-bold text-[#3B2A1E]">{x.title}</span>
              </div>
              <p className="text-[12.5px] leading-snug text-[#735844]">{x.text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Spending Loom">
        <P>
          At the start of each turn your Loom refills to your maximum, plus any bonus Surge (from the Crown Spire’s blessing or card
          effects). Unspent Loom does not carry over. The azure medallion on a card shows its cost — it glows brighter when the cost is
          currently reduced.
        </P>
      </Section>

      <Section title="Attunement">
        <P>
          The pips beneath a card’s cost are its <B>Attunement</B> requirement: you must have Kindled that many cards of its Order this game.
          Unbound cards count your Attunement across all Orders combined. Pips turn crimson when the requirement is not yet met.
        </P>
        <div className="flex flex-wrap gap-2">
          {(['pyrebound', 'tideglass', 'thornward', 'gildspire', 'unbound'] as const).map((o) => (
            <div key={o} className="flex items-center gap-2 rounded-full border border-[#D9CCB3] bg-[#F3EBDC] py-1 pr-3 pl-1">
              <OrderEmblemSvg order={o} className="h-6 w-6" />
              <div className="leading-tight">
                <div className="font-display text-[12px] font-bold" style={{ color: ORDER_META[o].accent }}>
                  {ORDER_META[o].name}
                </div>
                <div className="font-lore text-[11px] text-[#735844] italic">{ORDER_META[o].tagline}</div>
              </div>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

function SundialTab() {
  return (
    <div className="flex flex-col gap-6">
      <P>
        The great <B>Sundial</B> turns forward one phase at the start of each new round (Dawn → Zenith → Eclipse → Dawn …). Every player
        shares the same phase, so timing your pushes is everything.
      </P>
      <div className="grid gap-3 sm:grid-cols-3">
        {PHASES.map((p, i) => (
          <div key={p.phase} className="relative flex flex-col items-center gap-2 rounded-xl border border-[#D9CCB3] bg-[#F3EBDC] p-4 text-center">
            <DialPhaseIconSvg phase={p.phase} className="h-12 w-12" />
            <div className="font-display text-lg font-bold" style={{ color: p.color }}>
              {p.name}
            </div>
            <p className="text-[12.5px] leading-snug text-[#735844]">{p.text}</p>
            {i < PHASES.length - 1 && <span className="absolute top-1/2 -right-3 hidden text-[#C2913A]/80 sm:block">➜</span>}
          </div>
        ))}
      </div>
      <Section title="Manipulating the Dial">
        <P>
          Some cards turn the Dial themselves — through Deploy effects, Spells or Kindle Echoes. Each turn fires every <B>On Dial Turn</B>{' '}
          ability on the board. Cards with a phase tag (the small sun or moon on the type line) are built to shine in that phase.
        </P>
        <P>
          <span className="text-[#735844]">{RULES_GLOSSARY['On Dial Turn']}</span>
        </P>
      </Section>
    </div>
  );
}

function CombatTab() {
  const actions: ReadonlyArray<{ name: string; who: string; text: string }> = [
    { name: 'Strike', who: 'Vanguard', text: 'Fight the enemy Vanguard at this Shrine (or its Sanctum if the Vanguard slot is empty). Both deal damage equal to their Power.' },
    { name: 'Volley', who: 'Volley units', text: RULES_GLOSSARY.Volley ?? '' },
    { name: 'Claim', who: 'Vanguard', text: 'If no enemy Vanguard holds this Shrine, gain 1 Radiance (2 during Eclipse).' },
    { name: 'Channel', who: 'Sanctum', text: RULES_GLOSSARY.Channel ?? '' },
    { name: 'March', who: 'Any unit', text: 'Swap between Vanguard and Sanctum at the same Shrine, or move to an empty slot at an adjacent Shrine.' },
    { name: 'Freeze', who: 'Effect', text: RULES_GLOSSARY.Freeze ?? '' },
  ];
  return (
    <div className="flex flex-col gap-4">
      <Section title="Vanguard & Sanctum">
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-[#C0532E]/35 bg-[#C0532E]/10 px-3 py-2">
            <div className="font-display text-sm font-bold text-[#C0532E]">Vanguard — the front line</div>
            <p className="mt-1 text-[12.5px] leading-snug text-[#735844]">Strikes and Claims. Shields your Sanctum: enemies must go through it first.</p>
          </div>
          <div className="rounded-lg border border-[#2E6E9E]/35 bg-[#2E6E9E]/10 px-3 py-2">
            <div className="font-display text-sm font-bold text-[#2E6E9E]">Sanctum — the back line</div>
            <p className="mt-1 text-[12.5px] leading-snug text-[#735844]">Channels to empower its Vanguard and grows during Dawn. Still adds its Power to Shrine control.</p>
          </div>
        </div>
        <P>
          Each unit may take <B>one action</B> per turn, and units are not ready on the turn they are deployed (unless Swift).
        </P>
      </Section>
      <Section title="Actions">
        <div className="grid gap-2 sm:grid-cols-2">
          {actions.map((a) => (
            <div key={a.name} className="rounded-lg border border-[#D9CCB3] bg-[#F3EBDC] px-2.5 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-display text-sm font-bold text-[#3B2A1E]">{a.name}</span>
                <span className="text-[10px] tracking-wider text-[#8A7F6C] uppercase">{a.who}</span>
              </div>
              <p className="mt-0.5 text-[12px] leading-snug text-[#735844]">{a.text}</p>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Keywords">
        <div className="grid gap-2 sm:grid-cols-2">
          {KEYWORDS.map((k) => (
            <div key={k} className="flex items-start gap-2 rounded-lg border border-[#D9CCB3] bg-[#F3EBDC] px-2.5 py-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#C2913A]/50 bg-[#F7E09E]/40">
                <KeywordIconSvg keyword={k} className="h-4 w-4 text-[#A97B3A]" />
              </span>
              <div>
                <div className="font-display text-sm font-bold text-[#3B2A1E]">{KEYWORD_LABELS[k]}</div>
                <p className="text-[12px] leading-snug text-[#735844]">{RULES_GLOSSARY[KEYWORD_LABELS[k]]}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>
      <Section title={`${CARD_SET_NAMES.eclipse} (expansion)`}>
        <P>
          The 18 expansion cards carry a small eclipsed-sun mark; filter for them with <B>Set → Embers</B> in the Deck Workshop.
        </P>
        <div className="grid gap-2 sm:grid-cols-2" data-testid="field-guide-expansion">
          {EXPANSION_KEYWORDS.map((k) => (
            <div key={k} className="flex items-start gap-2 rounded-lg border border-violet-300/30 bg-violet-500/10 px-2.5 py-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-violet-300/40 bg-violet-500/10">
                <KeywordIconSvg keyword={k} className="h-4 w-4 text-violet-200" />
              </span>
              <div>
                <div className="font-display text-sm font-bold text-[#fbf3e0]">{KEYWORD_LABELS[k]}</div>
                <p className="text-[12px] leading-snug text-[#c9bca2]">{RULES_GLOSSARY[KEYWORD_LABELS[k]]}</p>
              </div>
            </div>
          ))}
        </div>
        <P>
          <span className="text-[#a89d86]">
            A Tether unit is a second health bar for its Vanguard, so <B>Unthread</B> and Sanctum damage cut through it. Resonance rewards holding a
            Shrine for a whole turn: contest it and its Resonance units go quiet.
          </span>
        </P>
      </Section>
      <Section title="Triggers & Tie-breaks">
        <div className="flex flex-col gap-1">
          {['Deploy', 'On Turn Start', 'On Death', 'Kindle Echo', 'Tie-breaks'].map((t) => (
            <p key={t} className="text-[12.5px] leading-snug text-[#735844]">
              <B>{t}:</B> {RULES_GLOSSARY[t]}
            </p>
          ))}
        </div>
      </Section>
    </div>
  );
}

/** Field Guide modal with four illustrated rule tabs. */
export function RulesModal({ isOpen, onClose }: RulesModalProps): ReactElement | null {
  const [tab, setTab] = useState<TabId>('objective');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  const updateHint = useCallback(() => {
    const el = scrollRef.current;
    setMoreBelow(!!el && el.scrollHeight - el.scrollTop - el.clientHeight > 4);
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updateHint();
    window.addEventListener('resize', updateHint);
    return () => window.removeEventListener('resize', updateHint);
  }, [isOpen, tab, updateHint]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-[#3B2A1E]/35 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Cinderloom Field Guide"
    >
      <div className="agora-panel flex max-h-full w-full max-w-4xl animate-pop-in flex-col overflow-hidden rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between gap-3 border-b border-[#D9CCB3] px-5 py-3">
          <div className="flex items-center gap-3">
            <ShrineCrestSvg shrine="crown" className="h-9 w-9" />
            <div>
              <h2 className="font-display text-xl font-bold tracking-wider text-gilded">Field Guide</h2>
              <p className="font-lore text-[13px] text-[#735844] italic">The rites of the Shrines, the Loom and the Sundial.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="agora-btn-marble rounded-full px-3 py-1.5 text-sm" aria-label="Close Field Guide">
            ✕
          </button>
        </header>
        <nav className="flex gap-1 overflow-x-auto border-b border-[#D9CCB3] px-3 py-2 scrollbar-none">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              data-active={tab === t.id}
              onClick={() => {
                soundEngine.play('uiClick');
                setTab(t.id);
              }}
              className="pill-toggle flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 font-display text-[12.5px] font-semibold"
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div
            key={tab}
            ref={scrollRef}
            onScroll={updateHint}
            className="min-h-0 flex-1 animate-rise-in overflow-y-auto px-5 pt-5 pb-7"
            data-testid="field-guide-scroll"
          >
            {tab === 'objective' && <ObjectiveTab />}
            {tab === 'loom' && <LoomTab />}
            {tab === 'sundial' && <SundialTab />}
            {tab === 'combat' && <CombatTab />}
          </div>
          {/* Scroll hint: fades in while more content sits below the fold. */}
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-x-0 bottom-0 h-12 rounded-b-2xl bg-gradient-to-t from-[#FBF8F1] via-[#FBF8F1]/70 to-transparent transition-opacity duration-200 ${moreBelow ? 'opacity-100' : 'opacity-0'}`}
          />
        </div>
      </div>
    </div>
  );
}

export default RulesModal;