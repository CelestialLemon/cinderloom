// Cinderloom — unified collectible card component used by the hub, draft,
// workshop and (later) the battle screen.
// Sunstone Agora: carved Parian-marble votive stele with bronze frames,
// stamped Drachma cost coins, terracotta Kindle friezes and carved stat roundels.
import { useRef, type MouseEvent, type ReactElement, type ReactNode } from 'react';
import { CARD_SET_NAMES, GILDED_RULE_TEXT, RULES_GLOSSARY, gildedCardDef, type CardDef, type DialPhase, type Keyword, type Rarity } from '../../engine';
import {
  CardArtSvg,
  DialPhaseIconSvg,
  KEYWORD_LABELS,
  KeywordIconSvg,
  LoomIconSvg,
  ORDER_META,
  OrderEmblemSvg,
  PHASE_COLOR,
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

/** Light-mode rarity label tones on marble. */
const RARITY_TEXT: Readonly<Record<Rarity, string>> = { common: '#8A7F6C', rare: '#2E6E9E', mythic: '#B88A44' };

/** Rarity frame: border colour, secondary hairline ring and optional radiance glow. */
interface RarityFrame {
  border: string;
  ring: string;
  glow: string;
}
const RARITY_FRAME: Readonly<Record<Rarity, RarityFrame>> = {
  common: { border: '#D4C6AC', ring: 'rgba(212,198,172,0.55)', glow: '' },
  rare: { border: '#2E6E9E', ring: 'rgba(46,110,158,0.45)', glow: '' },
  mythic: { border: '#B88A44', ring: 'rgba(184,138,68,0.55)', glow: '0 0 12px -3px rgba(184,138,68,0.5)' },
};
/** Gilded (Sanctum Trial upgrade) frame: luminous hammered gold with a warm bronze radiance. */
const GILDED_FRAME: RarityFrame = { border: '#D9A440', ring: 'rgba(217,164,64,0.6)', glow: '0 0 16px -2px rgba(217,164,64,0.6)' };

function GildedRibbon({ card }: { card: CardDef }) {
  return (
    <span
      className="pointer-events-none absolute -bottom-1.5 left-1/2 z-30 -translate-x-1/2 rounded-full border px-1.5 font-display text-[8px] leading-[13px] font-bold tracking-widest whitespace-nowrap text-[#3B2A1E] uppercase shadow-[0_0_10px_rgba(217,164,64,0.7)]"
      style={{ background: 'linear-gradient(180deg,#F7E4B4,#D9A440 50%,#A97B3A)', borderColor: '#F0D49A' }}
      title={GILDED_RULE_TEXT}
    >
      Gilded {card.type === 'unit' ? '+1 Power' : '−1 Cost'}
    </span>
  );
}

const RARITY_LABEL: Readonly<Record<Rarity, string>> = { common: 'Common', rare: 'Rare', mythic: 'Mythic' };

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

/** Stamped hammered-bronze Drachma coin for the Loom cost. */
function LoomMedallion({ cost, base, sizePx }: { cost: number; base: number; sizePx: number }) {
  const discounted = cost < base;
  const raised = cost > base;
  const tint = discounted
    ? 'radial-gradient(circle at 38% 32%, rgba(224,242,254,0.9), transparent 42%), radial-gradient(circle at 50% 50%, #7BB6D9 0%, #2E6E9E 55%, #1E4E75 100%)'
    : raised
      ? 'radial-gradient(circle at 38% 32%, rgba(255,237,213,0.9), transparent 42%), radial-gradient(circle at 50% 50%, #E8A85A 0%, #C0532E 55%, #8A3618 100%)'
      : undefined;
  return (
    <div
      className="agora-drachma relative flex shrink-0 items-center justify-center rounded-full font-display font-black"
      style={{
        width: sizePx,
        height: sizePx,
        fontSize: sizePx * 0.5,
        color: '#3B2A1E',
        ...(tint ? { background: tint, border: discounted ? '1px solid rgba(30,78,117,0.85)' : '1px solid rgba(138,54,24,0.85)' } : {}),
        textShadow: '0 1px 0 rgba(255,245,220,0.5)',
      }}
      title={discounted ? `Loom cost ${cost} (reduced from ${base})` : `Loom cost ${cost}`}
    >
      <LoomIconSvg className="absolute inset-[14%] text-[#3B2A1E]/20" />
      <span className="relative">{cost}</span>
    </div>
  );
}

/** Embossed bronze / Order-pigment attunement studs. */
function AttunementPips({ card, unmet, pip }: { card: CardDef; unmet?: boolean; pip: number }) {
  if (card.attunementReq <= 0) return null;
  const color = unmet ? '#9A2B1E' : ORDER_META[card.order].primary;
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
            background: `radial-gradient(circle at 35% 30%, ${color}, ${color}cc 60%, #3B2A1E)`,
            boxShadow: unmet
              ? '0 0 5px rgba(154,43,30,0.7), inset 0 1px 0 rgba(255,255,255,0.4)'
              : 'inset 0 1px 0 rgba(255,255,255,0.5), 0 1px 2px rgba(59,42,30,0.4)',
            border: '1px solid rgba(59,42,30,0.5)',
          }}
        />
      ))}
    </div>
  );
}

