/** Trails and roads: they find their way over an island, and lie on its ground. */

export interface Waypoint {
  x: number;
  z: number;
}
/** A point of a path, with the layers of land under it. */
export interface Step extends Waypoint {
  level: number;
}
/** Ground that a path goes around. */
export interface Block extends Waypoint {
  radius: number;
}

/** How far apart the points of a path are. */
export const PACE = 0.3;

/** A place to go to, and how high it lies if that is known. */
export interface Stop extends Waypoint {
  level?: number;
}

export interface Way {
  stops: Stop[];
  /** Where it may start instead, wherever that is nearest: it branches off there. */
  from?: Stop[];
  /** What it goes around. */
  blocks: Block[];
  /** How much further it goes to spare a climb. */
  steep?: number;
  /** The most layers it climbs in a step, by cutting into the ground or filling it up. */
  grade?: number;
}

/** Looks at an island once, and then finds the easiest dry way from stop to stop on it. */
export function pathFinder(levelAt: (x: number, z: number) => number, span: number) {
  const cell = 0.5;
  const count = Math.ceil(span / cell);
  const place = (index: number) => (index + 0.5) * cell - span / 2;
  const at = (value: number) =>
    Math.min(count - 1, Math.max(0, Math.floor((value + span / 2) / cell)));
  const ground = new Float32Array(count * count);
  for (let row = 0; row < count; row += 1) {
    for (let column = 0; column < count; column += 1) {
      ground[row * count + column] = levelAt(place(column), place(row));
    }
  }
  /** The ground is in layers, but a path climbs evenly. */
  const levels = new Float32Array(count * count);
  const shores = new Float32Array(count * count);
  for (let row = 0; row < count; row += 1) {
    for (let column = 0; column < count; column += 1) {
      let [sum, wet] = [0, 0];
      for (const [dx, dz] of RING) {
        const [c, r] = [column + dx, row + dz];
        const level = c < 0 || r < 0 || c >= count || r >= count ? 0 : ground[r * count + c];
        sum += level;
        wet += Number(level === 0);
      }
      levels[row * count + column] = sum / RING.length;
      shores[row * count + column] = wet * 2.5;
    }
  }

  return ({ stops: asked, from: starts, blocks, steep = 1, grade }: Way): Step[] => {
    const costs = shores.map((shore, index) => {
      const [x, z] = [place(index % count), place(Math.floor(index / count))];
      let most = 0;
      for (const block of blocks) {
        const [dx, dz] = [x - block.x, z - block.z];
        most = Math.max(most, block.radius - Math.sqrt(dx * dx + dz * dz));
      }
      return shore + most * 40;
    });

    const cellOf = ({ x, z }: Waypoint) => at(z) * count + at(x);
    const branch = Boolean(starts?.length);
    // Branching off, its first point is only known once the way to the first stop is.
    const stops = branch ? [starts![0], ...asked] : asked;
    const way: Stop[] = [stops[0]];
    stops.slice(1).forEach((stop, index) => {
      const sources = branch && index === 0 ? starts! : [stops[index]];
      const to = at(stop.z) * count + at(stop.x);
      const far = new Float32Array(count * count).fill(Infinity);
      const back = new Int32Array(count * count).fill(-1);
      const done = new Uint8Array(count * count);
      const open = nearestFirst();
      const [toColumn, toRow] = [to % count, Math.floor(to / count)];
      /** As the crow flies, so that it looks towards the stop first. No way is shorter. */
      const left = (index: number) => {
        const [across, along] = [(index % count) - toColumn, Math.floor(index / count) - toRow];
        return Math.sqrt(across * across + along * along) * cell;
      };
      for (const cell of new Set(sources.map(cellOf))) {
        far[cell] = 0;
        open.add(cell, left(cell));
      }
      for (let here = open.take(); here !== undefined; here = open.take()) {
        if (here === to) break;
        if (done[here]) continue;
        done[here] = 1;
        const [column, row] = [here % count, Math.floor(here / count)];
        for (const { dx, dz, reach, halfX, halfZ } of MOVES) {
          const [c, r] = [column + dx, row + dz];
          if (c < 0 || r < 0 || c >= count || r >= count) continue;
          const next = r * count + c;
          if (done[next]) continue;
          const long = reach * cell;
          const climb = Math.abs(levels[next] - levels[here]) / long;
          // A long step also counts what it steps over.
          const over = (row + halfZ) * count + column + halfX;
          const ground = (costs[next] + costs[over]) / 2;
          const cost = far[here] + long * (1 + ground + steep * climb * climb * 6);
          if (cost >= far[next]) continue;
          far[next] = cost;
          back[next] = here;
          open.add(next, cost + left(next));
        }
      }
      const leg: Waypoint[] = [];
      let first = to;
      for (; back[first] >= 0; first = back[first]) {
        leg.push({ x: place(first % count), z: place(Math.floor(first / count)) });
      }
      if (sources.length > 1) way[0] = sources.find((each) => cellOf(each) === first)!;
      way.push(...leg.reverse().slice(0, -1), stop);
    });

    const closed = Math.hypot(way[0].x - way.at(-1)!.x, way[0].z - way.at(-1)!.z) < 0.01;
    const soft = pace(soften(way, closed, closed ? 16 : 5));
    const heights = soft.map(({ x, z }) => levels[at(z) * count + at(x)]);
    // It climbs little by little, also where the ground doesn't.
    const reach = 5;
    const path = soft.map(({ x, z }, index) => {
      let [sum, many] = [0, 0];
      for (let off = -reach; off <= reach; off += 1) {
        const other = closed
          ? (index + off + soft.length - 1) % (soft.length - 1)
          : Math.min(soft.length - 1, Math.max(0, index + off));
        sum += heights[other];
        many += 1;
      }
      return { x, z, level: sum / many };
    });
    if (!closed) {
      // It starts and ends as high as what it leads to.
      path[0].level = way[0].level ?? path[0].level;
      path.at(-1)!.level = way.at(-1)!.level ?? path.at(-1)!.level;
    }
    if (grade) ease(path, closed, grade);
    return path;
  };
}

