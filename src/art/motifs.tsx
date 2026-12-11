// Cinderloom — handcrafted foreground illustrations, one per card artSpec.motif.
// Every motif draws in the 240×160 card-art space (focal centre ≈ 120,84,
// ground line ≈ 140) using silhouettes in scene "shade" ink, rim-lit with the
// card's accent and gold, with glowing focal energy.
import type { ReactElement, ReactNode } from 'react';
import { arcPath, gearPath, polygonPath, raysPath, spiralPath, starPath } from './svgUtils';

export interface MotifCtx {
  primary: string;
  secondary: string;
  accent: string;
  /** Silhouette ink. */
  shade: string;
  /** Warm near-white highlight. */
  light: string;
  /** Filter url: bloom glow. */
  glow: string;
  /** Filter url: soft blur. */
  soft: string;
  /** Fill url: accent radial aura. */
  focal: string;
  /** Fill url: white-hot core radial. */
  hot: string;
  /** Fill url: burnished gold linear. */
  metal: string;
  /** Fill url: primary→shade body gradient. */
  body: string;
}

export type MotifRenderer = (c: MotifCtx) => ReactElement;

// ---------------------------------------------------------------- primitives

const rim = (c: MotifCtx, w = 0.9) => ({
  stroke: c.accent,
  strokeWidth: w,
  strokeOpacity: 0.72,
  strokeLinejoin: 'round' as const,
  strokeLinecap: 'round' as const,
});

const gold = (c: MotifCtx, w = 1.1) => ({
  stroke: c.metal,
  strokeWidth: w,
  strokeLinejoin: 'round' as const,
  strokeLinecap: 'round' as const,
});

function Aura({ c, x, y, r, o = 0.85 }: { c: MotifCtx; x: number; y: number; r: number; o?: number }) {
  return <circle cx={x} cy={y} r={r} fill={c.focal} opacity={o} />;
}

function Core({ c, x, y, r }: { c: MotifCtx; x: number; y: number; r: number }) {
  return <circle cx={x} cy={y} r={r} fill={c.hot} filter={c.glow} />;
}

function Shadow({ x, w = 34 }: { x: number; w?: number }) {
  return <ellipse cx={x} cy={141} rx={w} ry={4} fill="#000" opacity={0.45} />;
}

function Eyes({ c, x, y, gap = 5, r = 1.4 }: { c: MotifCtx; x: number; y: number; gap?: number; r?: number }) {
  return (
    <g fill={c.accent} filter={c.glow}>
      <circle cx={x - gap / 2} cy={y} r={r} />
      <circle cx={x + gap / 2} cy={y} r={r} />
    </g>
  );
}

interface FigProps {
  c: MotifCtx;
  x: number;
  y: number;
  s?: number;
  fill?: string;
  children?: ReactNode;
}

/** Hooded robed figure; local coords feet at 0, head top ≈ -58. */
function Robed({ c, x, y, s = 1, fill, hood = true, children }: FigProps & { hood?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path
        d="M-16 0 Q-13 -18 -11 -30 Q-10 -39 -3 -42 L3 -42 Q10 -39 11 -30 Q13 -18 16 0 Q8 -3 0 -1 Q-8 -3 -16 0 Z"
        fill={fill ?? c.body}
        {...rim(c, 0.9 / s)}
      />
      {hood ? (
        <path d="M-8 -40 Q-10 -55 0 -59 Q10 -55 8 -40 Q0 -35 -8 -40 Z" fill={c.shade} {...rim(c, 0.9 / s)} />
      ) : (
        <circle cy={-48} r={7} fill={c.shade} {...rim(c, 0.9 / s)} />
      )}
      {children}
    </g>
  );
}

/** Armoured warrior; local coords feet at 0, helm top ≈ -61. */
function Knight({ c, x, y, s = 1, fill, children }: FigProps) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-10 0 L-8 -18 L-3 -18 L-2 0 Z M10 0 L8 -18 L3 -18 L2 0 Z" fill={c.shade} {...rim(c, 0.8 / s)} />
      <path
        d="M-13 -16 L-12 -30 Q-22 -31 -21 -39 Q-15 -45 -6 -43 L6 -43 Q15 -45 21 -39 Q22 -31 12 -30 L13 -16 Q0 -12 -13 -16 Z"
        fill={fill ?? c.body}
        {...rim(c, 0.9 / s)}
      />
      <path d="M-7 -42 L-8 -52 Q-8 -61 0 -62 Q8 -61 8 -52 L7 -42 Z" fill={c.shade} {...gold(c, 1 / s)} />
      <path d="M-6 -51 L6 -51" stroke={c.accent} strokeWidth={1.4 / s} filter={c.glow} />
      {children}
    </g>
  );
}

const Spark = ({ c, x, y, r }: { c: MotifCtx; x: number; y: number; r: number }) => (
  <path d={starPath(x, y, r, r * 0.25, 4)} fill={c.light} filter={c.glow} />
);

// ---------------------------------------------------------------- PYREBOUND

const imp: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={124} y={86} r={48} />
    <Shadow x={122} w={22} />
    <path d="M111 98 Q86 62 70 70 Q83 76 79 85 Q90 82 92 92 Q101 88 113 104 Z" fill={c.shade} {...rim(c)} />
    <path d="M133 98 Q158 62 174 70 Q161 76 165 85 Q154 82 152 92 Q143 88 131 104 Z" fill={c.shade} {...rim(c)} />
    <path d="M114 128 Q120 140 132 136 Q140 133 142 140 L146 136 L141 133" fill="none" {...rim(c, 1.4)} />
    <path d="M108 138 Q104 116 112 102 Q115 92 122 91 Q130 92 132 102 Q140 116 136 138 Q129 130 122 132 Q115 130 108 138 Z" fill={c.body} {...rim(c)} />
    <path d="M131 104 Q142 102 146 92" fill="none" stroke={c.shade} strokeWidth={5} strokeLinecap="round" />
    <ellipse cx={122} cy={81} rx={12} ry={11} fill={c.shade} {...rim(c)} />
    <path d="M113 75 Q103 63 108 52 Q111 64 118 71 Z M131 75 Q141 63 136 52 Q133 64 126 71 Z" fill={c.shade} {...gold(c, 0.8)} />
    <Eyes c={c} x={122} y={80} gap={8} r={2} />
    <path d="M116 86 Q122 90 128 86" fill="none" stroke={c.accent} strokeWidth={1} />
    <Aura c={c} x={147} y={88} r={12} />
    <Spark c={c} x={147} y={88} r={9} />
    <Core c={c} x={147} y={88} r={3} />
  </g>
);

const sling: MotifRenderer = (c) => (
  <g>
    <path d={arcPath(108, 70, 40, 150, 330)} fill="none" stroke={c.accent} strokeWidth={2} strokeOpacity={0.35} strokeDasharray="2 5" />
    <path d={arcPath(108, 70, 46, 180, 320)} fill="none" stroke={c.primary} strokeWidth={6} strokeOpacity={0.35} filter={c.soft} />
    <Shadow x={92} />
    <Robed c={c} x={92} y={140} s={1.35} hood={false}>
      <path d="M8 -38 Q16 -52 12 -66" fill="none" stroke={c.shade} strokeWidth={5} strokeLinecap="round" />
      <path d="M-7 -52 L-6 -58 L-2 -54 L0 -60 L2 -54 L6 -58 L7 -52" fill="none" stroke={c.accent} strokeWidth={0.8} />
    </Robed>
    <path d="M108 51 Q128 32 146 38" fill="none" stroke={c.secondary} strokeWidth={1.6} />
    <Aura c={c} x={150} y={40} r={24} />
    <path d="M150 40 Q166 48 182 40 Q168 44 160 34" fill={c.primary} opacity={0.6} filter={c.soft} />
    <circle cx={150} cy={40} r={8} fill={c.shade} {...rim(c, 1)} />
    <path d="M146 37 L150 42 L154 36 M147 44 L153 44" stroke={c.accent} strokeWidth={1} filter={c.glow} />
    <Core c={c} x={150} y={40} r={3.5} />
  </g>
);

const runner: MotifRenderer = (c) => (
  <g>
    <path d="M20 112 L92 106 M28 124 L96 118 M40 96 L94 96" stroke={c.accent} strokeWidth={1.2} strokeOpacity={0.4} strokeLinecap="round" />
    <path d="M38 118 Q64 104 92 112 Q70 120 52 128 Z" fill={c.primary} opacity={0.55} filter={c.soft} />
    <Shadow x={124} w={26} />
    <g transform="translate(124 140) scale(1.3) skewX(-12)">
      <path d="M-4 -28 L-16 -12 L-24 -2 M4 -28 L10 -12 L20 -4" fill="none" stroke={c.shade} strokeWidth={6} strokeLinecap="round" />
      <path d="M-10 -28 Q-8 -46 2 -50 Q12 -48 12 -30 Q2 -24 -10 -28 Z" fill={c.body} {...rim(c, 0.7)} />
      <path d="M2 -44 L20 -38 M-2 -40 L-16 -46" stroke={c.shade} strokeWidth={4.5} strokeLinecap="round" />
      <circle cx={4} cy={-56} r={6.5} fill={c.shade} {...rim(c, 0.7)} />
      <path d="M-14 -48 L-28 -40 L-26 -30 L-12 -36 Z" fill={c.shade} {...gold(c, 0.8)} />
      <path d="M-28 -40 L-34 -36 M-26 -30 L-34 -36" stroke={c.metal} strokeWidth={1} />
    </g>
    <Aura c={c} x={80} y={92} r={14} />
    <Core c={c} x={82} y={92} r={2.8} />
  </g>
);

const crucible: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={130} y={120} r={46} />
    <path d="M82 60 L94 52 L100 62" fill="none" stroke={c.shade} strokeWidth={4} />
    <g transform="rotate(-24 104 70)">
      <path d="M80 58 L128 58 L122 92 Q104 102 86 92 Z" fill={c.shade} {...gold(c, 1.2)} />
      <ellipse cx={104} cy={58} rx={24} ry={6} fill={c.primary} {...gold(c, 1)} />
      <ellipse cx={104} cy={58} rx={18} ry={3.6} fill={c.hot} filter={c.glow} />
      <path d="M88 72 L120 72 M90 82 L118 82" stroke={c.metal} strokeWidth={0.8} />
    </g>
    <path d="M128 52 Q140 70 134 96 Q130 112 134 128" fill="none" stroke={c.accent} strokeWidth={7} strokeLinecap="round" filter={c.glow} />
    <path d="M128 52 Q140 70 134 96 Q130 112 134 128" fill="none" stroke={c.light} strokeWidth={2.4} strokeLinecap="round" />
    <path d="M100 138 L104 124 Q134 116 164 124 L168 138 Z" fill={c.shade} {...rim(c)} />
    <ellipse cx={134} cy={126} rx={26} ry={5} fill={c.hot} filter={c.glow} />
    <path d="M116 112 L118 104 M152 110 L155 100 M140 104 L142 96" stroke={c.accent} strokeWidth={1.4} strokeLinecap="round" />
  </g>
);

const bolt: MotifRenderer = (c) => (
  <g>
    <path d="M196 20 Q150 56 118 92 Q96 116 60 140" fill="none" stroke={c.primary} strokeWidth={22} strokeOpacity={0.35} filter={c.soft} />
    <path d="M198 18 L150 58 L160 62 L112 100 L122 104 L58 142 L100 96 L90 94 L134 56 L124 52 Z" fill={c.primary} {...rim(c, 1.2)} filter={c.glow} />
    <path d="M190 26 L148 62 L156 64 L114 98 L118 100 L76 130" fill="none" stroke={c.light} strokeWidth={2} strokeLinejoin="round" />
    <Aura c={c} x={70} y={134} r={24} />
    <path d={raysPath(66, 136, 8, 22, 9, 180, 180)} stroke={c.accent} strokeWidth={1.4} strokeLinecap="round" />
    <Core c={c} x={66} y={136} r={5} />
  </g>
);

const duelist: MotifRenderer = (c) => (
  <g>
    <Shadow x={100} w={30} />
    <g transform="translate(100 140) scale(1.3)">
      <path d="M-4 -28 L-20 -2 M4 -28 L14 -2" stroke={c.shade} strokeWidth={6} strokeLinecap="round" />
      <path d="M-10 -28 Q-12 -44 -2 -48 Q10 -46 10 -30 Q0 -24 -10 -28 Z" fill={c.body} {...rim(c, 0.7)} />
      <path d="M4 -44 Q14 -42 24 -40" stroke={c.shade} strokeWidth={4.5} strokeLinecap="round" />
      <path d="M-6 -42 Q-16 -50 -20 -58" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
      <circle cx={-1} cy={-55} r={6.5} fill={c.shade} {...gold(c, 0.7)} />
      <path d="M-5 -56 L3 -56" stroke={c.accent} strokeWidth={1.4} filter={c.glow} />
      <path d="M-6 -48 Q-16 -36 -14 -22 L-4 -30 Z" fill={c.primary} opacity={0.8} {...rim(c, 0.5)} />
    </g>
    <path d="M131 88 L208 70" stroke={c.accent} strokeWidth={5} strokeLinecap="round" filter={c.glow} opacity={0.7} />
    <path d="M131 88 L208 70" stroke={c.light} strokeWidth={1.6} strokeLinecap="round" />
    <path d="M128 82 L134 95" {...gold(c, 2.4)} />
    <Spark c={c} x={208} y={70} r={8} />
  </g>
);

