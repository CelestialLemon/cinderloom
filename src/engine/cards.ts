// Cinderloom launch catalog: 60 original cards (12 per Order).
//
// Text conventions (see RULES_GLOSSARY):
// - "highest Power" / "lowest Vitality" ties are broken by board order:
//   Verdant Cairn → Crown Spire → Cinder Vault, Vanguard before Sanctum.
// - "this turn" effects expire at end of turn.
// - A targeted Deploy effect with no legal target does nothing.

import {
  buffUnit,
  dealDamage,
  drawCards,
  findUnit,
  freezeUnit,
  gainLoom,
  gainRadiance,
  gainSurge,
  grantKeyword,
  healUnit,
  listUnits,
  opponentOf,
  pickHighestPower,
  pickLowestVitality,
  returnUnitToHand,
  displaceUnit,
  sanctums,
  tempBuffUnit,
  turnDial,
  unitsAtShrine,
  vanguards,
} from './effects';
import type {
  ArtSpec,
  CardDef,
  CardEffect,
  CardEffects,
  CardSet,
  DialPhase,
  EffectContext,
  Keyword,
  Order,
  PlayerIndex,
  Rarity,
  ShrineId,
  TargetSpec,
} from './types';
import { SHRINE_NAMES } from './types';

export const RULES_GLOSSARY: Readonly<Record<string, string>> = {
  Swift: 'Can act on the turn it is deployed.',
  Volley: 'Can Volley: deal damage equal to its Power to any enemy unit at the same Shrine, with no counter-damage.',
  Armor: 'Reduces each instance of incoming damage by N (minimum 0).',
  Aegis: 'Prevents the first instance of damage that would reach this unit, then Aegis is removed.',
  Quickblade: 'When this unit Strikes it deals damage first; if the defender dies it takes no counter-damage.',
  Stalwart: 'Cannot be Frozen, moved or returned to hand by enemy effects.',
  Freeze: 'A Frozen unit stays exhausted during its owner\'s next turn.',
  Deploy: 'Triggers when the unit is played from hand. With no legal target, a targeted Deploy does nothing.',
  Channel: 'Action for a Ready Sanctum unit. Without a printed Channel, it empowers the friendly Vanguard at its Shrine.',
  'On Dial Turn': 'Triggers whenever the Sundial turns forward one phase.',
  'On Turn Start': "Triggers at the start of its owner's turn.",
  'On Death': 'Triggers when the unit dies.',
  'Kindle Echo': 'Triggers when the card is Kindled from hand.',
  Tether: 'While this unit is in a Sanctum, damage that would be dealt to the friendly Vanguard at its Shrine is dealt to this unit instead (its own Armor and Aegis apply).',
  Resonance: 'Triggers at the end of your turn if you control this unit\'s Shrine (after that Shrine scores and its Blessing resolves).',
  'Tie-breaks': 'Ties for "highest Power" or "lowest Vitality" go to the leftmost unit (Verdant → Crown → Cinder, Vanguard before Sanctum).',
};

// ---------------------------------------------------------------- Kindle Echo library

interface Echo {
  kindleText: string;
  kindleEcho: CardEffect;
}

const echo = {
  damageTopEnemyVanguard: (n: number): Echo => ({
    kindleText: `Deal ${n} damage to the enemy Vanguard with the highest Power.`,
    kindleEcho: (ctx, { player }) => {
      const t = pickHighestPower(vanguards(ctx.state, opponentOf(player)));
      if (t) dealDamage(ctx, t.instanceId, n);
    },
  }),
  damageTopEnemySanctum: (n: number): Echo => ({
    kindleText: `Deal ${n} damage to the enemy Sanctum unit with the highest Power.`,
    kindleEcho: (ctx, { player }) => {
      const t = pickHighestPower(sanctums(ctx.state, opponentOf(player)));
      if (t) dealDamage(ctx, t.instanceId, n);
    },
  }),
  damageEachEnemyVanguard: (n: number): Echo => ({
    kindleText: `Deal ${n} damage to each enemy Vanguard.`,
    kindleEcho: (ctx, { player }) => {
      for (const u of vanguards(ctx.state, opponentOf(player))) dealDamage(ctx, u.instanceId, n);
    },
  }),
  freezeTopEnemyVanguard: (): Echo => ({
    kindleText: 'Freeze the enemy Vanguard with the highest Power.',
    kindleEcho: (ctx, { player }) => {
      const t = pickHighestPower(vanguards(ctx.state, opponentOf(player)));
      if (t) freezeUnit(ctx, t.instanceId, player);
    },
  }),
  surge: (n: number): Echo => ({
    kindleText: `Gain +${n} Loom next turn.`,
    kindleEcho: (ctx, { player }) => gainSurge(ctx, player, n),
  }),
  draw: (n: number): Echo => ({
    kindleText: n === 1 ? 'Draw a card.' : `Draw ${n} cards.`,
    kindleEcho: (ctx, { player }) => drawCards(ctx, player, n),
  }),
  radiance: (n: number): Echo => ({
    kindleText: `Gain ${n} Radiance.`,
    kindleEcho: (ctx, { player }) => gainRadiance(ctx, player, n, 'ability'),
  }),
  healLowest: (n: number): Echo => ({
    kindleText: `Heal ${n} Vitality on the friendly unit with the lowest Vitality.`,
    kindleEcho: (ctx, { player }) => {
      const t = pickLowestVitality(listUnits(ctx.state, player));
      if (t) healUnit(ctx, t.instanceId, n);
    },
  }),
  growLowest: (n: number): Echo => ({
    kindleText: `The friendly unit with the lowest Vitality gains +${n} Vitality.`,
    kindleEcho: (ctx, { player }) => {
      const t = pickLowestVitality(listUnits(ctx.state, player));
      if (t) buffUnit(ctx, t.instanceId, 0, n);
    },
  }),
  healVanguards: (n: number): Echo => ({
    kindleText: `Heal ${n} Vitality on each friendly Vanguard.`,
    kindleEcho: (ctx, { player }) => {
      for (const u of vanguards(ctx.state, player)) healUnit(ctx, u.instanceId, n);
    },
  }),
  vanguardsTempPower: (n: number): Echo => ({
    kindleText: `Your Vanguards gain +${n} Power this turn.`,
    kindleEcho: (ctx, { player }) => {
      for (const u of vanguards(ctx.state, player)) tempBuffUnit(ctx, u.instanceId, n);
    },
  }),
  vanguardsTempArmor: (n: number): Echo => ({
    kindleText: `Your Vanguards gain +${n} Armor this turn.`,
    kindleEcho: (ctx, { player }) => {
      for (const u of vanguards(ctx.state, player)) tempBuffUnit(ctx, u.instanceId, 0, 0, n);
    },
  }),
  topVanguardTempPower: (n: number): Echo => ({
    kindleText: `Your Vanguard with the highest Power gains +${n} Power this turn.`,
    kindleEcho: (ctx, { player }) => {
      const t = pickHighestPower(vanguards(ctx.state, player));
      if (t) tempBuffUnit(ctx, t.instanceId, n);
    },
  }),
  shrineTempPower: (shrine: ShrineId, n: number): Echo => ({
    kindleText: `Your units at ${SHRINE_NAMES[shrine]} gain +${n} Power this turn.`,
    kindleEcho: (ctx, { player }) => {
      for (const u of unitsAtShrine(ctx.state, player, shrine)) tempBuffUnit(ctx, u.instanceId, n);
    },
  }),
  aegisTopVanguard: (): Echo => ({
    kindleText: 'Your Vanguard with the highest Power gains Aegis.',
    kindleEcho: (ctx, { player }) => {
      const t = pickHighestPower(vanguards(ctx.state, player));
      if (t) grantKeyword(ctx, t.instanceId, 'aegis');
    },
  }),
  turnDial: (): Echo => ({
    kindleText: 'Turn the Sundial forward one phase.',
    kindleEcho: (ctx) => turnDial(ctx),
  }),
  duskTithe: (): Echo => ({
    kindleText: 'If the Sundial is at Eclipse, gain 1 Radiance. Otherwise, gain +1 Loom next turn.',
    kindleEcho: (ctx, { player }) => {
      if (ctx.state.dial === 'eclipse') gainRadiance(ctx, player, 1, 'ability');
      else gainSurge(ctx, player, 1);
    },
  }),
};

