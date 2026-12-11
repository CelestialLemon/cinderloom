// Cinderloom — the Battlefield: three pedimented Shrine temples, the carved
// marble Sundial, a fanned hand dock and a step-by-step AI playback controller.
// Sunstone Agora light mode: a sunlit travertine & mosaic temple sanctuary with
// weighty stone & mosaic combat motion. Fits a single desktop viewport.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import {
  ATTUNED_ORDERS,
  HAND_CAP,
  MAX_LOOM_CAP,
  RADIANCE_TO_WIN,
  SHRINES,
  SHRINE_NAMES,
  WARDENS,
  chooseAiAction,
  chooseAiMulligan,
  createGame,
  findUnit,
  getCard,
  getCardCost,
  getClaimValue,
  getEffectiveArmor,
  getEffectiveMaxVitality,
  getEffectivePower,
  getLegalActions,
  getShrinePower,
  getWarden,
  hasKeyword,
  isGildedInstance,
  isUnitReady,
  meetsAttunement,
  tryApplyAction,
  type ActionResult,
  type CardInstance,
  type DialPhase,
  type GameAction,
  type GameState,
  type MatchModifiers,
  type PlayerIndex,
  type PlayerState,
  type ShrineId,
  type SlotId,
  type UnitState,
  type Warden,
} from '../../engine';
import { CardArtSvg, LoomIconSvg, ORDER_META, OrderEmblemSvg, RadianceIconSvg, SHRINE_COLORS, ShrineCrestSvg, WardenPortraitSvg, DialPhaseIconSvg, SUNSTONE_WORLD_ART, resolveSunstoneAsset, getShrineArtAsset } from '../../art';
import { musicEngine, soundEngine } from '../../audio';
import { CardView } from '../components/CardView';
import { BowIcon, FlameIcon, HeartIcon, PlayIcon, SearchIcon, ShieldIcon, SparkIcon, SwordIcon } from '../components/UiIcons';
import { TIER_META } from '../hub/TitleHub';
import { loadCoachPrefs, makeId, saveCoachPrefs, type CoachPrefs, type MatchRecord } from '../storage';
import { learnedCoachTips, pickCoachTip, type CoachContext, type CoachTip } from './coach';
import {
  DIAL_LABEL,
  accumulateStats,
  describeEvents,
  emptyStats,
  type Callout,
  type ChronicleEntry,
  type EnemyReveal,
  type MatchStats,
} from './chronicle';
import { BattleSettingsButton } from './BattleSettings';
import { fxAttr } from './fx/anchors';
import { fxDirector, useFxHold } from './fx/director';
import { AmbientBoard, FxOverlay } from './fx/FxLayer';
import { useAnimMode } from './fx/settings';
import { MatchSummaryModal } from './MatchSummaryModal';
import { MulliganOverlay } from './MulliganOverlay';
import { SundialWidget, DIAL_COLOR } from './SundialWidget';
import { CalloutTag, UnitTile, previewStrike, previewVolley, type CombatPreview, type UnitCallout, type UnitTargetKind } from './UnitTile';

export interface BattlefieldScreenProps {
  playerDeck: string[];
  playerDeckName: string;
  wardenId: string;
  mode: 'quick' | 'draft' | 'trial';
  /** Match seed; defaults to a time-based seed. */
  seed?: number;
  /** Optional match modifiers (Sanctum Trial relics / Ascendant bout). */
  modifiers?: MatchModifiers;
  /** Sanctum Trial bout: replaces Rematch / Next Warden with a single Continue. */
  trial?: TrialBoutInfo;
  onMatchComplete: (record: MatchRecord) => void;
  onRematch: () => void;
  onNextWarden: (wardenId: string) => void;
  onExit: () => void;
  onOpenRules: () => void;
}

export interface TrialBoutInfo {
  /** e.g. "Bout 2 of 5". */
  label: string;
  ascendant: boolean;
  /** Relic names + rules text, shown in the header chip's tooltip. */
  relicSummary: string[];
  /** What forfeiting this bout costs (shown in the leave confirmation). */
  forfeitNote: string;
  onContinue: () => void;
}

type Selection =
  | { kind: 'none' }
  | { kind: 'kindle' }
  | { kind: 'hand'; instanceId: string }
  | { kind: 'deployTarget'; instanceId: string; shrine: ShrineId; slot: SlotId; targetIds: string[] }
  | { kind: 'unit'; unitId: string; mode: 'strike' | 'volley' };

type InspectRef = { kind: 'hand'; instanceId: string } | { kind: 'unit'; unitId: string } | { kind: 'card'; cardId: string };

type PileTab = 'myDiscard' | 'myKindle' | 'foeDiscard' | 'foeKindle';

const ME: PlayerIndex = 0;
const FOE: PlayerIndex = 1;
/** Pause before each Warden action (ms), so its turn can be followed step by step. */
const AI_DELAY: Readonly<Record<1 | 2, number>> = { 1: 750, 2: 300 };
/** Breath after a Warden action's animations finish before its next move (ms). */
const AI_FX_GAP: Readonly<Record<1 | 2, number>> = { 1: 320, 2: 110 };
/** Animation time scale for the Warden's turn at each playback speed. */
const AI_FX_SCALE: Readonly<Record<1 | 2, number>> = { 1: 1, 2: 0.6 };
/** Delay per Warden action while the player has skipped the rest of its turn. */
const AI_SKIP_DELAY = 30;
/** Safety valve: force the AI to end its turn after this many actions. */
const AI_STEP_LIMIT = 60;
const CALLOUT_MS = 1700;
/** Extra mount time for Sundial / Triad banners (their CSS animation can be delayed to the FX beat). */
const BANNER_EXTRA_MS = 2600;
/** When a Triad and a Sundial turn land in one batch (Reduced mode), the dial banner follows the Triad one. */
const BANNER_QUEUE_MS = 1500;
const isBanner = (c: Callout): boolean => c.kind === 'dial' || c.kind === 'triad';
/** How long the Warden's end-of-turn recap stays in the action strip. */
const WARDEN_RECAP_MS = 3200;

const BLESSINGS: Readonly<Record<ShrineId, { label: string; tip: string; color: string }>> = {
  verdant: { label: 'Mend', tip: 'Blessing — Mend: when you score this Shrine, heal your units here by 1.', color: '#6B7A3A' },
  crown: { label: 'Surge', tip: 'Blessing — Surge: when you score this Shrine, gain +1 Loom next turn.', color: '#C2913A' },
  cinder: { label: 'Scorch', tip: 'Blessing — Scorch: when you score this Shrine, deal 1 damage to an enemy at the Crown Spire or Cinder Vault.', color: '#C0532E' },
};

const SLOT_NAME: Readonly<Record<SlotId, string>> = { vanguard: 'Vanguard', sanctum: 'Sanctum' };

/** Phase-reactive daylight veil: always light mode, never dark. */
const DAYLIGHT: Readonly<Record<DialPhase, string>> = {
  dawn: 'radial-gradient(120% 95% at 12% 8%, rgba(250, 178, 130, 0.24), transparent 62%)',
  zenith: 'radial-gradient(130% 100% at 50% 0%, rgba(255, 252, 232, 0.36), transparent 68%)',
  eclipse: 'radial-gradient(120% 95% at 88% 12%, rgba(206, 160, 196, 0.26), transparent 62%)',
};

function channelDescription(state: GameState, u: UnitState): string {
  const def = getCard(u.cardId);
  if (def.effects.channel) return def.abilityText;
  const front = state.players[u.owner].board[u.shrine].vanguard;
  return front ? `${getCard(front.cardId).name} gains +1/+1 this turn.` : 'Heal 1 and gain +1 Power this turn.';
}

// ---------------------------------------------------------------- small HUD pieces

/** 24-tile mosaic Radiance track with a carved Cinzel numeric readout. */
function RadianceBar({ value, seat, tone, callouts, compact }: { value: number; seat: PlayerIndex; tone: 'player' | 'enemy'; callouts: Callout[]; compact?: boolean }) {
  // The bar and number lag behind while Radiance motes are in flight (the title always tells the truth).
  const shown = useFxHold(`radiance:${seat}`, value);
  const lit = tone === 'player' ? 'terracotta' : 'azure';
  return (
    <div className={`relative flex items-center gap-1.5 ${compact ? 'w-[190px]' : 'w-[220px]'}`} title={`${value} / ${RADIANCE_TO_WIN} Radiance`} {...fxAttr.radiance(seat)}>
      <RadianceIconSvg className={`h-5 w-5 shrink-0 ${tone === 'player' ? 'text-[#C2913A]' : 'text-[#8E5A7A]'}`} />
      <div className="agora-tessera-track flex-1">
        {Array.from({ length: RADIANCE_TO_WIN }, (_, i) => (
          <span key={i} className="agora-tessera" data-lit={i < shown ? lit : undefined} />
        ))}
      </div>
      <span className="w-[46px] shrink-0 origin-right text-right font-display text-[13px] font-bold text-[#3B2A1E]" {...fxAttr.radianceNum(seat)}>
        {shown}
        <span className="text-[10px] text-[#8A7F6C]">/{RADIANCE_TO_WIN}</span>
      </span>
      {callouts.map((c, i) =>
        c.kind === 'radiance' ? (
          <span
            key={c.id}
            className={`animate-callout pointer-events-none absolute top-0 left-1/2 z-40 rounded-md border px-1.5 font-display text-[13px] font-bold whitespace-nowrap shadow-lg ${
              tone === 'player' ? 'border-[#C2913A] bg-[#F7E09E] text-[#3B2A1E]' : 'border-[#8E5A7A] bg-[#D7B8CE] text-[#3B2A1E]'
            }`}
            style={{ animationDelay: `${i * 140}ms` }}
          >
            +{c.amount} <SparkIcon className="h-3 w-3" />
          </span>
        ) : null,
      )}
    </div>
  );
}

/** Stamped bronze Drachma Loom coins in a carved travertine tray. */
function LoomOrbs({ player, seat }: { player: PlayerState; seat: PlayerIndex }) {
  // Kindling holds the old Loom on screen until its embers reach the gauge.
  const [current, max] = useFxHold<[number, number]>(`loom:${seat}`, [player.currentLoom, player.maxLoom]);
  const total = Math.min(MAX_LOOM_CAP + 3, Math.max(max, current));
  return (
    <div className="flex items-center gap-1" title={`Loom ${player.currentLoom} / ${player.maxLoom}${player.surgeLoom ? ` · +${player.surgeLoom} Surge next turn` : ''}`}>
      <span className="inline-flex shrink-0" {...fxAttr.loom(seat)}>
        <LoomIconSvg className="h-4 w-4 shrink-0 text-[#2E6E9E]" />
      </span>
      <div
        className="flex items-center gap-[3px] rounded-full border px-1.5 py-[3px]"
        style={{ borderColor: 'rgba(169,123,58,0.35)', background: 'linear-gradient(180deg, #EAE0CC, #F2EADA)', boxShadow: 'inset 0 1px 3px rgba(59,42,30,0.18)' }}
      >
        {Array.from({ length: total }, (_, i) => {
          const filled = i < current;
          return (
            <span
              key={i}
              className={`h-3 w-3 rounded-full transition-all duration-300 ${filled ? 'agora-drachma' : ''}`}
              style={
                filled
                  ? undefined
                  : { background: 'radial-gradient(circle at 40% 35%, #D8CBB0, #C4B494)', border: '1px solid rgba(169,123,58,0.3)', boxShadow: 'inset 0 1px 2px rgba(59,42,30,0.25)' }
              }
            />
          );
        })}
      </div>
      <span className="font-display text-[12px] font-bold text-[#3B2A1E]">
        {current}/{max}
      </span>
      {player.surgeLoom > 0 && (
        <span className="rounded-full border px-1.5 text-[9.5px] font-bold" style={{ borderColor: 'rgba(46,110,158,0.5)', background: 'rgba(46,110,158,0.12)', color: '#2E6E9E' }}>
          +{player.surgeLoom} Surge
        </span>
      )}
    </div>
  );
}

