// Cinderloom — Shrine crests: Verdant Cairn, Crown Spire, Cinder Vault.
// `crest` = full-colour medallion for lane headers; `watermark` = single-tone
// (currentColor) silhouette for atmospheric lane backgrounds.
// Sunstone Agora: carved travertine relief pigments on sunlit marble.
import type { ReactElement } from 'react';
import { SHRINE_NAMES, type ShrineId } from '../engine';
import { raysPath, url, useScopedIds } from './svgUtils';

export interface ShrineCrestSvgProps {
  shrine: ShrineId;
  variant?: 'crest' | 'watermark';
  className?: string;
  title?: string;
}

export const SHRINE_COLORS: Readonly<Record<ShrineId, { primary: string; accent: string; deep: string }>> = {
  verdant: { primary: '#6B7A3A', accent: '#DCE7B8', deep: '#3E491E' },
  crown: { primary: '#C2913A', accent: '#F7E4B4', deep: '#7E5A26' },
  cinder: { primary: '#C0532E', accent: '#F5C7AD', deep: '#7C2F16' },
};

interface GlyphPaint {
  body: string;
  detail: string;
  accent: string;
  glow?: string;
}

function VerdantGlyph({ p }: { p: GlyphPaint }) {
  return (
    <g>
      <path d="M60 18 Q84 24 88 48 Q70 38 60 18 Z" fill={p.accent} filter={p.glow} />
      <path d="M60 18 Q36 24 32 48 Q50 38 60 18 Z" fill={p.accent} opacity={0.7} />
      <ellipse cx={60} cy={96} rx={30} ry={11} fill={p.body} />
      <ellipse cx={60} cy={78} rx={23} ry={9} fill={p.body} />
      <ellipse cx={60} cy={63} rx={16} ry={7} fill={p.body} />
      <ellipse cx={60} cy={51} rx={10} ry={5.5} fill={p.body} />
      <path d="M38 96 Q36 108 40 112 M48 80 Q44 92 46 98 M74 78 Q78 90 76 98 M82 94 Q86 104 82 110" fill="none" stroke={p.accent} strokeWidth={2} strokeLinecap="round" opacity={0.85} />
      <path d="M54 76 L60 70 L66 76 L60 82 Z" fill="none" stroke={p.detail} strokeWidth={1.6} />
    </g>
  );
}

function CrownGlyph({ p }: { p: GlyphPaint }) {
  return (
    <g>
      <ellipse cx={60} cy={30} rx={18} ry={5} fill="none" stroke={p.accent} strokeWidth={2.4} filter={p.glow} />
      <path d={raysPath(60, 30, 22, 30, 10, 190, 160)} stroke={p.accent} strokeWidth={1.4} strokeLinecap="round" opacity={0.8} />
      <path d="M60 34 L68 62 L66 110 L54 110 L52 62 Z" fill={p.body} />
      <path d="M40 110 L42 74 L48 60 L54 74 L54 110 Z M80 110 L78 74 L72 60 L66 74 L66 110 Z" fill={p.body} />
      <path d="M32 110 L88 110 L92 116 L28 116 Z" fill={p.body} />
      <path d="M57 72 Q60 66 63 72 L63 84 L57 84 Z M45 84 Q48 80 51 84 L51 94 L45 94 Z M69 84 Q72 80 75 84 L75 94 L69 94 Z" fill={p.accent} opacity={0.9} />
      <path d="M60 34 L60 108" stroke={p.detail} strokeWidth={0.8} opacity={0.6} />
    </g>
  );
}

function CinderGlyph({ p }: { p: GlyphPaint }) {
  return (
    <g>
      <path d="M22 110 L30 72 Q60 46 90 72 L98 110 Z" fill={p.body} />
      <path d="M44 110 L44 86 Q60 72 76 86 L76 110 Z" fill={p.detail} opacity={0.9} />
      <path d="M50 98 L70 98 L66 110 L54 110 Z" fill={p.body} />
      <path d="M60 94 Q50 82 58 70 Q58 80 64 82 Q70 86 60 94 Z" fill={p.accent} filter={p.glow} />
      <path d="M60 70 Q52 56 60 40 Q62 54 70 58 Q74 68 66 74 Q64 64 60 70 Z" fill={p.accent} opacity={0.85} filter={p.glow} />
      <path d="M30 72 L24 60 M90 72 L96 60 M40 64 L36 52 M80 64 L84 52" stroke={p.body} strokeWidth={3} strokeLinecap="round" />
      <path d="M28 88 L44 90 M92 88 L76 90" stroke={p.accent} strokeWidth={1.2} opacity={0.7} />
    </g>
  );
}

function Glyph({ shrine, p }: { shrine: ShrineId; p: GlyphPaint }) {
  if (shrine === 'verdant') return <VerdantGlyph p={p} />;
  if (shrine === 'crown') return <CrownGlyph p={p} />;
  return <CinderGlyph p={p} />;
}

export function ShrineCrestSvg({ shrine, variant = 'crest', className, title }: ShrineCrestSvgProps): ReactElement {
  const id = useScopedIds('cl-shrine');
  const label = title ?? SHRINE_NAMES[shrine];

  if (variant === 'watermark') {
    // Carved travertine stone relief: crisp single-tone silhouette that reads
    // cleanly on sunlit #F6F0E4 marble lane backgrounds.
    return (
      <svg viewBox="0 0 120 120" className={className} role="img" aria-label={label} xmlns="http://www.w3.org/2000/svg">
        <g opacity={0.92}>
          <Glyph shrine={shrine} p={{ body: 'currentColor', detail: 'currentColor', accent: 'currentColor' }} />
        </g>
      </svg>
    );
  }

  const col = SHRINE_COLORS[shrine];
  const ids = { bg: id('bg'), metal: id('metal'), glow: id('glow'), body: id('body') };
  return (
    <svg viewBox="0 0 120 120" className={className} role="img" aria-label={label} xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id={ids.bg} cx="0.5" cy="0.4" r="0.62">
          <stop offset="0" stopColor={col.primary} />
          <stop offset="1" stopColor={col.deep} />
        </radialGradient>
        <linearGradient id={ids.metal} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff7d6" />
          <stop offset="0.4" stopColor="#f5c542" />
          <stop offset="0.75" stopColor="#a16207" />
          <stop offset="1" stopColor="#fde68a" />
        </linearGradient>
        <linearGradient id={ids.body} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#735844" />
          <stop offset="1" stopColor="#3B2A1E" />
        </linearGradient>
        <filter id={ids.glow} x={-120} y={-120} width={360} height={360} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation={2} result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <path d="M60 4 L106 18 L106 62 Q104 96 60 116 Q16 96 14 62 L14 18 Z" fill={url(ids.bg)} stroke={url(ids.metal)} strokeWidth={3} />
      <path d="M60 11 L99 23 L99 62 Q97 91 60 108 Q23 91 21 62 L21 23 Z" fill="none" stroke={url(ids.metal)} strokeWidth={0.8} opacity={0.7} />
      <g transform="translate(12 8) scale(0.8)">
        <Glyph shrine={shrine} p={{ body: url(ids.body), detail: col.deep, accent: col.accent, glow: url(ids.glow) }} />
      </g>
    </svg>
  );
}

export default ShrineCrestSvg;