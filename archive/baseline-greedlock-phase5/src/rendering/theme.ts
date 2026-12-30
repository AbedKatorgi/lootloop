// Art direction: dark museum interiors, warm exhibition light, gold & jewel accents, red security shutters.
// Each museum has its own floor, wall and exhibit palette. Exhibits are deliberately muted and sit under
// glass so they never read as stealable treasure (treasure is bright gold, glows, bobs and glints).

export type ThemeId = 'relics' | 'royal' | 'modern' | 'natural' | 'vault';
export type FloorStyle = 'sandstone' | 'checker' | 'concrete' | 'parquet' | 'plate';
export type TreasureShape = 'chalice' | 'crown' | 'gem' | 'egg' | 'bars';

export interface Theme {
  floorA: string;
  floorB: string;
  grout: string;
  vein: string;
  floor: FloorStyle;
  wallTop: string;
  wallTopHi: string;
  wallFront: string;
  rim: string;
  trim: string; // accent line along wall edges
  light: string; // warm spotlight colour (r,g,b)
  exhibits: string[]; // muted exhibit colours
  treasure: TreasureShape;
}

export const THEMES: Record<ThemeId, Theme> = {
  relics: {
    floorA: '#2b2319',
    floorB: '#272017',
    grout: '#1a150f',
    vein: 'rgba(255,220,160,0.05)',
    floor: 'sandstone',
    wallTop: '#4a3b2a',
    wallTopHi: '#5a4833',
    wallFront: '#2c2218',
    rim: '#6d5839',
    trim: '#8a6c3c',
    light: '255,196,120',
    exhibits: ['#9a5b3c', '#7d8a86', '#b8a27a'],
    treasure: 'chalice',
  },
  royal: {
    floorA: '#2a1a22',
    floorB: '#1d1219',
    grout: '#120a0f',
    vein: 'rgba(255,230,240,0.05)',
    floor: 'checker',
    wallTop: '#3b2134',
    wallTopHi: '#4a2a41',
    wallFront: '#22121e',
    rim: '#6b3b5c',
    trim: '#a8843e',
    light: '255,210,150',
    exhibits: ['#7a2f45', '#8d8aa3', '#5d4a7a'],
    treasure: 'crown',
  },
  modern: {
    floorA: '#22252b',
    floorB: '#202328',
    grout: '#181a1f',
    vein: 'rgba(255,255,255,0.03)',
    floor: 'concrete',
    wallTop: '#c9c6bd',
    wallTopHi: '#dedbd2',
    wallFront: '#8d8a83',
    rim: '#f0ede4',
    trim: '#e66b5b',
    light: '235,240,255',
    exhibits: ['#e66b5b', '#3f7fbf', '#2b2b2b', '#6fae9a'],
    treasure: 'gem',
  },
  natural: {
    floorA: '#2a1e14',
    floorB: '#251a11',
    grout: '#17110b',
    vein: 'rgba(255,200,140,0.06)',
    floor: 'parquet',
    wallTop: '#263b2c',
    wallTopHi: '#2f4836',
    wallFront: '#16241a',
    rim: '#4a6b50',
    trim: '#7c9a5a',
    light: '255,214,150',
    exhibits: ['#cfc6ae', '#6f8f5a', '#8c6a4a'],
    treasure: 'egg',
  },
  vault: {
    floorA: '#1a1f27',
    floorB: '#161b22',
    grout: '#0e1116',
    vein: 'rgba(200,220,255,0.05)',
    floor: 'plate',
    wallTop: '#3a4350',
    wallTopHi: '#47515f',
    wallFront: '#222830',
    rim: '#66717f',
    trim: '#b0893f',
    light: '210,225,255',
    exhibits: ['#8a95a5', '#5d6775', '#7a8aa0'],
    treasure: 'bars',
  },
};

// Shared colours for things that must look the same in every museum.
export const INK = {
  bg: '#07080d',
  gold: '#ffcf4a',
  goldHi: '#fff0a8',
  goldLo: '#b07a12',
  legend: '#fff6d6',
  gate: '#d8323f',
  gateHi: '#ff5a64',
  gateDark: '#5e1219',
  hazard: '#f2c230',
  sky: '#cdf6ff',
  skyDeep: '#0b3a48',
  thief: '#22232d',
  thiefHi: '#33354a',
  scarf: '#2fb8ff',
  scarfHi: '#8fe1ff',
  skin: '#f0c49c',
  guard: '#1f3462',
  guardHi: '#2d4a86',
  badge: '#e3b341',
  torch: '#fff3c4',
  danger: '255,60,70',
  text: '#ffffff',
  muted: '#9aa3ba',
};

/** Small deterministic hash for per-tile decoration choices. */
export function hash(i: number, salt = 0): number {
  let h = (i * 374761393 + salt * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