// ---------------------------------------------------------------- helpers

interface CardSpec {
  id: string;
  name: string;
  set?: CardSet;
  order: Order;
  type: 'unit' | 'spell';
  rarity: Rarity;
  cost: number;
  attunementReq: number;
  phaseTag?: DialPhase;
  power?: number;
  vitality?: number;
  keywords?: Keyword[];
  armor?: number;
  target?: TargetSpec;
  abilityText: string;
  echo: Echo;
  flavorText: string;
  art: [motif: string, primary: string, secondary: string, accent: string];
  effects?: Omit<CardEffects, 'kindleEcho'>;
}

function card(spec: CardSpec): CardDef {
  const { echo: e, art, effects, ...rest } = spec;
  const artSpec: ArtSpec = { motif: art[0], primaryColor: art[1], secondaryColor: art[2], accentColor: art[3] };
  return { ...rest, kindleText: e.kindleText, artSpec, effects: { ...effects, kindleEcho: e.kindleEcho } };
}

const targetUnitId = (t: { target?: { kind: string; unitId?: string } }): string | undefined =>
  t.target?.kind === 'unit' ? t.target.unitId : undefined;

const PYRE: [string, string, string] = ['#c2410c', '#451a03', '#fbbf24'];
const TIDE: [string, string, string] = ['#0e7490', '#082f49', '#a5f3fc'];
const THORN: [string, string, string] = ['#3f6212', '#1c1917', '#bef264'];
const GILD: [string, string, string] = ['#b45309', '#fef3c7', '#fde047'];
const UNB: [string, string, string] = ['#6d28d9', '#1e1b4b', '#e9d5ff'];

// ---------------------------------------------------------------- PYREBOUND

const pyrebound: CardDef[] = [
  card({
    id: 'pyre-kilnspark-imp', name: 'Kilnspark Imp', order: 'pyrebound', type: 'unit', rarity: 'common',
    cost: 1, attunementReq: 0, power: 2, vitality: 1, keywords: ['swift'],
    abilityText: 'Swift.',
    echo: echo.damageTopEnemyVanguard(1),
    flavorText: 'Born of a single bellows-breath, it lives only to leap.',
    art: ['imp', ...PYRE],
  }),
  card({
    id: 'pyre-ashbrand-hurler', name: 'Ashbrand Hurler', order: 'pyrebound', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 2, vitality: 1,
    target: { kind: 'unit', side: 'enemy', sameShrine: true },
    abilityText: 'Deploy: Deal 1 damage to an enemy unit at this Shrine.',
    echo: echo.damageTopEnemySanctum(1),
    flavorText: 'Every slag-coal is thrown with a prayer to the forge.',
    art: ['sling', ...PYRE],
    effects: {
      deploy: (ctx, a) => {
        const id = targetUnitId(a);
        if (id) dealDamage(ctx, id, 1);
      },
    },
  }),
  card({
    id: 'pyre-bellows-runner', name: 'Bellows Runner', order: 'pyrebound', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 3, vitality: 2, keywords: ['quickblade'],
    abilityText: 'Quickblade.',
    echo: echo.shrineTempPower('cinder', 1),
    flavorText: 'Runners carry embers between the furnaces faster than wind can steal them.',
    art: ['runner', ...PYRE],
  }),
  card({
    id: 'pyre-smelters-offering', name: "Smelter's Offering", order: 'pyrebound', type: 'spell', rarity: 'common',
    cost: 1, attunementReq: 0,
    target: { kind: 'unit', side: 'friendly' },
    abilityText: 'Deal 2 damage to a friendly unit. Gain 2 Loom this turn and draw a card.',
    echo: echo.surge(1),
    flavorText: 'The crucible gives nothing it was not first fed.',
    art: ['crucible', ...PYRE],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        if (id) dealDamage(ctx, id, 2);
        gainLoom(ctx, a.player, 2);
        drawCards(ctx, a.player, 1);
      },
    },
  }),
  card({
    id: 'pyre-flarecallers-bolt', name: "Flarecaller's Bolt", order: 'pyrebound', type: 'spell', rarity: 'common',
    cost: 2, attunementReq: 1,
    target: { kind: 'unit', side: 'enemy' },
    abilityText: 'Deal 3 damage to an enemy unit.',
    echo: echo.damageTopEnemyVanguard(1),
    flavorText: 'Called down, never called back.',
    art: ['bolt', ...PYRE],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        if (id) dealDamage(ctx, id, 3);
      },
    },
  }),
  card({
    id: 'pyre-slagforged-duelist', name: 'Slagforged Duelist', order: 'pyrebound', type: 'unit', rarity: 'common',
    cost: 3, attunementReq: 1, phaseTag: 'zenith', power: 3, vitality: 3, keywords: ['quickblade'],
    abilityText: 'Quickblade. Deploy: If the Sundial is at Zenith, this unit gains +1 Power.',
    echo: echo.vanguardsTempPower(1),
    flavorText: 'Her blade was quenched at high noon and never cooled.',
    art: ['duelist', ...PYRE],
    effects: {
      deploy: (ctx, a) => {
        if (ctx.state.dial === 'zenith' && a.selfId) buffUnit(ctx, a.selfId, 1, 0);
      },
    },
  }),
  card({
    id: 'pyre-cinderwake-zealot', name: 'Cinderwake Zealot', order: 'pyrebound', type: 'unit', rarity: 'rare',
    cost: 3, attunementReq: 1, power: 3, vitality: 2,
    abilityText: 'On Death: Deal 2 damage to the enemy Vanguard at this Shrine.',
    echo: echo.surge(1),
    flavorText: 'Its ashes remember exactly who struck the final blow.',
    art: ['zealot', ...PYRE],
    effects: {
      death: (ctx, a) => {
        if (!a.shrine) return;
        const foe = ctx.state.players[opponentOf(a.player)].board[a.shrine].vanguard;
        if (foe) dealDamage(ctx, foe.instanceId, 2);
      },
    },
  }),
  card({
    id: 'pyre-zenith-brand', name: 'Zenith Brand', order: 'pyrebound', type: 'spell', rarity: 'rare',
    cost: 1, attunementReq: 1, phaseTag: 'zenith',
    target: { kind: 'unit', side: 'friendly' },
    abilityText: 'A friendly unit gains +1 Power. If the Sundial is at Zenith, it gains +2 Power instead.',
    echo: echo.topVanguardTempPower(2),
    flavorText: 'When the sun stands straight overhead, the brand burns hottest.',
    art: ['brand', ...PYRE],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        if (id) buffUnit(ctx, id, ctx.state.dial === 'zenith' ? 2 : 1, 0);
      },
    },
  }),
  card({
    id: 'pyre-forgeheart-berserker', name: 'Forgeheart Berserker', order: 'pyrebound', type: 'unit', rarity: 'rare',
    cost: 4, attunementReq: 2, power: 4, vitality: 4, keywords: ['swift', 'quickblade'],
    abilityText: 'Swift. Quickblade.',
    echo: echo.topVanguardTempPower(2),
    flavorText: 'Its heart is a coal the size of a fist, and it beats like a hammer.',
    art: ['berserker', ...PYRE],
  }),
  card({
    id: 'pyre-furnace-volley', name: 'Furnace Volley', order: 'pyrebound', type: 'spell', rarity: 'rare',
    cost: 3, attunementReq: 2,
    target: { kind: 'shrine' },
    abilityText: 'Choose a Shrine. Deal 2 damage to each enemy unit there.',
    echo: echo.damageTopEnemySanctum(1),
    flavorText: 'The vents open, and the whole hillside exhales.',
    art: ['volley', ...PYRE],
    effects: {
      spell: (ctx, a) => {
        if (a.target?.kind !== 'shrine') return;
        for (const u of unitsAtShrine(ctx.state, opponentOf(a.player), a.target.shrine)) dealDamage(ctx, u.instanceId, 2);
      },
    },
  }),
  card({
    id: 'pyre-vorrak-ember-tithe', name: 'Vorrak, the Ember Tithe', order: 'pyrebound', type: 'unit', rarity: 'mythic',
    cost: 5, attunementReq: 3, power: 4, vitality: 4, keywords: ['swift'],
    target: { kind: 'unit', side: 'friendly' },
    abilityText: 'Swift. Deploy: Deal 2 damage to another friendly unit and gain 2 Radiance.',
    echo: echo.surge(2),
    flavorText: 'He collects the forge-tax in sparks, and in blood when sparks run short.',
    art: ['tithe-lord', ...PYRE],
    effects: {
      deploy: (ctx, a) => {
        const id = targetUnitId(a);
        if (!id) return;
        dealDamage(ctx, id, 2);
        gainRadiance(ctx, a.player, 2, 'ability');
      },
    },
  }),
  card({
    id: 'pyre-ignatra-crucible-queen', name: 'Ignatra, Crucible Queen', order: 'pyrebound', type: 'unit', rarity: 'mythic',
    cost: 6, attunementReq: 3, power: 5, vitality: 5, keywords: ['quickblade'],
    abilityText: 'Quickblade. Deploy: Deal 2 damage to each enemy unit at this Shrine.',
    echo: echo.damageEachEnemyVanguard(1),
    flavorText: 'She stepped out of the great crucible and the mountain bowed.',
    art: ['queen', ...PYRE],
    effects: {
      deploy: (ctx, a) => {
        if (!a.shrine) return;
        for (const u of unitsAtShrine(ctx.state, opponentOf(a.player), a.shrine)) dealDamage(ctx, u.instanceId, 2);
      },
    },
  }),
];

