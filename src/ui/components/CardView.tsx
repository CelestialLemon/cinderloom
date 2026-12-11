// Cinderloom — unified collectible card component used by the hub, draft,
// workshop and (later) the battle screen.
import type { MouseEvent, ReactElement, ReactNode } from 'react';
import { CARD_SET_NAMES, GILDED_RULE_TEXT, RULES_GLOSSARY, gildedCardDef, type CardDef, type DialPhase, type Keyword, type Rarity } from '../../engine';
import {
  CardArtSvg,
  DialPhaseIconSvg,
  KEYWORD_LABELS,
  KeywordIconSvg,
  LoomIconSvg,
  ORDER_META,
  OrderEmblemSvg,
} from '../../art';
import { FlameIcon } from './UiIcons';

export type CardViewSize = 'compact' | 'hand' | 'library' | 'draft' | 'inspector';

export interface CardViewProps {
  card: CardDef;
  size?: CardViewSize;
  /** Current cost after modifiers (e.g. Eclipse spell discount). Defaults to the printed cost. */
  effectiveCost?: number;
  attunementUnmet?: boolean;
  playable?: boolean;
  selected?: boolean;
  kindleHighlight?: boolean;
  disabled?: boolean;
  /** Sanctum Trial upgrade: shows the Gilded stats (+1 Power / −1 cost) and a gilded frame. */
  gilded?: boolean;
  /** Small badge such as `1/2` copy counts. */
  countBadge?: string;
  /** Max width (px) for the fluid sizes: `inspector` (default 280) and `draft` (default 176). */
  maxWidth?: number;
  className?: string;
  onClick?: (e: MouseEvent<HTMLDivElement>) => void;
  onMouseEnter?: (e: MouseEvent<HTMLDivElement>) => void;
  onMouseLeave?: (e: MouseEvent<HTMLDivElement>) => void;
  onContextMenu?: (e: MouseEvent<HTMLDivElement>) => void;
}

// ---------------------------------------------------------------- helpers

const PHASE_LABEL: Readonly<Record<DialPhase, string>> = { dawn: 'Dawn', zenith: 'Zenith', eclipse: 'Eclipse' };
const PHASE_COLOR: Readonly<Record<DialPhase, string>> = { dawn: '#fcd34d', zenith: '#fde68a', eclipse: '#c4b5fd' };

const RARITY_FRAME: Readonly<Record<Rarity, string>> = {
  common: 'linear-gradient(160deg, #6b7280 0%, #3f4652 45%, #2a2f38 100%)',
  rare: 'linear-gradient(160deg, #f1f5f9 0%, #94a3b8 30%, #e2e8f0 55%, #64748b 100%)',
  mythic: 'linear-gradient(160deg, #fff3c4 0%, #e8c97a 22%, #a8822f 45%, #fde68a 62%, #c9a24b 80%, #6b4e17 100%)',
};
/** Gilded (Sanctum Trial upgrade) frame: bright burnished gold, distinct from the Mythic frame. */
const GILDED_FRAME = 'linear-gradient(135deg, #fffbe8 0%, #fcd34d 18%, #b45309 38%, #fde68a 55%, #f59e0b 72%, #fff7d6 88%, #92400e 100%)';

function GildedRibbon({ card }: { card: CardDef }) {
  return (
    <span
      className="pointer-events-none absolute -bottom-1.5 left-1/2 z-30 -translate-x-1/2 rounded-full border border-amber-100 px-1.5 font-display text-[8px] leading-[13px] font-bold tracking-widest whitespace-nowrap text-[#2a1a04] uppercase shadow-[0_0_10px_rgba(252,211,77,0.85)]"
      style={{ background: 'linear-gradient(180deg,#fff1c7,#fcd34d 50%,#d97706)' }}
      title={GILDED_RULE_TEXT}
    >
      Gilded {card.type === 'unit' ? '+1 Power' : '−1 Cost'}
    </span>
  );
}

