import type { WorldVehicle } from './types.js';
import type { Waters } from './world-lake.js';
import { createBoatPilot } from './world-boat.js';
import { createPlanePilot, type Air } from './world-plane.js';

/** An island as someone at the helm meets it. */
export interface Harbour {
  id: string;
  x: number;
  z: number;
  /** A circle around the island that is clear of land. */
  radius: number;
  /** Direction of the dock from the middle of the island. */
  angle: number;
  berths: Record<WorldVehicle, { x: number; z: number }>;
  /** Layers of land under a point of the world. */
  levelAt: (x: number, z: number) => number;
  /** Height of one layer. */
  step: number;
  /** The jetty, from the shore to its end, which the boat cannot go through. */
  jetty?: [{ x: number; z: number }, { x: number; z: number }];
}

/** A rock the boat has to go round. */
export interface Rock {
  x: number;
  z: number;
  radius: number;
  /** It gives way, like a buoy: the boat brushes past it and need not steer round it. */
  soft?: boolean;
  /** How high it stands, for whoever flies over it. */
  top?: number;
}

/** How the sails of the boat stand. Angles are in radians, positive to starboard. */
export interface Rig {
  /** How far the sails are up, 0 to 1. */
  hoist: number;
  boom: number;
  jib: number;
  /** How round the wind blows them, and how much they flap, 0 to 1. */
  fill: number;
  flutter: number;
  /** How much of them is tied away in a strong wind, 0 to 1. */
  reef: number;
}

export interface Craft {
  x: number;
  y: number;
  z: number;
  /** Direction of travel; 0 is along x, a quarter turn along z. */
  heading: number;
  speed: number;
  /** How hard it is turning, −1 to 1, for leaning into it. */
  lean: number;
  /** The boat's speed sideways, to starboard: it slides a little in a turn and in the wind. */
  drift?: number;
  /** What the engine is doing, −1 to 1. It follows the helm with a delay. */
  throttle?: number;
  /** The boat's height on the water. */
  heave?: number;
  /** Nose or bow up, in radians. */
  pitch?: number;
  /** Right side down, in radians. */
  roll?: number;
  /** How hard it has just come down on the water: the boat in units a second, the plane 0 to 1. */
  slam?: number;
  /** Where the moving parts of the plane are, to draw them. */
  surfaces?: Surfaces;
  /** The sails of the boat. */
  rig?: Rig;
  /** It is tied up, or left lying somewhere. */
  moored?: boolean;
}

/** −1 to 1, and 0 to 1 for the flaps. */
export interface Surfaces {
  /** Rolls right: the right one is up and the left one down. */
  aileron: number;
  /** Nose up: the trailing edge is up. */
  elevator: number;
  /** Nose right: the trailing edge is to the right. */
  rudder: number;
  flaps: number;
}

export interface Helm {
  /** −1 is left, 1 is right. */
  turn: number;
  /**
   * Forward and back in the boat, and on the yoke of the plane: forward, 1, lowers the nose, and
   * back, −1, raises it. Under sail, back lets the sails out to
   * slow down, and forward takes them in again.
   */
  push: number;
  /** Takes the boat's sails down and goes by its engine. */
  motor?: boolean;
  /** Trims the boat's sails by hand, 0 all the way in to 1 all the way out. */
  sheet?: number;
  /** Flies the plane by its own controls, without help. */
  real?: boolean;
  /** Moves the power lever of the plane, −1 to 1. It stays where it is let go. */
  power?: number;
  /** Puts the power lever of the plane somewhere, 0 to 1, while someone holds it. */
  throttle?: number;
  /** Only in `real`, −1 to 1. Without one, turns stay coordinated by themselves. */
  rudder?: number;
  /** Only in `real`, 0 to 1. */
  flaps?: number;
}

