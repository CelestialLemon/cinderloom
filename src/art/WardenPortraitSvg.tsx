// Cinderloom — Warden portraits (160×160). Bold silhouettes and glowing eyes
// keep them legible from full size down to 48×48 avatars.
// Sunstone Agora: bright sunlit travertine/marble niches with Aegean sky arches.
import { useState, type ReactElement } from 'react';
import { getWardenArtAsset } from './assetManifest';
import { arcPath, polygonPath, raysPath, seededRandom, starPath, url, useScopedIds } from './svgUtils';

export type WardenPortraitId = 'vaelen' | 'sera' | 'oren' | 'malakor' | 'morwen' | 'player';
export const WARDEN_PORTRAIT_IDS: readonly WardenPortraitId[] = ['vaelen', 'sera', 'oren', 'malakor', 'morwen', 'player'];

export interface WardenPortraitSvgProps {
  /** Warden id from `WARDENS`, or `'player'` for the challenger. Unknown ids render the challenger. */
  warden: WardenPortraitId | (string & {});
  className?: string;
  title?: string;
}

interface PortraitTheme {
  bgInner: string;
  bgOuter: string;
  ring: string;
  eye: string;
}

const THEMES: Readonly<Record<WardenPortraitId, PortraitTheme>> = {
  vaelen: { bgInner: '#F5E3C8', bgOuter: '#E8C9A0', ring: '#C2913A', eye: '#D97848' },
  sera: { bgInner: '#EAF2F5', bgOuter: '#CFE3EE', ring: '#2E6E9E', eye: '#4D8EC0' },
  oren: { bgInner: '#F2F0DC', bgOuter: '#DDE3C0', ring: '#6B7A3A', eye: '#8BA052' },
  malakor: { bgInner: '#F0E4D4', bgOuter: '#D9C4A8', ring: '#A97B3A', eye: '#C0532E' },
  morwen: { bgInner: '#E9E4EC', bgOuter: '#D5CBD9', ring: '#7E5A78', eye: '#C0532E' },
  player: { bgInner: '#F5EAF0', bgOuter: '#E5CFDD', ring: '#8E5A7A', eye: '#B47EA0' },
};

const LABELS: Readonly<Record<WardenPortraitId, string>> = {
  vaelen: 'Vaelen, Hearth-Apprentice',
  sera: 'Sera of the Glass Tide',
  oren: 'Bramble-Lord Oren',
  malakor: 'Archon Malakor',
  morwen: 'Morwen Ashglass',
  player: 'Challenger Warden',
};

interface Fx {
  glow: string;
  metal: string;
  eye: string;
}

function Vaelen({ fx }: { fx: Fx }) {
  return (
    <g>
      {/* shoulders & apron */}
      <path d="M14 160 Q18 118 50 106 Q80 98 110 106 Q142 118 146 160 Z" fill="#8A5A3A" stroke="#C2913A" strokeOpacity={0.6} strokeWidth={1.2} />
      <path d="M52 108 L64 160 M108 108 L96 160" stroke="#5A3A22" strokeWidth={6} />
      {/* hood */}
      <path d="M36 112 Q30 60 54 36 Q80 16 106 36 Q130 60 124 112 Q104 100 80 102 Q56 100 36 112 Z" fill="#6A4A2E" stroke="#C2913A" strokeOpacity={0.55} strokeWidth={1.4} />
      <path d="M80 20 Q86 28 80 34" fill="none" stroke="#C2913A" strokeOpacity={0.4} strokeWidth={1} />
      {/* face */}
      <path d="M56 70 Q56 46 80 44 Q104 46 104 70 Q104 94 80 100 Q56 94 56 70 Z" fill="#C98A5A" />
      <path d="M58 76 Q66 70 72 78 Q64 86 58 76 Z M102 66 Q94 72 98 80" fill="#5A3A22" opacity={0.75} />
      <path d="M56 58 Q80 46 104 58 L104 52 Q80 38 56 52 Z" fill="#5A3A22" />
      <g fill={fx.eye} filter={fx.glow}>
        <ellipse cx={69} cy={68} rx={5} ry={3.2} />
        <ellipse cx={91} cy={68} rx={5} ry={3.2} />
      </g>
      <circle cx={69} cy={68} r={1.4} fill="#FFF3C4" />
      <circle cx={91} cy={68} r={1.4} fill="#FFF3C4" />
      <path d="M72 86 Q80 90 88 86" fill="none" stroke="#5A3A22" strokeWidth={2} strokeLinecap="round" />
      {/* forge pendant */}
      <path d="M62 104 Q80 122 98 104" fill="none" stroke="#A97B3A" strokeWidth={1.6} strokeDasharray="2 1.5" />
      <path d="M68 122 L92 122 L88 128 L94 134 L66 134 L72 128 Z" fill="#7E5A26" stroke={fx.metal} strokeWidth={1.2} />
      <circle cx={80} cy={128} r={3} fill={fx.eye} filter={fx.glow} />
    </g>
  );
}

