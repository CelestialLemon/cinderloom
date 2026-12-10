// Public API of the Cinderloom UI layer (hub, draft, workshop, battlefield, shared components).
export { CardView, cardKeywords, glossaryTermsFor, type CardViewProps, type CardViewSize } from './components/CardView';
export {
  UiIcons,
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
  type UiIconProps,
} from './components/UiIcons';
export { OrderPill, type OrderPillProps } from './components/OrderPill';
export { RulesModal, type RulesModalProps } from './RulesModal';
export { TitleHub, TIER_META, type TitleHubProps } from './hub/TitleHub';
export { SanctumDraftScreen, type SanctumDraftScreenProps } from './draft/SanctumDraftScreen';
export { DeckWorkshopScreen, type DeckWorkshopScreenProps } from './workshop/DeckWorkshopScreen';
export {
  loadCustomDecks,
  saveCustomDeck,
  deleteCustomDeck,
  loadMatchHistory,
  recordMatchResult,
  getDefeatedWardenIds,
  loadLastSelection,
  saveLastSelection,
  makeId,
  type CustomDeck,
  type MatchRecord,
  type LastSelection,
} from './storage';
export { BattlefieldScreen, type BattlefieldScreenProps } from './battle/BattlefieldScreen';
export { SundialWidget, DIAL_RULES, DIAL_COLOR, type SundialWidgetProps } from './battle/SundialWidget';
export {
  UnitTile,
  CalloutTag,
  previewStrike,
  previewVolley,
  zenithBonus,
  type UnitTileProps,
  type UnitTargetKind,
  type UnitCallout,
  type CombatPreview,
} from './battle/UnitTile';
export { MulliganOverlay, type MulliganOverlayProps } from './battle/MulliganOverlay';
export { MatchSummaryModal, type MatchSummaryModalProps } from './battle/MatchSummaryModal';
export {
  describeEvents,
  accumulateStats,
  emptyStats,
  totalRadiance,
  indexInstances,
  posLabel,
  DIAL_LABEL,
  type ChronicleEntry,
  type ChronicleTone,
  type ChronicleBatch,
  type Callout,
  type UnitCalloutTone,
  type EnemyReveal,
  type MatchStats,
  type RadianceBreakdown,
  type DescribeOptions,
} from './battle/chronicle';
