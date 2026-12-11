// Cinderloom — Sanctum Trial journey map: a painted-style procedural backdrop
// (dusk sky, layered ridges, a distant Sanctum spire, drifting ember motes) with
// the five bouts placed along a road that winds up toward the spire. Won bouts
// light the road behind them; the next bout pulses. Pure SVG + CSS, no assets.
import type { CSSProperties, ReactElement } from 'react';
import { boutsWon, getWarden, type TrialRun } from '../../engine';
import { WardenPortraitSvg } from '../../art';
import { CrownIcon } from '../components/UiIcons';
import { TIER_META } from '../hub/TitleHub';

/** Node anchors (portrait centres) in track percent space: bottom-left up to the spire's gate. */
const NODE_POS: ReadonlyArray<readonly [number, number]> = [
  [0, 100],
  [24, 60],
  [48, 84],
  [72, 40],
  [96, 6],
];

/** One cubic per gap; control points swing the road side to side so it reads as switchbacks. */
function segmentPath(i: number): string {
  const [x0, y0] = NODE_POS[i]!;
  const [x1, y1] = NODE_POS[i + 1]!;
  const dx = x1 - x0;
  return `M${x0} ${y0} C ${x0 + dx * 0.55} ${y0 + (i % 2 ? 14 : -4)}, ${x1 - dx * 0.55} ${y1 + (i % 2 ? -4 : 16)}, ${x1} ${y1}`;
}
const SEGMENTS = NODE_POS.slice(0, -1).map((_, i) => segmentPath(i));
const FULL_ROAD = SEGMENTS.map((d, i) => (i === 0 ? d : d.replace(/^M[^C]+/, ''))).join(' ');

// Deterministic mote field (no Math.random so renders are stable).
const MOTES = Array.from({ length: 22 }, (_, i) => {
  const a = Math.sin(i * 12.9898) * 43758.5453;
  const b = Math.sin(i * 78.233) * 12345.678;
  const fa = a - Math.floor(a);
  const fb = b - Math.floor(b);
  return { left: 4 + fa * 92, bottom: fb * 55, size: 2 + (i % 3), delay: -(fa * 9), dur: 7 + fb * 6 };
});

// Deterministic stars for the upper sky.
const STARS = Array.from({ length: 46 }, (_, i) => {
  const a = Math.sin(i * 91.7) * 9999.1;
  const b = Math.sin(i * 17.3) * 7777.7;
  return { x: (a - Math.floor(a)) * 1200, y: (b - Math.floor(b)) * 190, r: i % 7 === 0 ? 1.4 : 0.8, o: 0.25 + ((i * 37) % 50) / 100 };
});

