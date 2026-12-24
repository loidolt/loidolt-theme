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

/** How high to stand over the water, for each unit to the nearest island. */
const HEIGHT = 0.165;

/**
 * Where to look from at first: low over the water, where as many islands as possible are close
 * enough to see what is on them, with others behind. `wide` is how far the picture reaches to one
 * side, for each unit it reaches ahead. The first island is home, which belongs in it.
 */
export function openingView(isles: Isle[], wide: number, lake: Isle): View {
  const [home] = isles;
  let most = -Infinity;
  let best: View = { x: home.x, y: 0, z: home.z, theta: 0, phi: 1.4, distance: home.radius * 12 };
  const steps = [...Array(25).keys()].map((step) => (step / 12 - 1) * lake.radius * 0.94);
  const turns = [...Array(60).keys()].map((turn) => (turn / 60) * Math.PI * 2);
  for (const east of steps) {
    for (const south of steps) {
      if (Math.hypot(east, south) > lake.radius * 0.94) continue;
      const offsets = isles.map((isle) => [isle.x - lake.x - east, isle.z - lake.z - south]);
      if (offsets.some(([x, z], index) => Math.hypot(x, z) < isles[index].radius * 3.2)) continue;
      for (const theta of turns) {
        const [sin, cos] = [Math.sin(theta), Math.cos(theta)];
        const seen = isles
          .map((isle, index) => {
            const [x, z] = offsets[index];
            const ahead = -(x * sin + z * cos);
            const reach = Math.max(1, ahead) * wide;
            return { isle, ahead, at: (x * cos - z * sin) / reach, size: isle.radius / reach };
          })
          .filter(({ ahead, at, size }) => ahead > 0 && Math.abs(at) < 1 + size)
          .sort((a, b) => a.ahead - b.ahead);
        let [worth, near, clear] = [0, 0, 0];
        for (const [order, { isle, ahead, at, size }] of seen.entries()) {
          if (Math.abs(at) + size > 0.9) {
            // Half of one at the edge only gets in the way.
            if (size > 0.08) worth -= 0.3;
            continue;
          }
          const nearer = seen.slice(0, order);
          if (nearer.some((other) => Math.abs(other.at - at) < other.size + size)) continue;
          // From only in sight, to where its buildings can be told apart.
          const sharp = Math.min(1, Math.max(0, (isle.radius / ahead - 0.03) / 0.05));
          worth += sharp + 0.05;
          if (isle === home) worth += sharp * (0.3 - Math.abs(at) * 0.15);
          if (sharp <= 0.4) continue;
          near ||= ahead;
          clear = ahead;
        }
        if (worth <= most || clear === 0) continue;
        most = worth;
        // Of the farthest of them, so that the air is clear up to there.
        const high = near * HEIGHT;
        best = {
          x: lake.x + east - sin * clear,
          y: 0,
          z: lake.z + south - cos * clear,
          theta,
          phi: Math.atan2(clear, high),
          distance: Math.hypot(clear, high),
        };
      }
    }
  }
  return best;
}