/** Steps from there up to a path's own end, which is not one of them. */
export function between(from: Waypoint, to: Step): Step[] {
  const count = Math.floor(Math.hypot(to.x - from.x, to.z - from.z) / PACE);
  return Array.from({ length: count }, (_, at) => ({
    x: from.x + ((to.x - from.x) * at) / count,
    z: from.z + ((to.z - from.z) * at) / count,
    level: to.level,
  }));
}

/** Spreads climbs that are too steep over what comes before and after them. */
function ease(path: Step[], closed: boolean, grade: number) {
  const last = path.length - 1;
  for (let round = 0; round < 400; round += 1) {
    const steep = path.some((step, at) => at && Math.abs(step.level - path[at - 1].level) > grade);
    if (!steep) return;
    const levels = path.map(({ level }) => level);
    for (let at = closed ? 0 : 1; at < last; at += 1) {
      path[at].level = (levels[at ? at - 1 : last - 1] + levels[at] * 2 + levels[at + 1]) / 4;
    }
    if (closed) path[last].level = path[0].level;
  }
}

const OFFS = [-3, -2, -1, 0, 1, 2, 3];
/** In 32 directions: with fewer, it could only go straight up a hill or level along it. */
const MOVES = OFFS.flatMap((dx) => OFFS.map((dz) => [dx, dz]))
  // None that is only a longer one in the same direction.
  .filter(([dx, dz]) => ![2, 3].some((part) => dx % part === 0 && dz % part === 0))
  .map(([dx, dz]) => ({
    dx,
    dz,
    reach: Math.hypot(dx, dz),
    halfX: Math.round(dx / 2),
    halfZ: Math.round(dz / 2),
  }));

