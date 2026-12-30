// Thief outfits: drawing data only. An outfit never changes collision, speed or any rule; drawThief reads
// these values to paint the same silhouette (round body, flowing tail, masked head) in a new costume.
// Stable ids are used for saves; display names can change freely.
//
// Readability rules (see ART-DIRECTION.md):
//  - every outfit keeps a bright "signal" accent on the tail and a light rim on the body, so the thief can be
//    found at a glance on every museum floor (checked by tests/outfits.test.ts);
//  - no outfit uses the guard's navy uniform, peaked cap, gold badge or flashlight;
//  - at gameplay size the body is about 18 px wide, so a costume is at most three colour zones plus one
//    small detail; anything finer is only for the Wardrobe preview.

import { INK } from './theme';

export type TailStyle = 'scarf' | 'tails' | 'cape' | 'striped';
export type HeadStyle = 'beanie' | 'band' | 'hood' | 'hair' | 'bowler' | 'tophat' | 'beret' | 'crown';
export type Detail =
  | 'none'
  | 'brassButtons'
  | 'apronStraps'
  | 'crescentPin'
  | 'pinstripe'
  | 'lapels'
  | 'lanyard'
  | 'spectacles'
  | 'keyring'
  | 'stripe';

export interface ThiefLook {
  id: string;
  body: string; // main costume colour
  bodyHi: string; // shoulder highlight
  rim: string; // outline that lifts the body off dark floors
  tail: TailStyle;
  signal: string; // bright tail / scarf colour: the thing you look for
  signalHi: string;
  lining?: string; // cape inside / coat-tail colour
  stripe?: string; // second colour of a striped scarf
  capeLen?: number; // cape length multiplier (1 = short cape)
  capeStars?: boolean; // silver stars on the cape lining or coat tails
  ermine?: boolean; // white cape edge with black ermine spots
  head: HeadStyle;
  cap: string; // beanie, hair, hood or hat colour
  band?: string; // headband, hat ribbon or hood edge
  mask: string;
  detail: Detail;
  metal?: string; // buttons, pins, loupe rim, spectacles, crown
}

/** The free starter outfit: exactly the look the game has always had. */
export const CLASSIC: ThiefLook = {
  id: 'classic',
  body: INK.thief,
  bodyHi: INK.thiefHi,
  rim: '#8fa6d8',
  tail: 'scarf',
  signal: INK.scarf,
  signalHi: INK.scarfHi,
  head: 'beanie',
  cap: '#1b1c26',
  mask: '#101118',
  detail: 'none',
};

