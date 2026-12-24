/*
 * The shape of the lake, seen from above: open water around the islands, and from there arms, bays
 * with wooded islands in them, and headlands that reach in between. All of it follows from where
 * the islands are, so it grows when there are more.
 */

export interface Point {
  x: number;
  z: number;
}
/** An island the lake has to leave room for. */
export interface Settled extends Point {
  radius: number;
  /** Water in front of its dock that stays free, for takeoffs. */
  lane?: Point & { angle: number; length: number };
}

/** Distances to an edge, on a grid: above zero within it. */
export interface Field {
  /** Between the points of the grid as well, and beyond it. */
  at(x: number, z: number): number;
}

/** Half the width of what stays water whatever the shape: round islands, and out of docks. */
const ROUND = 36;
const TAKEOFF = 30;
/** How far the shore stays from the lines between the middle and each island. */
const ROOM = 74;
/** Half the width of the narrowest arm. The boat needs some 20 units each way to tack. */
const NARROW = 21;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
export const ease = (from: number, to: number, value: number) => {
  const along = clamp((value - from) / (to - from));
  return along * along * (3 - 2 * along);
};
function hash(x: number, z: number) {
  let mixed = Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1);
  mixed = Math.imul(mixed ^ (mixed >>> 15), 0x85ebca6b);
  return ((mixed ^ (mixed >>> 13)) >>> 0) / 4294967296;
}
/** Value noise, 0–1. */
export function noise(x: number, z: number) {
  const [left, top] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [ease(0, 1, x - left), ease(0, 1, z - top)];
  const above = hash(left, top) * (1 - u) + hash(left + 1, top) * u;
  const below = hash(left, top + 1) * (1 - u) + hash(left + 1, top + 1) * u;
  return above * (1 - v) + below * v;
}

/** A stretch of water or land, as wide at each end as it says. */
interface Stretch {
  from: Point;
  to: Point;
  start: number;
  end: number;
}
/** How far a point is within a stretch. */
function within({ from, to, start, end }: Stretch, x: number, z: number) {
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const long = dx * dx + dz * dz;
  const along = long ? clamp(((x - from.x) * dx + (z - from.z) * dz) / long) : 0;
  return (
    start + (end - start) * along - Math.hypot(x - from.x - dx * along, z - from.z - dz * along)
  );
}
/** The larger of two, without a corner where they meet. */
function join(a: number, b: number, soft: number) {
  const near = Math.max(0, soft - Math.abs(a - b)) / soft;
  return Math.max(a, b) + near * near * soft * 0.25;
}

/**
 * Somewhere to discover: a bay with an island in it, the end of a long arm, a small cove that is
 * hidden behind a headland, or a fjord wide enough to fly into.
 */
export interface Cove extends Point {
  id: string;
  kind: 'bay' | 'arm' | 'hidden' | 'fjord';
  radius: number;
}

export interface Plan {
  middle: Point;
  coves: Cove[];
  /** Water, land that reaches into it, and what must stay water. */
  water: Stretch[];
  land: Stretch[];
  free: Stretch[];
  /** Everything lies within this distance of the middle. */
  reach: number;
}

