import { describe, expect, it } from 'vitest';
import {
  CARDS,
  ORDERS,
  cardSet,
  dealDamage,
  getCard,
  getLegalActions,
  getValidTargets,
  isLegalAction,
  turnDial,
  type CardDef,
  type GameState,
} from '../index';
import { act, ctxFor, give, passRound, place, sandbox, types, unit } from './helpers';

const HEX = /^#[0-9a-f]{6}$/i;

describe('catalog integrity', () => {
  it('has 78 unique cards: a 60-card Core (12 per Order, 2 Mythics each) then the 18-card expansion', () => {
    expect(CARDS).toHaveLength(78);
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(78);
    expect(new Set(CARDS.map((c) => c.name)).size).toBe(78);
    const core = CARDS.filter((c) => cardSet(c) === 'core');
    const xp = CARDS.filter((c) => cardSet(c) === 'eclipse');
    expect(core).toHaveLength(60);
    expect(xp).toHaveLength(18);
    // The expansion is appended, so Core catalog indices (and CL1 deck codes) are unchanged.
    expect(CARDS.slice(0, 60).every((c) => cardSet(c) === 'core')).toBe(true);
    for (const o of ORDERS) {
      const cards = core.filter((c) => c.order === o);
      expect(cards, o).toHaveLength(12);
      expect(cards.filter((c) => c.rarity === 'mythic'), o).toHaveLength(2);
    }
    expect(Object.fromEntries(ORDERS.map((o) => [o, xp.filter((c) => c.order === o).length]))).toEqual({
      pyrebound: 4,
      tideglass: 3,
      thornward: 4,
      gildspire: 4,
      unbound: 3,
    });
    expect(xp.filter((c) => c.rarity === 'mythic').map((c) => c.id).sort()).toEqual(['gild-aurelith-last-bell', 'tide-nyxara-unsetting-moon']);
    // Every expansion card but one plays into Tether, Resonance or the Eclipse; Ashfall Reckoning is the Kindle-pile payoff.
    const offTheme = xp.filter((c) => !(c.keywords?.includes('tether') || c.keywords?.includes('resonance') || /Tether|Resonance|Eclipse/.test(c.abilityText + c.kindleText)));
    expect(offTheme.map((c) => c.id)).toEqual(['pyre-ashfall-reckoning']);
  });

  it('has 56 units and 22 spells across a 1–7 curve', () => {
    const units = CARDS.filter((c) => c.type === 'unit').length;
    expect(units).toBe(56);
    expect(CARDS.length - units).toBe(22);
    const costs = new Set(CARDS.map((c) => c.cost));
    for (let i = 1; i <= 7; i++) expect(costs.has(i), `cost ${i}`).toBe(true);
    for (const c of CARDS) {
      expect(c.cost).toBeGreaterThanOrEqual(1);
      expect(c.cost).toBeLessThanOrEqual(7);
      expect(c.attunementReq).toBeGreaterThanOrEqual(0);
      expect(c.attunementReq).toBeLessThanOrEqual(3);
    }
  });

  it.each(CARDS.map((c) => [c.id, c] as const))('%s has complete, consistent data', (_id, c: CardDef) => {
    expect(c.abilityText.trim().length).toBeGreaterThan(0);
    expect(c.kindleText.trim().length).toBeGreaterThan(0);
    expect(c.flavorText.trim().length).toBeGreaterThan(0);
    expect(c.artSpec.motif.length).toBeGreaterThan(0);
    for (const col of [c.artSpec.primaryColor, c.artSpec.secondaryColor, c.artSpec.accentColor]) expect(col).toMatch(HEX);
    expect(typeof c.effects.kindleEcho).toBe('function');

    if (c.type === 'unit') {
      expect(c.power).toBeGreaterThanOrEqual(0);
      expect(c.vitality).toBeGreaterThanOrEqual(1);
      expect(c.effects.spell).toBeUndefined();
    } else {
      expect(c.power).toBeUndefined();
      expect(c.vitality).toBeUndefined();
      expect(c.keywords).toBeUndefined();
      expect(typeof c.effects.spell).toBe('function');
    }

    // Keywords are printed in the ability text, and Armor N matches the armor field.
    const kw = c.keywords ?? [];
    const label: Record<string, string> = { swift: 'Swift.', volley: 'Volley', aegis: 'Aegis', quickblade: 'Quickblade', stalwart: 'Stalwart', tether: 'Tether.', resonance: 'Resonance:' };
    for (const k of kw) if (k !== 'armor') expect(c.abilityText).toContain(label[k]);
    expect(kw.includes('armor')).toBe((c.armor ?? 0) > 0);
    if ((c.armor ?? 0) > 0) expect(c.abilityText).toContain(`Armor ${c.armor}.`);
    else expect(c.abilityText).not.toMatch(/^Armor \d/);

    // Trigger keywords in text ⇔ implemented hooks.
    const fx = c.effects;
    expect(/Deploy:/.test(c.abilityText)).toBe(!!fx.deploy);
    expect(/Channel:/.test(c.abilityText)).toBe(!!fx.channel);
    expect(/On Dial Turn:/.test(c.abilityText)).toBe(!!fx.dialTurn);
    expect(/On Turn Start:/.test(c.abilityText)).toBe(!!fx.turnStart);
    expect(/On Death:/.test(c.abilityText)).toBe(!!fx.death);
    expect(/Claims/.test(c.abilityText)).toBe(!!fx.claim);
    expect(/Whenever you cast a spell/.test(c.abilityText)).toBe(!!fx.friendlySpell);
    // Resonance: the keyword, the "Resonance:" text and the hook always come together.
    expect(/Resonance:/.test(c.abilityText)).toBe(!!fx.resonance);
    expect(!!c.keywords?.includes('resonance')).toBe(!!fx.resonance);
    // Phase-tagged cards reference their phase.
    if (c.phaseTag) expect(c.abilityText.toLowerCase()).toContain(c.phaseTag);
  });
});

