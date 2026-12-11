// Cinderloom — layered procedural card illustration.
// Layers: (1) Order sky & environment, (2) Sundial phase halo, (3) motif
// focal illustration, (4) particles, vignette and mythic filigree.
// Sunstone Agora: bright sunlit Pompeian frescoes on warm lime-plaster skies.
import { useState, type ReactElement } from 'react';
import type { CardDef, DialPhase, Order } from '../engine';
import { getCardArtAsset } from './assetManifest';
import { MOTIFS, type MotifCtx, type MotifRenderer } from './motifs';
import { ORDER_SCENE, type SceneTheme } from './palette';
import { arcPath, hashString, polygonPath, raysPath, seededRandom, starPath, url, useScopedIds } from './svgUtils';

export interface CardArtSvgProps {
  card: CardDef;
  className?: string;
}

/** Signature motif per Order, only used if a future card ships an unknown motif. */
const ORDER_SIGNATURE: Readonly<Record<Order, string>> = {
  pyrebound: 'crucible',
  tideglass: 'mirror',
  thornward: 'heart-tree',
  gildspire: 'gleam',
  unbound: 'prism-burst',
};

export function resolveMotif(card: CardDef): MotifRenderer {
  return MOTIFS[card.artSpec.motif] ?? MOTIFS[ORDER_SIGNATURE[card.order]];
}

interface LayerIds {
  sky: string;
  horizon: string;
  water: string;
  glow: string;
  soft: string;
}

// ---------------------------------------------------------------- environments

function Stars({ seed, n, color, maxY = 90 }: { seed: number; n: number; color: string; maxY?: number }) {
  const rnd = seededRandom(seed);
  return (
    <g fill={color}>
      {Array.from({ length: n }, (_, i) => (
        <circle key={i} cx={(rnd() * 240).toFixed(1)} cy={(rnd() * maxY).toFixed(1)} r={(0.3 + rnd() * 0.8).toFixed(2)} opacity={(0.35 + rnd() * 0.6).toFixed(2)} />
      ))}
    </g>
  );
}

function PyreEnv({ t, ids }: { t: SceneTheme; ids: LayerIds }) {
  return (
    <g>
      <ellipse cx={120} cy={116} rx={150} ry={44} fill={url(ids.horizon)} />
      <path d="M0 116 L30 102 L56 110 L100 72 L110 66 L122 66 L132 72 L170 106 L200 96 L240 110 L240 160 L0 160 Z" fill={t.far} stroke={t.shade} strokeWidth={0.8} strokeOpacity={0.5} strokeLinejoin="round" />
      <ellipse cx={116} cy={67} rx={9} ry={2.4} fill={t.horizon} opacity={0.55} filter={url(ids.soft)} />
      <path d="M114 68 Q110 84 104 92 M120 68 Q124 86 132 96" fill="none" stroke={t.horizon} strokeWidth={1.2} strokeOpacity={0.6} filter={url(ids.glow)} />
      <path d="M0 160 L0 120 L8 116 L8 160 Z M12 160 L12 108 L20 104 L20 160 Z M22 160 L22 124 L30 122 L30 160 Z M212 160 L212 112 L220 108 L220 160 Z M222 160 L222 100 L230 98 L230 160 Z M232 160 L232 118 L240 116 L240 160 Z" fill={t.shade} stroke={t.shade} strokeWidth={0.6} strokeOpacity={0.6} />
      <path d="M0 146 Q60 136 120 142 Q180 148 240 138 L240 160 L0 160 Z" fill={t.ground} />
      <path d="M40 146 Q70 142 96 146 M150 146 Q176 142 204 144" fill="none" stroke={t.horizon} strokeWidth={0.8} strokeOpacity={0.45} />
    </g>
  );
}