/** Dusk sky, ridgelines and mist. Decorative; scales to cover (anchored to the bottom). */
function JourneyBackdrop(): ReactElement {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1200 520" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id="tj-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d0b16" />
          <stop offset="0.45" stopColor="#1d1426" />
          <stop offset="0.72" stopColor="#3a1d1c" />
          <stop offset="0.9" stopColor="#5a2a16" />
          <stop offset="1" stopColor="#2a1610" />
        </linearGradient>
        <radialGradient id="tj-sun" cx="0.84" cy="0.62" r="0.42">
          <stop offset="0" stopColor="#fdba74" stopOpacity="0.55" />
          <stop offset="0.35" stopColor="#f97316" stopOpacity="0.22" />
          <stop offset="1" stopColor="#f97316" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="tj-ridge-far" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b2433" />
          <stop offset="1" stopColor="#24161f" />
        </linearGradient>
        <linearGradient id="tj-ridge-mid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a1a22" />
          <stop offset="1" stopColor="#170f15" />
        </linearGradient>
        <linearGradient id="tj-ridge-near" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a1116" />
          <stop offset="1" stopColor="#0c090d" />
        </linearGradient>
        <linearGradient id="tj-mist" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f59e0b" stopOpacity="0" />
          <stop offset="0.6" stopColor="#f59e0b" stopOpacity="0.07" />
          <stop offset="1" stopColor="#f59e0b" stopOpacity="0" />
        </linearGradient>
        <filter id="tj-soft" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
        <filter id="tj-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" />
          <feColorMatrix values="0 0 0 0 0.9  0 0 0 0 0.75  0 0 0 0 0.5  0 0 0 0.05 0" />
        </filter>
      </defs>
      <rect width="1200" height="520" fill="url(#tj-sky)" />
      <rect width="1200" height="520" fill="url(#tj-sun)" />
      {STARS.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fde68a" opacity={s.o * 0.7} />
      ))}
      {/* Wispy dusk clouds. */}
      <g opacity="0.35" filter="url(#tj-soft)">
        <path d="M80 150 q120 -22 260 -6 t240 4" stroke="#7c3a2d" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path d="M620 118 q140 -18 300 -2 t200 8" stroke="#8a4330" strokeWidth="6" fill="none" strokeLinecap="round" />
        <path d="M260 210 q160 -14 340 0" stroke="#5e2c27" strokeWidth="5" fill="none" strokeLinecap="round" />
      </g>
      {/* Far ridge, hazy. */}
      <path
        d="M0 330 L70 300 L130 316 L210 268 L290 298 L360 262 L440 290 L520 246 L600 282 L690 240 L770 270 L850 228 L930 262 L1010 222 L1090 250 L1200 214 L1200 520 L0 520 Z"
        fill="url(#tj-ridge-far)"
        opacity="0.85"
      />
      <rect y="230" width="1200" height="140" fill="url(#tj-mist)" />
      {/* Mid ridge. */}
      <path d="M0 392 C 90 360, 160 372, 240 346 S 400 360, 470 330 S 620 344, 700 318 S 860 330, 940 296 S 1100 300, 1200 270 L1200 520 L0 520 Z" fill="url(#tj-ridge-mid)" />
      {/* Rim light along the mid ridge, from the low sun. */}
      <path d="M0 392 C 90 360, 160 372, 240 346 S 400 360, 470 330 S 620 344, 700 318 S 860 330, 940 296 S 1100 300, 1200 270" fill="none" stroke="#f59e0b" strokeOpacity="0.18" strokeWidth="1.5" />
      {/* Near slope the road climbs. */}
      <path d="M0 470 C 160 430, 300 452, 460 420 S 760 420, 900 380 S 1100 350, 1200 336 L1200 520 L0 520 Z" fill="url(#tj-ridge-near)" />
      {/* Scattered pines on the near slope. */}
      <g fill="#0a070a" opacity="0.9">
        {[
          [40, 470, 1],
          [64, 466, 0.8],
          [330, 446, 0.9],
          [352, 442, 1.1],
          [610, 426, 0.8],
          [820, 398, 1],
          [842, 394, 0.75],
          [1120, 352, 0.9],
        ].map(([x, y, s], i) => (
          <path key={i} d={`M${x} ${y! - 34 * s!} L${x! - 9 * s!} ${y} L${x! + 9 * s!} ${y} Z`} />
        ))}
      </g>
      <rect width="1200" height="520" filter="url(#tj-grain)" opacity="0.6" />
    </svg>
  );
}