// ---------------------------------------------------------------- TIDEGLASS

const tideglass: CardDef[] = [
  card({
    id: 'tide-glassmere-skimmer', name: 'Glassmere Skimmer', order: 'tideglass', type: 'unit', rarity: 'common',
    cost: 1, attunementReq: 0, power: 1, vitality: 2, keywords: ['volley'],
    abilityText: 'Volley.',
    echo: echo.draw(1),
    flavorText: 'It skates on reflections, never on water.',
    art: ['skimmer', ...TIDE],
  }),
  card({
    id: 'tide-rimecoil-adept', name: 'Rimecoil Adept', order: 'tideglass', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 2, vitality: 2,
    target: { kind: 'unit', side: 'enemy', sameShrine: true, excludeStalwart: true },
    abilityText: 'Deploy: Freeze an enemy unit at this Shrine.',
    echo: echo.freezeTopEnemyVanguard(),
    flavorText: 'A flick of the wrist, and the moment hangs in frost.',
    art: ['frost-coil', ...TIDE],
    effects: {
      deploy: (ctx, a) => {
        const id = targetUnitId(a);
        if (id) freezeUnit(ctx, id, a.player);
      },
    },
  }),
  card({
    id: 'tide-mirrorpool-seer', name: 'Mirrorpool Seer', order: 'tideglass', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 1, vitality: 3,
    abilityText: 'Channel: Draw a card.',
    echo: echo.surge(1),
    flavorText: 'In the still pool she reads tomorrow, upside down.',
    art: ['seer', ...TIDE],
    effects: { channel: (ctx, a) => drawCards(ctx, a.player, 1) },
  }),
  card({
    id: 'tide-frostglass-lance', name: 'Frostglass Lance', order: 'tideglass', type: 'spell', rarity: 'common',
    cost: 1, attunementReq: 0,
    target: { kind: 'unit', side: 'enemy' },
    abilityText: 'Deal 1 damage to an enemy unit and Freeze it.',
    echo: echo.freezeTopEnemyVanguard(),
    flavorText: 'The wound is small. The cold that follows is not.',
    art: ['lance', ...TIDE],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        if (!id) return;
        dealDamage(ctx, id, 1);
        freezeUnit(ctx, id, a.player);
      },
    },
  }),
  card({
    id: 'tide-ebbing-pull', name: 'Ebbing Pull', order: 'tideglass', type: 'spell', rarity: 'common',
    cost: 1, attunementReq: 0,
    target: { kind: 'unit', side: 'enemy', slot: 'vanguard', excludeStalwart: true, requireEmptySanctum: true },
    abilityText: 'Move an enemy Vanguard into its empty Sanctum at the same Shrine. Draw a card.',
    echo: echo.draw(1),
    flavorText: 'The tide does not push. It simply takes back.',
    art: ['undertow', ...TIDE],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        const u = id ? findUnit(ctx.state, id) : null;
        if (u) displaceUnit(ctx, u.instanceId, u.shrine, 'sanctum', a.player);
        drawCards(ctx, a.player, 1);
      },
    },
  }),
  card({
    id: 'tide-tidewright-archer', name: 'Tidewright Archer', order: 'tideglass', type: 'unit', rarity: 'common',
    cost: 3, attunementReq: 1, power: 2, vitality: 4, keywords: ['volley'],
    abilityText: 'Volley.',
    echo: echo.damageTopEnemySanctum(1),
    flavorText: 'Her arrows are icicles shot from a bow of bent current.',
    art: ['archer', ...TIDE],
  }),
  card({
    id: 'tide-recall-current', name: 'Recall Current', order: 'tideglass', type: 'spell', rarity: 'rare',
    cost: 1, attunementReq: 1,
    target: { kind: 'unit', side: 'enemy', maxCost: 4, excludeStalwart: true },
    abilityText: "Return an enemy unit that costs 4 or less to its owner's hand.",
    echo: echo.draw(1),
    flavorText: 'What the river gave, the river may reclaim.',
    art: ['whirlpool', ...TIDE],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        if (id) returnUnitToHand(ctx, id, a.player);
      },
    },
  }),
  card({
    id: 'tide-chronomirror-echo', name: 'Chronomirror Echo', order: 'tideglass', type: 'spell', rarity: 'rare',
    cost: 3, attunementReq: 1, phaseTag: 'eclipse',
    abilityText: 'Draw 2 cards. If the Sundial is at Eclipse, draw 3 cards instead.',
    echo: echo.turnDial(),
    flavorText: 'Look into the mirror at eclipse and it shows you what you have not yet done.',
    art: ['mirror', ...TIDE],
    effects: { spell: (ctx, a) => drawCards(ctx, a.player, ctx.state.dial === 'eclipse' ? 3 : 2) },
  }),
  card({
    id: 'tide-tidecaller-siren', name: 'Tidecaller Siren', order: 'tideglass', type: 'unit', rarity: 'rare',
    cost: 3, attunementReq: 2, power: 2, vitality: 3, keywords: ['volley'],
    abilityText: 'Volley. Whenever you cast a spell, this unit gains +1 Power.',
    echo: echo.surge(1),
    flavorText: 'Each spell is a verse. Her song grows sharper with every one.',
    art: ['siren', ...TIDE],
    effects: { friendlySpell: (ctx, a) => a.selfId && buffUnit(ctx, a.selfId, 1, 0) },
  }),
  card({
    id: 'tide-hoarfrost-warden', name: 'Hoarfrost Warden', order: 'tideglass', type: 'unit', rarity: 'rare',
    cost: 4, attunementReq: 2, power: 3, vitality: 5, keywords: ['armor'], armor: 1,
    abilityText: 'Armor 1. Channel: Freeze the enemy Vanguard at this Shrine.',
    echo: echo.freezeTopEnemyVanguard(),
    flavorText: 'It stands guard over the frozen hour.',
    art: ['frost-warden', ...TIDE],
    effects: {
      channel: (ctx, a) => {
        if (!a.shrine) return;
        const foe = ctx.state.players[opponentOf(a.player)].board[a.shrine].vanguard;
        if (foe) freezeUnit(ctx, foe.instanceId, a.player);
      },
    },
  }),
  card({
    id: 'tide-drowned-chronarch', name: 'The Drowned Chronarch', order: 'tideglass', type: 'unit', rarity: 'mythic',
    cost: 5, attunementReq: 3, power: 3, vitality: 5, keywords: ['volley'],
    abilityText: 'Volley. On Dial Turn: Draw a card.',
    echo: echo.draw(1),
    flavorText: 'It counts the hours from beneath the lake, and every hour pays it tribute.',
    art: ['chronarch', ...TIDE],
    effects: { dialTurn: (ctx, a) => drawCards(ctx, a.player, 1) },
  }),
  card({
    id: 'tide-ilvessa-mirror-of-ages', name: 'Ilvessa, Mirror of Ages', order: 'tideglass', type: 'unit', rarity: 'mythic',
    cost: 6, attunementReq: 3, power: 4, vitality: 6,
    abilityText: 'Deploy: Freeze each enemy unit.',
    echo: echo.freezeTopEnemyVanguard(),
    flavorText: 'She showed the battlefield its own reflection, and it forgot how to move.',
    art: ['mirror-queen', ...TIDE],
    effects: {
      deploy: (ctx, a) => {
        for (const u of listUnits(ctx.state, opponentOf(a.player))) freezeUnit(ctx, u.instanceId, a.player);
      },
    },
  }),
];

