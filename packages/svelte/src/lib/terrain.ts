/*
 * A small island drawn from a seed: stacked contour layers, the way a relief map is cut from
 * sheets of wood. The same seed always gives the same island, on the server and in the browser.
 */

export interface TerrainOptions {
  /** Anything stable that identifies the subject: a slug, a name. */
  seed: string;
  /** Layers above the water. */
  levels?: number;
  width?: number;
  height?: number;
  /** Grid cells across. More cells follow the coast more closely and give longer paths. */
  detail?: number;
  /** Where the summit sits, as fractions of the width and height. */
  focus?: readonly [number, number];
  /** How far the land reaches from the summit, as a fraction of the shorter side. */
  spread?: number;
}

export interface Terrain {
  width: number;
  height: number;
  /** One closed SVG path per layer, lowest first. */
  layers: string[];
}

/** FNV-1a: turns the seed into a 32-bit number. */
export function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 0x01000193);
  }
  return hash >>> 0;
}

/** A repeatable 0–1 value for one grid point. */
function lattice(seed: number, x: number, y: number): number {
  let value = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ seed;
  value = Math.imul(value ^ (value >>> 15), 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return ((value ^ (value >>> 16)) >>> 0) / 0xffffffff;
}

export function noise(seed: number, x: number, y: number): number {
  const left = Math.floor(x);
  const top = Math.floor(y);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const u = ease(x - left);
  const v = ease(y - top);
  const upper = lattice(seed, left, top) * (1 - u) + lattice(seed, left + 1, top) * u;
  const lower = lattice(seed, left, top + 1) * (1 - u) + lattice(seed, left + 1, top + 1) * u;
  return upper * (1 - v) + lower * v;
}

/** Which cell sides a contour joins, by the corners above the level. High ground is on its right. */
const SEGMENTS: Record<number, readonly string[]> = {
  1: ['LB'],
  2: ['BR'],
  3: ['LR'],
  4: ['RT'],
  5: ['RT', 'LB'],
  6: ['BT'],
  7: ['LT'],
  8: ['TL'],
  9: ['TB'],
  10: ['TL', 'BR'],
  11: ['TR'],
  12: ['RL'],
  13: ['RB'],
  14: ['BL'],
};

/** Contours shorter than this are specks. */
const MIN_POINTS = 6;

/** Traces every closed contour at `level`. The grid's rim must lie below it. */
export function traceContours(grid: number[][], level: number): Array<Array<[number, number]>> {
  const next = new Map<string, string>();
  const points = new Map<string, [number, number]>();

  const along = (from: number, to: number) => (level - from) / (to - from);
  for (let y = 0; y < grid.length - 1; y += 1) {
    for (let x = 0; x < grid[y].length - 1; x += 1) {
      const [a, b, c, d] = [grid[y][x], grid[y][x + 1], grid[y + 1][x + 1], grid[y + 1][x]];
      const mask = (+(a > level) << 3) | (+(b > level) << 2) | (+(c > level) << 1) | +(d > level);
      for (const [from, to] of SEGMENTS[mask] ?? []) {
        const side = (name: string): string => {
          const horizontal = name === 'T' || name === 'B';
          const column = name === 'R' ? x + 1 : x;
          const row = name === 'B' ? y + 1 : y;
          const key = `${horizontal ? 'h' : 'v'}${column},${row}`;
          if (!points.has(key)) {
            if (name === 'T') points.set(key, [x + along(a, b), y]);
            else if (name === 'B') points.set(key, [x + along(d, c), y + 1]);
            else if (name === 'L') points.set(key, [x, y + along(a, d)]);
            else points.set(key, [x + 1, y + along(b, c)]);
          }
          return key;
        };
        next.set(side(from), side(to));
      }
    }
  }

  const loops: Array<Array<[number, number]>> = [];
  for (const start of [...next.keys()]) {
    const loop: Array<[number, number]> = [];
    let key: string | undefined = start;
    while (key !== undefined && next.has(key)) {
      loop.push(points.get(key)!);
      const following: string | undefined = next.get(key);
      next.delete(key);
      key = following;
    }
    if (loop.length >= MIN_POINTS) loops.push(loop);
  }
  return loops;
}

/** Builds the layers of an island. Deterministic, and free of DOM access. */
export function createTerrain({
  seed,
  levels = 7,
  width = 1600,
  height = 900,
  detail = 56,
  focus = [0.5, 0.5],
  spread = 0.62,
}: TerrainOptions): Terrain {
  const key = hashSeed(seed);
  const cell = width / detail;
  const columns = detail + 1;
  const rows = Math.ceil(height / cell) + 1;
  const reach = Math.min(width, height) * spread;
  const summit = [width * focus[0], height * focus[1]];
  // Each island leans its own way, so neighbours in a grid do not share an outline.
  const angle = lattice(key, 7, 7) * Math.PI;
  const stretch = 1.15 + lattice(key, 3, 9) * 0.5;

  const grid: number[][] = [];
  let peak = 0;
  // One cell of open water all round, outside the frame, closes every contour.
  for (let row = -1; row <= rows; row += 1) {
    const line: number[] = [];
    for (let column = -1; column <= columns; column += 1) {
      if (row === -1 || row === rows || column === -1 || column === columns) {
        line.push(-1);
        continue;
      }
      const dx = (column * cell - summit[0]) / reach;
      const dy = (row * cell - summit[1]) / reach;
      const along = (dx * Math.cos(angle) + dy * Math.sin(angle)) / stretch;
      const across = (dy * Math.cos(angle) - dx * Math.sin(angle)) * 1.1;
      const slope = Math.exp(-(along * along + across * across) * 1.9);
      const rough =
        noise(key, dx * 1.7 + 50, dy * 1.7 + 50) * 0.55 +
        noise(key + 1, dx * 3.6 + 90, dy * 3.6 + 90) * 0.31 +
        noise(key + 2, dx * 8 + 130, dy * 8 + 130) * 0.14;
      const value = slope * (0.4 + rough);
      peak = Math.max(peak, value);
      line.push(value);
    }
    grid.push(line);
  }

  const shore = 0.2;
  const crest = 0.88;
  const layers = Array.from({ length: levels }, (_, index) => {
    const level = peak * (shore + ((crest - shore) * index) / Math.max(1, levels - 1));
    return traceContours(grid, level)
      .map((loop) => {
        const at = (index: number) => {
          const [x, y] = loop[index % loop.length];
          return [(x - 1) * cell, (y - 1) * cell];
        };
        const middle = (index: number) => {
          const [from, to] = [at(index), at(index + 1)];
          return `${Math.round((from[0] + to[0]) / 2)} ${Math.round((from[1] + to[1]) / 2)}`;
        };
        const curves = loop.map((_, index) => {
          const [x, y] = at(index + 1);
          return `Q${Math.round(x)} ${Math.round(y)} ${middle(index + 1)}`;
        });
        return `M${middle(0)}${curves.join('')}Z`;
      })
      .join('');
  });

  return { width, height, layers };
}
