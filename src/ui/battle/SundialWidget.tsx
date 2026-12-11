// Cinderloom — carved veined-marble Hemicyclium sundial showing the Sundial
// phase, its live rule and what comes next. Sunstone Agora light mode:
// sunlit ivory travertine disc, 3-sector mosaic tessera ring, bronze gnomon.
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { DIAL_ORDER, nextDialPhase, type DialPhase } from '../../engine';
import { DialPhaseIconSvg } from '../../art';
import { DIAL_LABEL } from './chronicle';

export interface SundialWidgetProps {
  dial: DialPhase;
  roundNumber: number;
  turnNumber: number;
  className?: string;
}

export const DIAL_RULES: Readonly<Record<DialPhase, string>> = {
  dawn: 'End of turn: your Sanctum units gain +1 Max Vitality & heal 1.',
  zenith: 'Your Vanguard Strikes deal +1 damage.',
  eclipse: 'Your Spells cost 1 less Loom (min 1) & Claims grant +1 Radiance.',
};

/** Light-mode phase tones (crisp on sunlit marble). */
export const DIAL_COLOR: Readonly<Record<DialPhase, string>> = { dawn: '#D97848', zenith: '#C2913A', eclipse: '#8E5A7A' };

/** Mosaic tessera palette per sector: [light, dark]. */
const SECTOR_TESSERA: Readonly<Record<DialPhase, [string, string]>> = {
  dawn: ['#F2B892', '#D97848'],
  zenith: ['#F7E09E', '#C2913A'],
  eclipse: ['#D7B8CE', '#8E5A7A'],
};

const SIZE = 132;
const C = SIZE / 2;

function sectorPath(startDeg: number, endDeg: number, rOuter: number, rInner: number): string {
  const rad = (d: number) => ((d - 90) * Math.PI) / 180;
  const p = (r: number, d: number) => `${(C + r * Math.cos(rad(d))).toFixed(2)} ${(C + r * Math.sin(rad(d))).toFixed(2)}`;
  return `M ${p(rOuter, startDeg)} A ${rOuter} ${rOuter} 0 0 1 ${p(rOuter, endDeg)} L ${p(rInner, endDeg)} A ${rInner} ${rInner} 0 0 0 ${p(rInner, startDeg)} Z`;
}

/** Small mosaic tesserae arranged along one sector's arc. */
function sectorTesserae(phase: DialPhase, startDeg: number, endDeg: number, radius: number, size: number): ReactElement[] {
  const [light, dark] = SECTOR_TESSERA[phase];
  const out: ReactElement[] = [];
  const step = 10;
  for (let d = startDeg + 5, i = 0; d <= endDeg - 5; d += step, i++) {
    const rad = ((d - 90) * Math.PI) / 180;
    const x = C + radius * Math.cos(rad);
    const y = C + radius * Math.sin(rad);
    out.push(
      <rect
        key={`${phase}-${d}`}
        x={x - size / 2}
        y={y - size / 2}
        width={size}
        height={size}
        rx={1}
        fill={i % 2 === 0 ? light : dark}
        stroke="rgba(126,90,38,0.45)"
        strokeWidth={0.5}
        transform={`rotate(${d} ${x.toFixed(2)} ${y.toFixed(2)})`}
      />,
    );
  }
  return out;
}