// ---------------------------------------------------------------- live harness

/** A busy board: both sides have units in several slots, P0 has open slots everywhere but Verdant Vanguard. */
function harness(): GameState {
  const s = sandbox(11);
  s.players[0].attunement = { pyrebound: 3, tideglass: 3, thornward: 3, gildspire: 3 };
  s.players[0].currentLoom = 10;
  place(s, 'unb-relic-hound', 0, 'verdant', 'vanguard');
  place(s, 'unb-cogwork-sentinel', 0, 'crown', 'sanctum');
  place(s, 'unb-cogwork-sentinel', 1, 'verdant', 'vanguard');
  place(s, 'unb-prism-wisp', 1, 'verdant', 'sanctum');
  place(s, 'unb-relic-hound', 1, 'crown', 'vanguard');
  place(s, 'thorn-mossback-sentry', 1, 'cinder', 'vanguard');
  place(s, 'gild-brasswing-acolyte', 1, 'cinder', 'sanctum');
  return s;
}

describe('live game harness: every card runs cleanly', () => {
  it.each(CARDS.map((c) => [c.id] as const))('%s: Kindle Echo', (id) => {
    const s = harness();
    const inst = give(s, 0, id);
    const r = act(s, { type: 'kindle', cardInstanceId: inst });
    expect(types(r.events)).toContain('KINDLE_ECHO');
    expect(r.state.players[0].kindlePile.at(-1)!.cardId).toBe(id);
  });

  it.each(CARDS.map((c) => [c.id] as const))('%s: every legal play resolves', (id) => {
    const s = harness();
    const inst = give(s, 0, id);
    const plays = getLegalActions(s).filter((a) => (a.type === 'play_unit' || a.type === 'play_spell') && a.cardInstanceId === inst);
    expect(plays.length).toBeGreaterThan(0);
    for (const a of plays) {
      const r = act(s, a);
      expect(types(r.events)).toContain(getCard(id).type === 'unit' ? 'UNIT_DEPLOYED' : 'SPELL_CAST');
      expect(r.state.players[0].hand.some((c) => c.instanceId === inst)).toBe(false);
    }
  });

  it.each(CARDS.filter((c) => c.type === 'unit').map((c) => [c.id] as const))('%s: channel / dial / turn-start / death hooks run', (id) => {
    const s = harness();
    const u = place(s, id, 0, 'cinder', 'sanctum');
    const front = place(s, 'unb-cogwork-sentinel', 0, 'cinder', 'vanguard');
    expect(front).toBeTruthy();
    const ch = act(s, { type: 'channel', unitId: u.instanceId });
    expect(types(ch.events)).toContain('UNIT_CHANNELED');
    const ctx = ctxFor(structuredClone(s));
    turnDial(ctx);
    dealDamage(ctx, u.instanceId, 99); // may only strip Aegis
    dealDamage(ctx, u.instanceId, 99);
    expect(unit(ctx.state, u.instanceId)).toBeNull();
    expect(types(ctx.events)).toContain('UNIT_DIED');
    const round = passRound(s);
    expect(round.state.phase === 'playing' || round.state.phase === 'gameover').toBe(true);
  });
});

// ---------------------------------------------------------------- behaviour matches text

/** Sandbox with P0 fully attuned and rich in Loom. */
function sb(): GameState {
  const s = sandbox(21);
  s.players[0].attunement = { pyrebound: 3, tideglass: 3, thornward: 3, gildspire: 3 };
  s.players[0].currentLoom = 10;
  return s;
}

const noArmor = { armor: 0, keywords: [] };