function Sera({ fx }: { fx: Fx }) {
  return (
    <g>
      <path d="M18 160 Q24 120 54 110 Q80 104 106 110 Q136 120 142 160 Z" fill="#2E6E9E" stroke="#7BB6D9" strokeOpacity={0.6} strokeWidth={1.2} />
      {/* veil */}
      <path d="M44 40 Q30 80 36 130 Q52 116 56 90 Q60 60 62 44 Z" fill="#7BB6D9" opacity={0.35} />
      <path d="M116 40 Q130 80 124 130 Q108 116 104 90 Q100 60 98 44 Z" fill="#7BB6D9" opacity={0.35} />
      <path d="M42 70 Q48 74 46 82 M40 96 Q46 100 44 108 M118 70 Q112 74 114 82 M120 96 Q114 100 116 108" fill="none" stroke="#EAF2F5" strokeOpacity={0.6} strokeWidth={0.8} />
      {/* face */}
      <path d="M58 70 Q58 44 80 42 Q102 44 102 70 Q102 94 80 102 Q58 94 58 70 Z" fill="#F0E4D4" />
      <path d="M58 60 Q62 40 80 38 Q98 40 102 60 Q92 50 80 50 Q68 50 58 60 Z" fill="#D9C4A8" />
      <g fill={fx.eye} filter={fx.glow}>
        <ellipse cx={70} cy={70} rx={4.6} ry={2.6} />
        <ellipse cx={90} cy={70} rx={4.6} ry={2.6} />
      </g>
      <circle cx={70} cy={70} r={1.3} fill="#1E4E75" />
      <circle cx={90} cy={70} r={1.3} fill="#1E4E75" />
      <path d="M74 88 Q80 91 86 88" fill="none" stroke="#735844" strokeWidth={1.6} strokeLinecap="round" />
      {/* crescent crown */}
      <path d="M52 40 Q56 14 80 8 Q66 20 66 36 Z M108 40 Q104 14 80 8 Q94 20 94 36 Z" fill="#FBFAF6" stroke="#A97B3A" strokeWidth={0.8} filter={fx.glow} />
      <path d="M60 40 Q80 30 100 40" fill="none" stroke="#F0D49A" strokeWidth={3} />
      <circle cx={80} cy={30} r={4} fill={fx.eye} filter={fx.glow} />
      {/* frost crystals */}
      {[
        [28, 44, 5],
        [134, 52, 6],
        [24, 112, 4],
        [138, 116, 4.5],
      ].map(([x, y, r], i) => (
        <path key={i} d={starPath(x, y, r, r * 0.3, 6)} fill="#EAF2F5" filter={fx.glow} />
      ))}
      <path d="M68 118 L80 130 L92 118 L80 112 Z" fill="#7BB6D9" stroke="#EAF2F5" strokeWidth={0.8} />
    </g>
  );
}