const zealot: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={138} y={44} r={40} />
    <circle cx={120} cy={70} r={20} fill="none" stroke={c.accent} strokeWidth={1.2} strokeOpacity={0.6} strokeDasharray="1 3" />
    <Shadow x={118} />
    <Robed c={c} x={118} y={140} s={1.45}>
      <path d="M8 -38 Q14 -54 13 -66" stroke={c.shade} strokeWidth={5} strokeLinecap="round" />
      <path d="M10 -40 L-4 -26 M-10 -36 L-12 -18" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
      <path d="M-3 -50 L3 -50" stroke={c.accent} strokeWidth={1.4} filter={c.glow} />
      <path d="M-8 -30 L8 -30 M-10 -20 L10 -20" stroke={c.metal} strokeWidth={0.7} />
    </Robed>
    <path d="M136 46 L140 60 L134 60 Z" fill={c.shade} {...gold(c, 0.8)} />
    <path d="M137 46 Q126 30 138 12 Q136 26 146 32 Q150 40 137 46 Z" fill={c.primary} filter={c.glow} />
    <path d="M138 44 Q132 34 139 24 Q140 34 144 38 Z" fill={c.light} />
  </g>
);

const brand: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={86} y={92} r={52} />
    <path d="M196 32 L104 84" stroke={c.shade} strokeWidth={7} strokeLinecap="round" />
    <path d="M196 32 L104 84" stroke={c.metal} strokeWidth={1.2} />
    <rect x={186} y={24} width={22} height={9} rx={3} transform="rotate(-30 197 28)" fill={c.secondary} {...gold(c, 0.8)} />
    <circle cx={88} cy={94} r={22} fill={c.primary} {...gold(c, 1.6)} filter={c.glow} />
    <path d={starPath(88, 94, 16, 7, 8)} fill={c.hot} filter={c.glow} />
    <circle cx={88} cy={94} r={5} fill={c.light} />
    <path d={raysPath(88, 94, 26, 36, 12, 15)} stroke={c.accent} strokeWidth={1.2} strokeLinecap="round" />
  </g>
);

const berserker: MotifRenderer = (c) => (
  <g>
    <Shadow x={120} w={40} />
    <g transform="translate(120 140) scale(1.5)">
      <path d="M-14 0 L-10 -16 M14 0 L10 -16" stroke={c.shade} strokeWidth={7} strokeLinecap="round" />
      <path d="M-18 -14 Q-24 -36 -16 -44 Q0 -50 16 -44 Q24 -36 18 -14 Q0 -8 -18 -14 Z" fill={c.body} {...rim(c, 0.6)} />
      <path d="M-16 -42 L-26 -60 M16 -42 L26 -60" stroke={c.shade} strokeWidth={6} strokeLinecap="round" />
      <path d="M-26 -60 L-28 -76 M26 -60 L28 -76" stroke={c.shade} strokeWidth={2} />
      <path d="M-28 -76 Q-40 -74 -38 -62 Q-32 -68 -28 -66 Z M28 -76 Q40 -74 38 -62 Q32 -68 28 -66 Z" fill={c.secondary} {...gold(c, 0.7)} />
      <circle cy={-52} r={7} fill={c.shade} {...rim(c, 0.6)} />
      <Eyes c={c} x={0} y={-53} gap={5} r={1.1} />
      <path d="M-6 -58 L-9 -64 M6 -58 L9 -64" stroke={c.metal} strokeWidth={1.4} />
      <Aura c={c} x={0} y={-30} r={10} />
      <path d={polygonPath(0, -30, 5, 4)} fill={c.hot} filter={c.glow} />
    </g>
  </g>
);

const volley: MotifRenderer = (c) => {
  const arrows = [
    [40, 30, 102, 128],
    [72, 20, 130, 124],
    [104, 16, 156, 130],
    [138, 22, 182, 126],
    [170, 34, 206, 132],
  ];
  return (
    <g>
      {arrows.map(([x1, y1, x2, y2], i) => (
        <g key={i}>
          <path d={`M${x1} ${y1} Q${(x1 + x2) / 2 - 10} ${y1 - 6} ${x2} ${y2}`} fill="none" stroke={c.primary} strokeWidth={4} strokeOpacity={0.45} filter={c.soft} />
          <path d={`M${x1} ${y1} Q${(x1 + x2) / 2 - 10} ${y1 - 6} ${x2} ${y2}`} fill="none" stroke={c.accent} strokeWidth={1.1} strokeDasharray="10 4" />
          <path d={`M${x2 - 3} ${y2 - 9} L${x2} ${y2} L${x2 + 5} ${y2 - 8} Z`} fill={c.light} filter={c.glow} />
        </g>
      ))}
      <path d="M86 140 Q150 126 220 140" fill={c.primary} opacity={0.5} filter={c.soft} />
      <Aura c={c} x={156} y={134} r={30} o={0.7} />
    </g>
  );
};

const titheLord: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={60} r={56} />
    <path d="M48 160 Q56 104 92 94 Q120 86 148 94 Q184 104 192 160 Z" fill={c.body} {...rim(c, 1)} />
    <path d="M76 104 Q60 92 58 74 Q72 88 92 94 Z M164 104 Q180 92 182 74 Q168 88 148 94 Z" fill={c.shade} {...gold(c, 0.9)} />
    <path d="M100 96 Q96 62 120 54 Q144 62 140 96 Q120 106 100 96 Z" fill={c.shade} {...rim(c, 1)} />
    <path d="M104 64 Q86 46 90 22 Q98 44 110 54 Z M136 64 Q154 46 150 22 Q142 44 130 54 Z" fill={c.shade} {...gold(c, 1)} />
    <path d="M106 56 L110 42 L116 52 L120 38 L124 52 L130 42 L134 56 Z" fill={c.metal} filter={c.glow} />
    <Eyes c={c} x={120} y={74} gap={13} r={2.4} />
    <path d="M112 88 L120 92 L128 88" fill="none" stroke={c.accent} strokeWidth={1.2} />
    <ellipse cx={120} cy={136} rx={26} ry={7} fill={c.shade} {...gold(c, 1.4)} />
    <ellipse cx={120} cy={134} rx={20} ry={3.6} fill={c.hot} filter={c.glow} />
    {[106, 116, 126, 134].map((x, i) => (
      <circle key={i} cx={x} cy={128 - (i % 2) * 4} r={3} fill={c.metal} />
    ))}
  </g>
);

const queen: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={46} r={50} />
    <path d={raysPath(120, 46, 22, 40, 14, -90, 180)} stroke={c.accent} strokeWidth={1.2} strokeOpacity={0.6} />
    <path d="M120 66 Q94 92 82 140 Q100 132 108 142 Q120 128 132 142 Q140 132 158 140 Q146 92 120 66 Z" fill={c.body} {...rim(c, 1)} />
    <path d="M90 140 Q96 116 88 100 Q104 112 106 134 M150 140 Q144 116 152 100 Q136 112 134 134" fill={c.primary} opacity={0.75} filter={c.soft} />
    <path d="M104 78 Q88 86 76 74 M136 78 Q152 86 160 66" fill="none" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
    <path d="M160 66 L164 36" {...gold(c, 2)} />
    <path d="M156 36 L172 36 L168 26 L160 26 Z" fill={c.shade} {...gold(c, 0.9)} />
    <ellipse cx={164} cy={31} rx={5} ry={3} fill={c.hot} filter={c.glow} />
    <circle cx={120} cy={56} r={10} fill={c.shade} {...rim(c, 0.9)} />
    <path d="M108 48 L110 30 L115 42 L120 24 L125 42 L130 30 L132 48 Z" fill={c.metal} filter={c.glow} />
    <Eyes c={c} x={120} y={57} gap={7} r={1.4} />
  </g>
);

// ---------------------------------------------------------------- TIDEGLASS

const skimmer: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={88} r={44} />
    <g opacity={0.35} transform="translate(0 232) scale(1 -1)">
      <path d="M120 96 Q96 72 54 82 Q86 92 100 104 Q110 112 120 108 Q130 112 140 104 Q154 92 186 82 Q144 72 120 96 Z" fill={c.primary} />
    </g>
    <path d="M60 128 Q120 118 180 128 M70 136 Q120 128 170 136" fill="none" stroke={c.accent} strokeWidth={0.8} strokeOpacity={0.5} />
    <path d="M120 96 Q96 72 54 82 Q86 92 100 104 Q110 112 120 108 Q130 112 140 104 Q154 92 186 82 Q144 72 120 96 Z" fill={c.body} {...rim(c, 1)} />
    <path d="M120 108 Q122 124 116 136" fill="none" stroke={c.shade} strokeWidth={2} />
    <path d="M70 84 Q96 86 112 100 M170 84 Q144 86 128 100" fill="none" stroke={c.accent} strokeWidth={0.8} strokeOpacity={0.8} />
    <Eyes c={c} x={120} y={98} gap={6} r={1.5} />
    <path d="M100 116 Q120 124 140 116" stroke={c.light} strokeWidth={1} fill="none" strokeOpacity={0.7} />
  </g>
);

const frostCoil: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={86} r={46} />
    <path d={spiralPath(120, 92, 6, 40, 2.3, 90, 30)} fill="none" stroke={c.shade} strokeWidth={13} strokeLinecap="round" />
    <path d={spiralPath(120, 92, 6, 40, 2.3, 90, 30)} fill="none" stroke={c.primary} strokeWidth={9} strokeLinecap="round" />
    <path d={spiralPath(120, 92, 6, 40, 2.3, 90, 30)} fill="none" stroke={c.accent} strokeWidth={1.2} strokeDasharray="3 3" />
    <path d="M150 64 Q164 52 160 40 Q172 46 170 60 Q166 70 152 70 Z" fill={c.shade} {...rim(c, 1)} />
    <path d="M160 42 L154 30 M166 44 L170 32" stroke={c.light} strokeWidth={1.4} strokeLinecap="round" />
    <circle cx={162} cy={52} r={1.8} fill={c.accent} filter={c.glow} />
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <path key={i} d={polygonPath(84 + i * 15, 44 + (i % 2) * 90, 3, 4, 0)} fill={c.light} filter={c.glow} opacity={0.85} />
    ))}
    <Core c={c} x={120} y={92} r={4} />
  </g>
);

const seer: MotifRenderer = (c) => (
  <g>
    <ellipse cx={120} cy={128} rx={46} ry={9} fill={c.primary} opacity={0.6} {...rim(c, 0.8)} />
    <ellipse cx={120} cy={128} rx={30} ry={5} fill={c.hot} opacity={0.7} filter={c.glow} />
    <Robed c={c} x={120} y={120} s={1.2}>
      <path d="M-8 -34 Q-14 -24 -6 -18 M8 -34 Q14 -24 6 -18" fill="none" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
      <circle cx={0} cy={-49} r={2.4} fill={c.accent} filter={c.glow} />
    </Robed>
    <g opacity={0.25} transform="translate(0 256) scale(1 -1)">
      <Robed c={c} x={120} y={120} s={1.2} />
    </g>
    <path d="M120 60 L120 30" stroke={c.accent} strokeWidth={1} strokeOpacity={0.6} strokeDasharray="2 3" />
    <path d="M110 22 Q120 14 130 22 Q120 30 110 22 Z" fill="none" stroke={c.light} strokeWidth={1} />
    <circle cx={120} cy={22} r={2.4} fill={c.accent} filter={c.glow} />
  </g>
);

const lance: MotifRenderer = (c) => (
  <g>
    <path d="M40 140 L196 26" stroke={c.primary} strokeWidth={16} strokeOpacity={0.3} filter={c.soft} />
    <path d="M44 138 L170 46 L176 52 L50 144 Z" fill={c.shade} {...rim(c, 0.8)} />
    <path d="M168 42 L210 16 L184 58 Z" fill={c.primary} {...rim(c, 1)} filter={c.glow} />
    <path d="M172 46 L206 20 L184 54" fill="none" stroke={c.light} strokeWidth={1} />
    <path d="M60 128 L90 106 M96 102 L126 80 M132 76 L160 56" stroke={c.light} strokeWidth={1} strokeOpacity={0.8} />
    {[
      [150, 70],
      [120, 92],
      [90, 116],
    ].map(([x, y], i) => (
      <path key={i} d={`M${x} ${y} L${x - 8} ${y - 14} L${x + 4} ${y - 4} Z`} fill={c.accent} opacity={0.75} />
    ))}
    <Spark c={c} x={208} y={18} r={10} />
  </g>
);