describe('Pyrebound cards', () => {
  it('Kilnspark Imp is Swift; echo hits the highest-Power enemy Vanguard (leftmost tie)', () => {
    const s = sb();
    const a = place(s, 'unb-cogwork-sentinel', 1, 'verdant', 'vanguard', noArmor);
    const b = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', noArmor);
    const r = act(s, { type: 'kindle', cardInstanceId: give(s, 0, 'pyre-kilnspark-imp') });
    expect(unit(r.state, a.instanceId)!.vitality).toBe(3);
    expect(unit(r.state, b.instanceId)!.vitality).toBe(4);
    const imp = give(s, 0, 'pyre-kilnspark-imp');
    const p = act(s, { type: 'play_unit', cardInstanceId: imp, shrine: 'cinder', slot: 'vanguard' });
    expect(isLegalAction(p.state, { type: 'claim', unitId: imp })).toBe(true);
  });

  it('Ashbrand Hurler deals 1 to an enemy at its Shrine; echo hits highest-Power enemy Sanctum', () => {
    const s = sb();
    const t = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'sanctum', noArmor);
    const h = give(s, 0, 'pyre-ashbrand-hurler');
    const r = act(s, { type: 'play_unit', cardInstanceId: h, shrine: 'crown', slot: 'vanguard', targetId: t.instanceId });
    expect(unit(r.state, t.instanceId)!.vitality).toBe(3);
    const k = act(s, { type: 'kindle', cardInstanceId: h });
    expect(unit(k.state, t.instanceId)!.vitality).toBe(3);
  });

  it('Bellows Runner echo buffs units at Cinder Vault only', () => {
    const s = sb();
    const c = place(s, 'unb-prism-wisp', 0, 'cinder', 'sanctum');
    const v = place(s, 'unb-prism-wisp', 0, 'verdant', 'vanguard');
    const r = act(s, { type: 'kindle', cardInstanceId: give(s, 0, 'pyre-bellows-runner') });
    expect(unit(r.state, c.instanceId)!.tempPower).toBe(1);
    expect(unit(r.state, v.instanceId)!.tempPower).toBe(0);
  });

  it("Smelter's Offering damages a friendly unit and grants 2 Loom now; echo grants surge", () => {
    const s = sb();
    const f = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'sanctum', noArmor);
    const id = give(s, 0, 'pyre-smelters-offering');
    const r = act(s, { type: 'play_spell', cardInstanceId: id, target: { kind: 'unit', unitId: f.instanceId } });
    expect(unit(r.state, f.instanceId)!.vitality).toBe(2);
    expect(r.state.players[0].currentLoom).toBe(10 - 1 + 2);
    expect(act(s, { type: 'kindle', cardInstanceId: id }).state.players[0].surgeLoom).toBe(1);
  });

  it("Flarecaller's Bolt deals 3 to an enemy unit", () => {
    const s = sb();
    const t = place(s, 'unb-cogwork-sentinel', 1, 'cinder', 'sanctum', noArmor);
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'pyre-flarecallers-bolt'), target: { kind: 'unit', unitId: t.instanceId } });
    expect(unit(r.state, t.instanceId)!.vitality).toBe(1);
  });

  it('Slagforged Duelist gains +1 Power only when deployed at Zenith; echo buffs Vanguards', () => {
    const s = sb();
    const id = give(s, 0, 'pyre-slagforged-duelist');
    expect(unit(act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'crown', slot: 'vanguard' }).state, id)!.power).toBe(3);
    s.dial = 'zenith';
    expect(unit(act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'crown', slot: 'vanguard' }).state, id)!.power).toBe(4);
    const v = place(s, 'unb-prism-wisp', 0, 'verdant', 'vanguard');
    const b = place(s, 'unb-prism-wisp', 0, 'verdant', 'sanctum');
    const k = act(s, { type: 'kindle', cardInstanceId: id });
    expect(unit(k.state, v.instanceId)!.tempPower).toBe(1);
    expect(unit(k.state, b.instanceId)!.tempPower).toBe(0);
  });

  it('Cinderwake Zealot deals 2 to the enemy Vanguard at its Shrine on death', () => {
    const s = sb();
    const z = place(s, 'pyre-cinderwake-zealot', 0, 'crown', 'vanguard'); // 3/2
    const foe = place(s, 'thorn-cairnstone-golem', 1, 'crown', 'vanguard', noArmor); // 4/6
    const r = act(s, { type: 'strike', unitId: z.instanceId, targetUnitId: foe.instanceId });
    expect(unit(r.state, z.instanceId)).toBeNull();
    expect(unit(r.state, foe.instanceId)!.vitality).toBe(6 - 3 - 2);
  });

  it('Zenith Brand grants +1 Power permanently, +2 at Zenith; echo gives top Vanguard +2 this turn', () => {
    const s = sb();
    const f = place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard');
    const id = give(s, 0, 'pyre-zenith-brand');
    const play = (st: GameState) => act(st, { type: 'play_spell', cardInstanceId: id, target: { kind: 'unit', unitId: f.instanceId } });
    expect(unit(play(s).state, f.instanceId)).toMatchObject({ power: 2, tempPower: 0 });
    expect(unit(act(play(s).state, { type: 'end_turn' }).state, f.instanceId)!.power).toBe(2);
    s.dial = 'zenith';
    expect(unit(play(s).state, f.instanceId)).toMatchObject({ power: 3, tempPower: 0 });
    expect(unit(act(s, { type: 'kindle', cardInstanceId: id }).state, f.instanceId)!.tempPower).toBe(2);
  });

  it('Forgeheart Berserker is Swift with Quickblade', () => {
    const s = sb();
    const id = give(s, 0, 'pyre-forgeheart-berserker');
    const foe = place(s, 'pyre-bellows-runner', 1, 'crown', 'vanguard');
    const r = act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'crown', slot: 'vanguard' });
    const r2 = act(r.state, { type: 'strike', unitId: id, targetUnitId: foe.instanceId });
    expect(unit(r2.state, id)!.vitality).toBe(4);
  });

  it('Furnace Volley deals 2 to each enemy unit at the chosen Shrine', () => {
    const s = sb();
    const a = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', noArmor);
    const b = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'sanctum', noArmor);
    const c = place(s, 'unb-cogwork-sentinel', 1, 'cinder', 'sanctum', noArmor);
    const mine = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'sanctum', noArmor);
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'pyre-furnace-volley'), target: { kind: 'shrine', shrine: 'crown' } });
    expect([a, b, c, mine].map((u) => unit(r.state, u.instanceId)!.vitality)).toEqual([2, 2, 4, 4]);
  });

  it('Vorrak damages another friendly unit and grants 2 Radiance; echo grants +2 surge', () => {
    const s = sb();
    const f = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'sanctum', noArmor);
    const id = give(s, 0, 'pyre-vorrak-ember-tithe');
    expect(isLegalAction(s, { type: 'play_unit', cardInstanceId: id, shrine: 'cinder', slot: 'vanguard' })).toBe(false);
    const r = act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'cinder', slot: 'vanguard', targetId: f.instanceId });
    expect(unit(r.state, f.instanceId)!.vitality).toBe(2);
    expect(r.state.players[0].radiance).toBe(2);
    expect(isLegalAction(r.state, { type: 'claim', unitId: id })).toBe(true);
    expect(act(s, { type: 'kindle', cardInstanceId: id }).state.players[0].surgeLoom).toBe(2);
  });

  it('Ignatra deals 2 to each enemy unit at its Shrine; echo deals 1 to each enemy Vanguard', () => {
    const s = sb();
    const a = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', noArmor);
    const b = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'sanctum', noArmor);
    const c = place(s, 'unb-cogwork-sentinel', 1, 'verdant', 'vanguard', noArmor);
    const id = give(s, 0, 'pyre-ignatra-crucible-queen');
    const r = act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'crown', slot: 'vanguard' });
    expect([a, b, c].map((u) => unit(r.state, u.instanceId)!.vitality)).toEqual([2, 2, 4]);
    const k = act(s, { type: 'kindle', cardInstanceId: id });
    expect([a, b, c].map((u) => unit(k.state, u.instanceId)!.vitality)).toEqual([3, 4, 3]);
  });
});

