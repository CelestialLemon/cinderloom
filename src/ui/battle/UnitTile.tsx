// Cinderloom — carved stone & fresco unit plaques for the 3-Shrine lane layout.
// Sunstone Agora light mode: friendly units are warm sunlit marble with
// terracotta-bronze trim; enemy units are cool Aegean-slate marble with azure
// trim, so friend vs foe reads at a single glance.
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

/** Carved targeting highlight: terracotta for strikes, azure for volleys/spells, gold for deploy. */
const TARGET_RING: Readonly<Record<UnitTargetKind, string>> = {
  strike: '0 0 0 2px rgba(192,83,46,0.95), 0 0 16px 2px rgba(192,83,46,0.55)',
  volley: '0 0 0 2px rgba(46,110,158,0.95), 0 0 16px 2px rgba(46,110,158,0.5)',
  spell: '0 0 0 2px rgba(142,90,122,0.95), 0 0 16px 2px rgba(142,90,122,0.5)',
  deploy: '0 0 0 2px rgba(194,145,58,0.95), 0 0 16px 2px rgba(194,145,58,0.5)',
};

/** Light-mode callout chips on marble. */
const CALLOUT_STYLE: Readonly<Record<UnitCalloutTone, string>> = {
  damage: 'text-[#FFF6EA] bg-[#9A2B1E] border-[#D66A43]',
  blocked: 'text-[#3B2A1E] bg-[#E4EEF5] border-[#2E6E9E]',
  heal: 'text-[#FFF8EC] bg-[#52642B] border-[#8BA052]',
  buff: 'text-[#3B2A1E] bg-[#F7E09E] border-[#C2913A]',
  aegis: 'text-[#FFF8EC] bg-[#2E6E9E] border-[#F0D49A]',
  freeze: 'text-[#1E4E75] bg-[#D7ECF7] border-white',
  keyword: 'text-[#FFF6EA] bg-[#8E5A7A] border-[#D7B8CE]',
  death: 'text-[#FFF6EA] bg-[#3B2A1E] border-[#C0532E]',
  resist: 'text-[#3B2A1E] bg-[#EAE0CC] border-[#A97B3A]',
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

/** Carved stat roundel: terracotta-bronze Power shield, azure/olive Vitality medallion. */
function Medallion({ value, kind, state, title }: { value: number; kind: 'power' | 'vitality'; state: 'base' | 'buffed' | 'wounded' | 'full'; title: string }) {
  const buffed = state === 'buffed';
  const wounded = state === 'wounded';
  const bg =
    buffed
      ? 'radial-gradient(circle at 35% 30%, #F7E09E, #D9A440 55%, #A97B3A)'
      : kind === 'power'
        ? 'radial-gradient(circle at 35% 30%, #D66A43, #C0532E 55%, #8A3618)'
        : wounded
          ? 'radial-gradient(circle at 35% 30%, #C4544A, #9A2B1E 60%, #6E1D14)'
          : 'radial-gradient(circle at 35% 30%, #4D8EC0, #2E6E9E 60%, #1E4E75)';
  return (
    <div
      className="flex h-[24px] min-w-[24px] items-center justify-center px-1 font-display text-[13.5px] leading-none font-bold"
      style={{
        background: bg,
        color: '#FFF8EC',
        border: `1.5px solid ${buffed ? '#F0D49A' : wounded ? '#D66A43' : kind === 'power' ? '#F0D49A' : '#8BA052'}`,
        borderRadius: kind === 'power' ? 6 : 999,
        boxShadow: buffed
          ? '0 0 10px 1px rgba(217,164,64,0.85), 0 1px 3px rgba(59,42,30,0.4)'
          : '0 1px 3px rgba(59,42,30,0.45), inset 0 1px 0 rgba(255,255,255,0.3)',
        textShadow: '0 1px 1px rgba(59,42,30,0.55)',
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
  const keywordPills: Array<{ key: string; icon: Keyword; label: string; title: string }> = [];
  for (const k of unit.keywords) {
    if (k === 'armor' || k === 'aegis') continue;
    keywordPills.push({ key: k, icon: k, label: KEYWORD_LABELS[k], title: `${KEYWORD_LABELS[k]}: ${RULES_GLOSSARY[KEYWORD_LABELS[k]] ?? ''}` });
  }
  if (armor > 0) keywordPills.push({ key: 'armor', icon: 'armor', label: `Armor ${armor}`, title: `Armor ${armor}: reduces damage taken` });
  if (aegis) keywordPills.push({ key: 'aegis', icon: 'aegis', label: 'Aegis', title: 'Aegis: prevents the next damage' });

  let shadow = '0 3px 8px -3px rgba(59,42,30,0.4)';
  if (target) shadow = TARGET_RING[target];
  else if (selected) shadow = '0 0 0 2px rgba(192,83,46,0.95), 0 0 0 4px rgba(217,164,64,0.8), 0 6px 14px -6px rgba(90,60,30,0.5)';
  else if (ready) shadow = '0 0 0 1.5px rgba(194,145,58,0.75), 0 0 12px -2px rgba(217,164,64,0.55)';

  // Friendly: warm sunlit marble + terracotta-bronze. Enemy: cool Aegean slate + azure.
  const plaqueBg = friendly
    ? 'linear-gradient(165deg, #FFFDF8 0%, #F7EDE0 100%)'
    : 'linear-gradient(165deg, #F5F9FC 0%, #E4EEF5 100%)';
  const trim = friendly ? '#C0532E' : '#2E6E9E';
  const headerBg = friendly
    ? 'linear-gradient(180deg, #E8C9A0 0%, #D9B483 100%)'
    : 'linear-gradient(180deg, #CFE0EC 0%, #B9D0E0 100%)';

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={`${card.name} ${power}/${unit.vitality}`}
      data-fx-unit={unit.instanceId}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`group relative flex h-full w-full overflow-visible rounded-lg select-none ${onClick ? 'cursor-pointer' : ''} ${
        ready && !selected ? 'hover:-translate-y-0.5' : ''
      } ${muted ? 'opacity-80 saturate-[0.75]' : ''}`}
      style={{ boxShadow: shadow, transition: 'box-shadow 0.15s ease, transform 0.15s ease' }}
    >
      <div
        className="relative flex h-full w-full overflow-hidden rounded-lg"
        style={{
          background: plaqueBg,
          border: `1px solid ${trim}`,
          borderLeftWidth: 3,
          borderLeftColor: meta.accent,
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.65), inset 0 -2px 0 rgba(169,123,58,0.14)',
        }}
      >
        {/* Fresco portrait strip, framed in a bronze hairline */}
        <div className="relative h-full w-[38%] shrink-0 overflow-hidden" style={{ borderRight: '1px solid rgba(169,123,58,0.55)' }}>
          <CardArtSvg card={card} className="h-full w-full scale-105 transition-transform duration-300 group-hover:scale-110" />
          <div className="pointer-events-none absolute inset-0" style={{ boxShadow: 'inset 0 0 0 1.5px rgba(169,123,58,0.6), inset 0 0 10px rgba(59,42,30,0.18)' }} />
        </div>
        {/* Body */}
        <div className="relative flex min-w-0 flex-1 flex-col justify-between gap-0.5 px-1.5 py-1">
          {/* Bronze header bar: name + status */}
          <div className="flex min-w-0 items-center gap-1 rounded-sm px-1 py-[1px]" style={{ background: headerBg, boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.5)' }}>
            <span className="min-w-0 flex-1 truncate font-display text-[12px] leading-tight font-bold text-[#3B2A1E]" title={card.name}>
              {card.name}
            </span>
            {statusLabel && (
              <span
                className={`shrink-0 rounded-full border px-1.5 py-[1px] text-[8.5px] leading-tight font-bold tracking-wider uppercase ${
                  statusLabel === 'Frozen'
                    ? 'border-[#A8D5EE] bg-[#D7ECF7] text-[#1E4E75]'
                    : statusLabel === 'Ready'
                      ? 'border-[#8BA052] bg-[#EAF0D8] text-[#4A5624]'
                      : 'border-[#C9B896] bg-[#F2EADA] text-[#735844]'
                }`}
              >
                {statusLabel}
              </span>
            )}
          </div>
          {/* Keyword / status pills */}
          <div className="flex max-h-[34px] min-h-[15px] flex-wrap items-center gap-[3px] overflow-hidden">
            {keywordPills.map((k) => (
              <span
                key={k.key}
                className="flex items-center gap-[3px] rounded-full border py-[1px] pr-1.5 pl-1 text-[9px] leading-none font-semibold"
                style={{ borderColor: 'rgba(169,123,58,0.45)', background: 'rgba(251,248,241,0.9)', color: '#735844' }}
                title={k.title}
              >
                <KeywordIconSvg keyword={k.icon} className="h-2.5 w-2.5" />
                {k.label}
              </span>
            ))}
          </div>
          {/* Stat roundels */}
          <div className="flex items-center gap-1">
            <Medallion value={power} kind="power" state={powerBuffed ? 'buffed' : 'base'} title={`Power ${power}${unit.tempPower ? ` (${unit.tempPower > 0 ? '+' : ''}${unit.tempPower} this turn)` : ''}`} />
            {zenith && (
              <span className="rounded bg-[#F7E09E] px-1 text-[9px] font-bold text-[#3B2A1E] shadow-[0_0_8px_rgba(217,164,64,0.8)]" title="Zenith: Strikes deal +1">
                +1
              </span>
            )}
            <div className="flex-1" />
            <Medallion value={unit.vitality} kind="vitality" state={vitState} title={`Vitality ${unit.vitality}/${maxVit}`} />
          </div>
        </div>
        {/* Aegis: shimmering sunlit golden-marble diamond crest */}
        {aegis && (
          <div
            className="pointer-events-none absolute inset-0 rounded-md"
            style={{ boxShadow: 'inset 0 0 14px 3px rgba(217,164,64,0.65)' }}
            title="Aegis: prevents the next damage"
          >
            <span
              className="absolute top-1 right-1 h-3 w-3 rotate-45 rounded-[2px]"
              style={{ background: 'linear-gradient(135deg, #F7E09E, #D9A440)', border: '1px solid #F0D49A', boxShadow: '0 0 6px rgba(217,164,64,0.8)' }}
            />
          </div>
        )}
        {/* Frozen: frosted pale-Aegean crystal glaze + frost diamond */}
        {frozen && (
          <div
            className="pointer-events-none absolute inset-0 rounded-lg"
            style={{
              background: 'rgba(168, 213, 238, 0.45)',
              boxShadow: 'inset 0 0 0 1px rgba(215,236,247,0.9), inset 0 0 12px rgba(168,213,238,0.6)',
            }}
          >
            <span
              className="absolute top-1 right-1 h-3 w-3 rotate-45 rounded-[2px]"
              style={{ background: 'linear-gradient(135deg, #EAF6FC, #A8D5EE)', border: '1px solid white', boxShadow: '0 0 6px rgba(168,213,238,0.9)' }}
            />
          </div>
        )}
      </div>
      {ready && !selected && !target && <span aria-hidden="true" className="fx-ready-glow" />}
      {target && <div className="animate-target-pulse pointer-events-none absolute inset-0 rounded-lg" style={{ boxShadow: TARGET_RING[target] }} />}
      {preview && (
        <span
          className={`pointer-events-none absolute -top-2.5 left-1/2 z-20 -translate-x-1/2 rounded-full border px-2 py-[1px] text-[10px] font-bold whitespace-nowrap shadow-lg ${
            preview.tone === 'good'
              ? 'border-[#8BA052] bg-[#EAF0D8] text-[#4A5624]'
              : preview.tone === 'bad'
                ? 'border-[#D66A43] bg-[#9A2B1E] text-[#FFF6EA]'
                : target === 'volley'
                  ? 'border-[#2E6E9E] bg-[#E4EEF5] text-[#1E4E75]'
                  : 'border-[#C0532E] bg-[#FBF8F1] text-[#8A3618]'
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