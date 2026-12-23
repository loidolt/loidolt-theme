/** What each kind of island is made of: its land, what stands on it, and where its paths go. */
import type { WorldTheme, WorldTint } from './types.js';
import type { Cover, LandShape } from './world-land.js';
import type { Joiner } from './world-join.js';
import type { Step, Waypoint } from './world-paths.js';
import type { PlaceKit } from './world-places.js';
import { airfield, campfire, cosmos, plywood, resort, toytown, worksite } from './world-scenery.js';

/** Where something wants to stand. */
export type Where = 'summit' | 'high' | 'low' | 'shore' | 'front';

export interface SiteWish {
  id: string;
  radius: number;
  where?: Where;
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
  stops: Waypoint[];
  /** How much further it goes to spare a climb. */
  steep?: number;
}

/** What is known before the land is shaped. */
export interface Plan {
  dock: Waypoint;
  site(id: string): Waypoint;
  /** In front of the doors, from the dock on. */
  doors: Waypoint[];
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
  path(id: string): Step[];
  groundAt(x: number, z: number): number;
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
  /** Something that goes on by itself for as long as someone is near. */
  move(step: (clock: number) => void): void;
}

export interface Theme {
  covers?: Record<Cover, string>;
  /** Width it needs besides that for its buildings. */
  room: number;
  land?: LandShape;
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

/** Someone's color in the world. Bright, because the light of the day takes some of it. */
export const TINTS: Record<WorldTint, string> = {
  teal: 'var(--loidolt-tint-teal, #17918c)',
  purple: 'var(--loidolt-tint-purple, #7d52c7)',
  blue: 'var(--loidolt-tint-blue, #2f74dd)',
  pink: 'var(--loidolt-tint-pink, #e25a9c)',
};

export const THEMES: Record<WorldTheme, Theme> = {
  village: { room: 0, sites: [], pines: 90 },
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
      rock: over('#6b5b8c', 24, mix('muted', 78, 'info')),
      grass: mix('series-3', 90, 'series-7'),
      top: '#f4f6fa',
    },
  },
  cosmos: {
    ...cosmos,
    covers: {
      sand: mix('panel-alt', 72, 'info'),
      rock: over('#33477a', 58, mix('info', 60, 'deep')),
      grass: over('#8fa6d8', 34, mix('series-3', 45, 'panel-alt')),
      top: over('#8fa6d8', 48, mix('panel-alt', 80, 'info')),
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
      sand: '#f3dfae',
      rock: mix('sequential-3', 62, 'panel-alt'),
      grass: '#8cb84a',
      top: '#a3c95c',
    },
  },
  campfire: {
    ...campfire,
    covers: {
      sand: mix('sequential-1', 70, 'sequential-2'),
      rock: mix('series-7', 30, 'muted'),
      grass: mix('series-3', 60, 'series-4'),
      top: mix('series-3', 74, 'sequential-2'),
    },
  },
};
