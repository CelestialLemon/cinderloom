// Cinderloom — FX anchors. The Battlefield tags the DOM elements effects need
// to find (slots, unit tiles, hand cards, HUD counters) with `data-fx-*`
// attributes; the FX director reads their on-screen rects at play time. This
// keeps the presentation layer decoupled from component internals: a new card
// or effect only needs an anchor name to aim at.
import type { PlayerIndex, ShrineId, SlotId } from '../../../engine';

export type FxAnchor =
  | { kind: 'unit'; id: string }
  | { kind: 'slot'; owner: PlayerIndex; shrine: ShrineId; slot: SlotId }
  | { kind: 'hand'; id: string }
  | { kind: 'shrine'; shrine: ShrineId }
  | { kind: 'shrineHead'; shrine: ShrineId }
  | { kind: 'shrineCrest'; shrine: ShrineId }
  | { kind: 'radiance'; player: PlayerIndex }
  | { kind: 'radianceNum'; player: PlayerIndex }
  | { kind: 'loom'; player: PlayerIndex }
  | { kind: 'attune'; player: PlayerIndex; order: string }
  | { kind: 'origin'; player: PlayerIndex }
  | { kind: 'board' }
  | { kind: 'dial' };

/** Spreadable attribute objects for JSX: `<div {...fxAttr.slot(0, 'crown', 'vanguard')}>`. */
export const fxAttr = {
  unit: (id: string) => ({ 'data-fx-unit': id }),
  slot: (owner: PlayerIndex, shrine: ShrineId, slot: SlotId) => ({ 'data-fx-slot': `${owner}:${shrine}:${slot}` }),
  hand: (id: string) => ({ 'data-fx-hand': id }),
  shrine: (shrine: ShrineId) => ({ 'data-fx-shrine': shrine }),
  shrineHead: (shrine: ShrineId) => ({ 'data-fx-shrine-head': shrine }),
  shrineCrest: (shrine: ShrineId) => ({ 'data-fx-shrine-crest': shrine }),
  radiance: (player: PlayerIndex) => ({ 'data-fx-radiance': String(player) }),
  radianceNum: (player: PlayerIndex) => ({ 'data-fx-radiance-num': String(player) }),
  loom: (player: PlayerIndex) => ({ 'data-fx-loom': String(player) }),
  attune: (player: PlayerIndex, order: string) => ({ 'data-fx-attune': `${player}:${order}` }),
  origin: (player: PlayerIndex) => ({ 'data-fx-origin': String(player) }),
  board: () => ({ 'data-fx-board': '' }),
  dial: () => ({ 'data-fx-dial': '' }),
} as const;

const esc = (s: string): string => (typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(s) : s.replace(/["\\]/g, '\\$&'));

function selector(a: FxAnchor): string {
  switch (a.kind) {
    case 'unit':
      return `[data-fx-unit="${esc(a.id)}"]`;
    case 'slot':
      return `[data-fx-slot="${a.owner}:${a.shrine}:${a.slot}"]`;
    case 'hand':
      return `[data-fx-hand="${esc(a.id)}"]`;
    case 'shrine':
      return `[data-fx-shrine="${a.shrine}"]`;
    case 'shrineHead':
      return `[data-fx-shrine-head="${a.shrine}"]`;
    case 'shrineCrest':
      return `[data-fx-shrine-crest="${a.shrine}"]`;
    case 'radiance':
      return `[data-fx-radiance="${a.player}"]`;
    case 'radianceNum':
      return `[data-fx-radiance-num="${a.player}"]`;
    case 'loom':
      return `[data-fx-loom="${a.player}"]`;
    case 'attune':
      return `[data-fx-attune="${a.player}:${esc(a.order)}"]`;
    case 'origin':
      return `[data-fx-origin="${a.player}"]`;
    case 'board':
      return '[data-fx-board]';
    case 'dial':
      return '[data-fx-dial]';
  }
}

export function fxEl(a: FxAnchor): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>(selector(a));
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function boxOf(el: Element | null | undefined): Box | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

export function fxBox(a: FxAnchor): Box | null {
  return boxOf(fxEl(a));
}

export const center = (b: Box): { x: number; y: number } => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
