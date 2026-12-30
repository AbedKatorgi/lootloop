// Phase 2 outfit samples: readability rules and cosmetic neutrality.
import { describe, expect, it } from 'vitest';
import { ALL_LOOKS, CLASSIC, SAMPLE_LOOKS, colourDistance, contrast, lookById } from '../src/rendering/outfits';
import { INK, THEMES } from '../src/rendering/theme';

const floors = Object.values(THEMES).flatMap((t) => [t.floorA, t.floorB]);

describe('outfit samples', () => {
  it('classic is exactly the look the game shipped with', () => {
    expect(CLASSIC).toMatchObject({ body: INK.thief, bodyHi: INK.thiefHi, rim: '#8fa6d8', signal: INK.scarf, signalHi: INK.scarfHi, tail: 'scarf', head: 'beanie', detail: 'none' });
    expect(CLASSIC.band).toBeUndefined();
  });

  it('the approved samples are kept, with unique stable ids', () => {
    expect(SAMPLE_LOOKS.map((l) => l.id)).toEqual(['velvet-getaway', 'restoration-crew', 'silver-lining']);
    expect(new Set(ALL_LOOKS.map((l) => l.id)).size).toBe(ALL_LOOKS.length);
    expect(lookById('nope')).toBe(CLASSIC);
    expect(lookById(null)).toBe(CLASSIC);
  });

  it.each(ALL_LOOKS.map((l) => [l.id, l] as const))('%s: tail and rim stand out on every museum floor', (_, l) => {
    for (const f of floors) {
      expect(contrast(l.signal, f)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(l.rim, f)).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(ALL_LOOKS.filter((l) => l !== CLASSIC).map((l) => [l.id, l] as const))('%s: no closer to the guard uniform than Classic', (_, l) => {
    expect(colourDistance(l.body, INK.guard)).toBeGreaterThanOrEqual(colourDistance(CLASSIC.body, INK.guard) - 0.5);
    expect(colourDistance(l.signal, INK.guard)).toBeGreaterThan(120);
  });

  it.each(ALL_LOOKS.map((l) => [l.id, l] as const))('%s: tail colour is not treasure gold, gate red or the guard torch', (_, l) => {
    for (const c of [INK.gold, INK.gate, INK.gateHi, INK.torch]) expect(colourDistance(l.signal, c)).toBeGreaterThanOrEqual(50);
  });

  it('outfits are drawing-only: no rule, input or simulation module imports them', () => {
    const files = import.meta.glob('../src/{core,input,layouts}/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    expect(Object.keys(files).length).toBeGreaterThan(10);
    for (const [f, src] of Object.entries(files)) expect(src, f).not.toMatch(/outfits/);
  });
});
