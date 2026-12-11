// Cinderloom — visual effect recipes built on FxStage primitives. Each recipe
// spawns its elements immediately; the director decides *when* to call it.
import type { Box } from './anchors';
import { centerOf, quadPath, rand, type FxStage, type Pt } from './primitives';

const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const EASE_IN_OUT = 'cubic-bezier(0.45, 0, 0.2, 1)';

// ---------------------------------------------------------------- particles

export interface BurstOpts {
  count: number;
  colors: string[];
  size?: [number, number];
  dist?: [number, number];
  dur?: [number, number];
  /** Extra downward (positive) / upward (negative) drift at the end. */
  gravity?: number;
  /** Emission arc in radians (default full circle) and its centre angle. */
  spread?: number;
  angle?: number;
  /** Horizontal emission jitter around the origin. */
  jitter?: number;
}

export function burst(stage: FxStage, at: Pt, o: BurstOpts): void {
  const n = stage.budget(o.count);
  const [s0, s1] = o.size ?? [3, 6];
  const [d0, d1] = o.dist ?? [20, 48];
  const [t0, t1] = o.dur ?? [380, 620];
  const spread = o.spread ?? Math.PI * 2;
  const base = o.angle ?? -Math.PI / 2;
  for (let i = 0; i < n; i++) {
    const color = o.colors[i % o.colors.length]!;
    const size = rand(s0, s1);
    const ang = base + (spread >= Math.PI * 2 ? (i / n) * spread + rand(-0.3, 0.3) : rand(-spread / 2, spread / 2));
    const dist = rand(d0, d1);
    const dx = Math.cos(ang) * dist;
    const dy = Math.sin(ang) * dist + (o.gravity ?? 0);
    const x0 = at.x + rand(-(o.jitter ?? 0), o.jitter ?? 0);
    const el = stage.node({
      width: `${size}px`,
      height: `${size}px`,
      borderRadius: '50%',
      background: color,
      boxShadow: `0 0 ${Math.round(size * 1.5)}px ${color}`,
      transform: `translate(${x0 - size / 2}px, ${at.y - size / 2}px)`,
    });
    const a = stage.play(
      el,
      [
        { transform: `translate(${x0 - size / 2}px, ${at.y - size / 2}px) scale(1)`, opacity: 1 },
        { transform: `translate(${x0 - size / 2 + dx}px, ${at.y - size / 2 + dy}px) scale(0.25)`, opacity: 0 },
      ],
      { duration: rand(t0, t1), easing: EASE_OUT },
    );
    const rel = () => stage.release(1);
    if (a) a.finished.then(rel, rel);
    else rel();
  }
}

/** Glowing motes that travel along an arc from `from` to `to` (Radiance, embers). */
export function motes(stage: FxStage, from: Pt, to: Pt, o: { count: number; color: string; core: string; dur: number; stagger: number; size?: number; spreadFrom?: number; lift?: number }): void {
  const n = stage.budget(o.count);
  for (let i = 0; i < n; i++) {
    const size = (o.size ?? 7) * rand(0.8, 1.15);
    const start = { x: from.x + rand(-(o.spreadFrom ?? 14), o.spreadFrom ?? 14), y: from.y + rand(-(o.spreadFrom ?? 10) / 2, (o.spreadFrom ?? 10) / 2) };
    const path = quadPath(start, to, (o.lift ?? 70) * rand(0.6, 1.3));
    const el = stage.node({
      width: `${size}px`,
      height: `${size}px`,
      borderRadius: '50%',
      background: `radial-gradient(circle, ${o.core} 0%, ${o.color} 55%, transparent 72%)`,
      boxShadow: `0 0 ${size}px ${o.color}`,
      opacity: '0',
    });
    const frames: Keyframe[] = path.map((p, j) => ({
      transform: `translate(${p.x - size / 2}px, ${p.y - size / 2}px) scale(${j === path.length - 1 ? 0.5 : 1})`,
      opacity: j === 0 ? 0 : j === path.length - 1 ? 0.2 : 1,
    }));
    const a = stage.play(el, frames, { duration: o.dur, delay: i * o.stagger, easing: EASE_IN_OUT });
    const rel = () => stage.release(1);
    if (a) a.finished.then(rel, rel);
    else rel();
  }
}

// ---------------------------------------------------------------- shapes

export function ring(stage: FxStage, at: Pt, o: { w: number; h: number; color: string; dur?: number; width?: number; from?: number; to?: number }): void {
  const el = stage.node({
    width: `${o.w}px`,
    height: `${o.h}px`,
    borderRadius: '50%',
    border: `${o.width ?? 2}px solid ${o.color}`,
    boxShadow: `0 0 10px ${o.color}`,
  });
  const tx = `translate(${at.x - o.w / 2}px, ${at.y - o.h / 2}px)`;
  stage.play(
    el,
    [
      { transform: `${tx} scale(${o.from ?? 0.3})`, opacity: 0.95 },
      { transform: `${tx} scale(${o.to ?? 1.15})`, opacity: 0 },
    ],
    { duration: o.dur ?? 380, easing: EASE_OUT },
  );
}