const RARITY_LABEL: Readonly<Record<Rarity, string>> = { common: 'Common', rare: 'Rare', mythic: 'Mythic' };
const RARITY_TEXT: Readonly<Record<Rarity, string>> = { common: '#9ca3af', rare: '#e2e8f0', mythic: '#fcd34d' };

/** Keywords to show, with Armor folded into a single badge carrying its value. */
export function cardKeywords(card: CardDef): Keyword[] {
  const out = new Set<Keyword>(card.keywords ?? []);
  if ((card.armor ?? 0) > 0) out.add('armor');
  return [...out];
}

function keywordLabel(card: CardDef, k: Keyword): string {
  return k === 'armor' && card.armor ? `Armor ${card.armor}` : KEYWORD_LABELS[k];
}

/** Glossary terms referenced by a card (keywords + trigger words in its text). */
export function glossaryTermsFor(card: CardDef): Array<[string, string]> {
  const terms: Array<[string, string]> = [];
  const seen = new Set<string>();
  const add = (term: string) => {
    const def = RULES_GLOSSARY[term];
    if (def && !seen.has(term)) {
      seen.add(term);
      terms.push([term, def]);
    }
  };
  for (const k of cardKeywords(card)) add(KEYWORD_LABELS[k]);
  const text = `${card.abilityText} ${card.kindleText}`;
  for (const term of Object.keys(RULES_GLOSSARY)) {
    if (term === 'Tie-breaks') continue;
    if (new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text)) add(term);
  }
  if (/highest Power|lowest Vitality/i.test(text)) add('Tie-breaks');
  add('Kindle Echo');
  return terms;
}

function typeLine(card: CardDef): string {
  return card.type === 'unit' ? 'Unit' : 'Spell';
}

function LoomMedallion({ cost, base, sizePx }: { cost: number; base: number; sizePx: number }) {
  const discounted = cost < base;
  const raised = cost > base;
  return (
    <div
      className="relative flex shrink-0 items-center justify-center rounded-full font-display font-bold"
      style={{
        width: sizePx,
        height: sizePx,
        fontSize: sizePx * 0.5,
        color: discounted ? '#ecfeff' : '#fff8e6',
        background: discounted
          ? 'radial-gradient(circle at 35% 30%, #a5f3fc, #0891b2 60%, #0b3b4a 100%)'
          : 'radial-gradient(circle at 35% 30%, #5eead4 0%, #0f766e 55%, #062a2a 100%)',
        border: `1.5px solid ${discounted ? '#cffafe' : '#c9a24b'}`,
        boxShadow: discounted
          ? '0 0 14px 2px rgba(103,232,249,0.75), inset 0 1px 0 rgba(255,255,255,0.4)'
          : '0 2px 6px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.3)',
        textShadow: '0 1px 2px rgba(0,0,0,0.75)',
      }}
      title={discounted ? `Loom cost ${cost} (reduced from ${base})` : `Loom cost ${cost}`}
    >
      <LoomIconSvg className="absolute inset-[14%] text-white/20" />
      <span className={`relative ${raised ? 'text-rose-200' : ''}`}>{cost}</span>
    </div>
  );
}

function AttunementPips({ card, unmet, pip }: { card: CardDef; unmet?: boolean; pip: number }) {
  if (card.attunementReq <= 0) return null;
  const color = unmet ? '#f43f5e' : ORDER_META[card.order].accent;
  return (
    <div
      className="flex items-center gap-[3px]"
      title={`Attunement ${card.attunementReq}${card.order === 'unbound' ? ' (any Orders combined)' : ` ${ORDER_META[card.order].name}`}${unmet ? ' — not yet met' : ''}`}
    >
      {Array.from({ length: card.attunementReq }, (_, i) => (
        <span
          key={i}
          className="rounded-full"
          style={{
            width: pip,
            height: pip,
            background: color,
            boxShadow: unmet ? '0 0 6px rgba(244,63,94,0.9)' : `0 0 4px ${color}aa`,
            border: '1px solid rgba(0,0,0,0.6)',
          }}
        />
      ))}
    </div>
  );
}