export const OUTFIT_LOOKS: ThiefLook[] = [
  CLASSIC,
  // ── A · The Classic Caper: tailored, burgundy and brass ──
  {
    // espresso wool jumper, brass-banded beanie, a teal scarf: the first job
    id: 'night-shift',
    body: '#2a2420',
    bodyHi: '#3d342d',
    rim: '#c9a77a',
    tail: 'scarf',
    signal: '#3fd0a0',
    signalHi: '#a6f2d8',
    head: 'beanie',
    cap: '#14110f',
    band: '#c9963f',
    mask: '#0d0a08',
    detail: 'none',
  },
  {
    // burgundy velvet tailcoat, brass shoulder buttons, a blush silk scarf
    id: 'velvet-getaway',
    body: '#5a1f33',
    bodyHi: '#7a3049',
    rim: '#d9a75a',
    tail: 'tails',
    signal: '#f0b8c6',
    signalHi: '#ffffff',
    lining: '#6a2440',
    head: 'beanie',
    cap: '#4a1828',
    band: '#d9a75a',
    mask: '#0d0a10',
    detail: 'brassButtons',
    metal: '#e2b45c',
  },
  {
    // pinstriped three-piece, bowler with a wine ribbon, apricot silk, a brass watch chain
    id: 'midnight-tailor',
    body: '#302a28',
    bodyHi: '#453c38',
    rim: '#e0b070',
    tail: 'tails',
    signal: '#ffa06a',
    signalHi: '#ffd2b5',
    lining: '#3c3330',
    head: 'bowler',
    cap: '#121014',
    band: '#8a2a3a',
    mask: '#0d0a10',
    detail: 'pinstripe',
    metal: '#e2b45c',
  },
  {
    // prestige: an ivory dinner jacket with black lapels and an ice-blue silk; nobody laid a finger on it
    id: 'the-untouchable',
    body: '#e9e3d3',
    bodyHi: '#ffffff',
    rim: '#fff8e6',
    tail: 'tails',
    signal: '#9fd8ff',
    signalHi: '#e2f4ff',
    lining: '#cfc6b0',
    head: 'bowler',
    cap: '#0e0e12',
    band: '#e9e3d3',
    mask: '#0e0e12',
    detail: 'lapels',
    metal: '#16161c',
  },
  // ── B · The Museum Insider: curators and restorers ──
  {
    // a brown cardigan with a staff lanyard, a lime scarf: still in the building after closing
    id: 'after-hours',
    body: '#5a4636',
    bodyHi: '#73594a',
    rim: '#e3c9a8',
    tail: 'scarf',
    signal: '#c6f26b',
    signalHi: '#e9ffb8',
    head: 'hair',
    cap: '#3a2618',
    mask: '#1a120c',
    detail: 'lanyard',
    metal: '#f4f1e8',
  },
  {
    // sage work overalls, canvas apron straps, a tangerine bandana and a brass loupe
    id: 'restoration-crew',
    body: '#3f5e4a',
    bodyHi: '#55785f',
    rim: '#c4dcae',
    tail: 'scarf',
    signal: '#ff8a3d',
    signalHi: '#ffc08a',
    head: 'band',
    cap: '#2a1d14',
    band: '#ff8a3d',
    mask: '#1a120c',
    detail: 'apronStraps',
    metal: '#d9b26a',
  },
  {
    // an emerald gallery frock coat, round gold spectacles and a lilac cravat
    id: 'private-viewing',
    body: '#236b45',
    bodyHi: '#2f8556',
    rim: '#b8e8cc',
    tail: 'tails',
    signal: '#d6c2ff',
    signalHi: '#f1e9ff',
    lining: '#1a5536',
    head: 'hair',
    cap: '#1a1410',
    mask: '#120e0a',
    detail: 'spectacles',
    metal: '#e2b45c',
  },
  {
    // prestige: tweed, an aubergine beret, a long striped scarf and every key to every room
    id: 'master-curator',
    body: '#7a5c3a',
    bodyHi: '#94734c',
    rim: '#f0d9b0',
    tail: 'striped',
    signal: '#ff6fae',
    signalHi: '#ffc4de',
    stripe: '#fbf3e4',
    head: 'beret',
    cap: '#3b2450',
    mask: '#1a120c',
    detail: 'keyring',
    metal: '#e2b45c',
  },
  // ── C · The Midnight Collection: charcoal, indigo, silver ──
  {
    // a charcoal tracksuit with silver side stripes and a lavender scarf: built for running
    id: 'moonrunner',
    body: '#2d2a2a',
    bodyHi: '#403c3c',
    rim: '#c7c9e0',
    tail: 'scarf',
    signal: '#b9a8ff',
    signalHi: '#e2dbff',
    head: 'hood',
    cap: '#222024',
    band: '#b9a8ff',
    mask: '#101016',
    detail: 'stripe',
    metal: '#e4ebf8',
  },
  {
    // charcoal suit, a short theatre cape lined in violet and edged in silver
    id: 'silver-lining',
    body: '#26252b',
    bodyHi: '#38363f',
    rim: '#cfd8ea',
    tail: 'cape',
    signal: '#e4ebf8',
    signalHi: '#ffffff',
    lining: '#4b2f86',
    head: 'hood',
    cap: '#1f1f27',
    band: '#c3cde0',
    mask: '#101016',
    detail: 'crescentPin',
    metal: '#eef2fb',
  },
  {
    // a stage magician's tailcoat, tails lined in magenta and scattered with stars, and a top hat for the bow
    id: 'grand-finale',
    body: '#232129',
    bodyHi: '#36333f',
    rim: '#e8ecf8',
    tail: 'tails',
    capeStars: true,
    signal: '#f4f6ff',
    signalHi: '#ffffff',
    lining: '#7a2a8a',
    head: 'tophat',
    cap: '#0f0e14',
    band: '#c04a86',
    mask: '#101016',
    detail: 'none',
    metal: '#eef2fb',
  },
  {
    // prestige: a long plum royal cape with an ermine edge, and a small silver crown taken on the way out
    id: 'crown-thief',
    body: '#26252b',
    bodyHi: '#38363f',
    rim: '#dfe6f5',
    tail: 'cape',
    capeLen: 1.15,
    ermine: true,
    signal: '#ffffff',
    signalHi: '#ffffff',
    lining: '#5e1d52',
    head: 'crown',
    cap: '#1f1f27',
    mask: '#101016',
    detail: 'none',
    metal: '#dfe6f5',
  },
];