function Oren({ fx }: { fx: Fx }) {
  return (
    <g>
      {/* antlers */}
      <path d="M58 44 Q44 28 36 8 M46 30 Q34 28 26 18 M40 18 Q32 10 34 2 M102 44 Q116 28 124 8 M114 30 Q126 28 134 18 M120 18 Q128 10 126 2" fill="none" stroke="#735844" strokeWidth={5} strokeLinecap="round" />
      <path d="M58 44 Q44 28 36 8 M102 44 Q116 28 124 8" fill="none" stroke="#8BA052" strokeOpacity={0.5} strokeWidth={1} />
      {/* pauldrons & body */}
      <path d="M10 160 Q12 120 44 108 L116 108 Q148 120 150 160 Z" fill="#5A4322" stroke="#8BA052" strokeOpacity={0.5} strokeWidth={1.2} />
      <ellipse cx={34} cy={116} rx={26} ry={16} fill="#6B7A3A" stroke="#4A4A2A" strokeWidth={2} />
      <ellipse cx={126} cy={116} rx={26} ry={16} fill="#6B7A3A" stroke="#4A4A2A" strokeWidth={2} />
      {[18, 30, 44, 116, 130, 142].map((x, i) => (
        <circle key={i} cx={x} cy={108 + (i % 3) * 3} r={4} fill="#8BA052" />
      ))}
      {/* briar helm */}
      <path d="M50 96 Q46 52 80 40 Q114 52 110 96 Q96 104 80 104 Q64 104 50 96 Z" fill="#6A503A" stroke="#8BA052" strokeOpacity={0.5} strokeWidth={1.2} />
      {[
        [52, 62, -1],
        [108, 62, 1],
        [56, 46, -1],
        [104, 46, 1],
        [50, 82, -1],
        [110, 82, 1],
      ].map(([x, y, d], i) => (
        <path key={i} d={`M${x} ${y} l${d * 8} -4 l${-d * 4} 6 Z`} fill="#A97B3A" />
      ))}
      <path d="M60 66 L100 66 L96 78 L64 78 Z" fill="#4A4A2A" />
      <g fill={fx.eye} filter={fx.glow}>
        <ellipse cx={70} cy={72} rx={5} ry={2.6} />
        <ellipse cx={90} cy={72} rx={5} ry={2.6} />
      </g>
      <path d="M80 78 L80 100" stroke="#4A4A2A" strokeWidth={2} />
      {/* rune heart */}
      <circle cx={80} cy={134} r={14} fill="#4A4A2A" stroke="#8BA052" strokeWidth={1.6} />
      <path d="M80 124 L80 144 M72 130 L80 138 L88 130" fill="none" stroke={fx.eye} strokeWidth={2.4} strokeLinecap="round" filter={fx.glow} />
    </g>
  );
}

function Malakor({ fx }: { fx: Fx }) {
  return (
    <g>
      {/* broken bell halo */}
      <path d={arcPath(80, 64, 52, 200, 330)} fill="none" stroke={fx.metal} strokeWidth={7} filter={fx.glow} />
      <path d={arcPath(80, 64, 52, 345, 395)} fill="none" stroke={fx.metal} strokeWidth={7} />
      <path d={raysPath(80, 64, 56, 66, 9, 205, 180)} stroke={fx.metal} strokeWidth={3} strokeLinecap="round" />
      <path d="M128 30 L138 22 L134 34 Z M26 44 L16 40 L24 50 Z" fill="#C2913A" />
      {/* body */}
      <path d="M12 160 Q16 118 48 106 L112 106 Q144 118 148 160 Z" fill="#5A4322" stroke="#C2913A" strokeWidth={1.4} />
      <path d="M44 106 L80 124 L116 106 L110 120 L80 138 L50 120 Z" fill={fx.metal} />
      <path d="M22 132 L48 116 M138 132 L112 116" stroke="#C2913A" strokeWidth={2} />
      {/* obsidian helm */}
      <path d="M50 104 L46 60 L58 34 L80 26 L102 34 L114 60 L110 104 L80 112 Z" fill="#4A3626" stroke="#735844" strokeWidth={1.6} />
      <path d="M58 34 L80 26 L102 34 L94 50 L66 50 Z" fill="#5A4330" />
      <path d="M52 66 L108 66 L100 80 L60 80 Z" fill="#3B2A1E" stroke="#C2913A" strokeWidth={1} />
      <g fill={fx.eye} filter={fx.glow}>
        <path d="M60 70 L76 72 L74 76 L62 74 Z" />
        <path d="M100 70 L84 72 L86 76 L98 74 Z" />
      </g>
      <path d="M80 84 L80 108 M70 90 L70 104 M90 90 L90 104" stroke="#735844" strokeWidth={1.6} />
    </g>
  );
}