export function flash(stage: FxStage, at: Pt, o: { size: number; color: string; dur?: number }): void {
  const el = stage.node({
    width: `${o.size}px`,
    height: `${o.size}px`,
    borderRadius: '50%',
    background: `radial-gradient(circle, #ffffff 0%, ${o.color} 35%, transparent 70%)`,
  });
  const tx = `translate(${at.x - o.size / 2}px, ${at.y - o.size / 2}px)`;
  stage.play(
    el,
    [
      { transform: `${tx} scale(0.4)`, opacity: 1 },
      { transform: `${tx} scale(1.5)`, opacity: 0 },
    ],
    { duration: o.dur ?? 220, easing: EASE_OUT },
  );
}

/** A soft rounded-rect glow over a box (heal / buff / Shrine pulse). */
export function boxGlow(stage: FxStage, b: Box, o: { color: string; radius?: number; dur?: number; strength?: number; fill?: boolean }): void {
  const el = stage.node({
    width: `${b.w}px`,
    height: `${b.h}px`,
    transform: `translate(${b.x}px, ${b.y}px)`,
    borderRadius: `${o.radius ?? 8}px`,
    border: `2px solid ${o.color}`,
    boxShadow: `inset 0 0 ${o.strength ?? 22}px 2px ${o.color}, 0 0 ${o.strength ?? 22}px ${o.color}`,
    background: o.fill ? `radial-gradient(ellipse 80% 60% at 50% 35%, ${o.color}44, transparent 70%)` : 'transparent',
    opacity: '0',
  });
  stage.play(el, [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: o.dur ?? 480, easing: 'ease-out' });
}

export function floatText(stage: FxStage, at: Pt, text: string, o: { color: string; size?: number; dur?: number; outline?: string; dy?: number; rise?: number }): void {
  const el = stage.node({
    transform: `translate(${at.x}px, ${at.y}px)`,
    fontFamily: 'var(--font-display)',
    fontWeight: '800',
    fontSize: `${o.size ?? 22}px`,
    lineHeight: '1',
    whiteSpace: 'nowrap',
    color: o.color,
    textShadow: `0 2px 0 ${o.outline ?? '#1a0505'}, 0 0 2px ${o.outline ?? '#1a0505'}, 0 0 10px rgba(0,0,0,0.85)`,
    zIndex: '2',
  });
  if (!el) return;
  el.textContent = text;
  const k = o.rise ?? 1;
  const p = (dy: number, s: number) => `translate(${at.x}px, ${at.y + (o.dy ?? 0)}px) translate(-50%, ${dy * k}px) scale(${s})`;
  stage.play(
    el,
    [
      { transform: p(-4, 0.5), opacity: 0 },
      { transform: p(-14, 1.25), opacity: 1, offset: 0.16 },
      { transform: p(-26, 1), opacity: 1, offset: 0.62 },
      { transform: p(-42, 0.95), opacity: 0 },
    ],
    { duration: o.dur ?? 820, easing: 'ease-out' },
  );
}

// ---------------------------------------------------------------- composite effects

/** Element flies from box `a` to box `b` (morphing size), fading out at the end. */
export function flyCard(stage: FxStage, el: HTMLElement | null, a: Box, b: Box, o: { dur: number; endScale?: number; endOpacity?: number; lift?: number; spin?: number }): void {
  if (!el) return;
  Object.assign(el.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    width: `${a.w}px`,
    height: `${a.h}px`,
    margin: '0',
    pointerEvents: 'none',
    transformOrigin: '50% 50%',
    willChange: 'transform, opacity',
    zIndex: '3',
  });
  stage.adopt(el);
  const ca = centerOf(a);
  const cb = centerOf(b);
  const sc = o.endScale ?? Math.min(b.w / a.w, b.h / a.h);
  const lift = o.lift ?? 50;
  const mx = (ca.x + cb.x) / 2;
  const my = Math.min(ca.y, cb.y) - lift;
  const spin = o.spin ?? (cb.x > ca.x ? 6 : -6);
  const tf = (c: Pt, s: number, r: number) => `translate(${c.x - a.w / 2}px, ${c.y - a.h / 2}px) rotate(${r}deg) scale(${s})`;
  stage.play(
    el,
    [
      { transform: tf(ca, 1, 0), opacity: 1 },
      { transform: tf({ x: ca.x + (mx - ca.x) * 0.5, y: ca.y + (my - ca.y) * 0.75 }, 1.04, spin * 0.6), opacity: 1, offset: 0.3 },
      { transform: tf({ x: mx + (cb.x - mx) * 0.55, y: my + (cb.y - my) * 0.6 }, (1 + sc) / 2, spin), opacity: 1, offset: 0.68 },
      { transform: tf(cb, sc, 0), opacity: o.endOpacity ?? 0.15 },
    ],
    { duration: o.dur, easing: EASE_IN_OUT },
  );
}