const undertow: MotifRenderer = (c) => (
  <g>
    <path d={spiralPath(120, 112, 4, 70, 1.6, 90, 0)} fill="none" stroke={c.primary} strokeWidth={8} strokeOpacity={0.55} />
    <path d={spiralPath(120, 112, 4, 60, 1.6, 90, 40)} fill="none" stroke={c.accent} strokeWidth={1.2} strokeOpacity={0.7} />
    <path d="M40 108 Q70 92 92 108 Q112 122 130 104 Q150 86 176 104 Q192 116 210 106 L210 160 L30 160 Z" fill={c.shade} {...rim(c, 1)} />
    <path d="M110 120 Q104 96 112 80 L118 82 Q114 96 120 110 L124 86 L128 88 L126 112 Q132 100 136 92 L140 96 Q132 112 128 124 Z" fill={c.body} {...rim(c, 0.8)} />
    <path d="M100 134 Q112 128 120 136 Q130 144 144 134" fill="none" stroke={c.light} strokeWidth={1.2} />
    <Aura c={c} x={120} y={118} r={20} />
    <Core c={c} x={120} y={118} r={3} />
  </g>
);

const archer: MotifRenderer = (c) => (
  <g>
    <Shadow x={102} />
    <Robed c={c} x={102} y={140} s={1.35}>
      <path d="M8 -38 L22 -38 M-6 -38 L-10 -30 Q-2 -28 8 -38" fill="none" stroke={c.shade} strokeWidth={4.5} strokeLinecap="round" />
      <path d="M-5 -50 L5 -50" stroke={c.accent} strokeWidth={1.2} filter={c.glow} />
    </Robed>
    <path d="M132 50 Q150 86 132 122" fill="none" {...gold(c, 2.2)} />
    <path d="M132 50 L110 88 L132 122" fill="none" stroke={c.light} strokeWidth={0.7} />
    <path d="M108 88 L206 88" stroke={c.accent} strokeWidth={4} filter={c.glow} strokeOpacity={0.7} />
    <path d="M108 88 L206 88" stroke={c.light} strokeWidth={1.2} />
    <path d="M206 82 L218 88 L206 94 Z" fill={c.light} filter={c.glow} />
    <path d="M186 88 Q196 80 204 84 M186 88 Q196 96 204 92" fill="none" stroke={c.accent} strokeWidth={0.9} />
  </g>
);

const whirlpool: MotifRenderer = (c) => (
  <g>
    <ellipse cx={120} cy={104} rx={86} ry={34} fill={c.shade} opacity={0.6} />
    {[0, 1, 2, 3].map((i) => (
      <ellipse key={i} cx={120} cy={104 + i * 2} rx={80 - i * 18} ry={30 - i * 6.5} fill="none" stroke={i % 2 ? c.accent : c.primary} strokeWidth={3 - i * 0.5} strokeDasharray={`${30 - i * 5} ${8 + i * 2}`} strokeOpacity={0.85} />
    ))}
    <ellipse cx={120} cy={112} rx={10} ry={4} fill={c.hot} filter={c.glow} />
    <path d="M60 78 Q90 60 120 72 M180 78 Q150 60 128 70" fill="none" stroke={c.light} strokeWidth={1} strokeOpacity={0.6} />
    <path d={spiralPath(120, 104, 2, 30, 1.5, 60, 0)} fill="none" stroke={c.light} strokeWidth={0.8} strokeOpacity={0.7} transform="translate(0 52) scale(1 0.5)" />
  </g>
);

const mirror: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={70} r={50} />
    <path d="M114 112 L112 148 L128 148 L126 112 Z" fill={c.shade} {...gold(c, 1)} />
    <ellipse cx={120} cy={70} rx={34} ry={42} fill={c.shade} {...gold(c, 3)} />
    <ellipse cx={120} cy={70} rx={28} ry={36} fill={c.primary} opacity={0.75} />
    <circle cx={120} cy={68} r={16} fill={c.light} filter={c.glow} opacity={0.9} />
    <circle cx={126} cy={64} r={15} fill={c.shade} />
    <path d="M100 48 Q108 40 118 40" fill="none" stroke={c.light} strokeWidth={1.5} strokeOpacity={0.7} />
    {[-90, -30, 30, 90, 150, 210].map((a, i) => (
      <circle key={i} cx={120 + 38 * Math.cos((a * Math.PI) / 180)} cy={70 + 46 * Math.sin((a * Math.PI) / 180)} r={2.4} fill={c.accent} filter={c.glow} />
    ))}
  </g>
);

const siren: MotifRenderer = (c) => (
  <g>
    <path d="M70 140 L86 112 L120 104 L160 110 L176 140 Z" fill={c.shade} {...rim(c, 0.8)} />
    <path d="M116 108 Q110 88 118 70 Q124 60 130 68 Q136 86 128 108 Z" fill={c.body} {...rim(c, 0.9)} />
    <path d="M128 108 Q150 116 162 104 Q170 96 178 102 Q170 104 166 112 Q152 128 124 118 Z" fill={c.primary} {...rim(c, 0.9)} />
    <path d="M178 102 L190 92 L186 106 L194 110 Z" fill={c.primary} {...rim(c, 0.9)} />
    <circle cx={124} cy={60} r={7} fill={c.shade} {...rim(c, 0.9)} />
    <path d="M118 56 Q104 70 108 98 Q100 80 102 66 Q108 52 120 52 Z" fill={c.secondary} {...rim(c, 0.6)} />
    <path d="M130 68 Q144 54 140 40" stroke={c.shade} strokeWidth={3.5} strokeLinecap="round" fill="none" />
    {[0, 1, 2].map((i) => (
      <path key={i} d={arcPath(140, 40, 10 + i * 9, -60, 20)} fill="none" stroke={c.accent} strokeWidth={1.2} strokeOpacity={0.8 - i * 0.2} filter={c.glow} />
    ))}
    <path d="M150 26 L152 18 Q158 20 156 26" fill="none" stroke={c.light} strokeWidth={1} />
  </g>
);

const frostWarden: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={88} r={50} />
    <Shadow x={118} w={36} />
    <Knight c={c} x={118} y={140} s={1.4}>
      <path d="M14 -40 L16 -66" stroke={c.shade} strokeWidth={2.5} />
      <path d={polygonPath(16, -70, 5, 6)} fill={c.light} filter={c.glow} />
    </Knight>
    <path d="M86 80 L112 74 L112 112 Q100 132 86 118 Z" fill={c.primary} {...gold(c, 1.4)} />
    <path d={starPath(99, 98, 11, 3, 6)} fill={c.light} filter={c.glow} />
    <path d="M70 140 L76 122 L82 140 M156 140 L162 118 L170 140 M176 140 L180 128 L186 140" fill={c.accent} opacity={0.7} />
  </g>
);

const chronarch: MotifRenderer = (c) => (
  <g>
    <circle cx={120} cy={58} r={38} fill="none" stroke={c.metal} strokeWidth={2} />
    <circle cx={120} cy={58} r={32} fill="none" stroke={c.accent} strokeWidth={0.8} strokeOpacity={0.6} />
    <path d={raysPath(120, 58, 33, 38, 12)} stroke={c.metal} strokeWidth={1.6} />
    <path d="M120 58 L120 30 M120 58 L140 66" stroke={c.light} strokeWidth={1.4} strokeLinecap="round" filter={c.glow} />
    <path d="M86 160 Q86 104 104 86 Q120 76 136 86 Q154 104 154 160 Z" fill={c.body} {...rim(c, 1)} />
    <path d="M106 90 Q100 70 120 64 Q140 70 134 90 Q120 98 106 90 Z" fill={c.shade} {...rim(c, 0.9)} />
    <Eyes c={c} x={120} y={80} gap={10} r={1.8} />
    <path d="M92 120 Q110 130 128 120 Q140 112 150 124" fill="none" stroke={c.metal} strokeWidth={1.4} strokeDasharray="3 2" />
    {[
      [72, 110, 3],
      [78, 90, 2],
      [168, 100, 3.5],
      [160, 76, 2],
      [174, 60, 1.5],
    ].map(([x, y, r], i) => (
      <circle key={i} cx={x} cy={y} r={r} fill="none" stroke={c.light} strokeWidth={0.8} strokeOpacity={0.8} />
    ))}
  </g>
);

const mirrorQueen: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={60} r={56} />
    {[
      [70, 40, -20],
      [168, 38, 18],
      [60, 96, 10],
      [180, 92, -14],
    ].map(([x, y, r], i) => (
      <path key={i} d={`M${x} ${y - 14} L${x + 7} ${y} L${x} ${y + 14} L${x - 7} ${y} Z`} transform={`rotate(${r} ${x} ${y})`} fill={c.primary} {...rim(c, 0.9)} opacity={0.9} />
    ))}
    <path d="M120 70 Q92 96 86 150 L154 150 Q148 96 120 70 Z" fill={c.body} {...rim(c, 1)} />
    <path d="M110 72 Q96 100 100 150 M130 72 Q144 100 140 150" fill="none" stroke={c.light} strokeWidth={0.8} strokeOpacity={0.6} />
    <circle cx={120} cy={60} r={10} fill={c.shade} {...rim(c, 0.9)} />
    <path d="M104 52 Q104 36 120 30 Q110 40 112 50 Z M136 52 Q136 36 120 30 Q130 40 128 50 Z" fill={c.light} filter={c.glow} />
    <circle cx={120} cy={40} r={2.6} fill={c.accent} filter={c.glow} />
    <Eyes c={c} x={120} y={61} gap={7} r={1.4} />
  </g>
);

// ---------------------------------------------------------------- THORNWARD

const sentry: MotifRenderer = (c) => (
  <g>
    <Shadow x={116} w={36} />
    <path d="M144 140 L150 30" stroke={c.shade} strokeWidth={3.5} />
    <path d="M146 34 L150 14 L154 34 Q150 38 146 34 Z" fill={c.metal} />
    <path d="M84 140 Q80 112 92 96 Q110 78 132 88 Q148 98 148 120 L146 140 Z" fill={c.body} {...rim(c, 1)} />
    <path d="M88 108 Q100 86 124 86 Q140 90 146 104 Q120 96 88 108 Z" fill={c.primary} opacity={0.85} />
    {[96, 108, 120, 132].map((x, i) => (
      <path key={i} d={`M${x} ${92 - (i % 2) * 3} q3 -8 6 0`} fill={c.accent} opacity={0.8} />
    ))}
    <circle cx={98} cy={100} r={9} fill={c.shade} {...rim(c, 0.8)} />
    <Eyes c={c} x={98} y={100} gap={6} r={1.5} />
    <path d="M138 110 L148 110" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
  </g>
);

const grunt: MotifRenderer = (c) => (
  <g>
    <Shadow x={114} w={38} />
    <g transform="translate(114 140) scale(1.5)">
      <path d="M-12 0 L-10 -14 M12 0 L10 -14" stroke={c.shade} strokeWidth={8} strokeLinecap="round" />
      <path d="M-20 -12 Q-26 -34 -14 -42 Q0 -46 14 -42 Q26 -34 20 -12 Q0 -6 -20 -12 Z" fill={c.body} {...rim(c, 0.6)} />
      <path d="M-18 -36 L-22 -42 M-12 -40 L-14 -47 M12 -40 L14 -47 M18 -36 L22 -42" stroke={c.accent} strokeWidth={1.2} strokeLinecap="round" />
      <circle cy={-46} r={7} fill={c.shade} {...rim(c, 0.6)} />
      <Eyes c={c} x={0} y={-46} gap={5} r={1} />
      <path d="M18 -30 L30 -48" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
    </g>
    <path d="M156 70 L176 40 Q186 38 184 50 L164 78 Z" fill={c.shade} {...rim(c, 0.9)} />
    <path d="M172 46 L166 40 M178 52 L186 48 M168 58 L162 54 M174 64 L182 62 M166 70 L160 66" stroke={c.accent} strokeWidth={1.4} strokeLinecap="round" />
  </g>
);

const mender: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={88} r={44} />
    <Robed c={c} x={120} y={140} s={1.3}>
      <path d="M-8 -34 Q-12 -38 -6 -44 M8 -34 Q12 -38 6 -44" fill="none" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
    </Robed>
    <path d="M50 140 Q70 120 96 128 Q110 112 104 96 M190 140 Q170 120 144 128 Q130 112 136 96" fill="none" stroke={c.primary} strokeWidth={3} />
    <path d="M60 140 Q80 130 100 136 M180 140 Q160 130 140 136" fill="none" stroke={c.primary} strokeWidth={2} />
    <path d="M120 74 C112 64 100 72 108 82 L120 94 L132 82 C140 72 128 64 120 74 Z" fill={c.accent} filter={c.glow} />
    <path d="M120 78 C116 74 110 78 114 82 L120 88 L126 82 C130 78 124 74 120 78 Z" fill={c.light} />
    {[96, 104, 136, 144].map((x, i) => (
      <path key={i} d={`M${x} ${100 - i * 3} q4 -6 8 0 q-4 4 -8 0`} fill={c.accent} opacity={0.8} />
    ))}
  </g>
);

