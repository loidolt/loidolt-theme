/** Where the land is, as the water needs to know it. */

export interface Shores {
  /** How far a point of the water is from land, in world units. */
  (x: number, z: number): number;
  /** Direction away from the nearest land, and how much land keeps the wind off, 0–1. */
  at(x: number, z: number, into: Shore): Shore;
  /** Works out which waters lie behind land, for a wind that blows towards x, z. */
  shelter(x: number, z: number): void;
  /** For the shader: distance, direction away from land as two values, and shelter. */
  readonly pixels: Uint8Array<ArrayBuffer>;
  readonly cells: number;
  /** Counts how often `shelter` has changed the pixels. */
  readonly turns: number;
}
export interface Shore {
  distance: number;
  outX: number;
  outZ: number;
  lee: number;
}

/** Distance from the shore that the map reaches, and over which the swell comes up. */
export const REACH = 12;
/** How far behind an island its calm water goes, in world units. */
const CALM = 15;
/** Off the map there is only open water. */
const OPEN = 1e4;

/** Squared distance to the nearest cell that is 0, along one line (Felzenszwalb, Huttenlocher). */
function spread(line: Float64Array, count: number, out: Float64Array, hull: Int32Array) {
  const bounds = new Float64Array(count + 1);
  let last = 0;
  hull[0] = 0;
  bounds[0] = -Infinity;
  bounds[1] = Infinity;
  for (let at = 1; at < count; at += 1) {
    let cross = 0;
    for (;;) {
      const from = hull[last];
      cross = (line[at] + at * at - line[from] - from * from) / (2 * (at - from));
      if (cross > bounds[last] || last === 0) break;
      last -= 1;
    }
    if (cross > bounds[last]) last += 1;
    else bounds[last] = -Infinity;
    hull[last] = at;
    if (last > 0) bounds[last] = cross;
    bounds[last + 1] = Infinity;
  }
  let piece = 0;
  for (let at = 0; at < count; at += 1) {
    while (bounds[piece + 1] < at) piece += 1;
    out[at] = (at - hull[piece]) ** 2 + line[hull[piece]];
  }
}