/** A face-down-ish card for the Warden's plays (its hand is hidden until it lands). */
export function cardBack(name: string, primary: string, accent: string): HTMLElement {
  const el = document.createElement('div');
  Object.assign(el.style, {
    borderRadius: '8px',
    border: '2px solid #c9a24b',
    background: `radial-gradient(ellipse 80% 55% at 50% 35%, ${accent}55, transparent 70%), linear-gradient(160deg, ${primary} 0%, #1a1420 75%)`,
    boxShadow: `0 6px 18px rgba(0,0,0,0.7), 0 0 14px ${accent}66`,
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    padding: '6px 4px',
    fontFamily: 'var(--font-display)',
    fontSize: '10px',
    fontWeight: '700',
    color: '#fbf3e0',
    textAlign: 'center',
    textShadow: '0 1px 2px #000',
    overflow: 'hidden',
  });
  el.setAttribute('aria-hidden', 'true');
  el.textContent = name;
  return el;
}

/** Card burns away: hot glow, shrink & fade, embers lifting off. */
export function burnCard(stage: FxStage, el: HTMLElement | null, b: Box): void {
  if (el) {
    Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: `${b.w}px`, height: `${b.h}px`, margin: '0', zIndex: '3', transformOrigin: '50% 60%' });
    stage.adopt(el);
    const tx = `translate(${b.x}px, ${b.y}px)`;
    stage.play(
      el,
      [
        { transform: `${tx} scale(1)`, opacity: 1 },
        { transform: `${tx} translateY(-8px) scale(0.96)`, opacity: 0.9, offset: 0.35 },
        { transform: `${tx} translateY(-18px) scale(0.82)`, opacity: 0 },
      ],
      { duration: 380, easing: 'ease-in' },
    );
  }
  const glow = stage.node({
    width: `${b.w * 1.2}px`,
    height: `${b.h * 1.1}px`,
    transform: `translate(${b.x - b.w * 0.1}px, ${b.y - b.h * 0.05}px)`,
    borderRadius: '12px',
    background: 'radial-gradient(ellipse 60% 55% at 50% 60%, rgba(255,214,140,0.95), rgba(249,115,22,0.6) 40%, transparent 72%)',
    zIndex: '4',
    opacity: '0',
  });
  stage.play(glow, [{ opacity: 0 }, { opacity: 0.95, offset: 0.35 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
  burst(stage, { x: b.x + b.w / 2, y: b.y + b.h * 0.55 }, { count: 12, colors: ['#fdba74', '#fb923c', '#fde68a'], size: [2.5, 5], dist: [30, 80], dur: [450, 750], angle: -Math.PI / 2, spread: Math.PI * 0.9, gravity: -30, jitter: b.w * 0.3 });
}

/** Unit lands: dust ring + puffs + a brief gold wash. */
export function landing(stage: FxStage, b: Box): void {
  const base = { x: b.x + b.w / 2, y: b.y + b.h * 0.78 };
  ring(stage, base, { w: b.w * 0.95, h: b.h * 0.5, color: 'rgba(245,225,185,0.8)', dur: 380, from: 0.35, to: 1.15 });
  burst(stage, base, { count: 9, colors: ['#d6c29a', '#a8946c', '#f3e3bf'], size: [3, 6], dist: [16, 40], dur: [320, 520], angle: -Math.PI / 2, spread: Math.PI * 1.1, gravity: 10, jitter: b.w * 0.25 });
  boxGlow(stage, b, { color: 'rgba(252,211,77,0.7)', dur: 320, strength: 16 });
}

/** Thin bright streak across a box — Quickblade's first cut. */
export function slash(stage: FxStage, b: Box, angleDeg: number, color = '#a5f3fc'): void {
  const c = centerOf(b);
  const len = Math.hypot(b.w, b.h) * 0.9;
  const el = stage.node({
    width: `${len}px`,
    height: '3px',
    borderRadius: '2px',
    background: `linear-gradient(90deg, transparent, #ffffff 40%, ${color} 70%, transparent)`,
    boxShadow: `0 0 8px ${color}`,
    transformOrigin: '0 50%',
    zIndex: '3',
  });
  const tf = (s: number) => `translate(${c.x}px, ${c.y}px) rotate(${angleDeg}deg) translate(${-len / 2}px, -1.5px) scaleX(${s})`;
  stage.play(
    el,
    [
      { transform: tf(0), opacity: 1 },
      { transform: tf(1), opacity: 1, offset: 0.55 },
      { transform: tf(1), opacity: 0 },
    ],
    { duration: 170, easing: 'ease-out' },
  );
}

/** Glowing bolt with a short trail along an arc (Volley). */
export function projectile(stage: FxStage, a: Pt, b: Pt, o: { dur: number; color: string; core?: string }): void {
  const lift = Math.max(40, Math.hypot(b.x - a.x, b.y - a.y) * 0.4);
  const path = quadPath(a, b, lift, 10);
  [0, 1, 2, 3].forEach((i) => {
    const size = i === 0 ? 11 : 8 - i * 1.6;
    const el = stage.node({
      width: `${size}px`,
      height: `${size}px`,
      borderRadius: '50%',
      background: `radial-gradient(circle, ${o.core ?? '#ffffff'} 0%, ${o.color} 60%, transparent 75%)`,
      boxShadow: i === 0 ? `0 0 12px ${o.color}` : 'none',
      opacity: '0',
      zIndex: '3',
    });
    stage.play(
      el,
      path.map((p, j) => ({ transform: `translate(${p.x - size / 2}px, ${p.y - size / 2}px)`, opacity: j === 0 ? 0 : i === 0 ? 1 : 0.7 - i * 0.15 })),
      { duration: o.dur, delay: i * 22, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
    );
  });
}

/** Aegis shatter: sky-blue ring + flying glass shards. */
export function shatter(stage: FxStage, b: Box): void {
  const c = centerOf(b);
  ring(stage, c, { w: b.w * 0.9, h: b.h * 0.9, color: 'rgba(125,211,252,0.95)', dur: 360, width: 3, from: 0.7, to: 1.25 });
  const n = stage.budget(10);
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + rand(-0.25, 0.25);
    const dist = rand(30, 62);
    const s = rand(6, 11);
    const el = stage.node({
      width: `${s}px`,
      height: `${s * 1.4}px`,
      background: 'linear-gradient(135deg, #f0f9ff, #7dd3fc 60%, rgba(14,165,233,0.6))',
      clipPath: 'polygon(50% 0, 100% 70%, 20% 100%)',
      zIndex: '3',
    });
    const r = rand(-200, 200);
    const a = stage.play(
      el,
      [
        { transform: `translate(${c.x}px, ${c.y}px) rotate(0deg) scale(1)`, opacity: 1 },
        { transform: `translate(${c.x + Math.cos(ang) * dist}px, ${c.y + Math.sin(ang) * dist + 14}px) rotate(${r}deg) scale(0.5)`, opacity: 0 },
      ],
      { duration: rand(380, 560), easing: EASE_OUT },
    );
    const rel = () => stage.release(1);
    if (a) a.finished.then(rel, rel);
    else rel();
  }
}

/** Death: the ghost of the tile cracks, burns and dissolves into rising ash. */
export function dissolve(stage: FxStage, ghost: HTMLElement | null, b: Box): void {
  const crackLen = 140;
  const lines: string[] = [];
  for (let i = 0; i < 3; i++) {
    let x = b.w * rand(0.3, 0.7);
    let y = 0;
    const pts = [`${x.toFixed(1)},${y}`];
    while (y < b.h) {
      y += b.h * rand(0.18, 0.3);
      x += rand(-b.w * 0.16, b.w * 0.16);
      pts.push(`${x.toFixed(1)},${Math.min(b.h, y).toFixed(1)}`);
    }
    lines.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="#ffd08a" stroke-width="${i === 0 ? 2.2 : 1.4}" stroke-linejoin="round" stroke-dasharray="${crackLen * 3}" stroke-dashoffset="${crackLen * 3}" style="filter:none"/>`);
  }
  const cracks = stage.node(
    { width: `${b.w}px`, height: `${b.h}px`, transform: `translate(${b.x}px, ${b.y}px)`, zIndex: '4' },
    `<svg width="${b.w}" height="${b.h}" viewBox="0 0 ${b.w} ${b.h}" style="overflow:visible">${lines.join('')}</svg>`,
  );
  if (cracks) {
    for (const pl of Array.from(cracks.querySelectorAll('polyline'))) {
      stage.animate(pl, [{ strokeDashoffset: crackLen * 3 }, { strokeDashoffset: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' });
    }
    stage.play(cracks, [{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 520 });
  }
  const scorch = stage.node({
    width: `${b.w}px`,
    height: `${b.h}px`,
    transform: `translate(${b.x}px, ${b.y}px)`,
    borderRadius: '8px',
    background: 'radial-gradient(ellipse 70% 70% at 50% 60%, rgba(255,170,80,0.75), rgba(120,30,10,0.65) 55%, rgba(20,8,6,0.85))',
    zIndex: '4',
    opacity: '0',
  });
  stage.play(scorch, [{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 0.9, offset: 0.55 }, { opacity: 0 }], { duration: 560 });
  if (ghost) {
    stage.play(
      ghost,
      [
        { transform: `translate(${b.x}px, ${b.y}px) scale(1)`, opacity: 1 },
        { transform: `translate(${b.x + 2}px, ${b.y}px) scale(1)`, opacity: 1, offset: 0.12 },
        { transform: `translate(${b.x - 2}px, ${b.y}px) scale(1)`, opacity: 1, offset: 0.24 },
        { transform: `translate(${b.x}px, ${b.y + 6}px) scale(0.93)`, opacity: 0 },
      ],
      { duration: 560, easing: 'ease-in' },
    );
  }
  burst(stage, { x: b.x + b.w / 2, y: b.y + b.h * 0.6 }, {
    count: 16,
    colors: ['#8a7f6c', '#5b534a', '#fb923c', '#fdba74', '#a8a29e'],
    size: [2.5, 5.5],
    dist: [20, 60],
    dur: [650, 1000],
    angle: -Math.PI / 2,
    spread: Math.PI * 0.8,
    gravity: -40,
    jitter: b.w * 0.4,
  });
}

/** A pennant that drops onto a Shrine and plants with a ring. */
export function plantBanner(stage: FxStage, at: Pt, color: string, glow: string): void {
  const w = 30;
  const h = 46;
  const svg = `<svg width="${w}" height="${h}" viewBox="0 0 30 46"><line x1="5" y1="2" x2="5" y2="45" stroke="#e8c97a" stroke-width="2.4" stroke-linecap="round"/><circle cx="5" cy="3" r="2.6" fill="#fff1c7"/><path d="M6.5 5 L28 10 L20 16.5 L28 23 L6.5 27 Z" fill="${color}" stroke="#fff1c7" stroke-width="1"/><path d="M14.5 11.5 l1.6 3.3 3.4.4-2.6 2.3.8 3.4-3.2-1.8-3.2 1.8.8-3.4-2.6-2.3 3.4-.4z" fill="#fff8e1"/></svg>`;
  const el = stage.node({ width: `${w}px`, height: `${h}px`, zIndex: '3', filter: `drop-shadow(0 0 6px ${glow})` }, svg);
  const x = at.x - 5;
  const y = at.y - h;
  stage.play(
    el,
    [
      { transform: `translate(${x}px, ${y - 70}px) rotate(-8deg)`, opacity: 0 },
      { transform: `translate(${x}px, ${y + 3}px) rotate(2deg)`, opacity: 1, offset: 0.22 },
      { transform: `translate(${x}px, ${y}px) rotate(0deg)`, opacity: 1, offset: 0.3 },
      { transform: `translate(${x}px, ${y}px) rotate(0deg)`, opacity: 1, offset: 0.82 },
      { transform: `translate(${x}px, ${y - 6}px) rotate(0deg)`, opacity: 0 },
    ],
    { duration: 1180, easing: 'ease-out' },
  );
  stage.at(260, () => {
    ring(stage, at, { w: 64, h: 22, color: glow, dur: 420, from: 0.2, to: 1.3 });
    burst(stage, at, { count: 8, colors: [glow, '#fff1c7'], size: [2.5, 4.5], dist: [14, 34], dur: [300, 500], angle: -Math.PI / 2, spread: Math.PI, jitter: 6 });
  });
}

/**
 * A straight beam of light from `a` to `b` that draws itself (scaleX), holds and
 * fades. Pure transform / opacity: the gradient lives on a static div.
 */
export function beam(
  stage: FxStage,
  a: Pt,
  b: Pt,
  o: { color: string; core?: string; width?: number; draw?: number; hold?: number; fade?: number; glow?: number; delay?: number; pattern?: 'solid' | 'chain' },
): void {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 2) return;
  const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  const w = o.width ?? 8;
  const core = o.core ?? '#ffffff';
  const draw = o.draw ?? 260;
  const hold = o.hold ?? 500;
  const fade = o.fade ?? 380;
  const total = draw + hold + fade;
  const mk = (h: number, background: string, shadow: string, opacity: number) => {
    const el = stage.node({
      width: `${len}px`,
      height: `${h}px`,
      borderRadius: `${h}px`,
      background,
      boxShadow: shadow,
      transformOrigin: '0 50%',
      transform: `translate(${a.x}px, ${a.y - h / 2}px) rotate(${ang}deg) scaleX(0)`,
      opacity: '0',
      zIndex: '3',
    });
    const tf = (sx: number) => `translate(${a.x}px, ${a.y - h / 2}px) rotate(${ang}deg) scaleX(${sx})`;
    stage.play(
      el,
      [
        { transform: tf(0), opacity: opacity },
        { transform: tf(1), opacity: opacity, offset: draw / total },
        { transform: tf(1), opacity: opacity, offset: (draw + hold) / total },
        { transform: tf(1), opacity: 0 },
      ],
      { duration: total, delay: o.delay ?? 0, easing: 'linear' },
    );
  };
  const glow = o.glow ?? w * 3;
  // Wide soft halo, then the bright beam itself.
  mk(glow, `linear-gradient(to bottom, transparent, ${o.color}66 50%, transparent)`, 'none', 0.85);
  const body =
    o.pattern === 'chain'
      ? `repeating-linear-gradient(90deg, ${core} 0 7px, ${o.color} 7px 9px, transparent 9px 12px)`
      : `linear-gradient(to bottom, ${o.color}00, ${o.color} 28%, ${core} 50%, ${o.color} 72%, ${o.color}00)`;
  mk(w, body, `0 0 ${Math.round(w * 1.6)}px ${o.color}`, 1);
}

/**
 * Triad Convergence: beams in the scorer's colour race from each Shrine crest
 * to the heart of the board, link the crests to each other, then erupt in a
 * radial bloom crowned by a turning ring of the three Shrine sigils.
 */
export function triadConvergence(
  stage: FxStage,
  o: { crests: Pt[]; sigils: Array<Element | null>; board: Box | null; color: string; core: string; glow: string; subtitle?: string },
): void {
  if (!stage.root || o.crests.length < 2) return;
  const pts = o.crests;
  const board = o.board;
  const heart = board ? { x: board.x + board.w / 2, y: board.y + board.h * 0.5 } : centerOf({ x: pts[0]!.x, y: pts[0]!.y, w: pts[pts.length - 1]!.x - pts[0]!.x, h: 200 });
  // 1. Crests flare and link to one another along the Shrine headers.
  for (const p of pts) {
    flash(stage, p, { size: 70, color: o.color, dur: 320 });
    ring(stage, p, { w: 54, h: 54, color: o.color, dur: 480, from: 0.3, to: 1.5, width: 3 });
  }
  for (let i = 0; i < pts.length - 1; i++) beam(stage, pts[i]!, pts[i + 1]!, { color: o.color, core: o.core, width: 7, draw: 220, hold: 820, fade: 420 });
  // 2. Each crest fires a thick beam into the heart of the board.
  pts.forEach((p, i) => beam(stage, p, heart, { color: o.color, core: o.core, width: 11, glow: 34, draw: 300, hold: 640, fade: 460, delay: 120 + i * 40 }));
  // 3. Radial bloom where they meet.
  const R = board ? Math.min(board.w, board.h) * 0.95 : 420;
  stage.at(440, () => {
    const bloom = stage.node({
      width: `${R}px`,
      height: `${R}px`,
      borderRadius: '50%',
      background: `radial-gradient(circle, ${o.core} 0%, ${o.color}dd 16%, ${o.glow.replace(/[\d.]+\)$/, '0.45)')} 38%, transparent 68%)`,
      mixBlendMode: 'screen',
      zIndex: '2',
      opacity: '0',
    });
    const tx = `translate(${heart.x - R / 2}px, ${heart.y - R / 2}px)`;
    stage.play(
      bloom,
      [
        { transform: `${tx} scale(0.15)`, opacity: 0 },
        { transform: `${tx} scale(0.7)`, opacity: 0.95, offset: 0.25 },
        { transform: `${tx} scale(1.2)`, opacity: 0 },
      ],
      { duration: 1000, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
    burst(stage, heart, { count: 22, colors: [o.color, o.core, '#ffffff'], size: [3, 7], dist: [50, 150], dur: [520, 900] });
    ring(stage, heart, { w: R * 0.55, h: R * 0.55, color: o.color, dur: 760, from: 0.2, to: 1.35, width: 4 });
  });
  // 4. A ring of the three Shrine sigils turns into place around the title.
  const sig = 54;
  const rx = 172;
  const ry = 88;
  stage.at(520, () => {
    const bw = rx * 2 + sig;
    const bh = ry * 2 + sig;
    const wrap = stage.node({ width: `${bw}px`, height: `${bh}px`, zIndex: '4', opacity: '0' });
    if (!wrap) return;
    const halo = document.createElement('div');
    Object.assign(halo.style, { position: 'absolute', left: `${sig / 2}px`, top: `${sig / 2}px`, width: `${rx * 2}px`, height: `${ry * 2}px`, borderRadius: '50%', border: `2px solid ${o.color}`, boxShadow: `0 0 18px ${o.color}, inset 0 0 18px ${o.color}`, opacity: '0.8' });
    wrap.appendChild(halo);
    o.sigils.forEach((src, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / Math.max(1, o.sigils.length);
      const cell = document.createElement('div');
      Object.assign(cell.style, {
        position: 'absolute',
        left: `${rx + Math.cos(angle) * rx}px`,
        top: `${ry + Math.sin(angle) * ry}px`,
        width: `${sig}px`,
        height: `${sig}px`,
        borderRadius: '50%',
        background: `radial-gradient(circle, rgba(10,8,14,0.94) 56%, ${o.color}66 72%, transparent 75%)`,
        boxShadow: `0 0 18px ${o.color}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      });
      if (src) {
        const clone = src.cloneNode(true) as SVGElement | HTMLElement;
        clone.removeAttribute('class');
        clone.setAttribute('aria-hidden', 'true');
        Object.assign((clone as HTMLElement).style, { width: '38px', height: '38px' });
        cell.appendChild(clone);
      }
      wrap.appendChild(cell);
    });
    const tx = `translate(${heart.x - bw / 2}px, ${heart.y - bh / 2}px)`;
    // Scale + fade only (an ellipse would visibly wobble if rotated).
    stage.play(
      wrap,
      [
        { transform: `${tx} scale(0.4)`, opacity: 0 },
        { transform: `${tx} scale(1.04)`, opacity: 1, offset: 0.26 },
        { transform: `${tx} scale(1)`, opacity: 1, offset: 0.8 },
        { transform: `${tx} scale(1.1)`, opacity: 0 },
      ],
      { duration: 1500, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
    // Title in the middle of the ring (replaces the UI banner in Full mode).
    const title = stage.node({ zIndex: '5', opacity: '0', textAlign: 'center', whiteSpace: 'nowrap' });
    if (!title) return;
    title.innerHTML = `<div style="font-family:var(--font-display);font-weight:800;font-size:24px;letter-spacing:0.14em;text-transform:uppercase;color:${o.core};text-shadow:0 0 14px ${o.color},0 0 30px ${o.color},0 2px 0 #1a0f02">Triad Convergence</div>${
      o.subtitle ? `<div style="margin-top:2px;font-size:12px;font-weight:600;color:${o.core};text-shadow:0 1px 2px #000,0 0 8px #000">${o.subtitle.replace(/[<>&]/g, '')}</div>` : ''
    }`;
    const tt = (sc: number) => `translate(${heart.x}px, ${heart.y}px) translate(-50%, -50%) scale(${sc})`;
    stage.play(
      title,
      [
        { transform: tt(0.7), opacity: 0 },
        { transform: tt(1.06), opacity: 1, offset: 0.2 },
        { transform: tt(1), opacity: 1, offset: 0.82 },
        { transform: tt(1.04), opacity: 0 },
      ],
      { duration: 1500, easing: 'ease-out' },
    );
  });
}

