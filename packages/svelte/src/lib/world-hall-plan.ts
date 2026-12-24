import type { WorldArea, WorldItem } from './types.js';
import { ITEM_SIZE, scaleFor } from './world-places.js';

/*
 * A place with areas is a long hall. Everything in it stands in bays of two columns and three rows
 * along one wall, so that a phone shows one bay and a wide screen several.
 */

export const COLUMNS = 2;
/** Where each row stands, from the highest down, as people read. */
export const ROWS = [2.5, 1.55, 0.6];
/** How wide the room for one thing is. */
export const CELL = 1.06;
export const BAY = COLUMNS * CELL + 0.14;
/** Wall between two areas. */
const BETWEEN = 0.7;
/** From the door to the first area. */
export const ENTRANCE = 3;
export const HEIGHT = 3.75;
/** How far from the wall things stand. */
export const OUT = 0.42;
/** The tallest that fits between two rows. */
const TALLEST = 0.7;

export interface HallSpot {
  /** Of the item in the place. */
  index: number;
  area: number;
  bay: number;
  x: number;
  y: number;
  scale: number;
}
export interface HallBay {
  area: number;
  x: number;
  /** Which of its rows and columns hold something, row by row. */
  filled: boolean[];
}
export interface HallArea extends WorldArea {
  count: number;
  /** Its walls: from where to where. */
  from: number;
  to: number;
}
export interface HallPlan {
  /** In the order in which people come past. */
  spots: HallSpot[];
  bays: HallBay[];
  areas: HallArea[];
  /** The door is at the other end, at -`ENTRANCE`. */
  end: number;
}

/** Puts everything in its area, with the largest things of each bay at the bottom. */
export function planHall(
  items: Array<Pick<WorldItem, 'area' | 'size'>>,
  areas: WorldArea[]
): HallPlan {
  const plan: HallPlan = { spots: [], bays: [], areas: [], end: 0 };
  const known = new Set(areas.map(({ id }) => id));
  const perBay = COLUMNS * ROWS.length;
  let x = 0;
  for (const [order, area] of areas.entries()) {
    const inside = items.flatMap((item, index) => {
      const at = item.area && known.has(item.area) ? item.area === area.id : order === 0;
      return at ? [index] : [];
    });
    if (inside.length === 0) continue;
    const from = x;
    for (let first = 0; first < inside.length; first += perBay) {
      const size = (index: number) => items[index].size ?? 0;
      const bay = inside.slice(first, first + perBay).sort((a, b) => size(a) - size(b) || a - b);
      const middle = x + BAY / 2;
      const filled = ROWS.flatMap(() => Array.from({ length: COLUMNS }, () => false));
      // A bay that isn't full has its gaps at the top.
      const skipped = perBay - bay.length;
      for (const [at, index] of bay.entries()) {
        const cell = at + skipped;
        filled[cell] = true;
        plan.spots.push({
          index,
          area: plan.areas.length,
          bay: plan.bays.length,
          x: middle + ((cell % COLUMNS) - (COLUMNS - 1) / 2) * CELL,
          y: ROWS[Math.floor(cell / COLUMNS)],
          scale: Math.min(TALLEST / ITEM_SIZE, 1.2 * scaleFor(items[index].size)),
        });
      }
      plan.bays.push({ area: plan.areas.length, x: middle, filled });
      x += BAY;
    }
    plan.areas.push({ ...area, count: inside.length, from, to: x });
    x += BETWEEN;
  }
  plan.end = Math.max(0, x - BETWEEN);
  return plan;
}

/** The area someone stands in at `x`. Between two of them, it is the closer one. */
export function areaAt({ areas }: Pick<HallPlan, 'areas'>, x: number): number {
  const away = ({ from, to }: HallArea) => Math.max(from - x, x - to, 0);
  return areas.reduce((best, area, index) => (away(area) < away(areas[best]) ? index : best), 0);
}

/** What stands behind a point on the front of the shelves. */
export function spotAt({ spots }: Pick<HallPlan, 'spots'>, x: number, y: number): number {
  return spots.findIndex(
    (spot) => Math.abs(x - spot.x) < CELL / 2 && y > spot.y - 0.2 && y < spot.y + 0.75
  );
}

/** The space that is left of the picture, in pixels. */
interface Room {
  width: number;
  height: number;
}

/**
 * How much of the hall one pixel shows, so that all rows and at least one bay fit. Wide screens
 * don't come closer than that, and see more bays.
 */
export const fitHall = ({ width, height }: Room) =>
  Math.max((HEIGHT - 0.35) / Math.max(1, height), (BAY + 0.1) / Math.max(1, width));
/** The same for one thing of this height. */
export const fitThing = ({ width, height }: Room, tall: number) =>
  Math.max((tall * 1.9) / Math.max(1, height), (tall * 1.7) / Math.max(1, width));
