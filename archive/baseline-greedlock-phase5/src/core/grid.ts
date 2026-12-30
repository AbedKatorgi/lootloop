// Pure tile-grid helpers: parsing, BFS distances, chokepoint detection.

export interface Grid {
  cols: number;
  rows: number;
  walls: Uint8Array; // 1 = wall
}

export const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export const tileAt = (g: Grid, c: number, r: number) => r * g.cols + c;
export const colOf = (g: Grid, i: number) => i % g.cols;
export const rowOf = (g: Grid, i: number) => Math.floor(i / g.cols);
export const inBounds = (g: Grid, c: number, r: number) => c >= 0 && r >= 0 && c < g.cols && r < g.rows;
export const isEdge = (g: Grid, i: number) => {
  const c = colOf(g, i);
  const r = rowOf(g, i);
  return c === 0 || r === 0 || c === g.cols - 1 || r === g.rows - 1;
};

export function neighbours(g: Grid, i: number): number[] {
  const c = colOf(g, i);
  const r = rowOf(g, i);
  const out: number[] = [];
  for (const [dc, dr] of DIRS) {
    if (inBounds(g, c + dc, r + dr)) out.push(tileAt(g, c + dc, r + dr));
  }
  return out;
}

export function parseLayout(rows: string[]): { grid: Grid; start: number } {
  const g: Grid = { cols: rows[0].length, rows: rows.length, walls: new Uint8Array(rows[0].length * rows.length) };
  let start = -1;
  rows.forEach((line, r) => {
    if (line.length !== g.cols) throw new Error(`Layout row ${r} has width ${line.length}, expected ${g.cols}`);
    [...line].forEach((ch, c) => {
      if (ch === '#') g.walls[tileAt(g, c, r)] = 1;
      if (ch === 'T') start = tileAt(g, c, r);
    });
  });
  if (start < 0) throw new Error('Layout has no T (thief start)');
  return { grid: g, start };
}

/** BFS step distances from `start` over tiles where passable(i) is true. -1 = unreachable. */
export function bfs(g: Grid, start: number, passable: (i: number) => boolean): Int32Array {
  const n = g.cols * g.rows;
  const dist = new Int32Array(n).fill(-1);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  dist[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const cur = queue[head++];
    const c = colOf(g, cur);
    const r = rowOf(g, cur);
    for (const [dc, dr] of DIRS) {
      const nc = c + dc;
      const nr = r + dr;
      if (!inBounds(g, nc, nr)) continue;
      const ni = tileAt(g, nc, nr);
      if (dist[ni] >= 0 || !passable(ni)) continue;
      dist[ni] = dist[cur] + 1;
      queue[tail++] = ni;
    }
  }
  return dist;
}

/**
 * Chokepoint classification for every floor tile:
 *   2 = articulation point (blocking it splits the room)
 *   1 = corridor tile (exactly two open neighbours, opposite each other)
 *   0 = open
 */
export function chokeMap(g: Grid): Uint8Array {
  const n = g.cols * g.rows;
  const out = new Uint8Array(n);
  const open = (i: number) => g.walls[i] === 0;

  // Corridors
  for (let i = 0; i < n; i++) {
    if (!open(i)) continue;
    const c = colOf(g, i);
    const r = rowOf(g, i);
    const o = (dc: number, dr: number) => inBounds(g, c + dc, r + dr) && open(tileAt(g, c + dc, r + dr));
    const h = o(1, 0) && o(-1, 0) && !o(0, 1) && !o(0, -1);
    const v = o(0, 1) && o(0, -1) && !o(1, 0) && !o(-1, 0);
    if (h || v) out[i] = 1;
  }

  // Articulation points (Tarjan)
  const disc = new Int32Array(n).fill(-1);
  const low = new Int32Array(n);
  let time = 0;
  const dfs = (u: number, parent: number) => {
    disc[u] = low[u] = time++;
    let children = 0;
    let isCut = false;
    for (const v of neighbours(g, u)) {
      if (!open(v)) continue;
      if (disc[v] < 0) {
        children++;
        dfs(v, u);
        low[u] = Math.min(low[u], low[v]);
        if (parent >= 0 && low[v] >= disc[u]) isCut = true;
      } else if (v !== parent) {
        low[u] = Math.min(low[u], disc[v]);
      }
    }
    if (parent < 0 && children > 1) isCut = true;
    if (isCut) out[u] = 2;
  };
  for (let i = 0; i < n; i++) if (open(i) && disc[i] < 0) dfs(i, -1);
  return out;
}

/**
 * Weighted shortest paths from `start`. enterCost(i) is the cost of stepping INTO tile i
 * (Infinity = impassable). 135 tiles, so a simple O(n²) Dijkstra is plenty fast.
 */
export function dijkstra(g: Grid, start: number, enterCost: (i: number) => number): Float64Array {
  const n = g.cols * g.rows;
  const dist = new Float64Array(n).fill(Infinity);
  const done = new Uint8Array(n);
  dist[start] = 0;
  for (;;) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < best) {
      best = dist[i];
      u = i;
    }
    if (u < 0) break;
    done[u] = 1;
    for (const v of neighbours(g, u)) {
      const c = enterCost(v);
      if (!Number.isFinite(c)) continue;
      if (dist[u] + c < dist[v]) dist[v] = dist[u] + c;
    }
  }
  return dist;
}
