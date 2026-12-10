// Seeded deterministic PRNG (mulberry32). State is a single uint32 so it can
// live inside the serialisable GameState.

/** Advance a mulberry32 state. Returns [float in [0,1), next state]. */
export function mulberry32Step(state: number): [number, number] {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

/** Normalise any number into a uint32 seed. */
export function normalizeSeed(seed: number): number {
  return (Math.floor(seed) >>> 0) ^ 0x9e3779b9;
}

/** Standalone stateful generator (handy for AI / tooling outside the engine). */
export function mulberry32(seed: number): () => number {
  let state = normalizeSeed(seed);
  return () => {
    const [value, next] = mulberry32Step(state);
    state = next;
    return value;
  };
}

/** Holder for in-state randomness. */
export interface RngHolder {
  rngState: number;
}

export function nextFloat(holder: RngHolder): number {
  const [value, next] = mulberry32Step(holder.rngState);
  holder.rngState = next;
  return value;
}

export function nextInt(holder: RngHolder, maxExclusive: number): number {
  return Math.floor(nextFloat(holder) * maxExclusive);
}

/** Fisher–Yates shuffle in place using the holder's RNG. */
export function shuffleInPlace<T>(holder: RngHolder, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = nextInt(holder, i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}
