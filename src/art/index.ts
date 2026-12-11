// Public API of the Cinderloom procedural art system.
export { CardArtSvg, resolveMotif, type CardArtSvgProps } from './CardArtSvg';
export { MOTIFS, MOTIF_KEYS, hasMotif, type MotifCtx, type MotifRenderer } from './motifs';
export { WardenPortraitSvg, WARDEN_PORTRAIT_IDS, type WardenPortraitId, type WardenPortraitSvgProps } from './WardenPortraitSvg';
export { ShrineCrestSvg, SHRINE_COLORS, type ShrineCrestSvgProps } from './ShrineCrestSvg';
export { OrderEmblemSvg, ORDER_META, type OrderMeta, type OrderEmblemSvgProps } from './OrderEmblemSvg';
export {
  KeywordIconSvg,
  DialPhaseIconSvg,
  RadianceIconSvg,
  LoomIconSvg,
  KEYWORD_LABELS,
  PHASE_COLOR,
  type KeywordIconSvgProps,
  type DialPhaseIconSvgProps,
} from './KeywordIconSvg';
export { ORDER_SCENE, type SceneTheme } from './palette';
export {
  SUNSTONE_CARD_ART,
  SUNSTONE_WARDEN_ART,
  SUNSTONE_WORLD_ART,
  SUNSTONE_SHRINE_ART,
  resolveSunstoneAsset,
  getCardArtAsset,
  getWardenArtAsset,
  getShrineArtAsset,
} from './assetManifest';
export { sanitizeId, useScopedIds } from './svgUtils';
