// Five hand-designed museum rooms. 9 columns × 15 rows.
//   #  wall / display plinth      .  floor      T  thief start (floor)
// The room edge is solid; skylights open on floor tiles touching the edge.
// `theme` is visual only (Phase 3). `guardBonus` adjusts guard speed for layout complexity:
// open rooms give the thief lots of dodging room, so the guard gets a little more; twisty rooms
// are already full of chokepoints that favour the guard, so he gets a little less.

import { bfs, isEdge, parseLayout } from '../core/grid';
import { CONFIG as C } from '../config';

export interface LayoutDef {
  name: string;
  theme: 'relics' | 'royal' | 'modern' | 'natural' | 'vault';
  guardBonus: number; // added to the guard's speed ratio (fraction of thief speed)
  rows: string[];
}

export const LAYOUTS: LayoutDef[] = [
  {
    name: 'Ancient Relics',
    theme: 'relics',
    guardBonus: 0,
    rows: [
      '.........',
      '.#.###.#.',
      '.#.....#.',
      '.#.#.#.#.',
      '...#.#...',
      '.###.###.',
      '.........',
      '##.#.#.##',
      '.........',
      '.###.###.',
      '...#.#...',
      '.#.#.#.#.',
      '.#.....#.',
      '.#.###.#.',
      '....T....',
    ],
  },
  {
    name: 'Royal Collection',
    theme: 'royal',
    guardBonus: 0.02,
    rows: [
      '.........',
      '.##...##.',
      '.##.#.##.',
      '....#....',
      '.#.....#.',
      '.#.###.#.',
      '.#.....#.',
      '...#.#...',
      '.#.....#.',
      '.#.###.#.',
      '.#.....#.',
      '....#....',
      '.##.#.##.',
      '.##...##.',
      '....T....',
    ],
  },
  {
    name: 'Modern Art',
    theme: 'modern',
    guardBonus: 0.01,
    rows: [
      '....#....',
      '.##.#.##.',
      '.#.....#.',
      '.#.###.#.',
      '.........',
      '###.#.###',
      '.........',
      '.#.#.#.#.',
      '.........',
      '###.#.###',
      '.........',
      '.#.###.#.',
      '.#..T..#.',
      '.##.#.##.',
      '....#....',
    ],
  },
  {
    name: 'Natural History',
    theme: 'natural',
    guardBonus: -0.02,
    rows: [
      '.........',
      '.#######.',
      '.#.....#.',
      '.#.###.#.',
      '.#.#...#.',
      '.#.#.###.',
      '...#.....',
      '#.##.##.#',
      '.....#...',
      '.###.#.#.',
      '.#...#.#.',
      '.#.###.#.',
      '.#.....#.',
      '.#######.',
      '....T....',
    ],
  },
  {
    name: 'The Grand Vault',
    theme: 'vault',
    guardBonus: 0,
    rows: [
      '.........',
      '.#.#.#.#.',
      '.........',
      '.#.###.#.',
      '.#.#.#.#.',
      '...#.#...',
      '##.....##',
      '...###...',
      '##.....##',
      '...#.#...',
      '.#.#.#.#.',
      '.#.###.#.',
      '.........',
      '.#.#.#.#.',
      '....T....',
    ],
  },
];

/** Returns a list of problems; empty = valid. Run on every layout before play. */
export function validateLayout(def: LayoutDef): string[] {
  const problems: string[] = [];
  if (def.rows.length !== C.rows) problems.push(`${def.name}: ${def.rows.length} rows, expected ${C.rows}`);
  if (def.rows.some((r) => r.length !== C.cols)) problems.push(`${def.name}: a row is not ${C.cols} wide`);
  if (problems.length) return problems;
  let parsed;
  try {
    parsed = parseLayout(def.rows);
  } catch (e) {
    return [`${def.name}: ${(e as Error).message}`];
  }
  const { grid, start } = parsed;
  const d = bfs(grid, start, (i) => grid.walls[i] === 0);
  let floor = 0;
  let edgeFloor = 0;
  for (let i = 0; i < grid.walls.length; i++) {
    if (grid.walls[i]) continue;
    floor++;
    if (isEdge(grid, i)) edgeFloor++;
    if (d[i] < 0) problems.push(`${def.name}: floor tile ${i % grid.cols},${Math.floor(i / grid.cols)} is unreachable`);
  }
  if (floor < 40) problems.push(`${def.name}: only ${floor} floor tiles`);
  if (edgeFloor < 10) problems.push(`${def.name}: only ${edgeFloor} edge floor tiles for skylights`);
  return problems;
}