// ---------------------------------------------------------------- THORNWARD

const thornward: CardDef[] = [
  card({
    id: 'thorn-mossback-sentry', name: 'Mossback Sentry', order: 'thornward', type: 'unit', rarity: 'common',
    cost: 1, attunementReq: 0, power: 1, vitality: 3, keywords: ['stalwart'],
    abilityText: 'Stalwart.',
    echo: echo.healLowest(2),
    flavorText: 'It has stood so long the moss thinks it is a hill.',
    art: ['sentry', ...THORN],
  }),
  card({
    id: 'thorn-briarhide-grunt', name: 'Briarhide Grunt', order: 'thornward', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 2, vitality: 3, keywords: ['armor'], armor: 1,
    abilityText: 'Armor 1.',
    echo: echo.vanguardsTempArmor(1),
    flavorText: 'Thorns for skin, stubbornness for bones.',
    art: ['grunt', ...THORN],
  }),
  card({
    id: 'thorn-rootweave-mender', name: 'Rootweave Mender', order: 'thornward', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 1, vitality: 3,
    abilityText: 'Channel: Heal 2 Vitality on each friendly unit at this Shrine.',
    echo: echo.healLowest(2),
    flavorText: 'She sews wounds shut with living root.',
    art: ['mender', ...THORN],
    effects: {
      channel: (ctx, a) => {
        if (!a.shrine) return;
        for (const u of unitsAtShrine(ctx.state, a.player, a.shrine)) healUnit(ctx, u.instanceId, 2);
      },
    },
  }),
  card({
    id: 'thorn-barkskin-ritual', name: 'Barkskin Ritual', order: 'thornward', type: 'spell', rarity: 'common',
    cost: 1, attunementReq: 0,
    target: { kind: 'unit', side: 'friendly' },
    abilityText: 'A friendly unit gains +1 Power and +2 Vitality.',
    echo: echo.growLowest(1),
    flavorText: 'Rub the old bark on new skin, and the forest remembers you.',
    art: ['bark', ...THORN],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        if (id) buffUnit(ctx, id, 1, 2);
      },
    },
  }),
  card({
    id: 'thorn-thornsworn-bulwark', name: 'Thornsworn Bulwark', order: 'thornward', type: 'unit', rarity: 'common',
    cost: 3, attunementReq: 1, power: 2, vitality: 4, keywords: ['armor', 'stalwart'], armor: 1,
    abilityText: 'Armor 1. Stalwart.',
    echo: echo.vanguardsTempArmor(1),
    flavorText: 'Sworn to a single patch of ground, and not one step further.',
    art: ['bulwark', ...THORN],
  }),
  card({
    id: 'thorn-sapsurge', name: 'Sapsurge', order: 'thornward', type: 'spell', rarity: 'common',
    cost: 2, attunementReq: 1, phaseTag: 'dawn',
    abilityText: 'Heal 3 Vitality on each friendly unit. If the Sundial is at Dawn, each friendly unit also gains +1 Vitality.',
    echo: echo.healLowest(2),
    flavorText: 'At first light the sap rises, and so do the fallen.',
    art: ['sap', ...THORN],
    effects: {
      spell: (ctx, a) => {
        const dawn = ctx.state.dial === 'dawn';
        for (const u of listUnits(ctx.state, a.player)) {
          healUnit(ctx, u.instanceId, 3);
          if (dawn) buffUnit(ctx, u.instanceId, 0, 1);
        }
      },
    },
  }),
  card({
    id: 'thorn-gloamroot-druid', name: 'Gloamroot Druid', order: 'thornward', type: 'unit', rarity: 'rare',
    cost: 3, attunementReq: 1, power: 2, vitality: 4,
    abilityText: 'On Turn Start: If this unit is in a Sanctum, it gains +1 Power and +1 Vitality.',
    echo: echo.growLowest(1),
    flavorText: 'Planted in the quiet places, he grows a little every dusk.',
    art: ['druid', ...THORN],
    effects: {
      turnStart: (ctx, a) => {
        const u = a.selfId ? findUnit(ctx.state, a.selfId) : null;
        if (u && u.slot === 'sanctum') buffUnit(ctx, u.instanceId, 1, 1);
      },
    },
  }),
  card({
    id: 'thorn-cairnstone-golem', name: 'Cairnstone Golem', order: 'thornward', type: 'unit', rarity: 'common',
    cost: 4, attunementReq: 2, power: 3, vitality: 6, keywords: ['armor'], armor: 1,
    abilityText: 'Armor 1.',
    echo: echo.growLowest(1),
    flavorText: 'Stacked by pilgrims, woken by roots.',
    art: ['golem', ...THORN],
  }),
  card({
    id: 'thorn-verdant-oath', name: 'Verdant Oath', order: 'thornward', type: 'spell', rarity: 'rare',
    cost: 2, attunementReq: 2,
    target: { kind: 'unit', side: 'friendly' },
    abilityText: 'A friendly unit gains +2 Armor and Stalwart.',
    echo: echo.vanguardsTempArmor(1),
    flavorText: 'Swear it to the Cairn, and the stones will hold you to it.',
    art: ['oath', ...THORN],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        if (!id) return;
        buffUnit(ctx, id, 0, 0, 2);
        grantKeyword(ctx, id, 'stalwart');
      },
    },
  }),
  card({
    id: 'thorn-elderbark-matron', name: 'Elderbark Matron', order: 'thornward', type: 'unit', rarity: 'rare',
    cost: 5, attunementReq: 2, power: 4, vitality: 6,
    abilityText: 'Deploy: Each other friendly unit gains +1 Vitality.',
    echo: echo.healLowest(3),
    flavorText: 'Her shade is wide enough for the whole warband.',
    art: ['matron', ...THORN],
    effects: {
      deploy: (ctx, a) => {
        for (const u of listUnits(ctx.state, a.player)) if (u.instanceId !== a.selfId) buffUnit(ctx, u.instanceId, 0, 1);
      },
    },
  }),
  card({
    id: 'thorn-thrumgarde-briar-colossus', name: 'Thrumgarde, the Briar Colossus', order: 'thornward', type: 'unit', rarity: 'mythic',
    cost: 5, attunementReq: 3, power: 3, vitality: 6, keywords: ['armor'], armor: 1,
    abilityText: 'Armor 1. On Dial Turn: This unit gains +1 Power and +1 Armor.',
    echo: echo.vanguardsTempArmor(2),
    flavorText: 'Each turning of the sun adds another ring to its hide.',
    art: ['colossus', ...THORN],
    effects: { dialTurn: (ctx, a) => a.selfId && buffUnit(ctx, a.selfId, 1, 0, 1) },
  }),
  card({
    id: 'thorn-maelith-heart-of-thicket', name: 'Maelith, Heart of the Thicket', order: 'thornward', type: 'unit', rarity: 'mythic',
    cost: 6, attunementReq: 3, power: 5, vitality: 8, keywords: ['armor', 'stalwart'], armor: 2,
    abilityText: 'Armor 2. Stalwart. On Turn Start: Each friendly unit gains +1 Vitality.',
    echo: echo.growLowest(2),
    flavorText: 'Where she walks, the briar closes ranks behind her.',
    art: ['heart-tree', ...THORN],
    effects: {
      turnStart: (ctx, a) => {
        for (const u of listUnits(ctx.state, a.player)) buffUnit(ctx, u.instanceId, 0, 1);
      },
    },
  }),
];