const bark: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={84} r={48} />
    <path d="M86 150 L90 88 Q92 54 120 40 Q148 54 150 88 L154 150 Z" fill={c.body} {...rim(c, 1.2)} />
    {[0, 1, 2, 3, 4].map((i) => (
      <path key={i} d={`M${96 + i * 12} 146 Q${92 + i * 12 + (i % 2) * 6} 110 ${100 + i * 10} 60`} fill="none" stroke={c.shade} strokeWidth={2} opacity={0.8} />
    ))}
    <path d="M120 64 L120 118 M108 80 L120 92 L132 80 M108 100 L120 112 L132 100" fill="none" stroke={c.accent} strokeWidth={2} strokeLinecap="round" filter={c.glow} />
    <path d="M90 70 Q76 60 72 44 Q86 52 92 62 Z M150 70 Q164 60 168 44 Q154 52 148 62 Z" fill={c.primary} {...rim(c, 0.7)} />
  </g>
);

const bulwark: MotifRenderer = (c) => (
  <g>
    <Shadow x={120} w={44} />
    <path d="M82 34 L158 34 L158 104 Q150 132 120 144 Q90 132 82 104 Z" fill={c.body} {...gold(c, 2)} />
    <path d="M90 42 L150 42 L150 102 Q144 124 120 134 Q96 124 90 102 Z" fill="none" stroke={c.shade} strokeWidth={1.4} />
    <path d="M76 52 Q92 70 82 92 Q98 106 92 128 M164 52 Q148 70 158 92 Q142 106 148 128" fill="none" stroke={c.primary} strokeWidth={3} />
    {[56, 74, 96, 116].map((y, i) => (
      <g key={i} fill={c.accent}>
        <path d={`M${80 - (i % 2) * 2} ${y} l-7 -3 l5 7 Z`} />
        <path d={`M${160 + (i % 2) * 2} ${y} l7 -3 l-5 7 Z`} />
      </g>
    ))}
    <path d="M120 54 Q104 70 120 96 Q136 70 120 54 Z" fill={c.accent} filter={c.glow} />
    <path d="M120 58 L120 108" stroke={c.shade} strokeWidth={1.2} />
  </g>
);

const sap: MotifRenderer = (c) => (
  <g>
    <path d="M20 38 Q80 30 130 44 Q170 54 220 40" fill="none" stroke={c.shade} strokeWidth={10} strokeLinecap="round" />
    <path d="M60 36 Q70 20 86 18 Q78 30 64 38 Z M170 50 Q186 38 200 42 Q186 52 172 54 Z" fill={c.primary} {...rim(c, 0.7)} />
    <path d="M126 46 Q124 56 126 60" stroke={c.accent} strokeWidth={4} strokeLinecap="round" filter={c.glow} />
    <Aura c={c} x={126} y={96} r={36} />
    <path d="M126 64 Q144 92 140 106 Q136 122 126 122 Q116 122 112 106 Q108 92 126 64 Z" fill={c.accent} filter={c.glow} />
    <path d="M122 84 Q116 96 118 106" fill="none" stroke={c.light} strokeWidth={2} strokeLinecap="round" />
    <ellipse cx={126} cy={140} rx={20} ry={4} fill={c.accent} opacity={0.6} filter={c.glow} />
    <path d={raysPath(126, 140, 6, 14, 6, 190, 160)} stroke={c.accent} strokeWidth={1.2} strokeLinecap="round" />
  </g>
);

const druid: MotifRenderer = (c) => (
  <g>
    <path d={arcPath(160, 40, 16, 110, 300)} fill="none" stroke={c.light} strokeWidth={4} filter={c.glow} />
    <Shadow x={114} />
    <Robed c={c} x={114} y={140} s={1.4}>
      <path d="M-7 -56 Q-14 -64 -12 -72 M-10 -64 L-16 -66 M7 -56 Q14 -64 12 -72 M10 -64 L16 -66" fill="none" stroke={c.shade} strokeWidth={1.8} />
      <circle cx={0} cy={-49} r={1.8} fill={c.accent} filter={c.glow} />
      <path d="M10 -36 L18 -36" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
    </Robed>
    <path d="M140 140 L142 48 Q134 40 138 32 M142 48 Q150 40 148 30" fill="none" stroke={c.shade} strokeWidth={3} />
    <Aura c={c} x={143} y={42} r={14} />
    <circle cx={143} cy={42} r={4} fill={c.accent} filter={c.glow} />
    <path d="M136 62 Q128 58 130 52 Q136 56 136 62 Z M148 72 Q156 68 156 62 Q150 64 148 72 Z" fill={c.primary} />
  </g>
);

const golem: MotifRenderer = (c) => (
  <g>
    <Shadow x={120} w={42} />
    <ellipse cx={120} cy={128} rx={36} ry={14} fill={c.body} {...rim(c, 1)} />
    <ellipse cx={120} cy={104} rx={32} ry={14} fill={c.body} {...rim(c, 1)} />
    <ellipse cx={120} cy={80} rx={22} ry={12} fill={c.body} {...rim(c, 1)} />
    <ellipse cx={120} cy={58} rx={14} ry={10} fill={c.shade} {...rim(c, 1)} />
    <ellipse cx={84} cy={104} rx={12} ry={9} fill={c.body} {...rim(c, 0.8)} />
    <ellipse cx={156} cy={104} rx={12} ry={9} fill={c.body} {...rim(c, 0.8)} />
    <ellipse cx={78} cy={124} rx={9} ry={8} fill={c.shade} {...rim(c, 0.8)} />
    <ellipse cx={162} cy={124} rx={9} ry={8} fill={c.shade} {...rim(c, 0.8)} />
    <Eyes c={c} x={120} y={58} gap={9} r={2} />
    <path d="M112 100 L120 92 L128 100 L120 108 Z M120 92 L120 108" fill="none" stroke={c.accent} strokeWidth={1.4} filter={c.glow} />
    <path d="M92 76 Q100 70 104 76 M138 74 Q146 68 150 76" fill="none" stroke={c.primary} strokeWidth={3} strokeLinecap="round" />
  </g>
);

const oath: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={64} r={46} />
    <ellipse cx={120} cy={140} rx={40} ry={6} fill={c.shade} />
    <path d="M116 140 L116 60 L120 48 L124 60 L124 140 Z" fill={c.light} {...gold(c, 0.8)} />
    <path d="M100 58 L140 58" {...gold(c, 4)} />
    <path d="M120 58 L120 32" stroke={c.shade} strokeWidth={4} />
    <circle cx={120} cy={28} r={5} fill={c.metal} />
    <path d="M122 132 Q100 120 124 108 Q146 96 118 86 Q100 78 124 66" fill="none" stroke={c.primary} strokeWidth={3} />
    {[
      [104, 120, -30],
      [138, 100, 30],
      [104, 82, -30],
      [134, 66, 30],
    ].map(([x, y, r], i) => (
      <path key={i} d={`M${x} ${y} q8 -10 16 0 q-8 6 -16 0`} transform={`rotate(${r} ${x} ${y})`} fill={c.accent} />
    ))}
  </g>
);

const matron: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={70} r={48} />
    <path d="M96 150 Q100 108 108 92 L132 92 Q140 108 144 150 Z" fill={c.body} {...rim(c, 1)} />
    <path d="M100 140 Q90 150 80 150 M140 140 Q150 150 162 150" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
    <path d="M108 70 Q104 50 120 44 Q136 50 132 70 Q132 88 120 92 Q108 88 108 70 Z" fill={c.shade} {...rim(c, 1)} />
    <path d="M110 50 Q90 30 70 34 M106 54 Q84 46 66 56 M130 50 Q150 30 170 34 M134 54 Q156 46 174 56 M118 44 Q114 24 104 14 M122 44 Q128 22 140 12" fill="none" stroke={c.shade} strokeWidth={3} strokeLinecap="round" />
    {[
      [72, 32],
      [68, 54],
      [168, 32],
      [172, 54],
      [104, 16],
      [140, 14],
    ].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r={3.5} fill={c.primary} {...rim(c, 0.5)} />
    ))}
    <Eyes c={c} x={120} y={68} gap={8} r={1.6} />
    <Aura c={c} x={120} y={112} r={10} />
    <circle cx={120} cy={112} r={3} fill={c.accent} filter={c.glow} />
  </g>
);

const colossus: MotifRenderer = (c) => (
  <g>
    <path d="M50 160 Q54 110 72 90 Q66 70 82 56 Q100 34 120 34 Q140 34 158 56 Q174 70 168 90 Q186 110 190 160 Z" fill={c.body} {...rim(c, 1.2)} />
    <path d="M60 160 Q62 126 78 108 M180 160 Q178 126 162 108 M100 160 Q104 130 120 120 Q136 130 140 160" fill="none" stroke={c.shade} strokeWidth={4} />
    {[
      [70, 100],
      [76, 74],
      [96, 46],
      [144, 46],
      [164, 74],
      [170, 100],
      [120, 34],
    ].map(([x, y], i) => (
      <path key={i} d={`M${x} ${y} l-4 -8 l8 4 Z`} fill={c.accent} />
    ))}
    <path d="M98 66 L110 72 M142 66 L130 72" stroke={c.shade} strokeWidth={3} />
    <Eyes c={c} x={120} y={76} gap={22} r={3} />
    <Aura c={c} x={120} y={110} r={14} />
    <path d={polygonPath(120, 110, 6, 6)} fill={c.accent} filter={c.glow} />
  </g>
);

const heartTree: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={96} r={56} />
    <path d="M30 70 Q60 18 120 22 Q180 18 210 70 Q190 80 160 70 Q140 84 120 72 Q100 84 80 70 Q50 80 30 70 Z" fill={c.primary} {...rim(c, 1)} opacity={0.95} />
    <path d="M102 150 Q108 120 104 96 Q96 78 82 70 L92 70 Q108 80 116 92 L118 72 L124 72 L124 92 Q132 80 148 70 L158 70 Q144 80 136 96 Q132 120 138 150 Z" fill={c.shade} {...rim(c, 1)} />
    <path d="M96 150 Q80 140 64 146 M144 150 Q160 140 178 146" fill="none" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
    <path d="M120 106 C112 96 100 104 108 114 L120 126 L132 114 C140 104 128 96 120 106 Z" fill={c.accent} filter={c.glow} />
    <circle cx={120} cy={113} r={3.6} fill={c.light} />
    {[0, 1, 2, 3, 4].map((i) => (
      <circle key={i} cx={58 + i * 30} cy={40 + (i % 2) * 14} r={2} fill={c.light} filter={c.glow} />
    ))}
  </g>
);

// ---------------------------------------------------------------- GILDSPIRE

const Wing = ({ c, flip = false, x, y, s = 1 }: { c: MotifCtx; flip?: boolean; x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
    <path d="M0 0 Q-18 -26 -46 -30 Q-38 -22 -40 -16 Q-30 -16 -32 -8 Q-22 -10 -22 -2 Q-12 -4 0 6 Z" fill={c.metal} stroke={c.shade} strokeWidth={0.8} />
    <path d="M-6 -4 Q-20 -18 -38 -24 M-8 0 Q-20 -10 -30 -12" fill="none" stroke={c.shade} strokeWidth={0.7} />
  </g>
);

const acolyte: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={74} r={46} />
    <Wing c={c} x={110} y={90} s={1.1} />
    <Wing c={c} x={130} y={90} s={1.1} flip />
    <Robed c={c} x={120} y={140} s={1.3} hood={false}>
      <path d="M-6 -36 L6 -36 L0 -28 Z" fill={c.light} />
      <path d="M-8 -36 Q-4 -30 0 -32 Q4 -30 8 -36" fill="none" stroke={c.shade} strokeWidth={3} />
    </Robed>
    <ellipse cx={120} cy={68} rx={12} ry={3} fill="none" stroke={c.light} strokeWidth={1.6} filter={c.glow} />
  </g>
);

