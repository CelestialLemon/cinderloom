// Cinderloom — Sanctum Trial relic medallions: one small inline-SVG glyph per relic.
// Sunstone Agora: hammered burnished-bronze & mosaic-inlaid Mediterranean tokens —
// warm bronze discs with umber / terracotta / azure enamel glyphs, never dark.
import type { ReactElement } from 'react';
import { getRelic, type RelicId } from '../../engine/trial';

const GLYPHS: Readonly<Record<RelicId, (c: string) => ReactElement>> = {
  'ember-hearth': (c) => (
    <>
      <path d="M6 19V11a6 6 0 0 1 12 0v8" fill="none" stroke={c} strokeWidth="1.6" />
      <path d="M4.5 19h15" stroke={c} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 18c-2 0-3-1.3-3-2.8 0-1.8 1.6-2.6 1.8-4.4 1.6 1 1.2 2.4 1.2 2.4s.8-.6 1-1.6c1.2 1 2 2.2 2 3.6 0 1.5-1 2.8-3 2.8z" fill={c} />
    </>
  ),
  'cairn-ward': (c) => (
    <>
      <ellipse cx="12" cy="18" rx="6" ry="2.2" fill={c} opacity="0.9" />
      <ellipse cx="12" cy="13.6" rx="4.4" ry="1.9" fill={c} opacity="0.75" />
      <ellipse cx="12" cy="9.8" rx="3" ry="1.6" fill={c} opacity="0.6" />
      <path d="M5 9a7 7 0 0 1 14 0" fill="none" stroke={c} strokeWidth="1.4" strokeDasharray="2 1.6" />
    </>
  ),
  'sun-sigil': (c) => (
    <>
      <circle cx="12" cy="12" r="4" fill={c} />
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        return <line key={i} x1={12 + Math.cos(a) * 6} y1={12 + Math.sin(a) * 6} x2={12 + Math.cos(a) * 8.5} y2={12 + Math.sin(a) * 8.5} stroke={c} strokeWidth="1.6" strokeLinecap="round" />;
      })}
    </>
  ),
  'brass-ledger': (c) => (
    <>
      <rect x="5" y="4.5" width="14" height="15" rx="1.5" fill="none" stroke={c} strokeWidth="1.6" />
      <path d="M9 4.5v15" stroke={c} strokeWidth="1.2" />
      <path d="M12 9l2.6 4.6h-5.2z" fill={c} />
      <circle cx="12" cy="9" r="1" fill={c} />
      <circle cx="9.4" cy="13.6" r="1" fill={c} />
      <circle cx="14.6" cy="13.6" r="1" fill={c} />
    </>
  ),
  'gleaners-satchel': (c) => (
    <>
      <path d="M6 10h12l-1.2 9H7.2z" fill={c} opacity="0.85" />
      <path d="M9 10V8a3 3 0 0 1 6 0v2" fill="none" stroke={c} strokeWidth="1.6" />
      <rect x="9" y="5" width="4" height="5.5" rx="0.6" fill="#F0D49A" stroke={c} strokeWidth="1" transform="rotate(-12 11 8)" />
    </>
  ),
  dawnstone: (c) => (
    <>
      <path d="M12 3.5l6 6.5-6 10.5L6 10z" fill={c} opacity="0.85" />
      <path d="M6 10h12M12 3.5v17" stroke="#F0D49A" strokeWidth="0.9" opacity="0.6" />
      <path d="M3.5 20.5h17" stroke={c} strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
  'tinder-pouch': (c) => (
    <>
      <path d="M7 11c0-1.5 2-2 5-2s5 .5 5 2l-1 7.5c-.2 1-1.6 1.5-4 1.5s-3.8-.5-4-1.5z" fill={c} opacity="0.85" />
      <path d="M8.5 9.5L12 7l3.5 2.5" fill="none" stroke={c} strokeWidth="1.4" />
      <path d="M17 4.5l.7 1.6 1.6.7-1.6.7-.7 1.6-.7-1.6-1.6-.7 1.6-.7z" fill={c} />
    </>
  ),
  'spire-buckler': (c) => (
    <>
      <circle cx="12" cy="12" r="8" fill="none" stroke={c} strokeWidth="1.8" />
      <path d="M12 6l2 5v6h-4v-6z" fill={c} />
      <path d="M9 17h6" stroke={c} strokeWidth="1.4" />
    </>
  ),
  'attuned-prism': (c) => (
    <>
      <path d="M12 5l6.5 12h-13z" fill="none" stroke={c} strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M2.5 12.5L9.5 12" stroke={c} strokeWidth="1.3" opacity="0.7" />
      <path d="M14.5 11.5l7 -2.5M14.8 12.5l6.7 0.2M15 13.5l6.3 2.6" stroke={c} strokeWidth="1.1" />
    </>
  ),
  'cinder-brand': (c) => (
    <>
      <path d="M5 19L14 10" stroke={c} strokeWidth="2" strokeLinecap="round" />
      <path d="M13 6.5l4.5 4.5-2.5 2.5-4.5-4.5z" fill={c} />
      <path d="M17.5 4c.8 1.3.2 2.2.2 2.2s1.2-.2 1.6-1.4c.9 1.2.8 2.9-.6 3.6" fill="none" stroke={c} strokeWidth="1.1" strokeLinecap="round" />
    </>
  ),
};

export interface RelicIconProps {
  relic: RelicId;
  className?: string;
  /** Dim (e.g. not owned). */
  muted?: boolean;
}

/** A hammered burnished-bronze medallion with the relic's enamel glyph. */
export function RelicIcon({ relic, className = 'h-8 w-8', muted }: RelicIconProps): ReactElement {
  const def = getRelic(relic);
  const c = muted ? '#8A7F6C' : def.color;
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label={def.name} data-relic={relic}>
      <title>{`${def.name} — ${def.text}`}</title>
      <defs>
        <radialGradient id={`relic-bronze-${relic}`} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#F7E4B4" />
          <stop offset="0.55" stopColor="#D9A440" />
          <stop offset="1" stopColor="#A97B3A" />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="11.3" fill={muted ? '#EAE0CC' : `url(#relic-bronze-${relic})`} stroke={muted ? '#C9B896' : '#7E5A26'} strokeWidth="0.9" />
      <circle cx="12" cy="12" r="10" fill="none" stroke={muted ? '#C9B896' : '#F0D49A'} strokeWidth="0.5" opacity="0.7" />
      <g transform="translate(2.4 2.4) scale(0.8)">{GLYPHS[relic](c)}</g>
    </svg>
  );
}

export default RelicIcon;