function StatGem({ value, kind, sizePx }: { value: number; kind: 'power' | 'vitality' | 'armor'; sizePx: number }) {
  const styles = {
    power: { bg: 'radial-gradient(circle at 35% 30%, #fdba74, #c2410c 60%, #431407)', ring: '#fed7aa', title: 'Power' },
    vitality: { bg: 'radial-gradient(circle at 35% 30%, #86efac, #15803d 60%, #052e16)', ring: '#bbf7d0', title: 'Vitality' },
    armor: { bg: 'radial-gradient(circle at 35% 30%, #e2e8f0, #64748b 60%, #1e293b)', ring: '#f1f5f9', title: 'Armor' },
  }[kind];
  return (
    <div
      className="flex items-center justify-center font-display font-bold text-white"
      style={{
        width: sizePx,
        height: sizePx,
        fontSize: sizePx * 0.52,
        background: styles.bg,
        border: `1.5px solid ${styles.ring}`,
        borderRadius: kind === 'armor' ? '30% 30% 50% 50%' : kind === 'power' ? '25%' : '50%',
        transform: kind === 'power' ? 'rotate(45deg)' : undefined,
        boxShadow: '0 2px 6px rgba(0,0,0,0.75)',
        textShadow: '0 1px 2px rgba(0,0,0,0.9)',
      }}
      title={`${styles.title} ${value}`}
    >
      <span style={{ transform: kind === 'power' ? 'rotate(-45deg)' : undefined }}>{value}</span>
    </div>
  );
}

/** Expansion mark: a small eclipsed sun (Core cards carry no mark). */
function SetMark({ card }: { card: CardDef }) {
  if (!card.set || card.set === 'core') return null;
  return (
    <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 shrink-0" role="img" aria-label={CARD_SET_NAMES[card.set]} data-set={card.set}>
      <title>{CARD_SET_NAMES[card.set]}</title>
      <circle cx="6" cy="6" r="5" fill="#f59e0b" />
      <circle cx="7.4" cy="5" r="4.2" fill="#1e1530" stroke="#c4b5fd" strokeWidth="0.8" />
    </svg>
  );
}

