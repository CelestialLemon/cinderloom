// Cinderloom — Sanctum Trial journey map: a sunlit Mediterranean hilltop
// temple pilgrimage fresco (Aegean sky, terraced limestone hills, olive &
// cypress silhouettes, a travertine acropolis spire) with the five bouts placed
// along a tiled mosaic road that winds up toward the summit. Won bouts light the
// road behind them; the next bout pulses. Pure SVG + CSS, no assets.
import type { CSSProperties, ReactElement } from 'react';
import { boutsWon, getWarden, type TrialRun } from '../../engine';
import { WardenPortraitSvg, resolveSunstoneAsset, SUNSTONE_WORLD_ART } from '../../art';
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

// Deterministic sun-mote field (no Math.random so renders are stable).
const MOTES = Array.from({ length: 22 }, (_, i) => {
  const a = Math.sin(i * 12.9898) * 43758.5453;
  const b = Math.sin(i * 78.233) * 12345.678;
  const fa = a - Math.floor(a);
  const fb = b - Math.floor(b);
  return { left: 4 + fa * 92, bottom: fb * 55, size: 2 + (i % 3), delay: -(fa * 9), dur: 7 + fb * 6 };
});

// Deterministic sun-glints for the upper sky.
const GLINTS = Array.from({ length: 46 }, (_, i) => {
  const a = Math.sin(i * 91.7) * 9999.1;
  const b = Math.sin(i * 17.3) * 7777.7;
  return { x: (a - Math.floor(a)) * 1200, y: (b - Math.floor(b)) * 190, r: i % 7 === 0 ? 1.4 : 0.8, o: 0.25 + ((i * 37) % 50) / 100 };
});

/** Sunlit Aegean sky, terraced hills and cypress silhouettes. Decorative; scales to cover (anchored to the bottom). */
function JourneyBackdrop({ paintedUrl }: { paintedUrl: string | null }): ReactElement {
  if (paintedUrl) {
    return (
      <>
        <img src={paintedUrl} alt="" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
        {/* Light warm sunlit wash so the mosaic road and medallions read with clear contrast. */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#FFF6D8]/10 via-transparent to-[#FFF6D8]/15" aria-hidden />
      </>
    );
  }
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1200 520" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id="tj-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#DCECF7" />
          <stop offset="0.5" stopColor="#EAF0E4" />
          <stop offset="0.78" stopColor="#F3EAD6" />
          <stop offset="1" stopColor="#F7EDD8" />
        </linearGradient>
        <radialGradient id="tj-sun" cx="0.84" cy="0.16" r="0.4">
          <stop offset="0" stopColor="#FFF6D8" stopOpacity="0.9" />
          <stop offset="0.4" stopColor="#F7E09E" stopOpacity="0.4" />
          <stop offset="1" stopColor="#F7E09E" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="tj-hill-far" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D8E2C8" />
          <stop offset="1" stopColor="#C4D2B0" />
        </linearGradient>
        <linearGradient id="tj-hill-mid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#C9D6B4" />
          <stop offset="1" stopColor="#B4C49C" />
        </linearGradient>
        <linearGradient id="tj-hill-near" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#BCCB9E" />
          <stop offset="1" stopColor="#A8BA88" />
        </linearGradient>
        <linearGradient id="tj-haze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF6D8" stopOpacity="0" />
          <stop offset="0.6" stopColor="#FFF6D8" stopOpacity="0.35" />
          <stop offset="1" stopColor="#FFF6D8" stopOpacity="0" />
        </linearGradient>
        <filter id="tj-soft" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
        <filter id="tj-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" />
          <feColorMatrix values="0 0 0 0 0.9  0 0 0 0 0.75  0 0 0 0 0.5  0 0 0 0.04 0" />
        </filter>
      </defs>
      <rect width="1200" height="520" fill="url(#tj-sky)" />
      <rect width="1200" height="520" fill="url(#tj-sun)" />
      {GLINTS.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#FFF6D8" opacity={s.o * 0.8} />
      ))}
      {/* Wispy sunlit clouds. */}
      <g opacity="0.5" filter="url(#tj-soft)">
        <path d="M80 150 q120 -22 260 -6 t240 4" stroke="#FFFFFF" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path d="M620 118 q140 -18 300 -2 t200 8" stroke="#FFFFFF" strokeWidth="6" fill="none" strokeLinecap="round" />
        <path d="M260 210 q160 -14 340 0" stroke="#F7EDD8" strokeWidth="5" fill="none" strokeLinecap="round" />
      </g>
      {/* Far ridge, hazy. */}
      <path
        d="M0 330 L70 300 L130 316 L210 268 L290 298 L360 262 L440 290 L520 246 L600 282 L690 240 L770 270 L850 228 L930 262 L1010 222 L1090 250 L1200 214 L1200 520 L0 520 Z"
        fill="url(#tj-hill-far)"
        opacity="0.9"
      />
      <rect y="230" width="1200" height="140" fill="url(#tj-haze)" />
      {/* Mid ridge. */}
      <path d="M0 392 C 90 360, 160 372, 240 346 S 400 360, 470 330 S 620 344, 700 318 S 860 330, 940 296 S 1100 300, 1200 270 L1200 520 L0 520 Z" fill="url(#tj-hill-mid)" />
      {/* Rim light along the mid ridge, from the high sun. */}
      <path d="M0 392 C 90 360, 160 372, 240 346 S 400 360, 470 330 S 620 344, 700 318 S 860 330, 940 296 S 1100 300, 1200 270" fill="none" stroke="#FFF6D8" strokeOpacity="0.5" strokeWidth="1.5" />
      {/* Near slope the road climbs. */}
      <path d="M0 470 C 160 430, 300 452, 460 420 S 760 420, 900 380 S 1100 350, 1200 336 L1200 520 L0 520 Z" fill="url(#tj-hill-near)" />
      {/* Olive & cypress silhouettes on the near slope. */}
      <g fill="#5A6B3A" opacity="0.85">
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
      <rect width="1200" height="520" filter="url(#tj-grain)" opacity="0.5" />
    </svg>
  );
}