describe('Tideglass cards', () => {
  it('Glassmere Skimmer has Volley; echo draws a card', () => {
    const s = sb();
    const id = give(s, 0, 'tide-glassmere-skimmer');
    const hand = s.players[0].hand.length;
    expect(act(s, { type: 'kindle', cardInstanceId: id }).state.players[0].hand.length).toBe(hand); // -1 kindled +1 drawn
    expect(getCard('tide-glassmere-skimmer').keywords).toContain('volley');
  });

  it('Rimecoil Adept freezes an enemy at its Shrine; echo freezes top enemy Vanguard', () => {
    const s = sb();
    const t = place(s, 'unb-relic-hound', 1, 'crown', 'sanctum');
    const id = give(s, 0, 'tide-rimecoil-adept');
    expect(getValidTargets(s, id, 'verdant')).toEqual([]);
    const r = act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'crown', slot: 'vanguard', targetId: t.instanceId });
    expect(unit(r.state, t.instanceId)!.frozen).toBe(1);
    const v = place(s, 'unb-relic-hound', 1, 'cinder', 'vanguard');
    expect(unit(act(s, { type: 'kindle', cardInstanceId: id }).state, v.instanceId)!.frozen).toBe(1);
  });

  it('Mirrorpool Seer Channel draws; echo grants surge', () => {
    const s = sb();
    const u = place(s, 'tide-mirrorpool-seer', 0, 'crown', 'sanctum');
    const hand = s.players[0].hand.length;
    expect(act(s, { type: 'channel', unitId: u.instanceId }).state.players[0].hand.length).toBe(hand + 1);
    expect(act(s, { type: 'kindle', cardInstanceId: give(s, 0, 'tide-mirrorpool-seer') }).state.players[0].surgeLoom).toBe(1);
  });

  it('Ebbing Pull moves an enemy Vanguard back into its empty Sanctum', () => {
    const s = sb();
    const t = place(s, 'unb-relic-hound', 1, 'crown', 'vanguard');
    place(s, 'unb-relic-hound', 1, 'verdant', 'vanguard');
    place(s, 'unb-prism-wisp', 1, 'verdant', 'sanctum');
    const id = give(s, 0, 'tide-ebbing-pull');
    expect(getValidTargets(s, id)).toEqual([{ kind: 'unit', unitId: t.instanceId }]);
    const r = act(s, { type: 'play_spell', cardInstanceId: id, target: { kind: 'unit', unitId: t.instanceId } });
    expect(r.state.players[1].board.crown.sanctum?.instanceId).toBe(t.instanceId);
    expect(r.state.players[1].board.crown.vanguard).toBeNull();
    expect(types(r.events)).toContain('UNIT_DISPLACED');
  });

  it('Tidewright Archer echo hits highest-Power enemy Sanctum', () => {
    const s = sb();
    const lo = place(s, 'unb-prism-wisp', 1, 'verdant', 'sanctum', { vitality: 3, maxVitality: 3 });
    const hi = place(s, 'unb-relic-hound', 1, 'cinder', 'sanctum');
    const r = act(s, { type: 'kindle', cardInstanceId: give(s, 0, 'tide-tidewright-archer') });
    expect(unit(r.state, lo.instanceId)!.vitality).toBe(3);
    expect(unit(r.state, hi.instanceId)!.vitality).toBe(1);
  });

  it('Recall Current returns an enemy unit costing 3 or less to hand', () => {
    const s = sb();
    const cheap = place(s, 'unb-relic-hound', 1, 'crown', 'vanguard');
    place(s, 'unb-riftstone-colossus', 1, 'verdant', 'vanguard');
    const id = give(s, 0, 'tide-recall-current');
    expect(getValidTargets(s, id)).toEqual([{ kind: 'unit', unitId: cheap.instanceId }]);
    const r = act(s, { type: 'play_spell', cardInstanceId: id, target: { kind: 'unit', unitId: cheap.instanceId } });
    expect(unit(r.state, cheap.instanceId)).toBeNull();
    expect(r.state.players[1].hand.some((c) => c.instanceId === cheap.instanceId)).toBe(true);
  });

  it('Chronomirror Echo draws 2, or 3 at Eclipse', () => {
    const s = sb();
    const id = give(s, 0, 'tide-chronomirror-echo');
    const hand = s.players[0].hand.length;
    expect(act(s, { type: 'play_spell', cardInstanceId: id }).state.players[0].hand.length).toBe(hand - 1 + 2);
    s.dial = 'eclipse';
    expect(act(s, { type: 'play_spell', cardInstanceId: id }).state.players[0].hand.length).toBe(hand - 1 + 3);
  });

  it('Chronomirror Echo and Dawnbell Chorister echoes turn the Sundial forward', () => {
    const s = sb();
    s.dial = 'dawn';
    const k1 = act(s, { type: 'kindle', cardInstanceId: give(s, 0, 'tide-chronomirror-echo') });
    expect(k1.state.dial).toBe('zenith');
    expect(types(k1.events)).toContain('DIAL_TURNED');
    const k2 = act(s, { type: 'kindle', cardInstanceId: give(s, 0, 'gild-dawnbell-chorister') });
    expect(k2.state.dial).toBe('zenith');
    expect(getCard('tide-chronomirror-echo').kindleText).toBe('Turn the Sundial forward one phase.');
    expect(getCard('gild-dawnbell-chorister').kindleText).toBe('Turn the Sundial forward one phase.');
  });

  it('Tidecaller Siren gains +1 Power whenever you cast a spell', () => {
    const s = sb();
    const siren = place(s, 'tide-tidecaller-siren', 0, 'crown', 'sanctum');
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'tide-chronomirror-echo') });
    expect(unit(r.state, siren.instanceId)!.power).toBe(3);
    const r2 = act(r.state, { type: 'play_unit', cardInstanceId: give(r.state, 0, 'unb-prism-wisp'), shrine: 'verdant', slot: 'vanguard' });
    expect(unit(r2.state, siren.instanceId)!.power).toBe(3);
  });

  it('Hoarfrost Warden Channel freezes the enemy Vanguard at its Shrine', () => {
    const s = sb();
    const w = place(s, 'tide-hoarfrost-warden', 0, 'cinder', 'sanctum');
    const t = place(s, 'unb-relic-hound', 1, 'cinder', 'vanguard');
    const other = place(s, 'unb-relic-hound', 1, 'crown', 'vanguard');
    const r = act(s, { type: 'channel', unitId: w.instanceId });
    expect(unit(r.state, t.instanceId)!.frozen).toBe(1);
    expect(unit(r.state, other.instanceId)!.frozen).toBe(0);
  });

  it('The Drowned Chronarch draws when the Sundial turns (e.g. via Dialwright\'s Key)', () => {
    const s = sb();
    place(s, 'tide-drowned-chronarch', 0, 'crown', 'sanctum');
    const hand = s.players[0].hand.length;
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'unb-dialwrights-key') });
    expect(r.state.dial).toBe('zenith');
    expect(r.state.players[0].hand.length).toBe(hand + 2); // Chronarch + Key
  });

  it('Ilvessa freezes each enemy unit', () => {
    const s = sb();
    const a = place(s, 'unb-relic-hound', 1, 'crown', 'vanguard');
    const b = place(s, 'unb-relic-hound', 1, 'cinder', 'sanctum');
    const r = act(s, { type: 'play_unit', cardInstanceId: give(s, 0, 'tide-ilvessa-mirror-of-ages'), shrine: 'verdant', slot: 'sanctum' });
    expect(unit(r.state, a.instanceId)!.frozen).toBe(1);
    expect(unit(r.state, b.instanceId)!.frozen).toBe(1);
  });
});