function TypePhasePill({ card, small }: { card: CardDef; small?: boolean }) {
  return (
    <div
      className={`inline-flex items-center gap-1 rounded-full border border-[rgba(201,162,75,0.35)] bg-black/55 font-display font-semibold tracking-wider text-[#e8dcc0] uppercase ${small ? 'px-1.5 py-[1px] text-[8px]' : 'px-2 py-0.5 text-[10px]'}`}
    >
      <span>{typeLine(card)}</span>
      {card.phaseTag && (
        <>
          <span className="opacity-50">·</span>
          <DialPhaseIconSvg phase={card.phaseTag} className={small ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
          <span style={{ color: PHASE_COLOR[card.phaseTag] }}>{PHASE_LABEL[card.phaseTag]}</span>
        </>
      )}
    </div>
  );
}

function KindleStrip({ text, small, label = true, clamp }: { text: string; small?: boolean; label?: boolean; clamp?: boolean }) {
  return (
    <div
      className={`relative rounded-md border border-orange-400/40 ${small ? 'px-1.5 py-1' : 'px-2 py-1.5'}`}
      style={{ background: 'linear-gradient(180deg, rgba(234,88,12,0.28), rgba(124,45,18,0.35))' }}
      title={`Kindle Echo: ${text}`}
    >
      {label && (
        <div className={`flex items-center gap-1 font-display font-bold tracking-wider text-orange-300 uppercase ${small ? 'text-[7.5px]' : 'text-[9px]'}`}>
          <FlameIcon className={small ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
          <span>Kindle Echo</span>
        </div>
      )}
      <p className={`leading-snug text-orange-50/95 ${small ? 'text-[8.5px]' : 'text-[11px]'} ${clamp ? 'line-clamp-2' : ''}`}>
        {!label && <FlameIcon className="mr-0.5 h-2.5 w-2.5 text-orange-300" />}
        {text}
      </p>
    </div>
  );
}

function KeywordBadges({ card, small }: { card: CardDef; small?: boolean }) {
  const kws = cardKeywords(card);
  if (kws.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {kws.map((k) => (
        <span
          key={k}
          className={`inline-flex items-center gap-1 rounded border border-[rgba(201,162,75,0.35)] bg-black/50 font-semibold text-[#f3ead8] ${small ? 'px-1 py-[1px] text-[8.5px]' : 'px-1.5 py-0.5 text-[10px]'}`}
          title={RULES_GLOSSARY[KEYWORD_LABELS[k]]}
        >
          <KeywordIconSvg keyword={k} className={small ? 'h-2.5 w-2.5 text-amber-300' : 'h-3 w-3 text-amber-300'} />
          {keywordLabel(card, k)}
        </span>
      ))}
    </div>
  );
}

function stateClasses(p: CardViewProps): string {
  const c: string[] = [];
  if (p.selected) c.push('card-selected');
  else if (p.kindleHighlight) c.push('card-kindle');
  else if (p.playable) c.push('card-playable');
  if (p.disabled) c.push('opacity-45 saturate-50');
  if (p.card.rarity === 'mythic') c.push('card-mythic');
  return c.join(' ');
}

function Frame({
  props,
  width,
  height,
  maxWidth,
  flexFluid,
  radius,
  children,
  interactive,
}: {
  props: CardViewProps;
  width?: number | string;
  height?: number;
  /** Fluid frames take `width: 100%` capped at this many px. */
  maxWidth?: number;
  /** Share a flex row with siblings (draft pedestals) instead of keeping a fixed width. */
  flexFluid?: boolean;
  radius: number;
  children: ReactNode;
  interactive: boolean;
}) {
  const { card, onClick, onMouseEnter, onMouseLeave, onContextMenu, className = '', disabled } = props;
  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick && !disabled ? 0 : undefined}
      aria-label={card.name}
      aria-disabled={disabled || undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                (e.currentTarget as HTMLDivElement).click();
              }
            }
          : undefined
      }
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onContextMenu={onContextMenu}
      className={`relative select-none ${flexFluid ? 'min-w-0 flex-1' : 'shrink-0'} ${interactive ? 'cursor-pointer transition-transform duration-150 hover:-translate-y-1' : ''} ${stateClasses(props)} ${props.gilded ? 'card-gilded' : ''} ${className}`}
      style={{
        width,
        height,
        maxWidth,
        borderRadius: radius,
        padding: props.gilded ? 3 : card.rarity === 'mythic' ? 2.5 : 2,
        background: props.gilded ? GILDED_FRAME : RARITY_FRAME[card.rarity],
      }}
      data-gilded={props.gilded || undefined}
    >
      {props.gilded && <GildedRibbon card={card} />}
      <div
        className="relative flex h-full w-full flex-col overflow-hidden"
        style={{
          borderRadius: radius - 2,
          background: `linear-gradient(180deg, ${ORDER_META[card.order].primary}38 0%, #15121a 30%, #0f0d13 100%)`,
          boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,240,210,0.08)',
        }}
      >
        {children}
      </div>
    </div>
  );
}

function CountBadge({ text }: { text: string }) {
  const [n, cap] = text.split('/').map((x) => Number(x));
  const full = Number.isFinite(n) && Number.isFinite(cap) && n! >= cap!;
  const some = Number.isFinite(n) && n! > 0;
  return (
    <div
      className="absolute top-1.5 right-1.5 z-20 rounded-full border px-1.5 py-0.5 font-display text-[10px] font-bold tracking-wider shadow-md"
      style={{
        background: full ? 'linear-gradient(180deg,#e8c97a,#a8822f)' : some ? 'rgba(20,18,25,0.92)' : 'rgba(11,10,14,0.82)',
        borderColor: full ? '#fff1c7' : 'rgba(201,162,75,0.5)',
        color: full ? '#1a1206' : some ? '#f3ead8' : '#8a7f6c',
      }}
    >
      {text}
    </div>
  );
}

