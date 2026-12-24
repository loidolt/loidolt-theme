/** What each kind of island is made of: its land, what stands on it, and where its paths go. */
import type { WorldTheme, WorldTint } from './types.js';
import type { Cover, LandShape } from './world-land.js';
import type { Finish } from './world-finish.js';
import type { Joiner } from './world-join.js';
import type { Step, Stop, Waypoint } from './world-paths.js';
import type { PlaceKit } from './world-places.js';
import { paveTrails, trailsTo } from './world-trails.js';
import type { Seat } from './world-relief.js';
import { homestead } from './world-homestead.js';
import { airfield, cosmos, plywood, resort, toytown, worksite } from './world-scenery.js';
import { campfire } from './world-songbook.js';

export interface SiteWish {
  id: string;
  radius: number;
  /** Where it stands in the drawing of the land in `world-relief.ts`. */
  at: Seat;
  /** Exactly there, however steep it is. */
  firm?: boolean;
  /** Depth of a hollow. */
  bowl?: number;
}

/** A spot on the ground, in the island's own coordinates. */
export interface Standing extends Waypoint {
  y: number;
  radius: number;
  /** Which way it looks: 0 is along z. */
  turn: number;
}

export interface Route {
  id: string;
  width: number;
  stops: Stop[];
  /** How much further it goes to spare a climb. */
  steep?: number;
  /** The routes before it that it branches off, wherever that is easiest. */
  off?: string[];
}

/** What is known before the land is shaped. */
export interface Plan {
  dock: Stop;
  site(id: string): Stop;
  /** A point in the drawing of the land. */
  at(seat: Seat): Stop;
  /** Where someone who comes to a site stops: before the things on it, or that far into it. */
  front(id: string, share?: number): Stop;
  /** In front of the doors, from the dock on. */
  doors: Stop[];
  /** Points around the island, with its middle on the right. */
  round(share: number, points: number): Waypoint[];
}

/** An island whose land and buildings are there, to be filled in. */
export interface Scene {
  kit: PlaceKit;
  group: any;
  random: () => number;
  /** How far the land goes from the middle. */
  radius: number;
  /** Shapes that cast a shadow, and small ones that don't need to. */
  to: Joiner;
  small: Joiner;
  dock: Waypoint;
  site(id: string): Standing;
  places: Standing[];
  /** Laid by `routes`; there is none for a name that isn't among them. */
  path(id: string): Step[];
  groundAt(x: number, z: number): number;
  /** A point in the drawing of the land. */
  at(seat: Seat): Waypoint;
  /** Open ground for small things, at least `gap` from everything else. */
  scatter(count: number, gap: number, fits?: (x: number, z: number, y: number) => boolean): any[];
  /** Lays a strip along a path. */
  pave(
    surface: any,
    path: Waypoint[],
    /** With `bed`, it lies on a wider strip of that width. */
    strip: { width: number; bed?: number; lift?: number; side?: number; dash?: [number, number] }
  ): void;
  /** Lays a round patch on the ground. */
  cover(surface: any, middle: Waypoint, radius: number): void;
  /**
   * Puts one of the island's own models there, and gives it back: it stands on the ground, `turn`
   * the way a joiner turns. Null when the island has none of that name.
   */
  put(name: string, x: number, y: number, z: number, turn?: number, scale?: number): any;
  /** Something that goes on by itself for as long as someone is near. */
  move(step: (clock: number) => void): void;
}

export interface Theme {
  covers?: Record<Cover, string>;
  /** Width it needs besides that for its buildings. */
  room: number;
  land?: LandShape;
  /** What everything on it is made of, if it isn't painted like the others. */
  finish?: Finish;
  /** What its land is made of, if that is something else again. */
  ground?: Finish;
  /** Cut from sheets instead of grown. */
  sheets?: boolean;
  sites: SiteWish[];
  /** How many pines grow there. */
  pines: number;
  routes?(plan: Plan): Route[];
  furnish?(scene: Scene): void;
}

const mix = (one: string, share: number, other: string) =>
  `color-mix(in srgb, var(--loidolt-color-${one}) ${share}%, var(--loidolt-color-${other}))`;
/** Someone's color, a little into the ground they stand on. */
const over = (color: string, share: number, css: string) =>
  `color-mix(in srgb, ${color} ${share}%, ${css})`;

/** Someone's color in the world, as nature has it: lichen, heather, slate and clay. */
export const TINTS: Record<WorldTint, string> = {
  teal: '#4a857b',
  purple: '#7c6493',
  blue: '#4d7597',
  pink: '#bd747b',
};

export const THEMES: Record<WorldTheme, Theme> = {
  village: {
    room: 0,
    sites: [],
    pines: 90,
    routes: ({ dock, doors }) => trailsTo(doors, { dock }),
    furnish: (scene) => paveTrails(scene, scene.kit.paint('trail')),
  },
  homestead,
  airfield: {
    ...airfield,
    covers: {
      sand: mix('sequential-1', 55, 'panel-alt'),
      rock: mix('info', 30, 'muted'),
      grass: mix('series-3', 72, 'sequential-2'),
      top: mix('series-3', 88, 'deep'),
    },
  },
  resort: {
    ...resort,
    covers: {
      sand: mix('panel-alt', 60, 'sequential-2'),
      rock: over('#75697f', 24, mix('muted', 78, 'info')),
      grass: mix('series-3', 90, 'series-7'),
      top: '#f1f0ea',
    },
  },
  cosmos: {
    ...cosmos,
    covers: {
      sand: mix('panel-alt', 72, 'info'),
      rock: over('#4b5663', 58, mix('info', 60, 'deep')),
      grass: over('#8d99a0', 34, mix('series-3', 45, 'panel-alt')),
      top: over('#8d99a0', 48, mix('panel-alt', 80, 'info')),
    },
  },
  worksite: {
    ...worksite,
    covers: {
      sand: mix('sequential-1', 78, 'panel-alt'),
      rock: mix('sequential-5', 38, 'muted'),
      grass: mix('sequential-2', 62, 'series-3'),
      top: mix('sequential-2', 80, 'panel-alt'),
    },
  },
  plywood: { ...plywood },
  toytown: {
    ...toytown,
    covers: {
      sand: '#dbc79d',
      rock: mix('sequential-3', 62, 'panel-alt'),
      grass: '#8b9658',
      top: '#9ea568',
    },
  },
  campfire: {
    ...campfire,
    covers: {
      // All of it is paper.
      sand: '#f1e8d5',
      rock: '#eadfc6',
      grass: '#f1e8d5',
      top: '#f1e8d5',
    },
  },
};