const herald: MotifRenderer = (c) => (
  <g>
    <Shadow x={96} />
    <Robed c={c} x={96} y={140} s={1.35} hood={false}>
      <path d="M6 -40 L16 -44" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
    </Robed>
    <path d="M104 74 L176 46 L180 54 L106 78 Z" fill={c.metal} stroke={c.shade} strokeWidth={0.6} />
    <path d="M176 40 Q194 46 186 62 L176 56 Z" fill={c.metal} filter={c.glow} />
    <path d="M128 70 L160 58 L168 78 Q150 82 134 94 Z" fill={c.primary} {...gold(c, 0.8)} />
    <circle cx={148} cy={74} r={6} fill={c.accent} filter={c.glow} />
    <path d={raysPath(194, 50, 10, 26, 7, -40, 80)} stroke={c.light} strokeWidth={1.4} strokeLinecap="round" filter={c.glow} />
  </g>
);

const halo: MotifRenderer = (c) => (
  <g>
    <circle cx={120} cy={60} r={36} fill={c.focal} />
    <circle cx={120} cy={60} r={30} fill="none" stroke={c.metal} strokeWidth={4} filter={c.glow} />
    <circle cx={120} cy={60} r={30} fill="none" stroke={c.light} strokeWidth={1} />
    <path d={raysPath(120, 60, 34, 46, 16)} stroke={c.accent} strokeWidth={1.2} strokeLinecap="round" />
    <Shadow x={120} w={36} />
    <Knight c={c} x={120} y={140} s={1.35}>
      <path d="M-22 -40 L-2 -40 L-2 -16 Q-12 -6 -22 -16 Z" fill={c.secondary} stroke={c.metal} strokeWidth={1} />
      <path d={starPath(-12, -28, 6, 2, 8)} fill={c.primary} />
    </Knight>
  </g>
);

const gleam: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={80} r={62} />
    <path d={raysPath(120, 80, 20, 70, 24)} stroke={c.accent} strokeWidth={1} strokeOpacity={0.6} />
    <path d={starPath(120, 80, 58, 6, 4)} fill={c.metal} filter={c.glow} />
    <path d={starPath(120, 80, 34, 5, 4, -45)} fill={c.accent} opacity={0.9} />
    <circle cx={120} cy={80} r={10} fill={c.light} filter={c.glow} />
    <Spark c={c} x={170} y={42} r={8} />
    <Spark c={c} x={74} y={118} r={6} />
  </g>
);

const lancer: MotifRenderer = (c) => (
  <g>
    <Shadow x={100} w={40} />
    <Knight c={c} x={96} y={140} s={1.4}>
      <path d="M12 -38 L18 -36" stroke={c.shade} strokeWidth={5} strokeLinecap="round" />
      <path d="M-4 -62 Q0 -76 10 -74 Q4 -68 4 -62 Z" fill={c.primary} />
    </Knight>
    <path d="M86 116 L214 36" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
    <path d="M86 116 L214 36" {...gold(c, 1.6)} />
    <path d="M200 40 L222 30 L208 50 Z" fill={c.light} filter={c.glow} />
    <path d="M176 60 L196 48 L206 62 L190 60 L184 70 Z" fill={c.primary} {...gold(c, 0.6)} />
    <path d="M120 96 L128 90 L138 98 L128 108 Z" fill={c.metal} />
  </g>
);

const chorister: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={58} r={46} />
    <Robed c={c} x={120} y={140} s={1.4} hood={false}>
      <path d="M-10 -26 L10 -26 L8 -14 L-8 -14 Z" fill={c.secondary} stroke={c.metal} strokeWidth={0.7} />
      <ellipse cx={0} cy={-45} rx={2} ry={2.6} fill={c.shade} stroke={c.accent} strokeWidth={0.6} />
    </Robed>
    {[
      [84, 44],
      [152, 36],
      [168, 66],
      [70, 74],
    ].map(([x, y], i) => (
      <g key={i} transform={`translate(${x} ${y}) rotate(${(i % 2 ? 1 : -1) * 14})`}>
        <path d="M-7 4 Q-7 -8 0 -9 Q7 -8 7 4 L9 6 L-9 6 Z" fill={c.metal} stroke={c.shade} strokeWidth={0.5} filter={c.glow} />
        <circle cy={8} r={1.6} fill={c.light} />
      </g>
    ))}
    <path d="M100 52 Q110 42 120 48 M138 44 Q148 38 156 46" fill="none" stroke={c.light} strokeWidth={1} strokeDasharray="2 2" />
  </g>
);

const coins: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={100} r={52} />
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <ellipse key={`a${i}`} cx={96} cy={136 - i * 6} rx={18} ry={5} fill={c.metal} stroke={c.shade} strokeWidth={0.8} />
    ))}
    {[0, 1, 2, 3].map((i) => (
      <ellipse key={`b${i}`} cx={146} cy={136 - i * 6} rx={18} ry={5} fill={c.metal} stroke={c.shade} strokeWidth={0.8} />
    ))}
    <ellipse cx={122} cy={138} rx={14} ry={4} fill={c.metal} stroke={c.shade} strokeWidth={0.8} />
    <g transform="rotate(-18 152 70)">
      <ellipse cx={152} cy={70} rx={16} ry={16} fill={c.metal} stroke={c.shade} strokeWidth={1.2} filter={c.glow} />
      <path d={starPath(152, 70, 9, 4, 8)} fill={c.primary} />
    </g>
    <path d="M152 92 L152 108 M146 102 L152 108 L158 102" fill="none" stroke={c.light} strokeWidth={1} strokeOpacity={0.7} />
    <Spark c={c} x={92} y={100} r={6} />
  </g>
);

const paladin: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={66} r={48} />
    <Shadow x={120} w={40} />
    <Knight c={c} x={120} y={140} s={1.45}>
      <path d="M-14 -36 L-22 -44" stroke={c.shade} strokeWidth={4.5} strokeLinecap="round" />
      <path d="M12 -38 Q22 -34 26 -28" stroke={c.shade} strokeWidth={4.5} strokeLinecap="round" fill="none" />
      <path d="M-10 -40 Q-14 -26 -12 -18 M10 -40 Q14 -26 12 -18" fill="none" stroke={c.metal} strokeWidth={0.6} />
    </Knight>
    <path d="M89 76 L80 22" stroke={c.shade} strokeWidth={3} />
    <rect x={70} y={12} width={22} height={14} rx={2} transform="rotate(-10 81 19)" fill={c.metal} stroke={c.shade} strokeWidth={0.8} filter={c.glow} />
    <path d="M162 140 L160 50" stroke={c.shade} strokeWidth={2.5} />
    <path d="M160 50 L190 58 L160 70 Z" fill={c.primary} {...gold(c, 0.7)} />
    <circle cx={170} cy={60} r={2.5} fill={c.light} />
  </g>
);

const banner: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={130} y={76} r={52} />
    <path d="M86 150 L86 18" stroke={c.shade} strokeWidth={4} />
    <path d="M86 150 L86 18" {...gold(c, 1)} />
    <circle cx={86} cy={16} r={5} fill={c.metal} filter={c.glow} />
    <path d="M78 30 L94 30" {...gold(c, 3)} />
    <path d="M90 32 Q130 26 170 36 Q164 66 172 96 Q150 104 136 116 L128 102 L118 116 Q104 104 90 106 Z" fill={c.primary} {...gold(c, 1.2)} />
    <path d="M96 40 Q130 34 162 42" fill="none" stroke={c.metal} strokeWidth={0.8} />
    <circle cx={128} cy={68} r={14} fill={c.secondary} opacity={0.9} />
    <path d={starPath(128, 68, 12, 5, 12)} fill={c.metal} />
    <circle cx={128} cy={68} r={5} fill={c.light} filter={c.glow} />
  </g>
);

const decree: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={48} r={44} />
    <path d={raysPath(120, 40, 14, 34, 12, -180, 180)} stroke={c.light} strokeWidth={1.4} strokeLinecap="round" filter={c.glow} />
    <circle cx={120} cy={40} r={11} fill={c.light} filter={c.glow} />
    <path d="M70 66 L170 66 L166 128 L74 128 Z" fill={c.secondary} stroke={c.metal} strokeWidth={1.2} />
    <ellipse cx={70} cy={97} rx={7} ry={33} fill={c.secondary} {...gold(c, 1)} />
    <ellipse cx={170} cy={97} rx={7} ry={33} fill={c.secondary} {...gold(c, 1)} />
    {[78, 88, 98, 108].map((y, i) => (
      <path key={i} d={`M86 ${y} L${154 - (i % 2) * 14} ${y}`} stroke={c.primary} strokeWidth={1.4} strokeOpacity={0.6} />
    ))}
    <circle cx={140} cy={120} r={9} fill={c.primary} stroke={c.metal} strokeWidth={1} />
    <path d={starPath(140, 120, 6, 2.5, 8)} fill={c.accent} />
    <path d="M136 128 L132 142 L138 138 L140 144 L143 129" fill={c.primary} />
  </g>
);

const seraph: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={78} r={66} />
    <Wing c={c} x={112} y={70} s={1.5} />
    <Wing c={c} x={128} y={70} s={1.5} flip />
    <g transform="translate(112 96) rotate(30) scale(1.1)">
      <Wing c={c} x={0} y={0} />
    </g>
    <g transform="translate(128 96) rotate(-30) scale(-1.1 1.1)">
      <Wing c={c} x={0} y={0} />
    </g>
    <path d="M120 56 Q108 80 106 130 L134 130 Q132 80 120 56 Z" fill={c.secondary} stroke={c.metal} strokeWidth={1} />
    <circle cx={120} cy={50} r={8} fill={c.light} filter={c.glow} />
    <ellipse cx={120} cy={38} rx={13} ry={3.5} fill="none" stroke={c.metal} strokeWidth={2} filter={c.glow} />
    {Array.from({ length: 9 }, (_, i) => {
      const a = ((200 + i * 17.5) * Math.PI) / 180;
      const x = 120 + 88 * Math.cos(a);
      const y = 112 + 88 * Math.sin(a);
      return <path key={i} d={`M${x - 4} ${y + 3} Q${x - 4} ${y - 5} ${x} ${y - 5} Q${x + 4} ${y - 5} ${x + 4} ${y + 3} Z`} fill={c.metal} filter={c.glow} />;
    })}
  </g>
);

const sovereign: MotifRenderer = (c) => (
  <g>
    <path d={raysPath(120, 56, 30, 90, 20)} stroke={c.accent} strokeWidth={2} strokeOpacity={0.5} />
    <Aura c={c} x={120} y={56} r={56} />
    <path d="M78 150 L80 54 Q80 36 96 34 L144 34 Q160 36 160 54 L162 150 Z" fill={c.shade} {...gold(c, 1.6)} />
    <path d="M88 42 L120 22 L152 42" fill="none" {...gold(c, 2)} />
    <path d="M120 64 Q100 84 96 140 L144 140 Q140 84 120 64 Z" fill={c.body} {...gold(c, 1)} />
    <path d="M100 140 L140 140 L148 150 L92 150 Z" fill={c.primary} {...gold(c, 0.8)} />
    <circle cx={120} cy={58} r={9} fill={c.shade} {...gold(c, 0.8)} />
    <path d="M108 50 L110 36 L115 44 L120 30 L125 44 L130 36 L132 50 Z" fill={c.metal} filter={c.glow} />
    <Eyes c={c} x={120} y={59} gap={7} r={1.3} />
    <path d="M136 86 L148 60" {...gold(c, 2)} />
    <circle cx={149} cy={57} r={5} fill={c.light} filter={c.glow} />
  </g>
);

// ---------------------------------------------------------------- UNBOUND

const wisp: MotifRenderer = (c) => {
  const trail = ['#f87171', '#fbbf24', '#4ade80', '#38bdf8', '#a78bfa'];
  return (
    <g>
      {trail.map((col, i) => (
        <path key={i} d={`M128 ${76 + i * 2} Q90 ${90 + i * 4} 60 ${110 + i * 5} Q40 ${122 + i * 4} 24 ${118 + i * 6}`} fill="none" stroke={col} strokeWidth={2.4} strokeOpacity={0.55} filter={c.soft} />
      ))}
      <Aura c={c} x={140} y={74} r={36} />
      <path d="M140 46 L158 72 L140 102 L122 72 Z" fill={c.primary} {...rim(c, 1.2)} />
      <path d="M140 46 L146 72 L140 102 M122 72 L158 72" fill="none" stroke={c.light} strokeWidth={0.8} strokeOpacity={0.8} />
      <path d="M140 46 L158 72 L146 72 Z" fill={c.light} opacity={0.45} />
      <Core c={c} x={140} y={72} r={4} />
      <Spark c={c} x={176} y={48} r={5} />
    </g>
  );
};