// ---------------------------------------------------------------- GILDSPIRE

const gildspire: CardDef[] = [
  card({
    id: 'gild-brasswing-acolyte', name: 'Brasswing Acolyte', order: 'gildspire', type: 'unit', rarity: 'common',
    cost: 1, attunementReq: 0, power: 1, vitality: 2, keywords: ['aegis'],
    abilityText: 'Aegis.',
    echo: echo.surge(1),
    flavorText: 'Its wings are hammered from the bells of fallen spires.',
    art: ['acolyte', ...GILD],
  }),
  card({
    id: 'gild-sunwrought-herald', name: 'Sunwrought Herald', order: 'gildspire', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 2, vitality: 3,
    abilityText: 'Channel: Gain +1 Loom next turn.',
    echo: echo.vanguardsTempPower(1),
    flavorText: 'He announces the dawn, and the treasury opens.',
    art: ['herald', ...GILD],
    effects: { channel: (ctx, a) => gainSurge(ctx, a.player, 1) },
  }),
  card({
    id: 'gild-halo-warden', name: 'Halo Warden', order: 'gildspire', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 2, vitality: 2,
    target: { kind: 'unit', side: 'friendly', slot: 'vanguard' },
    abilityText: 'Deploy: Give another friendly Vanguard Aegis.',
    echo: echo.aegisTopVanguard(),
    flavorText: 'A ring of brass light, hung over the bravest head.',
    art: ['halo', ...GILD],
    effects: {
      deploy: (ctx, a) => {
        const id = targetUnitId(a);
        if (id) grantKeyword(ctx, id, 'aegis');
      },
    },
  }),
  card({
    id: 'gild-gleam-of-favor', name: 'Gleam of Favor', order: 'gildspire', type: 'spell', rarity: 'common',
    cost: 1, attunementReq: 0,
    target: { kind: 'unit', side: 'friendly' },
    abilityText: 'A friendly unit gains +1 Power and Aegis.',
    echo: echo.vanguardsTempPower(1),
    flavorText: 'For one bright moment, the Spire looks upon you.',
    art: ['gleam', ...GILD],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        if (!id) return;
        buffUnit(ctx, id, 1, 0);
        grantKeyword(ctx, id, 'aegis');
      },
    },
  }),
  card({
    id: 'gild-gilded-lancer', name: 'Gilded Lancer', order: 'gildspire', type: 'unit', rarity: 'common',
    cost: 3, attunementReq: 1, power: 3, vitality: 3, keywords: ['aegis'],
    abilityText: 'Aegis.',
    echo: echo.vanguardsTempPower(1),
    flavorText: 'The first blow always glances off. The second never comes.',
    art: ['lancer', ...GILD],
  }),
  card({
    id: 'gild-dawnbell-chorister', name: 'Dawnbell Chorister', order: 'gildspire', type: 'unit', rarity: 'common',
    cost: 3, attunementReq: 1, power: 2, vitality: 4,
    abilityText: 'Channel: Each friendly unit at this Shrine gains +1 Power this turn.',
    echo: echo.turnDial(),
    flavorText: 'One clear note, and every sword at the shrine rings with it.',
    art: ['chorister', ...GILD],
    effects: {
      channel: (ctx, a) => {
        if (!a.shrine) return;
        for (const u of unitsAtShrine(ctx.state, a.player, a.shrine)) tempBuffUnit(ctx, u.instanceId, 1);
      },
    },
  }),
  card({
    id: 'gild-tithe-of-brass', name: 'Tithe of Brass', order: 'gildspire', type: 'spell', rarity: 'common',
    cost: 2, attunementReq: 1,
    abilityText: 'Gain +2 Loom next turn. Draw a card.',
    echo: echo.surge(1),
    flavorText: 'The Spire keeps careful ledgers, and pays its faithful promptly.',
    art: ['coins', ...GILD],
    effects: {
      spell: (ctx, a) => {
        gainSurge(ctx, a.player, 2);
        drawCards(ctx, a.player, 1);
      },
    },
  }),
  card({
    id: 'gild-claimwright-paladin', name: 'Claimwright Paladin', order: 'gildspire', type: 'unit', rarity: 'rare',
    cost: 4, attunementReq: 2, power: 3, vitality: 4, keywords: ['aegis'],
    abilityText: 'Aegis. After this unit Claims, gain 1 additional Radiance.',
    echo: echo.aegisTopVanguard(),
    flavorText: 'She plants the Spire banner, and the light follows.',
    art: ['paladin', ...GILD],
    effects: { claim: (ctx, a) => gainRadiance(ctx, a.player, 1, 'claim') },
  }),
  card({
    id: 'gild-sanctified-banner', name: 'Sanctified Banner', order: 'gildspire', type: 'spell', rarity: 'rare',
    cost: 2, attunementReq: 2,
    abilityText: 'Each friendly Vanguard gains Aegis.',
    echo: echo.surge(1),
    flavorText: 'Raise it high, and the sun itself takes the blows.',
    art: ['banner', ...GILD],
    effects: {
      spell: (ctx, a) => {
        for (const u of vanguards(ctx.state, a.player)) grantKeyword(ctx, u.instanceId, 'aegis');
      },
    },
  }),
  card({
    id: 'gild-solar-decree', name: 'Solar Decree', order: 'gildspire', type: 'spell', rarity: 'rare',
    cost: 5, attunementReq: 2, phaseTag: 'eclipse',
    abilityText:
      'Gain 1 Radiance for each Shrine where you have a Vanguard and the enemy has no Vanguard. If the Sundial is at Eclipse, gain 1 additional Radiance.',
    echo: echo.vanguardsTempPower(1),
    flavorText: 'By order of the Spire, this ground is lit.',
    art: ['decree', ...GILD],
    effects: {
      spell: (ctx, a) => {
        const me = ctx.state.players[a.player].board;
        const foe = ctx.state.players[opponentOf(a.player)].board;
        let n = 0;
        for (const s of ['verdant', 'crown', 'cinder'] as const) if (me[s].vanguard && !foe[s].vanguard) n++;
        if (ctx.state.dial === 'eclipse') n++;
        gainRadiance(ctx, a.player, n, 'ability');
      },
    },
  }),
  card({
    id: 'gild-seraph-of-ninefold-bells', name: 'Seraph of Ninefold Bells', order: 'gildspire', type: 'unit', rarity: 'mythic',
    cost: 5, attunementReq: 2, power: 3, vitality: 4,
    abilityText: 'Channel: Turn the Sundial forward one phase. On Dial Turn: Gain 1 Radiance.',
    echo: echo.radiance(1),
    flavorText: 'Nine bells, nine hours, nine blessings tolled across the valley.',
    art: ['seraph', ...GILD],
    effects: {
      channel: (ctx) => turnDial(ctx),
      dialTurn: (ctx, a) => gainRadiance(ctx, a.player, 1, 'ability'),
    },
  }),
  card({
    id: 'gild-solenne-gilt-sovereign', name: 'Solenne, the Gilt Sovereign', order: 'gildspire', type: 'unit', rarity: 'mythic',
    cost: 5, attunementReq: 3, power: 4, vitality: 5, keywords: ['aegis'],
    abilityText: 'Aegis. Deploy: Gain 2 Radiance.',
    echo: echo.radiance(1),
    flavorText: 'Her crown is the noon sun, worn sideways.',
    art: ['sovereign', ...GILD],
    effects: { deploy: (ctx, a) => gainRadiance(ctx, a.player, 2, 'ability') },
  }),
];