function Player({ fx, seed }: { fx: Fx; seed: number }) {
  const rnd = seededRandom(seed);
  return (
    <g>
      <g fill="#FAF5FF">
        {Array.from({ length: 22 }, (_, i) => (
          <circle key={i} cx={(rnd() * 160).toFixed(1)} cy={(rnd() * 100).toFixed(1)} r={(0.4 + rnd() * 0.9).toFixed(2)} opacity={(0.4 + rnd() * 0.5).toFixed(2)} />
        ))}
      </g>
      <path d="M8 160 Q14 116 46 104 Q80 96 114 104 Q146 116 152 160 Z" fill="#8E5A7A" stroke="#C2913A" strokeWidth={1.4} />
      <path d="M46 104 Q58 132 52 160 M114 104 Q102 132 108 160" fill="none" stroke="#C2913A" strokeWidth={1.6} />
      {/* hood */}
      <path d="M34 114 Q26 58 52 30 Q80 8 108 30 Q134 58 126 114 Q104 100 80 100 Q56 100 34 114 Z" fill="#623953" stroke="#C2913A" strokeWidth={1.6} />
      <path d="M38 110 Q32 60 56 36 Q80 18 104 36 Q128 60 122 110" fill="none" stroke="#F0D49A" strokeOpacity={0.35} strokeWidth={0.8} />
      <path d="M56 98 Q52 52 80 46 Q108 52 104 98 Q80 92 56 98 Z" fill="#4A2A40" />
      <g fill={fx.eye} filter={fx.glow}>
        <ellipse cx={70} cy={74} rx={4} ry={2.4} />
        <ellipse cx={90} cy={74} rx={4} ry={2.4} />
      </g>
      {/* astral loom astrolabe */}
      <circle cx={80} cy={132} r={17} fill="#623953" stroke={fx.metal} strokeWidth={2} />
      <ellipse cx={80} cy={132} rx={17} ry={6} fill="none" stroke="#F0D49A" strokeWidth={1} transform="rotate(-30 80 132)" />
      <ellipse cx={80} cy={132} rx={17} ry={6} fill="none" stroke="#C99BB8" strokeWidth={1} transform="rotate(30 80 132)" />
      <path d={polygonPath(80, 132, 4, 4)} fill="#FFF3C4" filter={fx.glow} />
      <path d={raysPath(80, 132, 19, 23, 8)} stroke="#C2913A" strokeWidth={1.2} />
    </g>
  );
}

/** Morwen Ashglass: eclipse halo, smoked-glass half-mask, one ember eye and one tide eye, silver tethers. */
function Morwen({ fx }: { fx: Fx }) {
  return (
    <g>
      {/* the Long Eclipse behind her head */}
      <circle cx={80} cy={58} r={46} fill="#C0532E" opacity={0.14} />
      <path d={raysPath(80, 58, 40, 54, 22)} stroke="#C2913A" strokeOpacity={0.5} strokeWidth={1.1} strokeLinecap="round" />
      <circle cx={80} cy={58} r={39} fill="none" stroke="#F0D49A" strokeWidth={1.6} filter={fx.glow} />
      <circle cx={80} cy={58} r={37} fill="#3B2A1E" />
      {/* mantle with ember hem and frost clasp */}
      <path d="M10 160 Q16 116 48 104 Q80 96 112 104 Q144 116 150 160 Z" fill="#4A3A52" stroke="#C0532E" strokeOpacity={0.7} strokeWidth={1.3} />
      <path d="M20 152 Q50 140 80 146 Q110 140 140 152" fill="none" stroke="#C0532E" strokeWidth={1.4} filter={fx.glow} />
      <path d="M48 104 Q62 128 58 160 M112 104 Q98 128 102 160" fill="none" stroke="#4D8EC0" strokeOpacity={0.5} strokeWidth={1} />
      {/* hair falling like smoke */}
      <path d="M48 92 Q40 56 56 36 Q80 22 104 36 Q120 56 112 92 Q118 112 106 124 Q108 100 100 88 L60 88 Q52 100 54 124 Q42 112 48 92 Z" fill="#2E2438" stroke="#8E5A7A" strokeOpacity={0.4} strokeWidth={1} />
      {/* face */}
      <path d="M60 66 Q60 44 80 42 Q100 44 100 66 Q100 90 80 98 Q60 90 60 66 Z" fill="#D9C4A8" />
      {/* smoked-glass half mask over the left side */}
      <path d="M60 62 Q60 46 80 44 L80 84 Q66 82 60 72 Z" fill="#2E6E9E" opacity={0.85} stroke="#4D8EC0" strokeWidth={0.9} />
      <path d="M64 54 L72 50 M63 60 L70 58" stroke="#EAF2F5" strokeOpacity={0.6} strokeWidth={0.8} />
      <g filter={fx.glow}>
        <ellipse cx={71} cy={66} rx={4.4} ry={2.6} fill={fx.eye} />
        <ellipse cx={89} cy={66} rx={4.4} ry={2.6} fill="#C0532E" />
      </g>
      <circle cx={71} cy={66} r={1.2} fill="#EAF2F5" />
      <circle cx={89} cy={66} r={1.2} fill="#FFF3C4" />
      <path d="M74 84 Q80 87 86 84" fill="none" stroke="#5A3A22" strokeWidth={1.6} strokeLinecap="round" />
      {/* circlet with a tiny eclipse */}
      <path d="M60 50 Q80 40 100 50" fill="none" stroke={fx.metal} strokeWidth={2} />
      <circle cx={80} cy={44} r={4} fill="#3B2A1E" stroke="#C2913A" strokeWidth={1.2} filter={fx.glow} />
      {/* silver tethers from her hands to two ember lanterns */}
      <path d="M50 120 Q34 112 24 126" fill="none" stroke="#C9B896" strokeWidth={1} strokeDasharray="3 2" />
      <path d="M110 120 Q126 112 136 126" fill="none" stroke="#C9B896" strokeWidth={1} strokeDasharray="3 2" />
      {[24, 136].map((x, i) => (
        <g key={i}>
          <path d={`M${x - 5} 126 L${x + 5} 126 L${x + 4} 140 L${x - 4} 140 Z`} fill="#5A3A22" stroke={fx.metal} strokeWidth={1} />
          <circle cx={x} cy={133} r={3} fill={i === 0 ? '#4D8EC0' : '#C0532E'} filter={fx.glow} />
        </g>
      ))}
      <path d={starPath(80, 124, 6, 2, 4)} fill="#F0D49A" filter={fx.glow} />
    </g>
  );
}

