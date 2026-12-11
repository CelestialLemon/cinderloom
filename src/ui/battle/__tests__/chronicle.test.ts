import { describe, expect, it } from 'vitest';
import {
  STARTER_DECKS,
  WARDENS,
  applyAction,
  chooseAiAction,
  createGame,
  getLegalActions,
  type GameEvent,
  type GameState,
} from '../../../engine';
import { accumulateStats, describeEvents, emptyStats, indexInstances, totalRadiance } from '../chronicle';

function started(): GameState {
  let s = createGame({ seed: 11, decks: [STARTER_DECKS[0]!.cards, WARDENS[0]!.deck], playerNames: ['You', 'Vaelen'] });
  s = applyAction(s, { type: 'mulligan', playerIndex: 0, cardInstanceIds: [] }).state;
  s = applyAction(s, { type: 'mulligan', playerIndex: 1, cardInstanceIds: [] }).state;
  return s;
}

describe('chronicle: describeEvents', () => {
  it('describes a kindle by the local player without revealing it as an enemy card', () => {
    const s = started();
    const card = s.players[0].hand[0]!;
    const { state, events } = applyAction(s, { type: 'kindle', cardInstanceId: card.instanceId });
    const batch = describeEvents(events, s, state, 1, { names: ['You', 'Vaelen'] });
    expect(batch.entries.some((e) => e.text.startsWith('You Kindle') && e.player === 0 && e.turn === 1)).toBe(true);
    expect(batch.reveal).toBeNull();
    expect(batch.nextId).toBeGreaterThan(1);
  });

  it('reveals the last card the enemy played or kindled', () => {
    let s = started();
    s = applyAction(s, { type: 'end_turn' }).state;
    expect(s.activePlayer).toBe(1);
    const card = s.players[1].hand[0]!;
    const { state, events } = applyAction(s, { type: 'kindle', cardInstanceId: card.instanceId });
    const batch = describeEvents(events, s, state, 1, { names: ['You', 'Vaelen'] });
    expect(batch.reveal).toMatchObject({ cardId: card.cardId, action: 'kindled' });
    expect(batch.entries[0]!.text).toContain('Vaelen Kindles');
  });

  it('narrates Tether redirects inside a Strike line and Resonance triggers', () => {
    const s = started();
    const [a, b, c] = s.players[0].hand;
    const foe = s.players[1].hand[0]!;
    const events: GameEvent[] = [
      { type: 'UNIT_DEPLOYED', player: 0, unitId: a!.instanceId, cardId: 'unb-gloam-tetherling', shrine: 'crown', slot: 'sanctum' },
      { type: 'UNIT_DEPLOYED', player: 0, unitId: b!.instanceId, cardId: b!.cardId, shrine: 'crown', slot: 'vanguard' },
      { type: 'UNIT_DEPLOYED', player: 1, unitId: foe.instanceId, cardId: foe.cardId, shrine: 'crown', slot: 'vanguard' },
      { type: 'COMBAT_STRIKE', attackerId: foe.instanceId, defenderId: b!.instanceId, attackerDamage: 2, defenderDamage: 1, quickblade: false },
      { type: 'TETHER_GUARDED', tetherId: a!.instanceId, vanguardId: b!.instanceId, amount: 2 },
      { type: 'UNIT_DAMAGED', unitId: a!.instanceId, amount: 2, prevented: 0, vitality: 1 },
      { type: 'RESONANCE_TRIGGERED', player: 0, unitId: c!.instanceId, cardId: 'unb-gloam-tetherling', shrine: 'cinder' },
    ];
    const batch = describeEvents(events, s, s, 1, { names: ['You', 'Morwen'] });
    const texts = batch.entries.map((e) => e.text);
    expect(texts.some((t) => /^Gloam Tetherling takes the blow for .+ \(Tether, 2\)$/.test(t))).toBe(true);
    // The redirected damage is part of the Strike line, not a separate "takes N damage" line.
    expect(texts.some((t) => t.includes('takes 2 damage'))).toBe(false);
    expect(texts).toContain('Your Gloam Tetherling resonates at Cinder Vault');
    const tags = batch.callouts.filter((x) => x.kind === 'unit' && x.tone === 'keyword').map((x) => (x.kind === 'unit' ? x.text : ''));
    expect(tags).toEqual(['TETHER', 'RESONANCE']);
  });

  it('creates unit callouts for damage, aegis and deaths, and banners for the dial', () => {
    const s = started();
    const unitId = s.players[0].hand[0]!.instanceId;
    const cardId = s.players[0].hand[0]!.cardId;
    const events: GameEvent[] = [
      { type: 'DIAL_TURNED', from: 'dawn', to: 'zenith' },
      { type: 'UNIT_DAMAGED', unitId, amount: 3, prevented: 0, vitality: 1 },
      { type: 'AEGIS_BROKEN', unitId },
      { type: 'UNIT_DAMAGED', unitId, amount: 0, prevented: 2, vitality: 1 },
      { type: 'UNIT_DIED', unitId, cardId, owner: 0, shrine: 'crown', slot: 'vanguard' },
      { type: 'RADIANCE_GAINED', player: 1, amount: 2, total: 2, source: 'claim' },
    ];
    const batch = describeEvents(events, s, s, 100);
    const kinds = batch.callouts.map((c) => (c.kind === 'unit' ? `${c.tone}:${c.text}` : c.kind));
    expect(kinds).toEqual(['dial', 'damage:-3', 'aegis:AEGIS!', 'death:Slain', 'radiance']);
    const death = batch.callouts.find((c) => c.kind === 'unit' && c.tone === 'death');
    expect(death && death.kind === 'unit' ? death.pos : null).toEqual({ owner: 0, shrine: 'crown', slot: 'vanguard' });
    expect(batch.entries.some((e) => e.tone === 'dial' && e.text.includes('Zenith'))).toBe(true);
    expect(batch.entries.some((e) => e.tone === 'death')).toBe(true);
    // ids are unique & monotonic from startId
    const ids = [...batch.entries.map((e) => e.id), ...batch.callouts.map((c) => c.id)];
    expect(new Set(ids).size).toBe(ids.length);
    expect(Math.min(...ids)).toBeGreaterThanOrEqual(100);
  });

  it('tags entries with the new turn after TURN_STARTED', () => {
    const s = started();
    const { state, events } = applyAction(s, { type: 'end_turn' });
    const batch = describeEvents(events, s, state, 1);
    const turnLine = batch.entries.find((e) => e.text.startsWith('Turn 2'));
    expect(turnLine).toBeDefined();
    expect(turnLine!.turn).toBe(2);
    expect(turnLine!.player).toBe(1);
  });

  it('indexes instance ids across every zone', () => {
    const s = started();
    const map = indexInstances(s);
    expect(map.size).toBe(s.players[0].deck.length + s.players[0].hand.length + s.players[1].deck.length + s.players[1].hand.length);
  });
});