/** Tether: a glowing chain snaps taut from the Sanctum guardian to the Vanguard it shields. */
export function tetherChain(stage: FxStage, from: Box, to: Box, color = '#7dd3fc'): void {
  const a = centerOf(from);
  const b = centerOf(to);
  beam(stage, a, b, { color, core: '#f0f9ff', width: 6, glow: 22, draw: 140, hold: 420, fade: 260, pattern: 'chain' });
  ring(stage, a, { w: from.w * 0.7, h: from.w * 0.7, color, dur: 420, from: 0.3, to: 1.1, width: 2 });
  stage.at(130, () => {
    ring(stage, b, { w: to.w * 0.75, h: to.w * 0.75, color, dur: 380, from: 0.5, to: 1.15, width: 3 });
    flash(stage, b, { size: Math.min(90, to.w * 0.6), color: 'rgba(125,211,252,0.85)', dur: 240 });
  });
}

/** Resonance: the Shrine rings and the unit answers with concentric pulses. */
export function resonancePulse(stage: FxStage, head: Box | null, unit: Box | null, color = '#c4b5fd'): void {
  if (head) {
    boxGlow(stage, head, { color, radius: 8, dur: 620, strength: 20, fill: true });
    ring(stage, centerOf(head), { w: head.w * 0.7, h: head.h * 1.4, color, dur: 560, from: 0.4, to: 1.25, width: 2 });
  }
  if (unit) {
    const c = centerOf(unit);
    if (head) motes(stage, centerOf(head), c, { count: 4, color, core: '#faf5ff', dur: 380, stagger: 35, size: 6, spreadFrom: head.w * 0.2, lift: 10 });
    stage.at(300, () => {
      boxGlow(stage, unit, { color, dur: 560, strength: 20 });
      ring(stage, c, { w: unit.w * 0.6, h: unit.w * 0.6, color, dur: 520, from: 0.3, to: 1.3, width: 3 });
      burst(stage, c, { count: 8, colors: [color, '#faf5ff'], size: [2.5, 4.5], dist: [16, 40], dur: [380, 600] });
    });
    stage.at(460, () => ring(stage, c, { w: unit.w * 0.6, h: unit.w * 0.6, color, dur: 520, from: 0.3, to: 1.5, width: 2 }));
  }
}

