// Cinderloom — battle animation preference ("Animations: Full / Reduced").
//
// Unset means "auto": follow the OS `prefers-reduced-motion` setting. The
// player's explicit choice is persisted in localStorage and wins over the OS.
import { useSyncExternalStore } from 'react';

export type AnimMode = 'full' | 'reduced';

const STORAGE_KEY = 'cinderloom.fx.animations';
const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

const listeners = new Set<() => void>();

function readPref(): AnimMode | null {
  try {
    const v = typeof window !== 'undefined' ? window.localStorage?.getItem(STORAGE_KEY) : null;
    return v === 'full' || v === 'reduced' ? v : null;
  } catch {
    return null;
  }
}

let pref: AnimMode | null = readPref();

function osPrefersReduced(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(REDUCE_QUERY).matches;
  } catch {
    return false;
  }
}

/** The effective animation mode right now. */
export function getAnimMode(): AnimMode {
  return pref ?? (osPrefersReduced() ? 'reduced' : 'full');
}

/** True when the player has picked a mode (false = following the OS setting). */
export function hasAnimPref(): boolean {
  return pref !== null;
}

export function setAnimMode(mode: AnimMode): void {
  pref = mode;
  try {
    window.localStorage?.setItem(STORAGE_KEY, mode);
  } catch {
    /* storage blocked — keep the in-memory choice */
  }
  for (const l of listeners) l();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  let mql: MediaQueryList | null = null;
  try {
    mql = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(REDUCE_QUERY) : null;
    mql?.addEventListener?.('change', cb);
  } catch {
    mql = null;
  }
  return () => {
    listeners.delete(cb);
    mql?.removeEventListener?.('change', cb);
  };
}

/** React hook: the effective animation mode, live-updating. */
export function useAnimMode(): AnimMode {
  return useSyncExternalStore(subscribe, getAnimMode, () => 'full' as AnimMode);
}