/** Decides where arms, bays, headlands and wooded islands go. */
export function planLake(islands: Settled[], random: () => number): Plan {
  const spots = islands.length > 0 ? islands : [{ x: 0, z: 0, radius: 12 }];
  const range = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
  const middle = { x: range(spots.map(({ x }) => x)), z: range(spots.map(({ z }) => z)) };
  const plan: Plan = { middle, coves: [], water: [], land: [], free: [], reach: 0 };
  const { water, land, free } = plan;
  const discover = (kind: Cove['kind'], { x, z }: Point, radius: number) => {
    const count = plan.coves.filter((cove) => cove.kind === kind).length + 1;
    plan.coves.push({ id: `${kind}-${count}`, kind, x, z, radius });
  };

  const round = spots
    .map((spot) => ({
      spot,
      away: Math.hypot(spot.x - middle.x, spot.z - middle.z),
      angle: Math.atan2(spot.z - middle.z, spot.x - middle.x),
    }))
    .sort((a, b) => a.angle - b.angle);
  for (const { spot } of round) {
    water.push({ from: middle, to: spot, start: ROOM, end: ROOM * 0.72 + spot.radius * 0.4 });
    free.push({ from: spot, to: spot, start: spot.radius + ROUND, end: spot.radius + ROUND });
    if (!spot.lane) continue;
    const { x, z, angle, length } = spot.lane;
    const to = { x: x + Math.cos(angle) * length, z: z + Math.sin(angle) * length };
    free.push({ from: spot.lane, to, start: TAKEOFF, end: TAKEOFF });
    water.push({ from: spot.lane, to, start: TAKEOFF + 12, end: TAKEOFF + 18 });
  }

  // Out between the islands where there are enough of them around the middle, else on all sides.
  const ring = round.filter(({ away }) => away > ROOM);
  const least = 6;
  const ways: Array<{ angle: number; out: number }> = [];
  const open = [...water];
  const outAt = (angle: number) =>
    // As far as the open water reaches on that side.
    Math.max(
      ...open.map((stretch) => {
        let out = 0;
        for (let away = 10; away < 2000; away += 10) {
          if (
            within(stretch, middle.x + Math.cos(angle) * away, middle.z + Math.sin(angle) * away) >
            0
          )
            out = away;
          else if (out) break;
        }
        return out;
      })
    );
  if (ring.length >= least - 1) {
    ring.forEach(({ angle }, at) => {
      const next = ring[(at + 1) % ring.length].angle + (at + 1 === ring.length ? Math.PI * 2 : 0);
      const parts = Math.max(1, Math.round((next - angle) / 0.9));
      for (let part = 0; part < parts; part += 1) {
        ways.push({ angle: angle + ((next - angle) * (part + 0.5)) / parts, out: 0 });
      }
    });
  } else {
    for (let at = 0; at < least; at += 1) {
      ways.push({ angle: ((at + 0.25 + random() * 0.3) / least) * Math.PI * 2, out: 0 });
    }
  }
  for (const way of ways) way.out = outAt(way.angle);

  const point = (angle: number, away: number) => ({
    x: middle.x + Math.cos(angle) * away,
    z: middle.z + Math.sin(angle) * away,
  });
  ways.forEach(({ angle, out }, at) => {
    const side = at % 2 ? 1 : -1;
    const kind = ways.length > 4 ? at % 4 : at % 3;
    if (kind === 0) {
      // A bay with a long wooded island in it, and a channel on either side of that.
      const heart = point(angle, out + 34);
      const across = angle + Math.PI / 2 + side * 0.35;
      const half = 34 + random() * 10;
      const at = (off: number) => ({
        x: heart.x + Math.cos(across) * off,
        z: heart.z + Math.sin(across) * off,
      });
      water.push({ from: point(angle, out * 0.7), to: heart, start: 60, end: 66 });
      water.push({ from: at(-half), to: at(half), start: 60, end: 64 });
      land.push({ from: at(-half * 0.55), to: at(half * 0.6), start: 13, end: 19 });
      discover('bay', heart, 62);
    } else if (kind === 1) {
      // A long arm that bends and ends in a round cove.
      const bend = point(angle + side * 0.12, out + 58);
      const turned = angle + side * 0.95;
      const end = {
        x: bend.x + Math.cos(turned) * 84,
        z: bend.z + Math.sin(turned) * 84,
      };
      water.push({ from: point(angle, out * 0.75), to: bend, start: 46, end: NARROW + 6 });
      water.push({ from: bend, to: end, start: NARROW + 6, end: NARROW });
      water.push({ from: end, to: end, start: 35, end: 35 });
      discover('arm', end, 34);
    } else if (kind === 2) {
      // A headland that reaches in between two islands, with a small cove behind its tip.
      const root = point(angle + side * 0.1, out + 130);
      const tip = point(angle - side * 0.04, out * 0.8);
      land.push({ from: root, to: tip, start: 62, end: 11 });
      const cove = point(angle + side * 0.34, outAt(angle + side * 0.34) + 20);
      water.push({ from: point(angle + side * 0.3, out * 0.8), to: cove, start: 40, end: 27 });
      discover('hidden', cove, 27);
    } else {
      // A wide arm, wide enough to fly into, with a small island before its end.
      const end = point(angle - side * 0.16, out + 122);
      water.push({ from: point(angle, out * 0.7), to: end, start: 60, end: 54 });
      land.push({
        from: point(angle - side * 0.13, out + 92),
        to: point(angle - side * 0.15, out + 106),
        start: 11,
        end: 13,
      });
      discover('fjord', end, 54);
    }
  });
  plan.reach = Math.max(
    ...[...water, ...free].flatMap(({ from, to, start, end }) => [
      Math.hypot(from.x - middle.x, from.z - middle.z) + start,
      Math.hypot(to.x - middle.x, to.z - middle.z) + end,
    ])
  );
  return plan;
}

/** How far a point is within the water, roughly. Only its sign and what it is near zero count. */
export function wetness({ water, land, free }: Plan, x: number, z: number): number {
  // A coast is never straight.
  const wideX = (noise(x / 58 + 11, z / 58) - 0.5) * 42 + (noise(x / 19, z / 19 + 4) - 0.5) * 19;
  const wideZ = (noise(x / 58, z / 58 + 23) - 0.5) * 42 + (noise(x / 19 + 8, z / 19) - 0.5) * 19;
  const [atX, atZ] = [x + wideX * 0.6, z + wideZ * 0.6];
  let left = -1e4;
  for (const each of water) left = join(left, within(each, atX, atZ), 22);
  for (const each of land) left = -join(-left, within(each, atX, atZ), 8);
  let kept = -1e4;
  for (const each of free) kept = Math.max(kept, within(each, x, z));
  return join(left, kept, 10);
}

/** The square of the world that a grid covers. */
export interface Square {
  x: number;
  z: number;
  size: number;
  cells: number;
}