function TideEnv({ t, ids, seed }: { t: SceneTheme; ids: LayerIds; seed: number }) {
  return (
    <g>
      <Stars seed={seed} n={26} color={t.light} maxY={80} />
      <circle cx={194} cy={30} r={26} fill={t.horizon} opacity={0.12} filter={url(ids.soft)} />
      <circle cx={194} cy={30} r={12} fill={t.light} opacity={0.9} filter={url(ids.glow)} />
      <circle cx={199} cy={27} r={10.5} fill={t.skyTop} opacity={0.5} />
      <path d="M0 108 L18 92 L30 98 L52 80 L66 94 L80 88 L96 100 L120 96 L140 84 L156 96 L176 86 L196 98 L220 82 L240 94 L240 110 L0 110 Z" fill={t.far} stroke={t.shade} strokeWidth={0.7} strokeOpacity={0.45} strokeLinejoin="round" />
      <path d="M18 92 L30 98 L52 80 L66 94 M140 84 L156 96 L176 86 M220 82 L240 94" fill="none" stroke={t.horizon} strokeWidth={0.8} strokeOpacity={0.6} />
      <rect x={0} y={108} width={240} height={52} fill={url(ids.water)} />
      {[114, 122, 132, 144, 156].map((y, i) => (
        <ellipse key={i} cx={120 + ((i * 37) % 30) - 15} cy={y} rx={60 + i * 18} ry={1.4 + i * 0.6} fill="none" stroke={t.horizon} strokeWidth={0.6} strokeOpacity={0.22} />
      ))}
      <path d="M194 112 L194 158" stroke={t.light} strokeWidth={4} strokeDasharray="6 5" strokeOpacity={0.28} filter={url(ids.soft)} />
    </g>
  );
}

function ThornEnv({ t, ids }: { t: SceneTheme; ids: LayerIds }) {
  return (
    <g>
      <ellipse cx={120} cy={110} rx={160} ry={30} fill={url(ids.horizon)} />
      {[16, 58, 186, 226].map((x, i) => (
        <g key={i} fill={t.far} stroke={t.shade} strokeWidth={0.7} strokeOpacity={0.45}>
          <path d={`M${x - 5} 160 L${x - 3} 40 L${x + 3} 40 L${x + 5} 160 Z`} />
          <ellipse cx={x} cy={40} rx={24} ry={18} />
          <ellipse cx={x + 12} cy={56} rx={16} ry={12} />
        </g>
      ))}
      <ellipse cx={60} cy={104} rx={90} ry={7} fill={t.light} opacity={0.08} filter={url(ids.soft)} />
      <ellipse cx={190} cy={118} rx={80} ry={6} fill={t.light} opacity={0.08} filter={url(ids.soft)} />
      <g fill={t.shade} stroke={t.shade} strokeWidth={0.6} strokeOpacity={0.5}>
        <ellipse cx={28} cy={138} rx={12} ry={6} />
        <ellipse cx={28} cy={129} rx={9} ry={5} />
        <ellipse cx={29} cy={121} rx={6} ry={4} />
        <ellipse cx={212} cy={140} rx={10} ry={5} />
        <ellipse cx={212} cy={132} rx={7} ry={4} />
      </g>
      <circle cx={29} cy={121} r={1.4} fill={t.particle} filter={url(ids.glow)} />
      <path d="M0 0 L240 0 L240 14 Q220 24 204 14 Q186 26 168 12 Q150 22 132 10 Q112 20 96 10 Q76 24 58 12 Q40 24 22 12 Q10 20 0 14 Z" fill={t.shade} stroke={t.shade} strokeWidth={0.6} strokeOpacity={0.5} />
      <path d="M0 146 Q60 138 120 144 Q180 150 240 140 L240 160 L0 160 Z" fill={t.ground} />
    </g>
  );
}

function GildEnv({ t, ids }: { t: SceneTheme; ids: LayerIds }) {
  return (
    <g>
      <g fill={t.light} opacity={0.1}>
        <path d="M120 -10 L60 160 L84 160 Z" />
        <path d="M120 -10 L130 160 L160 160 Z" />
        <path d="M120 -10 L190 160 L226 160 Z" />
        <path d="M120 -10 L0 120 L0 150 Z" />
      </g>
      <ellipse cx={120} cy={118} rx={150} ry={36} fill={url(ids.horizon)} />
      <path d="M0 160 L0 104 L10 104 L16 70 L22 104 L34 104 L34 92 L46 92 L46 112 L60 112 L66 84 L72 112 L80 112 L80 160 Z M240 160 L240 100 L230 100 L224 62 L218 100 L206 100 L206 90 L194 90 L194 110 L180 110 L174 80 L168 110 L160 110 L160 160 Z" fill={t.far} stroke={t.shade} strokeWidth={0.7} strokeOpacity={0.45} strokeLinejoin="round" />
      {[18, 66, 222, 174].map((x, i) => (
        <path key={i} d={`M${x - 3} ${118 - (i % 2) * 4} L${x - 3} ${112 - (i % 2) * 4} Q${x} ${106 - (i % 2) * 4} ${x + 3} ${112 - (i % 2) * 4} L${x + 3} ${118 - (i % 2) * 4} Z`} fill={t.horizon} opacity={0.7} />
      ))}
      <path d={arcPath(120, 160, 70, 180, 360)} fill="none" stroke={t.horizon} strokeWidth={1} strokeOpacity={0.25} />
      <path d={arcPath(120, 160, 82, 180, 360)} fill="none" stroke={t.horizon} strokeWidth={0.6} strokeOpacity={0.18} />
      <path d="M0 146 Q60 140 120 144 Q180 148 240 140 L240 160 L0 160 Z" fill={t.ground} />
    </g>
  );
}

