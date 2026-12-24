/** Where a camera looks from: a point, and an angle and distance to it. */
export interface View {
  x: number;
  y: number;
  z: number;
  theta: number;
  phi: number;
  distance: number;
}

/** Somewhere to be: an island, a place on it or an item in a place. */
export interface Region {
  path: string;
  /** The view that shows all of it. */
  view: View;
  /** How far the view can move before it is of something else. */
  radius: number;
  /** Coming close is enough to be there. Without it, someone has to pick it. */
  open: boolean;
}

/** `a/b/c` lies in `a/b`, and `a` in the whole world. */
export const parentOf = (path: string | null): string | null =>
  path?.includes('/') ? path.slice(0, path.lastIndexOf('/')) : null;

/**
 * Where someone is once they have moved the view themselves. Going away from something leaves it
 * and coming close enters it, with room between the two so that it never flickers.
 */
export function whereIs(
  view: Pick<View, 'x' | 'z' | 'distance'>,
  at: string | null,
  regions: Region[]
): string | null {
  const away = (region: Region) => Math.hypot(view.x - region.view.x, view.z - region.view.z);
  let here = at;
  while (here !== null) {
    const region = regions.find(({ path }) => path === here);
    if (
      region &&
      view.distance <= region.view.distance * 1.6 &&
      away(region) <= region.radius * 1.5
    ) {
      break;
    }
    here = parentOf(here);
  }
  const inside = regions
    .filter(
      (region) =>
        region.open &&
        parentOf(region.path) === here &&
        view.distance < region.view.distance * 1.05 &&
        away(region) < region.radius
    )
    .sort((a, b) => away(a) - away(b));
  return inside[0]?.path ?? here;
}

/** How far a drag over the screen moves the point that is looked at. */
export function panBy(view: View, right: number, down: number, unitsPerPixel: number) {
  // Seen from low down, a little way up the screen is a long way off.
  const reach = 1 / Math.max(0.34, Math.cos(view.phi));
  const [sin, cos] = [Math.sin(view.theta), Math.cos(view.theta)];
  const across = -right * unitsPerPixel;
  const ahead = down * unitsPerPixel * reach;
  return { x: across * cos - ahead * sin, z: -across * sin - ahead * cos };
}

/** An island as it lies in the water. */
export interface Isle {
  x: number;
  z: number;
  radius: number;
}

/** How high to stand over the water, for each unit to what is looked at. */
const HEIGHT = 0.24;

/**
 * Where to look from at first: low over the water, close to the first island, which is home. `turn`,
 * from 0 to 1, chooses what lies behind it. Each of the other islands gets an equal part of that,
 * so none is in the picture more often than another. `wide` is how far the picture reaches to one
 * side for each unit it reaches ahead, and `distance` how far from home to stay.
 */
export function openingView(
  [home, ...others]: Isle[],
  { wide, distance, turn }: { wide: number; distance: number; turn: number }
): View {
  const share = turn * Math.max(1, others.length);
  const other = others[Math.min(others.length - 1, Math.floor(share))];
  const level = distance / Math.hypot(1, HEIGHT);
  const view = {
    ...{ x: home.x, y: 0, z: home.z },
    ...{ phi: Math.atan2(1, HEIGHT), distance },
  };
  if (!other) return { ...view, theta: turn * Math.PI * 2 };
  const [east, south] = [other.x - home.x, other.z - home.z];
  const apart = Math.hypot(east, south);
  // Beside home rather than hidden by it: on the left for one half of its part, or on the right.
  const side = share % 1 < 0.5 ? -1 : 1;
  const aside = Math.atan(side * wide * 0.5);
  // Seen from here, home is at the middle, and this far round it the other one is off to the side.
  const round = aside + Math.asin(Math.min(1, Math.max(-1, (Math.sin(aside) * level) / apart)));
  return { ...view, theta: Math.atan2(-east, -south) + round };
}

/** A name that stands at the edge of the picture, because what it names is out of view. */
export interface EdgeName<T> {
  name: T;
  /** Which way it is from where the camera looks: negative to the left, and at most half a turn. */
  bearing: number;
  width: number;
  height: number;
}

/** Left, top, right and bottom. */
export type Box = [left: number, top: number, right: number, bottom: number];

/**
 * Which edge something out of view belongs to. Straight behind, or straight below, it keeps the
 * one it had, so that it doesn't go back and forth between the two.
 */
export function edgeOf(bearing: number, before?: 'left' | 'right'): 'left' | 'right' {
  const across = Math.abs(bearing);
  if (before && (across < 0.08 || across > Math.PI - 0.3)) return before;
  return bearing < 0 ? 'left' : 'right';
}

/**
 * The names at one edge, from the most ahead to the farthest behind. Two that are about as far
 * round stay in the order that they were in.
 */
export function inOrder<T>(names: EdgeName<T>[], before: T[]): EdgeName<T>[] {
  const place = ({ name }: EdgeName<T>) => {
    const at = before.indexOf(name);
    return at < 0 ? before.length : at;
  };
  const list = [...names].sort((a, b) => place(a) - place(b));
  for (let pass = 0; pass < list.length; pass++) {
    for (let at = 1; at < list.length; at++) {
      const [upper, lower] = [list[at - 1], list[at]];
      const fresh = !before.includes(upper.name) || !before.includes(lower.name);
      const ahead = Math.abs(upper.bearing) - Math.abs(lower.bearing);
      if (ahead > (fresh ? 0 : 0.2)) [list[at - 1], list[at]] = [lower, upper];
    }
  }
  return list;
}

/**
 * One column of names along an edge, standing on whatever is at the bottom there. Goes on in a
 * second column when the first is full. Names without room are left out.
 */
export function stackNames<T>(
  names: EdgeName<T>[],
  side: 'left' | 'right',
  area: { width: number; top: number; bottom: number; taken: Box[] }
): Map<T, { left: number; top: number }> {
  const [edge, gap] = [8, 6];
  const spots = new Map<T, { left: number; top: number }>();
  const widest = Math.max(0, ...names.map(({ width }) => width));
  const tallest = Math.max(1, ...names.map(({ height }) => height));
  let left = [...names];
  for (const column of [0, 1]) {
    const inset = edge + column * (widest + gap);
    if (inset + widest > area.width / 2 && column > 0) break;
    const from = side === 'left' ? inset : area.width - inset - widest;
    const blocks = area.taken
      .filter((box) => box[0] < from + widest + gap && box[2] > from - gap)
      .sort((a, b) => a[1] - b[1]);
    let top = area.top + edge;
    const gaps: Array<[number, number]> = [];
    for (const block of blocks) {
      gaps.push([top, Math.min(block[1], area.bottom) - edge]);
      top = Math.max(top, block[3] + edge);
    }
    gaps.push([top, area.bottom - edge]);
    gaps.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
    const [start, end] = gaps[0];
    const room = Math.max(0, Math.floor((end - start + gap) / (tallest + gap)));
    const here = left.slice(0, room);
    left = left.slice(room);
    here.reverse().forEach(({ name, width }, index) => {
      spots.set(name, {
        left: side === 'left' ? inset : area.width - inset - width,
        top: end - tallest - index * (tallest + gap),
      });
    });
    if (left.length === 0) break;
  }
  return spots;
}

/**
 * An angle in degrees by the short way round from where it was, so that no hand on a dial goes back
 * through a whole turn at north.
 */
export function follow(angle: () => number) {
  let at = 0;
  return () => (at += ((((angle() - at + 180) % 360) + 360) % 360) - 180);
}
