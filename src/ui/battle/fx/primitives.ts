// Cinderloom — low-level FX primitives. Every effect is a short-lived absolutely
// positioned element inside the fixed overlay, animated with the Web Animations
// API on `transform` / `opacity` only (compositor-friendly, no layout work).
import type { Box } from './anchors';

export interface Pt {
  x: number;
  y: number;
}

/** Owns the overlay root, every live node, timer and animation of the director. */
export class FxStage {
  root: HTMLElement | null = null;
  /** Time scale: 1 = normal, 0.6 = AI at 2x. Applied to every delay/duration. */
  k = 1;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private anims = new Set<Animation>();
  private nodes = new Set<HTMLElement | SVGElement>();
  private particles = 0;
  static readonly MAX_PARTICLES = 220;

  /** Run `fn` after `ms` (scaled). */
  at(ms: number, fn: () => void): void {
    if (ms <= 0) {
      this.safe(fn);
      return;
    }
    const t = setTimeout(() => {
      this.timers.delete(t);
      this.safe(fn);
    }, ms * this.k);
    this.timers.add(t);
  }

  private safe(fn: () => void): void {
    try {
      fn();
    } catch {
      /* an effect must never break the game */
    }
  }

  /** Animate any element; durations/delays are scaled. Returns null if WAAPI is unavailable. */
  animate(el: Element, frames: Keyframe[], opts: KeyframeAnimationOptions & { duration: number }): Animation | null {
    if (typeof (el as HTMLElement).animate !== 'function') return null;
    try {
      const a = (el as HTMLElement).animate(frames, { ...opts, duration: opts.duration * this.k, delay: (Number(opts.delay) || 0) * this.k });
      this.anims.add(a);
      const done = () => this.anims.delete(a);
      a.finished.then(done, done);
      return a;
    } catch {
      return null;
    }
  }

  /** Create an overlay node (fixed-overlay viewport coordinates). */
  node(style: Partial<CSSStyleDeclaration>, html?: string): HTMLElement | null {
    if (!this.root) return null;
    const el = document.createElement('div');
    el.style.position = 'absolute';
    el.style.left = '0';
    el.style.top = '0';
    el.style.pointerEvents = 'none';
    el.style.willChange = 'transform, opacity';
    Object.assign(el.style, style);
    if (html) el.innerHTML = html;
    this.root.appendChild(el);
    this.nodes.add(el);
    return el;
  }

  /** Animate an overlay node, then remove it when the animation ends. */
  play(el: HTMLElement | SVGElement | null, frames: Keyframe[], opts: KeyframeAnimationOptions & { duration: number }): Animation | null {
    if (!el) return null;
    const a = this.animate(el, frames, { fill: 'both', ...opts });
    const rm = () => this.remove(el);
    if (a) a.finished.then(rm, rm);
    else this.remove(el);
    return a;
  }

  remove(el: HTMLElement | SVGElement): void {
    el.remove();
    this.nodes.delete(el);
  }

  adopt(el: HTMLElement | SVGElement): void {
    if (!this.root) return;
    this.root.appendChild(el);
    this.nodes.add(el);
  }

  /** Reserve particle budget; returns how many may actually spawn. */
  budget(want: number): number {
    const n = Math.max(0, Math.min(want, FxStage.MAX_PARTICLES - this.particles));
    this.particles += n;
    return n;
  }

  release(n: number): void {
    this.particles = Math.max(0, this.particles - n);
  }

  /** Jump everything to its end state: cancel timers, finish animations, drop overlay nodes. */
  settle(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    for (const a of [...this.anims]) {
      try {
        a.finish();
      } catch {
        try {
          a.cancel();
        } catch {
          /* ignore */
        }
      }
    }
    this.anims.clear();
    for (const n of this.nodes) n.remove();
    this.nodes.clear();
    this.particles = 0;
  }
}

// ---------------------------------------------------------------- geometry

export function quadPath(a: Pt, b: Pt, lift: number, steps = 8): Pt[] {
  const c = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - lift };
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
  }
  return out;
}

export function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export const centerOf = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** Strip ids, roles, test ids and FX anchors from a DOM clone so it can never be mistaken for the real thing. */
export function sanitizeClone(root: HTMLElement): HTMLElement {
  const all = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))];
  for (const el of all) {
    for (const attr of Array.from(el.attributes)) {
      const n = attr.name;
      if (n === 'id' || n === 'role' || n === 'tabindex' || n === 'title' || n.startsWith('data-') || n.startsWith('aria-')) el.removeAttribute(n);
    }
  }
  root.setAttribute('aria-hidden', 'true');
  // Drop looping state glows (filter animations are expensive on a moving clone).
  for (const el of all) {
    if (el.classList) for (const c of ['card-kindle', 'card-playable', 'card-selected', 'animate-target-pulse', 'fx-breathe', 'animate-ember-pulse']) el.classList.remove(c);
  }
  return root;
}