function UnbEnv({ t, ids, seed }: { t: SceneTheme; ids: LayerIds; seed: number }) {
  return (
    <g>
      <ellipse cx={70} cy={50} rx={80} ry={30} fill={t.far} opacity={0.8} filter={url(ids.soft)} />
      <ellipse cx={190} cy={110} rx={70} ry={26} fill={t.far} opacity={0.7} filter={url(ids.soft)} />
      <Stars seed={seed} n={44} color={t.light} maxY={150} />
      <path d="M-4 150 L40 120 L60 128 L110 80 L130 86 L182 34 L200 40 L244 6" fill="none" stroke={t.horizon} strokeWidth={6} strokeOpacity={0.25} filter={url(ids.soft)} />
      <path d="M-4 150 L40 120 L60 128 L110 80 L130 86 L182 34 L200 40 L244 6" fill="none" stroke={t.light} strokeWidth={0.8} strokeOpacity={0.6} />
      <g fill="none" stroke={t.horizon} strokeWidth={0.6} strokeOpacity={0.22}>
        <path d={polygonPath(40, 40, 22, 3)} />
        <path d={polygonPath(204, 124, 26, 6, 0)} />
        <path d={polygonPath(204, 124, 14, 6, 30)} />
        <path d="M20 150 L60 100 L100 150" />
      </g>
      <path d="M0 150 Q60 144 120 148 Q180 152 240 146 L240 160 L0 160 Z" fill={t.ground} opacity={0.9} />
    </g>
  );
}

// ---------------------------------------------------------------- phase halo

function PhaseHalo({ phase, ids }: { phase: DialPhase; ids: LayerIds }) {
  if (phase === 'dawn') {
    return (
      <g opacity={0.75}>
        <path d={arcPath(120, 148, 74, 180, 360)} fill="none" stroke="#D97848" strokeWidth={2.2} strokeOpacity={0.55} filter={url(ids.glow)} />
        <path d={arcPath(120, 148, 64, 196, 344)} fill="none" stroke="#F0D49A" strokeWidth={0.8} strokeOpacity={0.6} strokeDasharray="2 4" />
        <path d={raysPath(120, 148, 80, 92, 9, 200, 140)} stroke="#E8A85A" strokeWidth={1} strokeOpacity={0.5} strokeLinecap="round" />
      </g>
    );
  }
  if (phase === 'zenith') {
    return (
      <g opacity={0.7}>
        <circle cx={120} cy={78} r={64} fill="none" stroke="#C2913A" strokeWidth={1.6} strokeOpacity={0.45} filter={url(ids.glow)} />
        <circle cx={120} cy={78} r={58} fill="none" stroke="#FFF3C4" strokeWidth={0.5} strokeOpacity={0.5} strokeDasharray="1 3" />
        <path d={raysPath(120, 78, 68, 76, 24)} stroke="#F0D49A" strokeWidth={1} strokeOpacity={0.5} strokeLinecap="round" />
        <circle cx={120} cy={14} r={5} fill="#FFF3C4" filter={url(ids.glow)} />
      </g>
    );
  }
  return (
    <g opacity={0.85}>
      <circle cx={120} cy={78} r={62} fill="none" stroke="#8E5A7A" strokeWidth={1} strokeOpacity={0.35} strokeDasharray="6 3" />
      <circle cx={198} cy={28} r={15} fill="none" stroke="#C99BB8" strokeWidth={2.4} strokeOpacity={0.8} filter={url(ids.glow)} />
      <circle cx={198} cy={28} r={13} fill="#623953" />
      <path d={raysPath(198, 28, 16, 22, 12, 8)} stroke="#C99BB8" strokeWidth={0.8} strokeOpacity={0.6} />
    </g>
  );
}

// ---------------------------------------------------------------- particles & frame

