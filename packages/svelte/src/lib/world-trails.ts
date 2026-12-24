/** Trails as people would make them: one that leads inland from the dock, and the rest off it. */
import type { Stop, Waypoint } from './world-paths.js';
import type { Route, Scene } from './world-themes.js';

const nameOf = (index: number) => `trail-${index}`;

/**
 * A trail to each of the goals. The nearest comes first, and each of the others leaves what is
 * already there where that is easiest, so that no two run side by side and none ends nowhere.
 */
export function trailsTo(
  goals: Stop[],
  from: { dock: Stop } | { off: string[] },
  { width = 0.42, steep = 7 } = {}
): Route[] {
  const others = 'off' in from ? from.off : [];
  const [middle] = 'dock' in from ? [from.dock] : [{ x: 0, z: 0 }];
  const far = ({ x, z }: Waypoint) => Math.hypot(x - middle.x, z - middle.z);
  return [...goals]
    .sort((a, b) => far(a) - far(b))
    .map((goal, index) => {
      const off = [...others, ...Array.from({ length: index }, (_, at) => nameOf(at))];
      const stops = 'dock' in from && index === 0 ? [from.dock, goal] : [goal];
      return { id: nameOf(index), width, steep, stops, ...(off.length ? { off } : {}) };
    });
}

/** Lays all of them. */
export function paveTrails({ path, pave }: Scene, surface: any, width = 0.38, lift = 0.03) {
  for (let index = 0; path(nameOf(index)); index += 1) {
    pave(surface, path(nameOf(index)), { width, lift });
  }
}

const AROUND = Array.from({ length: 16 }, (_, at) => [
  Math.cos((at / 8) * Math.PI),
  Math.sin((at / 8) * Math.PI),
]);

/** Flights of stairs where a trail comes to the edge of a sheet, on the lower side of it. */
export function climbSheets({ path, groundAt, to }: Scene, surface: any, width = 0.42) {
  const [near, run, riser] = [0.04, 0.15, 0.13];
  const built: Waypoint[] = [];
  for (let trail = 0; path(nameOf(trail)); trail += 1) {
    const way = path(nameOf(trail));
    for (let index = 0; index + 1 < way.length; index += 1) {
      const [a, b] = [way[index], way[index + 1]];
      const long = Math.hypot(b.x - a.x, b.z - a.z);
      if (!long) continue;
      const [dx, dz] = [(b.x - a.x) / long, (b.z - a.z) / long];
      for (let gone = 0; gone < long; gone += near) {
        const [x, z] = [a.x + dx * gone, a.z + dz * gone];
        const [here, next] = [groundAt(x, z), groundAt(x + dx * near, z + dz * near)];
        const rise = Math.abs(next - here);
        // Where trails share an edge, or one runs along it, a single flight will do.
        if (rise < 0.2 || built.some((other) => Math.hypot(other.x - x, other.z - z) < 0.7)) {
          continue;
        }
        built.push({ x, z });
        // Straight up the edge, also where the trail comes to it at a slant.
        const [upX, upZ] = AROUND.reduce(
          ([sumX, sumZ], [aside, along]) => {
            const high = groundAt(x + aside * 0.4, z + along * 0.4);
            return [sumX + aside * high, sumZ + along * high];
          },
          [0, 0]
        );
        const flight = to.at(x, Math.min(here, next), z, Math.atan2(-upZ, upX));
        const count = Math.max(1, Math.round(rise / riser) - 1);
        for (let step = 0; step < count; step += 1) {
          const high = (rise * (count - step)) / (count + 1);
          flight.box(surface, [run, high, width], -(step + 0.4) * run, 0);
        }
      }
    }
  }
}