/** The three Phase 2 review samples (one per collection). */
export const SAMPLE_LOOKS = ['velvet-getaway', 'restoration-crew', 'silver-lining'].map((id) => OUTFIT_LOOKS.find((l) => l.id === id)!);
export const ALL_LOOKS = OUTFIT_LOOKS;
export const lookById = (id: string | null | undefined): ThiefLook => OUTFIT_LOOKS.find((l) => l.id === id) ?? CLASSIC;

// ── Loot bags: drawn on the thief's back, same size rule as always (grows with carried loot) ──
export type BagShape = 'sack' | 'satchel' | 'case' | 'pouch';
export interface BagLook {
  id: string;
  shape: BagShape;
  fill: string;
  stroke: string;
  accent: string; // clasp, label or emblem
  flap?: string;
}
export const BAG_LOOKS: BagLook[] = [
  { id: 'canvas', shape: 'sack', fill: '#8a5a2b', stroke: '#3d2510', accent: INK.gold },
  { id: 'brass-satchel', shape: 'satchel', fill: '#6b3f22', stroke: '#2a170c', accent: '#e2b45c', flap: '#83502c' },
  { id: 'archive-case', shape: 'case', fill: '#8c8f96', stroke: '#33353b', accent: '#efeae0', flap: '#a3a6ad' },
  { id: 'crescent-pouch', shape: 'pouch', fill: '#3a2f7a', stroke: '#15112e', accent: '#e4ebf8', flap: '#5a4ab0' },
];
export const bagById = (id: string | null | undefined): BagLook => BAG_LOOKS.find((b) => b.id === id) ?? BAG_LOOKS[0];

// ── Dash trails: drawn under the characters for the 0.2 s dash only ──
export type TrailKind = 'clean' | 'stitch' | 'blueprint' | 'moon';
export interface TrailLook {
  id: string;
  kind: TrailKind;
  color: string;
}
export const TRAIL_LOOKS: TrailLook[] = [
  { id: 'clean', kind: 'clean', color: INK.scarf },
  { id: 'gold-stitch', kind: 'stitch', color: '#d9a75a' },
  { id: 'blueprint', kind: 'blueprint', color: '#6fb6ff' },
  { id: 'moonwake', kind: 'moon', color: '#d8def5' },
];
export const trailById = (id: string | null | undefined): TrailLook => TRAIL_LOOKS.find((t) => t.id === id) ?? TRAIL_LOOKS[0];

// ── Colour checks used by the tests and the review page ──────────────────────
function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lum(hex: string) {
  const f = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = rgb(hex);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** WCAG contrast ratio between two #rrggbb colours (1..21). */
export function contrast(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** Plain RGB distance, used to keep costumes away from the guard's uniform. */
export function colourDistance(a: string, b: string) {
  const [p, q] = [rgb(a), rgb(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