function AttunementGems({ player, seat, small }: { player: PlayerState; seat: PlayerIndex; small?: boolean }) {
  return (
    <div className="flex items-center gap-1.5" title="Order Attunement (raised by Kindling cards of that Order)">
      {ATTUNED_ORDERS.map((o) => {
        const n = player.attunement[o];
        return (
          <span key={o} className={`flex items-center gap-0.5 ${n === 0 ? 'opacity-40' : ''}`} title={`${ORDER_META[o].name} Attunement ${n}`} {...fxAttr.attune(seat, o)}>
            <OrderEmblemSvg order={o} className={small ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
            <span className="font-display text-[11px] font-bold" style={{ color: ORDER_META[o].accent }}>
              {n}
            </span>
          </span>
        );
      })}
    </div>
  );
}

function PileCount({ label, value, onClick, title }: { label: string; value: number; onClick?: () => void; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="agora-btn-marble flex flex-col items-center rounded-md px-1.5 py-[1px] leading-none enabled:hover:brightness-105 disabled:cursor-default"
      title={title ?? label}
    >
      <span className="font-display text-[12px] font-bold text-[#3B2A1E]">{value}</span>
      <span className="text-[8px] tracking-wider text-[#8A7F6C] uppercase">{label}</span>
    </button>
  );
}

function IconButton({ onClick, title, children, active }: { onClick: () => void; title: string; children: ReactNode; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      data-active={active || undefined}
      className="pill-toggle flex h-7 min-w-7 items-center justify-center rounded-full px-2 font-display text-[11px] font-bold"
    >
      {children}
    </button>
  );
}

function ActionButton({ onClick, children, tone = 'marble', title, disabled }: { onClick: () => void; children: ReactNode; tone?: 'marble' | 'terracotta' | 'bronze' | 'azure'; title?: string; disabled?: boolean }) {
  const cls = tone === 'terracotta' ? 'agora-btn-terracotta' : tone === 'bronze' ? 'agora-btn-bronze' : tone === 'azure' ? 'agora-btn-marble' : 'agora-btn-marble';
  const azure = tone === 'azure' ? { borderColor: 'rgba(46,110,158,0.6)', color: '#2E6E9E' } : undefined;
  return (
    <button type="button" onClick={onClick} title={title} disabled={disabled} className={`${cls} max-w-[300px] shrink-0 truncate rounded-lg px-2.5 py-1 text-[11.5px] font-semibold disabled:opacity-40`} style={azure}>
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- pile viewer

function PileViewer({ game, warden, tab, setTab, onClose, onInspect }: { game: GameState; warden: Warden; tab: PileTab; setTab: (t: PileTab) => void; onClose: () => void; onInspect: (cardId: string | null) => void }) {
  const piles: Record<PileTab, { label: string; cards: CardInstance[] }> = {
    myDiscard: { label: 'Your Discard', cards: game.players[ME].discard },
    myKindle: { label: 'Your Kindled', cards: game.players[ME].kindlePile },
    foeDiscard: { label: `${warden.name} Discard`, cards: game.players[FOE].discard },
    foeKindle: { label: `${warden.name} Kindled`, cards: game.players[FOE].kindlePile },
  };
  const cards = piles[tab].cards;
  return (
    <div className="absolute inset-0 z-40 flex animate-fade-in items-center justify-center p-6 backdrop-blur-sm" style={{ background: 'rgba(59, 42, 30, 0.35)' }} onClick={onClose}>
      <div className="agora-panel flex max-h-[80%] w-full max-w-[640px] animate-pop-in flex-col gap-3 rounded-2xl p-4" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Card piles">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-[15px] font-bold tracking-widest text-[#3B2A1E] uppercase">Kindle &amp; Discard Piles</h3>
          <button type="button" onClick={onClose} className="agora-btn-marble rounded-full px-3 py-1 text-[12px]">
            Close (Esc)
          </button>
        </div>
        <div className="flex flex-wrap gap-1">
          {(Object.keys(piles) as PileTab[]).map((t) => (
            <button key={t} type="button" data-active={tab === t} onClick={() => setTab(t)} className="pill-toggle rounded-full px-3 py-1 font-display text-[11px] font-semibold">
              {piles[t].label} ({piles[t].cards.length})
            </button>
          ))}
        </div>
        <div className="grid min-h-[80px] grid-cols-2 gap-1.5 overflow-y-auto pr-1">
          {cards.length === 0 && <p className="col-span-2 py-6 text-center font-lore text-[15px] text-[#8A7F6C] italic">This pile is empty.</p>}
          {[...cards].reverse().map((c) => (
            <CardView key={c.instanceId} card={getCard(c.cardId)} size="compact" onMouseEnter={() => onInspect(c.cardId)} onMouseLeave={() => onInspect(null)} />
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- chronicle

const TONE_CLASS: Readonly<Record<ChronicleEntry['tone'], string>> = {
  system: 'text-[#8A7F6C]',
  player: 'text-[#3B2A1E]',
  enemy: 'text-[#8E5A7A]',
  combat: 'text-[#C0532E]',
  radiance: 'text-[#C2913A]',
  dial: 'text-[#8E5A7A]',
  death: 'text-[#9A2B1E]',
  victory: 'text-[#C2913A] font-bold',
};

/** Rich two-line preview of the Warden's latest card (never truncates long names). */
function RevealCard({ cardId, onClick, onMouseEnter, onMouseLeave }: { cardId: string; onClick: () => void; onMouseEnter: () => void; onMouseLeave: () => void }) {
  const def = getCard(cardId);
  const meta = ORDER_META[def.order];
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      aria-label={`Inspect ${def.name}`}
      title={`${def.name} — ${def.abilityText}`}
      className="group relative flex w-full flex-col overflow-hidden rounded-lg border text-left transition-colors hover:brightness-105"
      style={{ borderColor: def.rarity === 'mythic' ? '#B88A44' : 'rgba(169,123,58,0.4)', background: `linear-gradient(180deg, ${meta.primary}22, #FBF8F1 70%)` }}
      data-testid="enemy-reveal-card"
    >
      <div className="relative h-[34px] w-full overflow-hidden [@media(max-height:780px)]:hidden">
        <CardArtSvg card={def} className="h-full w-full opacity-90 transition-transform duration-300 group-hover:scale-105" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-[#FBF8F1]" />
        <OrderEmblemSvg order={def.order} className="absolute top-1 right-1 h-5 w-5 drop-shadow" />
      </div>
      <div className="relative -mt-3 flex items-start gap-1.5 px-1.5 pb-1.5 [@media(max-height:780px)]:mt-0 [@media(max-height:780px)]:pt-1.5">
        <span
          className="agora-drachma flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full font-display text-[11.5px] font-bold text-[#3B2A1E]"
          title={`Loom cost ${def.cost}`}
        >
          {def.cost}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-[3px]">
          <span className="line-clamp-2 font-display text-[11.5px] leading-[1.2] font-bold break-words text-[#3B2A1E]">{def.name}</span>
          {def.type === 'unit' ? (
            <span className="flex items-center gap-1.5 font-display text-[10.5px] font-bold">
              <span className="inline-flex items-center gap-0.5 text-[#C0532E]" title="Power">
                <SwordIcon className="h-3 w-3" />
                {def.power ?? 0}
              </span>
              <span className="inline-flex items-center gap-0.5 text-[#52642B]" title="Vitality">
                <HeartIcon className="h-3 w-3" />
                {def.vitality ?? 0}
              </span>
              {(def.armor ?? 0) > 0 && (
                <span className="inline-flex items-center gap-0.5 text-[#735844]" title="Armor">
                  <ShieldIcon className="h-3 w-3" />
                  {def.armor}
                </span>
              )}
              <span className="ml-auto text-[9px] tracking-wider text-[#8A7F6C] uppercase">Unit</span>
            </span>
          ) : (
            <span className="text-[9px] font-semibold tracking-wider text-[#2E6E9E] uppercase">Spell · {meta.name}</span>
          )}
        </div>
      </div>
    </button>
  );
}

function Chronicle({ entries, grow }: { entries: ChronicleEntry[]; grow: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries.length, grow]);
  return (
    <div className={`agora-panel flex min-h-0 flex-col rounded-xl ${grow ? 'flex-1' : 'h-[132px] shrink-0'}`}>
      <div className="flex items-center justify-between border-b px-2.5 py-1" style={{ borderColor: 'rgba(169,123,58,0.25)' }}>
        <span className="font-display text-[10.5px] font-bold tracking-widest text-[#C2913A] uppercase">Battle Chronicle</span>
        <span className="text-[9px] text-[#8A7F6C]">{entries.length} entries</span>
      </div>
      <div ref={ref} className="min-h-0 flex-1 overflow-y-auto px-2.5 py-1.5">
        {entries.length === 0 && <p className="font-lore text-[13px] text-[#8A7F6C] italic">The Shrines wait in silence…</p>}
        {entries.map((e) =>
          e.tone === 'system' && e.text.startsWith('Turn ') ? (
            <div key={e.id} className="mt-1.5 mb-0.5 flex items-center gap-1.5 text-[9.5px] font-bold tracking-wider text-[#A97B3A] uppercase">
              <span className="h-px flex-1" style={{ background: 'rgba(169,123,58,0.35)' }} />
              {e.text}
              <span className="h-px flex-1" style={{ background: 'rgba(169,123,58,0.35)' }} />
            </div>
          ) : (
            <p key={e.id} className={`text-[11px] leading-snug ${TONE_CLASS[e.tone]}`}>
              <span className="mr-1 text-[9px] text-[#8A7F6C]">T{e.turn}</span>
              {e.text}
            </p>
          ),
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- end-of-turn projection

/** What the active player would score by ending the turn right now (read from a dry-run of `end_turn`). */
interface TurnProjection {
  player: PlayerIndex;
  /** Radiance scored at each Shrine the player would control. */
  shrines: Partial<Record<ShrineId, number>>;
  triad: number;
  /** Every Radiance gain in the end-of-turn step (Shrines, Triad, abilities). */
  total: number;
  wins: boolean;
}

function projectEndOfTurn(game: GameState): TurnProjection | null {
  if (game.phase !== 'playing') return null;
  const res = tryApplyAction(game, { type: 'end_turn' });
  if (!res) return null;
  const who = game.activePlayer;
  const out: TurnProjection = { player: who, shrines: {}, triad: 0, total: 0, wins: false };
  let scoring: ShrineId | null = null;
  for (const e of res.events) {
    if (e.type === 'TURN_ENDED') break;
    if (e.type === 'SHRINE_SCORED') scoring = e.player === who ? e.shrine : null;
    else if (e.type === 'RADIANCE_GAINED' && e.player === who) {
      out.total += e.amount;
      if (e.source === 'shrine' && scoring) out.shrines[scoring] = (out.shrines[scoring] ?? 0) + e.amount;
      if (e.source === 'triad') out.triad += e.amount;
    } else if (e.type === 'GAME_OVER') out.wins = e.winner === who;
  }
  return out;
}

// ---------------------------------------------------------------- coach panel

function CoachPanel({ tip, onDismiss, onDisable }: { tip: CoachTip; onDismiss: () => void; onDisable: () => void }) {
  return (
    <div
      key={tip.id}
      className="relative shrink-0 animate-pop-in rounded-xl border p-2"
      style={{ borderColor: 'rgba(194,145,58,0.55)', background: 'linear-gradient(180deg, #FBF3E0, #F2EADA)', boxShadow: '0 0 16px -6px rgba(217,164,64,0.5)' }}
      role="note"
      aria-label={`Tip: ${tip.title}`}
      data-testid="coach-tip"
    >
      <div className="flex items-center gap-1.5">
        <SparkIcon className="h-3.5 w-3.5 shrink-0 text-[#C2913A]" />
        <span className="font-display text-[11.5px] font-bold tracking-wider text-[#3B2A1E]">{tip.title}</span>
      </div>
      <p className="mt-1 text-[11.5px] leading-snug text-[#735844]">{tip.text}</p>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <button type="button" onClick={onDisable} className="text-[10px] text-[#8A7F6C] underline-offset-2 hover:text-[#3B2A1E] hover:underline">
          Turn off tips
        </button>
        <button type="button" onClick={onDismiss} className="agora-btn-bronze rounded-full px-3 py-0.5 text-[11px] font-semibold">
          Got it
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- screen

export function BattlefieldScreen({
  playerDeck,
  playerDeckName,
 wardenId,
  mode,
  seed,
  modifiers,
  trial,
  onMatchComplete,
  onRematch,
  onNextWarden,
  onExit,
  onOpenRules,
}: BattlefieldScreenProps): ReactElement {
  const warden: Warden = getWarden(wardenId) ?? WARDENS[0]!;
  const wardenIdx = WARDENS.findIndex((w) => w.id === warden.id);
  const nextWarden = wardenIdx >= 0 ? (WARDENS[wardenIdx + 1] ?? null) : null;

  const [game, setGame] = useState<GameState>(() =>
    createGame({
      seed: seed ?? (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0,
      decks: [[...playerDeck], [...warden.deck]],
      playerNames: ['You', warden.name],
      modifiers,
    }),
  );
  const [stats, setStats] = useState<MatchStats>(emptyStats);
  const [chronicle, setChronicle] = useState<ChronicleEntry[]>([]);
  const [callouts, setCallouts] = useState<Callout[]>([]);
  const [reveal, setReveal] = useState<EnemyReveal | null>(null);
  const [selection, setSelection] = useState<Selection>({ kind: 'none' });
  const [hover, setHover] = useState<InspectRef | null>(null);
  const [pinned, setPinned] = useState<InspectRef | null>(null);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [pileTab, setPileTab] = useState<PileTab | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [coach, setCoach] = useState<CoachPrefs>(() => loadCoachPrefs());
  /** Turn number whose remaining Warden actions the player chose to skip through. */
  const [skipTurn, setSkipTurn] = useState<number | null>(null);
  /** What the Warden's final move resolved (holds, Resonance, Triad…), echoed briefly after its turn ends. */
  const [wardenRecap, setWardenRecap] = useState<{ id: number; text: string } | null>(null);

  const idRef = useRef(1);
  const aiStepRef = useRef(0);
  const recordedRef = useRef(false);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  // Clear every pending callout / VFX timer on unmount (rematch remounts the screen).
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const t of timers) clearTimeout(t);
      timers.clear();
    };
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timersRef.current.delete(t);
      fn();
    }, ms);
    timersRef.current.add(t);
  }, []);

  /**
   * Fold one action's result into the screen: FX + audio, chronicle, callouts,
   * stats. The FX director snapshots the pre-action DOM here and plays the
   * timeline after React commits (see the layout effect below); the game state
   * itself is never delayed, so input stays live.
   */
  const commit = useCallback(
    (before: GameState, res: ActionResult, fx: { instant?: boolean; scale?: number } = {}) => {
      fxDirector.prepare(before, res.events, { perspective: ME, instant: fx.instant, scale: fx.scale, names: ['You', warden.name] });
      const batch = describeEvents(res.events, before, res.state, idRef.current, { names: ['You', warden.name], perspective: ME });
      idRef.current = batch.nextId;
      setGame(res.state);
      setStats((s) => accumulateStats(s, res.events));
      if (batch.entries.length) setChronicle((c) => [...c, ...batch.entries].slice(-160));
      if (batch.callouts.length) {
        const ids = new Set(batch.callouts.filter((c) => !isBanner(c)).map((c) => c.id));
        const bannerIds = new Set(batch.callouts.filter(isBanner).map((c) => c.id));
        setCallouts((c) => [...c, ...batch.callouts]);
        later(() => setCallouts((c) => c.filter((x) => !ids.has(x.id))), CALLOUT_MS);
        // Banners may wait for their FX beat (or queue behind a Triad banner): keep them mounted longer.
        if (bannerIds.size) later(() => setCallouts((c) => c.filter((x) => !bannerIds.has(x.id))), CALLOUT_MS + BANNER_EXTRA_MS);
      }
      if (batch.reveal) setReveal(batch.reveal);
      return batch.entries;
    },
    [warden.name, later],
  );

  // Play the prepared FX timeline once the post-action DOM is laid out (before paint).
  useLayoutEffect(() => {
    fxDirector.run();
  }, [game]);
  // Leaving the battle (or a rematch remount) drops every in-flight effect.
  useEffect(() => () => fxDirector.settle(), []);

  const animMode = useAnimMode();

  // Ambient music follows the Sundial; it only starts after a user gesture.
  useEffect(() => {
    musicEngine.start(game.dial);
    return () => musicEngine.stop();
  }, []);
  useEffect(() => {
    musicEngine.setMood(game.dial);
  }, [game.dial]);

  const myTurn = game.phase === 'playing' && game.activePlayer === ME;
  const legal = useMemo<GameAction[]>(() => (myTurn ? getLegalActions(game) : []), [game, myTurn]);
  const me = game.players[ME];
  const foe = game.players[FOE];

  const flash = useCallback(
    (msg: string) => {
      setNotice(msg);
      later(() => setNotice((n) => (n === msg ? null : n)), 1800);
    },
    [later],
  );

  const dispatch = useCallback(
    (action: GameAction) => {
      if (!myTurn) return;
      soundEngine.resume();
      const res = tryApplyAction(game, action);
      if (!res) {
        flash('That move is not legal right now.');
        return;
      }
      commit(game, res);
      setSelection({ kind: 'none' });
      setPinned(null);
    },
    [game, myTurn, commit, flash],
  );

  // ------------------------------------------------ AI playback controller
  useEffect(() => {
    if (game.activePlayer === ME) aiStepRef.current = 0;
    if (game.phase !== 'playing' || game.activePlayer !== FOE) return;
    let cancelled = false;
    const skipping = skipTurn === game.turnNumber;
    // Let the previous move's animations land before the Warden acts again.
    const wait = skipping ? AI_SKIP_DELAY : Math.max(AI_DELAY[speed], fxDirector.remainingMs() + AI_FX_GAP[speed]);
    const timer = setTimeout(() => {
      if (cancelled) return;
      aiStepRef.current += 1;
      let action: GameAction = { type: 'end_turn' };
      if (aiStepRef.current <= AI_STEP_LIMIT) {
        try {
          action = chooseAiAction(game, warden.tier, (game.seed + aiStepRef.current * 7919 + game.turnNumber * 104729) >>> 0);
        } catch {
          action = { type: 'end_turn' };
        }
      }
      const res = tryApplyAction(game, action) ?? tryApplyAction(game, { type: 'end_turn' });
      if (!res || cancelled) return;
      const entries = commit(game, res, skipping ? { instant: true } : { scale: AI_FX_SCALE[speed] });
      // The turn just passed back: the narration bar is about to vanish, so keep the
      // Warden's end-of-turn resolution (Shrine holds, Resonance, Triad) readable for a moment.
      if (res.state.phase === 'playing' && res.state.activePlayer === ME) {
        const notable = entries.filter((e) => e.turn === game.turnNumber && e.tone !== 'system').map((e) => e.text);
        if (notable.length) {
          const id = Date.now();
          setWardenRecap({ id, text: notable.slice(-3).join(' · ') });
          later(() => setWardenRecap((r) => (r?.id === id ? null : r)), WARDEN_RECAP_MS);
        }
      }
    }, wait);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [game, speed, skipTurn, warden.tier, commit, later]);

  // ------------------------------------------------ match end
  useEffect(() => {
    if (game.phase !== 'gameover' || recordedRef.current) return;
    recordedRef.current = true;
    onMatchComplete({
      id: makeId('match'),
      timestamp: Date.now(),
      playerDeckName,
      wardenId: warden.id,
      won: game.winner === ME,
      turns: game.turnNumber,
      playerRadiance: game.players[ME].radiance,
      aiRadiance: game.players[FOE].radiance,
      mode,
    });
  }, [game, onMatchComplete, playerDeckName, warden.id, mode]);

  useEffect(() => {
    if (game.phase !== 'gameover') return;
    setSelection({ kind: 'none' });
    // Let the final scoring beat (motes, Triad beams) land before the summary.
    const t = setTimeout(() => setShowSummary(true), Math.max(1100, fxDirector.remainingMs() + 700));
    return () => clearTimeout(t);
  }, [game.phase]);

  // Drop the selection whenever the turn passes.
  useEffect(() => {
    if (!myTurn) setSelection({ kind: 'none' });
  }, [myTurn]);

  // ------------------------------------------------ keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setSelection({ kind: 'none' });
      setPinned(null);
      setPileTab(null);
      setConfirmLeave(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ------------------------------------------------ mulligan
  const confirmMulligan = (ids: string[]) => {
    const r1 = tryApplyAction(game, { type: 'mulligan', playerIndex: ME, cardInstanceIds: ids });
    if (!r1) return;
    const aiIds = chooseAiMulligan(r1.state, FOE, warden.tier);
    const r2 = tryApplyAction(r1.state, { type: 'mulligan', playerIndex: FOE, cardInstanceIds: aiIds }) ?? tryApplyAction(r1.state, { type: 'mulligan', playerIndex: FOE, cardInstanceIds: [] });
    if (!r2) {
      commit(game, r1);
      return;
    }
    commit(game, { state: r2.state, events: [...r1.events, ...r2.events] });
  };

  // ------------------------------------------------ derived selection info
  const selHand = selection.kind === 'hand' || selection.kind === 'deployTarget' ? me.hand.find((c) => c.instanceId === selection.instanceId) ?? null : null;
  const selHandDef = selHand ? getCard(selHand.cardId) : null;
  const handPlays = useMemo(
    () => (selHand ? legal.filter((a) => (a.type === 'play_unit' || a.type === 'play_spell') && a.cardInstanceId === selHand.instanceId) : []),
    [legal, selHand],
  );
  const deploySlots = useMemo(() => {
    const m = new Map<string, Extract<GameAction, { type: 'play_unit' }>[]>();
    if (selection.kind !== 'hand') return m;
    for (const a of handPlays) {
      if (a.type !== 'play_unit') continue;
      const k = `${a.shrine}:${a.slot}`;
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return m;
  }, [handPlays, selection.kind]);
  const spellPlays = handPlays.filter((a): a is Extract<GameAction, { type: 'play_spell' }> => a.type === 'play_spell');
  const spellUnitTargets = new Set(spellPlays.flatMap((a) => (a.target?.kind === 'unit' ? [a.target.unitId] : [])));
  const spellShrineTargets = new Set(spellPlays.flatMap((a) => (a.target?.kind === 'shrine' ? [a.target.shrine] : [])));
  const untargetedSpell = spellPlays.find((a) => !a.target) ?? null;
  const canKindleSel = !!selHand && legal.some((a) => a.type === 'kindle' && a.cardInstanceId === selHand.instanceId);

  const selUnit = selection.kind === 'unit' ? findUnit(game, selection.unitId) : null;
  const unitActions = useMemo(
    () => (selUnit ? legal.filter((a) => 'unitId' in a && a.unitId === selUnit.instanceId) : []),
    [legal, selUnit],
  );
  const strikeAction = unitActions.find((a): a is Extract<GameAction, { type: 'strike' }> => a.type === 'strike') ?? null;
  const volleyActions = unitActions.filter((a): a is Extract<GameAction, { type: 'volley' }> => a.type === 'volley');
  const claimAction = unitActions.find((a) => a.type === 'claim') ?? null;
  const channelAction = unitActions.find((a) => a.type === 'channel') ?? null;
  const marchActions = unitActions.filter((a): a is Extract<GameAction, { type: 'march' }> => a.type === 'march');
  const unitMode = selection.kind === 'unit' ? (selection.mode === 'volley' && volleyActions.length > 0 ? 'volley' : strikeAction ? 'strike' : volleyActions.length ? 'volley' : 'strike') : 'strike';

  const unitHasActions = (u: UnitState): boolean => myTurn && u.owner === ME && legal.some((a) => 'unitId' in a && a.unitId === u.instanceId);

  // ------------------------------------------------ interactions
  const clickHandCard = (c: CardInstance) => {
    if (!myTurn) {
      setPinned({ kind: 'hand', instanceId: c.instanceId });
      return;
    }
    if (selection.kind === 'kindle') {
      dispatch({ type: 'kindle', cardInstanceId: c.instanceId });
      return;
    }
    soundEngine.play('uiClick');
    if ((selection.kind === 'hand' || selection.kind === 'deployTarget') && selection.instanceId === c.instanceId) setSelection({ kind: 'none' });
    else setSelection({ kind: 'hand', instanceId: c.instanceId });
  };

  const clickUnit = (u: UnitState) => {
    if (selection.kind === 'deployTarget' && selection.targetIds.includes(u.instanceId)) {
      dispatch({ type: 'play_unit', cardInstanceId: selection.instanceId, shrine: selection.shrine, slot: selection.slot, targetId: u.instanceId });
      return;
    }
    if (selection.kind === 'hand' && spellUnitTargets.has(u.instanceId)) {
      const a = spellPlays.find((x) => x.target?.kind === 'unit' && x.target.unitId === u.instanceId);
      if (a) dispatch(a);
      return;
    }
    if (selection.kind === 'unit' && selUnit && u.owner === FOE) {
      const volley = volleyActions.find((a) => a.targetUnitId === u.instanceId);
      if (unitMode === 'strike' && strikeAction?.targetUnitId === u.instanceId) return dispatch(strikeAction);
      if (unitMode === 'volley' && volley) return dispatch(volley);
      if (strikeAction?.targetUnitId === u.instanceId) return dispatch(strikeAction);
      if (volley) return dispatch(volley);
    }
    if (unitHasActions(u)) {
      soundEngine.play('uiClick');
      if (selection.kind === 'unit' && selection.unitId === u.instanceId) setSelection({ kind: 'none' });
      else setSelection({ kind: 'unit', unitId: u.instanceId, mode: 'strike' });
      return;
    }
    setPinned({ kind: 'unit', unitId: u.instanceId });
  };

  const clickSlot = (shrine: ShrineId, slot: SlotId) => {
    if (selection.kind === 'hand') {
      const acts = deploySlots.get(`${shrine}:${slot}`);
      if (!acts || acts.length === 0) return;
      const plain = acts.find((a) => !a.targetId);
      if (plain) return dispatch(plain);
      setSelection({ kind: 'deployTarget', instanceId: selection.instanceId, shrine, slot, targetIds: acts.map((a) => a.targetId!) });
      return;
    }
    if (selection.kind === 'unit') {
      const m = marchActions.find((a) => a.destShrine === shrine && a.destSlot === slot);
      if (m) dispatch(m);
    }
  };

  const clickNexus = (shrine: ShrineId) => {
    if (selection.kind !== 'hand' || !spellShrineTargets.has(shrine)) return;
    const a = spellPlays.find((x) => x.target?.kind === 'shrine' && x.target.shrine === shrine);
    if (a) dispatch(a);
  };

  const cancel = () => {
    setSelection({ kind: 'none' });
    setPinned(null);
  };

  // ------------------------------------------------ board target helpers
  const targetFor = (u: UnitState): UnitTargetKind | null => {
    if (selection.kind === 'deployTarget') return selection.targetIds.includes(u.instanceId) ? 'deploy' : null;
    if (selection.kind === 'hand') return spellUnitTargets.has(u.instanceId) ? 'spell' : null;
    if (selection.kind === 'unit' && selUnit) {
      if (unitMode === 'strike' && strikeAction?.targetUnitId === u.instanceId) return 'strike';
      if (unitMode === 'volley' && volleyActions.some((a) => a.targetUnitId === u.instanceId)) return 'volley';
    }
    return null;
  };
  const previewFor = (u: UnitState, t: UnitTargetKind | null): CombatPreview | null => {
    if (!selUnit || !t) return null;
    if (t === 'strike') return previewStrike(game, selUnit, u);
    if (t === 'volley') return previewVolley(selUnit, u);
    return null;
  };

  // In Full animation mode the FX layer draws damage numbers, Blocked, Aegis and deaths itself.
  const fxOwnsTone = (tone: UnitCallout['tone']): boolean => animMode === 'full' && (tone === 'damage' || tone === 'blocked' || tone === 'aegis' || tone === 'death');
  const unitCallouts = (unitId: string): UnitCallout[] =>
    callouts.filter((c): c is UnitCallout => c.kind === 'unit' && c.unitId === unitId && c.tone !== 'death' && !fxOwnsTone(c.tone));
  const deathCallouts = (owner: PlayerIndex, shrine: ShrineId, slot: SlotId): UnitCallout[] =>
    callouts.filter((c): c is UnitCallout => c.kind === 'unit' && c.tone === 'death' && !fxOwnsTone(c.tone) && c.pos?.owner === owner && c.pos.shrine === shrine && c.pos.slot === slot);

  const playerLeadsAll = SHRINES.every((s) => getShrinePower(game, ME, s) > getShrinePower(game, FOE, s));
  const foeLeadsAll = SHRINES.every((s) => getShrinePower(game, FOE, s) > getShrinePower(game, ME, s));

  // In Full mode the FX director stages the Triad itself (title included) and delays the
  // Sundial banner to its sweep; in Reduced mode a Triad banner plays first and the dial follows.
  const dialBanner = [...callouts].reverse().find((c): c is Extract<Callout, { kind: 'dial' }> => c.kind === 'dial') ?? null;
  const triadBanner = animMode === 'full' ? null : ([...callouts].reverse().find((c): c is Extract<Callout, { kind: 'triad' }> => c.kind === 'triad') ?? null);
  const banners = [triadBanner, dialBanner].filter((b): b is NonNullable<typeof b> => !!b).sort((a, b) => a.id - b.id);

  // ------------------------------------------------ end-of-turn projection
  const projection = useMemo(() => projectEndOfTurn(game), [game]);
  const myProjection = myTurn && projection?.player === ME ? projection : null;
  const projectionBreakdown = (pr: TurnProjection): string => {
    const parts = SHRINES.filter((sh) => pr.shrines[sh]).map((sh) => `${SHRINE_NAMES[sh]} +${pr.shrines[sh]}`);
    if (pr.triad) parts.push(`Triad Convergence +${pr.triad}`);
    const other = pr.total - SHRINES.reduce((n, sh) => n + (pr.shrines[sh] ?? 0), 0) - pr.triad;
    if (other > 0) parts.push(`effects +${other}`);
    return parts.join(', ');
  };

  // ------------------------------------------------ disabled-card reasons
  const playBlockers = (c: CardInstance): string[] => {
    const def = getCard(c.cardId);
    const out: string[] = [];
    if (!meetsAttunement(me, def)) {
      const have = def.order === 'unbound' ? ATTUNED_ORDERS.reduce((n, o) => n + me.attunement[o], 0) : me.attunement[def.order as keyof typeof me.attunement];
      out.push(`${def.attunementReq} ${def.order === 'unbound' ? 'total' : ORDER_META[def.order].name} Attunement (you have ${have})`);
    }
    const cost = getCardCost(game, c.cardId, c.instanceId);
    if (cost > me.currentLoom) out.push(`${cost} Loom (you have ${me.currentLoom})`);
    return out;
  };

  // ------------------------------------------------ first-match coach
  const anyPlayable = legal.some((a) => a.type === 'play_unit' || a.type === 'play_spell');
  const readyUnitCount = myTurn ? SHRINES.reduce((n, sh) => n + (['vanguard', 'sanctum'] as const).filter((sl) => { const u = me.board[sh][sl]; return !!u && legal.some((a) => 'unitId' in a && a.unitId === u.instanceId && a.type !== 'march'); }).length, 0) : 0;
  const unitsOnBoard = SHRINES.reduce((n, sh) => n + (me.board[sh].vanguard ? 1 : 0) + (me.board[sh].sanctum ? 1 : 0), 0);
  const coachCtx: CoachContext = {
    myTurn,
    turnNumber: game.turnNumber,
    radianceToWin: RADIANCE_TO_WIN,
    selectedHand:
      selection.kind === 'hand' && selHand && selHandDef
        ? {
            isUnit: selHandDef.type === 'unit',
            attunementUnmet: !meetsAttunement(me, selHandDef),
            orderName: selHandDef.order === 'unbound' ? 'any' : ORDER_META[selHandDef.order].name,
            playable: handPlays.length > 0,
          }
        : null,
    unitSelected: selection.kind === 'unit',
    hasKindledThisTurn: me.hasKindledThisTurn,
    kindledEver: me.kindlePile.length > 0,
    anyPlayable,
    readyUnits: readyUnitCount,
    unitsOnBoard,
    projectedRadiance: myProjection?.total ?? 0,
    wardenName: warden.name,
  };
  const seenTips = useMemo(() => new Set(coach.seen), [coach.seen]);
  const coachTip = coach.enabled && game.phase === 'playing' ? pickCoachTip(coachCtx, seenTips) : null;
  const learned = learnedCoachTips(coachCtx).filter((id) => !seenTips.has(id)).join(',');
  const updateCoach = useCallback((fn: (c: CoachPrefs) => CoachPrefs) => {
    setCoach((c) => {
      const next = fn(c);
      saveCoachPrefs(next);
      return next;
    });
  }, []);
  useEffect(() => {
    if (learned) updateCoach((c) => ({ ...c, seen: [...c.seen, ...learned.split(',')] }));
  }, [learned, updateCoach]);

  // ------------------------------------------------ inspector
  const selectedInspect: InspectRef | null =
    selection.kind === 'hand' || selection.kind === 'deployTarget'
      ? { kind: 'hand', instanceId: selection.instanceId }
      : selection.kind === 'unit'
        ? { kind: 'unit', unitId: selection.unitId }
        : null;
  const inspect = hover ?? selectedInspect ?? pinned;
  let inspectCardId: string | null = null;
  let inspectUnit: UnitState | null = null;
  let inspectInstanceId: string | undefined;
  if (inspect?.kind === 'hand') {
    inspectCardId = me.hand.find((c) => c.instanceId === inspect.instanceId)?.cardId ?? null;
    inspectInstanceId = inspect.instanceId;
  } else if (inspect?.kind === 'unit') {
    inspectUnit = findUnit(game, inspect.unitId);
    inspectCardId = inspectUnit?.cardId ?? null;
    inspectInstanceId = inspect.unitId;
  } else if (inspect?.kind === 'card') inspectCardId = inspect.cardId;
  const inspectDef = inspectCardId ? getCard(inspectCardId) : null;

  const hoverHandlers = (ref: InspectRef) => ({
    onMouseEnter: () => setHover(ref),
    onMouseLeave: () => setHover((h) => (h && JSON.stringify(h) === JSON.stringify(ref) ? null : h)),
  });

  // ------------------------------------------------ end-turn hints
  const hints: string[] = [];
  if (myTurn) {
    if (!me.hasKindledThisTurn && me.hand.length > 0) hints.push('free Kindle available');
    if (legal.some((a) => a.type === 'play_unit' || a.type === 'play_spell')) hints.push('playable cards');
    if (legal.some((a) => a.type === 'strike' || a.type === 'claim' || a.type === 'volley' || a.type === 'channel')) hints.push('ready units');
  }
  // ------------------------------------------------ render helpers
  const renderEnemySlot = (shrine: ShrineId, slot: SlotId) => {
    const u = foe.board[shrine][slot];
    if (!u) {
      return (
        <div className="relative flex h-full w-full items-center justify-center rounded-lg border border-dashed" style={{ borderColor: 'rgba(46,110,158,0.25)', background: 'rgba(228,238,245,0.4)' }}>
          <span className="text-[9px] tracking-widest text-[#2E6E9E]/40 uppercase">{SLOT_NAME[slot]}</span>
          {deathCallouts(FOE, shrine, slot).map((c, i) => (
            <CalloutTag key={c.id} callout={c} index={i} />
          ))}
        </div>
      );
    }
    const t = targetFor(u);
    return (
      <UnitTile
        unit={u}
        card={getCard(u.cardId)}
        dial={game.dial}
        activePlayer={game.activePlayer}
        target={t}
        preview={previewFor(u, t)}
        callouts={unitCallouts(u.instanceId)}
        onClick={() => clickUnit(u)}
        {...hoverHandlers({ kind: 'unit', unitId: u.instanceId })}
      />
    );
  };

  const renderPlayerSlot = (shrine: ShrineId, slot: SlotId) => {
    const u = me.board[shrine][slot];
    if (!u) {
      const deploy = selection.kind === 'hand' && deploySlots.has(`${shrine}:${slot}`);
      const march = selection.kind === 'unit' && marchActions.some((a) => a.destShrine === shrine && a.destSlot === slot);
      const active = deploy || march;
      return (
        <button
          type="button"
          disabled={!active}
          onClick={() => clickSlot(shrine, slot)}
          className={`relative flex h-full w-full items-center justify-center rounded-lg border border-dashed transition-all ${
            deploy
              ? 'animate-target-pulse border-[#C2913A] bg-[#F7E09E]/40 text-[#3B2A1E] shadow-[0_0_14px_-2px_rgba(217,164,64,0.6)] hover:bg-[#F7E09E]/60'
              : march
                ? 'animate-target-pulse border-[#6B7A3A] bg-[#EAF0D8]/60 text-[#4A5624] shadow-[0_0_14px_-2px_rgba(107,122,58,0.6)] hover:bg-[#EAF0D8]/80'
                : 'border-[#C9B896]/50 bg-[#EAE0CC]/40 text-[#8A7F6C]/60'
          }`}
        >
          <span className={`font-display tracking-widest uppercase ${active ? 'text-[11px] font-bold' : 'text-[9px]'}`}>
            {deploy ? `Deploy ${SLOT_NAME[slot]}` : march ? 'March Here' : SLOT_NAME[slot]}
          </span>
          {deathCallouts(ME, shrine, slot).map((c, i) => (
            <CalloutTag key={c.id} callout={c} index={i} />
          ))}
        </button>
      );
    }
    const t = targetFor(u);
    return (
      <UnitTile
        unit={u}
        card={getCard(u.cardId)}
        dial={game.dial}
        activePlayer={game.activePlayer}
        ready={myTurn && isUnitReady(u)}
        selected={selection.kind === 'unit' && selection.unitId === u.instanceId}
        target={t}
        callouts={unitCallouts(u.instanceId)}
        onClick={() => clickUnit(u)}
        {...hoverHandlers({ kind: 'unit', unitId: u.instanceId })}
      />
    );
  };

  const renderShrine = (shrine: ShrineId) => {
    const shrineBg = getShrineArtAsset(shrine);
    const mine = getShrinePower(game, ME, shrine);
    const theirs = getShrinePower(game, FOE, shrine);
    const lead = mine > theirs ? 'me' : theirs > mine ? 'foe' : 'tie';
    const total = Math.max(1, mine + theirs);
    const blessing = BLESSINGS[shrine];
    const nexusTarget = selection.kind === 'hand' && spellShrineTargets.has(shrine);
    const scored = callouts.some((c) => c.kind === 'shrine' && c.shrine === shrine);
    // Forecast line: what this Shrine pays out if the active player ends the turn now.
    const scoreNow = projection?.shrines[shrine] ?? 0;
    const activeName = projection?.player === ME ? 'You' : warden.name;
    const forecast: { text: string; cls: string; tip: string } =
      game.phase !== 'playing' || !projection
        ? { text: 'Shrine', cls: 'text-[#8A7F6C]/70', tip: '' }
        : scoreNow > 0
          ? projection.player === ME
            ? { text: `You score +${scoreNow} at turn end`, cls: 'text-[#C2913A]', tip: `You have more Power here (${mine} vs ${theirs}). End your turn now and you score +${scoreNow} Radiance here.` }
            : { text: `${warden.name} scores +${scoreNow}`, cls: 'text-[#8E5A7A]', tip: `${warden.name} has more Power here (${theirs} vs ${mine}) and scores +${scoreNow} Radiance if its turn ends like this.` }
          : mine + theirs === 0
            ? { text: 'Empty · no score', cls: 'text-[#8A7F6C]/80', tip: 'Nobody has Power here. The player with more Power when their turn ends scores this Shrine.' }
            : lead === 'tie'
              ? { text: `Tied ${mine}–${theirs} · no score`, cls: 'text-[#735844]', tip: 'Tied Power: nobody scores here. You need strictly more Power than your rival.' }
              : projection.player === ME
                ? { text: `${warden.name} ahead by ${theirs - mine}`, cls: 'text-[#8E5A7A]/90', tip: `You need more than ${theirs} Power here to score it at the end of your turn.` }
                : { text: `You lead · ${activeName} can't score`, cls: 'text-[#52642B]/90', tip: `You lead here (${mine} vs ${theirs}), so ${warden.name} won't score this Shrine unless it overtakes you this turn.` };
    return (
      <div
        key={shrine}
        {...fxAttr.shrine(shrine)}
        className={`agora-shrine-temple relative flex min-h-0 min-w-0 flex-col gap-1 overflow-visible rounded-xl p-1.5 transition-shadow ${scored ? 'shadow-[0_0_22px_-4px_rgba(217,164,64,0.7)]' : ''}`}
        style={{ borderColor: `${SHRINE_COLORS[shrine].accent}55` }}
      >
        {shrineBg ? (
          <>
            <img src={shrineBg} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full rounded-xl object-cover opacity-55" />
            {/* Soft center-preserving travertine veil keeps slot labels and UnitTile plaques readable. */}
            <div className="pointer-events-none absolute inset-0 rounded-xl bg-gradient-to-b from-[#FBF8F1]/20 via-[#FBF8F1]/45 to-[#FBF8F1]/25" aria-hidden="true" />
          </>
        ) : (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden rounded-xl" style={{ color: SHRINE_COLORS[shrine].accent }}>
            <ShrineCrestSvg shrine={shrine} variant="watermark" className="h-3/5 w-3/5 opacity-[0.08]" />
          </div>
        )}
        {/* Header */}
        <div className="relative flex h-[44px] shrink-0 flex-col justify-center gap-0.5 rounded-lg px-1.5" style={{ background: 'linear-gradient(180deg, rgba(234,224,204,0.85), rgba(242,234,218,0.7))', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.6)' }} {...fxAttr.shrineHead(shrine)}>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-6 w-6 shrink-0" {...fxAttr.shrineCrest(shrine)}>
              <ShrineCrestSvg shrine={shrine} className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1 truncate font-display text-[12px] font-bold tracking-wider text-[#3B2A1E]">{SHRINE_NAMES[shrine]}</span>
            <span
              className="shrink-0 cursor-help rounded-full border px-1.5 text-[9px] font-bold tracking-wider uppercase"
              style={{ color: blessing.color, borderColor: `${blessing.color}66`, background: `${blessing.color}1a` }}
              title={blessing.tip}
            >
              {blessing.label}
            </span>
          </div>
          <div className="flex items-center gap-1 text-[9.5px] font-bold" title={`Power at ${SHRINE_NAMES[shrine]}: ${warden.name} ${theirs} vs You ${mine}. Higher Power at end of turn scores 1 Radiance.`}>
            <span className="w-4 text-right text-[#8E5A7A]">{theirs}</span>
            <div className="relative flex h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: 'rgba(205,189,158,0.5)' }}>
              <div className="h-full transition-all duration-500" style={{ width: `${(theirs / total) * 100}%`, background: lead === 'foe' ? '#8E5A7A' : lead === 'tie' ? '#8A7F6C' : '#B47EA0' }} />
              <div className="h-full flex-1 transition-all duration-500" style={{ background: mine + theirs === 0 ? '#C9B896' : lead === 'me' ? 'linear-gradient(90deg,#C2913A,#D9A440)' : lead === 'tie' ? '#A97B3A' : '#8A7F6C' }} />
            </div>
            <span className="w-4 text-[#C2913A]">{mine}</span>
            {lead === 'me' && playerLeadsAll ? (
              <span
                className="rounded-full border px-1 text-[8.5px] shadow-[0_0_8px_rgba(217,164,64,0.7)]"
                style={{ borderColor: '#F0D49A', background: 'linear-gradient(180deg,#F7E09E,#D9A440)', color: '#3B2A1E' }}
                title="You lead at all three Shrines: ending your turn like this triggers a Triad Convergence bonus."
              >
                {myProjection?.triad ? `TRIAD +${myProjection.total}!` : 'TRIAD!'}
              </span>
            ) : (
              <span className={`w-[50px] shrink-0 text-[8px] tracking-wide whitespace-nowrap uppercase ${lead === 'me' ? 'text-[#C2913A]' : lead === 'foe' ? 'text-[#8E5A7A]' : 'text-[#8A7F6C]'}`}>
                {lead === 'me' ? 'You lead' : lead === 'foe' ? (foeLeadsAll ? 'Foe Triad' : 'Foe leads') : 'Tied'}
              </span>
            )}
          </div>
        </div>
        {/* Slots */}
        <div className="relative min-h-0 flex-1" {...fxAttr.slot(FOE, shrine, 'sanctum')}>{renderEnemySlot(shrine, 'sanctum')}</div>
        <div className="relative min-h-0 flex-1" {...fxAttr.slot(FOE, shrine, 'vanguard')}>{renderEnemySlot(shrine, 'vanguard')}</div>
        {nexusTarget ? (
          <button
            type="button"
            onClick={() => clickNexus(shrine)}
            className="relative flex h-[20px] shrink-0 animate-target-pulse items-center justify-center gap-1.5 rounded-md border text-[9px] font-bold tracking-[0.12em] uppercase transition-all"
            style={{ borderColor: '#C2913A', background: 'rgba(247,224,158,0.5)', color: '#3B2A1E', boxShadow: '0 0 12px rgba(217,164,64,0.5)' }}
          >
            <span className="h-px flex-1" style={{ background: `linear-gradient(90deg, transparent, ${SHRINE_COLORS[shrine].accent}66)` }} />
            Target {SHRINE_NAMES[shrine]}
            <span className="h-px flex-1" style={{ background: `linear-gradient(90deg, ${SHRINE_COLORS[shrine].accent}66, transparent)` }} />
          </button>
        ) : (
          <div
            className="relative flex h-[20px] shrink-0 cursor-help items-center justify-center gap-1.5 text-[9px] font-bold tracking-[0.12em] uppercase"
            title={forecast.tip}
            data-testid="shrine-forecast"
          >
            <span className="h-px flex-1" style={{ background: `linear-gradient(90deg, transparent, ${SHRINE_COLORS[shrine].accent}66)` }} />
            <span className={`whitespace-nowrap ${forecast.cls}`}>{forecast.text}</span>
            <span className="h-px flex-1" style={{ background: `linear-gradient(90deg, ${SHRINE_COLORS[shrine].accent}66, transparent)` }} />
          </div>
        )}
        <div className="relative min-h-0 flex-1" {...fxAttr.slot(ME, shrine, 'vanguard')}>{renderPlayerSlot(shrine, 'vanguard')}</div>
        <div className="relative min-h-0 flex-1" {...fxAttr.slot(ME, shrine, 'sanctum')}>{renderPlayerSlot(shrine, 'sanctum')}</div>
      </div>
    );
  };

  // ------------------------------------------------ action strip
  const renderActionStrip = (): ReactNode => {
    if (game.phase === 'mulligan') return <span className="text-[12px] text-[#735844]">Choose which opening cards to keep…</span>;
    if (game.phase === 'gameover') return <span className="font-display text-[13px] font-bold text-[#C2913A]">{game.winner === ME ? 'Victory!' : 'Defeat.'} The match is over.</span>;
    if (!myTurn) {
      // Narrate the Warden's latest move this turn, so its play can be followed from the strip.
      let latest: ChronicleEntry | null = null;
      for (let i = chronicle.length - 1; i >= 0; i--) {
        const e = chronicle[i]!;
        if (e.turn !== game.turnNumber) break;
        if (e.tone !== 'system') {
          latest = e;
          break;
        }
      }
      const skipping = skipTurn === game.turnNumber;
      return (
        <>
          <span className="flex min-w-0 items-center gap-2 text-[12px] text-[#8E5A7A]" data-testid="ai-narration">
            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#8E5A7A]" />
            <span className="shrink-0 font-display font-bold">{warden.name}'s turn</span>
            {latest && (
              <span key={latest.id} className={`min-w-0 animate-fade-in truncate ${TONE_CLASS[latest.tone]}`} title={latest.text}>
                — {latest.text}
              </span>
            )}
          </span>
          <ActionButton
            onClick={() => {
              fxDirector.settle();
              setSkipTurn(game.turnNumber);
            }}
            disabled={skipping} title="Play out the rest of the Warden's turn instantly (everything still goes to the Battle Chronicle)">
            {skipping ? 'Skipping…' : 'Skip ▸▸'}
          </ActionButton>
        </>
      );
    }
    const cancelBtn = (
      <ActionButton onClick={cancel} title="Cancel (Esc)">
        Cancel (Esc)
      </ActionButton>
    );
    if (selection.kind === 'kindle') {
      return (
        <>
          <span className="text-[12px] text-[#C0532E]">
            <FlameIcon className="mr-1 h-3.5 w-3.5 text-[#C0532E]" />
            Kindle mode — click any card in your hand to Kindle it (+1 Loom, +1 Attunement, Echo).</span>
          {cancelBtn}
        </>
      );
    }
    if (selection.kind === 'deployTarget' && selHandDef) {
      return (
        <>
          <span className="text-[12px] text-[#3B2A1E]">
            Choose target for <span className="font-bold">{selHandDef.name}</span>'s Deploy at {SHRINE_NAMES[selection.shrine]} {SLOT_NAME[selection.slot]}.
          </span>
          {cancelBtn}
        </>
      );
    }
    if (selection.kind === 'hand' && selHand && selHandDef) {
      const cost = getCardCost(game, selHand.cardId, selHand.instanceId);
      const unmet = !meetsAttunement(me, selHandDef);
      let guide: string;
      let blocked = false;
      if (handPlays.length === 0) {
        blocked = true;
        const needs = playBlockers(selHand);
        if (needs.length) {
          guide = `Can't play yet: needs ${needs.join(' and ')}.`;
          if (unmet) guide += ` Kindle ${selHandDef.order === 'unbound' ? '' : `${ORDER_META[selHandDef.order].name} `}cards to raise Attunement.`;
          else if (!me.hasKindledThisTurn && cost === me.currentLoom + 1) guide += ' Kindling another card gives +1 Loom now.';
        } else if (selHandDef.type === 'unit') guide = "Can't play yet: no open slot it can deploy to.";
        else guide = "Can't cast yet: it has no valid target right now.";
      } else if (selHandDef.type === 'unit') guide = 'Click a glowing open slot to deploy it.';
      else if (untargetedSpell) guide = 'Ready to cast.';
      else guide = spellShrineTargets.size ? 'Click a glowing Shrine line to target that Shrine.' : 'Click a glowing unit to target it.';
      return (
        <>
          <span className={`max-w-[640px] min-w-0 truncate text-[12px] ${blocked ? 'text-[#9A2B1E]' : 'text-[#3B2A1E]'}`} title={guide} data-testid="hand-guide">
            <span className="font-display font-bold text-[#C2913A]">{selHandDef.name}</span> — {guide}
          </span>
          {untargetedSpell && (
            <ActionButton tone="terracotta" onClick={() => dispatch(untargetedSpell)}>
              Cast Spell
            </ActionButton>
          )}
          {canKindleSel && (
            <ActionButton tone="bronze" onClick={() => dispatch({ type: 'kindle', cardInstanceId: selHand.instanceId })} title={`Kindle Echo: ${selHandDef.kindleText}`}>
              <FlameIcon className="mr-1 h-3.5 w-3.5" />
              {handPlays.length ? 'Kindle instead (+1 Loom, Echo)' : 'Kindle it (+1 Loom, Echo)'}
            </ActionButton>
          )}
          {cancelBtn}
        </>
      );
    }
    if (selection.kind === 'unit' && selUnit) {
      const def = getCard(selUnit.cardId);
      const claimValue = getClaimValue(game, selUnit);
      const strikeTarget = strikeAction ? findUnit(game, strikeAction.targetUnitId) : null;
      return (
        <>
          <span className="max-w-[150px] truncate font-display text-[12px] font-bold text-[#3B2A1E]">{def.name}</span>
          {strikeAction && volleyActions.length > 0 ? (
            <div className="flex overflow-hidden rounded-lg border" style={{ borderColor: 'rgba(169,123,58,0.4)' }}>
              <button
                type="button"
                onClick={() => setSelection({ kind: 'unit', unitId: selUnit.instanceId, mode: 'strike' })}
                className={`px-2.5 py-1 text-[11.5px] font-semibold ${unitMode === 'strike' ? 'bg-[#C0532E] text-[#FFF6EA]' : 'bg-[#FBF8F1] text-[#C0532E] hover:bg-[#F2EADA]'}`}
              >
                <SwordIcon className="mr-1 h-3.5 w-3.5" />
                Strike
              </button>
              <button
                type="button"
                onClick={() => setSelection({ kind: 'unit', unitId: selUnit.instanceId, mode: 'volley' })}
                className={`px-2.5 py-1 text-[11.5px] font-semibold ${unitMode === 'volley' ? 'bg-[#2E6E9E] text-[#FFF6EA]' : 'bg-[#FBF8F1] text-[#2E6E9E] hover:bg-[#E4EEF5]'}`}
              >
                <BowIcon className="mr-1 h-3.5 w-3.5" />
                Volley
              </button>
            </div>
          ) : strikeAction && strikeTarget ? (
            <ActionButton tone="terracotta" onClick={() => dispatch(strikeAction)} title={previewStrike(game, selUnit, strikeTarget).text}>
              <SwordIcon className="mr-1 h-3.5 w-3.5" />
              Strike {getCard(strikeTarget.cardId).name}
            </ActionButton>
          ) : volleyActions.length > 0 ? (
            <span className="text-[11px] text-[#2E6E9E]">
              <BowIcon className="mr-1 h-3.5 w-3.5" />
              Volley: click a glowing enemy
            </span>
          ) : null}
          {claimAction && (
            <ActionButton tone="bronze" onClick={() => dispatch(claimAction)} title="Claim this unguarded Shrine for Radiance">
              <SparkIcon className="mr-1 h-3.5 w-3.5" />
              Claim (+{claimValue} Rad)
            </ActionButton>
          )}
          {channelAction && (
            <ActionButton tone="azure" onClick={() => dispatch(channelAction)} title={channelDescription(game, selUnit)}>
              Channel: {channelDescription(game, selUnit)}
            </ActionButton>
          )}
          {marchActions.length > 0 && <span className="text-[11px] text-[#52642B]">March: click a green slot</span>}
          {cancelBtn}
        </>
      );
    }
    if (wardenRecap) {
      return (
        <span key={wardenRecap.id} className="flex min-w-0 animate-fade-in items-center gap-2 text-[12px] text-[#8E5A7A]" data-testid="ai-recap">
          <span className="shrink-0 font-display font-bold">{warden.name}'s turn ends</span>
          <span className="min-w-0 truncate text-[#735844]" title={wardenRecap.text}>
            — {wardenRecap.text}
          </span>
        </span>
      );
    }
    const options: string[] = [];
    if (anyPlayable) options.push('play a glowing card');
    if (readyUnitCount > 0) options.push(`act with ${readyUnitCount} ready unit${readyUnitCount === 1 ? '' : 's'}`);
    if (!me.hasKindledThisTurn && me.hand.length > 0) options.push('Kindle one card for +1 Loom');
    const score = myProjection && myProjection.total > 0 ? `+${myProjection.total} Radiance` : null;
    return options.length ? (
      <span className="text-[12px] text-[#735844]" data-testid="turn-guide">
        You can {options.length > 1 ? `${options.slice(0, -1).join(', ')} or ${options[options.length - 1]}` : options[0]}.
        {score && <span className="text-[#C2913A]"> Ending the turn now scores {score}.</span>}
      </span>
    ) : (
      <span className="text-[12px] text-[#3B2A1E]" data-testid="turn-guide">
        Nothing left to do this turn — {score ? <>End Turn to score <span className="font-bold text-[#C2913A]">{score}</span>.</> : 'End Turn (no Shrine would score right now).'}
      </span>
    );
  };
  // ------------------------------------------------ hand
  const handCount = me.hand.length;
  const overlap = handCount > 5 ? -Math.min(64, (handCount - 5) * 16) : 6;
  const fan = handCount >= 3;

  const tier = TIER_META[warden.tier];
  const battleFloor = resolveSunstoneAsset(SUNSTONE_WORLD_ART.battleFloor);

  return (
    <div className="relative flex h-screen w-full flex-col overflow-hidden text-[#3B2A1E] select-none" data-fx-mode={animMode}>
      <FxOverlay />
      {/* ============================ Enemy HUD */}
      <header className="agora-panel relative z-20 flex h-[52px] shrink-0 items-center gap-3 px-3">
        <div className={`h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 ${!myTurn && game.phase === 'playing' ? 'border-[#8E5A7A] shadow-[0_0_12px_rgba(142,90,122,0.6)]' : 'border-[#C9B896]'}`} {...fxAttr.origin(FOE)}>
          <WardenPortraitSvg warden={warden.id} className="h-full w-full" />
        </div>
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="truncate font-display text-[13px] font-bold text-[#3B2A1E]">{warden.name}</span>
          <span className="w-fit rounded-full border px-1.5 text-[9px] font-bold tracking-wider uppercase" style={{ color: tier.color, background: tier.bg, borderColor: `${tier.color}55` }}>
            {tier.label}
          </span>
        </div>
        <RadianceBar value={foe.radiance} seat={FOE} tone="enemy" callouts={animMode === 'full' ? [] : callouts.filter((c) => c.kind === 'radiance' && c.player === FOE)} compact />
        <LoomOrbs player={foe} seat={FOE} />
        <AttunementGems player={foe} seat={FOE} small />
        <div className="flex items-center gap-1">
          <PileCount label="Hand" value={foe.hand.length} title={`${warden.name}'s hand (max ${HAND_CAP})`} />
          <PileCount label="Deck" value={foe.deck.length} />
          <PileCount label="Disc." value={foe.discard.length + foe.kindlePile.length} onClick={() => setPileTab('foeDiscard')} title="View enemy discard & kindle piles" />
        </div>
        <div className="flex-1" />
        {trial && (
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 font-display text-[10.5px] font-bold tracking-wider uppercase ${
              trial.ascendant ? 'border-[#8E5A7A]/60 bg-[#D7B8CE]/40 text-[#623953]' : 'border-[#C2913A]/50 bg-[#F7E09E]/30 text-[#7E5A26]'
            }`}
            title={[`Sanctum Trial — ${trial.label}`, ...(trial.ascendant ? ['Ascendant: the Warden starts with 3 Radiance and an extra opening card.'] : []), ...trial.relicSummary].join('\n')}
            data-testid="battle-trial-chip"
          >
            Trial · {trial.label}
            {trial.ascendant ? ' · Ascendant' : ''}
            {trial.relicSummary.length > 0 ? ` · ${trial.relicSummary.length} Relic${trial.relicSummary.length === 1 ? '' : 's'}` : ''}
          </span>
        )}
        <div className="flex items-center gap-1.5">
          <IconButton onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))} title={`AI speed ${speed}x (click to toggle the Warden's playback speed)`} active={speed === 2}>
            {speed}x
          </IconButton>
          <BattleSettingsButton />
          <IconButton
            onClick={() => updateCoach((c) => (c.enabled ? { ...c, enabled: false } : { enabled: true, seen: [] }))}
            title={coach.enabled ? 'Hide first-match tips' : 'Show first-match tips again'}
            active={coach.enabled}
          >
            Tips
          </IconButton>
          <IconButton onClick={onOpenRules} title="Field Guide (rules)">
            ?
          </IconButton>
          {confirmLeave && !trial ? (
            <span className="flex items-center gap-1 rounded-full border py-0.5 pr-1 pl-2 text-[11px]" style={{ borderColor: 'rgba(154,43,30,0.5)', background: 'rgba(154,43,30,0.08)' }}>
              Leave match?
              <button type="button" onClick={onExit} className="rounded-full bg-[#9A2B1E] px-2 py-0.5 font-bold text-[#FFF6EA] hover:bg-[#B23A2C]">
                Yes
              </button>
              <button type="button" onClick={() => setConfirmLeave(false)} className="agora-btn-marble rounded-full px-2 py-0.5">
                No
              </button>
            </span>
          ) : (
            <IconButton onClick={() => (game.phase === 'gameover' ? onExit() : setConfirmLeave(true))} title="Leave match">
              Leave
            </IconButton>
          )}
        </div>
      </header>

      {/* ============================ Arena */}
      <main
        className="agora-mosaic-floor relative flex min-h-0 flex-1 gap-2.5 px-3 py-2"
        style={battleFloor ? { backgroundImage: `url(${battleFloor})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
      >
        {/* Phase-reactive daylight veil (non-interactive, always light) */}
        <div className="pointer-events-none absolute inset-0 z-0 transition-[background] duration-1000" style={{ background: DAYLIGHT[game.dial] }} aria-hidden />
        {/* Left rail */}
        <aside className="relative z-10 flex w-[188px] shrink-0 flex-col gap-2">
          <div className="agora-panel shrink-0 rounded-xl px-2 pt-2 pb-1.5" {...fxAttr.dial()}>
            <SundialWidget dial={game.dial} roundNumber={Math.max(1, game.roundNumber)} turnNumber={Math.max(1, game.turnNumber)} />
          </div>
          <div
            className={`shrink-0 rounded-xl border px-2 py-1.5 text-center font-display text-[13px] font-bold tracking-widest uppercase transition-all ${
              myTurn
                ? 'border-[#C2913A] bg-[#FBF8F1]/95 text-[#3B2A1E] shadow-[0_2px_10px_-2px_rgba(217,164,64,0.55)]'
                : game.phase === 'playing'
                  ? 'border-[#8E5A7A] bg-[#F3F8FC]/95 text-[#623953] shadow-[0_2px_10px_-2px_rgba(142,90,122,0.5)]'
                  : 'border-[#C9B896] bg-[#F2EADA]/95 text-[#735844] shadow-[0_2px_8px_-3px_rgba(59,42,30,0.35)]'
            }`}
          >
            {game.phase === 'mulligan' ? 'Mulligan' : game.phase === 'gameover' ? 'Match Over' : myTurn ? 'Your Turn' : 'Warden Acting…'}
          </div>
          <div className="panel-brass flex min-h-0 shrink flex-col gap-1 overflow-hidden rounded-xl p-2 [@media(max-height:780px)]:gap-0.5 [@media(max-height:780px)]:py-1.5">
            <span className="font-display text-[9.5px] font-bold tracking-widest text-[#8E5A7A] uppercase">Enemy Reveal</span>
            {reveal ? (
              <div key={reveal.id} className="flex animate-pop-in flex-col gap-1">
                <span className="flex items-center gap-1 text-[10px] text-[#735844]">
                  {reveal.action === 'kindled' ? <FlameIcon className="h-3 w-3 text-[#C0532E]" /> : <PlayIcon className="h-2.5 w-2.5 text-[#8E5A7A]" />}
                  {reveal.action === 'kindled' ? 'Kindled' : 'Played'} · Turn {reveal.turn}
                </span>
                <RevealCard cardId={reveal.cardId} {...hoverHandlers({ kind: 'card', cardId: reveal.cardId })} onClick={() => setPinned({ kind: 'card', cardId: reveal.cardId })} />
              </div>
            ) : (
              <span className="font-lore text-[12px] text-[#8A7F6C] italic">No cards revealed yet.</span>
            )}
          </div>
          <button type="button" onClick={() => setPileTab('foeKindle')} className="agora-btn-marble inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold [@media(max-height:780px)]:hidden">
            <SearchIcon className="h-3.5 w-3.5" />
            Kindle / Discard Peek
          </button>
        </aside>

        {/* Board */}
        <section className="relative z-10 grid min-w-0 flex-1 grid-cols-3 gap-2.5" {...fxAttr.board()}>
          <AmbientBoard dial={game.dial} mode={animMode} />
          {SHRINES.map(renderShrine)}
          {banners.map((banner) => (
            <div
              key={banner.id}
              data-fx-banner={banner.kind}
              className="animate-banner pointer-events-none absolute top-1/2 left-1/2 z-30 rounded-2xl border-2 px-8 py-3 text-center shadow-2xl backdrop-blur-sm"
              style={{
                ...(banner.kind === 'dial'
                  ? { borderColor: DIAL_COLOR[banner.to], background: 'rgba(251,248,241,0.92)', boxShadow: `0 0 36px ${DIAL_COLOR[banner.to]}55` }
                  : { borderColor: '#C2913A', background: 'rgba(251,243,224,0.94)', boxShadow: '0 0 44px rgba(217,164,64,0.5)' }),
                ...(banner.kind === 'dial' && triadBanner && triadBanner.id < banner.id ? { animationDelay: `${BANNER_QUEUE_MS}ms` } : null),
              }}
            >
              {banner.kind === 'dial' ? (
                <div className="flex items-center gap-3">
                  <DialPhaseIconSvg phase={banner.to} className="h-9 w-9" />
                  <div className="text-left">
                    <div className="text-[10px] font-bold tracking-[0.3em] text-[#735844] uppercase">The Sundial turns</div>
                    <div className="font-display text-2xl font-bold tracking-widest uppercase" style={{ color: DIAL_COLOR[banner.to] }}>
                      {DIAL_LABEL[banner.to]}
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="font-display text-2xl font-bold tracking-widest text-gilded uppercase">Triad Convergence</div>
                  <div className="text-[12px] text-[#3B2A1E]">{banner.player === ME ? 'You hold' : `${warden.name} holds`} all three Shrines!</div>
                </div>
              )}
            </div>
          ))}
        </section>

        {/* Right rail */}
        <aside className="relative z-10 flex w-[248px] shrink-0 flex-col gap-2">
          {coachTip && (
            <CoachPanel
              tip={coachTip}
              onDismiss={() => updateCoach((c) => ({ ...c, seen: [...c.seen, coachTip.id] }))}
              onDisable={() => updateCoach((c) => ({ ...c, enabled: false }))}
            />
          )}
          {inspectDef && (
            <div className="panel-brass flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto rounded-xl p-2 [@media(max-height:780px)]:gap-1 [@media(max-height:780px)]:p-1.5">
              {inspectUnit && (
                <div className="flex flex-wrap items-center gap-1 text-[10px]">
                  <span className={`rounded px-1.5 font-bold ${inspectUnit.owner === ME ? 'bg-[#F7E09E]/60 text-[#3B2A1E]' : 'bg-[#D7B8CE]/50 text-[#623953]'}`}>
                    {inspectUnit.owner === ME ? 'Yours' : warden.name}
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded bg-[#C0532E]/15 px-1.5 text-[#C0532E]" title="Power">
                    <SwordIcon className="h-3 w-3" />
                    {getEffectivePower(inspectUnit)}
                  </span>
                  <span title="Vitality" className={`inline-flex items-center rounded px-1.5 ${inspectUnit.vitality < getEffectiveMaxVitality(inspectUnit) ? 'bg-[#9A2B1E]/15 text-[#9A2B1E]' : 'bg-[#52642B]/15 text-[#52642B]'}`}>
                    <HeartIcon className="mr-0.5 h-3 w-3" />
                    {inspectUnit.vitality}/{getEffectiveMaxVitality(inspectUnit)}
                  </span>
                  {getEffectiveArmor(inspectUnit) > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#A97B3A]/20 px-1.5 text-[#7E5A26]" title="Armor">
                      <ShieldIcon className="h-3 w-3" />
                      {getEffectiveArmor(inspectUnit)}
                    </span>
                  )}
                  {hasKeyword(inspectUnit, 'aegis') && <span className="rounded bg-[#C2913A]/20 px-1.5 text-[#7E5A26]">Aegis</span>}
                  {inspectUnit.frozen > 0 && <span className="rounded bg-[#A8D5EE]/40 px-1.5 text-[#1E4E75]">Frozen</span>}
                  {inspectUnit.owner === game.activePlayer && (
                    <span className="rounded bg-[#EAE0CC]/70 px-1.5 text-[#735844]">
                      {isUnitReady(inspectUnit) ? 'Ready' : inspectUnit.summonedThisTurn && !hasKeyword(inspectUnit, 'swift') ? 'Resting' : 'Exhausted'}
                    </span>
                  )}
                  <span className="text-[#8A7F6C]">
                    {SHRINE_NAMES[inspectUnit.shrine]} · {SLOT_NAME[inspectUnit.slot]}
                  </span>
                </div>
              )}
              <div className="flex min-h-0 shrink justify-center" data-testid="battle-inspector">
                <CardView
                  card={inspectDef}
                  size="inspector"
                  maxWidth={232}
                  effectiveCost={getCardCost(game, inspectDef.id, inspectInstanceId)}
                  gilded={isGildedInstance(game, inspectInstanceId)}
                  attunementUnmet={inspect?.kind === 'hand' ? !meetsAttunement(me, inspectDef) : undefined}
                />
              </div>
            </div>
          )}
          <Chronicle entries={chronicle} grow={!inspectDef} />
        </aside>
      </main>

      {/* ============================ Action strip */}
      <div className="relative z-20 flex h-[38px] shrink-0 items-center justify-center gap-2 overflow-hidden border-t px-4" style={{ borderColor: 'rgba(169,123,58,0.25)', background: 'linear-gradient(180deg, rgba(246,240,228,0.9), rgba(234,224,204,0.85))' }}>
        {notice ? <span className="text-[12px] font-semibold text-[#9A2B1E]">{notice}</span> : renderActionStrip()}
      </div>

      {/* ============================ Player dock */}
      <footer className="agora-panel relative z-30 flex shrink-0 flex-col">
        <div className="relative z-10 flex h-[44px] items-center gap-3 px-3" data-testid="player-status-bar">
          <div className={`h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 ${myTurn ? 'border-[#C2913A] shadow-[0_0_10px_rgba(217,164,64,0.6)]' : 'border-[#C9B896]'}`} {...fxAttr.origin(ME)}>
            <WardenPortraitSvg warden="player" className="h-full w-full" />
          </div>
          <RadianceBar value={me.radiance} seat={ME} tone="player" callouts={animMode === 'full' ? [] : callouts.filter((c) => c.kind === 'radiance' && c.player === ME)} />
          <LoomOrbs player={me} seat={ME} />
          <AttunementGems player={me} seat={ME} />
          <button
            type="button"
            disabled={!myTurn || me.hasKindledThisTurn || me.hand.length === 0}
            onClick={() => setSelection((s) => (s.kind === 'kindle' ? { kind: 'none' } : { kind: 'kindle' }))}
            className={`rounded-full border px-3 py-1 font-display text-[11.5px] font-bold tracking-wider transition-all disabled:cursor-not-allowed ${
              selection.kind === 'kindle'
                ? 'border-[#F0D49A] bg-gradient-to-b from-[#D66A43] to-[#8A3618] text-[#FFF6EA] shadow-[0_0_16px_rgba(192,83,46,0.7)]'
                : myTurn && !me.hasKindledThisTurn
                  ? 'animate-ember-pulse border-[#C0532E]/70 bg-[#C0532E]/15 text-[#C0532E] hover:bg-[#C0532E]/25'
                  : 'border-[#C9B896]/60 bg-[#EAE0CC]/50 text-[#8A7F6C]'
            }`}
            title="Kindle a card from hand: +1 max Loom, +1 Attunement in its Order, and trigger its Kindle Echo. Once per turn."
          >
            <FlameIcon className="mr-1 h-3.5 w-3.5" />
            {me.hasKindledThisTurn ? 'Kindled ✓' : selection.kind === 'kindle' ? 'Pick a card…' : 'Kindle'}
          </button>
          <div className="flex items-center gap-1">
            <PileCount label="Deck" value={me.deck.length} />
            <PileCount label="Disc." value={me.discard.length} onClick={() => setPileTab('myDiscard')} title="View your discard pile" />
            <PileCount label="Kindled" value={me.kindlePile.length} onClick={() => setPileTab('myKindle')} title="View your kindled cards" />
          </div>
          <div className="flex-1" />
          {myProjection && (
            <span
              className={`shrink-0 rounded-lg border px-2 py-0.5 text-right leading-tight ${myProjection.total > 0 ? 'border-[#C2913A]/50 bg-[#F7E09E]/30' : 'border-[#C9B896]/50 bg-[#EAE0CC]/50'}`}
              title={myProjection.total > 0 ? `Ending your turn now scores: ${projectionBreakdown(myProjection)}.` : 'You lead at no Shrine, so ending your turn now scores nothing.'}
              data-testid="end-turn-forecast"
            >
              <span className="block text-[8.5px] tracking-wider text-[#8A7F6C] uppercase">End turn now</span>
              <span className={`block font-display text-[12.5px] font-bold ${myProjection.wins ? 'text-[#C2913A]' : myProjection.total > 0 ? 'text-[#3B2A1E]' : 'text-[#8A7F6C]'}`}>
                {myProjection.wins ? `+${myProjection.total} · Victory!` : myProjection.total > 0 ? `+${myProjection.total} Radiance` : 'No score'}
              </span>
            </span>
          )}
          <button
            type="button"
            disabled={!myTurn}
            onClick={() => dispatch({ type: 'end_turn' })}
            className={`agora-btn-endturn relative rounded-xl px-6 py-1.5 text-[14px] font-bold tracking-[0.16em] uppercase ${hints.length > 0 && myTurn ? 'shadow-[0_0_18px_-2px_rgba(217,164,64,0.7)]' : ''}`}
            title={hints.length ? `You still have: ${hints.join(', ')}` : 'End your turn'}
          >
            End Turn
            {hints.length > 0 && <span className="absolute -top-1 -right-1 h-3 w-3 animate-pulse rounded-full border border-[#F0D49A] bg-[#D9A440] shadow-[0_0_8px_rgba(217,164,64,0.9)]" />}
          </button>
        </div>
        {/* Hand dock: 16px of headroom above the 172px cards absorbs the hover/select lift (8px + 4px) plus fan arch, so a lifted card never covers the status bar. */}
        <div className="flex h-[192px] items-end justify-center px-3 pt-4 pb-1" data-testid="hand-dock">
          {me.hand.map((c, i) => {
            const def = getCard(c.cardId);
            const playable = myTurn && legal.some((a) => (a.type === 'play_unit' || a.type === 'play_spell') && a.cardInstanceId === c.instanceId);
            const selected = (selection.kind === 'hand' || selection.kind === 'deployTarget') && selection.instanceId === c.instanceId;
            const mid = (handCount - 1) / 2;
            const tilt = fan ? (i - mid) * 1.4 : 0;
            const arch = fan ? Math.abs(i - mid) * 1.1 : 0;
            return (
              <div
                key={c.instanceId}
                {...fxAttr.hand(c.instanceId)}
                className={`relative transition-transform duration-150 hover:z-30 hover:-translate-y-2 ${selected ? 'z-20 -translate-y-2' : ''}`}
                style={{ marginLeft: i === 0 ? 0 : overlap, zIndex: selected ? 25 : undefined }}
              >
                <div style={{ transform: `rotate(${tilt}deg) translateY(${arch}px)` }}>
                  <CardView
                    card={def}
                    size="hand"
                    effectiveCost={getCardCost(game, c.cardId, c.instanceId)}
                    gilded={isGildedInstance(game, c.instanceId)}
                    attunementUnmet={!meetsAttunement(me, def)}
                    playable={playable && selection.kind !== 'kindle'}
                    selected={selected}
                    kindleHighlight={selection.kind === 'kindle'}
                    className={selected ? 'card-selected' : selection.kind === 'kindle' ? 'card-kindle' : playable ? 'card-playable' : ''}
                    onClick={() => clickHandCard(c)}
                    {...hoverHandlers({ kind: 'hand', instanceId: c.instanceId })}
                  />
                </div>
              </div>
            );
          })}
          {me.hand.length === 0 && <span className="pb-12 font-lore text-[14px] text-[#8A7F6C] italic">Your hand is empty.</span>}
        </div>
      </footer>

      {/* ============================ Overlays */}
      {pileTab && (
        <PileViewer
          game={game}
          warden={warden}
          tab={pileTab}
          setTab={setPileTab}
          onClose={() => setPileTab(null)}
          onInspect={(cardId) => setHover(cardId ? { kind: 'card', cardId } : null)}
        />
      )}
      {confirmLeave && trial && game.phase !== 'gameover' && (
        <div
          className="fixed inset-0 z-[70] flex animate-fade-in items-center justify-center p-4 backdrop-blur-[3px]"
          style={{ background: 'rgba(59, 42, 30, 0.45)' }}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="forfeit-title"
          aria-describedby="forfeit-desc"
          data-testid="battle-forfeit-dialog"
          onClick={() => setConfirmLeave(false)}
        >
          <div
            className="agora-panel flex w-full max-w-[460px] animate-pop-in flex-col items-center gap-3 rounded-2xl px-6 py-5 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="forfeit-title" className="font-display text-xl font-bold tracking-[0.14em] text-[#9A2B1E] uppercase">
              Leaving forfeits this bout
            </h2>
            <p id="forfeit-desc" className="font-lore text-[16px] leading-snug text-[#735844] italic">
              Sanctum Trial · {trial.label}. {trial.forfeitNote}
            </p>
            <p className="text-[12px] text-[#8A7F6C]">Reloading or closing the tab mid-bout counts as a forfeit too.</p>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmLeave(false)}
                className="agora-btn-terracotta rounded-xl px-6 py-2 text-[14px] font-bold tracking-widest uppercase"
                data-testid="battle-forfeit-cancel"
              >
                Stay and fight
              </button>
              <button
                type="button"
                onClick={onExit}
                className="rounded-xl border px-5 py-2 font-display text-[13px] font-bold tracking-wider"
                style={{ borderColor: 'rgba(154,43,30,0.5)', background: 'rgba(154,43,30,0.12)', color: '#9A2B1E' }}
                data-testid="battle-forfeit-confirm"
              >
                Forfeit &amp; leave
              </button>
            </div>
          </div>
        </div>
      )}
      {game.phase === 'mulligan' && <MulliganOverlay hand={me.hand} warden={warden} seat={ME} modifiers={modifiers} onConfirm={confirmMulligan} />}
      {game.phase === 'gameover' && showSummary && (
        <MatchSummaryModal
          warden={warden}
          won={game.winner === ME}
          playerRadiance={me.radiance}
          aiRadiance={foe.radiance}
          stats={{ ...stats, turns: Math.max(stats.turns, game.turnNumber) }}
          nextWarden={trial ? null : nextWarden}
          onRematch={onRematch}
          onNextWarden={!trial && nextWarden ? () => onNextWarden(nextWarden.id) : undefined}
          onExit={onExit}
          trialContinue={trial ? { label: trial.label, onContinue: trial.onContinue } : undefined}
        />
      )}
    </div>
  );
}

export default BattlefieldScreen;