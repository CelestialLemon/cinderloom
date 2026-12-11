// Cinderloom — rotating brass astrolabe showing the Sundial phase, its live
// rule and what comes next.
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

export const DIAL_COLOR: Readonly<Record<DialPhase, string>> = { dawn: '#fcd34d', zenith: '#fde68a', eclipse: '#c4b5fd' };
const SECTOR_FILL: Readonly<Record<DialPhase, string>> = {
  dawn: 'rgba(251,146,60,0.22)',
  zenith: 'rgba(253,224,71,0.2)',
  eclipse: 'rgba(139,92,246,0.24)',
};

const SIZE = 132;
const C = SIZE / 2;

function sectorPath(startDeg: number, endDeg: number, rOuter: number, rInner: number): string {
  const rad = (d: number) => ((d - 90) * Math.PI) / 180;
  const p = (r: number, d: number) => `${(C + r * Math.cos(rad(d))).toFixed(2)} ${(C + r * Math.sin(rad(d))).toFixed(2)}`;
  return `M ${p(rOuter, startDeg)} A ${rOuter} ${rOuter} 0 0 1 ${p(rOuter, endDeg)} L ${p(rInner, endDeg)} A ${rInner} ${rInner} 0 0 0 ${p(rInner, startDeg)} Z`;
}

/** Brass astrolabe whose ring turns one sector (120°) each time the Sundial advances. */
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
        {/* Rotating ring */}
        <div className="absolute inset-0 transition-transform duration-700 ease-out" style={{ transform: `rotate(${rotation}deg)` }}>
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full" aria-hidden>
            <defs>
              <radialGradient id="cl-dial-brass" cx="50%" cy="40%" r="60%">
                <stop offset="0%" stopColor="#3a2c15" />
                <stop offset="100%" stopColor="#120d07" />
              </radialGradient>
            </defs>
            <circle cx={C} cy={C} r={C - 2} fill="url(#cl-dial-brass)" stroke="#c9a24b" strokeWidth={2} />
            <circle cx={C} cy={C} r={C - 7} fill="none" stroke="rgba(232,201,122,0.35)" strokeWidth={0.8} strokeDasharray="1.5 3.2" />
            {DIAL_ORDER.map((p, i) => (
              <path
                key={p}
                d={sectorPath(i * 120 - 60 + 2, i * 120 + 60 - 2, C - 10, C - 34)}
                fill={p === dial ? SECTOR_FILL[p].replace(/0\.\d+\)$/, '0.5)') : SECTOR_FILL[p]}
                stroke={p === dial ? DIAL_COLOR[p] : 'rgba(201,162,75,0.35)'}
                strokeWidth={p === dial ? 1.4 : 0.8}
              />
            ))}
            {Array.from({ length: 24 }, (_, i) => {
              const a = ((i * 15 - 90) * Math.PI) / 180;
              const r1 = C - 3;
              const r2 = i % 2 === 0 ? C - 8 : C - 6;
              return (
                <line
                  key={i}
                  x1={C + r1 * Math.cos(a)}
                  y1={C + r1 * Math.sin(a)}
                  x2={C + r2 * Math.cos(a)}
                  y2={C + r2 * Math.sin(a)}
                  stroke="#e8c97a"
                  strokeOpacity={0.6}
                  strokeWidth={0.9}
                />
              );
            })}
          </svg>
          {DIAL_ORDER.map((p, i) => {
            const a = ((i * 120 - 90) * Math.PI) / 180;
            const r = C - 22;
            return (
              <div
                key={p}
                className="absolute flex h-6 w-6 items-center justify-center transition-transform duration-700 ease-out"
                style={{
                  left: C + r * Math.cos(a) - 12,
                  top: C + r * Math.sin(a) - 12,
                  transform: `rotate(${-rotation}deg)`,
                  color: DIAL_COLOR[p],
                  opacity: p === dial ? 1 : 0.55,
                  filter: p === dial ? `drop-shadow(0 0 5px ${DIAL_COLOR[p]})` : undefined,
                }}
              >
                <DialPhaseIconSvg phase={p} className="h-5 w-5" />
              </div>
            );
          })}
        </div>
        {/* Fixed gnomon pointer and hub */}
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
          <path d={`M ${C} 3 L ${C - 6} 13 L ${C + 6} 13 Z`} fill="#fff1c7" stroke="#7c5f22" strokeWidth={1} />
          <circle cx={C} cy={C} r={C - 36} fill="#0f0c09" stroke="#a8822f" strokeWidth={1.5} />
          <circle cx={C} cy={C} r={C - 40} fill="none" stroke="rgba(232,201,122,0.25)" strokeWidth={0.8} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div key={dial} className="animate-pop-in" style={{ color }}>
            <DialPhaseIconSvg phase={dial} className="h-7 w-7" />
          </div>
          <span className="font-display text-[8px] font-bold tracking-[0.2em] text-[#b5a890] uppercase">Sundial</span>
        </div>
      </div>
      <div className="w-full text-center">
        <div key={dial} className="animate-pop-in font-display text-[15px] leading-tight font-bold tracking-widest uppercase" style={{ color, textShadow: `0 0 12px ${color}66` }}>
          {DIAL_LABEL[dial]}
        </div>
        <p className="mt-0.5 text-[10.5px] leading-snug text-[#e9dfca]">{DIAL_RULES[dial]}</p>
        <div className="mt-1 flex items-center justify-center gap-1 text-[10px] whitespace-nowrap text-[#8a7f6c]">
          <span>Next:</span>
          <DialPhaseIconSvg phase={next} className="h-3 w-3" />
          <span style={{ color: DIAL_COLOR[next] }}>{DIAL_LABEL[next]}</span>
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