function isPortraitId(id: string): id is WardenPortraitId {
  return (WARDEN_PORTRAIT_IDS as readonly string[]).includes(id);
}

export function WardenPortraitSvg({ warden, className, title }: WardenPortraitSvgProps): ReactElement {
  const [imgFailed, setImgFailed] = useState(false);
  const key: WardenPortraitId = isPortraitId(warden) ? warden : 'player';
  const rasterUrl = getWardenArtAsset(key);
  // Hooks must run unconditionally (useScopedIds calls useId) so the hook
  // order stays stable when an image fails and we fall back to the SVG.
  const id = useScopedIds('cl-warden');

  if (rasterUrl && !imgFailed) {
    return (
      <div className={`relative overflow-hidden ${className ?? ''}`}>
        <img src={rasterUrl} alt={title ?? LABELS[key]} className="h-full w-full object-cover" onError={() => setImgFailed(true)} />
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(120% 120% at 50% 45%, transparent 62%, rgba(90,58,34,0.14) 100%)' }}
        />
      </div>
    );
  }

  const theme = THEMES[key];
  const ids = { bg: id('bg'), glow: id('glow'), metal: id('metal'), clip: id('clip'), shade: id('shade') };
  const fx: Fx = { glow: url(ids.glow), metal: url(ids.metal), eye: theme.eye };

  const figure =
    key === 'vaelen' ? (
      <Vaelen fx={fx} />
    ) : key === 'sera' ? (
      <Sera fx={fx} />
    ) : key === 'oren' ? (
      <Oren fx={fx} />
    ) : key === 'malakor' ? (
      <Malakor fx={fx} />
    ) : key === 'morwen' ? (
      <Morwen fx={fx} />
    ) : (
      <Player fx={fx} seed={7} />
    );

  return (
    <svg viewBox="0 0 160 160" className={className} role="img" aria-label={title ?? LABELS[key]} xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id={ids.bg} cx="0.5" cy="0.42" r="0.6">
          <stop offset="0" stopColor={theme.bgInner} />
          <stop offset="1" stopColor={theme.bgOuter} />
        </radialGradient>
        <linearGradient id={ids.metal} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff7d6" />
          <stop offset="0.4" stopColor="#f5c542" />
          <stop offset="0.75" stopColor="#a16207" />
          <stop offset="1" stopColor="#fde68a" />
        </linearGradient>
        <radialGradient id={ids.shade} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0.6" stopColor="#5A3A22" stopOpacity={0} />
          <stop offset="1" stopColor="#5A3A22" stopOpacity={0.22} />
        </radialGradient>
        <filter id={ids.glow} x={-200} y={-200} width={560} height={560} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation={2.4} result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id={ids.clip}>
          <rect width={160} height={160} rx={14} />
        </clipPath>
      </defs>
      <g clipPath={url(ids.clip)}>
        <rect width={160} height={160} fill={url(ids.bg)} />
        {/* Sunlit travertine niche arch */}
        <path d="M20 150 L20 70 Q20 30 80 26 Q140 30 140 70 L140 150 Z" fill="none" stroke={theme.ring} strokeOpacity={0.3} strokeWidth={1.4} />
        <path d="M28 150 L28 74 Q28 40 80 36 Q132 40 132 74 L132 150 Z" fill="none" stroke={theme.ring} strokeOpacity={0.18} strokeWidth={0.8} />
        <circle cx={80} cy={66} r={58} fill="none" stroke={theme.ring} strokeOpacity={0.25} strokeWidth={1} />
        {figure}
        <rect width={160} height={160} fill={url(ids.shade)} />
      </g>
      <rect x={1.5} y={1.5} width={157} height={157} rx={13} fill="none" stroke={theme.ring} strokeOpacity={0.7} strokeWidth={2} />
    </svg>
  );
}

export default WardenPortraitSvg;