/** A list that gives back what costs least. */
function nearestFirst() {
  const heap: Array<[cell: number, cost: number]> = [];
  const swap = (a: number, b: number) => ([heap[a], heap[b]] = [heap[b], heap[a]]);
  return {
    add(cell: number, cost: number) {
      let at = heap.push([cell, cost]) - 1;
      while (at > 0 && heap[(at - 1) >> 1][1] > heap[at][1]) {
        swap(at, (at - 1) >> 1);
        at = (at - 1) >> 1;
      }
    },
    take(): number | undefined {
      if (heap.length === 0) return undefined;
      swap(0, heap.length - 1);
      const [cell] = heap.pop()!;
      for (let at = 0; ;) {
        const [left, right] = [at * 2 + 1, at * 2 + 2];
        let least = at;
        if (left < heap.length && heap[left][1] < heap[least][1]) least = left;
        if (right < heap.length && heap[right][1] < heap[least][1]) least = right;
        if (least === at) return cell;
        swap(at, least);
        at = least;
      }
    },
  };
}
const RING = [
  [0, 0],
  [2, 0],
  [-2, 0],
  [0, 2],
  [0, -2],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/** Rounds the corners off. */
function soften(points: Waypoint[], closed: boolean, rounds: number): Waypoint[] {
  let now = points;
  for (let round = 0; round < rounds; round += 1) {
    now = now.map((point, index) => {
      const edge = index === 0 || index === now.length - 1;
      if (edge && !closed) return point;
      const [a, b] = edge ? [now[now.length - 2], now[1]] : [now[index - 1], now[index + 1]];
      return { x: (a.x + b.x + point.x * 2) / 4, z: (a.z + b.z + point.z * 2) / 4 };
    });
  }
  return now;
}

/** Points that are evenly far apart. */
function pace(points: Waypoint[]): Waypoint[] {
  const made = [points[0]];
  let left = PACE;
  for (let index = 1; index < points.length; index += 1) {
    let from = points[index - 1];
    const to = points[index];
    let long = Math.hypot(to.x - from.x, to.z - from.z);
    while (long >= left) {
      const share = left / long;
      from = { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share };
      made.push(from);
      long -= left;
      left = PACE;
    }
    left -= long;
  }
  const last = points.at(-1)!;
  if (left < PACE * 0.7 || made.length < 2) made.push(last);
  else made[made.length - 1] = last;
  return made;
}

/** The exact height of faceted ground, for what lies flat on it. */
export function surfaceOf(faces: ArrayLike<number>[], size: number) {
  const cell = 0.125;
  const count = Math.ceil(size / cell);
  const heights = new Float32Array(count * count).fill(-2);
  const at = (value: number) => (value + size / 2) / cell - 0.5;
  for (const points of faces) {
    for (let index = 0; index < points.length; index += 9) {
      const [ax, az] = [at(points[index]), at(points[index + 2])];
      const [bx, bz] = [at(points[index + 3]), at(points[index + 5])];
      const [cx, cz] = [at(points[index + 6]), at(points[index + 8])];
      const flat = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(flat) < 1e-6) continue;
      const until = (a: number, b: number, c: number) => Math.min(count - 1, Math.max(a, b, c));
      const since = (a: number, b: number, c: number) => Math.max(0, Math.ceil(Math.min(a, b, c)));
      for (let z = since(az, bz, cz); z <= until(az, bz, cz); z += 1) {
        for (let x = since(ax, bx, cx); x <= until(ax, bx, cx); x += 1) {
          const a = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / flat;
          const b = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / flat;
          if (a < 0 || b < 0 || a + b > 1) continue;
          const height =
            a * points[index + 1] + b * points[index + 4] + (1 - a - b) * points[index + 7];
          if (height > heights[z * count + x]) heights[z * count + x] = height;
        }
      }
    }
  }
  return (x: number, z: number) => {
    const [column, row] = [Math.round(at(x)), Math.round(at(z))];
    if (column < 0 || row < 0 || column >= count || row >= count) return -2;
    return heights[row * count + column];
  };
}

/** Which way a path goes at one of its points. */
export function headingAt(path: Waypoint[], index: number): number {
  const from = path[Math.max(0, index - 1)];
  const to = path[Math.min(path.length - 1, index + 1)];
  return Math.atan2(to.z - from.z, to.x - from.x);
}

const isLoop = (path: Waypoint[]) =>
  Math.hypot(path[0].x - path.at(-1)!.x, path[0].z - path.at(-1)!.z) < 0.05;

/**
 * How high a path of that width lies at each of its points. It is level from side to side, bridges
 * the small dips, and nothing under it sticks out.
 */
export function bedOf(
  path: Waypoint[],
  heightAt: (x: number, z: number) => number,
  width: number
): number[] {
  const highest = path.map((point, index) => {
    const heading = headingAt(path, index);
    const [ahead, across] = [Math.cos(heading), Math.sin(heading)];
    return Math.max(
      // Also halfway to the points before and after it.
      ...[-PACE / 2, 0, PACE / 2].flatMap((on) =>
        [-1, -0.5, 0, 0.5, 1].map((side) => {
          const off = (side * width) / 2;
          return heightAt(point.x + ahead * on - across * off, point.z + across * on + ahead * off);
        })
      )
    );
  });
  const last = path.length - 1;
  const loop = isLoop(path);
  const from = (index: number) =>
    loop ? (index + last) % last : Math.min(last, Math.max(0, index));
  let bed = highest;
  for (let round = 0; round < 3; round += 1) {
    bed = bed.map((_, index) =>
      Math.max(
        highest[index],
        (bed[from(index - 1)] + bed[from(index)] * 2 + bed[from(index + 1)]) / 4
      )
    );
  }
  return bed;
}

/**
 * A strip along a path. `side` moves it off the middle. `dash` leaves gaps: so many steps with, and
 * so many without.
 */
export function ribbon(
  THREE: any,
  path: Waypoint[],
  bed: number[],
  {
    width,
    lift = 0.05,
    side = 0,
    dash,
  }: { width: number; lift?: number; side?: number; dash?: [number, number] }
) {
  const rows = path.map((point, index) => {
    const heading =
      isLoop(path) && (index === 0 || index === path.length - 1)
        ? headingAt([path[path.length - 2], path[0], path[1]], 1)
        : headingAt(path, index);
    return [-0.5, 0.5].map((edge) => {
      const off = side + edge * width;
      return [
        point.x - Math.sin(heading) * off,
        bed[index] + lift,
        point.z + Math.cos(heading) * off,
      ];
    });
  });
  const points: number[] = [];
  for (let index = 0; index + 1 < rows.length; index += 1) {
    if (dash && index % (dash[0] + dash[1]) >= dash[0]) continue;
    const [[a, b], [c, d]] = [rows[index], rows[index + 1]];
    points.push(...a, ...b, ...c, ...c, ...b, ...d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}