/** Turns values of which only the sign and the zero line count into distances to that line. */
export function distances(values: Float32Array, cells: number, cell: number) {
  const far = new Float32Array(values.length).fill(1e6);
  // Next to the line: how far along the grid it is crossed, in both directions.
  for (let row = 0; row < cells; row += 1) {
    for (let column = 0; column < cells; column += 1) {
      const at = row * cells + column;
      const here = values[at];
      const cut = (other: number) => {
        const there = values[other];
        return here > 0 === there > 0 ? Infinity : (here / (here - there)) * cell;
      };
      const alongX = Math.min(
        column > 0 ? cut(at - 1) : Infinity,
        column + 1 < cells ? cut(at + 1) : Infinity
      );
      const alongZ = Math.min(
        row > 0 ? cut(at - cells) : Infinity,
        row + 1 < cells ? cut(at + cells) : Infinity
      );
      if (alongX === Infinity && alongZ === Infinity) continue;
      if (alongX === Infinity || alongZ === Infinity) far[at] = Math.min(alongX, alongZ);
      else far[at] = (alongX * alongZ) / Math.max(1e-6, Math.hypot(alongX, alongZ));
    }
  }
  // From there outward, in sweeps from each corner (Zhao's fast sweeping).
  for (let sweep = 0; sweep < 8; sweep += 1) {
    const [down, right] = [sweep & 2, sweep & 1];
    for (let step = 0; step < cells; step += 1) {
      const row = down ? cells - 1 - step : step;
      for (let count = 0; count < cells; count += 1) {
        const column = right ? cells - 1 - count : count;
        const at = row * cells + column;
        const a = Math.min(column > 0 ? far[at - 1] : 1e6, column + 1 < cells ? far[at + 1] : 1e6);
        const b = Math.min(
          row > 0 ? far[at - cells] : 1e6,
          row + 1 < cells ? far[at + cells] : 1e6
        );
        const apart = Math.abs(a - b);
        const reached =
          apart >= cell
            ? Math.min(a, b) + cell
            : (a + b + Math.sqrt(2 * cell * cell - apart * apart)) / 2;
        if (reached < far[at]) far[at] = reached;
      }
    }
  }
  for (let at = 0; at < far.length; at += 1) if (values[at] <= 0) far[at] = -far[at];
  return far;
}

export function survey({ x, z, size, cells }: Square, value: (x: number, z: number) => number) {
  const cell = size / (cells - 1);
  const values = new Float32Array(cells * cells);
  const at = (step: number, middle: number) => middle - size / 2 + step * cell;
  // In blocks, because away from the zero line one value does for all of a block.
  const block = Math.max(1, Math.round(20 / cell));
  for (let top = 0; top < cells; top += block) {
    for (let start = 0; start < cells; start += block) {
      const heart = value(at(start + block / 2, x), at(top + block / 2, z));
      const same = Math.abs(heart) > 48;
      for (let row = top; row < Math.min(cells, top + block); row += 1) {
        for (let column = start; column < Math.min(cells, start + block); column += 1) {
          values[row * cells + column] = same ? heart : value(at(column, x), at(row, z));
        }
      }
    }
  }
  return values;
}

/** Makes one lake of it: without ponds beside it, and without specks of land nobody would see. */
export function tidy(values: Float32Array, cells: number, least: number) {
  const known = new Uint8Array(values.length);
  const parts: number[][] = [];
  for (let start = 0; start < values.length; start += 1) {
    if (known[start]) continue;
    const wet = values[start] > 0;
    const part = [start];
    known[start] = 1;
    for (let each = 0; each < part.length; each += 1) {
      const at = part[each];
      const column = at % cells;
      for (const other of [
        column > 0 ? at - 1 : -1,
        column + 1 < cells ? at + 1 : -1,
        at - cells,
        at + cells,
      ]) {
        if (other < 0 || other >= values.length || known[other]) continue;
        if (values[other] > 0 !== wet) continue;
        known[other] = 1;
        part.push(other);
      }
    }
    parts.push(part);
  }
  const lakes = parts.filter(([at]) => values[at] > 0).sort((a, b) => b.length - a.length);
  const specks = parts.filter((part) => values[part[0]] <= 0 && part.length < least);
  for (const pond of lakes.slice(1)) for (const at of pond) values[at] = -1;
  for (const speck of specks) for (const at of speck) values[at] = 1;
  return values;
}

export function fieldOf({ x, z, size, cells }: Square, values: Float32Array): Field {
  const cell = size / (cells - 1);
  const [west, north] = [x - size / 2, z - size / 2];
  return {
    at(atX, atZ) {
      const column = Math.min(cells - 1.001, Math.max(0, (atX - west) / cell));
      const row = Math.min(cells - 1.001, Math.max(0, (atZ - north) / cell));
      const [c, r] = [Math.floor(column), Math.floor(row)];
      const [u, v] = [column - c, row - r];
      const from = r * cells + c;
      const above = values[from] * (1 - u) + values[from + 1] * u;
      const below = values[from + cells] * (1 - u) + values[from + cells + 1] * u;
      const beyond = Math.hypot(atX - west - column * cell, atZ - north - row * cell);
      return above * (1 - v) + below * v - (beyond > 0.01 * cell ? beyond : 0);
    },
  };
}