describe('Thornward cards', () => {
  it('Mossback Sentry echo heals the lowest-Vitality friendly unit by 2', () => {
    const s = sb();
    const hurt = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'vanguard', { vitality: 1 });
    const r = act(s, { type: 'kindle', cardInstanceId: give(s, 0, 'thorn-mossback-sentry') });
    expect(unit(r.state, hurt.instanceId)!.vitality).toBe(3);
  });

  it('Briarhide Grunt echo gives Vanguards +1 Armor this turn', () => {
    const s = sb();
    const v = place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard');
    const r = act(s, { type: 'kindle', cardInstanceId: give(s, 0, 'thorn-briarhide-grunt') });
    expect(unit(r.state, v.instanceId)!.tempArmor).toBe(1);
    expect(unit(act(r.state, { type: 'end_turn' }).state, v.instanceId)!.tempArmor).toBe(0);
  });

  it('Rootweave Mender Channel heals each friendly unit at its Shrine by 2', () => {
    const s = sb();
    const m = place(s, 'thorn-rootweave-mender', 0, 'crown', 'sanctum', { vitality: 1 });
    const v = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'vanguard', { vitality: 1 });
    const far = place(s, 'unb-cogwork-sentinel', 0, 'verdant', 'vanguard', { vitality: 1 });
    const r = act(s, { type: 'channel', unitId: m.instanceId });
    expect([m, v, far].map((u) => unit(r.state, u.instanceId)!.vitality)).toEqual([3, 3, 1]);
  });

  it('Barkskin Ritual grants +1 Power and +2 Vitality; echo grows lowest unit +1 Vitality', () => {
    const s = sb();
    const t = place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard');
    const id = give(s, 0, 'thorn-barkskin-ritual');
    const r = act(s, { type: 'play_spell', cardInstanceId: id, target: { kind: 'unit', unitId: t.instanceId } });
    expect(unit(r.state, t.instanceId)).toMatchObject({ power: 2, maxVitality: 3, vitality: 3 });
    expect(unit(act(s, { type: 'kindle', cardInstanceId: id }).state, t.instanceId)).toMatchObject({ maxVitality: 2, vitality: 2 });
  });

  it('Sapsurge heals 3 on each friendly unit, plus +1 Vitality at Dawn', () => {
    const s = sb();
    s.dial = 'zenith';
    const u = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'vanguard', { vitality: 1 });
    const id = give(s, 0, 'thorn-sapsurge');
    expect(unit(act(s, { type: 'play_spell', cardInstanceId: id }).state, u.instanceId)).toMatchObject({ vitality: 4, maxVitality: 4 });
    s.dial = 'dawn';
    expect(unit(act(s, { type: 'play_spell', cardInstanceId: id }).state, u.instanceId)).toMatchObject({ vitality: 5, maxVitality: 5 });
  });

  it('Gloamroot Druid grows at turn start only while in a Sanctum', () => {
    const s = sb();
    const back = place(s, 'thorn-gloamroot-druid', 0, 'crown', 'sanctum');
    const front = place(s, 'thorn-gloamroot-druid', 0, 'verdant', 'vanguard');
    s.dial = 'zenith'; // avoid Dawn blessing noise
    const r = passRound(s);
    expect(unit(r.state, back.instanceId)).toMatchObject({ power: 3, maxVitality: 5 });
    expect(unit(r.state, front.instanceId)).toMatchObject({ power: 2, maxVitality: 4 });
  });

  it('Verdant Oath grants +2 Armor and Stalwart', () => {
    const s = sb();
    const t = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard');
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'thorn-verdant-oath'), target: { kind: 'unit', unitId: t.instanceId } });
    expect(unit(r.state, t.instanceId)!.armor).toBe(2);
    expect(unit(r.state, t.instanceId)!.keywords).toEqual(expect.arrayContaining(['stalwart', 'armor']));
  });

  it('Elderbark Matron gives each other friendly unit +1 Vitality', () => {
    const s = sb();
    const o = place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard');
    const id = give(s, 0, 'thorn-elderbark-matron');
    const r = act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'cinder', slot: 'vanguard' });
    expect(unit(r.state, o.instanceId)!.maxVitality).toBe(2);
    expect(unit(r.state, id)!.maxVitality).toBe(6);
  });

  it('Maelith gives each friendly unit +1 Vitality at turn start', () => {
    const s = sb();
    s.dial = 'zenith';
    const m = place(s, 'thorn-maelith-heart-of-thicket', 0, 'crown', 'vanguard');
    const o = place(s, 'unb-prism-wisp', 0, 'cinder', 'vanguard');
    const r = passRound(s);
    expect(unit(r.state, m.instanceId)!.maxVitality).toBe(9);
    expect(unit(r.state, o.instanceId)!.maxVitality).toBe(2);
  });
});

