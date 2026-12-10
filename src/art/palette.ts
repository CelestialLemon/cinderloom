// Order palettes and scene themes shared by all Cinderloom art components.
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
    primary: '#c2410c',
    accent: '#fbbf24',
    tagline: 'Every ember is a debt the forge collects in fire.',
  },
  tideglass: {
    name: 'Tideglass',
    primary: '#0e7490',
    accent: '#a5f3fc',
    tagline: 'What the mirror-lake remembers, the tide returns.',
  },
  thornward: {
    name: 'Thornward',
    primary: '#3f6212',
    accent: '#bef264',
    tagline: 'Root deep, endure long, and let the briar answer.',
  },
  gildspire: {
    name: 'Gildspire',
    primary: '#b45309',
    accent: '#fde047',
    tagline: 'Nine bells toll, and the sun keeps its ledger.',
  },
  unbound: {
    name: 'Unbound',
    primary: '#6d28d9',
    accent: '#e9d5ff',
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
    skyTop: '#12060a',
    skyMid: '#3b0d0a',
    horizon: '#ea580c',
    ground: '#1a0805',
    shade: '#1c0a05',
    far: '#2c0f0b',
    light: '#fff3c4',
    particle: '#fdba74',
  },
  tideglass: {
    skyTop: '#020617',
    skyMid: '#0b2540',
    horizon: '#67e8f9',
    ground: '#06182b',
    shade: '#05172a',
    far: '#123a5a',
    light: '#f0fdff',
    particle: '#cffafe',
  },
  thornward: {
    skyTop: '#07110a',
    skyMid: '#18301a',
    horizon: '#a3c76a',
    ground: '#0d1609',
    shade: '#10190b',
    far: '#203a1f',
    light: '#f7fee7',
    particle: '#d9f99d',
  },
  gildspire: {
    skyTop: '#2a1204',
    skyMid: '#7c3d0b',
    horizon: '#fde68a',
    ground: '#2b1505',
    shade: '#2a1606',
    far: '#5b300c',
    light: '#fffbeb',
    particle: '#fef08a',
  },
  unbound: {
    skyTop: '#05031a',
    skyMid: '#1e1450',
    horizon: '#c4b5fd',
    ground: '#0c0828',
    shade: '#100a2c',
    far: '#2a1d66',
    light: '#faf5ff',
    particle: '#f5d0fe',
  },
};
