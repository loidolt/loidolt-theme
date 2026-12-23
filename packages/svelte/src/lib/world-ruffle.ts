/** A drawing of small water that repeats without a seam: cheaper to look up than to work out. */

const SIDE = 256;
const TURN = 2 * Math.PI;

/** Values from 0 to 1 that repeat in the same order every time. */
function dice() {
  let state = 7;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Four drawings in one: how ripples slope along and across the wind, the lace that foam pulls into
 * (dark along its threads), and broad soft patches.
 */
export function drawRuffle(side = SIDE): Uint8Array<ArrayBuffer> {
  const random = dice();
  const count = side * side;
  const [along, across, patches] = [0, 1, 2].map(() => new Float32Array(count));

  /** Adds a wave that fits a whole number of times. */
  function wave(field: Float32Array[], kx: number, ky: number, size: number[]) {
    const from = random() * TURN;
    const cosX = Float32Array.from({ length: side }, (_, x) => Math.cos((x * kx * TURN) / side));
    const sinX = Float32Array.from({ length: side }, (_, x) => Math.sin((x * kx * TURN) / side));
    for (let y = 0; y < side; y += 1) {
      const turn = (y * ky * TURN) / side + from;
      const [cosY, sinY] = [Math.cos(turn), Math.sin(turn)];
      for (let x = 0; x < side; x += 1) {
        const value = cosX[x] * cosY - sinX[x] * sinY;
        for (let index = 0; index < field.length; index += 1) {
          field[index][y * side + x] += value * size[index];
        }
      }
    }
  }
  for (let index = 0; index < 34; index += 1) {
    const length = 3 + 25 * random() ** 1.6;
    // Most ripples run with the wind, some at an angle.
    const angle = (random() + random() + random() - 1.5) * 1.25;
    const [kx, ky] = [
      Math.round(Math.cos(angle) * length) || 1,
      Math.round(Math.sin(angle) * length),
    ];
    const far = Math.hypot(kx, ky);
    const steep = 1 / far ** 0.35;
    wave([along, across], kx, ky, [(kx / far) * steep, (ky / far) * steep]);
  }
  for (let index = 0; index < 14; index += 1) {
    const [kx, ky] = [Math.round((random() - 0.5) * 9), Math.round((random() - 0.5) * 9)];
    wave([patches], kx, ky || 1, [1 / Math.hypot(kx, ky || 1) ** 0.7]);
  }

  // Lace: the lines that are as far from one point as from the next.
  const grid = 9;
  const points = Array.from({ length: grid * grid }, () => [random(), random()]);
  const lace = new Float32Array(count);
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const at = y * side + x;
      // Bent by the ripples, or the cells would look like tiles.
      const u = ((x / side) * grid + along[at] * 0.09 + grid) % grid;
      const v = ((y / side) * grid + across[at] * 0.09 + grid) % grid;
      let [first, second] = [9, 9];
      for (let row = -1; row <= 1; row += 1) {
        for (let column = -1; column <= 1; column += 1) {
          const [c, r] = [Math.floor(u) + column, Math.floor(v) + row];
          const point = points[((r + grid) % grid) * grid + ((c + grid) % grid)];
          const away = Math.hypot(c + point[0] - u, r + point[1] - v);
          if (away < first) [first, second] = [away, first];
          else if (away < second) second = away;
        }
      }
      lace[at] = Math.min(1, (second - first) * 1.6);
    }
  }

  const most = (field: Float32Array) =>
    field.reduce((top, value) => Math.max(top, Math.abs(value)), 0) || 1;
  const slope = Math.max(most(along), most(across));
  const patch = most(patches);
  const pixels = new Uint8Array(count * 4);
  for (let at = 0; at < count; at += 1) {
    pixels[at * 4] = 127.5 + (along[at] / slope) * 127;
    pixels[at * 4 + 1] = 127.5 + (across[at] / slope) * 127;
    pixels[at * 4 + 2] = lace[at] * 255;
    pixels[at * 4 + 3] = 127.5 + (patches[at] / patch) * 127;
  }
  return pixels;
}
