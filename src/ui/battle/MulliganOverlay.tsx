// Cinderloom — opening-hand mulligan overlay shown over the Battlefield.
import { useState, type ReactElement } from 'react';
import { MAX_LOOM_CAP, OPENING_HAND, getCard, type CardInstance, type Warden } from '../../engine';
import { WardenPortraitSvg } from '../../art';
import { soundEngine } from '../../audio';
import { CardView } from '../components/CardView';

export interface MulliganOverlayProps {
  hand: readonly CardInstance[];
  warden: Warden;
  /** Instance ids to redraw (empty = keep all). */
  onConfirm: (redrawIds: string[]) => void;
}

export function MulliganOverlay({ hand, warden, onConfirm }: MulliganOverlayProps): ReactElement {
  const [marked, setMarked] = useState<ReadonlySet<string>>(() => new Set());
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
    <div className="absolute inset-0 z-50 flex animate-fade-in items-center justify-center bg-black/70 p-4 backdrop-blur-[3px]" role="dialog" aria-modal="true" aria-label="Mulligan">
      <div className="panel-brass flex max-h-full w-full max-w-[880px] animate-pop-in flex-col items-center gap-4 overflow-y-auto rounded-2xl px-6 py-5">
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
        <div className="flex flex-wrap justify-center gap-3">
          {hand.map((c) => {
            const card = getCard(c.cardId);
            const swap = marked.has(c.instanceId);
            return (
              <div key={c.instanceId} className="relative">
                <CardView
                  card={card}
                  size="library"
                  selected={!swap}
                  disabled={swap}
                  onClick={() => toggle(c.instanceId)}
                  className={swap ? '!opacity-60' : ''}
                />
                {swap && (
                  <span className="pointer-events-none absolute top-1/2 left-1/2 z-30 -translate-x-1/2 -translate-y-1/2 -rotate-12 rounded-lg border-2 border-orange-200 bg-gradient-to-b from-orange-500 to-rose-700 px-3 py-1 font-display text-lg font-bold tracking-widest text-white uppercase shadow-[0_0_24px_rgba(249,115,22,0.8)]">
                    ⟲ Swap
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div className="w-full rounded-lg border border-orange-400/30 bg-orange-500/10 px-3 py-2 text-[12px] leading-snug text-orange-50/90">
          <span className="font-display font-bold text-orange-300">Tip · </span>
          You start Turn 1 with {OPENING_HAND[0]} cards and 1 Loom. Once per turn you may <span className="font-semibold text-orange-200">Kindle</span> any card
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
