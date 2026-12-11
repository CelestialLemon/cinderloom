import { describe, expect, it } from 'vitest';
import {
  STARTER_DECKS,
  WARDENS,
  cardSet,
  chooseAiAction,
  createDraft,
  pickDraftPair,
  rollCardChoices,
  dealDamage,
  evaluateState,
  getCard,
  getLegalActions,
  tetherGuard,
  type GameState,
  type GameEvent,
} from '../index';
import { act, ctxFor, give, place, sandbox, types, unit } from './helpers';

// Embers of the Long Eclipse: the two new mechanics (Tether, Resonance), each expansion card's
// behaviour, and the AI's awareness of both.

/** Sandbox with P0 fully attuned, rich in Loom, Sundial parked at Eclipse (no Zenith bonus / Dawn blessing). */
function sb(): GameState {
  const s = sandbox(31);
  s.players[0].attunement = { pyrebound: 3, tideglass: 3, thornward: 3, gildspire: 3 };
  s.players[0].currentLoom = 10;
  s.dial = 'eclipse';
  return s;
}

const noArmor = { armor: 0, keywords: [] };
const of = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

// ---------------------------------------------------------------- Tether

describe('Tether', () => {
  it('redirects spell damage aimed at the Vanguard in front to the Tether unit', () => {
    const s = sb();
    const front = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', noArmor); // 2/4
    const tether = place(s, 'pyre-slagchain-thrall', 1, 'crown', 'sanctum'); // 1/3 Tether
    expect(tetherGuard(s, front)!.instanceId).toBe(tether.instanceId);
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'pyre-flarecallers-bolt'), target: { kind: 'unit', unitId: front.instanceId } });
    expect(unit(r.state, front.instanceId)!.vitality).toBe(4);
    expect(unit(r.state, tether.instanceId)).toBeNull(); // 3 damage kills the 1/3 Thrall
    expect(of(r.events, 'TETHER_GUARDED')[0]).toMatchObject({ tetherId: tether.instanceId, vanguardId: front.instanceId, amount: 3 });
  });

  it('redirects both blows of simultaneous combat, and every unit actually hit is checked for death', () => {
    const s = sb();
    const atk = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'vanguard', noArmor); // 2/4
    const atkTether = place(s, 'unb-gloam-tetherling', 0, 'crown', 'sanctum'); // 1/2
    const def = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', noArmor); // 2/4
    const defTether = place(s, 'unb-gloam-tetherling', 1, 'crown', 'sanctum'); // 1/2
    const r = act(s, { type: 'strike', unitId: atk.instanceId, targetUnitId: def.instanceId });
    expect(unit(r.state, atk.instanceId)!.vitality).toBe(4);
    expect(unit(r.state, def.instanceId)!.vitality).toBe(4);
    expect(unit(r.state, atkTether.instanceId)).toBeNull();
    expect(unit(r.state, defTether.instanceId)).toBeNull();
    expect(of(r.events, 'TETHER_GUARDED')).toHaveLength(2);
  });

  it('redirects a Quickblade blow; the Vanguard still strikes back', () => {
    const s = sb();
    const atk = place(s, 'pyre-sunderflame-champion', 0, 'crown', 'vanguard'); // 4/3 Quickblade
    const def = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', noArmor); // 2/4
    const keeper = place(s, 'thorn-barkbound-keeper', 1, 'crown', 'sanctum'); // 1/5 Armor 1
    const r = act(s, { type: 'strike', unitId: atk.instanceId, targetUnitId: def.instanceId });
    expect(unit(r.state, def.instanceId)!.vitality).toBe(4);
    expect(unit(r.state, keeper.instanceId)!.vitality).toBe(5 - (4 - 1)); // Armor applies on the Tether
    expect(unit(r.state, atk.instanceId)!.vitality).toBe(3 - 2);
  });

  it("uses the Tether unit's own Aegis and Armor", () => {
    const s = sb();
    const front = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', noArmor);
    const squire = place(s, 'gild-bellward-squire', 1, 'crown', 'sanctum'); // Aegis, Tether
    const ctx = ctxFor(s);
    dealDamage(ctx, front.instanceId, 5);
    expect(unit(s, squire.instanceId)!.vitality).toBe(2);
    expect(unit(s, squire.instanceId)!.keywords).not.toContain('aegis');
    expect(unit(s, front.instanceId)!.vitality).toBe(4);
    expect(types(ctx.events)).toContain('AEGIS_BROKEN');
  });

  it('guards only a Vanguard in front of it: not itself as a Vanguard, not a unit at another Shrine', () => {
    const s = sb();
    const lone = place(s, 'unb-gloam-tetherling', 1, 'verdant', 'vanguard');
    expect(tetherGuard(s, lone)).toBeNull();
    const elsewhere = place(s, 'unb-cogwork-sentinel', 1, 'cinder', 'vanguard', noArmor);
    place(s, 'unb-gloam-tetherling', 1, 'crown', 'sanctum');
    expect(tetherGuard(s, elsewhere)).toBeNull();
    const back = place(s, 'unb-cogwork-sentinel', 1, 'cinder', 'sanctum', noArmor);
    expect(tetherGuard(s, back)).toBeNull(); // Sanctum units are never redirected
  });

  it('once the Tether unit dies, the Vanguard takes damage again', () => {
    const s = sb();
    const front = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', noArmor);
    const t = place(s, 'unb-gloam-tetherling', 1, 'crown', 'sanctum');
    const ctx = ctxFor(s);
    dealDamage(ctx, front.instanceId, 2);
    expect(unit(s, t.instanceId)).toBeNull();
    dealDamage(ctx, front.instanceId, 2);
    expect(unit(s, front.instanceId)!.vitality).toBe(2);
  });

  it('does not change Shrine control: a Tether unit still adds its Power at its Shrine', () => {
    const s = sb();
    place(s, 'unb-gloam-tetherling', 0, 'crown', 'sanctum');
    const r = act(s, { type: 'end_turn' });
    expect(of(r.events, 'SHRINE_SCORED').map((e) => e.shrine)).toEqual(['crown']);
  });
});

