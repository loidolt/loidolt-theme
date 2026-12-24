import type { Point } from './world-shoreline.js';
import { leftOf, type Waters } from './world-lake.js';

/*
 * The way over the water from anywhere to anywhere, round headlands and through channels. Worked
 * out for one goal at a time, on a coarse grid over the lake.
 */

/** Units between the points of the grid. */
const GAP = 6;
/** The way never comes closer to the shore than this, and goes a long way round to keep clear. */
const CLOSE = 4;
const CLEAR = 13;

export interface Routes {
  /** Whether the shore leaves the straight way free. */
  open(from: Point, to: Point): boolean;
  /** The furthest point on the way to a goal that can be reached straight ahead. */
  next(from: Point, goal: Point): Point;
}

export function createRoutes(sea: Waters, round: Array<Point & { radius: number }>): Routes {
  const { shore } = sea;
  const reach = shore?.widest ?? sea.radius;
  const cells = Math.ceil((reach * 2) / GAP) + 1;
  /** What it costs to pass a point of the grid; none where there is no way. */
  let costs: Float32Array | null = null;
  /** How far it is from each point to the goal. */
  let far = new Float64Array(0);
  let goal: Point | null = null;

  const pointAt = (at: number): Point => ({
    x: sea.x - reach + (at % cells) * GAP,
    z: sea.z - reach + Math.floor(at / cells) * GAP,
  });
  const cellOf = ({ x, z }: Point) => {
    const [column, row] = [x - sea.x, z - sea.z].map((off) =>
      Math.min(cells - 2, Math.max(1, Math.round((off + reach) / GAP)))
    );
    return row * cells + column;
  };

  function open(from: Point, to: Point) {
    const whole = Math.hypot(to.x - from.x, to.z - from.z);
    if (!shore || whole < 0.1) return true;
    // Someone who is closer to the shore than that has to be able to leave it.
    const least = Math.min(CLOSE, leftOf(sea, from.x, from.z) - 0.5, leftOf(sea, to.x, to.z) - 0.5);
    for (let along = 0; along < whole;) {
      const part = along / whole;
      const x = from.x + (to.x - from.x) * part;
      const z = from.z + (to.z - from.z) * part;
      const left = leftOf(sea, x, z);
      if (left < least) return false;
      along += Math.max(1, left - least);
    }
    return true;
  }

  const around = [-1, 1, -cells, cells, -cells - 1, -cells + 1, cells - 1, cells + 1];

  /** Spreads out from the goal, the nearest points first, in buckets by distance. */
  function plan(to: Point) {
    goal = { ...to };
    if (!costs) {
      costs = new Float32Array(cells * cells);
      for (let at = 0; at < costs.length; at += 1) {
        const [column, row] = [at % cells, Math.floor(at / cells)];
        if (column === 0 || row === 0 || column === cells - 1 || row === cells - 1) continue;
        const point = pointAt(at);
        const left = leftOf(sea, point.x, point.z);
        if (left < CLOSE) continue;
        costs[at] = 1 + 2 * Math.max(0, 1 - left / CLEAR);
        const near = round.some(({ x, z, radius }) => {
          return Math.hypot(point.x - x, point.z - z) < radius + 2;
        });
        if (near) costs[at] += 8;
      }
    }
    far = new Float64Array(cells * cells).fill(Infinity);
    const buckets: number[][] = [[]];
    const start = cellOf(to);
    far[start] = 0;
    buckets[0].push(start);
    for (let index = 0; index < buckets.length; index += 1) {
      const bucket = buckets[index] ?? [];
      for (let each = 0; each < bucket.length; each += 1) {
        const at = bucket[each];
        if (Math.floor(far[at] / GAP) < index) continue;
        for (const [way, step] of around.entries()) {
          const other = at + step;
          if (!costs[other]) continue;
          const long = GAP * (way > 3 ? Math.SQRT2 : 1) * costs[other];
          const reached = far[at] + long;
          if (reached >= far[other]) continue;
          far[other] = reached;
          (buckets[Math.floor(reached / GAP)] ??= []).push(other);
        }
      }
    }
  }

  function next(from: Point, to: Point) {
    if (open(from, to)) return to;
    if (!goal || Math.hypot(goal.x - to.x, goal.z - to.z) > 0.5) plan(to);
    let at = cellOf(from);
    // Next to the shore the closest point of the grid may be on land.
    if (far[at] === Infinity) {
      const near = [...around, ...around.map((step) => step * 2)].map((step) => at + step);
      at = near.reduce((a, b) => ((far[b] ?? Infinity) < (far[a] ?? Infinity) ? b : a), at);
    }
    if (far[at] === Infinity) return to;
    let best = pointAt(at);
    for (let count = 0; count < cells * 4 && far[at] > 0; count += 1) {
      at = around.reduce((a, step) => (far[at + step] < far[a] ? at + step : a), at);
      const point = pointAt(at);
      if (open(from, point)) best = point;
      else if (count > 1) break;
    }
    return best;
  }

  return { open, next };
}