/** The distant Sanctum: a warm travertine temple acropolis spire with a crown of light. */
function SanctumSpire({ lit }: { lit: boolean }): ReactElement {
  return (
    <svg viewBox="0 0 120 260" className="h-full w-auto" aria-hidden>
      <defs>
        <linearGradient id="tj-spire" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#F2EADA" />
          <stop offset="0.55" stopColor="#EAE0CC" />
          <stop offset="1" stopColor="#D9CCB3" />
        </linearGradient>
        <radialGradient id="tj-crown" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#FFF6D8" stopOpacity={lit ? 0.95 : 0.7} />
          <stop offset="0.4" stopColor="#F7E09E" stopOpacity={lit ? 0.5 : 0.28} />
          <stop offset="1" stopColor="#F7E09E" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="26" r="26" fill="url(#tj-crown)" className="tj-crown" />
      {/* Side towers. */}
      <path d="M22 260 L22 150 L30 132 L38 150 L38 260 Z" fill="url(#tj-spire)" stroke="#C9B896" strokeWidth="1" />
      <path d="M82 260 L82 140 L90 120 L98 140 L98 260 Z" fill="url(#tj-spire)" stroke="#C9B896" strokeWidth="1" />
      {/* Central spire. */}
      <path d="M44 260 L44 96 L52 70 L56 40 L60 14 L64 40 L68 70 L76 96 L76 260 Z" fill="url(#tj-spire)" stroke="#C9B896" strokeWidth="1" />
      <path d="M60 14 L64 40 L68 70 L76 96 L76 260 L66 260 L66 96 Z" fill="#C2913A" opacity="0.12" />
      {/* Lit windows. */}
      <g fill="#C2913A">
        <rect x="57.5" y="62" width="5" height="9" rx="2.5" opacity="0.9" />
        <rect x="57.5" y="104" width="5" height="10" rx="2.5" opacity="0.75" />
        <rect x="57.5" y="150" width="5" height="10" rx="2.5" opacity="0.6" />
        <rect x="28" y="168" width="4" height="7" rx="2" opacity="0.55" />
        <rect x="88" y="160" width="4" height="7" rx="2" opacity="0.55" />
      </g>
      {/* Gate. */}
      <path d="M53 260 L53 226 Q60 214 67 226 L67 260 Z" fill="#C0532E" opacity="0.35" />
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
  const glow = bout.ascendant ? 'rgba(142,90,122,' : 'rgba(194,145,58,';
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
        {won && <span className="absolute -inset-2 rounded-full bg-[#C2913A]/25 blur-md" />}
        <div
          className={`relative h-full w-full overflow-hidden rounded-full border-[3px] transition-all ${
            won
              ? 'border-[#C2913A] shadow-[0_0_18px_rgba(217,164,64,0.6)]'
              : lost
                ? 'border-[#8E5A7A] grayscale'
                : current
                  ? bout.ascendant
                    ? 'border-[#8E5A7A] shadow-[0_0_24px_rgba(142,90,122,0.6)]'
                    : 'border-[#C2913A] shadow-[0_0_24px_rgba(217,164,64,0.6)]'
                  : 'border-[#C9B896] brightness-[0.8] grayscale-[0.5]'
          }`}
        >
          <WardenPortraitSvg warden={warden.id} className="h-full w-full" />
        </div>
        {won && (
          <span
            className="absolute -right-1 -bottom-1 flex h-7 w-7 items-center justify-center rounded-full border border-[#F0D49A] bg-gradient-to-b from-[#F7E4B4] to-[#C2913A] text-[#3B2A1E] shadow-lg"
            title="Won"
          >
            <CrownIcon className="h-4 w-4" />
          </span>
        )}
        {lost && (
          <span className="absolute -right-1 -bottom-1 flex h-7 w-7 items-center justify-center rounded-full border border-[#D7B8CE] bg-[#8E5A7A] font-bold text-[#FFF6EA] shadow-lg" title="Fallen">
            ✕
          </span>
        )}
        {bout.ascendant && (
          <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full border border-[#D7B8CE] bg-[#8E5A7A] px-1.5 font-display text-[8.5px] font-bold tracking-widest whitespace-nowrap text-[#FFF6EA] uppercase shadow">
            Ascendant
          </span>
        )}
      </div>
      <div className="mt-1 flex flex-col items-center gap-0.5 rounded-lg border border-[#D9CCB3] bg-[#FBF8F1]/85 px-2 py-0.5 backdrop-blur-[2px]">
        <span className={`font-display text-[9.5px] font-bold tracking-widest uppercase ${current && !ended ? 'text-[#C0532E]' : won ? 'text-[#C2913A]' : 'text-[#8A7F6C]'}`}>
          Bout {index + 1}
          {current && !ended ? ' · Next' : ''}
        </span>
        <span className={`line-clamp-2 max-w-[156px] font-display text-[12.5px] leading-tight font-bold ${locked ? 'text-[#8A7F6C]' : 'text-[#3B2A1E]'}`} title={warden.name}>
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
  const paintedUrl = resolveSunstoneAsset(SUNSTONE_WORLD_ART.trialMap);
  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-xl border border-[#D9CCB3] shadow-[inset_0_0_40px_rgba(59,42,30,0.12)] [--tj-node:76px] [@media(max-height:760px)]:[--tj-node:62px]"
      data-testid="trial-ladder"
    >
      <JourneyBackdrop paintedUrl={paintedUrl} />
      {/* Procedural Sanctum spire fallback (omitted when the painted Acropolis panorama is active). */}
      {!paintedUrl && (
        <div className="pointer-events-none absolute top-[2%] right-[1.5%] h-[58%] opacity-95 [filter:drop-shadow(0_0_14px_rgba(217,164,64,0.3))]">
          <SanctumSpire lit={run.stage === 'victory'} />
        </div>
      )}
      {/* Golden sun-motes drifting across the sky. */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        {MOTES.map((m, i) => (
          <span
            key={i}
            className="tj-mote absolute rounded-full bg-[#F7E09E]"
            style={{ left: `${m.left}%`, bottom: `${m.bottom}%`, width: m.size, height: m.size, animationDelay: `${m.delay}s`, animationDuration: `${m.dur}s` } as CSSProperties}
          />
        ))}
      </div>
      {/* Track: road + nodes share one percent space, inset so labels and the spire fit. */}
      <div className="absolute top-[calc(var(--tj-node)/2+14px)] right-[118px] bottom-[calc(var(--tj-node)/2+64px)] left-[86px]">
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="tj-ember" x1="0" y1="100" x2="100" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#C2913A" />
              <stop offset="1" stopColor="#F0D49A" />
            </linearGradient>
          </defs>
          {/* Tiled mosaic road bed, then a faint dashed guide. */}
          <path d={FULL_ROAD} fill="none" stroke="#D9CCB3" strokeOpacity="0.9" strokeWidth="14" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          <path d={FULL_ROAD} fill="none" stroke="rgba(169,123,58,0.45)" strokeWidth="2" strokeDasharray="5 7" vectorEffect="non-scaling-stroke" />
          {SEGMENTS.map((d, i) =>
            i < won ? (
              <g key={i}>
                <path d={d} fill="none" stroke="#C2913A" strokeOpacity="0.35" strokeWidth="10" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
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
              stroke="#C0532E"
              strokeOpacity="0.6"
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