function Particles({ order, seed, color, ids }: { order: Order; seed: number; color: string; ids: LayerIds }) {
  const rnd = seededRandom(seed ^ 0x9e3779b9);
  const items: ReactElement[] = [];
  for (let i = 0; i < 14; i++) {
    const x = +(8 + rnd() * 224).toFixed(1);
    const y = +(8 + rnd() * 140).toFixed(1);
    const s = 0.6 + rnd() * 1.4;
    const o = +(0.35 + rnd() * 0.55).toFixed(2);
    let el: ReactElement;
    switch (order) {
      case 'pyrebound':
        el = <ellipse key={i} cx={x} cy={y} rx={s * 0.7} ry={s * 1.4} transform={`rotate(${(rnd() * 40 - 20).toFixed(0)} ${x} ${y})`} fill={color} opacity={o} />;
        break;
      case 'tideglass':
        el = <path key={i} d={polygonPath(x, y, s * 1.6, 4, (rnd() * 90) | 0)} fill={color} opacity={o} />;
        break;
      case 'thornward':
        el = <circle key={i} cx={x} cy={y} r={s} fill={color} opacity={o * 0.8} />;
        break;
      case 'gildspire':
        el = <path key={i} d={starPath(x, y, s * 2, s * 0.5, 4)} fill={color} opacity={o} />;
        break;
      default:
        el = <path key={i} d={starPath(x, y, s * 2.2, s * 0.35, 4, -45)} fill={color} opacity={o} />;
    }
    items.push(el);
  }
  return <g filter={url(ids.glow)}>{items}</g>;
}

const CORNER = 'M3 34 Q3 3 34 3 M9 26 Q9 9 26 9 M3 16 Q13 15 15 3 M18 18 m-3 0 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0 M34 3 Q40 6 44 3 M3 34 Q6 40 3 44';

function MythicFiligree({ metal, light }: { metal: string; light: string }) {
  const corners = ['', 'translate(240 0) scale(-1 1)', 'translate(0 160) scale(1 -1)', 'translate(240 160) scale(-1 -1)'];
  return (
    <g>
      <rect x={2.5} y={2.5} width={235} height={155} rx={4} fill="none" stroke={metal} strokeWidth={1} strokeOpacity={0.9} />
      <rect x={6} y={6} width={228} height={148} rx={3} fill="none" stroke={metal} strokeWidth={0.4} strokeOpacity={0.7} />
      {corners.map((tr, i) => (
        <g key={i} transform={tr || undefined}>
          <path d={CORNER} fill="none" stroke={metal} strokeWidth={1.3} strokeLinecap="round" />
          <path d={polygonPath(18, 18, 2.2, 4)} fill={light} />
        </g>
      ))}
      <path d="M112 3 L120 9 L128 3" fill="none" stroke={metal} strokeWidth={1.2} />
      <path d={polygonPath(120, 6, 2.4, 4)} fill={light} />
      <path d="M112 157 L120 151 L128 157" fill="none" stroke={metal} strokeWidth={1.2} />
    </g>
  );
}

// ---------------------------------------------------------------- component