/** The distant Sanctum: a tall spire with lit windows and a crown of light. */
function SanctumSpire({ lit }: { lit: boolean }): ReactElement {
  return (
    <svg viewBox="0 0 120 260" className="h-full w-auto" aria-hidden>
      <defs>
        <linearGradient id="tj-spire" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2b1c26" />
          <stop offset="0.55" stopColor="#1a1118" />
          <stop offset="1" stopColor="#3a2420" />
        </linearGradient>
        <radialGradient id="tj-crown" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fde68a" stopOpacity={lit ? 0.95 : 0.7} />
          <stop offset="0.4" stopColor="#f59e0b" stopOpacity={lit ? 0.5 : 0.28} />
          <stop offset="1" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="26" r="26" fill="url(#tj-crown)" className="tj-crown" />
      {/* Side towers. */}
      <path d="M22 260 L22 150 L30 132 L38 150 L38 260 Z" fill="url(#tj-spire)" />
      <path d="M82 260 L82 140 L90 120 L98 140 L98 260 Z" fill="url(#tj-spire)" />
      {/* Central spire. */}
      <path d="M44 260 L44 96 L52 70 L56 40 L60 14 L64 40 L68 70 L76 96 L76 260 Z" fill="url(#tj-spire)" />
      <path d="M60 14 L64 40 L68 70 L76 96 L76 260 L66 260 L66 96 Z" fill="#f59e0b" opacity="0.08" />
      {/* Lit windows. */}
      <g fill="#fbbf24">
        <rect x="57.5" y="62" width="5" height="9" rx="2.5" opacity="0.9" />
        <rect x="57.5" y="104" width="5" height="10" rx="2.5" opacity="0.75" />
        <rect x="57.5" y="150" width="5" height="10" rx="2.5" opacity="0.6" />
        <rect x="28" y="168" width="4" height="7" rx="2" opacity="0.55" />
        <rect x="88" y="160" width="4" height="7" rx="2" opacity="0.55" />
      </g>
      {/* Gate. */}
      <path d="M53 260 L53 226 Q60 214 67 226 L67 260 Z" fill="#f97316" opacity="0.35" />
    </svg>
  );
}

function JourneyNode({ run, index }: { run: TrialRun; index: number }): ReactElement {
  const bout = run.ladder[index]!;
  const warden = getWarden(bout.wardenId)!;
  const won = index < boutsWon(run);
  const ended = run.stage === 'victory' || run.stage === 'defeat';
  const current = index === run.boutIndex && run.stage !== 'victory';
  const lost = current && run.stage === 'defeat';
  const locked = index > run.boutIndex;
  const tier = TIER_META[warden.tier];
  const state = won ? 'won' : lost ? 'lost' : current ? 'current' : 'locked';
  const [x, y] = NODE_POS[index]!;
  const glow = bout.ascendant ? 'rgba(244,63,94,' : 'rgba(252,211,77,';
  return (
    <div
      className="absolute z-10 flex w-[164px] -translate-x-1/2 flex-col items-center text-center"
      style={{ left: `${x}%`, top: `${y}%`, marginTop: 'calc(var(--tj-node) / -2)' }}
      data-testid={`trial-node-${index}`}
      data-state={state}
    >
      <div className="relative" style={{ width: 'var(--tj-node)', height: 'var(--tj-node)' }}>
        {current && !ended && (
          <>
            <span className="tj-pulse absolute -inset-1 rounded-full border-2" style={{ borderColor: `${glow}0.8)` }} />
            <span className="absolute -inset-3 rounded-full blur-md" style={{ background: `${glow}0.22)` }} />
          </>
        )}
        {won && <span className="absolute -inset-2 rounded-full bg-amber-300/25 blur-md" />}
        <div
          className={`relative h-full w-full overflow-hidden rounded-full border-[3px] transition-all ${
            won
              ? 'border-amber-300 shadow-[0_0_22px_rgba(252,211,77,0.7)]'
              : lost
                ? 'border-rose-500 grayscale'
                : current
                  ? bout.ascendant
                    ? 'border-rose-300 shadow-[0_0_28px_rgba(244,63,94,0.7)]'
                    : 'border-amber-200 shadow-[0_0_28px_rgba(252,211,77,0.7)]'
                  : 'border-white/20 brightness-[0.55] grayscale-[0.75]'
          }`}
        >
          <WardenPortraitSvg warden={warden.id} className="h-full w-full" />
        </div>
        {won && (
          <span
            className="absolute -right-1 -bottom-1 flex h-7 w-7 items-center justify-center rounded-full border border-amber-100 bg-gradient-to-b from-amber-200 to-amber-600 text-[#2a1a04] shadow-lg"
            title="Won"
          >
            <CrownIcon className="h-4 w-4" />
          </span>
        )}
        {lost && (
          <span className="absolute -right-1 -bottom-1 flex h-7 w-7 items-center justify-center rounded-full border border-rose-200 bg-rose-700 font-bold text-white shadow-lg" title="Fallen">
            ✕
          </span>
        )}
        {bout.ascendant && (
          <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full border border-rose-200/70 bg-rose-800 px-1.5 font-display text-[8.5px] font-bold tracking-widest whitespace-nowrap text-rose-50 uppercase shadow">
            Ascendant
          </span>
        )}
      </div>
      <div className="mt-1 flex flex-col items-center gap-0.5 rounded-lg bg-[#0b0a0e]/70 px-2 py-0.5 backdrop-blur-[2px]">
        <span className={`font-display text-[9.5px] font-bold tracking-widest uppercase ${current && !ended ? 'text-amber-200' : won ? 'text-amber-300/80' : 'text-[#8a7f6c]'}`}>
          Bout {index + 1}
          {current && !ended ? ' · Next' : ''}
        </span>
        <span className={`line-clamp-2 max-w-[156px] font-display text-[12.5px] leading-tight font-bold ${locked ? 'text-[#9a8f7a]' : 'text-[#fbf3e0]'}`} title={warden.name}>
          {warden.name}
        </span>
        <span
          className="rounded-full border px-1.5 py-[0.5px] font-display text-[8.5px] font-bold tracking-wider uppercase"
          style={{ color: tier.color, background: tier.bg, borderColor: `${tier.color}55` }}
        >
          {tier.label}
        </span>
      </div>
    </div>
  );
}