// ---------------------------------------------------------------- UNBOUND

const unbound: CardDef[] = [
  card({
    id: 'unb-prism-wisp', name: 'Prism Wisp', order: 'unbound', type: 'unit', rarity: 'common',
    cost: 1, attunementReq: 0, power: 1, vitality: 1, keywords: ['swift'],
    abilityText: 'Swift.',
    echo: echo.surge(1),
    flavorText: 'A splinter of light that wandered off from its lantern.',
    art: ['wisp', ...UNB],
  }),
  card({
    id: 'unb-relic-hound', name: 'Relic Hound', order: 'unbound', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 3, vitality: 2, keywords: ['quickblade'],
    abilityText: 'Quickblade.',
    echo: echo.vanguardsTempPower(1),
    flavorText: 'Clockwork jaws, a nose for old magic.',
    art: ['hound', ...UNB],
  }),
  card({
    id: 'unb-wandering-lampwright', name: 'Wandering Lampwright', order: 'unbound', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 1, vitality: 2,
    abilityText: 'Deploy: Draw a card.',
    echo: echo.healVanguards(1),
    flavorText: 'He trades a lit lamp for a good story, and always has more lamps.',
    art: ['lampwright', ...UNB],
    effects: { deploy: (ctx, a) => drawCards(ctx, a.player, 1) },
  }),
  card({
    id: 'unb-mending-lantern', name: 'Mending Lantern', order: 'unbound', type: 'spell', rarity: 'common',
    cost: 2, attunementReq: 0,
    target: { kind: 'unit', side: 'friendly' },
    abilityText: 'Heal 3 Vitality on a friendly unit. Draw a card.',
    echo: echo.healVanguards(1),
    flavorText: 'Its glow knits torn things back together.',
    art: ['lantern', ...UNB],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        if (id) healUnit(ctx, id, 3);
        drawCards(ctx, a.player, 1);
      },
    },
  }),
  card({
    id: 'unb-cogwork-sentinel', name: 'Cogwork Sentinel', order: 'unbound', type: 'unit', rarity: 'common',
    cost: 3, attunementReq: 0, power: 2, vitality: 4, keywords: ['armor'], armor: 1,
    abilityText: 'Armor 1.',
    echo: echo.healVanguards(1),
    flavorText: 'Wound once, a century ago, and still ticking at its post.',
    art: ['sentinel', ...UNB],
  }),
  card({
    id: 'unb-shatterlight-pulse', name: 'Shatterlight Pulse', order: 'unbound', type: 'spell', rarity: 'rare',
    cost: 3, attunementReq: 1,
    target: { kind: 'unit', side: 'enemy' },
    abilityText: 'Deal 2 damage to an enemy unit. Draw a card.',
    echo: echo.surge(1),
    flavorText: 'A prism cracks, and every shard flies true.',
    art: ['prism-burst', ...UNB],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        if (id) dealDamage(ctx, id, 2);
        drawCards(ctx, a.player, 1);
      },
    },
  }),
  card({
    id: 'unb-dialwrights-key', name: "Dialwright's Key", order: 'unbound', type: 'spell', rarity: 'rare',
    cost: 2, attunementReq: 1,
    abilityText: 'Turn the Sundial forward one phase. Draw a card.',
    echo: echo.surge(1),
    flavorText: 'Wind the great dial, and the sky must follow.',
    art: ['key', ...UNB],
    effects: {
      spell: (ctx, a) => {
        turnDial(ctx);
        drawCards(ctx, a.player, 1);
      },
    },
  }),
  card({
    id: 'unb-hourglass-drifter', name: 'Hourglass Drifter', order: 'unbound', type: 'unit', rarity: 'rare',
    cost: 3, attunementReq: 1, power: 2, vitality: 3,
    abilityText: 'Deploy: Turn the Sundial forward one phase.',
    echo: echo.surge(1),
    flavorText: 'Sand pours upward wherever it walks.',
    art: ['hourglass', ...UNB],
    effects: { deploy: (ctx) => turnDial(ctx) },
  }),
  card({
    id: 'unb-shardglass-golem', name: 'Shardglass Golem', order: 'unbound', type: 'unit', rarity: 'common',
    cost: 4, attunementReq: 1, power: 4, vitality: 4,
    abilityText: 'On Death: Draw a card.',
    echo: echo.vanguardsTempPower(1),
    flavorText: 'Break it, and one shard always finds its way home.',
    art: ['shard-golem', ...UNB],
    effects: { death: (ctx, a) => drawCards(ctx, a.player, 1) },
  }),
  card({
    id: 'unb-riftstone-colossus', name: 'Riftstone Colossus', order: 'unbound', type: 'unit', rarity: 'rare',
    cost: 6, attunementReq: 2, power: 6, vitality: 6, keywords: ['armor'], armor: 1,
    abilityText: 'Armor 1.',
    echo: echo.healVanguards(2),
    flavorText: 'Quarried from the gap between two moments.',
    art: ['rift-colossus', ...UNB],
  }),
  card({
    id: 'unb-gnomon-engine', name: 'The Gnomon Engine', order: 'unbound', type: 'unit', rarity: 'mythic',
    cost: 5, attunementReq: 3, power: 3, vitality: 6, keywords: ['armor'], armor: 1,
    abilityText: 'Armor 1. Channel: Turn the Sundial forward one phase.',
    echo: echo.turnDial(),
    flavorText: 'The shadow it casts is the hour. Move the engine, move the day.',
    art: ['gnomon', ...UNB],
    effects: { channel: (ctx) => turnDial(ctx) },
  }),
  card({
    id: 'unb-ossery-last-prism', name: 'Ossery, the Last Prism', order: 'unbound', type: 'unit', rarity: 'mythic',
    cost: 7, attunementReq: 3, power: 6, vitality: 7, keywords: ['aegis'],
    abilityText: 'Aegis. Deploy: Each other friendly unit gains +1 Power and +1 Vitality.',
    echo: echo.surge(2),
    flavorText: 'All the colours of the old world, folded into one patient light.',
    art: ['last-prism', ...UNB],
    effects: {
      deploy: (ctx, a) => {
        for (const u of listUnits(ctx.state, a.player)) if (u.instanceId !== a.selfId) buffUnit(ctx, u.instanceId, 1, 1);
      },
    },
  }),
];