/** Phase-coloured band of light sweeping across a box (Sundial advance). */
export function sweep(stage: FxStage, b: Box, color: string): void {
  const clip = stage.node({
    width: `${b.w}px`,
    height: `${b.h}px`,
    transform: `translate(${b.x}px, ${b.y}px)`,
    overflow: 'hidden',
    borderRadius: '14px',
    zIndex: '1',
  });
  if (!clip) return;
  const tint = document.createElement('div');
  Object.assign(tint.style, { position: 'absolute', inset: '0', background: `radial-gradient(ellipse 90% 80% at 50% 50%, ${color}40, ${color}10 70%)`, opacity: '0' });
  const band = document.createElement('div');
  const bw = b.w * 0.42;
  Object.assign(band.style, {
    position: 'absolute',
    top: '-10%',
    left: '0',
    width: `${bw}px`,
    height: '120%',
    background: `linear-gradient(100deg, transparent 0%, ${color}22 30%, ${color}88 50%, ${color}22 70%, transparent 100%)`,
    willChange: 'transform',
  });
  clip.append(tint, band);
  stage.animate(tint, [{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 820, fill: 'both' });
  stage.animate(band, [{ transform: `translateX(${-bw}px) skewX(-12deg)` }, { transform: `translateX(${b.w + bw}px) skewX(-12deg)` }], { duration: 760, easing: EASE_IN_OUT, fill: 'both' });
  stage.play(clip, [{ opacity: 1 }, { opacity: 1 }], { duration: 840 });
}

/** Element-level helpers (on real board elements, not overlay nodes). */
export function pop(stage: FxStage, el: Element | null, scale = 1.3, dur = 300): void {
  if (!el) return;
  stage.animate(el, [{ transform: 'scale(1)' }, { transform: `scale(${scale})`, offset: 0.35 }, { transform: 'scale(1)' }], { duration: dur, easing: 'ease-out', composite: 'add' });
}

export function shake(stage: FxStage, el: Element | null, amp = 4, dur = 240): void {
  if (!el) return;
  stage.animate(
    el,
    [
      { transform: 'translate(0, 0)' },
      { transform: `translate(${-amp}px, 1px)` },
      { transform: `translate(${amp}px, -1px)` },
      { transform: `translate(${-amp * 0.6}px, 0)` },
      { transform: `translate(${amp * 0.4}px, 0)` },
      { transform: 'translate(0, 0)' },
    ],
    { duration: dur, easing: 'ease-out', composite: 'add' },
  );
}

/** Lunge `el` toward `target` and back; impact lands at `impactAt` (0..1) of `dur`. */
export function lunge(stage: FxStage, el: HTMLElement | null, from: Pt, to: Pt, o: { dur: number; impactAt: number; reach?: number }): void {
  if (!el) return;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  const reach = Math.min(o.reach ?? 54, dist * 0.45);
  const ux = (dx / dist) * reach;
  const uy = (dy / dist) * reach;
  const prevZ = el.style.zIndex;
  el.style.zIndex = '26';
  const a = stage.animate(
    el,
    [
      { transform: 'translate(0, 0) scale(1)' },
      { transform: `translate(${-ux * 0.12}px, ${-uy * 0.12}px) scale(1.02)`, offset: o.impactAt * 0.35 },
      { transform: `translate(${ux}px, ${uy}px) scale(1.05)`, offset: o.impactAt },
      { transform: 'translate(0, 0) scale(1)' },
    ],
    { duration: o.dur, easing: 'cubic-bezier(0.4, 0, 0.3, 1)', composite: 'add' },
  );
  const restore = () => {
    el.style.zIndex = prevZ;
  };
  if (a) a.finished.then(restore, restore);
  else restore();
}

/** FLIP: element was at `from`, now laid out at its new place — glide it home. */
export function glideFrom(stage: FxStage, el: HTMLElement | null, from: Box, dur = 300): void {
  if (!el) return;
  const now = el.getBoundingClientRect();
  const dx = from.x - now.left;
  const dy = from.y - now.top;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
  stage.animate(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: dur, easing: EASE_OUT, composite: 'add' });
}

export function fadeIn(stage: FxStage, el: Element | null, o: { delay?: number; dur?: number; from?: string } = {}): void {
  if (!el) return;
  stage.animate(
    el,
    [
      { opacity: 0, transform: o.from ?? 'none' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: o.dur ?? 220, delay: o.delay ?? 0, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.25)', fill: 'backwards' },
  );
}