/** The journey panel body: fills its parent (give the parent a height). */
export function TrialJourney({ run }: { run: TrialRun }): ReactElement {
  const won = boutsWon(run);
  const ended = run.stage === 'victory' || run.stage === 'defeat';
  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-xl border border-[rgba(201,162,75,0.22)] shadow-[inset_0_0_60px_rgba(0,0,0,0.6)] [--tj-node:76px] [@media(max-height:760px)]:[--tj-node:62px]"
      data-testid="trial-ladder"
    >
      <JourneyBackdrop />
      {/* The Sanctum, far up the road. */}
      <div className="pointer-events-none absolute top-[2%] right-[1.5%] h-[58%] opacity-90 [filter:drop-shadow(0_0_18px_rgba(249,115,22,0.25))]">
        <SanctumSpire lit={run.stage === 'victory'} />
      </div>
      {/* Ember motes drifting up from the road. */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        {MOTES.map((m, i) => (
          <span
            key={i}
            className="tj-mote absolute rounded-full bg-orange-300"
            style={{ left: `${m.left}%`, bottom: `${m.bottom}%`, width: m.size, height: m.size, animationDelay: `${m.delay}s`, animationDuration: `${m.dur}s` } as CSSProperties}
          />
        ))}
      </div>
      {/* Track: road + nodes share one percent space, inset so labels and the spire fit. */}
      <div className="absolute top-[calc(var(--tj-node)/2+14px)] right-[118px] bottom-[calc(var(--tj-node)/2+64px)] left-[86px]">
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="tj-ember" x1="0" y1="100" x2="100" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#f97316" />
              <stop offset="1" stopColor="#fde68a" />
            </linearGradient>
          </defs>
          {/* Road bed, then a faint dashed guide. */}
          <path d={FULL_ROAD} fill="none" stroke="#120c0e" strokeOpacity="0.85" strokeWidth="14" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          <path d={FULL_ROAD} fill="none" stroke="rgba(201,162,75,0.35)" strokeWidth="2" strokeDasharray="5 7" vectorEffect="non-scaling-stroke" />
          {SEGMENTS.map((d, i) =>
            i < won ? (
              <g key={i}>
                <path d={d} fill="none" stroke="#f59e0b" strokeOpacity="0.3" strokeWidth="10" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                <path d={d} fill="none" stroke="url(#tj-ember)" strokeWidth="3.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </g>
            ) : null,
          )}
          {/* The stretch ahead of the next bout shimmers. */}
          {!ended && run.boutIndex < SEGMENTS.length && (
            <path
              d={SEGMENTS[run.boutIndex]!}
              className="tj-march"
              fill="none"
              stroke="#fcd34d"
              strokeOpacity="0.55"
              strokeWidth="2.5"
              strokeDasharray="2 10"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {run.ladder.map((_, i) => (
          <JourneyNode key={i} run={run} index={i} />
        ))}
      </div>
    </div>
  );
}