/** Maps a square of the world: for each cell, how far it is from land and which way that lies. */
export function shoreMap(...survey: Parameters<typeof mapShores>): Shores {
  const steps = mapShores(...survey);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** The same, but `breathe` can pause it, because a large map takes a while. */
export async function shoreMapInSteps(
  breathe: () => Promise<void>,
  ...survey: Parameters<typeof mapShores>
): Promise<Shores> {
  const steps = mapShores(...survey);
  let step = steps.next();
  while (!step.done) {
    await breathe();
    step = steps.next();
  }
  return step.value;
}

function* mapShores(
  land: (x: number, z: number) => boolean,
  middle: { x: number; z: number },
  size: number,
  cells = 384
): Generator<void, Shores> {
  const cell = size / cells;
  const count = cells * cells;
  const dry = new Uint8Array(count);
  const far = new Float64Array(count);
  for (let row = 0; row < cells; row += 1) {
    const z = middle.z + (row + 0.5) * cell - size / 2;
    for (let column = 0; column < cells; column += 1) {
      const at = row * cells + column;
      dry[at] = Number(land(middle.x + (column + 0.5) * cell - size / 2, z));
      far[at] = dry[at] ? 0 : 1e9;
    }
    yield;
  }
  const [line, out] = [new Float64Array(cells), new Float64Array(cells)];
  const hull = new Int32Array(cells);
  for (let column = 0; column < cells; column += 1) {
    for (let row = 0; row < cells; row += 1) line[row] = far[row * cells + column];
    spread(line, cells, out, hull);
    for (let row = 0; row < cells; row += 1) far[row * cells + column] = out[row];
    yield;
  }
  for (let row = 0; row < cells; row += 1) {
    line.set(far.subarray(row * cells, (row + 1) * cells));
    spread(line, cells, out, hull);
    far.set(out, row * cells);
    yield;
  }
  for (let at = 0; at < count; at += 1) {
    far[at] = far[at] > 1e8 ? OPEN : Math.sqrt(far[at]) * cell;
  }

  const pixels = new Uint8Array(count * 4);
  const lee = new Float32Array(count);
  const inside = (index: number) => Math.min(cells - 1, Math.max(0, index));
  for (let row = 0; row < cells; row += 1) {
    for (let column = 0; column < cells; column += 1) {
      const at = row * cells + column;
      // Over two cells each way, so that the steps of the grid don't show in the surf.
      const alongX = far[row * cells + inside(column + 2)] - far[row * cells + inside(column - 2)];
      const alongZ = far[inside(row + 2) * cells + column] - far[inside(row - 2) * cells + column];
      const length = Math.hypot(alongX, alongZ) || 1;
      pixels[at * 4] = Math.min(1, far[at] / REACH) * 255;
      pixels[at * 4 + 1] = 127.5 + (alongX / length) * 127;
      pixels[at * 4 + 2] = 127.5 + (alongZ / length) * 127;
    }
    yield;
  }

  let turns = 0;
  function shelter(x: number, z: number) {
    turns += 1;
    const length = Math.hypot(x, z) || 1;
    const [towardX, towardZ] = [x / length, z / length];
    // Goes over the map the way the wind does, handing the calm on from cell to cell.
    const across = Math.abs(towardX) < Math.abs(towardZ);
    const [main, side] = across ? [towardZ, towardX] : [towardX, towardZ];
    const drift = side / Math.abs(main);
    const keep = Math.exp((-cell * Math.hypot(1, drift)) / CALM);
    const index = (step: number, lane: number) =>
      across ? step * cells + lane : lane * cells + step;
    for (let count = 0; count < cells; count += 1) {
      const step = main > 0 ? count : cells - 1 - count;
      const before = main > 0 ? step - 1 : step + 1;
      for (let lane = 0; lane < cells; lane += 1) {
        const at = index(step, lane);
        let calm = Number(dry[at]);
        if (!calm && count > 0) {
          const from = lane - drift;
          const low = Math.floor(from);
          const [a, b] = [lee[index(before, inside(low))], lee[index(before, inside(low + 1))]];
          calm = (a + (b - a) * (from - low)) * keep;
        }
        lee[at] = calm;
        pixels[at * 4 + 3] = calm * 255;
      }
    }
  }

  const blend = (at: number, u: number, v: number, channel: number) => {
    const next = cells * 4;
    const from = at * 4 + channel;
    return (
      (pixels[from] * (1 - u) + pixels[from + 4] * u) * (1 - v) +
      (pixels[from + next] * (1 - u) + pixels[from + next + 4] * u) * v
    );
  };
  const nowhere = { distance: OPEN, outX: 0, outZ: 0, lee: 0 };

  /** Reads between the cells just as the graphics chip does, so both see the same waves. */
  function at(x: number, z: number, into: Shore) {
    const column = (x - middle.x + size / 2) / cell - 0.5;
    const row = (z - middle.z + size / 2) / cell - 0.5;
    const [c, r] = [Math.floor(column), Math.floor(row)];
    if (c < 0 || r < 0 || c >= cells - 1 || r >= cells - 1) return Object.assign(into, nowhere);
    const [from, u, v] = [r * cells + c, column - c, row - r];
    into.distance = (blend(from, u, v, 0) / 255) * REACH;
    into.outX = blend(from, u, v, 1) / 127.5 - 1;
    into.outZ = blend(from, u, v, 2) / 127.5 - 1;
    into.lee = blend(from, u, v, 3) / 255;
    return into;
  }
  const distance = (x: number, z: number) => {
    const column = Math.floor((x - middle.x + size / 2) / cell);
    const row = Math.floor((z - middle.z + size / 2) / cell);
    const outside = column < 0 || row < 0 || column >= cells || row >= cells;
    return outside ? OPEN : far[row * cells + column];
  };
  Object.defineProperty(distance, 'turns', { get: () => turns });
  return Object.assign(distance, { at, shelter, pixels, cells }) as Shores;
}