const hound: MotifRenderer = (c) => (
  <g>
    <Shadow x={120} w={46} />
    <path d="M70 138 L76 110 Q72 96 84 88 L136 84 Q148 70 160 66 L164 56 L170 66 Q182 70 184 80 L176 84 Q168 92 160 94 L156 110 L162 138 L152 138 L146 112 L100 114 L96 138 L86 138 L86 112 Z" fill={c.body} {...rim(c, 1)} />
    <path d="M84 90 Q66 86 58 70 Q70 80 80 82" fill={c.shade} {...rim(c, 0.8)} />
    <circle cx={170} cy={74} r={1.8} fill={c.accent} filter={c.glow} />
    <path d="M144 84 Q150 96 158 94" fill="none" {...gold(c, 2.4)} />
    <Aura c={c} x={150} y={96} r={12} />
    <path d={polygonPath(150, 98, 5, 4, 0)} fill={c.accent} filter={c.glow} />
    <path d="M100 96 L130 96 M96 104 L120 104" stroke={c.accent} strokeWidth={0.8} strokeOpacity={0.6} />
  </g>
);

const lampwright: MotifRenderer = (c) => (
  <g>
    <Shadow x={104} />
    <Robed c={c} x={104} y={140} s={1.35}>
      <path d="M-10 -10 Q-22 -6 -30 0" stroke={c.shade} strokeWidth={4} strokeLinecap="round" fill="none" />
      <path d="M8 -38 L22 -44" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
      <path d="M-6 -52 L-14 -48 L-10 -40" fill={c.shade} {...rim(c, 0.4)} />
    </Robed>
    <path d="M134 140 L134 38 Q134 28 148 28 L156 34" fill="none" stroke={c.shade} strokeWidth={3} />
    <Aura c={c} x={156} y={52} r={26} />
    <path d="M156 34 L156 40" stroke={c.metal} strokeWidth={1.4} />
    <path d="M148 42 L164 42 L162 62 L150 62 Z" fill={c.shade} {...gold(c, 1)} />
    <rect x={151} y={45} width={10} height={14} fill={c.hot} filter={c.glow} />
    <path d="M60 136 Q76 132 84 138" fill="none" stroke={c.accent} strokeWidth={0.8} strokeDasharray="2 3" />
  </g>
);

const lantern: MotifRenderer = (c) => (
  <g>
    <path d="M120 0 L120 34" stroke={c.shade} strokeWidth={2} />
    <Aura c={c} x={120} y={82} r={60} />
    <circle cx={120} cy={36} r={5} fill="none" {...gold(c, 1.6)} />
    <path d="M102 50 L138 50 L130 40 L110 40 Z" fill={c.shade} {...gold(c, 1)} />
    <path d="M104 50 Q96 82 104 112 L136 112 Q144 82 136 50 Z" fill={c.hot} opacity={0.9} filter={c.glow} />
    <path d="M104 50 Q96 82 104 112 M136 50 Q144 82 136 112 M120 50 L120 112" fill="none" stroke={c.shade} strokeWidth={2.4} />
    <path d="M100 112 L140 112 L134 122 L106 122 Z" fill={c.shade} {...gold(c, 1)} />
    <path d="M120 70 C114 64 106 70 112 78 L120 86 L128 78 C134 70 126 64 120 70 Z" fill={c.accent} />
    {[
      [70, 90],
      [170, 96],
      [84, 130],
      [158, 132],
    ].map(([x, y], i) => (
      <path key={i} d={`M${x - 3} ${y} L${x + 3} ${y} M${x} ${y - 3} L${x} ${y + 3}`} stroke={c.light} strokeWidth={1.2} filter={c.glow} />
    ))}
  </g>
);

const sentinel: MotifRenderer = (c) => (
  <g>
    <path d={gearPath(170, 50, 22, 12, 4)} fill={c.shade} {...gold(c, 0.8)} opacity={0.8} />
    <circle cx={170} cy={50} r={8} fill="none" {...gold(c, 1)} />
    <Shadow x={112} w={36} />
    <path d="M96 140 L98 116 L106 116 L106 140 Z M118 140 L118 116 L126 116 L128 140 Z" fill={c.shade} {...gold(c, 0.7)} />
    <rect x={88} y={72} width={48} height={46} rx={6} fill={c.body} {...gold(c, 1.2)} />
    <path d={gearPath(112, 96, 12, 10, 3)} fill={c.shade} {...gold(c, 0.6)} />
    <circle cx={112} cy={96} r={4} fill={c.hot} filter={c.glow} />
    <path d="M88 80 L74 100 L78 120 M136 80 L150 98 L148 118" fill="none" stroke={c.shade} strokeWidth={5} strokeLinecap="round" />
    <rect x={98} y={46} width={28} height={22} rx={4} fill={c.shade} {...gold(c, 1)} />
    <path d="M102 56 L122 56" stroke={c.accent} strokeWidth={2.4} filter={c.glow} />
    <path d="M112 46 L112 38" stroke={c.metal} strokeWidth={1.2} />
    <circle cx={112} cy={36} r={2.4} fill={c.accent} filter={c.glow} />
  </g>
);

const prismBurst: MotifRenderer = (c) => {
  const spectrum = ['#f87171', '#fb923c', '#facc15', '#4ade80', '#38bdf8', '#818cf8', '#c084fc'];
  return (
    <g>
      <path d="M10 80 L104 84" stroke={c.light} strokeWidth={3} filter={c.glow} />
      {spectrum.map((col, i) => (
        <path key={i} d={`M136 86 L232 ${40 + i * 14}`} stroke={col} strokeWidth={4} strokeOpacity={0.85} filter={c.soft} />
      ))}
      <path d="M120 44 L150 108 L90 108 Z" fill={c.primary} opacity={0.85} {...rim(c, 1.4)} />
      <path d="M120 44 L128 108 M120 44 L104 84" fill="none" stroke={c.light} strokeWidth={0.8} strokeOpacity={0.8} />
      <Core c={c} x={120} y={84} r={5} />
    </g>
  );
};

const key: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={92} y={70} r={44} />
    <g transform="rotate(-28 120 80)">
      <circle cx={84} cy={80} r={24} fill="none" {...gold(c, 5)} />
      <circle cx={84} cy={80} r={16} fill={c.shade} {...rim(c, 0.8)} />
      <path d={raysPath(84, 80, 11, 15, 12)} stroke={c.metal} strokeWidth={1} />
      <path d="M84 80 L84 68 M84 80 L92 84" stroke={c.light} strokeWidth={1.4} strokeLinecap="round" filter={c.glow} />
      <rect x={106} y={76} width={86} height={8} rx={2} fill={c.metal} stroke={c.shade} strokeWidth={0.8} />
      <path d="M166 84 L166 100 L174 100 L174 92 L182 92 L182 104 L190 104 L190 84 Z" fill={c.metal} stroke={c.shade} strokeWidth={0.8} />
    </g>
    <Core c={c} x={84} y={80} r={3} />
  </g>
);

const hourglass: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={82} r={50} />
    <rect x={86} y={22} width={68} height={10} rx={3} fill={c.shade} {...gold(c, 1.4)} />
    <rect x={86} y={134} width={68} height={10} rx={3} fill={c.shade} {...gold(c, 1.4)} />
    <path d="M92 32 L92 40 M148 32 L148 40 M92 126 L92 134 M148 126 L148 134" {...gold(c, 2.4)} />
    <path d="M96 32 Q96 64 118 82 Q96 100 96 134 L144 134 Q144 100 122 82 Q144 64 144 32 Z" fill={c.primary} opacity={0.35} {...rim(c, 1.2)} />
    <path d="M104 50 L136 50 Q132 66 120 76 Q108 66 104 50 Z" fill={c.accent} />
    <path d="M120 78 L120 116" stroke={c.accent} strokeWidth={1.4} filter={c.glow} />
    <path d="M100 134 Q120 108 140 134 Z" fill={c.accent} />
    <path d="M102 38 Q100 60 110 70" fill="none" stroke={c.light} strokeWidth={1} strokeOpacity={0.6} />
  </g>
);

const shardGolem: MotifRenderer = (c) => (
  <g>
    <Shadow x={120} w={40} />
    {[
      'M96 140 L102 108 L112 112 L110 140 Z',
      'M130 140 L128 112 L140 108 L146 140 Z',
      'M96 110 L104 70 L120 62 L138 70 L146 110 L120 118 Z',
      'M106 64 L112 42 L128 42 L134 64 L120 70 Z',
      'M96 74 L72 96 L80 118 L94 100 Z',
      'M144 74 L170 92 L164 116 L148 100 Z',
    ].map((d, i) => (
      <path key={i} d={d} fill={i % 2 ? c.primary : c.body} {...rim(c, 1)} />
    ))}
    <path d="M104 70 L120 92 L138 70 M120 92 L120 118 M96 110 L120 92 L146 110" fill="none" stroke={c.light} strokeWidth={0.7} strokeOpacity={0.6} />
    <Eyes c={c} x={120} y={54} gap={8} r={1.6} />
    <Core c={c} x={120} y={92} r={4} />
  </g>
);

const riftColossus: MotifRenderer = (c) => (
  <g>
    <path d="M52 160 L60 100 L74 70 L98 52 L142 52 L166 70 L180 100 L188 160 Z" fill={c.body} {...rim(c, 1.2)} />
    <path d="M98 52 L104 30 L136 30 L142 52 Z" fill={c.shade} {...rim(c, 1)} />
    <path d="M112 40 L128 40" stroke={c.accent} strokeWidth={2.4} filter={c.glow} />
    <path d="M60 100 L44 128 L56 140 L70 116 M180 100 L196 128 L184 140 L170 116" fill={c.shade} {...rim(c, 0.9)} />
    <path d="M124 54 L112 76 L126 92 L110 116 L124 136 L116 160" fill="none" stroke={c.primary} strokeWidth={8} filter={c.soft} />
    <path d="M124 54 L112 76 L126 92 L110 116 L124 136 L116 160" fill="none" stroke={c.accent} strokeWidth={2.4} filter={c.glow} />
    <path d="M124 54 L112 76 L126 92 L110 116 L124 136 L116 160" fill="none" stroke={c.light} strokeWidth={0.8} />
    {[
      [80, 80],
      [160, 84],
      [88, 130],
      [150, 128],
    ].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r={3} fill={c.shade} {...gold(c, 0.6)} />
    ))}
  </g>
);

const gnomon: MotifRenderer = (c) => (
  <g>
    <ellipse cx={120} cy={124} rx={78} ry={20} fill={c.shade} {...gold(c, 1.6)} />
    <ellipse cx={120} cy={122} rx={64} ry={15} fill="none" stroke={c.accent} strokeWidth={0.8} strokeOpacity={0.7} />
    <path d={raysPath(0, 0, 54, 62, 12)} stroke={c.metal} strokeWidth={1.2} transform="translate(120 122) scale(1 0.24)" />
    <path d="M120 124 L120 34 L166 124 Z" fill={c.body} {...gold(c, 1.4)} />
    <path d="M122 120 L70 138" stroke="#000" strokeWidth={5} strokeOpacity={0.5} />
    <path d={gearPath(80, 70, 18, 10, 3.5)} fill={c.shade} {...gold(c, 0.8)} />
    <circle cx={80} cy={70} r={6} fill={c.hot} filter={c.glow} />
    <path d={gearPath(166, 62, 12, 8, 3)} fill={c.shade} {...gold(c, 0.8)} />
    <circle cx={120} cy={34} r={4} fill={c.light} filter={c.glow} />
  </g>
);

const lastPrism: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={78} r={66} />
    {['#f87171', '#facc15', '#4ade80', '#38bdf8', '#c084fc'].map((col, i) => (
      <path key={i} d={`M120 78 L${20 + i * 50} 160`} stroke={col} strokeWidth={3} strokeOpacity={0.5} filter={c.soft} />
    ))}
    <path d="M120 10 L164 78 L120 150 L76 78 Z" fill={c.primary} opacity={0.85} {...rim(c, 1.6)} />
    <path d="M120 10 L134 78 L120 150 M76 78 L164 78" fill="none" stroke={c.light} strokeWidth={0.8} strokeOpacity={0.7} />
    <path d="M120 10 L164 78 L134 78 Z" fill={c.light} opacity={0.3} />
    <path d="M100 78 Q120 62 140 78 Q120 94 100 78 Z" fill={c.shade} {...rim(c, 0.8)} />
    <circle cx={120} cy={78} r={6} fill={c.hot} filter={c.glow} />
    <circle cx={120} cy={78} r={2.2} fill={c.shade} />
    <Spark c={c} x={164} y={30} r={7} />
    <Spark c={c} x={72} y={126} r={5} />
  </g>
);

// ---------------------------------------------------------------- EXPANSION: Embers of the Long Eclipse
//
// Shared signature: an eclipsed sun (dark disc with a burning corona) hangs in
// the sky, and Tether bonds are drawn as glowing silver threads.