describe('Gildspire cards', () => {
  it('Sunwrought Herald Channel grants +1 surge', () => {
    const s = sb();
    const h = place(s, 'gild-sunwrought-herald', 0, 'crown', 'sanctum');
    expect(act(s, { type: 'channel', unitId: h.instanceId }).state.players[0].surgeLoom).toBe(1);
  });

  it('Halo Warden gives another friendly Vanguard Aegis; echo gives top Vanguard Aegis', () => {
    const s = sb();
    const v = place(s, 'unb-relic-hound', 0, 'crown', 'vanguard', { keywords: [] });
    const id = give(s, 0, 'gild-halo-warden');
    const r = act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'cinder', slot: 'vanguard', targetId: v.instanceId });
    expect(unit(r.state, v.instanceId)!.keywords).toContain('aegis');
    expect(unit(act(s, { type: 'kindle', cardInstanceId: id }).state, v.instanceId)!.keywords).toContain('aegis');
  });

  it('Gleam of Favor grants +1 Power and Aegis (both lasting)', () => {
    const s = sb();
    const t = place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard');
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'gild-gleam-of-favor'), target: { kind: 'unit', unitId: t.instanceId } });
    expect(unit(r.state, t.instanceId)).toMatchObject({ power: 2, tempPower: 0, vitality: 1 });
    expect(unit(r.state, t.instanceId)!.keywords).toContain('aegis');
    const after = unit(act(r.state, { type: 'end_turn' }).state, t.instanceId)!;
    expect(after.power).toBe(2);
    expect(after.keywords).toContain('aegis');
  });

  it('Dawnbell Chorister Channel gives each friendly unit at its Shrine +1 Power this turn', () => {
    const s = sb();
    const c = place(s, 'gild-dawnbell-chorister', 0, 'crown', 'sanctum');
    const v = place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard');
    const r = act(s, { type: 'channel', unitId: c.instanceId });
    expect(unit(r.state, c.instanceId)!.tempPower).toBe(1);
    expect(unit(r.state, v.instanceId)!.tempPower).toBe(1);
  });

  it('Tithe of Brass grants +2 surge and draws', () => {
    const s = sb();
    const hand = s.players[0].hand.length;
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'gild-tithe-of-brass') });
    expect(r.state.players[0].surgeLoom).toBe(2);
    expect(r.state.players[0].hand.length).toBe(hand + 1); // +1 given, -1 cast, +1 drawn
  });

  it('Claimwright Paladin has Aegis and gains 1 additional Radiance when it Claims', () => {
    const s = sb();
    const p = place(s, 'gild-claimwright-paladin', 0, 'crown', 'vanguard');
    expect(p.keywords).toContain('aegis');
    expect(act(s, { type: 'claim', unitId: p.instanceId }).state.players[0].radiance).toBe(2);
  });

  it('Sanctified Banner gives each friendly Vanguard Aegis', () => {
    const s = sb();
    const a = place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard');
    const b = place(s, 'unb-prism-wisp', 0, 'crown', 'sanctum');
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'gild-sanctified-banner') });
    expect(unit(r.state, a.instanceId)!.keywords).toContain('aegis');
    expect(unit(r.state, b.instanceId)!.keywords).not.toContain('aegis');
  });

  it('Solar Decree counts uncontested Vanguards, +1 at Eclipse', () => {
    const s = sb();
    place(s, 'unb-prism-wisp', 0, 'verdant', 'vanguard');
    place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard');
    place(s, 'unb-prism-wisp', 1, 'crown', 'vanguard');
    place(s, 'unb-prism-wisp', 1, 'cinder', 'vanguard');
    const id = give(s, 0, 'gild-solar-decree');
    expect(act(s, { type: 'play_spell', cardInstanceId: id }).state.players[0].radiance).toBe(1);
    s.dial = 'eclipse';
    expect(act(s, { type: 'play_spell', cardInstanceId: id }).state.players[0].radiance).toBe(2);
  });

  it('Seraph Channel turns the Dial (granting 1 Radiance On Dial Turn); echo grants 1; Solenne grants 2 on deploy', () => {
    const s = sb();
    s.dial = 'dawn';
    const ser = place(s, 'gild-seraph-of-ninefold-bells', 0, 'crown', 'sanctum');
    const ch = act(s, { type: 'channel', unitId: ser.instanceId });
    expect(ch.state.dial).toBe('zenith');
    expect(ch.state.players[0].radiance).toBe(1);
    // Any other Dial turn (e.g. Dialwright's Key) also triggers the Seraph.
    const key = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'unb-dialwrights-key') });
    expect(key.state.players[0].radiance).toBe(1);
    expect(act(s, { type: 'kindle', cardInstanceId: give(s, 0, 'gild-seraph-of-ninefold-bells') }).state.players[0].radiance).toBe(1);
    const sol = give(s, 0, 'gild-solenne-gilt-sovereign');
    const r = act(s, { type: 'play_unit', cardInstanceId: sol, shrine: 'cinder', slot: 'vanguard' });
    expect(r.state.players[0].radiance).toBe(2);
    expect(unit(r.state, sol)!.keywords).toContain('aegis');
  });
});