export function CardArtSvg({ card, className }: CardArtSvgProps): ReactElement {
  const [imgFailed, setImgFailed] = useState(false);
  const rasterUrl = getCardArtAsset(card.id);
  // Hooks must run unconditionally (useScopedIds calls useId) so the hook
  // order stays stable when an image fails and we fall back to the SVG.
  const id = useScopedIds('cl-art');

  if (rasterUrl && !imgFailed) {
    const isMythic = card.rarity === 'mythic';
    return (
      <div className={`relative overflow-hidden ${className ?? ''}`}>
        <img src={rasterUrl} alt={card.name} className="h-full w-full object-cover" onError={() => setImgFailed(true)} />
        {/* Subtle sunlit lime-plaster edge vignette */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(120% 120% at 50% 45%, transparent 60%, rgba(90,58,34,0.16) 100%)' }}
        />
        {isMythic && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 240 160" preserveAspectRatio="none" aria-hidden="true">
            <rect x={2.5} y={2.5} width={235} height={155} rx={4} fill="none" stroke="#B88A44" strokeWidth={1} strokeOpacity={0.85} />
            <rect x={6} y={6} width={228} height={148} rx={3} fill="none" stroke="#B88A44" strokeWidth={0.4} strokeOpacity={0.6} />
          </svg>
        )}
      </div>
    );
  }

  const t = ORDER_SCENE[card.order];
  const { primaryColor: primary, secondaryColor: secondary, accentColor: accent } = card.artSpec;
  const seed = hashString(card.id);

  const ids = {
    sky: id('sky'),
    horizon: id('horizon'),
    water: id('water'),
    glow: id('glow'),
    soft: id('soft'),
    focal: id('focal'),
    hot: id('hot'),
    metal: id('metal'),
    body: id('body'),
    vignette: id('vignette'),
    clip: id('clip'),
  };

  const ctx: MotifCtx = {
    primary,
    secondary,
    accent,
    shade: t.shade,
    light: t.light,
    glow: url(ids.glow),
    soft: url(ids.soft),
    focal: url(ids.focal),
    hot: url(ids.hot),
    metal: url(ids.metal),
    body: url(ids.body),
  };

  const Motif = resolveMotif(card);
  const env =
    card.order === 'pyrebound' ? (
      <PyreEnv t={t} ids={ids} />
    ) : card.order === 'tideglass' ? (
      <TideEnv t={t} ids={ids} seed={seed} />
    ) : card.order === 'thornward' ? (
      <ThornEnv t={t} ids={ids} />
    ) : card.order === 'gildspire' ? (
      <GildEnv t={t} ids={ids} />
    ) : (
      <UnbEnv t={t} ids={ids} seed={seed} />
    );

  const region = { x: -400, y: -400, width: 1100, height: 960, filterUnits: 'userSpaceOnUse' as const };

  return (
    <svg
      viewBox="0 0 240 160"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      role="img"
      aria-label={`${card.name} artwork`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={ids.sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={t.skyTop} />
          <stop offset="0.62" stopColor={t.skyMid} />
          <stop offset="1" stopColor={t.ground} />
        </linearGradient>
        <radialGradient id={ids.horizon} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor={t.horizon} stopOpacity={0.55} />
          <stop offset="1" stopColor={t.horizon} stopOpacity={0} />
        </radialGradient>
        <linearGradient id={ids.water} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={t.skyMid} />
          <stop offset="1" stopColor={t.skyTop} />
        </linearGradient>
        <radialGradient id={ids.focal} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor={accent} stopOpacity={0.55} />
          <stop offset="0.45" stopColor={primary} stopOpacity={0.25} />
          <stop offset="1" stopColor={primary} stopOpacity={0} />
        </radialGradient>
        <radialGradient id={ids.hot} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor={t.light} />
          <stop offset="0.5" stopColor={accent} />
          <stop offset="1" stopColor={primary} stopOpacity={0.6} />
        </radialGradient>
        <linearGradient id={ids.metal} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff7d6" />
          <stop offset="0.35" stopColor="#f5c542" />
          <stop offset="0.7" stopColor="#a16207" />
          <stop offset="1" stopColor="#fde68a" />
        </linearGradient>
        <linearGradient id={ids.body} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={primary} />
          <stop offset="1" stopColor={t.shade} />
        </linearGradient>
        <radialGradient id={ids.vignette} cx="0.5" cy="0.48" r="0.72">
          <stop offset="0.55" stopColor="#5A3A22" stopOpacity={0} />
          <stop offset="1" stopColor="#5A3A22" stopOpacity={0.28} />
        </radialGradient>
        <filter id={ids.glow} {...region} colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation={2.2} result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id={ids.soft} {...region}>
          <feGaussianBlur stdDeviation={3} />
        </filter>
        <clipPath id={ids.clip}>
          <rect width={240} height={160} />
        </clipPath>
      </defs>

      <g clipPath={url(ids.clip)}>
        {/* 1. sky & Order environment */}
        <rect width={240} height={160} fill={url(ids.sky)} />
        {env}
        {/* 2. Sundial phase halo */}
        {card.phaseTag ? <PhaseHalo phase={card.phaseTag} ids={ids} /> : null}
        {/* 3. focal motif */}
        <g data-motif={card.artSpec.motif}>{Motif(ctx)}</g>
        {/* 4. particles, vignette, filigree */}
        <Particles order={card.order} seed={seed} color={t.particle} ids={ids} />
        <rect width={240} height={160} fill={url(ids.vignette)} />
        {card.rarity === 'rare' ? (
          <rect x={3} y={3} width={234} height={154} rx={3} fill="none" stroke={url(ids.metal)} strokeWidth={0.6} strokeOpacity={0.55} />
        ) : null}
        {card.rarity === 'mythic' ? <MythicFiligree metal={url(ids.metal)} light={t.light} /> : null}
      </g>
    </svg>
  );
}

export default CardArtSvg;