/** Carved marble Hemicyclium whose bezel turns one sector (120°) each time the Sundial advances. */
export function SundialWidget({ dial, roundNumber, turnNumber, className = '' }: SundialWidgetProps): ReactElement {
  const idx = DIAL_ORDER.indexOf(dial);
  // Cumulative rotation so the ring always turns forward (never spins back).
  const [rotation, setRotation] = useState(() => -idx * 120);
  const [pulseKey, setPulseKey] = useState(0);
  const prev = useRef(dial);
  useEffect(() => {
    if (prev.current === dial) return;
    const steps = (DIAL_ORDER.indexOf(dial) - DIAL_ORDER.indexOf(prev.current) + DIAL_ORDER.length) % DIAL_ORDER.length;
    prev.current = dial;
    setRotation((r) => r - steps * 120);
    setPulseKey((k) => k + 1);
  }, [dial]);

  const next = nextDialPhase(dial);
  const color = DIAL_COLOR[dial];

  return (
    <div className={`flex flex-col items-center gap-1.5 ${className}`}>
      <div className="relative" style={{ width: SIZE, height: SIZE }}>
        {/* Pulse ring on phase change */}
        <div key={pulseKey} className={`pointer-events-none absolute inset-2 rounded-full ${pulseKey > 0 ? 'animate-dial-pulse' : ''}`} />
        {/* Rotating marble bezel with the mosaic sector ring */}
        <div
          className="absolute inset-0"
          style={{ transform: `rotate(${rotation}deg)`, transition: 'transform 1.15s cubic-bezier(.55, 0, .2, 1.1)' }}
        >
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full" aria-hidden>
            <defs>
              <radialGradient id="agora-dial-marble" cx="42%" cy="36%" r="70%">
                <stop offset="0%" stopColor="#FBF8F1" />
                <stop offset="62%" stopColor="#F3EBDA" />
                <stop offset="100%" stopColor="#EAE0CC" />
              </radialGradient>
              <radialGradient id="agora-dial-hub" cx="38%" cy="32%" r="75%">
                <stop offset="0%" stopColor="#F0D49A" />
                <stop offset="55%" stopColor="#C2913A" />
                <stop offset="100%" stopColor="#7E5A26" />
              </radialGradient>
            </defs>
            {/* Sunlit ivory travertine disc */}
            <circle cx={C} cy={C} r={C - 2} fill="url(#agora-dial-marble)" stroke="#C9B896" strokeWidth={1.5} />
            {/* Concentric carved stone grooves */}
            <circle cx={C} cy={C} r={C - 8} fill="none" stroke="rgba(169,123,58,0.35)" strokeWidth={0.8} />
            <circle cx={C} cy={C} r={C - 24} fill="none" stroke="rgba(169,123,58,0.28)" strokeWidth={0.7} />
            <circle cx={C} cy={C} r={C - 32} fill="none" stroke="rgba(169,123,58,0.22)" strokeWidth={0.6} />
            {/* Sector backing plates (subtle, so the tesserae read as inlay) */}
            {DIAL_ORDER.map((p, i) => (
              <path
                key={p}
                d={sectorPath(i * 120 - 60 + 3, i * 120 + 60 - 3, C - 10, C - 22)}
                fill={p === dial ? `${SECTOR_TESSERA[p][0]}55` : 'rgba(205,189,158,0.25)'}
                stroke="rgba(169,123,58,0.3)"
                strokeWidth={0.6}
              />
            ))}
            {/* 3-sector mosaic tessera outer ring */}
            {DIAL_ORDER.map((p, i) => (
              <g key={p} opacity={p === dial ? 1 : 0.75}>
                {sectorTesserae(p, i * 120 - 60, i * 120 + 60, C - 16, 6.5)}
              </g>
            ))}
            {/* Hour ticks */}
            {Array.from({ length: 24 }, (_, i) => {
              const a = ((i * 15 - 90) * Math.PI) / 180;
              const r1 = C - 4;
              const r2 = i % 2 === 0 ? C - 9 : C - 7;
              return (
                <line
                  key={i}
                  x1={C + r1 * Math.cos(a)}
                  y1={C + r1 * Math.sin(a)}
                  x2={C + r2 * Math.cos(a)}
                  y2={C + r2 * Math.sin(a)}
                  stroke="#A97B3A"
                  strokeOpacity={0.55}
                  strokeWidth={0.9}
                />
              );
            })}
          </svg>
          {DIAL_ORDER.map((p, i) => {
            const a = ((i * 120 - 90) * Math.PI) / 180;
            const r = C - 30;
            return (
              <div
                key={p}
                className="absolute flex h-6 w-6 items-center justify-center"
                style={{
                  left: C + r * Math.cos(a) - 12,
                  top: C + r * Math.sin(a) - 12,
                  transform: `rotate(${-rotation}deg)`,
                  color: DIAL_COLOR[p],
                  opacity: p === dial ? 1 : 0.6,
                  filter: p === dial ? `drop-shadow(0 0 4px ${DIAL_COLOR[p]}88)` : undefined,
                }}
              >
                <DialPhaseIconSvg phase={p} className="h-5 w-5" />
              </div>
            );
          })}
        </div>
        {/* Fixed bronze gnomon pointer and hub */}
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
          <defs>
            <linearGradient id="agora-dial-gnomon" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F0D49A" />
              <stop offset="55%" stopColor="#A97B3A" />
              <stop offset="100%" stopColor="#7E5A26" />
            </linearGradient>
          </defs>
          <path d={`M ${C} 2 L ${C - 6.5} 14 L ${C + 6.5} 14 Z`} fill="url(#agora-dial-gnomon)" stroke="#7E5A26" strokeWidth={1} />
          <circle cx={C} cy={C} r={C - 40} fill="url(#agora-dial-hub)" stroke="#7E5A26" strokeWidth={1.2} />
          <circle cx={C} cy={C} r={C - 44} fill="none" stroke="rgba(240,212,154,0.5)" strokeWidth={0.8} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div key={dial} className="animate-pop-in" style={{ color }}>
            <DialPhaseIconSvg phase={dial} className="h-7 w-7" />
          </div>
        </div>
      </div>
      {/* Sunlit marble plaque: dark umber ink, zero dark boxes */}
      <div
        className="w-full rounded-lg border px-2 py-1.5 text-center"
        style={{
          borderColor: 'rgba(169,123,58,0.4)',
          background: 'var(--agora-marble-tex), linear-gradient(180deg, #FBF8F1 0%, #F2EADA 100%)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.7), 0 3px 8px -4px rgba(59,42,30,0.3)',
        }}
      >
        <div key={dial} className="animate-pop-in font-display text-[15px] leading-tight font-bold tracking-widest uppercase" style={{ color: '#3B2A1E' }}>
          {DIAL_LABEL[dial]}
        </div>
        <p className="mt-0.5 font-lore text-[11px] leading-snug text-[#735844]">{DIAL_RULES[dial]}</p>
        <div className="mt-1 flex items-center justify-center gap-1 text-[10px] whitespace-nowrap text-[#8A7F6C]">
          <span>Next:</span>
          <DialPhaseIconSvg phase={next} className="h-3 w-3" />
          <span style={{ color: DIAL_COLOR[next] }} className="font-semibold">
            {DIAL_LABEL[next]}
          </span>
          <span className="opacity-60">·</span>
          <span className="whitespace-nowrap">
            Round {roundNumber} • Turn {turnNumber}
          </span>
        </div>
      </div>
    </div>
  );
}

export default SundialWidget;