describe('chronicle: accumulateStats', () => {
  it('aggregates radiance by source, kindles, plays, deaths and dial turns', () => {
    const events: GameEvent[] = [
      { type: 'TURN_STARTED', player: 0, turnNumber: 3, roundNumber: 2, dial: 'zenith' },
      { type: 'RADIANCE_GAINED', player: 0, amount: 2, total: 2, source: 'claim' },
      { type: 'RADIANCE_GAINED', player: 0, amount: 1, total: 3, source: 'shrine' },
      { type: 'RADIANCE_GAINED', player: 0, amount: 1, total: 4, source: 'triad' },
      { type: 'RADIANCE_GAINED', player: 1, amount: 1, total: 1, source: 'fatigue' },
      { type: 'RADIANCE_GAINED', player: 1, amount: 2, total: 3, source: 'ability' },
      { type: 'CARD_KINDLED', player: 0, instanceId: 'c1', cardId: 'x', maxLoom: 2, currentLoom: 2 },
      { type: 'UNIT_DEPLOYED', player: 1, unitId: 'c2', cardId: 'x', shrine: 'crown', slot: 'vanguard' },
      { type: 'UNIT_DIED', unitId: 'c2', cardId: 'x', owner: 1, shrine: 'crown', slot: 'vanguard' },
      { type: 'DIAL_TURNED', from: 'dawn', to: 'zenith' },
    ];
    const base = emptyStats();
    const s = accumulateStats(base, events);
    expect(s.turns).toBe(3);
    expect(s.radiance[0]).toEqual({ claims: 2, shrines: 1, triad: 1, abilities: 0 });
    expect(totalRadiance(s.radiance[1])).toBe(3);
    expect(s.cardsKindled).toEqual([1, 0]);
    expect(s.cardsPlayed).toEqual([0, 1]);
    expect(s.unitsSlain).toEqual([1, 0]);
    expect(s.dialTurns).toBe(1);
    // purity
    expect(base).toEqual(emptyStats());
  });

  it('matches final radiance totals over a full AI-vs-AI match', () => {
    let s = createGame({ seed: 5, decks: [WARDENS[0]!.deck, WARDENS[1]!.deck] });
    let stats = emptyStats();
    let guard = 0;
    while (s.phase !== 'gameover' && guard++ < 2000) {
      const action = chooseAiAction(s, 'standard', guard);
      expect(getLegalActions(s).length).toBeGreaterThan(0);
      const res = applyAction(s, action);
      stats = accumulateStats(stats, res.events);
      describeEvents(res.events, s, res.state, guard);
      s = res.state;
    }
    expect(s.phase).toBe('gameover');
    expect(totalRadiance(stats.radiance[0])).toBe(s.players[0].radiance);
    expect(totalRadiance(stats.radiance[1])).toBe(s.players[1].radiance);
    expect(stats.turns).toBeGreaterThan(0);
  });
});
