// Cinderloom — opening-hand mulligan overlay shown over the Battlefield.
import { useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { MAX_LOOM_CAP, getCard, type CardInstance, type MatchModifiers, type PlayerIndex, type Warden } from '../../engine';
import { WardenPortraitSvg } from '../../art';
import { soundEngine } from '../../audio';
import { CardView } from '../components/CardView';
import { openingHandTipLead } from './coach';

export interface MulliganOverlayProps {
  hand: readonly CardInstance[];
  warden: Warden;
  /** The local player's seat (decides the first-turn hand size in the tip). */
  seat?: PlayerIndex;
  /** Match modifiers (Trial relics / Ascendant can add opening cards). */
  modifiers?: MatchModifiers;
  /** Instance ids to redraw (empty = keep all). */
  onConfirm: (redrawIds: string[]) => void;
}

// The 'library' CardView is a fixed 184×264 frame; it is scaled down to fit.
const CARD_W = 184;
const CARD_H = 264;
const GAP = 12;
/** Vertical space used by everything except the cards (header, hint, tip, button, gaps, padding). */
const CHROME_H = 300;
/** px-6 padding plus the panel border, with a little slack so a full row never wraps. */
const PANEL_PAD_X = 56;
const MAX_PANEL_W = 1240;

export interface HandLayout {
  scale: number;
  perRow: number;
  panelW: number;
}

/**
 * Fit up to 7 opening cards in the overlay: one row while the cards stay readable
 * (scale ≥ 0.6), otherwise two rows. Never taller than the area, so the Keep button
 * stays on screen at 1280×720.
 */
export function layoutHand(count: number, areaW: number, areaH: number): HandLayout {
  const n = Math.max(1, count);
  const innerW = Math.min(MAX_PANEL_W, areaW - 32) - PANEL_PAD_X;
  const availH = Math.max(120, areaH - 32 - CHROME_H);
  const fit = (perRow: number, rows: number) => Math.min(1, (innerW - GAP * (perRow - 1)) / (CARD_W * perRow), (availH - GAP * (rows - 1)) / (CARD_H * rows));
  let perRow = n;
  let scale = fit(n, 1);
  if (scale < 0.6 && n > 3) {
    const two = Math.ceil(n / 2);
    const s2 = fit(two, 2);
    if (s2 > scale) {
      perRow = two;
      scale = s2;
    }
  }
  scale = Math.max(0.42, scale);
  const rowW = perRow * CARD_W * scale + GAP * (perRow - 1);
  return { scale, perRow, panelW: Math.max(640, Math.min(MAX_PANEL_W, rowW + PANEL_PAD_X)) };
}

export function MulliganOverlay({ hand, warden, seat = 0, modifiers, onConfirm }: MulliganOverlayProps): ReactElement {
  const [marked, setMarked] = useState<ReadonlySet<string>>(() => new Set());
  const rootRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<{ w: number; h: number }>(() => (typeof window === 'undefined' ? { w: 1440, h: 900 } : { w: window.innerWidth, h: window.innerHeight }));
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setArea({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  const { scale, perRow, panelW } = layoutHand(hand.length, area.w, area.h);
  const compact = area.h < 800;

  const toggle = (id: string) => {
    soundEngine.play('uiClick');
    setMarked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const confirm = () => {
    soundEngine.resume();
    soundEngine.play('cardDraw');
    onConfirm(hand.filter((c) => marked.has(c.instanceId)).map((c) => c.instanceId));
  };

  return (
    <div ref={rootRef} className="absolute inset-0 z-50 flex animate-fade-in items-center justify-center bg-black/70 p-4 backdrop-blur-[3px]" role="dialog" aria-modal="true" aria-label="Mulligan">
      <div
        className={`panel-brass flex max-h-full w-full animate-pop-in flex-col items-center overflow-y-auto rounded-2xl px-6 ${compact ? 'gap-3 py-4' : 'gap-4 py-5'}`}
        style={{ maxWidth: panelW }}
        data-testid="mulligan-panel"
      >
        <div className="flex w-full items-center gap-3">
          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-amber-200/50">
            <WardenPortraitSvg warden={warden.id} className="h-full w-full" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl font-bold tracking-widest text-gilded uppercase">Opening Hand</h2>
            <p className="font-lore text-[14px] text-[#cfc3aa] italic">
              {warden.name}: “{warden.quotes.greeting}”
            </p>
          </div>
        </div>
        <p className="text-[13px] text-[#b5a890]">Click any card to mark it for a redraw. Marked cards are shuffled back and replaced.</p>
        <div className="flex flex-wrap justify-center" style={{ gap: GAP, maxWidth: perRow * CARD_W * scale + GAP * (perRow - 1) + 1 }} data-testid="mulligan-hand">
          {hand.map((c) => {
            const card = getCard(c.cardId);
            const swap = marked.has(c.instanceId);
            return (
              <div key={c.instanceId} className="relative shrink-0" style={{ width: CARD_W * scale, height: CARD_H * scale }}>
                <div className="absolute top-0 left-0" style={{ width: CARD_W, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
                  <CardView
                    card={card}
                    size="library"
                    selected={!swap}
                    disabled={swap}
                    onClick={() => toggle(c.instanceId)}
                    className={swap ? '!opacity-60' : ''}
                  />
                </div>
                {swap && (
                  <span className="pointer-events-none absolute top-1/2 left-1/2 z-30 -translate-x-1/2 -translate-y-1/2 -rotate-12 rounded-lg border-2 border-orange-200 bg-gradient-to-b from-orange-500 to-rose-700 px-3 py-1 font-display text-lg font-bold tracking-widest text-white uppercase shadow-[0_0_24px_rgba(249,115,22,0.8)]">
                    ⟲ Swap
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div className="w-full max-w-[880px] rounded-lg border border-orange-400/30 bg-orange-500/10 px-3 py-2 text-[12px] leading-snug text-orange-50/90">
          <span className="font-display font-bold text-orange-300">Tip · </span>
          {openingHandTipLead(seat, modifiers)} Once per turn you may <span className="font-semibold text-orange-200">Kindle</span> any card
          from hand for +1 max Loom (up to {MAX_LOOM_CAP}), +1 Attunement in its Order and its Kindle Echo — great for cards you can't use yet.
        </div>
        <button type="button" onClick={confirm} className="btn-ember rounded-xl px-10 py-2.5 font-display text-base font-bold tracking-[0.14em] uppercase">
          {marked.size === 0 ? 'Keep All' : `Confirm Mulligan (${marked.size})`}
        </button>
      </div>
    </div>
  );
}

export default MulliganOverlay;