/** The Long Eclipse: a dark disc ringed by the card's accent corona. */
function EclipseDisc({ c, x, y, r, o = 1 }: { c: MotifCtx; x: number; y: number; r: number; o?: number }) {
  return (
    <g opacity={o}>
      <circle cx={x} cy={y} r={r * 1.7} fill={c.focal} opacity={0.55} />
      <path d={raysPath(x, y, r * 1.08, r * 1.45, 18)} stroke={c.accent} strokeWidth={0.9} strokeOpacity={0.55} strokeLinecap="round" />
      <circle cx={x} cy={y} r={r * 1.06} fill="none" stroke={c.light} strokeWidth={1.6} filter={c.glow} />
      <circle cx={x} cy={y} r={r} fill="#05040a" />
      <circle cx={x} cy={y} r={r} fill="none" stroke={c.accent} strokeWidth={0.8} strokeOpacity={0.8} />
    </g>
  );
}

/** A glowing tether thread between two points, with a slight sag. */
function Thread({ c, x1, y1, x2, y2, sag = 8 }: { c: MotifCtx; x1: number; y1: number; x2: number; y2: number; sag?: number }) {
  const d = `M${x1} ${y1} Q${(x1 + x2) / 2} ${(y1 + y2) / 2 + sag} ${x2} ${y2}`;
  return (
    <g>
      <path d={d} fill="none" stroke={c.accent} strokeWidth={3.2} strokeOpacity={0.35} filter={c.soft} />
      <path d={d} fill="none" stroke="#e5e7eb" strokeWidth={1} strokeDasharray="3 2" />
      <circle cx={x1} cy={y1} r={1.8} fill={c.light} filter={c.glow} />
      <circle cx={x2} cy={y2} r={1.8} fill={c.light} filter={c.glow} />
    </g>
  );
}

/** Concentric Resonance rings rising from a point (a Shrine answering). */
function Rings({ c, x, y, n = 3, r = 10 }: { c: MotifCtx; x: number; y: number; n?: number; r?: number }) {
  return (
    <g fill="none" stroke={c.accent} strokeLinecap="round">
      {Array.from({ length: n }, (_, i) => (
        <path key={i} d={arcPath(x, y, r + i * r * 0.8, 200, 340)} strokeWidth={1.4 - i * 0.3} strokeOpacity={0.85 - i * 0.22} />
      ))}
    </g>
  );
}

// Pyrebound

const raider: MotifRenderer = (c) => (
  <g>
    <EclipseDisc c={c} x={176} y={36} r={14} />
    <path d="M40 140 Q80 118 120 128 Q160 118 210 140 Z" fill={c.primary} opacity={0.5} filter={c.soft} />
    {[70, 104, 150, 186].map((x, i) => (
      <path key={i} d={`M${x} 140 Q${x - 6} ${126 - (i % 2) * 8} ${x + 2} ${114 - (i % 2) * 6} Q${x + 6} ${126} ${x + 8} 140 Z`} fill={c.accent} opacity={0.75} filter={c.glow} />
    ))}
    <Shadow x={116} w={30} />
    <g transform="translate(116 140) scale(1.35)">
      <path d="M-6 -26 L-16 -2 M6 -26 L12 -2" stroke={c.shade} strokeWidth={6} strokeLinecap="round" />
      <path d="M-11 -26 Q-14 -44 -2 -48 Q11 -46 11 -28 Q0 -22 -11 -26 Z" fill={c.body} {...rim(c, 0.7)} />
      <path d="M6 -42 Q18 -46 24 -56" stroke={c.shade} strokeWidth={4.5} strokeLinecap="round" fill="none" />
      <path d="M22 -54 L34 -62 L30 -52 L36 -50 L24 -48 Z" fill={c.shade} {...gold(c, 0.7)} />
      <path d="M-6 -42 Q-18 -38 -22 -30" stroke={c.shade} strokeWidth={4} strokeLinecap="round" fill="none" />
      <circle cx={0} cy={-55} r={6.5} fill={c.shade} {...rim(c, 0.7)} />
      <path d="M-5 -60 L-10 -68 L-3 -62 M5 -60 L10 -68 L3 -62" fill={c.shade} stroke={c.metal} strokeWidth={0.8} />
      <Eyes c={c} x={0} y={-55} gap={4.5} r={1.1} />
    </g>
    <Rings c={c} x={116} y={140} n={3} r={44} />
  </g>
);

const thrall: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={150} y={70} r={44} />
    <Shadow x={150} w={30} />
    <Knight c={c} x={150} y={128} s={1.2}>
      <path d="M12 -38 L22 -52" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
      <path d="M22 -52 L26 -74" {...gold(c, 1.6)} />
    </Knight>
    <Shadow x={78} w={22} />
    <g transform="translate(78 140) scale(1.1)">
      <path d="M-14 0 Q-16 -22 -6 -34 Q0 -38 6 -34 Q16 -22 14 0 Z" fill={c.body} {...rim(c, 0.8)} />
      <circle cx={0} cy={-40} r={7} fill={c.shade} {...rim(c, 0.8)} />
      <Eyes c={c} x={0} y={-40} gap={4} r={1} />
      <path d="M-10 -22 L10 -22 M-11 -14 L11 -14" stroke={c.metal} strokeWidth={1.4} />
      <circle cx={0} cy={-22} r={3} fill={c.hot} filter={c.glow} />
    </g>
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <ellipse key={i} cx={86 + i * 9} cy={114 - i * 4.4} rx={4} ry={2.6} transform={`rotate(-26 ${86 + i * 9} ${114 - i * 4.4})`} fill="none" stroke={c.metal} strokeWidth={1.5} />
    ))}
    <Thread c={c} x1={80} y1={118} x2={142} y2={90} sag={4} />
  </g>
);

const ashfall: MotifRenderer = (c) => (
  <g>
    <EclipseDisc c={c} x={120} y={34} r={18} />
    {[
      [58, 52, 9],
      [92, 70, 6],
      [150, 62, 8],
      [184, 50, 6],
      [124, 92, 11],
      [72, 100, 5],
      [170, 100, 7],
    ].map(([x, y, r], i) => (
      <g key={i}>
        <path d={`M${x} ${y} L${x - r * 0.8} ${y - r * 3.2}`} stroke={c.primary} strokeWidth={r * 0.9} strokeOpacity={0.4} strokeLinecap="round" filter={c.soft} />
        <circle cx={x} cy={y} r={r * 0.55} fill={c.hot} filter={c.glow} />
      </g>
    ))}
    <path d="M20 150 Q70 128 120 136 Q170 128 220 150 Z" fill={c.shade} {...rim(c, 0.8)} />
    <Aura c={c} x={124} y={134} r={28} />
    <path d={raysPath(124, 134, 6, 20, 9, 180, 180)} stroke={c.accent} strokeWidth={1.4} strokeLinecap="round" />
    <Core c={c} x={124} y={134} r={5} />
  </g>
);

const champion: MotifRenderer = (c) => (
  <g>
    <EclipseDisc c={c} x={62} y={40} r={13} />
    <Aura c={c} x={130} y={70} r={50} />
    <Shadow x={124} w={40} />
    <Knight c={c} x={124} y={140} s={1.5}>
      <path d="M-12 -38 L-22 -26" stroke={c.shade} strokeWidth={4.5} strokeLinecap="round" />
      <path d="M12 -38 Q22 -46 26 -58" stroke={c.shade} strokeWidth={4.5} strokeLinecap="round" fill="none" />
      <path d="M-6 -62 Q0 -74 10 -70 Q2 -66 2 -62 Z" fill={c.accent} filter={c.glow} />
    </Knight>
    <path d="M162 54 L200 4" stroke={c.accent} strokeWidth={7} strokeLinecap="round" filter={c.glow} opacity={0.75} />
    <path d="M162 54 L200 4" stroke={c.light} strokeWidth={2} strokeLinecap="round" />
    <path d="M154 50 L170 60" {...gold(c, 2.6)} />
    {[0, 1, 2].map((i) => (
      <path key={i} d={`M${176 + i * 8} ${40 - i * 12} q6 -8 2 -14 q-2 6 -8 8 z`} fill={c.primary} filter={c.glow} />
    ))}
    <Rings c={c} x={124} y={140} n={2} r={50} />
  </g>
);

// Tideglass

const tender: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={110} r={40} />
    <ellipse cx={120} cy={132} rx={44} ry={10} fill={c.shade} {...rim(c, 1)} />
    <ellipse cx={120} cy={130} rx={36} ry={6} fill={c.primary} opacity={0.8} />
    <ellipse cx={120} cy={130} rx={20} ry={3} fill={c.hot} filter={c.glow} opacity={0.7} />
    <path d="M82 130 L86 98 M158 130 L154 98 M80 98 L160 98" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
    <Robed c={c} x={84} y={126} s={1.15}>
      <path d="M6 -36 Q14 -40 22 -44" stroke={c.shade} strokeWidth={3.5} strokeLinecap="round" />
    </Robed>
    <Thread c={c} x1={108} y1={74} x2={168} y2={46} sag={-6} />
    <path d="M168 46 L176 30 M168 46 L182 44" stroke={c.accent} strokeWidth={1} strokeOpacity={0.7} />
    <path d={starPath(176, 34, 7, 2.4, 6)} fill={c.light} filter={c.glow} />
    <path d="M110 98 Q120 92 130 98" fill="none" stroke={c.light} strokeWidth={0.8} strokeOpacity={0.6} />
  </g>
);

const oracle: MotifRenderer = (c) => (
  <g>
    <EclipseDisc c={c} x={120} y={36} r={15} />
    <path d="M30 128 Q120 108 210 128 L210 160 L30 160 Z" fill={c.primary} opacity={0.45} filter={c.soft} />
    <Rings c={c} x={120} y={128} n={3} r={34} />
    <Shadow x={120} w={28} />
    <Robed c={c} x={120} y={140} s={1.4}>
      <path d="M-8 -38 Q-18 -46 -22 -60 M8 -38 Q18 -46 22 -60" fill="none" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
      <path d="M-3 -50 L3 -50" stroke={c.accent} strokeWidth={1.4} filter={c.glow} />
    </Robed>
    {[
      [88, 50],
      [152, 50],
    ].map(([x, y], i) => (
      <g key={i}>
        <circle cx={x} cy={y} r={7} fill={c.focal} />
        <path d={polygonPath(x, y, 5, 6)} fill={c.light} filter={c.glow} opacity={0.85} />
      </g>
    ))}
  </g>
);

const moon: MotifRenderer = (c) => (
  <g>
    <EclipseDisc c={c} x={120} y={58} r={36} />
    <path d={raysPath(120, 58, 44, 70, 24)} stroke={c.accent} strokeWidth={0.8} strokeOpacity={0.4} />
    <path d="M120 70 Q92 98 84 150 L156 150 Q148 98 120 70 Z" fill={c.body} {...rim(c, 1)} />
    <path d="M88 150 Q100 120 96 104 Q108 118 112 146 M152 150 Q140 120 144 104 Q132 118 128 146" fill={c.primary} opacity={0.7} filter={c.soft} />
    <path d="M104 86 Q80 80 64 92 M136 86 Q160 80 176 92" fill="none" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
    <circle cx={120} cy={80} r={9} fill={c.shade} {...rim(c, 0.9)} />
    <path d="M111 74 Q120 62 129 74" fill="none" stroke={c.light} strokeWidth={1.4} filter={c.glow} />
    <Eyes c={c} x={120} y={81} gap={6} r={1.3} />
    {[
      [60, 96],
      [180, 96],
      [44, 130],
      [196, 130],
    ].map(([x, y], i) => (
      <path key={i} d={starPath(x, y, 6, 1.6, 6)} fill="#e0f2fe" filter={c.glow} opacity={0.85} />
    ))}
  </g>
);

// Thornward

const keeper: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={84} r={48} />
    <Shadow x={150} w={26} />
    <Knight c={c} x={150} y={132} s={1.15} />
    <path d="M58 150 Q60 112 76 96 Q88 84 100 92 Q110 104 102 150 Z" fill={c.body} {...rim(c, 1)} />
    <path d="M70 100 Q58 80 64 62 Q72 78 80 88 M94 94 Q104 72 98 56 Q90 74 86 88" fill={c.primary} {...rim(c, 0.8)} />
    <Eyes c={c} x={84} y={108} gap={8} r={1.6} />
    <path d="M100 112 Q118 100 128 108 Q138 116 146 100" fill="none" stroke={c.shade} strokeWidth={4} strokeLinecap="round" />
    <path d="M100 112 Q118 100 128 108 Q138 116 146 100" fill="none" stroke={c.accent} strokeWidth={1} filter={c.glow} />
    {[112, 126, 140].map((x, i) => (
      <path key={i} d={`M${x} ${106 - (i % 2) * 2} l3 -5 l2 5`} fill="none" stroke={c.accent} strokeWidth={0.8} />
    ))}
    <path d="M64 120 L96 120 M66 132 L98 132" stroke={c.metal} strokeWidth={1} strokeOpacity={0.6} />
  </g>
);

