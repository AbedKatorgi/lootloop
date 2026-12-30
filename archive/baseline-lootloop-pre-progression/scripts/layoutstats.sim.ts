// Prints structure stats for the hand-made rooms and a sample of generated candidates (dev tool).
import { it } from 'vitest';
import { LAYOUTS } from '../src/layouts/museums';
import { buildCandidate, checkCandidate, layoutStats } from '../src/layouts/generator';
it('stats', () => {
  for (const l of LAYOUTS) console.log(l.name.padEnd(18), JSON.stringify(layoutStats(l.rows)));
  for (const room of [1, 3, 6, 12, 20]) {
    let ok = 0;
    const reasons: Record<string, number> = {};
    for (let seed = 1; seed <= 400; seed++) {
      const theme = (['relics', 'royal', 'modern', 'natural', 'vault'] as const)[seed % 5];
      const rows = buildCandidate(seed * 7919, room, theme);
      const p = checkCandidate(rows, room);
      if (!p.length) ok++;
      for (const x of p) { const k = x.split(/[\d(]/)[0].trim(); reasons[k] = (reasons[k] ?? 0) + 1; }
    }
    console.log(`room ${room}: ${ok}/400 pass`, JSON.stringify(reasons));
  }
  const ex = buildCandidate(12345, 6, 'natural');
  console.log(ex.join('\n'), JSON.stringify(layoutStats(ex)), checkCandidate(ex, 6));
});
