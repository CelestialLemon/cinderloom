// Cinderloom — geometric Order sigils.
import type { ReactElement } from 'react';
import type { Order } from '../engine';
import { ORDER_META } from './palette';
import { polygonPath, raysPath, starPath } from './svgUtils';

export { ORDER_META, type OrderMeta } from './palette';

export interface OrderEmblemSvgProps {
  order: Order;
  className?: string;
  title?: string;
  /** Render in `currentColor` only (for tinted UI chips). */
  mono?: boolean;
}

interface Ink {
  frame: string;
  main: string;
  accent: string;
  bg: string;
}

function Sigil({ order, ink }: { order: Order; ink: Ink }) {
  switch (order) {
    case 'pyrebound':
      return (
        <g>
          <path d={polygonPath(32, 32, 28, 6, -90)} fill={ink.bg} stroke={ink.frame} strokeWidth={2.4} strokeLinejoin="round" />
          <path d="M32 12 Q42 24 40 34 Q46 30 46 24 Q52 34 46 44 Q40 52 32 52 Q24 52 18 44 Q12 34 20 26 Q20 32 24 34 Q22 22 32 12 Z" fill={ink.main} />
          <path d="M32 30 Q38 38 36 44 Q34 48 32 48 Q28 48 28 44 Q28 38 32 30 Z" fill={ink.accent} />
        </g>
      );
    case 'tideglass':
      return (
        <g>
          <path d="M32 3 L61 32 L32 61 L3 32 Z" fill={ink.bg} stroke={ink.frame} strokeWidth={2.4} strokeLinejoin="round" />
          <path d="M38 14 Q26 16 25 27 Q26 37 38 39 Q30 42 23 37 Q16 30 20 21 Q26 13 38 14 Z" fill={ink.accent} />
          <path d="M14 42 Q20 38 26 42 T38 42 T50 42" fill="none" stroke={ink.main} strokeWidth={2.6} strokeLinecap="round" />
          <path d="M19 48 Q24 45 29 48 T39 48 T47 48" fill="none" stroke={ink.main} strokeWidth={2} strokeLinecap="round" />
        </g>
      );
    case 'thornward':
      return (
        <g>
          <circle cx={32} cy={32} r={28} fill={ink.bg} stroke={ink.frame} strokeWidth={2.4} />
          <path d="M32 10 Q48 22 44 38 Q40 50 32 54 Q24 50 20 38 Q16 22 32 10 Z" fill={ink.main} />
          <path d="M32 14 L32 52 M32 26 L40 20 M32 34 L41 28 M32 26 L24 20 M32 34 L23 28" stroke={ink.accent} strokeWidth={1.6} strokeLinecap="round" />
          <path d="M8 32 L4 28 M56 32 L60 28 M8 32 L4 36 M56 32 L60 36 M32 60 L28 63 M32 60 L36 63" stroke={ink.frame} strokeWidth={2} strokeLinecap="round" />
        </g>
      );
    case 'gildspire':
      return (
        <g>
          <circle cx={32} cy={32} r={28} fill={ink.bg} stroke={ink.frame} strokeWidth={2.4} />
          <path d={raysPath(32, 30, 14, 24, 12)} stroke={ink.accent} strokeWidth={2} strokeLinecap="round" />
          <path d="M32 8 L38 30 L37 54 L27 54 L26 30 Z" fill={ink.main} />
          <circle cx={32} cy={30} r={5} fill={ink.accent} />
          <path d="M22 54 L42 54" stroke={ink.frame} strokeWidth={2.4} strokeLinecap="round" />
        </g>
      );
    default:
      return (
        <g>
          <circle cx={32} cy={32} r={28} fill={ink.bg} stroke={ink.frame} strokeWidth={2.4} strokeDasharray="10 3" />
          <path d="M32 9 L54 47 L10 47 Z" fill="none" stroke={ink.main} strokeWidth={2.8} strokeLinejoin="round" />
          <path d="M22 36 Q32 26 42 36 Q32 46 22 36 Z" fill={ink.main} />
          <circle cx={32} cy={36} r={3.4} fill={ink.accent} />
          <path d={starPath(32, 18, 3.4, 1, 4)} fill={ink.accent} />
        </g>
      );
  }
}

export function OrderEmblemSvg({ order, className, title, mono = false }: OrderEmblemSvgProps): ReactElement {
  const meta = ORDER_META[order];
  const ink: Ink = mono
    ? { frame: 'currentColor', main: 'currentColor', accent: 'currentColor', bg: 'none' }
    : { frame: meta.accent, main: meta.primary, accent: meta.accent, bg: '#0b0a12' };
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label={title ?? meta.name} xmlns="http://www.w3.org/2000/svg">
      <Sigil order={order} ink={ink} />
    </svg>
  );
}

export default OrderEmblemSvg;