/** Carved stat roundels: terracotta-bronze Power shield, azure Vitality / bronze Armor medallion. */
function StatGem({ value, kind, sizePx }: { value: number; kind: 'power' | 'vitality' | 'armor'; sizePx: number }) {
  const styles = {
    power: { bg: 'radial-gradient(circle at 35% 30%, #D66A43, #C0532E 55%, #8A3618)', ring: '#F0D49A', title: 'Power' },
    vitality: { bg: 'radial-gradient(circle at 35% 30%, #4D8EC0, #2E6E9E 55%, #1E4E75)', ring: '#F0D49A', title: 'Vitality' },
    armor: { bg: 'radial-gradient(circle at 35% 30%, #D9C4A8, #A97B3A 60%, #7E5A26)', ring: '#F0D49A', title: 'Armor' },
  }[kind];
  return (
    <div
      className="flex items-center justify-center font-display font-bold text-[#FFF8EC]"
      style={{
        width: sizePx,
        height: sizePx,
        fontSize: sizePx * 0.52,
        background: styles.bg,
        border: `1.5px solid ${styles.ring}`,
        borderRadius: kind === 'armor' ? '30% 30% 50% 50%' : kind === 'power' ? '25%' : '50%',
        transform: kind === 'power' ? 'rotate(45deg)' : undefined,
        boxShadow: '0 2px 5px rgba(59,42,30,0.4), inset 0 1px 0 rgba(255,255,255,0.35)',
        textShadow: '0 1px 2px rgba(59,42,30,0.6)',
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
      <circle cx="6" cy="6" r="5" fill="#C2913A" />
      <circle cx="7.4" cy="5" r="4.2" fill="#3B2A1E" stroke="#8E5A7A" strokeWidth="0.8" />
    </svg>
  );
}

/** Type + phase micro-line with a subtle Order pigment indicator. */
function TypePhasePill({ card, small }: { card: CardDef; small?: boolean }) {
  return (
    <div
      className={`inline-flex items-center gap-1 rounded-full border font-display font-semibold tracking-wider text-[#735844] uppercase ${small ? 'px-1.5 py-[1px] text-[8px]' : 'px-2 py-0.5 text-[10px]'}`}
      style={{ borderColor: 'rgba(169,123,58,0.4)', background: 'rgba(251,248,241,0.85)' }}
    >
      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: ORDER_META[card.order].primary }} title={ORDER_META[card.order].name} />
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

/** Terracotta inscribed Kindle Echo frieze band. */
function KindleStrip({ text, small, label = true, clamp }: { text: string; small?: boolean; label?: boolean; clamp?: boolean }) {
  return (
    <div
      className={`relative rounded-md ${small ? 'px-1.5 py-1' : 'px-2 py-1.5'}`}
      style={{
        background: 'linear-gradient(180deg, #CF6A45 0%, #A8461F 100%)',
        borderTop: '1px solid rgba(240,212,154,0.7)',
        boxShadow: 'inset 0 1px 0 rgba(255,230,200,0.35), 0 2px 5px -2px rgba(90,60,30,0.4)',
      }}
      title={`Kindle Echo: ${text}`}
    >
      {label && (
        <div className={`flex items-center gap-1 font-display font-bold tracking-wider text-[#FFF6EA] uppercase ${small ? 'text-[7.5px]' : 'text-[9px]'}`}>
          <FlameIcon className={small ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
          <span>Kindle Echo</span>
        </div>
      )}
      <p className={`leading-snug text-[#FFF6EA] ${small ? 'text-[8.5px]' : 'text-[11px]'} ${clamp ? 'line-clamp-2' : ''}`}>
        {!label && <FlameIcon className="mr-0.5 h-2.5 w-2.5 text-[#FFF6EA]" />}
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
          className={`inline-flex items-center gap-1 rounded border font-semibold text-[#A6431F] ${small ? 'px-1 py-[1px] text-[8.5px]' : 'px-1.5 py-0.5 text-[10px]'}`}
          style={{ borderColor: 'rgba(166,67,31,0.4)', background: 'rgba(250,246,236,0.9)' }}
          title={RULES_GLOSSARY[KEYWORD_LABELS[k]]}
        >
          <KeywordIconSvg keyword={k} className={small ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
          {keywordLabel(card, k)}
        </span>
      ))}
    </div>
  );
}

/** Mythic shimmer class only; interactive state rings are applied inline for exact Sunstone tones. */
function stateClasses(p: CardViewProps): string {
  return p.card.rarity === 'mythic' ? 'card-mythic' : '';
}

/** Selected / Kindle / Playable state ring with crisp Sunstone Agora tones. */
function stateRing(p: CardViewProps): string {
  if (p.selected) return '0 0 0 2px #C0532E, 0 0 0 4px #D9A440, 0 12px 22px -8px rgba(90,60,30,0.5)';
  if (p.kindleHighlight) return '0 0 0 1.5px #C0532E, 0 0 20px -2px rgba(192,83,46,0.6)';
  if (p.playable) return '0 0 0 1.5px #C2913A, 0 0 16px -2px rgba(194,145,58,0.55)';
  return '';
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
  const gilded = props.gilded;
  const frame = gilded ? GILDED_FRAME : RARITY_FRAME[card.rarity];
  const ring = stateRing(props);
  const tiltRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = tiltRef.current;
    if (!el) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    el.style.setProperty('--tilt-x', `${((0.5 - py) * 5).toFixed(2)}deg`);
    el.style.setProperty('--tilt-y', `${((px - 0.5) * 7).toFixed(2)}deg`);
    el.style.setProperty('--sheen-x', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--sheen-y', `${(py * 100).toFixed(1)}%`);
  };
  const resetTilt = () => {
    const el = tiltRef.current;
    if (!el) return;
    el.style.removeProperty('--tilt-x');
    el.style.removeProperty('--tilt-y');
    el.style.removeProperty('--sheen-x');
    el.style.removeProperty('--sheen-y');
  };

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
      onMouseLeave={(e) => {
        resetTilt();
        onMouseLeave?.(e);
      }}
      onContextMenu={onContextMenu}
      onMouseMove={interactive ? handleMouseMove : undefined}
      className={`relative select-none ${flexFluid ? 'min-w-0 flex-1' : 'shrink-0'} ${interactive ? 'cursor-pointer transition-transform duration-150 hover:-translate-y-1' : ''} ${stateClasses(props)} ${gilded ? 'card-gilded' : ''} ${disabled ? 'opacity-55' : ''} ${className}`}
      style={{
        width,
        height,
        maxWidth,
        borderRadius: radius,
        padding: gilded ? 3 : card.rarity === 'mythic' ? 2.5 : 2,
        background: 'var(--agora-marble-tex), linear-gradient(165deg, #FFFFFF 0%, #FBF7EE 55%, #EFE6D4 100%)',
        border: `1px solid ${frame.border}`,
        boxShadow: `0 6px 14px -6px rgba(90,60,30,0.32), inset 0 1px 0 #FFFFFF, 0 0 0 1px ${frame.ring}${frame.glow ? `, ${frame.glow}` : ''}${ring ? `, ${ring}` : ''}`,
      }}
      data-gilded={gilded || undefined}
    >
      {gilded && <GildedRibbon card={card} />}
      {/* Temple pediment header crest */}
      <div
        className="pointer-events-none absolute -top-[6px] left-[15%] right-[15%] h-[6px]"
        style={{ background: 'linear-gradient(180deg, #FBF7EE, #EFE6D4)', border: '1px solid #D4C6AC', borderBottom: 'none', clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' }}
      />
      <div
        ref={tiltRef}
        className="relative flex h-full w-full flex-col overflow-hidden"
        style={{
          borderRadius: radius - 2,
          background: 'linear-gradient(180deg, #FBF8F1 0%, #FAF6EC 55%, #F2EADA 100%)',
          boxShadow: 'inset 0 0 0 1px rgba(169,123,58,0.22), inset 0 1px 0 rgba(255,255,255,0.6)',
          transform: interactive ? 'perspective(600px) rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg))' : undefined,
          transition: 'transform 0.12s ease',
        }}
      >
        {/* Thin Greek-key meander top frieze */}
        <div
          className="h-[6px] shrink-0"
          style={{
            backgroundImage: card.rarity === 'mythic' || card.order === 'pyrebound' ? 'var(--agora-meander-tex)' : 'var(--agora-meander-bronze)',
            backgroundRepeat: 'repeat-x',
            backgroundSize: '12px 6px',
            opacity: 0.5,
            borderBottom: '1px solid rgba(169,123,58,0.25)',
          }}
        />
        {interactive && (
          <div
            className="pointer-events-none absolute inset-0 z-10"
            style={{ background: 'radial-gradient(circle 140px at var(--sheen-x, 50%) var(--sheen-y, 25%), rgba(255,250,225,0.5), transparent 70%)' }}
          />
        )}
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
        background: full ? 'linear-gradient(180deg,#F0D49A,#C2913A)' : some ? 'rgba(251,248,241,0.95)' : 'rgba(242,234,218,0.9)',
        borderColor: full ? '#F0D49A' : 'rgba(169,123,58,0.5)',
        color: full ? '#3B2A1E' : some ? '#3B2A1E' : '#8A7F6C',
      }}
    >
      {text}
    </div>
  );
}

