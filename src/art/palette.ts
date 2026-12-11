// Order palettes and scene themes shared by all Cinderloom art components.
// Sunstone Agora: light-mode Mediterranean Pompeian fresco pigments.
import type { Order } from '../engine';

export interface OrderMeta {
  name: string;
  primary: string;
  accent: string;
  tagline: string;
}

export const ORDER_META: Readonly<Record<Order, OrderMeta>> = {
  pyrebound: {
    name: 'Pyrebound',
    primary: '#C0532E',
    accent: '#E8A85A',
    tagline: 'Every ember is a debt the forge collects in fire.',
  },
  tideglass: {
    name: 'Tideglass',
    primary: '#2E6E9E',
    accent: '#7BB6D9',
    tagline: 'What the mirror-lake remembers, the tide returns.',
  },
  thornward: {
    name: 'Thornward',
    primary: '#6B7A3A',
    accent: '#A8BC68',
    tagline: 'Root deep, endure long, and let the briar answer.',
  },
  gildspire: {
    name: 'Gildspire',
    primary: '#C2913A',
    accent: '#F0D49A',
    tagline: 'Nine bells toll, and the sun keeps its ledger.',
  },
  unbound: {
    name: 'Unbound',
    primary: '#8E5A7A',
    accent: '#C99BB8',
    tagline: 'Oath to no shrine, light split from every prism.',
  },
};

/** Environmental palette used for card backdrops. */
export interface SceneTheme {
  skyTop: string;
  skyMid: string;
  horizon: string;
  ground: string;
  /** Dark silhouette ink for figures and terrain. */
  shade: string;
  /** Distant silhouette layer. */
  far: string;
  /** Warm highlight for focal cores. */
  light: string;
  particle: string;
}

export const ORDER_SCENE: Readonly<Record<Order, SceneTheme>> = {
  pyrebound: {
    skyTop: '#F5E3C8',
    skyMid: '#EFC9A0',
    horizon: '#E8A85A',
    ground: '#C96A3E',
    shade: '#5A3A22',
    far: '#8A5A3A',
    light: '#FFF3C4',
    particle: '#F2B47E',
  },
  tideglass: {
    skyTop: '#EAF2F5',
    skyMid: '#CFE3EE',
    horizon: '#7BB6D9',
    ground: '#3E7CA8',
    shade: '#3B4A52',
    far: '#6E9AB8',
    light: '#F0FDFF',
    particle: '#A8D5EE',
  },
  thornward: {
    skyTop: '#F2F0DC',
    skyMid: '#DDE3C0',
    horizon: '#A8BC68',
    ground: '#7A8A44',
    shade: '#4A4A2A',
    far: '#8BA052',
    light: '#F7FEE7',
    particle: '#CBD99B',
  },
  gildspire: {
    skyTop: '#FBF3DC',
    skyMid: '#F5E3B0',
    horizon: '#F0D49A',
    ground: '#C99A44',
    shade: '#5A4322',
    far: '#A97B3A',
    light: '#FFFBEB',
    particle: '#FAE7B8',
  },
  unbound: {
    skyTop: '#F5EAF0',
    skyMid: '#E5CFDD',
    horizon: '#C99BB8',
    ground: '#9A6484',
    shade: '#5B344D',
    far: '#B47EA0',
    light: '#FAF5FF',
    particle: '#E2C2D6',
  },
};