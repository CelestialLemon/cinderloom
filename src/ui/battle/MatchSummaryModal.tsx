// Cinderloom — Victory / Defeat summary with the match breakdown.
import type { ReactElement } from 'react';
import { RADIANCE_TO_WIN, type Warden } from '../../engine';
import { RadianceIconSvg, WardenPortraitSvg } from '../../art';
import { TIER_META } from '../hub/TitleHub';
import { totalRadiance, type MatchStats, type RadianceBreakdown } from './chronicle';

export interface MatchSummaryModalProps {
  warden: Warden;
  won: boolean;
  playerRadiance: number;
  aiRadiance: number;
  stats: MatchStats;
  /** The Warden that follows this one in `WARDENS`, if any. */
  nextWarden?: Warden | null;
  onRematch: () => void;
  onNextWarden?: () => void;
  onExit: () => void;
  /** Sanctum Trial bout: show a single "Continue Trial" action instead of Rematch / Next / Exit. */
  trialContinue?: { label: string; onContinue: () => void };
}

const SOURCES: ReadonlyArray<[keyof RadianceBreakdown, string]> = [
  ['claims', 'Claims'],
  ['shrines', 'Shrines'],
  ['triad', 'Triad'],
  ['abilities', 'Abilities & Fatigue'],
];

function BreakdownColumn({ label, b, accent }: { label: string; b: RadianceBreakdown; accent: string }) {
  const total = Math.max(1, totalRadiance(b));
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <div className="font-display text-[11px] font-bold tracking-widest uppercase" style={{ color: accent }}>
        {label}
      </div>
      {SOURCES.map(([k, name]) => (
        <div key={k} className="flex items-center gap-2 text-[12px]">
          <span className="w-[118px] shrink-0 text-[#b5a890]">{name}</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/5">
            <div className="h-full rounded-full" style={{ width: `${(b[k] / total) * 100}%`, background: accent }} />
          </div>
          <span className="w-5 text-right font-display font-bold text-[#f3ead8]">{b[k]}</span>
        </div>
      ))}
    </div>
  );
}

export function MatchSummaryModal({
  warden,
  won,
  playerRadiance,
  aiRadiance,
  stats,
  nextWarden,
  onRematch,
  onNextWarden,
  onExit,
  trialContinue,
}: MatchSummaryModalProps): ReactElement {
  const tier = TIER_META[warden.tier];
  const quote = won ? warden.quotes.defeat : warden.quotes.victory;
  return (
    <div className="absolute inset-0 z-50 flex animate-fade-in items-center justify-center bg-black/75 p-4 backdrop-blur-[3px]" role="dialog" aria-modal="true" aria-label={won ? 'Victory' : 'Defeat'}>
      <div
        className={`panel-brass relative flex max-h-full w-full max-w-[620px] animate-pop-in flex-col items-center gap-4 overflow-y-auto rounded-2xl px-6 py-6 ${
          won ? 'shadow-[0_0_80px_-10px_rgba(252,211,77,0.55)]' : 'shadow-[0_0_80px_-10px_rgba(244,63,94,0.45)]'
        }`}
      >
        <div
          className="pointer-events-none absolute inset-0 rounded-2xl"
          style={{
            background: won
              ? 'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(252,211,77,0.18), transparent 70%)'
              : 'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(244,63,94,0.16), transparent 70%)',
          }}
        />
        <h2
          className={`relative font-display text-4xl font-bold tracking-[0.25em] uppercase ${won ? 'text-gilded' : 'text-rose-300'}`}
          style={{ textShadow: won ? undefined : '0 0 18px rgba(244,63,94,0.5)' }}
        >
          {won ? 'Victory' : 'Defeat'}
        </h2>
        <div className="relative flex items-center gap-4">
          <div className={`h-24 w-24 shrink-0 overflow-hidden rounded-full border-2 ${won ? 'border-white/20 grayscale-[0.5]' : 'border-rose-300/70'}`}>
            <WardenPortraitSvg warden={warden.id} className="h-full w-full" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-lg font-bold text-[#fbf3e0]">{warden.name}</span>
              <span className="rounded-full border px-2 py-0.5 font-display text-[10px] font-bold tracking-wider uppercase" style={{ color: tier.color, background: tier.bg, borderColor: `${tier.color}55` }}>
                {tier.label}
              </span>
            </div>
            <p className="mt-1 font-lore text-[16px] leading-snug text-[#e9dfca] italic">“{quote}”</p>
          </div>
        </div>
        <div className="relative flex items-center gap-3 font-display text-3xl font-bold">
          <RadianceIconSvg className="h-7 w-7 text-amber-300" />
          <span className={won ? 'text-amber-200' : 'text-[#e9dfca]'}>{playerRadiance}</span>
          <span className="text-xl text-[#8a7f6c]">—</span>
          <span className={won ? 'text-[#b5a890]' : 'text-rose-200'}>{aiRadiance}</span>
          <span className="text-[12px] font-semibold tracking-widest text-[#8a7f6c] uppercase">/ {RADIANCE_TO_WIN} Radiance</span>
        </div>
        <div className="relative grid w-full grid-cols-4 gap-2 text-center">
          {[
            ['Turns', stats.turns],
            ['Kindled', `${stats.cardsKindled[0]} · ${stats.cardsKindled[1]}`],
            ['Units Slain', `${stats.unitsSlain[0]} · ${stats.unitsSlain[1]}`],
            ['Dial Turns', stats.dialTurns],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-[rgba(201,162,75,0.2)] bg-black/30 px-2 py-1.5">
              <div className="font-display text-lg font-bold text-[#f3ead8]">{v}</div>
              <div className="text-[10px] tracking-wider text-[#8a7f6c] uppercase">{k}</div>
            </div>
          ))}
        </div>
        <p className="relative -mt-2 text-[10.5px] text-[#6f6656]">Paired values read You · {warden.name}.</p>
        <div className="relative flex w-full flex-col gap-4 rounded-xl border border-[rgba(201,162,75,0.18)] bg-black/25 p-3 sm:flex-row">
          <BreakdownColumn label="Your Radiance" b={stats.radiance[0]} accent="#fcd34d" />
          <BreakdownColumn label={`${warden.name}'s Radiance`} b={stats.radiance[1]} accent="#fb7185" />
        </div>
        {trialContinue ? (
          <div className="relative flex flex-col items-center gap-1">
            <button type="button" onClick={trialContinue.onContinue} className="btn-ember rounded-xl px-8 py-2 font-display text-[14px] font-bold tracking-widest uppercase" data-testid="trial-continue">
              Continue Trial ›
            </button>
            <span className="text-[11px] text-[#8a7f6c]">Sanctum Trial · {trialContinue.label}</span>
          </div>
        ) : (
        <div className="relative flex flex-wrap justify-center gap-2">
          <button type="button" onClick={onRematch} className="btn-ember rounded-xl px-6 py-2 font-display text-[14px] font-bold tracking-widest uppercase">
            ⟲ Rematch
          </button>
          {nextWarden && onNextWarden && (
            <button type="button" onClick={onNextWarden} className="btn-brass rounded-xl px-5 py-2 font-display text-[13px] font-bold tracking-wider">
              Challenge {nextWarden.name} ›
            </button>
          )}
          <button type="button" onClick={onExit} className="btn-brass rounded-xl px-5 py-2 font-display text-[13px] font-bold tracking-wider">
            Return to Sanctum
          </button>
        </div>
        )}
      </div>
    </div>
  );
}

export default MatchSummaryModal;