/** What the instruments of the plane show. */
export interface PlaneReading {
  /** Miles per hour, as on a 195 of its time. */
  airspeed: number;
  /** Feet over the water. */
  altitude: number;
  /** Feet per minute. */
  climb: number;
  /** Degrees; 0 is away from the viewer, 90 to the right. */
  heading: number;
  /** Degrees, positive with the nose up. */
  pitch: number;
  /** Degrees, positive with the right wing down. */
  roll: number;
  /** 0 to 1. */
  throttle: number;
  /** 0 to 1. */
  flaps: number;
  /** The ball, −1 to 1. */
  slip: number;
  /** The wing is about to let go. */
  stall: boolean;
  afloat: boolean;
  /** It has just crashed, and is back at a dock. */
  mishap: boolean;
  /** It is at the edge of the lake, and brings itself round whatever is asked for. */
  homing: boolean;
}

/** What someone who sails the boat wants to know. */
export interface BoatReading {
  /** Ahead, in world units a second. */
  speed: number;
  /** The helm asked for the engine. Near a dock it runs without being asked. */
  motor: boolean;
  /** How far the sails are up, 0 to 1. */
  hoist: number;
  /**
   * The wind as felt on board: where it comes from, in radians from the bow and positive to
   * starboard, and its metres a second. None while the sails are down.
   */
  wind: { angle: number; speed: number } | null;
  /** It lies head to wind and has stopped: it has to turn away to sail on. */
  caught: boolean;
}

export interface Destination {
  x: number;
  z: number;
  /** Docks at this island on arrival. */
  harbour?: string;
}

export interface Pilot {
  readonly craft: Craft;
  readonly destination: Destination | null;
  /** Moves on, and gives the island it has just docked at. */
  step(seconds: number, helm: Helm, wind?: { x: number; z: number }): string | null;
  /**
   * Bobs on the water, and lets it be turned round at a dock. Goes on when nobody is at the helm.
   * `still` leaves out all rocking. With the wind, it trims its sails when nobody does.
   */
  ride?(seconds: number, still?: boolean, wind?: { x: number; z: number }): void;
  goTo(destination: Destination | null): void;
  /** Ties up at an island, facing the open water: at once, or gently when it is there already. */
  moor(harbour: string, gently?: boolean): void;
  place(craft: Partial<Craft>): void;
  /** Stays where it is until someone touches the helm. */
  rest?(): void;
  /** The island whose dock is close enough to call at. */
  near(): string | null;
  /** What the instruments show, in the plane. */
  reading?(): PlaneReading;
  /** What there is to know at the helm of the boat. */
  log?(): BoatReading;
}

export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/** Signed way round from one direction to another, −π to π. */
export const angleTo = (to: number, from: number) => {
  const turn = (to - from) % (2 * Math.PI);
  return turn > Math.PI ? turn - 2 * Math.PI : turn < -Math.PI ? turn + 2 * Math.PI : turn;
};

/** Distance from a point to the line between two others. */
export function passes(cx: number, cz: number, ax: number, az: number, bx: number, bz: number) {
  const [dx, dz] = [bx - ax, bz - az];
  const along = clamp(((cx - ax) * dx + (cz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(ax + dx * along - cx, az + dz * along - cz);
}

/** Steers one boat or plane: by hand, or by itself to wherever someone pointed. */
export function createPilot(
  kind: WorldVehicle,
  harbours: Harbour[],
  sea: Waters,
  /** Rocks that stand in the water. */
  rocks: Rock[] = [],
  world: {
    /** Height of the water, for the boat to ride on. */
    water?: (x: number, z: number) => number;
    /** The wind at a point and a height above the water, in metres per second. */
    air?: Air;
  } = {}
): Pilot {
  return kind === 'boat'
    ? createBoatPilot(harbours, sea, rocks, world.water)
    : createPlanePilot(harbours, sea, rocks, world.air);
}

export const groundAt = (lands: Pick<Harbour, 'levelAt' | 'step'>[], x: number, z: number) =>
  Math.max(0, ...lands.map(({ levelAt, step }) => levelAt(x, z) * step));