// ---------------------------------------------------------------- sizes

function CompactCard(props: CardViewProps): ReactElement {
  const { card, effectiveCost = card.cost, countBadge, onClick, onMouseEnter, onMouseLeave, onContextMenu, className = '', selected, disabled } = props;
  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick && !disabled ? 0 : undefined}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onContextMenu={onContextMenu}
      className={`group relative flex h-9 min-w-0 items-center gap-2 overflow-hidden rounded-md border pr-2 pl-1 select-none ${onClick ? 'cursor-pointer' : ''} ${selected ? 'card-selected' : ''} ${disabled ? 'opacity-50' : ''} ${props.gilded ? 'shadow-[0_0_10px_-2px_rgba(217,164,64,0.7)]' : ''} ${className}`}
      data-gilded={props.gilded || undefined}
      style={{
        borderColor: props.gilded ? '#D9A440' : card.rarity === 'mythic' ? '#B88A44' : card.rarity === 'rare' ? '#2E6E9E' : '#D4C6AC',
        background: 'var(--agora-marble-tex), linear-gradient(90deg, #FBF8F1 0%, #FAF6EC 55%, #F2EADA 100%)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.6), 0 2px 6px -3px rgba(90,60,30,0.3)',
      }}
      title={`${card.name} — ${card.abilityText}`}
    >
      <LoomMedallion cost={effectiveCost} base={card.cost} sizePx={24} />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-24 opacity-30 [mask-image:linear-gradient(90deg,transparent,black)]">
        <CardArtSvg card={card} className="h-full w-full" />
      </div>
      <OrderEmblemSvg order={card.order} className="relative h-4 w-4 shrink-0" />
      <span className={`relative min-w-0 flex-1 truncate font-display text-[12px] font-semibold ${props.gilded ? 'text-[#7E5A26]' : 'text-[#3B2A1E]'}`}>
        {props.gilded && <span className="mr-1 text-[#C2913A]" title={GILDED_RULE_TEXT}>✦</span>}
        {card.name}
      </span>
      {card.type === 'unit' ? (
        <span className="relative shrink-0 font-display text-[11px] font-bold">
          <span className="text-[#C0532E]">{card.power ?? 0}</span>
          <span className="text-[#8A7F6C]">/</span>
          <span className="text-[#2E6E9E]">{card.vitality ?? 0}</span>
        </span>
      ) : (
        <span className="relative shrink-0 text-[9px] font-semibold tracking-wider text-[#2E6E9E] uppercase">Spell</span>
      )}
      {card.rarity !== 'common' && (
        <span className="relative h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: RARITY_TEXT[card.rarity] }} title={RARITY_LABEL[card.rarity]} />
      )}
      {countBadge && (
        <span className="relative shrink-0 rounded bg-[rgba(242,234,218,0.9)] px-1.5 font-display text-[11px] font-bold text-[#7E5A26]">{countBadge}</span>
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
      <div
        className="relative h-[60px] shrink-0 overflow-hidden"
        style={{ boxShadow: 'inset 0 0 0 2px rgba(251,248,241,0.9), inset 0 0 0 3.5px rgba(184,138,68,0.7)' }}
      >
        <CardArtSvg card={card} className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#FAF6EC]/50" />
      </div>
      <div className="absolute top-1 left-1 z-10 flex flex-col items-center gap-[3px]">
        <LoomMedallion cost={effectiveCost} base={card.cost} sizePx={26} />
        <AttunementPips card={card} unmet={attunementUnmet} pip={5} />
      </div>
      <OrderEmblemSvg order={card.order} className="absolute top-1 right-1 z-10 h-[18px] w-[18px] drop-shadow" />
      {/* Name + type */}
      <div className="-mt-2.5 flex flex-col items-center gap-[2px] px-1">
        <div
          className={`relative z-10 w-full rounded border px-1 py-[1px] text-center font-display font-bold text-[#3B2A1E] ${
            longName ? 'line-clamp-2 text-[10px] leading-[1.12] break-words' : 'truncate text-[11px] leading-tight'
          }`}
          style={{ borderColor: 'rgba(169,123,58,0.45)', background: 'rgba(251,248,241,0.95)', boxShadow: '0 1px 3px rgba(90,60,30,0.2)' }}
          title={card.name}
        >
          {card.name}
        </div>
        <TypePhasePill card={card} small />
      </div>
      {/* Ability */}
      <div className="flex min-h-0 flex-1 flex-col gap-1 px-1.5 pt-[3px] pb-1">
        <p className={`text-center text-[9.5px] leading-[1.25] text-[#3B2A1E] ${longName ? 'line-clamp-2' : 'line-clamp-3'}`} title={card.abilityText}>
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
      <div
        className="relative h-[104px] shrink-0 overflow-hidden"
        style={{ boxShadow: 'inset 0 0 0 2px rgba(251,248,241,0.9), inset 0 0 0 3.5px rgba(184,138,68,0.7)' }}
      >
        <CardArtSvg card={card} className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#FAF6EC]/60" />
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
          className="relative z-10 w-full truncate rounded-md border px-1.5 py-0.5 text-center font-display text-[12.5px] leading-tight font-bold text-[#3B2A1E] shadow"
          style={{ borderColor: 'rgba(169,123,58,0.5)', background: 'rgba(251,248,241,0.95)' }}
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
        <p className="line-clamp-3 text-[10px] leading-snug text-[#3B2A1E]">{card.abilityText}</p>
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
      <div
        className="relative aspect-[184/96] shrink-0 overflow-hidden"
        style={{ boxShadow: 'inset 0 0 0 2px rgba(251,248,241,0.9), inset 0 0 0 3.5px rgba(184,138,68,0.7)' }}
      >
        <CardArtSvg card={card} className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#FAF6EC]/60" />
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
          className="relative z-10 line-clamp-2 w-full rounded-md border px-1 py-0.5 text-center font-display text-[11.5px] leading-[1.15] font-bold break-words text-[#3B2A1E] shadow"
          style={{ borderColor: 'rgba(169,123,58,0.5)', background: 'rgba(251,248,241,0.95)' }}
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
        <p className="text-[10px] leading-snug text-[#3B2A1E]">{card.abilityText}</p>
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
      <div
        className="relative aspect-[280/150] shrink-0 overflow-hidden"
        style={{ boxShadow: 'inset 0 0 0 2px rgba(251,248,241,0.9), inset 0 0 0 3.5px rgba(184,138,68,0.7)' }}
      >
        <CardArtSvg card={card} className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#FAF6EC]/60" />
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
          <h3 className={`font-display leading-tight font-bold text-[#3B2A1E] ${narrow ? 'text-[15px]' : 'text-lg'}`}>{card.name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <TypePhasePill card={card} />
            <span className="font-display text-[10px] font-bold tracking-widest uppercase" style={{ color: RARITY_TEXT[card.rarity] }}>
              {RARITY_LABEL[card.rarity]}
            </span>
            <span className="font-display text-[10px] font-semibold tracking-wider" style={{ color: meta.primary }}>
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
            <p className={`mt-1 text-[11px] ${attunementUnmet ? 'text-[#9A2B1E]' : 'text-[#735844]'}`}>
              Requires {card.attunementReq} {card.order === 'unbound' ? 'total Attunement (any Orders)' : `${meta.name} Attunement`}.
            </p>
          )}
        </div>
        <KeywordBadges card={card} />
        <div className="rounded-md border px-2.5 py-2" style={{ borderColor: 'rgba(169,123,58,0.3)', background: 'rgba(250,246,236,0.9)' }}>
          <div className="mb-0.5 font-display text-[9px] font-bold tracking-widest text-[#A97B3A] uppercase">{isUnit ? 'Ability' : 'Spell'}</div>
          <p className={`leading-snug text-[#3B2A1E] ${narrow ? 'text-[11.5px]' : 'text-[12.5px]'}`}>{card.abilityText}</p>
        </div>
        <KindleStrip text={card.kindleText} />
        {card.flavorText && <p className={`font-lore leading-snug text-[#2E6E9E] italic ${narrow ? 'text-[13px]' : 'text-[14px]'}`}>“{card.flavorText}”</p>}
        {terms.length > 0 && (
          <div className="flex flex-col gap-1 border-t pt-2" style={{ borderColor: 'rgba(169,123,58,0.25)' }}>
            {terms.map(([term, def]) => (
              <p key={term} className="text-[10.5px] leading-snug text-[#735844]">
                <span className="font-semibold text-[#3B2A1E]">{term}:</span> {def}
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