// ---------------------------------------------------------------- Resonance

describe('Resonance', () => {
  it('fires at the end of your turn, after that Shrine scores, only at Shrines you control', () => {
    const s = sb();
    const held = place(s, 'pyre-sunderflame-champion', 0, 'crown', 'vanguard'); // 4 Power
    const lost = place(s, 'pyre-sunderflame-champion', 0, 'verdant', 'vanguard');
    place(s, 'thorn-cairnstone-golem', 1, 'verdant', 'vanguard', { ...noArmor, power: 6 }); // out-powered: not controlled
    const r = act(s, { type: 'end_turn' });
    const res = of(r.events, 'RESONANCE_TRIGGERED');
    expect(res.map((e) => e.unitId)).toEqual([held.instanceId]);
    const scored = r.events.findIndex((e) => e.type === 'SHRINE_SCORED' && e.shrine === 'crown');
    expect(r.events.findIndex((e) => e.type === 'RESONANCE_TRIGGERED')).toBeGreaterThan(scored);
    expect(unit(r.state, held.instanceId)!.power).toBe(5);
    expect(unit(r.state, lost.instanceId)!.power).toBe(4);
  });

  it("does not fire on the rival's turn, even at a Shrine you control", () => {
    const s = sb();
    const champ = place(s, 'pyre-sunderflame-champion', 1, 'crown', 'vanguard');
    const r = act(s, { type: 'end_turn' }); // P0 ends; P1's champion must not trigger
    expect(of(r.events, 'RESONANCE_TRIGGERED')).toHaveLength(0);
    expect(unit(r.state, champ.instanceId)!.power).toBe(4);
  });

  it('triggers Vanguard then Sanctum, and skips a unit that died to an earlier trigger', () => {
    const s = sb();
    const v = place(s, 'thorn-cairnmoss-shepherd', 0, 'crown', 'vanguard');
    const b = place(s, 'tide-tidelock-oracle', 0, 'crown', 'sanctum');
    const r = act(s, { type: 'end_turn' });
    expect(of(r.events, 'RESONANCE_TRIGGERED').map((e) => e.unitId)).toEqual([v.instanceId, b.instanceId]);
  });

  it('every Resonance card carries the keyword, a hook and "Resonance:" in its text', () => {
    const xp = ['pyre-kindleclaw-raider', 'pyre-sunderflame-champion', 'tide-tidelock-oracle', 'tide-nyxara-unsetting-moon', 'thorn-cairnmoss-shepherd', 'thorn-wyrdoak-bastion', 'gild-crownlight-vigil', 'gild-aurelith-last-bell', 'unb-shrinebell-orrery'];
    for (const id of xp) {
      const c = getCard(id);
      expect(cardSet(c)).toBe('eclipse');
      expect(c.keywords).toContain('resonance');
      expect(c.effects.resonance, id).toBeTypeOf('function');
      expect(c.abilityText).toMatch(/Resonance:/);
    }
  });
});