// ---------------------------------------------------------------- sizes

function CompactCard(props: CardViewProps): ReactElement {
  const { card, effectiveCost = card.cost, countBadge, onClick, onMouseEnter, onMouseLeave, onContextMenu, className = '', selected, disabled } = props;
  const meta = ORDER_META[card.order];
  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick && !disabled ? 0 : undefined}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onContextMenu={onContextMenu}
      className={`group relative flex h-9 min-w-0 items-center gap-2 overflow-hidden rounded-md border pr-2 pl-1 select-none ${onClick ? 'cursor-pointer' : ''} ${selected ? 'card-selected' : ''} ${disabled ? 'opacity-45' : ''} ${props.gilded ? 'shadow-[0_0_10px_-2px_rgba(252,211,77,0.8)]' : ''} ${className}`}
      data-gilded={props.gilded || undefined}
      style={{
        borderColor: props.gilded ? '#fcd34d' : card.rarity === 'mythic' ? '#c9a24b' : card.rarity === 'rare' ? 'rgba(203,213,225,0.45)' : 'rgba(201,162,75,0.2)',
        background: `linear-gradient(90deg, ${meta.primary}55 0%, #17141c 45%, #120f16 100%)`,
      }}
      title={`${card.name} — ${card.abilityText}`}
    >
      <LoomMedallion cost={effectiveCost} base={card.cost} sizePx={24} />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-24 opacity-35 [mask-image:linear-gradient(90deg,transparent,black)]">
        <CardArtSvg card={card} className="h-full w-full" />
      </div>
      <OrderEmblemSvg order={card.order} className="relative h-4 w-4 shrink-0" />
      <span className={`relative min-w-0 flex-1 truncate font-display text-[12px] font-semibold ${props.gilded ? 'text-amber-200' : 'text-[#f3ead8]'}`}>
        {props.gilded && <span className="mr-1 text-amber-300" title={GILDED_RULE_TEXT}>✦</span>}
        {card.name}
      </span>
      {card.type === 'unit' ? (
        <span className="relative shrink-0 font-display text-[11px] font-bold text-[#e8dcc0]">
          <span className="text-orange-300">{card.power ?? 0}</span>
          <span className="opacity-50">/</span>
          <span className="text-green-300">{card.vitality ?? 0}</span>
        </span>
      ) : (
        <span className="relative shrink-0 text-[9px] font-semibold tracking-wider text-sky-300/90 uppercase">Spell</span>
      )}
      {card.rarity !== 'common' && (
        <span className="relative h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: RARITY_TEXT[card.rarity] }} title={RARITY_LABEL[card.rarity]} />
      )}
      {countBadge && (
        <span className="relative shrink-0 rounded bg-black/60 px-1.5 font-display text-[11px] font-bold text-amber-200">{countBadge}</span>
      )}
    </div>
  );
}

