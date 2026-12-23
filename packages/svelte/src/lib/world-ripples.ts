/** Water that answers: ripples and foam from whatever moves through it, around one place. */

export interface Ripples {
  /** Keeps the patch of living water around a point. */
  follow(x: number, z: number): void;
  /** Pushes the water up, or down with a negative amount, in world units. */
  push(x: number, z: number, radius: number, amount: number): void;
  /** Leaves foam behind, 0–1. */
  froth(x: number, z: number, radius: number, amount: number): void;
  /** Moves on, and says whether anything there is to see has changed. */
  step(seconds: number): boolean;
  heightAt(x: number, z: number): number;
  foamAt(x: number, z: number): number;
  /** Height, slope along x and z, and foam. The world repeats over it every `size` units. */
  readonly pixels: Uint8Array<ArrayBuffer>;
  readonly cells: number;
  readonly size: number;
  readonly middle: { x: number; z: number };
}

const TICK = 1 / 60;
/** Pace of a ripple. A boat that outruns it draws a V, as narrow as the boat is fast. */
const PACE = 2.9;
/** Below this there is nothing to see. */
const STILL = 0.0015;

/**
 * A small wave simulation on a grid. The grid is a window on the world that goes round like the
 * drum of a printer: following a boat clears the cells that come in, and copies nothing.
 */
