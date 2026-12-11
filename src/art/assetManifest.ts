// Sunstone Agora production asset manifest.
//
// Nano Banana 3 generated card frescoes, warden portraits, world plates and
// shrine art live under `${import.meta.env.BASE_URL}assets/sunstone/`. The
// manifests below start empty and are populated as assets are produced; the
// helpers resolve a stored path against the deploy base so GitHub Pages
// subpath builds (`/cinderloom/main/`, `/cinderloom/dev/`) work unchanged.
import type { ShrineId } from '../engine';

/** Root folder (relative to the deploy base) holding all Sunstone art. */
const SUNSTONE_ASSET_ROOT = 'assets/sunstone/';

/** Card fresco art keyed by card id. Populated as Nano Banana 3 renders WebP/PNG. */
export const SUNSTONE_CARD_ART: Partial<Record<string, string>> = {
  // Mythics — all 10 registered.
  'gild-solenne-gilt-sovereign': 'cards/gild-solenne-gilt-sovereign.webp',
  'gild-seraph-of-ninefold-bells': 'cards/gild-seraph-of-ninefold-bells.webp',
  'pyre-ignatra-crucible-queen': 'cards/pyre-ignatra-crucible-queen.webp',
  'pyre-vorrak-ember-tithe': 'cards/pyre-vorrak-ember-tithe.webp',
  'tide-ilvessa-mirror-of-ages': 'cards/tide-ilvessa-mirror-of-ages.webp',
  'tide-drowned-chronarch': 'cards/tide-drowned-chronarch.webp',
  'thorn-maelith-heart-of-thicket': 'cards/thorn-maelith-heart-of-thicket.webp',
  'thorn-thrumgarde-briar-colossus': 'cards/thorn-thrumgarde-briar-colossus.webp',
  'unb-ossery-last-prism': 'cards/unb-ossery-last-prism.webp',
  'unb-gnomon-engine': 'cards/unb-gnomon-engine.webp',
  // Turn-1 Furnace Blitz starter-deck staples.
  'pyre-kilnspark-imp': 'cards/pyre-kilnspark-imp.webp',
  'pyre-bellows-runner': 'cards/pyre-bellows-runner.webp',
  'unb-relic-hound': 'cards/unb-relic-hound.webp',
  'pyre-flarecallers-bolt': 'cards/pyre-flarecallers-bolt.webp',
  'pyre-smelters-offering': 'cards/pyre-smelters-offering.webp',
  'pyre-ashbrand-hurler': 'cards/pyre-ashbrand-hurler.webp',
};

/** Warden portrait art keyed by warden id. */
export const SUNSTONE_WARDEN_ART: Partial<Record<string, string>> = {
  vaelen: 'wardens/vaelen.webp',
  sera: 'wardens/sera.webp',
  oren: 'wardens/oren.webp',
  malakor: 'wardens/malakor.webp',
  player: 'wardens/player.webp',
};

/** World / hub plates. */
export const SUNSTONE_WORLD_ART: {
  hubHero?: string;
  battleFloor?: string;
  trialMap?: string;
  cardBack?: string;
  sundialPlate?: string;
} = {
  hubHero: 'world/hub-hero.webp',
  battleFloor: 'world/battle-floor.webp',
  trialMap: 'world/trial-map.webp',
};

/** Shrine art keyed by shrine id. */
export const SUNSTONE_SHRINE_ART: Partial<Record<ShrineId, string>> = {
  verdant: 'shrines/verdant.webp',
  crown: 'shrines/crown.webp',
  cinder: 'shrines/cinder.webp',
};

/**
 * Join a Sunstone asset path with the deploy base.
 *
 * `import.meta.env.BASE_URL` is the Vite base (`./` locally, `/cinderloom/main/`
 * on the production Pages build). The result is a root-relative-or-relative URL
 * that works from any subpath. Returns `null` for an empty path.
 */
export function resolveSunstoneAsset(path?: string): string | null {
  if (!path) return null;
  const base = import.meta.env.BASE_URL ?? '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const clean = path.replace(/^\/+/, '');
  return `${normalizedBase}${SUNSTONE_ASSET_ROOT}${clean}`;
}

/** Resolve the card fresco for a card id, or `null` when none is registered. */
export function getCardArtAsset(cardId: string): string | null {
  return resolveSunstoneAsset(SUNSTONE_CARD_ART[cardId]);
}

/** Resolve the warden portrait for a warden id, or `null` when none is registered. */
export function getWardenArtAsset(wardenId: string): string | null {
  return resolveSunstoneAsset(SUNSTONE_WARDEN_ART[wardenId]);
}

/** Resolve the shrine art for a shrine id, or `null` when none is registered. */
export function getShrineArtAsset(shrineId: ShrineId): string | null {
  return resolveSunstoneAsset(SUNSTONE_SHRINE_ART[shrineId]);
}