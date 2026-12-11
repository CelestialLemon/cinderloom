// Cinderloom — compact board unit tile for the 3-Shrine lane layout.
import type { MouseEvent, ReactElement } from 'react';
import {
  getEffectiveArmor,
  getEffectiveMaxVitality,
  getEffectivePower,
  hasKeyword,
  RULES_GLOSSARY,
  type CardDef,
  type DialPhase,
  type GameState,
  type Keyword,
  type PlayerIndex,
  type UnitState,
} from '../../engine';
import { CardArtSvg, KEYWORD_LABELS, KeywordIconSvg, ORDER_META } from '../../art';
import type { Callout, UnitCalloutTone } from './chronicle';

export type UnitTargetKind = 'strike' | 'volley' | 'spell' | 'deploy';
export type UnitCallout = Extract<Callout, { kind: 'unit' }>;

export interface CombatPreview {
  text: string;
  /** good = favourable for the attacker, bad = attacker dies, even = trade. */
  tone: 'good' | 'bad' | 'even';
}

export interface UnitTileProps {
  unit: UnitState;
  card: CardDef;
  dial: DialPhase;
  activePlayer: PlayerIndex;
  /** Local player's seat (default 0). */
  perspective?: PlayerIndex;
  /** A friendly unit that can act right now. */
  ready?: boolean;
  selected?: boolean;
  target?: UnitTargetKind | null;
  preview?: CombatPreview | null;
  callouts?: readonly UnitCallout[];
  onClick?: (e: MouseEvent<HTMLDivElement>) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

// ---------------------------------------------------------------- combat math

/** Damage that would actually land on `u` from `amount`, honouring Armor then Aegis. */
function landed(u: UnitState, amount: number): { dmg: number; aegis: boolean } {
  const afterArmor = Math.max(0, amount - getEffectiveArmor(u));
  if (afterArmor <= 0) return { dmg: 0, aegis: false };
  if (hasKeyword(u, 'aegis')) return { dmg: 0, aegis: true };
  return { dmg: afterArmor, aegis: false };
}

/** Zenith bonus the attacker would get on a Strike right now. */
export function zenithBonus(state: Pick<GameState, 'dial' | 'activePlayer'>, attacker: UnitState): number {
  return state.dial === 'zenith' && attacker.owner === state.activePlayer ? 1 : 0;
}

/** Live preview of a Strike (Zenith, Quickblade, Armor and Aegis aware). */
export function previewStrike(state: Pick<GameState, 'dial' | 'activePlayer'>, attacker: UnitState, defender: UnitState): CombatPreview {
  const atk = getEffectivePower(attacker) + zenithBonus(state, attacker);
  const def = getEffectivePower(defender);
  const out = landed(defender, atk);
  const kills = out.dmg >= defender.vitality;
  const quick = hasKeyword(attacker, 'quickblade');
  if (quick && kills) return { text: `Quickblade LETHAL! Deal ${out.dmg} / Take 0`, tone: 'good' };
  const back = landed(attacker, def);
  const dies = back.dmg >= attacker.vitality;
  const deal = out.aegis ? 'Breaks Aegis!' : `Deal ${out.dmg}`;
  const take = back.aegis ? 'Aegis holds' : `Take ${back.dmg}`;
  const suffix = kills && dies ? ' · Trade' : kills ? ' · LETHAL' : dies ? ' · You fall' : '';
  return { text: `${deal} / ${take}${suffix}`, tone: kills && !dies ? 'good' : dies && !kills ? 'bad' : 'even' };
}

/** Live preview of a Volley (no counter-damage, no Zenith bonus). */
export function previewVolley(attacker: UnitState, defender: UnitState): CombatPreview {
  const dmg = getEffectivePower(attacker);
  const out = landed(defender, dmg);
  if (out.aegis) return { text: `Volley ${dmg} · Breaks Aegis!`, tone: 'even' };
  const kills = out.dmg >= defender.vitality;
  return { text: `Volley ${out.dmg} (0 dmg)${kills ? ' · LETHAL' : ''}`, tone: kills ? 'good' : 'even' };
}

// ---------------------------------------------------------------- visuals

const TARGET_RING: Readonly<Record<UnitTargetKind, string>> = {
  strike: '0 0 0 2px rgba(244,63,94,0.95), 0 0 18px 2px rgba(244,63,94,0.6)',
  volley: '0 0 0 2px rgba(34,211,238,0.95), 0 0 18px 2px rgba(34,211,238,0.55)',
  spell: '0 0 0 2px rgba(196,181,253,0.95), 0 0 18px 2px rgba(167,139,250,0.55)',
  deploy: '0 0 0 2px rgba(252,211,77,0.95), 0 0 18px 2px rgba(251,191,36,0.55)',
};

const CALLOUT_STYLE: Readonly<Record<UnitCalloutTone, string>> = {
  damage: 'text-rose-100 bg-rose-700/90 border-rose-300',
  blocked: 'text-slate-100 bg-slate-700/90 border-slate-300',
  heal: 'text-emerald-50 bg-emerald-700/90 border-emerald-300',
  buff: 'text-amber-950 bg-amber-300/95 border-amber-100',
  aegis: 'text-sky-50 bg-sky-600/90 border-sky-200',
  freeze: 'text-cyan-950 bg-cyan-200/95 border-white',
  keyword: 'text-amber-50 bg-violet-700/90 border-violet-300',
  death: 'text-rose-50 bg-black/90 border-rose-400',
  resist: 'text-amber-50 bg-stone-700/90 border-amber-300',
};

export function CalloutTag({ callout, index }: { callout: UnitCallout; index: number }): ReactElement {
  return (
    <span
      className={`animate-callout pointer-events-none absolute top-1/3 left-1/2 z-30 rounded-md border px-1.5 py-0.5 font-display text-[13px] font-bold whitespace-nowrap shadow-lg ${CALLOUT_STYLE[callout.tone]}`}
      style={{ marginTop: index * -16, animationDelay: `${index * 120}ms` }}
    >
      {callout.text}
    </span>
  );
}

function Medallion({ value, kind, state, title }: { value: number; kind: 'power' | 'vitality'; state: 'base' | 'buffed' | 'wounded' | 'full'; title: string }) {
  const bg =
    state === 'buffed'
      ? 'radial-gradient(circle at 35% 30%, #fff1c7, #e8b33a 55%, #6b4e17)'
      : kind === 'power'
        ? 'radial-gradient(circle at 35% 30%, #fdba74, #c2410c 60%, #431407)'
        : state === 'wounded'
          ? 'radial-gradient(circle at 35% 30%, #fda4af, #be123c 60%, #4c0519)'
          : 'radial-gradient(circle at 35% 30%, #86efac, #15803d 60%, #052e16)';
  return (
    <div
      className="flex h-[24px] min-w-[24px] items-center justify-center px-1 font-display text-[13.5px] leading-none font-bold"
      style={{
        background: bg,
        color: state === 'buffed' ? '#2a1a04' : '#fff',
        border: `1.5px solid ${state === 'buffed' ? '#fff8dc' : 'rgba(255,240,210,0.6)'}`,
        borderRadius: kind === 'power' ? 6 : 999,
        boxShadow: state === 'buffed' ? '0 0 10px 1px rgba(252,211,77,0.85)' : '0 1px 4px rgba(0,0,0,0.75)',
        textShadow: state === 'buffed' ? 'none' : '0 1px 2px rgba(0,0,0,0.9)',
      }}
      title={title}
    >
      {value}
    </div>
  );
}

/** A unit on the board. Fills its slot (width & height 100%). */
export function UnitTile({
  unit,
  card,
  dial,
  activePlayer,
  perspective = 0,
  ready = false,
  selected = false,
  target = null,
  preview = null,
  callouts = [],
  onClick,
  onMouseEnter,
  onMouseLeave,
}: UnitTileProps): ReactElement {
  const meta = ORDER_META[card.order];
  const power = getEffectivePower(unit);
  const maxVit = getEffectiveMaxVitality(unit);
  const armor = getEffectiveArmor(unit);
  const friendly = unit.owner === perspective;
  const powerBuffed = unit.tempPower > 0 || power > (card.power ?? 0);
  const zenith = dial === 'zenith' && unit.owner === activePlayer && unit.slot === 'vanguard' && ready;
  const vitState: 'buffed' | 'wounded' | 'full' = unit.vitality < maxVit ? 'wounded' : maxVit > (card.vitality ?? 0) ? 'buffed' : 'full';
  const aegis = hasKeyword(unit, 'aegis');
  const frozen = unit.frozen > 0;
  const ownersTurn = unit.owner === activePlayer;
  const status = frozen
    ? 'Frozen'
    : ownersTurn && unit.summonedThisTurn && !hasKeyword(unit, 'swift')
      ? 'Resting'
      : ownersTurn && unit.actedThisTurn
        ? 'Exhausted'
        : null;
  const statusLabel = status ?? (ready ? 'Ready' : null);
  const muted = ownersTurn && !!status && !target;
  const keywordPills: Array<{ key: string; icon: Keyword; label: string; tone: string; title: string }> = [];
  for (const k of unit.keywords) {
    if (k === 'armor' || k === 'aegis') continue;
    keywordPills.push({ key: k, icon: k, label: KEYWORD_LABELS[k], tone: 'border-amber-200/35 bg-black/60 text-amber-100', title: `${KEYWORD_LABELS[k]}: ${RULES_GLOSSARY[KEYWORD_LABELS[k]] ?? ''}` });
  }
  if (armor > 0) keywordPills.push({ key: 'armor', icon: 'armor', label: `Armor ${armor}`, tone: 'border-slate-200/50 bg-slate-700/80 text-slate-50', title: `Armor ${armor}: reduces damage taken` });
  if (aegis) keywordPills.push({ key: 'aegis', icon: 'aegis', label: 'Aegis', tone: 'border-sky-200/60 bg-sky-700/70 text-sky-50', title: 'Aegis: prevents the next damage' });

  let shadow = '0 4px 12px -4px rgba(0,0,0,0.85)';
  if (target) shadow = TARGET_RING[target];
  else if (selected) shadow = '0 0 0 2px rgba(255,236,170,0.95), 0 0 22px 2px rgba(232,201,122,0.7)';
  else if (ready) shadow = '0 0 0 1.5px rgba(134,239,172,0.7), 0 0 14px -2px rgba(201,162,75,0.6)';

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={`${card.name} ${power}/${unit.vitality}`}
      data-fx-unit={unit.instanceId}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`group relative flex h-full w-full overflow-visible rounded-lg transition-all duration-150 select-none ${onClick ? 'cursor-pointer' : ''} ${
        ready && !selected ? 'hover:-translate-y-0.5' : ''
      } ${muted ? 'opacity-75 saturate-[0.7]' : ''}`}
      style={{ boxShadow: shadow }}
    >
      <div
        className="relative flex h-full w-full overflow-hidden rounded-lg bg-[#110e15]"
        style={{
          border: `1px solid ${friendly ? 'rgba(201,162,75,0.5)' : 'rgba(244,114,182,0.32)'}`,
          borderLeftWidth: 3,
          borderLeftColor: meta.accent,
        }}
      >
        {/* Atmospheric art backdrop + scrims for crisp text contrast */}
        <CardArtSvg card={card} className="pointer-events-none absolute inset-0 h-full w-full scale-110 transition-transform duration-300 group-hover:scale-[1.14]" />
        <div className="pointer-events-none absolute inset-0" style={{ background: `linear-gradient(90deg, rgba(17,14,21,0.05) 0%, rgba(17,14,21,0.55) 45%, rgba(17,14,21,0.9) 100%)` }} />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/80" />
        <div className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(ellipse 70% 90% at 0% 100%, ${meta.primary}40, transparent 70%)` }} />
        {aegis && (
          <div
            className="pointer-events-none absolute inset-0 rounded-md"
            style={{ boxShadow: 'inset 0 0 16px 3px rgba(125,211,252,0.7)' }}
            title="Aegis: prevents the next damage"
          />
        )}
        {/* Body */}
        <div className="relative flex min-w-0 flex-1 flex-col justify-between gap-0.5 px-1.5 py-1">
          <div className="flex min-w-0 items-start gap-1">
            <span
              className="min-w-0 flex-1 truncate font-display text-[12px] leading-tight font-bold text-[#fdf6e6] [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]"
              title={card.name}
            >
              {card.name}
            </span>
            {statusLabel && (
              <span
                className={`shrink-0 rounded-full border px-1.5 py-[1px] text-[8.5px] leading-tight font-bold tracking-wider uppercase shadow ${
                  statusLabel === 'Frozen'
                    ? 'border-cyan-100/80 bg-cyan-500/40 text-cyan-50'
                    : statusLabel === 'Ready'
                      ? 'border-emerald-200/70 bg-emerald-600/45 text-emerald-50'
                      : 'border-white/20 bg-black/70 text-[#cfc3aa]'
                }`}
              >
                {statusLabel}
              </span>
            )}
          </div>
          <div className="flex max-h-[34px] min-h-[15px] flex-wrap items-center gap-[3px] overflow-hidden">
            {keywordPills.map((k) => (
              <span
                key={k.key}
                className={`flex items-center gap-[3px] rounded-full border py-[1px] pr-1.5 pl-1 text-[9px] leading-none font-semibold backdrop-blur-[1px] ${k.tone}`}
                title={k.title}
              >
                <KeywordIconSvg keyword={k.icon} className="h-2.5 w-2.5" />
                {k.label}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <Medallion value={power} kind="power" state={powerBuffed ? 'buffed' : 'base'} title={`Power ${power}${unit.tempPower ? ` (${unit.tempPower > 0 ? '+' : ''}${unit.tempPower} this turn)` : ''}`} />
            {zenith && (
              <span className="rounded bg-amber-300/90 px-1 text-[9px] font-bold text-amber-950 shadow-[0_0_8px_rgba(252,211,77,0.8)]" title="Zenith: Strikes deal +1">
                +1
              </span>
            )}
            <div className="flex-1" />
            <Medallion value={unit.vitality} kind="vitality" state={vitState} title={`Vitality ${unit.vitality}/${maxVit}`} />
          </div>
        </div>
        {frozen && (
          <div
            className="pointer-events-none absolute inset-0 rounded-lg"
            style={{
              background: 'linear-gradient(135deg, rgba(165,243,252,0.35), rgba(14,116,144,0.15) 50%, rgba(207,250,254,0.3))',
              boxShadow: 'inset 0 0 0 1px rgba(207,250,254,0.7)',
            }}
          />
        )}
      </div>
      {ready && !selected && !target && <span aria-hidden="true" className="fx-ready-glow" />}
      {target && <div className="animate-target-pulse pointer-events-none absolute inset-0 rounded-lg" style={{ boxShadow: TARGET_RING[target] }} />}
      {preview && (
        <span
          className={`pointer-events-none absolute -top-2.5 left-1/2 z-20 -translate-x-1/2 rounded-full border px-2 py-[1px] text-[10px] font-bold whitespace-nowrap shadow-lg ${
            preview.tone === 'good'
              ? 'border-amber-200 bg-amber-400 text-amber-950'
              : preview.tone === 'bad'
                ? 'border-rose-200 bg-rose-700 text-rose-50'
                : target === 'volley'
                  ? 'border-cyan-200 bg-cyan-700 text-cyan-50'
                  : 'border-rose-300/80 bg-[#3b0d18] text-rose-100'
          }`}
        >
          {preview.text}
        </span>
      )}
      {callouts.map((c, i) => (
        <CalloutTag key={c.id} callout={c} index={i} />
      ))}
    </div>
  );
}

export default UnitTile;