export function createRipples(
  cells: number,
  cell: number,
  /** Whether a point is water. Ripples bounce off everything else. */
  wet: (x: number, z: number) => boolean,
  /** Without waves there is only foam. */
  calm = false
): Ripples {
  const count = cells * cells;
  const heights = new Float32Array(count);
  const paces = new Float32Array(count);
  const foam = new Float32Array(count);
  const water = new Float32Array(count);
  const pixels = new Uint8Array(count * 4).fill(128);
  for (let at = 3; at < pixels.length; at += 4) pixels[at] = 0;
  const half = cells / 2;
  const middle = { x: 0, z: 0 };
  /** Column and row of the world that the window starts at. */
  let [left, top] = [NaN, NaN];
  /** How much of the waves is kept, by column and by row: they fade towards the edges. */
  const [keepX, keepZ] = [new Float32Array(cells), new Float32Array(cells)];
  const wrap = (index: number) => ((index % cells) + cells) % cells;
  const pull = (PACE * TICK) ** 2 / cell ** 2;
  const lasting = Math.exp(-TICK * 0.55);
  const fading = Math.exp(-TICK / 3.4);
  let awake = false;
  let owed = 0;

  function clear(column: number, row: number) {
    const at = wrap(row) * cells + wrap(column);
    heights[at] = paces[at] = foam[at] = 0;
    water[at] = Number(wet((column + 0.5) * cell, (row + 0.5) * cell));
  }

  function follow(x: number, z: number) {
    const [nextLeft, nextTop] = [Math.round(x / cell) - half, Math.round(z / cell) - half];
    if (nextLeft === left && nextTop === top) return;
    middle.x = (nextLeft + half) * cell;
    middle.z = (nextTop + half) * cell;
    const isNew = (column: number, row: number) =>
      !(column >= left && column < left + cells && row >= top && row < top + cells);
    const [stepX, stepZ] = [Math.abs(nextLeft - left), Math.abs(nextTop - top)];
    if (!(stepX < cells && stepZ < cells)) {
      for (let row = nextTop; row < nextTop + cells; row += 1) {
        for (let column = nextLeft; column < nextLeft + cells; column += 1) clear(column, row);
      }
    } else {
      for (let row = nextTop; row < nextTop + cells; row += 1) {
        const fresh = row < top || row >= top + cells;
        for (let column = nextLeft; column < nextLeft + cells; column += 1) {
          if (!fresh && column === left && nextLeft < left) column = left + cells;
          if (!fresh && column === nextLeft && nextLeft > left) column = left + cells;
          if (!fresh && nextLeft === left) break;
          if (column >= nextLeft + cells) break;
          if (isNew(column, row)) clear(column, row);
        }
      }
    }
    [left, top] = [nextLeft, nextTop];
    for (let index = 0; index < cells; index += 1) {
      const edge = Math.min(index, cells - 1 - index) / (cells * 0.14);
      const keep = 1 - 0.12 * Math.max(0, 1 - edge) ** 2;
      keepX[wrap(left + index)] = keep;
      keepZ[wrap(top + index)] = keep;
    }
  }

  function dab(
    field: Float32Array,
    x: number,
    z: number,
    radius: number,
    amount: number,
    most: number
  ) {
    const [column, row] = [x / cell - 0.5, z / cell - 0.5];
    const reach = Math.max(1, (radius * 2) / cell);
    const from = Math.max(top, Math.ceil(row - reach));
    const to = Math.min(top + cells - 1, Math.floor(row + reach));
    for (let r = from; r <= to; r += 1) {
      for (
        let c = Math.max(left, Math.ceil(column - reach));
        c <= Math.min(left + cells - 1, Math.floor(column + reach));
        c += 1
      ) {
        const away = Math.hypot(c - column, r - row) * cell;
        const at = wrap(r) * cells + wrap(c);
        const add = amount * Math.exp(-((away / radius) ** 2)) * water[at];
        field[at] = Math.max(-most, Math.min(most, field[at] + add));
      }
    }
    awake = true;
  }

  function tick() {
    let most = 0;
    if (!calm) {
      for (let row = 0; row < cells; row += 1) {
        const [here, up, down] = [row * cells, wrap(row - 1) * cells, wrap(row + 1) * cells];
        for (let column = 0; column < cells; column += 1) {
          const before = column === 0 ? cells - 1 : column - 1;
          const after = column === cells - 1 ? 0 : column + 1;
          const at = here + column;
          // How far the water around it stands above this spot.
          const lift =
            heights[here + before] +
            heights[here + after] +
            heights[up + column] +
            heights[down + column] -
            4 * heights[at];
          paces[at] = (paces[at] + lift * pull) * lasting + lift * 0.004;
        }
      }
    }
    for (let row = 0; row < cells; row += 1) {
      for (let column = 0; column < cells; column += 1) {
        const at = row * cells + column;
        const height = (heights[at] + paces[at]) * keepX[column] * keepZ[row] * water[at];
        heights[at] = height;
        foam[at] *= fading;
        const size = Math.max(height < 0 ? -height : height, foam[at] * 0.2);
        if (size > most) most = size;
      }
    }
    return most;
  }

  function draw() {
    const slope = 127 / (2 * cell);
    for (let row = 0; row < cells; row += 1) {
      const [here, up, down] = [row * cells, wrap(row - 1) * cells, wrap(row + 1) * cells];
      for (let column = 0; column < cells; column += 1) {
        const before = column === 0 ? cells - 1 : column - 1;
        const after = column === cells - 1 ? 0 : column + 1;
        const at = here + column;
        const out = at * 4;
        const alongX = (heights[here + after] - heights[here + before]) * slope;
        const alongZ = (heights[down + column] - heights[up + column]) * slope;
        pixels[out] = 128 + Math.max(-127, Math.min(127, heights[at] * 254));
        pixels[out + 1] = 128 + Math.max(-127, Math.min(127, alongX));
        pixels[out + 2] = 128 + Math.max(-127, Math.min(127, alongZ));
        pixels[out + 3] = Math.min(1, foam[at]) * 255;
      }
    }
  }

  function read(field: Float32Array, x: number, z: number) {
    const [column, row] = [x / cell - 0.5, z / cell - 0.5];
    const [c, r] = [Math.floor(column), Math.floor(row)];
    if (!(c >= left && r >= top && c < left + cells - 1 && r < top + cells - 1)) return 0;
    const [u, v] = [column - c, row - r];
    const [near, far] = [wrap(r) * cells, wrap(r + 1) * cells];
    const [a, b] = [wrap(c), wrap(c + 1)];
    return (
      (field[near + a] * (1 - u) + field[near + b] * u) * (1 - v) +
      (field[far + a] * (1 - u) + field[far + b] * u) * v
    );
  }

  return {
    follow,
    push(x, z, radius, amount) {
      if (!calm) dab(heights, x, z, radius, amount, 0.5);
    },
    froth(x, z, radius, amount) {
      dab(foam, x, z, radius, amount, 1);
    },
    step(seconds) {
      if (!awake) return false;
      owed = Math.min(owed + seconds, TICK * 3.5);
      if (owed < TICK) return false;
      let most = 0;
      for (; owed >= TICK; owed -= TICK) most = tick();
      if (most < STILL) {
        heights.fill(0);
        paces.fill(0);
        foam.fill(0);
        awake = false;
      }
      draw();
      return true;
    },
    heightAt: (x, z) => read(heights, x, z),
    foamAt: (x, z) => read(foam, x, z),
    pixels,
    cells,
    size: cells * cell,
    middle,
  };
}