// ---------------------------------------------------------------- card behaviour

/** End P0's turn holding Crown Spire with `cardId` at `slot`; returns the result. */
function resonateAtCrown(cardId: string, slot: 'vanguard' | 'sanctum' = 'vanguard', setup?: (s: GameState) => void) {
  const s = sb();
  const u = place(s, cardId, 0, 'crown', slot);
  setup?.(s);
  return { s, u, r: act(s, { type: 'end_turn' }) };
}

describe('Embers of the Long Eclipse cards', () => {
  it('Kindleclaw Raider: Resonance deals 1 to each enemy unit at its Shrine', () => {
    const { r } = resonateAtCrown('pyre-kindleclaw-raider', 'vanguard', (s) => {
      place(s, 'unb-prism-wisp', 1, 'crown', 'sanctum', { power: 0, vitality: 3, maxVitality: 3 });
      place(s, 'unb-prism-wisp', 1, 'verdant', 'sanctum', { power: 0, vitality: 3, maxVitality: 3 });
    });
    const dmg = of(r.events, 'UNIT_DAMAGED').filter((e) => e.amount === 1);
    expect(dmg).toHaveLength(1);
  });

  it('Slagchain Thrall: On Death the friendly Vanguard at its Shrine gains +1 Power', () => {
    const s = sb();
    const front = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', noArmor);
    place(s, 'pyre-slagchain-thrall', 1, 'crown', 'sanctum');
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'pyre-flarecallers-bolt'), target: { kind: 'unit', unitId: front.instanceId } });
    expect(unit(r.state, front.instanceId)!.power).toBe(3);
  });

  it('Ashfall Reckoning: 1 damage plus 1 per 3 cards in your Kindle pile', () => {
    const s = sb();
    const t = place(s, 'thorn-cairnstone-golem', 1, 'cinder', 'vanguard', noArmor); // 4/6
    for (let i = 0; i < 7; i++) s.players[0].kindlePile.push({ instanceId: `k${i}`, cardId: 'unb-prism-wisp', owner: 0 });
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'pyre-ashfall-reckoning'), target: { kind: 'unit', unitId: t.instanceId } });
    expect(unit(r.state, t.instanceId)!.vitality).toBe(6 - 3);
  });

  it('Sunderflame Champion: Quickblade, and Resonance grants a permanent +1 Power', () => {
    const { r, u } = resonateAtCrown('pyre-sunderflame-champion');
    expect(getCard(u.cardId).keywords).toContain('quickblade');
    expect(unit(r.state, u.instanceId)).toMatchObject({ power: 5, tempPower: 0 });
  });

  it('Rimewell Tender: On Death draws a card', () => {
    const s = sb();
    s.activePlayer = 0;
    const t = place(s, 'tide-rimewell-tender', 0, 'crown', 'sanctum');
    const before = s.players[0].hand.length;
    const ctx = ctxFor(s);
    dealDamage(ctx, t.instanceId, 5);
    expect(s.players[0].hand.length).toBe(before + 1);
  });

  it('Tidelock Oracle: Volley, and Resonance draws a card', () => {
    const { r } = resonateAtCrown('tide-tidelock-oracle', 'sanctum');
    expect(getCard('tide-tidelock-oracle').keywords).toContain('volley');
    const drawnBeforeTurnEnd = r.events.slice(0, r.events.findIndex((e) => e.type === 'TURN_ENDED')).filter((e) => e.type === 'CARD_DRAWN');
    expect(drawnBeforeTurnEnd).toHaveLength(1);
  });

  it('Nyxara: Deploy turns the Sundial to Eclipse (at most two turns); Resonance freezes enemies at her Shrine', () => {
    for (const [from, turns] of [['dawn', 2], ['zenith', 1], ['eclipse', 0]] as const) {
      const s = sb();
      s.dial = from;
      const id = give(s, 0, 'tide-nyxara-unsetting-moon');
      const r = act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'crown', slot: 'vanguard' });
      expect(r.state.dial).toBe('eclipse');
      expect(of(r.events, 'DIAL_TURNED')).toHaveLength(turns);
    }
    const { r } = resonateAtCrown('tide-nyxara-unsetting-moon', 'vanguard', (s) => {
      place(s, 'unb-prism-wisp', 1, 'crown', 'sanctum', { power: 0 });
    });
    expect(of(r.events, 'UNIT_FROZEN')).toHaveLength(1);
  });

  it('Barkbound Keeper: Armor 1 and Tether', () => {
    const c = getCard('thorn-barkbound-keeper');
    expect(c.armor).toBe(1);
    expect(c.keywords).toEqual(expect.arrayContaining(['armor', 'tether']));
  });

  it('Cairnmoss Shepherd: Resonance gives each friendly unit at its Shrine +1 Vitality', () => {
    const { r, u } = resonateAtCrown('thorn-cairnmoss-shepherd', 'vanguard', (s) => {
      place(s, 'unb-prism-wisp', 0, 'crown', 'sanctum');
    });
    expect(unit(r.state, u.instanceId)).toMatchObject({ vitality: 4, maxVitality: 4 });
    const wisp = r.state.players[0].board.crown.sanctum!;
    expect(wisp.maxVitality).toBe(getCard('unb-prism-wisp').vitality! + 1);
  });

  it('Rootbinding: a friendly Sanctum unit gains Tether and +3 Vitality, then guards its Vanguard', () => {
    const s = sb();
    const front = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'vanguard', noArmor);
    const back = place(s, 'unb-prism-wisp', 0, 'crown', 'sanctum');
    const id = give(s, 0, 'thorn-rootbinding');
    const targets = getLegalActions(s).filter((a) => a.type === 'play_spell' && a.cardInstanceId === id);
    expect(targets.every((a) => a.type === 'play_spell' && a.target?.kind === 'unit' && a.target.unitId === back.instanceId)).toBe(true);
    const r = act(s, { type: 'play_spell', cardInstanceId: id, target: { kind: 'unit', unitId: back.instanceId } });
    const b = unit(r.state, back.instanceId)!;
    expect(b.keywords).toContain('tether');
    expect(b.maxVitality).toBe(getCard('unb-prism-wisp').vitality! + 3);
    expect(tetherGuard(r.state, unit(r.state, front.instanceId)!)!.instanceId).toBe(back.instanceId);
  });

  it('Wyrdoak Bastion: Resonance heals 3 on itself', () => {
    const { r, u } = resonateAtCrown('thorn-wyrdoak-bastion', 'sanctum', (s) => {
      s.players[0].board.crown.sanctum!.vitality = 2;
    });
    expect(unit(r.state, u.instanceId)!.vitality).toBe(5);
  });

  it('Bellward Squire: Aegis and Tether on a 1-cost body', () => {
    const c = getCard('gild-bellward-squire');
    expect([c.cost, c.keywords]).toEqual([1, ['aegis', 'tether']]);
  });

  it('Crownlight Vigil: Resonance gives +1 Loom next turn from the Sanctum, Aegis as a Vanguard', () => {
    const fromBack = resonateAtCrown('gild-crownlight-vigil', 'sanctum');
    const surges = of(fromBack.r.events, 'SURGE_GAINED');
    expect(surges).toHaveLength(2); // Crown Spire blessing + Vigil
    const fromFront = resonateAtCrown('gild-crownlight-vigil', 'vanguard');
    expect(unit(fromFront.r.state, fromFront.u.instanceId)!.keywords).toContain('aegis');
    expect(of(fromFront.r.events, 'SURGE_GAINED')).toHaveLength(1);
  });

  it('Sunless Tithe: Radiance and surge only if you lead the Shrine; 2 Radiance at Eclipse', () => {
    for (const [dial, gain] of [['eclipse', 2], ['zenith', 1]] as const) {
      const s = sb();
      s.dial = dial;
      place(s, 'unb-cogwork-sentinel', 0, 'crown', 'vanguard', noArmor);
      const id = give(s, 0, 'gild-sunless-tithe');
      const r = act(s, { type: 'play_spell', cardInstanceId: id, target: { kind: 'shrine', shrine: 'crown' } });
      expect(r.state.players[0].radiance - s.players[0].radiance).toBe(gain);
      expect(r.state.players[0].surgeLoom - s.players[0].surgeLoom).toBe(1);
      const miss = act(s, { type: 'play_spell', cardInstanceId: id, target: { kind: 'shrine', shrine: 'verdant' } });
      expect(miss.state.players[0].radiance).toBe(s.players[0].radiance);
    }
  });

  it('Aurelith: Resonance gains 1 Radiance and grants Aegis to the Vanguard at her Shrine', () => {
    const { s, r } = resonateAtCrown('gild-aurelith-last-bell', 'sanctum', (st) => {
      place(st, 'unb-cogwork-sentinel', 0, 'crown', 'vanguard', noArmor);
    });
    const abilityGain = of(r.events, 'RADIANCE_GAINED').filter((e) => e.source === 'ability');
    expect(abilityGain.map((e) => e.amount)).toEqual([1]);
    expect(r.state.players[0].board.crown.vanguard!.keywords).toContain('aegis');
    expect(r.state.players[0].radiance).toBeGreaterThan(s.players[0].radiance);
  });

  it('Gloam Tetherling: a 1-cost Tether', () => {
    expect(getCard('unb-gloam-tetherling')).toMatchObject({ cost: 1, power: 1, vitality: 2, keywords: ['tether'] });
  });

  it('Shrinebell Orrery: Resonance turns the Sundial forward one phase', () => {
    const s = sb();
    s.dial = 'dawn';
    const u = place(s, 'unb-shrinebell-orrery', 0, 'crown', 'sanctum');
    const ctx = ctxFor(s);
    getCard(u.cardId).effects.resonance!(ctx, { player: 0, selfId: u.instanceId, shrine: 'crown', slot: 'sanctum' });
    expect(s.dial).toBe('zenith');
  });

  it('Unthread: 2 damage to an enemy Sanctum unit; draws only if it had Tether', () => {
    const s = sb();
    const t = place(s, 'unb-gloam-tetherling', 1, 'crown', 'sanctum');
    const plain = place(s, 'unb-cogwork-sentinel', 1, 'verdant', 'sanctum', noArmor);
    const id = give(s, 0, 'unb-unthread');
    const hand = s.players[0].hand.length - 1;
    const a = act(s, { type: 'play_spell', cardInstanceId: id, target: { kind: 'unit', unitId: t.instanceId } });
    expect(unit(a.state, t.instanceId)).toBeNull();
    expect(a.state.players[0].hand.length).toBe(hand + 1);
    const b = act(s, { type: 'play_spell', cardInstanceId: id, target: { kind: 'unit', unitId: plain.instanceId } });
    expect(unit(b.state, plain.instanceId)!.vitality).toBe(2);
    expect(b.state.players[0].hand.length).toBe(hand);
  });

  it('Duskfall echo (Sunless Tithe, Orrery): 1 Radiance at Eclipse, otherwise +1 Loom next turn', () => {
    const s = sb();
    const id = give(s, 0, 'unb-shrinebell-orrery');
    expect(act(s, { type: 'kindle', cardInstanceId: id }).state.players[0].radiance).toBe(s.players[0].radiance + 1);
    s.dial = 'dawn';
    const k = act(s, { type: 'kindle', cardInstanceId: id });
    expect([k.state.players[0].radiance, k.state.players[0].surgeLoom]).toEqual([s.players[0].radiance, s.players[0].surgeLoom + 1]);
  });
});

