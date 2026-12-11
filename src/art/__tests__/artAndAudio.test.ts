import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CARDS, ORDERS, SHRINES, WARDENS, type GameEvent, type Keyword } from '../../engine';
import {
  CardArtSvg,
  DialPhaseIconSvg,
  KeywordIconSvg,
  LoomIconSvg,
  MOTIF_KEYS,
  ORDER_META,
  OrderEmblemSvg,
  RadianceIconSvg,
  ShrineCrestSvg,
  WardenPortraitSvg,
} from '..';
import { getCardArtAsset, getWardenArtAsset } from '../assetManifest';
import { playEventsAudio, selectEventCues, SOUND_EFFECTS, soundEngine } from '../../audio';

const KEYWORDS: Keyword[] = ['swift', 'volley', 'armor', 'aegis', 'quickblade', 'stalwart', 'tether', 'resonance'];

const defIds = (html: string): string[] => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);

describe('card art motifs', () => {
  it('has a dedicated motif for every card', () => {
    const missing = CARDS.filter((c) => !MOTIF_KEYS.includes(c.artSpec.motif)).map((c) => `${c.id}:${c.artSpec.motif}`);
    expect(missing).toEqual([]);
    expect(CARDS.length).toBeGreaterThanOrEqual(60);
  });

  it('motif registry has no orphan keys beyond the card catalog', () => {
    const used = new Set(CARDS.map((c) => c.artSpec.motif));
    expect(MOTIF_KEYS.filter((k) => !used.has(k))).toEqual([]);
  });

  it('renders valid svg for every card with the right motif layer', () => {
    for (const card of CARDS) {
      const html = renderToStaticMarkup(createElement(CardArtSvg, { card, className: 'art' }));
      if (getCardArtAsset(card.id)) {
        // Registered Sunstone fresco: the component renders an <img> instead of the SVG.
        expect(html.startsWith('<svg')).toBe(false);
        expect(html).toContain(`<img src="${getCardArtAsset(card.id)}"`);
        continue;
      }
      expect(html.startsWith('<svg')).toBe(true);
      expect(html).toContain('viewBox="0 0 240 160"');
      expect(html).toContain(`data-motif="${card.artSpec.motif}"`);
      expect(html).not.toContain('NaN');
      expect(html).not.toContain('undefined');
      const ids = defIds(html);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('gives two copies of the same card distinct <defs> ids', () => {
    // All 10 Mythics ship registered frescoes, so the SVG <defs> path is
    // exercised on an unregistered card.
    const card = CARDS.find((c) => !getCardArtAsset(c.id))!;
    const html = renderToStaticMarkup(
      createElement(Fragment, null, createElement(CardArtSvg, { card }), createElement(CardArtSvg, { card })),
    );
    const ids = defIds(html);
    expect(ids.length).toBeGreaterThan(10);
    expect(new Set(ids).size).toBe(ids.length);
    // every url(#…) reference resolves to an id in the markup
    const refs = [...html.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
    const idSet = new Set(ids);
    expect(refs.every((r) => idSet.has(r))).toBe(true);
  });

  it('renders mythic filigree and phase halos', () => {
    // The 10 Core Mythics ship registered frescoes: they render the <img> branch
    // with the gold mythic border accents instead of the SVG filigree path.
    const mythics = CARDS.filter((c) => c.rarity === 'mythic');
    const registered = mythics.filter((c) => getCardArtAsset(c.id));
    expect(registered.length).toBe(10);
    for (const card of registered) {
      const html = renderToStaticMarkup(createElement(CardArtSvg, { card }));
      expect(html).toContain(`<img src="${getCardArtAsset(card.id)}"`);
      expect(html).toContain('stroke="#B88A44"');
    }
    // Eclipse Mythics without a fresco keep the SVG filigree corner path.
    const unregistered = mythics.filter((c) => !getCardArtAsset(c.id));
    expect(unregistered.length).toBe(2);
    for (const card of unregistered) {
      const html = renderToStaticMarkup(createElement(CardArtSvg, { card }));
      expect(html).toContain('M3 34 Q3 3 34 3');
    }
    // Phase halos still render on the SVG branch for unregistered cards.
    const phased = CARDS.find((c) => c.phaseTag && !getCardArtAsset(c.id))!;
    expect(renderToStaticMarkup(createElement(CardArtSvg, { card: phased }))).toMatch(/<svg/);
  });
});

describe('portraits, crests, emblems and icons', () => {
  it('renders every Warden portrait plus the player', () => {
    const ids = [...WARDENS.map((w) => w.id), 'player'];
    expect(ids).toHaveLength(6);
    const seen = new Set<string>();
    for (const warden of ids) {
      const html = renderToStaticMarkup(createElement(WardenPortraitSvg, { warden, className: 'h-12 w-12' }));
      if (getWardenArtAsset(warden)) {
        // Registered Sunstone portrait: the component renders an <img> instead of the SVG.
        expect(html.startsWith('<svg')).toBe(false);
        expect(html).toContain(`<img src="${getWardenArtAsset(warden)}"`);
        seen.add(`img:${warden}`);
        continue;
      }
      expect(html.startsWith('<svg')).toBe(true);
      expect(html).toContain('viewBox="0 0 160 160"');
      seen.add(html.replace(/id="[^"]+"|url\(#[^)]+\)/g, ''));
    }
    expect(seen.size).toBe(6);
  });

  it('renders all Shrine crests in both variants', () => {
    for (const shrine of SHRINES) {
      for (const variant of ['crest', 'watermark'] as const) {
        const html = renderToStaticMarkup(createElement(ShrineCrestSvg, { shrine, variant }));
        expect(html.startsWith('<svg')).toBe(true);
      }
    }
  });

  it('renders all Order emblems and exposes ORDER_META', () => {
    for (const order of ORDERS) {
      expect(renderToStaticMarkup(createElement(OrderEmblemSvg, { order })).startsWith('<svg')).toBe(true);
      expect(renderToStaticMarkup(createElement(OrderEmblemSvg, { order, mono: true }))).toContain('currentColor');
      expect(ORDER_META[order].name.length).toBeGreaterThan(0);
      expect(ORDER_META[order].primary).toMatch(/^#[0-9a-f]{6}$/i);
      expect(ORDER_META[order].accent).toMatch(/^#[0-9a-f]{6}$/i);
      expect(ORDER_META[order].tagline.length).toBeGreaterThan(0);
    }
  });

  it('renders all keyword, phase, radiance and loom icons', () => {
    for (const keyword of KEYWORDS) {
      const html = renderToStaticMarkup(createElement(KeywordIconSvg, { keyword, size: 16 }));
      expect(html.startsWith('<svg')).toBe(true);
      expect(html).toContain('viewBox="0 0 20 20"');
    }
    for (const phase of ['dawn', 'zenith', 'eclipse'] as const) {
      expect(renderToStaticMarkup(createElement(DialPhaseIconSvg, { phase })).startsWith('<svg')).toBe(true);
    }
    expect(renderToStaticMarkup(createElement(RadianceIconSvg, {})).startsWith('<svg')).toBe(true);
    expect(renderToStaticMarkup(createElement(LoomIconSvg, {})).startsWith('<svg')).toBe(true);
  });
});

describe('sound engine', () => {
  it('no-ops safely in Node without AudioContext', () => {
    expect(() => {
      for (const sfx of SOUND_EFFECTS) soundEngine.play(sfx);
      soundEngine.setMuted(true);
      soundEngine.play('kindle');
      soundEngine.setMuted(false);
      soundEngine.setVolume(0.3);
      soundEngine.setVolume(7);
      soundEngine.setVolume(Number.NaN);
      soundEngine.resume();
    }).not.toThrow();
    expect(soundEngine.isMuted()).toBe(false);
    soundEngine.setVolume(0.4);
    expect(soundEngine.getVolume()).toBe(0.4);
    soundEngine.setVolume(7);
    expect(soundEngine.getVolume()).toBe(1);
  });

  it('maps event batches to a small prioritised set of cues', () => {
    const events: GameEvent[] = [
      { type: 'CARD_DRAWN', player: 0, instanceId: 'a', cardId: 'x' },
      { type: 'CARD_KINDLED', player: 0, instanceId: 'b', cardId: 'x', maxLoom: 2, currentLoom: 2 },
      { type: 'COMBAT_STRIKE', attackerId: 'u1', defenderId: 'u2', attackerDamage: 2, defenderDamage: 1, quickblade: false },
      { type: 'COMBAT_STRIKE', attackerId: 'u1', defenderId: 'u2', attackerDamage: 2, defenderDamage: 1, quickblade: false },
      { type: 'AEGIS_BROKEN', unitId: 'u2' },
      { type: 'DIAL_TURNED', from: 'dawn', to: 'zenith' },
      { type: 'UNIT_HEALED', unitId: 'u1', amount: 1, vitality: 3 },
    ];
    const cues = selectEventCues(events);
    expect(cues).toEqual(['strike', 'aegisBreak', 'dialTurn']);
    expect(() => playEventsAudio(events)).not.toThrow();
    expect(playEventsAudio([])).toEqual([]);
  });

  it('game over overrides everything and respects perspective', () => {
    const events: GameEvent[] = [
      { type: 'SHRINE_SCORED', player: 1, shrine: 'crown', power: 4, enemyPower: 1 },
      { type: 'GAME_OVER', winner: 1, reason: 'radiance' },
    ];
    expect(selectEventCues(events)).toEqual(['defeat']);
    expect(selectEventCues(events, { perspective: 1 })).toEqual(['victory']);
  });
});
