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

/**
 * Where to look from at first: low over the water and close enough to the nearest few islands to see
 * what is on them, with others behind. `wide` is how far the picture reaches to one side, for each
 * unit it reaches ahead. The first island is home, which belongs in it.
 */
export function openingView(
  isles: Isle[],
  { wide, phi, theta: front }: { wide: number; phi: number; theta: number },
  lake: Isle
): View {
  const ground = Math.sin(phi);
  let best: { view: View; worth: number } | null = null;
  const home = isles[0];
  for (const [index, focus] of isles.entries()) {
    for (let turn = 0; turn < 48; turn++) {
      const theta = front + (turn / 48) * Math.PI * 2;
      const [sin, cos] = [Math.sin(theta), Math.cos(theta)];
      for (const share of [0.28, 0.36, 0.46]) {
        // So far away that this one takes that share of the picture.
        const away = focus.radius / wide / share;
        for (const aside of [-0.6, -0.35, 0, 0.35, 0.6]) {
          const across = aside * away * wide;
          const x = focus.x - across * cos;
          const z = focus.z + across * sin;
          const eye = { x: x + sin * away, z: z + cos * away };
          if (Math.hypot(eye.x - lake.x, eye.z - lake.z) > lake.radius * 0.94) continue;
          if (isles.some((isle) => Math.hypot(isle.x - eye.x, isle.z - eye.z) < isle.radius * 2)) {
            continue;
          }
          const seen = isles
            .map((isle) => {
              const [offX, offZ] = [isle.x - eye.x, isle.z - eye.z];
              const ahead = -(offX * sin + offZ * cos);
              const reach = Math.max(1, ahead) * wide;
              const at = (offX * cos - offZ * sin) / reach;
              return { isle, ahead, at, size: isle.radius / reach };
            })
            .filter(({ ahead, at, size }) => ahead > 0 && Math.abs(at) < 1 + size)
            .sort((a, b) => a.ahead - b.ahead);
          let worth = index === 0 ? 0.12 : 0;
          for (const [order, { isle, at, size }] of seen.entries()) {
            const cut = Math.abs(at) + size * 0.9 > 1;
            const behind = seen
              .slice(0, order)
              .some((other) => Math.abs(other.at - at) < (other.size + size) * 1.05);
            const value = Math.min(size, 0.4) * (order < 3 ? 1 : 0.6) + 0.05;
            worth += cut ? -0.12 : behind ? 0 : value + (isle === home ? 0.1 : 0);
          }
          // Of two that show as much, the one closer to the usual front.
          worth += cos * Math.cos(front) * 0.01;
          if (!best || worth > best.worth) {
            best = { worth, view: { x, y: 0, z, theta, phi, distance: away / ground } };
          }
        }
      }
    }
  }
  return best?.view ?? { ...home, y: 0, theta: front, phi, distance: home.radius / wide / 0.4 };
}