// ---------------------------------------------------------------- AI awareness

describe('AI awareness of Tether and Resonance', () => {
  it('values a Tether unit behind a Vanguard above the same unit alone in a Sanctum', () => {
    const behind = sb();
    place(behind, 'unb-cogwork-sentinel', 0, 'verdant', 'vanguard', noArmor);
    place(behind, 'unb-gloam-tetherling', 0, 'verdant', 'sanctum');
    const untethered = sb();
    place(untethered, 'unb-cogwork-sentinel', 0, 'verdant', 'vanguard', noArmor);
    place(untethered, 'unb-gloam-tetherling', 0, 'verdant', 'sanctum', { keywords: [] });
    expect(evaluateState(behind, 0, 'zealot')).toBeGreaterThan(evaluateState(untethered, 0, 'zealot'));
  });

  it('prefers to deploy a Tether unit behind its own Vanguard', () => {
    const s = sb();
    s.players[0].currentLoom = 1;
    place(s, 'unb-cogwork-sentinel', 0, 'crown', 'vanguard', { ...noArmor, actedThisTurn: true });
    // The other Shrines are firmly held by the rival, so the choice is about where the Tether helps.
    place(s, 'thorn-cairnstone-golem', 1, 'verdant', 'vanguard', { power: 6 });
    place(s, 'thorn-cairnstone-golem', 1, 'cinder', 'vanguard', { power: 6 });
    place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', noArmor);
    const id = give(s, 0, 'unb-gloam-tetherling');
    const a = chooseAiAction(s, 'zealot', 1);
    expect(a).toMatchObject({ type: 'play_unit', cardInstanceId: id, shrine: 'crown', slot: 'sanctum' });
  });

  it('values a held Resonance unit above the same unit at a contested Shrine', () => {
    const held = sb();
    place(held, 'gild-aurelith-last-bell', 0, 'crown', 'sanctum');
    const contested = sb();
    place(contested, 'gild-aurelith-last-bell', 0, 'crown', 'sanctum');
    place(contested, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', { ...noArmor, power: 3 });
    place(held, 'unb-cogwork-sentinel', 1, 'verdant', 'vanguard', { ...noArmor, power: 3 });
    expect(evaluateState(held, 0, 'zealot')).toBeGreaterThan(evaluateState(contested, 0, 'zealot'));
  });

  it('Morwen fields an expansion-heavy Pyrebound/Tideglass deck', () => {
    const morwen = WARDENS.find((w) => w.id === 'morwen')!;
    expect(morwen.tier).toBe('zealot');
    expect(morwen.deck.filter((id) => cardSet(getCard(id)) === 'eclipse').length).toBeGreaterThanOrEqual(12);
    expect(STARTER_DECKS.some((d) => d.id === 'tethered-dusk')).toBe(true);
  });
});

// ---------------------------------------------------------------- integration

describe('Expansion cards reach every card pool', () => {
  it('Sanctum Draft offers expansion cards for their Orders', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      let d = createDraft(['thornward', 'gildspire'], seed);
      while (!d.completed) {
        for (const pair of d.options!) for (const id of pair) seen.add(id);
        d = pickDraftPair(d, 0);
      }
    }
    const xp = [...seen].filter((id) => cardSet(getCard(id)) === 'eclipse');
    expect(xp).toEqual(expect.arrayContaining(['thorn-barkbound-keeper', 'gild-bellward-squire', 'unb-gloam-tetherling']));
    expect(xp.some((id) => id.startsWith('pyre-') || id.startsWith('tide-'))).toBe(false);
  });

  it('Sanctum Trial Recruit can offer expansion cards', () => {
    const deck = STARTER_DECKS.find((d) => d.id === 'cinderbriar')!.cards;
    const seen = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) for (const id of rollCardChoices(deck, 1, { state: seed })) seen.add(id);
    expect([...seen].filter((id) => cardSet(getCard(id)) === 'eclipse').length).toBeGreaterThanOrEqual(6);
  });
});
