// Cinderloom — Victory / Defeat summary with the match breakdown.
// Sunstone Agora: a sunlit Parian-marble temple tablet over a warm travertine
// backdrop, with Greek-key friezes, carved Cinzel headings and mosaic laurels.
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
          <span className="w-[118px] shrink-0 text-[#735844]">{name}</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: 'rgba(205,189,158,0.45)' }}>
            <div className="h-full rounded-full" style={{ width: `${(b[k] / total) * 100}%`, background: accent }} />
          </div>
          <span className="w-5 text-right font-display font-bold text-[#3B2A1E]">{b[k]}</span>
        </div>
      ))}
    </div>
  );
}

/** Mosaic Radiance laurel: a fan of terracotta/gold/azure tesserae. */
function MosaicLaurel({ won }: { won: boolean }) {
  const tones = won ? ['#D66A43', '#D9A440', '#C2913A', '#D66A43', '#D9A440'] : ['#8E5A7A', '#B47EA0', '#8E5A7A', '#B47EA0', '#8E5A7A'];
  return (
    <div className="flex items-center justify-center gap-1" aria-hidden>
      {tones.map((c, i) => (
        <span
          key={i}
          className="h-2.5 w-2.5 rotate-45 rounded-[2px]"
          style={{ background: c, border: '1px solid rgba(240,212,154,0.7)', boxShadow: won ? `0 0 6px ${c}88` : undefined, opacity: won ? 1 : 0.75 }}
        />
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
    <div
      className="absolute inset-0 z-50 flex animate-fade-in items-center justify-center p-4 backdrop-blur-sm"
      style={{ background: 'rgba(59, 42, 30, 0.35)' }}
      role="dialog"
      aria-modal="true"
      aria-label={won ? 'Victory' : 'Defeat'}
    >
      <div
        className={`agora-panel relative flex max-h-full w-full max-w-[620px] animate-pop-in flex-col items-center gap-4 overflow-y-auto rounded-2xl px-6 py-6 ${
          won ? 'shadow-[0_0_60px_-10px_rgba(217,164,64,0.55)]' : 'shadow-[0_0_60px_-10px_rgba(142,90,122,0.45)]'
        }`}
      >
        {/* Greek-key terracotta frieze */}
        <div
          className="pointer-events-none absolute top-0 left-0 right-0 h-[8px] rounded-t-2xl"
          style={{ backgroundImage: 'var(--agora-meander-tex)', backgroundRepeat: 'repeat-x', backgroundSize: '16px 8px', opacity: 0.7 }}
        />
        <div
          className="pointer-events-none absolute inset-0 rounded-2xl"
          style={{
            background: won
              ? 'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(217,164,64,0.16), transparent 70%)'
              : 'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(142,90,122,0.14), transparent 70%)',
          }}
        />
        <MosaicLaurel won={won} />
        <h2
          className={`relative font-display text-4xl font-bold tracking-[0.25em] uppercase ${won ? 'text-gilded' : 'text-[#8E5A7A]'}`}
          style={{ textShadow: won ? undefined : '0 1px 0 rgba(255,255,255,0.6)' }}
        >
          {won ? 'Victory' : 'Defeat'}
        </h2>
        <div className="relative flex items-center gap-4">
          <div className={`h-24 w-24 shrink-0 overflow-hidden rounded-full border-2 ${won ? 'border-[#C9B896] grayscale-[0.5]' : 'border-[#8E5A7A]'}`}>
            <WardenPortraitSvg warden={warden.id} className="h-full w-full" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-lg font-bold text-[#3B2A1E]">{warden.name}</span>
              <span className="rounded-full border px-2 py-0.5 font-display text-[10px] font-bold tracking-wider uppercase" style={{ color: tier.color, background: tier.bg, borderColor: `${tier.color}55` }}>
                {tier.label}
              </span>
            </div>
            <p className="mt-1 font-lore text-[16px] leading-snug text-[#735844] italic">“{quote}”</p>
          </div>
        </div>
        <div className="relative flex items-center gap-3 font-display text-3xl font-bold">
          <RadianceIconSvg className="h-7 w-7 text-[#C2913A]" />
          <span className={won ? 'text-[#C2913A]' : 'text-[#3B2A1E]'}>{playerRadiance}</span>
          <span className="text-xl text-[#8A7F6C]">—</span>
          <span className={won ? 'text-[#735844]' : 'text-[#8E5A7A]'}>{aiRadiance}</span>
          <span className="text-[12px] font-semibold tracking-widest text-[#8A7F6C] uppercase">/ {RADIANCE_TO_WIN} Radiance</span>
        </div>
        <div className="relative grid w-full grid-cols-4 gap-2 text-center">
          {[
            ['Turns', stats.turns],
            ['Kindled', `${stats.cardsKindled[0]} · ${stats.cardsKindled[1]}`],
            ['Units Slain', `${stats.unitsSlain[0]} · ${stats.unitsSlain[1]}`],
            ['Dial Turns', stats.dialTurns],
          ].map(([k, v]) => (
            <div
              key={k}
              className="rounded-lg border px-2 py-1.5"
              style={{ borderColor: 'rgba(169,123,58,0.35)', background: 'rgba(251,248,241,0.85)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.6)' }}
            >
              <div className="font-display text-lg font-bold text-[#3B2A1E]">{v}</div>
              <div className="text-[10px] tracking-wider text-[#8A7F6C] uppercase">{k}</div>
            </div>
          ))}
        </div>
        <p className="relative -mt-2 text-[10.5px] text-[#8A7F6C]">Paired values read You · {warden.name}.</p>
        <div className="relative flex w-full flex-col gap-4 rounded-xl border p-3 sm:flex-row" style={{ borderColor: 'rgba(169,123,58,0.3)', background: 'rgba(242,234,218,0.6)' }}>
          <BreakdownColumn label="Your Radiance" b={stats.radiance[0]} accent="#C2913A" />
          <BreakdownColumn label={`${warden.name}'s Radiance`} b={stats.radiance[1]} accent="#8E5A7A" />
        </div>
        {trialContinue ? (
          <div className="relative flex flex-col items-center gap-1">
            <button type="button" onClick={trialContinue.onContinue} className="agora-btn-terracotta rounded-xl px-8 py-2 text-[14px] font-bold tracking-widest uppercase" data-testid="trial-continue">
              Continue Trial ›
            </button>
            <span className="text-[11px] text-[#8A7F6C]">Sanctum Trial · {trialContinue.label}</span>
          </div>
        ) : (
        <div className="relative flex flex-wrap justify-center gap-2">
          <button type="button" onClick={onRematch} className="agora-btn-terracotta rounded-xl px-6 py-2 text-[14px] font-bold tracking-widest uppercase">
            ⟲ Rematch
          </button>
          {nextWarden && onNextWarden && (
            <button type="button" onClick={onNextWarden} className="agora-btn-bronze rounded-xl px-5 py-2 text-[13px] font-bold tracking-wider">
              Challenge {nextWarden.name} ›
            </button>
          )}
          <button type="button" onClick={onExit} className="agora-btn-marble rounded-xl px-5 py-2 text-[13px] font-bold tracking-wider">
            Return to Sanctum
          </button>
        </div>
        )}
      </div>
    </div>
  );
}

export default MatchSummaryModal;