// Cinderloom — crisp, consistent inline UI icons (currentColor, 24×24 grid).
// Replaces OS colour emoji so every platform renders the same gilded glyphs.
import type { ReactElement, ReactNode, SVGProps } from 'react';

export interface UiIconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  /** Accessible name. When omitted the icon is decorative (aria-hidden). */
  title?: string;
}

function Icon({ title, className = 'h-4 w-4', children, ...rest }: UiIconProps & { children: ReactNode }): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`inline-block shrink-0 align-[-0.15em] ${className}`}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
      {...rest}
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

export function FlameIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path
        d="M12 2.5c.6 3.1 2.6 4.6 4.1 6.6 1.3 1.7 2 3.4 2 5.3A6.1 6.1 0 0 1 12 20.5a6.1 6.1 0 0 1-6.1-6.1c0-2.3 1.1-4 2.6-5.4.2 1.6.9 2.7 2 3.3-.3-3.6.3-6.6 1.5-9.8Z"
        fill="currentColor"
        fillOpacity={0.22}
      />
      <path d="M12 20.5c-1.8 0-3-1.3-3-2.9 0-1.5 1-2.4 2-3.4.2 1 .7 1.5 1.3 1.8.6-.9 1.4-1.6 1.7-3 1 1.2 1.9 2.6 1.9 4.4 0 1.7-1.6 3.1-3.9 3.1Z" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function SearchIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5.5 5.5" strokeWidth={2.4} />
      <path d="M8 8.6a3 3 0 0 1 2.4-1.4" opacity={0.6} />
    </Icon>
  );
}

export function SoundOnIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" fillOpacity={0.25} />
      <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
      <path d="M18 6.5a7.8 7.8 0 0 1 0 11" />
    </Icon>
  );
}

export function SoundLowIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" fillOpacity={0.25} />
      <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
    </Icon>
  );
}

export function SoundMutedIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" fillOpacity={0.25} />
      <path d="m16 9.5 5 5M21 9.5l-5 5" />
    </Icon>
  );
}

export function DiceIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <rect x="4" y="4" width="16" height="16" rx="3.5" fill="currentColor" fillOpacity={0.15} />
      <circle cx="8.5" cy="8.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="8.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="15.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="15.5" r="1.3" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function SaveIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M5 4h11.5L20 7.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" fill="currentColor" fillOpacity={0.15} />
      <path d="M8 4v5h7V4" />
      <rect x="7.5" y="13" width="9" height="7" rx="0.5" />
    </Icon>
  );
}

export function SwordIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M20 4v3.5L10.5 17 7 13.5 16.5 4Z" fill="currentColor" fillOpacity={0.2} />
      <path d="m5 12 7 7" strokeWidth={2.2} />
      <path d="m6.5 17.5-2.5 2.5" strokeWidth={2.4} />
    </Icon>
  );
}

export function BowIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M6 3.5c7 1.5 13 7.5 14.5 14.5" />
      <path d="M6 3.5 20.5 18" strokeWidth={1.1} opacity={0.75} />
      <path d="M3.5 20.5 15 9" />
      <path d="M15 9h-3.6M15 9v3.6" />
      <path d="m3.5 20.5 2-.4M3.5 20.5l.4-2" />
    </Icon>
  );
}

export function HeartIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" fill="currentColor" fillOpacity={0.3} />
    </Icon>
  );
}

export function ShieldIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M12 3 19.5 6v5.5c0 4.6-3.2 8-7.5 9.5-4.3-1.5-7.5-4.9-7.5-9.5V6Z" fill="currentColor" fillOpacity={0.22} />
      <path d="M12 6.5v11" opacity={0.6} />
    </Icon>
  );
}

export function CrownIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M3.5 17.5 2.8 7.5l5.2 4.2L12 4.5l4 7.2 5.2-4.2-.7 10Z" fill="currentColor" fillOpacity={0.3} />
      <path d="M4 20.5h16" />
    </Icon>
  );
}

export function ScrollIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M6.5 4h11a2 2 0 0 1 2 2v1.5h-3.5" />
      <path d="M16 6v12a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 3 18v-1.5h9.5V18a2.5 2.5 0 0 0 2.5 2.5" fill="currentColor" fillOpacity={0.15} />
      <path d="M6.5 4A2 2 0 0 0 4.5 6v10.5" />
      <path d="M8 9h5M8 12.5h5" opacity={0.7} />
    </Icon>
  );
}

export function SparkIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M12 2.5c.8 4.6 2.6 6.9 9.5 9.5-6.9 2.6-8.7 4.9-9.5 9.5-.8-4.6-2.6-6.9-9.5-9.5 6.9-2.6 8.7-4.9 9.5-9.5Z" fill="currentColor" fillOpacity={0.85} strokeWidth={1.2} />
    </Icon>
  );
}

export function PinIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M9 3.5h6l-1 5 3.5 3.5h-11L10 8.5Z" fill="currentColor" fillOpacity={0.25} />
      <path d="M12 12v8.5" />
    </Icon>
  );
}

export function PlayIcon(p: UiIconProps): ReactElement {
  return (
    <Icon {...p}>
      <path d="M7 4.5v15l12-7.5Z" fill="currentColor" fillOpacity={0.85} />
    </Icon>
  );
}

export const UiIcons = {
  FlameIcon,
  SearchIcon,
  SoundOnIcon,
  SoundLowIcon,
  SoundMutedIcon,
  DiceIcon,
  SaveIcon,
  SwordIcon,
  BowIcon,
  HeartIcon,
  ShieldIcon,
  CrownIcon,
  ScrollIcon,
  SparkIcon,
  PinIcon,
  PlayIcon,
} as const;

export default UiIcons;