const shepherd: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={96} r={50} />
    <path d="M30 140 Q120 112 210 140 L210 160 L30 160 Z" fill={c.primary} opacity={0.6} />
    {[56, 82, 166, 190].map((x, i) => (
      <ellipse key={i} cx={x} cy={136 - (i % 2) * 4} rx={12} ry={7} fill={c.body} {...rim(c, 0.8)} />
    ))}
    <Rings c={c} x={120} y={140} n={3} r={36} />
    <Shadow x={120} w={24} />
    <Robed c={c} x={120} y={140} s={1.3}>
      <path d="M10 -36 Q20 -40 22 -48" fill="none" stroke={c.shade} strokeWidth={3.5} strokeLinecap="round" />
    </Robed>
    <path d="M148 140 L146 66 Q146 54 156 56 Q164 60 158 68" fill="none" stroke={c.shade} strokeWidth={3} strokeLinecap="round" />
    <path d="M146 92 Q138 86 140 78 Q148 82 146 92 Z M147 108 Q156 102 156 94 Q148 98 147 108 Z" fill={c.accent} opacity={0.85} />
    <circle cx={158} cy={64} r={3} fill={c.light} filter={c.glow} />
  </g>
);

const rootbind: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={80} r={56} />
    <path d="M80 150 Q84 110 70 80 Q62 64 70 44" fill="none" stroke={c.shade} strokeWidth={9} strokeLinecap="round" />
    <path d="M160 150 Q156 110 170 80 Q178 64 170 44" fill="none" stroke={c.shade} strokeWidth={9} strokeLinecap="round" />
    <path d="M72 60 Q120 96 168 60 M74 84 Q120 116 166 84 M80 110 Q120 136 160 110" fill="none" stroke={c.primary} strokeWidth={4} strokeLinecap="round" />
    <path d="M72 60 Q120 96 168 60 M74 84 Q120 116 166 84 M80 110 Q120 136 160 110" fill="none" stroke={c.accent} strokeWidth={1} filter={c.glow} />
    <path d="M70 44 Q58 36 60 26 Q70 32 70 44 Z M170 44 Q182 36 180 26 Q170 32 170 44 Z" fill={c.accent} />
    <circle cx={120} cy={92} r={9} fill={c.focal} />
    <path d={starPath(120, 92, 8, 3, 4)} fill={c.light} filter={c.glow} />
  </g>
);

const bastion: MotifRenderer = (c) => (
  <g>
    <EclipseDisc c={c} x={186} y={30} r={11} o={0.9} />
    <path d="M40 62 Q60 18 112 20 Q150 16 176 50 Q160 58 140 52 Q122 62 100 54 Q72 66 40 62 Z" fill={c.primary} {...rim(c, 1)} />
    <path d="M90 150 Q96 110 92 78 L104 56 L124 56 L132 78 Q128 110 140 150 Z" fill={c.shade} {...rim(c, 1.1)} />
    <path d="M98 150 Q102 118 100 92 M130 150 Q124 118 126 92" fill="none" stroke={c.accent} strokeWidth={0.8} strokeOpacity={0.6} />
    <path d="M100 96 L124 96 L122 120 Q112 128 102 120 Z" fill={c.secondary} {...gold(c, 1)} />
    <Eyes c={c} x={112} y={84} gap={9} r={1.8} />
    <Knight c={c} x={176} y={142} s={0.95} />
    <Thread c={c} x1={134} y1={106} x2={168} y2={104} sag={10} />
    <Rings c={c} x={112} y={150} n={2} r={58} />
  </g>
);

// Gildspire

const squire: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={110} y={92} r={44} />
    <Shadow x={160} w={30} />
    <Knight c={c} x={160} y={136} s={1.25}>
      <path d="M12 -38 L20 -60" {...gold(c, 1.6)} />
    </Knight>
    <Shadow x={92} w={20} />
    <g transform="translate(92 140) scale(1.05)">
      <path d="M-9 0 L-7 -16 M9 0 L7 -16" stroke={c.shade} strokeWidth={5} strokeLinecap="round" />
      <path d="M-10 -14 Q-12 -32 0 -36 Q12 -32 10 -14 Q0 -10 -10 -14 Z" fill={c.body} {...rim(c, 0.8)} />
      <circle cx={0} cy={-42} r={6} fill={c.shade} {...gold(c, 0.8)} />
    </g>
    <path d="M100 74 Q114 56 128 74 L126 104 Q114 114 102 104 Z" fill={c.metal} stroke={c.shade} strokeWidth={0.8} filter={c.glow} />
    <path d={starPath(114, 88, 7, 2.6, 4)} fill={c.primary} />
    <circle cx={114} cy={88} r={24} fill="none" stroke={c.light} strokeWidth={1.2} strokeDasharray="3 3" />
    <Thread c={c} x1={126} y1={100} x2={152} y2={100} sag={6} />
  </g>
);

const vigil: MotifRenderer = (c) => (
  <g>
    <EclipseDisc c={c} x={60} y={36} r={12} />
    <path d="M140 150 L140 52 Q140 30 162 30 Q184 30 184 52 L184 150 Z" fill={c.shade} {...gold(c, 1.2)} />
    <path d="M150 74 Q150 56 162 56 Q174 56 174 74 L174 96 L150 96 Z" fill={c.focal} />
    <path d="M154 96 L154 78 Q154 66 162 66 Q170 66 170 78 L170 96 Z" fill={c.hot} filter={c.glow} opacity={0.85} />
    <path d="M162 30 L162 18 M156 22 L168 22" {...gold(c, 1.6)} />
    <Shadow x={102} w={28} />
    <Knight c={c} x={102} y={140} s={1.3}>
      <path d="M-22 -40 L-2 -40 L-2 -16 Q-12 -6 -22 -16 Z" fill={c.secondary} stroke={c.metal} strokeWidth={1} />
      <circle cx={-12} cy={-28} r={3} fill={c.primary} />
    </Knight>
    <Rings c={c} x={162} y={150} n={2} r={30} />
  </g>
);

const sunless: MotifRenderer = (c) => (
  <g>
    <EclipseDisc c={c} x={120} y={50} r={30} />
    {[0, 1, 2, 3, 4].map((i) => (
      <ellipse key={i} cx={120} cy={140 - i * 6} rx={22} ry={5.5} fill={c.metal} stroke={c.shade} strokeWidth={0.8} />
    ))}
    {[
      [70, 128],
      [170, 128],
    ].map(([x, y], i) => (
      <g key={i}>
        <rect x={x - 5} y={y - 14} width={10} height={22} rx={1.5} fill={c.secondary} stroke={c.metal} strokeWidth={0.8} />
        <path d={`M${x} ${y - 14} q-4 -8 0 -14 q4 6 0 14 z`} fill={c.hot} filter={c.glow} />
      </g>
    ))}
    <path d="M120 82 L120 108" stroke={c.light} strokeWidth={1} strokeDasharray="2 3" strokeOpacity={0.8} />
    <Spark c={c} x={120} y={112} r={6} />
  </g>
);

const lastBell: MotifRenderer = (c) => (
  <g>
    <EclipseDisc c={c} x={120} y={44} r={24} o={0.85} />
    <path d="M70 26 L170 26" {...gold(c, 4)} />
    <path d="M120 26 L120 46" {...gold(c, 3)} />
    <path d="M120 46 Q88 50 86 96 Q84 118 72 128 L168 128 Q156 118 154 96 Q152 50 120 46 Z" fill={c.metal} stroke={c.shade} strokeWidth={1.2} filter={c.glow} />
    <path d="M94 80 Q120 72 146 80 M90 104 Q120 96 150 104" fill="none" stroke={c.shade} strokeWidth={1} strokeOpacity={0.6} />
    <path d="M72 128 L168 128" stroke={c.shade} strokeWidth={2} />
    <circle cx={120} cy={136} r={7} fill={c.shade} {...gold(c, 1)} />
    <circle cx={120} cy={136} r={3} fill={c.hot} filter={c.glow} />
    <Rings c={c} x={120} y={128} n={3} r={58} />
    <Wing c={c} x={78} y={92} s={0.9} />
    <Wing c={c} x={162} y={92} s={0.9} flip />
  </g>
);

// Unbound

const tetherling: MotifRenderer = (c) => (
  <g>
    <EclipseDisc c={c} x={176} y={34} r={12} />
    <Aura c={c} x={92} y={92} r={34} />
    <path d="M92 70 Q74 76 76 96 Q78 116 92 120 Q84 108 88 96 Q90 86 98 82 Q104 90 100 104 Q110 92 106 80 Q102 70 92 70 Z" fill={c.shade} {...rim(c, 1)} />
    <Eyes c={c} x={92} y={92} gap={6} r={1.6} />
    <Thread c={c} x1={104} y1={96} x2={160} y2={110} sag={-14} />
    <Shadow x={168} w={24} />
    <Knight c={c} x={168} y={140} s={1} />
    {[60, 124, 70].map((x, i) => (
      <Spark key={i} c={c} x={x} y={50 + i * 34} r={4} />
    ))}
  </g>
);

const orrery: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={78} r={56} />
    <EclipseDisc c={c} x={120} y={78} r={13} />
    {[
      [32, 10, -12, 0],
      [48, 16, 18, 1],
      [64, 22, -6, 2],
    ].map(([rx, ry, rot, i]) => (
      <g key={i} transform={`rotate(${rot} 120 78)`}>
        <ellipse cx={120} cy={78} rx={rx} ry={ry} fill="none" {...gold(c, 1.2)} />
        <circle cx={120 + rx! * (i === 1 ? -1 : 1)} cy={78} r={4 - i! * 0.6} fill={c.light} filter={c.glow} />
      </g>
    ))}
    <path d="M120 100 L120 136 M102 140 L138 140 L132 132 L108 132 Z" fill={c.shade} {...gold(c, 1.2)} />
    <path d={gearPath(120, 136, 9, 8, 2.5)} fill={c.shade} {...gold(c, 0.7)} />
  </g>
);

const unthread: MotifRenderer = (c) => (
  <g>
    <Aura c={c} x={120} y={80} r={56} />
    <path d="M30 70 Q70 88 106 80" fill="none" stroke="#e5e7eb" strokeWidth={1.2} strokeDasharray="3 2" />
    <path d="M210 92 Q170 74 134 82" fill="none" stroke="#e5e7eb" strokeWidth={1.2} strokeDasharray="3 2" />
    <path d="M106 80 Q110 72 104 64 M134 82 Q130 92 138 98" fill="none" stroke={c.accent} strokeWidth={1.2} filter={c.glow} />
    <g transform="rotate(-38 120 82)">
      <path d="M86 82 L148 78 L154 82 L148 86 Z" fill={c.metal} stroke={c.shade} strokeWidth={0.8} filter={c.glow} />
      <path d="M78 82 L90 82" stroke={c.shade} strokeWidth={5} strokeLinecap="round" />
    </g>
    <path d={raysPath(120, 82, 8, 22, 10)} stroke={c.light} strokeWidth={1} strokeLinecap="round" strokeOpacity={0.8} />
    <Core c={c} x={120} y={82} r={4} />
    <Spark c={c} x={168} y={40} r={6} />
  </g>
);

// ---------------------------------------------------------------- registry

export const MOTIFS: Readonly<Record<string, MotifRenderer>> = {
  // Pyrebound
  imp,
  sling,
  runner,
  crucible,
  bolt,
  duelist,
  zealot,
  brand,
  berserker,
  volley,
  'tithe-lord': titheLord,
  queen,
  // Tideglass
  skimmer,
  'frost-coil': frostCoil,
  seer,
  lance,
  undertow,
  archer,
  whirlpool,
  mirror,
  siren,
  'frost-warden': frostWarden,
  chronarch,
  'mirror-queen': mirrorQueen,
  // Thornward
  sentry,
  grunt,
  mender,
  bark,
  bulwark,
  sap,
  druid,
  golem,
  oath,
  matron,
  colossus,
  'heart-tree': heartTree,
  // Gildspire
  acolyte,
  herald,
  halo,
  gleam,
  lancer,
  chorister,
  coins,
  paladin,
  banner,
  decree,
  seraph,
  sovereign,
  // Unbound
  wisp,
  hound,
  lampwright,
  lantern,
  sentinel,
  'prism-burst': prismBurst,
  key,
  hourglass,
  'shard-golem': shardGolem,
  'rift-colossus': riftColossus,
  gnomon,
  'last-prism': lastPrism,
  // Expansion: Embers of the Long Eclipse
  raider,
  thrall,
  ashfall,
  champion,
  tender,
  oracle,
  moon,
  keeper,
  shepherd,
  rootbind,
  bastion,
  squire,
  vigil,
  sunless,
  'last-bell': lastBell,
  tetherling,
  orrery,
  unthread,
};

export const MOTIF_KEYS: readonly string[] = Object.keys(MOTIFS);

export function hasMotif(motif: string): boolean {
  return Object.prototype.hasOwnProperty.call(MOTIFS, motif);
}
