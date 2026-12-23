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
