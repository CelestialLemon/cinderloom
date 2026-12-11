import type { ReactElement } from 'react';
import type { Order } from '../../engine';
import { ORDER_META, OrderEmblemSvg } from '../../art';

export interface OrderPillProps {
  order: Order;
  size?: 'xs' | 'sm' | 'md';
  /** Hide the text label and show only the emblem. */
  iconOnly?: boolean;
  className?: string;
}

const SIZES = {
  xs: { pad: 'gap-1 px-1.5 py-0.5 text-[10px]', icon: 'h-3 w-3' },
  sm: { pad: 'gap-1.5 px-2 py-0.5 text-[11px]', icon: 'h-3.5 w-3.5' },
  md: { pad: 'gap-2 px-2.5 py-1 text-xs', icon: 'h-4.5 w-4.5' },
} as const;

/** Compact Order badge: sunlit marble stone pill with a crisp Order emblem and dark umber Cinzel text. */
export function OrderPill({ order, size = 'sm', iconOnly = false, className = '' }: OrderPillProps): ReactElement {
  const meta = ORDER_META[order];
  const s = SIZES[size];
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border font-display font-semibold tracking-wide whitespace-nowrap ${s.pad} ${iconOnly ? 'px-1!' : ''} ${className}`}
      style={{
        borderColor: `${meta.primary}66`,
        background: 'linear-gradient(180deg, #FBF8F1 0%, #F6F0E4 100%)',
        color: '#3B2A1E',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.7), 0 1px 3px -1px rgba(90,60,30,0.25)',
      }}
      title={`${meta.name} — ${meta.tagline}`}
    >
      <OrderEmblemSvg order={order} className={s.icon} />
      {!iconOnly && <span>{meta.name}</span>}
    </span>
  );
}

export default OrderPill;