describe('Unbound cards', () => {
  it('Wandering Lampwright draws on deploy; echo heals each friendly Vanguard 1', () => {
    const s = sb();
    const v = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'vanguard', { vitality: 1 });
    const b = place(s, 'unb-cogwork-sentinel', 0, 'crown', 'sanctum', { vitality: 1 });
    const id = give(s, 0, 'unb-wandering-lampwright');
    const hand = s.players[0].hand.length;
    expect(act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'cinder', slot: 'vanguard' }).state.players[0].hand.length).toBe(hand); // -1 played, +1 drawn
    const k = act(s, { type: 'kindle', cardInstanceId: id });
    expect(unit(k.state, v.instanceId)!.vitality).toBe(2);
    expect(unit(k.state, b.instanceId)!.vitality).toBe(1);
  });

  it('Mending Lantern heals 3 and draws', () => {
    const s = sb();
    const t = place(s, 'unb-riftstone-colossus', 0, 'crown', 'vanguard', { vitality: 1 });
    const hand = s.players[0].hand.length;
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'unb-mending-lantern'), target: { kind: 'unit', unitId: t.instanceId } });
    expect(unit(r.state, t.instanceId)!.vitality).toBe(4);
    expect(r.state.players[0].hand.length).toBe(hand + 1);
  });

  it('Shatterlight Pulse deals 2 and draws', () => {
    const s = sb();
    const t = place(s, 'unb-cogwork-sentinel', 1, 'crown', 'vanguard', noArmor);
    const r = act(s, { type: 'play_spell', cardInstanceId: give(s, 0, 'unb-shatterlight-pulse'), target: { kind: 'unit', unitId: t.instanceId } });
    expect(unit(r.state, t.instanceId)!.vitality).toBe(2);
    expect(types(r.events)).toContain('CARD_DRAWN');
  });

  it('Hourglass Drifter turns the Sundial on deploy', () => {
    const s = sb();
    const r = act(s, { type: 'play_unit', cardInstanceId: give(s, 0, 'unb-hourglass-drifter'), shrine: 'crown', slot: 'sanctum' });
    expect(r.state.dial).toBe('zenith');
    expect(types(r.events)).toContain('DIAL_TURNED');
  });

  it('Shardglass Golem draws a card for its owner on death', () => {
    const s = sb();
    const g = place(s, 'unb-shardglass-golem', 1, 'crown', 'vanguard');
    const hand = s.players[1].hand.length;
    const ctx = ctxFor(s);
    dealDamage(ctx, g.instanceId, 10);
    expect(s.players[1].hand.length).toBe(hand + 1);
  });

  it('The Gnomon Engine Channel and echo turn the Sundial', () => {
    const s = sb();
    const g = place(s, 'unb-gnomon-engine', 0, 'crown', 'sanctum');
    expect(act(s, { type: 'channel', unitId: g.instanceId }).state.dial).toBe('zenith');
    expect(act(s, { type: 'kindle', cardInstanceId: give(s, 0, 'unb-gnomon-engine') }).state.dial).toBe('zenith');
  });

  it('Ossery gives each other friendly unit +1/+1; echo grants +2 surge', () => {
    const s = sb();
    const o = place(s, 'unb-prism-wisp', 0, 'crown', 'vanguard');
    const id = give(s, 0, 'unb-ossery-last-prism');
    const r = act(s, { type: 'play_unit', cardInstanceId: id, shrine: 'cinder', slot: 'vanguard' });
    expect(unit(r.state, o.instanceId)).toMatchObject({ power: 2, maxVitality: 2 });
    expect(unit(r.state, id)).toMatchObject({ power: 6, maxVitality: 7 });
    expect(act(s, { type: 'kindle', cardInstanceId: id }).state.players[0].surgeLoom).toBe(2);
  });
});
