// Cinderloom — React glue for the battle FX: the fixed overlay the director
// draws on, and the ambient board layer (phase lighting + drifting embers).
import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import type { DialPhase } from '../../../engine';
import { fxDirector } from './director';
import type { AnimMode } from './settings';

/** Fixed, click-through overlay that hosts every transient effect node. */
export function FxOverlay(): ReactElement | null {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    fxDirector.attach(ref.current);
    return () => fxDirector.attach(null);
  }, []);
  if (typeof document === 'undefined') return null;
  return createPortal(<div ref={ref} aria-hidden="true" data-fx-overlay="" className="pointer-events-none fixed inset-0 z-[55] overflow-hidden" style={{ contain: 'strict' }} />, document.body);
}

const PHASES: readonly DialPhase[] = ['dawn', 'zenith', 'eclipse'];

/** Deterministic pseudo-random so ember layout is stable across renders. */
function seeded(i: number): number {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Ambient board atmosphere. Sits over the arena (click-through): a lighting
 * wash per Sundial phase that cross-fades on turn of the dial, and a handful
 * of slow ember motes. Opacity / transform only; motes are off when reduced.
 */
export function AmbientBoard({ dial, mode }: { dial: DialPhase; mode: AnimMode }): ReactElement {
  const embers = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        left: `${4 + seeded(i) * 92}%`,
        size: 2 + seeded(i + 40) * 3,
        dur: 9 + seeded(i + 80) * 9,
        delay: -seeded(i + 120) * 18,
        drift: Math.round((seeded(i + 160) - 0.5) * 60),
        hue: seeded(i + 200) > 0.7 ? '#fde68a' : '#fb923c',
      })),
    [],
  );
  return (
    // A <span> (not a div) so it never counts as a Shrine column (`section > div`).
    <span aria-hidden="true" className="pointer-events-none absolute -inset-1 z-[5] block overflow-hidden rounded-xl" data-fx-ambient={dial}>
      {PHASES.map((p) => (
        <span key={p} className={`fx-phase-light fx-phase-${p}`} style={{ opacity: p === dial ? 1 : 0 }} />
      ))}
      {mode === 'full' &&
        embers.map((e, i) => (
          <span
            key={i}
            className="fx-ember"
            style={{
              left: e.left,
              width: e.size,
              height: e.size,
              background: e.hue,
              boxShadow: `0 0 ${e.size * 2.5}px ${e.hue}`,
              animationDuration: `${e.dur}s`,
              animationDelay: `${e.delay}s`,
              ['--fx-drift' as string]: `${e.drift}px`,
            }}
          />
        ))}
    </span>
  );
}