/** Battle-hand card: native 128×172 (no CSS zoom) with legible name, ability and Echo. */
function HandCard(props: CardViewProps): ReactElement {
  const { card, effectiveCost = card.cost, attunementUnmet, countBadge } = props;
  const isUnit = card.type === 'unit';
  // Cinzel is wide: names past ~15 characters wrap to two lines instead of truncating.
  const longName = card.name.length > 15;
  return (
    <Frame props={props} width={128} height={172} radius={10} interactive={!!props.onClick && !props.disabled}>
      {countBadge && <CountBadge text={countBadge} />}
      {/* Art */}
      <div className="relative h-[60px] shrink-0 overflow-hidden border-b border-black/70">
        <CardArtSvg card={card} className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#0f0d13]/80" />
      </div>
      <div className="absolute top-1 left-1 z-10 flex flex-col items-center gap-[3px]">
        <LoomMedallion cost={effectiveCost} base={card.cost} sizePx={26} />
        <AttunementPips card={card} unmet={attunementUnmet} pip={5} />
      </div>
      <OrderEmblemSvg order={card.order} className="absolute top-1 right-1 z-10 h-[18px] w-[18px] drop-shadow" />
      {/* Name + type */}
      <div className="-mt-2.5 flex flex-col items-center gap-[2px] px-1">
        <div
          className={`relative z-10 w-full rounded border border-[rgba(201,162,75,0.4)] bg-[#120f16]/95 px-1 py-[1px] text-center font-display font-bold text-[#f8eed8] ${
            longName ? 'line-clamp-2 text-[10px] leading-[1.12] break-words' : 'truncate text-[11px] leading-tight'
          }`}
          title={card.name}
        >
          {card.name}
        </div>
        <TypePhasePill card={card} small />
      </div>
      {/* Ability */}
      <div className="flex min-h-0 flex-1 flex-col gap-1 px-1.5 pt-[3px] pb-1">
        <p className={`text-center text-[9.5px] leading-[1.25] text-[#ece2cc] ${longName ? 'line-clamp-2' : 'line-clamp-3'}`} title={card.abilityText}>
          {card.abilityText}
        </p>
        <div className="mt-auto">
          <KindleStrip text={card.kindleText} small label={false} clamp />
        </div>
      </div>
      {/* Stats */}
      {isUnit && (
        <>
          <div className="absolute top-[38px] left-1.5 z-10">
            <StatGem value={card.power ?? 0} kind="power" sizePx={18} />
          </div>
          <div className="absolute top-[35px] right-1 z-10 flex items-center gap-0.5">
            {(card.armor ?? 0) > 0 && <StatGem value={card.armor!} kind="armor" sizePx={16} />}
            <StatGem value={card.vitality ?? 0} kind="vitality" sizePx={22} />
          </div>
        </>
      )}
    </Frame>
  );
}

