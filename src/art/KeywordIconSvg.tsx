// Cinderloom — crisp 20×20 vector icons (currentColor) for keywords,
// Sundial phases, Radiance and Loom.
import type { ReactElement, ReactNode } from 'react';
import type { DialPhase, Keyword } from '../engine';
import { raysPath, starPath } from './svgUtils';

interface IconBaseProps {
  className?: string;
  title?: string;
  size?: number;
}

function Icon({ className, title, size, color, children }: IconBaseProps & { children: ReactNode; color?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label={title}
      fill="none"
      stroke={color ?? 'currentColor'}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
    >
      {children}
    </svg>
  );
}

export const KEYWORD_LABELS: Readonly<Record<Keyword, string>> = {
  swift: 'Swift',
  volley: 'Volley',
  armor: 'Armor',
  aegis: 'Aegis',
  quickblade: 'Quickblade',
  stalwart: 'Stalwart',
  tether: 'Tether',
  resonance: 'Resonance',
};

const KEYWORD_GLYPHS: Readonly<Record<Keyword, ReactElement>> = {
  swift: (
    <g>
      <path d="M4 5 L9 10 L4 15" />
      <path d="M10 5 L15 10 L10 15" />
      <path d="M1.5 8 L3 8 M1.5 12 L3 12" strokeWidth={1.2} />
    </g>
  ),
  volley: (
    <g>
      <path d="M5 2.5 Q12 10 5 17.5" />
      <path d="M5 2.5 L5 17.5" strokeWidth={0.8} />
      <path d="M3 10 L17.5 10" />
      <path d="M14.5 7.5 L17.5 10 L14.5 12.5" />
    </g>
  ),
  armor: (
    <g>
      <path d="M10 2 L16.5 4.5 L16 10.5 Q15 15.5 10 18 Q5 15.5 4 10.5 L3.5 4.5 Z" fill="currentColor" fillOpacity={0.25} />
      <path d="M6.5 8 L13.5 8 M7 11.5 L13 11.5" strokeWidth={1.2} />
    </g>
  ),
  aegis: (
    <g>
      <path d="M3 16 Q3 4 10 3.5 Q17 4 17 16 Z" fill="currentColor" fillOpacity={0.18} />
      <path d="M3 16 L17 16" />
      <path d={starPath(10, 10.5, 3.2, 1, 4)} fill="currentColor" stroke="none" />
    </g>
  ),
  quickblade: (
    <g>
      <path d="M4 16 L14.5 5.5 L16.5 3.5 L16 6 Z" fill="currentColor" fillOpacity={0.3} />
      <path d="M3 13 L7 17 M4.5 15.5 L2.5 17.5" />
      <path d="M12 15 L15.5 15 M14 17.5 L17 17.5" strokeWidth={1.2} />
    </g>
  ),
  stalwart: (
    <g>
      <path d="M5 17 L5 7 L4 7 L4 4 L7 4 L7 5.5 L9 5.5 L9 4 L11 4 L11 5.5 L13 5.5 L13 4 L16 4 L16 7 L15 7 L15 17 Z" fill="currentColor" fillOpacity={0.22} />
      <path d="M8.5 17 L8.5 13 Q10 11 11.5 13 L11.5 17" />
      <path d="M2.5 17.5 L17.5 17.5" />
    </g>
  ),
  // Tether: a guarding link — a small ring (Sanctum) chained up to a shield (Vanguard).
  tether: (
    <g>
      <path d="M10 2 L15 4 L14.6 8 Q13.8 10.8 10 12 Q6.2 10.8 5.4 8 L5 4 Z" fill="currentColor" fillOpacity={0.28} />
      <path d="M10 12 L10 13.6" />
      <ellipse cx={10} cy={15.6} rx={1.7} ry={2.1} />
      <path d="M3 17.5 Q6.5 14.5 8.3 15.6 M17 17.5 Q13.5 14.5 11.7 15.6" strokeWidth={1.1} />
    </g>
  ),
  // Resonance: a Shrine pillar ringing out concentric arcs.
  resonance: (
    <g>
      <path d="M8.2 17.5 L8.2 9 L10 7 L11.8 9 L11.8 17.5 Z" fill="currentColor" fillOpacity={0.35} />
      <path d="M6 17.5 L14 17.5" />
      <path d="M6 8.5 A5 5 0 0 1 14 8.5" strokeWidth={1.2} />
      <path d="M3.6 7.2 A8 8 0 0 1 16.4 7.2" strokeWidth={1.1} strokeOpacity={0.75} />
      <path d="M1.6 5.6 A10.6 10.6 0 0 1 18.4 5.6" strokeWidth={1} strokeOpacity={0.5} />
    </g>
  ),
};

