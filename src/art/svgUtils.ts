// Shared SVG helpers for the Cinderloom procedural art system.
import { useId } from 'react';

/** Sanitise a React `useId()` value so it is a safe SVG/CSS id fragment. */
export function sanitizeId(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}

/**
 * Returns a per-instance id factory. Every `<defs>` id must go through this so
 * two copies of the same artwork on screen never collide.
 */
export function useScopedIds(base: string): (key: string) => string {
  const prefix = `${base}-${sanitizeId(useId())}`;
  return (key: string) => `${prefix}-${key}`;
}

export const url = (id: string): string => `url(#${id})`;

const r2 = (n: number): number => Math.round(n * 100) / 100;

const pt = (cx: number, cy: number, r: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [r2(cx + r * Math.cos(a)), r2(cy + r * Math.sin(a))];
};

/** n-pointed star path. */
export function starPath(cx: number, cy: number, outer: number, inner: number, points: number, rot = -90): string {
  const parts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const [x, y] = pt(cx, cy, i % 2 === 0 ? outer : inner, rot + (i * 180) / points);
    parts.push(`${i === 0 ? 'M' : 'L'}${x} ${y}`);
  }
  return `${parts.join(' ')} Z`;
}

/** Regular polygon path. */
export function polygonPath(cx: number, cy: number, r: number, sides: number, rot = -90): string {
  const parts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const [x, y] = pt(cx, cy, r, rot + (i * 360) / sides);
    parts.push(`${i === 0 ? 'M' : 'L'}${x} ${y}`);
  }
  return `${parts.join(' ')} Z`;
}

/** Radial ray strokes between r1 and r2. */
export function raysPath(cx: number, cy: number, r1: number, r2_: number, n: number, rot = 0, sweep = 360): string {
  const parts: string[] = [];
  const step = sweep === 360 ? sweep / n : sweep / Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const d = rot + i * step;
    const [x1, y1] = pt(cx, cy, r1, d);
    const [x2, y2] = pt(cx, cy, r2_, d);
    parts.push(`M${x1} ${y1} L${x2} ${y2}`);
  }
  return parts.join(' ');
}

/** Circular arc path from angle a0 to a1 (degrees, clockwise). */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const [x0, y0] = pt(cx, cy, r, a0);
  const [x1, y1] = pt(cx, cy, r, a1);
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  return `M${x0} ${y0} A${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
}

/** Archimedean spiral path. */
export function spiralPath(cx: number, cy: number, r0: number, r1: number, turns: number, steps = 72, rot = 0): string {
  const parts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const [x, y] = pt(cx, cy, r0 + (r1 - r0) * t, rot + t * turns * 360);
    parts.push(`${i === 0 ? 'M' : 'L'}${x} ${y}`);
  }
  return parts.join(' ');
}

/** Gear outline path. */
export function gearPath(cx: number, cy: number, r: number, teeth: number, depth = 3): string {
  const parts: string[] = [];
  const n = teeth * 4;
  for (let i = 0; i < n; i++) {
    const rr = i % 4 < 2 ? r : r - depth;
    const [x, y] = pt(cx, cy, rr, (i * 360) / n);
    parts.push(`${i === 0 ? 'M' : 'L'}${x} ${y}`);
  }
  return `${parts.join(' ')} Z`;
}

/** Stable 32-bit string hash (FNV-1a). */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Small deterministic PRNG (mulberry32) for stable particle layouts. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