// ---------------------------------------------------------------- EXPANSION: Embers of the Long Eclipse
//
// 18 cards introducing two mechanics:
// - Tether (keyword): a Sanctum unit that takes the damage meant for its Vanguard.
// - Resonance (trigger): fires at the end of your turn if you control the unit's Shrine.

const xp = (spec: Omit<CardSpec, 'set'>): CardDef => card({ ...spec, set: 'eclipse' });

/** Your Power at a Shrine is strictly higher than your rival's (what "control" checks at end of turn). */
function leadsShrine(ctx: EffectContext, player: PlayerIndex, shrine: ShrineId): boolean {
  const pw = (p: PlayerIndex) => unitsAtShrine(ctx.state, p, shrine).reduce((n, u) => n + Math.max(0, u.power + u.tempPower), 0);
  return pw(player) > pw(opponentOf(player));
}

const eclipseExpansion: CardDef[] = [
  // Pyrebound: Resonance as snowballing pressure; Tether as sacrificial fuel.
  xp({
    id: 'pyre-kindleclaw-raider', name: 'Kindleclaw Raider', order: 'pyrebound', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 2, vitality: 2, keywords: ['resonance'],
    abilityText: 'Resonance: Deal 1 damage to each enemy unit at this Shrine.',
    echo: echo.damageTopEnemySanctum(1),
    flavorText: 'Hold the ground it stands on, and the ground starts to burn.',
    art: ['raider', ...PYRE],
    effects: {
      resonance: (ctx, a) => {
        if (!a.shrine) return;
        for (const u of unitsAtShrine(ctx.state, opponentOf(a.player), a.shrine)) dealDamage(ctx, u.instanceId, 1);
      },
    },
  }),
  xp({
    id: 'pyre-slagchain-thrall', name: 'Slagchain Thrall', order: 'pyrebound', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 1, vitality: 3, keywords: ['tether'],
    abilityText: 'Tether. On Death: The friendly Vanguard at this Shrine gains +1 Power.',
    echo: echo.vanguardsTempPower(1),
    flavorText: 'Chained to the champion it serves, it burns so the champion need not.',
    art: ['thrall', ...PYRE],
    effects: {
      death: (ctx, a) => {
        if (!a.shrine) return;
        const front = ctx.state.players[a.player].board[a.shrine].vanguard;
        if (front) buffUnit(ctx, front.instanceId, 1, 0);
      },
    },
  }),
  xp({
    id: 'pyre-ashfall-reckoning', name: 'Ashfall Reckoning', order: 'pyrebound', type: 'spell', rarity: 'rare',
    cost: 2, attunementReq: 1,
    target: { kind: 'unit', side: 'enemy' },
    abilityText: 'Deal 1 damage to an enemy unit, plus 1 for every 3 cards in your Kindle pile.',
    echo: echo.surge(1),
    flavorText: 'Every ember you ever spent comes down at once.',
    art: ['ashfall', ...PYRE],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        if (id) dealDamage(ctx, id, 1 + Math.floor(ctx.state.players[a.player].kindlePile.length / 3));
      },
    },
  }),
  xp({
    id: 'pyre-sunderflame-champion', name: 'Sunderflame Champion', order: 'pyrebound', type: 'unit', rarity: 'rare',
    cost: 4, attunementReq: 2, power: 4, vitality: 3, keywords: ['quickblade', 'resonance'],
    abilityText: 'Quickblade. Resonance: This unit gains +1 Power.',
    echo: echo.topVanguardTempPower(2),
    flavorText: 'Each night it holds the line, its blade burns a little brighter.',
    art: ['champion', ...PYRE],
    effects: { resonance: (ctx, a) => a.selfId && buffUnit(ctx, a.selfId, 1, 0) },
  }),

  // Tideglass: Resonance as card flow and lockdown; Tether that cashes in when it breaks.
  xp({
    id: 'tide-rimewell-tender', name: 'Rimewell Tender', order: 'tideglass', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 1, vitality: 3, keywords: ['tether'],
    abilityText: 'Tether. On Death: Draw a card.',
    echo: echo.freezeTopEnemyVanguard(),
    flavorText: 'She keeps the well-rope taut. If it snaps, the water remembers her.',
    art: ['tender', ...TIDE],
    effects: { death: (ctx, a) => drawCards(ctx, a.player, 1) },
  }),
  xp({
    id: 'tide-tidelock-oracle', name: 'Tidelock Oracle', order: 'tideglass', type: 'unit', rarity: 'rare',
    cost: 3, attunementReq: 1, power: 2, vitality: 3, keywords: ['volley', 'resonance'],
    abilityText: 'Volley. Resonance: Draw a card.',
    echo: echo.surge(1),
    flavorText: 'The tide answers only those who keep the shrine-lamp lit.',
    art: ['oracle', ...TIDE],
    effects: { resonance: (ctx, a) => drawCards(ctx, a.player, 1) },
  }),
  xp({
    id: 'tide-nyxara-unsetting-moon', name: 'Nyxara, the Unsetting Moon', order: 'tideglass', type: 'unit', rarity: 'mythic',
    cost: 6, attunementReq: 3, phaseTag: 'eclipse', power: 3, vitality: 6, keywords: ['resonance'],
    abilityText: 'Deploy: Turn the Sundial forward until it reaches Eclipse. Resonance: Freeze each enemy unit at this Shrine.',
    echo: echo.turnDial(),
    flavorText: 'She swallowed the sun and would not give it back. The night has lasted ever since.',
    art: ['moon', ...TIDE],
    effects: {
      deploy: (ctx) => {
        for (let i = 0; i < 2 && ctx.state.dial !== 'eclipse'; i++) turnDial(ctx);
      },
      resonance: (ctx, a) => {
        if (!a.shrine) return;
        for (const u of unitsAtShrine(ctx.state, opponentOf(a.player), a.shrine)) freezeUnit(ctx, u.instanceId, a.player);
      },
    },
  }),

  // Thornward: Tether walls behind the line; Resonance that grows what it holds.
  xp({
    id: 'thorn-barkbound-keeper', name: 'Barkbound Keeper', order: 'thornward', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 1, power: 1, vitality: 5, keywords: ['armor', 'tether'], armor: 1,
    abilityText: 'Armor 1. Tether.',
    echo: echo.growLowest(1),
    flavorText: 'Its roots are wound around the warrior in front. What strikes one strikes bark.',
    art: ['keeper', ...THORN],
  }),
  xp({
    id: 'thorn-cairnmoss-shepherd', name: 'Cairnmoss Shepherd', order: 'thornward', type: 'unit', rarity: 'common',
    cost: 2, attunementReq: 0, power: 2, vitality: 3, keywords: ['resonance'],
    abilityText: 'Resonance: Each friendly unit at this Shrine gains +1 Vitality.',
    echo: echo.healLowest(2),
    flavorText: 'Moss grows thickest where no enemy has stepped in a long while.',
    art: ['shepherd', ...THORN],
    effects: {
      resonance: (ctx, a) => {
        if (!a.shrine) return;
        for (const u of unitsAtShrine(ctx.state, a.player, a.shrine)) buffUnit(ctx, u.instanceId, 0, 1);
      },
    },
  }),
  xp({
    id: 'thorn-rootbinding', name: 'Rootbinding', order: 'thornward', type: 'spell', rarity: 'rare',
    cost: 1, attunementReq: 1,
    target: { kind: 'unit', side: 'friendly', slot: 'sanctum' },
    abilityText: 'A friendly Sanctum unit gains Tether and +3 Vitality.',
    echo: echo.vanguardsTempArmor(1),
    flavorText: 'Two lives, one root. The thicket does not ask which of them it is saving.',
    art: ['rootbind', ...THORN],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        if (!id) return;
        grantKeyword(ctx, id, 'tether');
        buffUnit(ctx, id, 0, 3);
      },
    },
  }),
  xp({
    id: 'thorn-wyrdoak-bastion', name: 'Wyrdoak Bastion', order: 'thornward', type: 'unit', rarity: 'rare',
    cost: 5, attunementReq: 2, power: 2, vitality: 7, keywords: ['armor', 'tether', 'resonance'], armor: 1,
    abilityText: 'Armor 1. Tether. Resonance: Heal 3 Vitality on this unit.',
    echo: echo.healLowest(3),
    flavorText: 'An oak older than the eclipse, bound to every blade that shelters under it.',
    art: ['bastion', ...THORN],
    effects: { resonance: (ctx, a) => a.selfId && healUnit(ctx, a.selfId, 3) },
  }),

  // Gildspire: Aegis on a leash, and Radiance for holding the line.
  xp({
    id: 'gild-bellward-squire', name: 'Bellward Squire', order: 'gildspire', type: 'unit', rarity: 'common',
    cost: 1, attunementReq: 0, power: 1, vitality: 2, keywords: ['aegis', 'tether'],
    abilityText: 'Aegis. Tether.',
    echo: echo.surge(1),
    flavorText: 'Sworn to catch the first blow aimed at a knight. Only the first.',
    art: ['squire', ...GILD],
  }),
  xp({
    id: 'gild-crownlight-vigil', name: 'Crownlight Vigil', order: 'gildspire', type: 'unit', rarity: 'common',
    cost: 3, attunementReq: 1, power: 2, vitality: 4, keywords: ['resonance'],
    abilityText: 'Resonance: If this unit is in a Sanctum, gain +1 Loom next turn. If it is a Vanguard, it gains Aegis.',
    echo: echo.vanguardsTempPower(1),
    flavorText: 'A lamp in the window for the faithful; a shield in the door against the rest.',
    art: ['vigil', ...GILD],
    effects: {
      resonance: (ctx, a) => {
        if (a.slot === 'sanctum') gainSurge(ctx, a.player, 1);
        else if (a.selfId) grantKeyword(ctx, a.selfId, 'aegis');
      },
    },
  }),
  xp({
    id: 'gild-sunless-tithe', name: 'Sunless Tithe', order: 'gildspire', type: 'spell', rarity: 'rare',
    cost: 1, attunementReq: 1, phaseTag: 'eclipse',
    target: { kind: 'shrine' },
    abilityText: 'Choose a Shrine. If you have more Power there than your rival, gain 1 Radiance (2 if the Sundial is at Eclipse) and +1 Loom next turn.',
    echo: echo.duskTithe(),
    flavorText: 'When the sun is gone, the Spire collects its due in candlelight.',
    art: ['sunless', ...GILD],
    effects: {
      spell: (ctx, a) => {
        if (a.target?.kind !== 'shrine' || !leadsShrine(ctx, a.player, a.target.shrine)) return;
        gainRadiance(ctx, a.player, ctx.state.dial === 'eclipse' ? 2 : 1, 'ability');
        gainSurge(ctx, a.player, 1);
      },
    },
  }),
  xp({
    id: 'gild-aurelith-last-bell', name: 'Aurelith, the Last Bell', order: 'gildspire', type: 'unit', rarity: 'mythic',
    cost: 5, attunementReq: 2, power: 3, vitality: 4, keywords: ['aegis', 'resonance'],
    abilityText: 'Aegis. Resonance: Gain 1 Radiance, and the friendly Vanguard at this Shrine gains Aegis.',
    echo: echo.surge(1),
    flavorText: 'Malakor broke nine bells. He never found the tenth.',
    art: ['last-bell', ...GILD],
    effects: {
      resonance: (ctx, a) => {
        gainRadiance(ctx, a.player, 1, 'ability');
        if (!a.shrine) return;
        const front = ctx.state.players[a.player].board[a.shrine].vanguard;
        if (front) grantKeyword(ctx, front.instanceId, 'aegis');
      },
    },
  }),

  // Unbound: glue for both mechanics, and an answer to them.
  xp({
    id: 'unb-gloam-tetherling', name: 'Gloam Tetherling', order: 'unbound', type: 'unit', rarity: 'common',
    cost: 1, attunementReq: 0, power: 1, vitality: 2, keywords: ['tether'],
    abilityText: 'Tether.',
    echo: echo.healVanguards(1),
    flavorText: 'A scrap of eclipse-shadow on a silver thread. It follows whoever is bravest.',
    art: ['tetherling', ...UNB],
  }),
  xp({
    id: 'unb-shrinebell-orrery', name: 'Shrinebell Orrery', order: 'unbound', type: 'unit', rarity: 'rare',
    cost: 3, attunementReq: 1, power: 2, vitality: 4, keywords: ['resonance'],
    abilityText: 'Resonance: Turn the Sundial forward one phase.',
    echo: echo.duskTithe(),
    flavorText: 'Each ring is a Shrine. When all three align, the sky obeys.',
    art: ['orrery', ...UNB],
    effects: { resonance: (ctx) => turnDial(ctx) },
  }),
  xp({
    id: 'unb-unthread', name: 'Unthread', order: 'unbound', type: 'spell', rarity: 'common',
    cost: 1, attunementReq: 0,
    target: { kind: 'unit', side: 'enemy', slot: 'sanctum' },
    abilityText: 'Deal 2 damage to an enemy Sanctum unit. If it has Tether, draw a card.',
    echo: echo.damageTopEnemySanctum(1),
    flavorText: 'Every bond has one thread that holds the rest.',
    art: ['unthread', ...UNB],
    effects: {
      spell: (ctx, a) => {
        const id = targetUnitId(a);
        const u = id ? findUnit(ctx.state, id) : null;
        if (!u) return;
        const tethered = u.keywords.includes('tether');
        dealDamage(ctx, u.instanceId, 2);
        if (tethered) drawCards(ctx, a.player, 1);
      },
    },
  }),
];

// ---------------------------------------------------------------- registry

/** Launch catalog (60) followed by the expansion (18). Appending keeps deck-code indices stable. */
export const CARDS: readonly CardDef[] = [...pyrebound, ...tideglass, ...thornward, ...gildspire, ...unbound, ...eclipseExpansion];

/** The set a card belongs to (cards without an explicit set are Core). */
export const cardSet = (def: CardDef): CardSet => def.set ?? 'core';

const CARD_MAP: ReadonlyMap<string, CardDef> = new Map(CARDS.map((c) => [c.id, c]));

export function getCard(cardId: string): CardDef {
  const def = CARD_MAP.get(cardId);
  if (!def) throw new Error(`Unknown card id: ${cardId}`);
  return def;
}

export function hasCard(cardId: string): boolean {
  return CARD_MAP.has(cardId);
}

/** Catalog index (stable ordering) — used for deck codes. */
export function cardIndex(cardId: string): number {
  return CARDS.findIndex((c) => c.id === cardId);
}