export interface KeywordIconSvgProps extends IconBaseProps {
  keyword: Keyword;
}

export function KeywordIconSvg({ keyword, title, ...rest }: KeywordIconSvgProps): ReactElement {
  return (
    <Icon {...rest} title={title ?? KEYWORD_LABELS[keyword]}>
      {KEYWORD_GLYPHS[keyword]}
    </Icon>
  );
}

export interface DialPhaseIconSvgProps extends IconBaseProps {
  phase: DialPhase;
}

const PHASE_LABELS: Readonly<Record<DialPhase, string>> = { dawn: 'Dawn', zenith: 'Zenith', eclipse: 'Eclipse' };

/** Sunstone Agora daylight phase tones for crisp contrast on light marble. */
export const PHASE_COLOR: Readonly<Record<DialPhase, string>> = { dawn: '#D97848', zenith: '#C2913A', eclipse: '#8E5A7A' };

export function DialPhaseIconSvg({ phase, title, ...rest }: DialPhaseIconSvgProps): ReactElement {
  let glyph: ReactElement;
  if (phase === 'dawn') {
    glyph = (
      <g>
        <path d="M5 14 A5 5 0 0 1 15 14" fill="currentColor" fillOpacity={0.3} />
        <path d="M2 14 L18 14 M5 17 L15 17" />
        <path d={raysPath(10, 14, 7, 9, 5, 200, 140)} strokeWidth={1.2} />
      </g>
    );
  } else if (phase === 'zenith') {
    glyph = (
      <g>
        <circle cx={10} cy={10} r={3.6} fill="currentColor" fillOpacity={0.5} />
        <path d={raysPath(10, 10, 5.6, 8.6, 8)} />
      </g>
    );
  } else {
    glyph = (
      <g>
        <circle cx={10} cy={10} r={6.5} strokeDasharray="2.2 1.6" />
        <path d="M12 4.5 A5.8 5.8 0 1 0 12 15.5 A4.6 4.6 0 1 1 12 4.5 Z" fill="currentColor" stroke="none" />
      </g>
    );
  }
  return (
    <Icon {...rest} title={title ?? PHASE_LABELS[phase]} color={PHASE_COLOR[phase]}>
      {glyph}
    </Icon>
  );
}

export function RadianceIconSvg({ title, ...rest }: IconBaseProps): ReactElement {
  return (
    <Icon {...rest} title={title ?? 'Radiance'}>
      <path d={starPath(10, 10, 8.5, 3, 4)} fill="currentColor" fillOpacity={0.35} />
      <path d={starPath(10, 10, 5, 2, 4, -45)} fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function LoomIconSvg({ title, ...rest }: IconBaseProps): ReactElement {
  return (
    <Icon {...rest} title={title ?? 'Loom'}>
      <path d="M2.5 10 Q6 5 10 5 Q14 5 17.5 10 Q14 15 10 15 Q6 15 2.5 10 Z" fill="currentColor" fillOpacity={0.25} />
      <ellipse cx={10} cy={10} rx={2} ry={3} fill="currentColor" stroke="none" />
      <path d="M1 4 Q6 7 10 5 M19 16 Q14 13 10 15" strokeWidth={1} />
    </Icon>
  );
}

export default KeywordIconSvg;