function LibraryCard(props: CardViewProps): ReactElement {
  const { card, effectiveCost = card.cost, attunementUnmet, countBadge } = props;
  const isUnit = card.type === 'unit';
  return (
    <Frame props={props} width={184} height={264} radius={13} interactive={!!props.onClick && !props.disabled}>
      {countBadge && <CountBadge text={countBadge} />}
      <div className="relative h-[104px] shrink-0 overflow-hidden border-b border-black/70">
        <CardArtSvg card={card} className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-[#0f0d13]/85" />
      </div>
      <div className="absolute top-1.5 left-1.5 z-10 flex flex-col items-center gap-1">
        <LoomMedallion cost={effectiveCost} base={card.cost} sizePx={32} />
        <AttunementPips card={card} unmet={attunementUnmet} pip={7} />
      </div>
      {!countBadge && <OrderEmblemSvg order={card.order} className="absolute top-1.5 right-1.5 z-10 h-6 w-6 drop-shadow" />}
      {isUnit && (
        <>
          <div className="absolute top-[70px] left-2 z-10">
            <StatGem value={card.power ?? 0} kind="power" sizePx={24} />
          </div>
          <div className="absolute top-[66px] right-2 z-10 flex items-center gap-1">
            {(card.armor ?? 0) > 0 && <StatGem value={card.armor!} kind="armor" sizePx={20} />}
            <StatGem value={card.vitality ?? 0} kind="vitality" sizePx={28} />
          </div>
        </>
      )}
      <div className="-mt-3.5 flex flex-col items-center gap-1 px-2">
        <div
          className="relative z-10 w-full truncate rounded-md border border-[rgba(201,162,75,0.45)] bg-[#120f16]/95 px-1.5 py-0.5 text-center font-display text-[12.5px] leading-tight font-bold text-[#f8eed8] shadow"
          title={card.name}
        >
          {card.name}
        </div>
        <div className="flex items-center gap-1">
          <TypePhasePill card={card} small />
          <span className="font-display text-[8px] font-bold tracking-widest uppercase" style={{ color: RARITY_TEXT[card.rarity] }}>
            {RARITY_LABEL[card.rarity]}
          </span>
          <SetMark card={card} />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-1 px-2 pt-1 pb-1.5">
        <KeywordBadges card={card} small />
        <p className="line-clamp-3 text-[10px] leading-snug text-[#ece2cc]">{card.abilityText}</p>
        <div className="mt-auto">
          <KindleStrip text={card.kindleText} small />
        </div>
      </div>
    </Frame>
  );
}

/**
 * Draft pedestal card: fluid width (up to `maxWidth`, default 176px) so three
 * pedestals of two cards fit side-by-side from 1280px up. Height follows the
 * content; sibling cards in a flex row stretch to match.
 */
function DraftCard(props: CardViewProps): ReactElement {
  const { card, effectiveCost = card.cost, attunementUnmet, countBadge, maxWidth = 176 } = props;
  const isUnit = card.type === 'unit';
  return (
    <Frame props={props} maxWidth={maxWidth} flexFluid radius={12} interactive={!!props.onClick && !props.disabled}>
      {countBadge && <CountBadge text={countBadge} />}
      <div className="relative aspect-[184/96] shrink-0 overflow-hidden border-b border-black/70">
        <CardArtSvg card={card} className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-[#0f0d13]/85" />
        {isUnit && (
          <>
            <div className="absolute bottom-4 left-2 z-10">
              <StatGem value={card.power ?? 0} kind="power" sizePx={21} />
            </div>
            <div className="absolute right-1.5 bottom-3.5 z-10 flex items-center gap-1">
              {(card.armor ?? 0) > 0 && <StatGem value={card.armor!} kind="armor" sizePx={18} />}
              <StatGem value={card.vitality ?? 0} kind="vitality" sizePx={25} />
            </div>
          </>
        )}
      </div>
      <div className="absolute top-1.5 left-1.5 z-10 flex flex-col items-center gap-1">
        <LoomMedallion cost={effectiveCost} base={card.cost} sizePx={30} />
        <AttunementPips card={card} unmet={attunementUnmet} pip={6} />
      </div>
      {!countBadge && <OrderEmblemSvg order={card.order} className="absolute top-1.5 right-1.5 z-10 h-6 w-6 drop-shadow" />}
      <div className="-mt-3 flex flex-col items-center gap-1 px-1.5">
        <div
          className="relative z-10 line-clamp-2 w-full rounded-md border border-[rgba(201,162,75,0.45)] bg-[#120f16]/95 px-1 py-0.5 text-center font-display text-[11.5px] leading-[1.15] font-bold break-words text-[#f8eed8] shadow"
          title={card.name}
        >
          {card.name}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1">
          <TypePhasePill card={card} small />
          <span className="font-display text-[8px] font-bold tracking-widest uppercase" style={{ color: RARITY_TEXT[card.rarity] }}>
            {RARITY_LABEL[card.rarity]}
          </span>
          <SetMark card={card} />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-1 px-1.5 pt-1 pb-1.5">
        <KeywordBadges card={card} small />
        <p className="text-[10px] leading-snug text-[#ece2cc]">{card.abilityText}</p>
        <div className="mt-auto pt-0.5">
          <KindleStrip text={card.kindleText} small />
        </div>
      </div>
    </Frame>
  );
}

function InspectorCard(props: CardViewProps): ReactElement {
  const { card, effectiveCost = card.cost, attunementUnmet, maxWidth = 280 } = props;
  const meta = ORDER_META[card.order];
  const isUnit = card.type === 'unit';
  const terms = glossaryTermsFor(card);
  const narrow = maxWidth < 260;
  return (
    <Frame props={props} width="100%" maxWidth={maxWidth} radius={narrow ? 14 : 16} interactive={false}>
      <div className="relative aspect-[280/150] shrink-0 overflow-hidden border-b border-black/70">
        <CardArtSvg card={card} className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-[#0f0d13]" />
        <div className="absolute top-2 left-2 flex items-center gap-2">
          <LoomMedallion cost={effectiveCost} base={card.cost} sizePx={narrow ? 32 : 38} />
          <AttunementPips card={card} unmet={attunementUnmet} pip={narrow ? 7 : 8} />
        </div>
        <OrderEmblemSvg order={card.order} className="absolute top-2 right-2 h-8 w-8 drop-shadow-lg" />
        {isUnit && (
          <div className="absolute right-2 bottom-2 flex items-center gap-1.5">
            <StatGem value={card.power ?? 0} kind="power" sizePx={26} />
            {(card.armor ?? 0) > 0 && <StatGem value={card.armor!} kind="armor" sizePx={22} />}
            <StatGem value={card.vitality ?? 0} kind="vitality" sizePx={28} />
          </div>
        )}
      </div>
      <div className={`flex flex-col ${narrow ? 'gap-2 p-2.5' : 'gap-2.5 p-3'}`}>
        <div>
          <h3 className={`font-display leading-tight font-bold text-[#fbf3e0] ${narrow ? 'text-[15px]' : 'text-lg'}`}>{card.name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <TypePhasePill card={card} />
            <span className="font-display text-[10px] font-bold tracking-widest uppercase" style={{ color: RARITY_TEXT[card.rarity] }}>
              {RARITY_LABEL[card.rarity]}
            </span>
            <span className="font-display text-[10px] font-semibold tracking-wider" style={{ color: meta.accent }}>
              {meta.name}
            </span>
            {card.set && card.set !== 'core' && (
              <span className="flex items-center gap-1 font-display text-[10px] font-semibold tracking-wider text-[#c4b5fd]" data-testid="card-set-name">
                <SetMark card={card} />
                {CARD_SET_NAMES[card.set]}
              </span>
            )}
          </div>
          {card.attunementReq > 0 && (
            <p className={`mt-1 text-[11px] ${attunementUnmet ? 'text-rose-300' : 'text-[#b5a890]'}`}>
              Requires {card.attunementReq} {card.order === 'unbound' ? 'total Attunement (any Orders)' : `${meta.name} Attunement`}.
            </p>
          )}
        </div>
        <KeywordBadges card={card} />
        <div className="rounded-md border border-[rgba(201,162,75,0.25)] bg-black/35 px-2.5 py-2">
          <div className="mb-0.5 font-display text-[9px] font-bold tracking-widest text-amber-200/80 uppercase">{isUnit ? 'Ability' : 'Spell'}</div>
          <p className={`leading-snug text-[#f1e7d2] ${narrow ? 'text-[11.5px]' : 'text-[12.5px]'}`}>{card.abilityText}</p>
        </div>
        <KindleStrip text={card.kindleText} />
        {card.flavorText && <p className={`font-lore leading-snug text-[#c9bca2] italic ${narrow ? 'text-[13px]' : 'text-[14px]'}`}>“{card.flavorText}”</p>}
        {terms.length > 0 && (
          <div className="flex flex-col gap-1 border-t border-[rgba(201,162,75,0.18)] pt-2">
            {terms.map(([term, def]) => (
              <p key={term} className="text-[10.5px] leading-snug text-[#b5a890]">
                <span className="font-semibold text-[#e8dcc0]">{term}:</span> {def}
              </p>
            ))}
          </div>
        )}
      </div>
    </Frame>
  );
}

/** Unified collectible card renderer. */
export function CardView(rawProps: CardViewProps): ReactElement {
  const props = rawProps.gilded ? { ...rawProps, card: gildedCardDef(rawProps.card) } : rawProps;
  switch (props.size ?? 'hand') {
    case 'compact':
      return <CompactCard {...props} />;
    case 'library':
      return <LibraryCard {...props} />;
    case 'draft':
      return <DraftCard {...props} />;
    case 'inspector':
      return <InspectorCard {...props} />;
    default:
      return <HandCard {...props} />;
  }
}

export default CardView;
