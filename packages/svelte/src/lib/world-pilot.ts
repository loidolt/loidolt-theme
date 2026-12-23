import type { WorldVehicle } from './types.js';
import { createBoatPilot } from './world-boat.js';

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
  /** How the boat lies on the water: its height, bow up, and over to starboard. */
  heave?: number;
  pitch?: number;
  roll?: number;
  /** How hard its bow has just come down on the water, in units a second. */
  slam?: number;
}

export interface Helm {
  /** −1 is left, 1 is right. */
  turn: number;
  /** Forward and back in the boat, up and down in the plane. */
  push: number;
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
   * `still` leaves out all rocking.
   */
  ride?(seconds: number, still?: boolean): void;
  goTo(destination: Destination | null): void;
  /** Ties up at an island, facing the open water: at once, or gently when it is there already. */
  moor(harbour: string, gently?: boolean): void;
  place(craft: Partial<Craft>): void;
  /** The island whose dock is close enough to call at. */
  near(): string | null;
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

const CRUISE_HEIGHT = 7;
const HIGHEST = 16;

/** Steers one boat or plane: by hand, or by itself to wherever someone pointed. */
export function createPilot(
  kind: WorldVehicle,
  harbours: Harbour[],
  sea: { x: number; z: number; radius: number },
  /** Rocks that stand in the water. */
  rocks: Rock[] = [],
  /** Height of the water, for the boat to ride on. */
  water?: (x: number, z: number) => number
): Pilot {
  if (kind === 'boat') return createBoatPilot(harbours, sea, rocks, water);
  const craft: Craft = { x: 0, y: 0, z: 0, heading: 0, speed: 0, lean: 0 };
  let destination: Destination | null = null;
  /** On the last straight stretch to a dock. */
  let final = false;
  let cruise = CRUISE_HEIGHT;

  const find = (id: string | undefined) => harbours.find((harbour) => harbour.id === id);

  /** Where to head for next on the way to the destination. */
  function waypoint(target: Destination): { x: number; z: number } {
    const harbour = find(target.harbour);
    if (final && harbour) return harbour.berths[kind];
    let { x, z } = target;
    if (harbour) {
      const berth = harbour.berths[kind];
      const run = 15;
      x = berth.x + Math.cos(harbour.angle) * run;
      z = berth.z + Math.sin(harbour.angle) * run;
      const off = Math.atan2(craft.z - berth.z, craft.x - berth.x);
      const inFront = Math.abs(angleTo(off, harbour.angle)) < 0.7;
      const distance = Math.hypot(craft.x - berth.x, craft.z - berth.z);
      if (Math.hypot(craft.x - x, craft.z - z) < 3.5 || (inFront && distance < run + 2)) {
        final = true;
        return berth;
      }
    }
    return { x, z };
  }

  function step(seconds: number, helm: Helm): string | null {
    const { push } = helm;
    let { turn } = helm;
    if (turn || push) {
      destination = null;
      final = false;
    }
    let pace = 9;
    let height = cruise;
    let agility = 1;

    if (destination) {
      const target = waypoint(destination);
      const left = Math.hypot(target.x - craft.x, target.z - craft.z);
      if (final && left < 0.7) {
        const { harbour } = destination;
        destination = null;
        final = false;
        craft.speed = 0;
        craft.y = 0;
        return harbour ?? null;
      }
      if (!destination.harbour && left < 1.8) destination = null;
      const off = angleTo(Math.atan2(target.z - craft.z, target.x - craft.x), craft.heading);
      turn = clamp(off * 2.5, -1, 1);
      agility = final ? 4 : 2;
      pace = final ? clamp(left * 0.9, 2.5, 8) : left < 14 ? 6 : 9;
      if (final) height = Math.max(0, (left - 4) * 0.45);
    }

    // The sea has an edge, where the helm brings itself round.
    const [outX, outZ] = [craft.x - sea.x, craft.z - sea.z];
    if (!final && Math.hypot(outX, outZ) > sea.radius) {
      const home = angleTo(Math.atan2(-outZ, -outX), craft.heading);
      if (Math.abs(home) > 0.6) turn = clamp(home * 2, -1, 1);
    }

    craft.speed += (pace - craft.speed) * (1 - Math.exp(-1.2 * seconds));
    if (!final) {
      cruise = clamp(cruise + push * 6 * seconds, 2.5, HIGHEST);
      // Never into a hill: looks a little ahead of the nose.
      const land = Math.max(0, ...[0, 2, 4, 6].map((ahead) => ground(ahead)));
      height = craft.speed < 4 ? 0 : Math.max(cruise, land + (land > 0 ? 3.4 : 0));
    }
    craft.y += (height - craft.y) * (1 - Math.exp(-(final ? 3 : 1.4) * seconds));
    craft.heading += turn * agility * seconds * Math.min(1, craft.speed / 4);
    craft.lean += (turn - craft.lean) * (1 - Math.exp(-5 * seconds));

    craft.x += Math.cos(craft.heading) * craft.speed * seconds;
    craft.z += Math.sin(craft.heading) * craft.speed * seconds;
    return null;
  }

  /** Height of the land some way ahead. */
  function ground(ahead: number) {
    const x = craft.x + Math.cos(craft.heading) * ahead;
    const z = craft.z + Math.sin(craft.heading) * ahead;
    return groundAt(harbours, x, z);
  }

  return {
    craft,
    get destination() {
      return destination;
    },
    step,
    goTo(next) {
      destination = next;
      final = false;
    },
    moor(id) {
      const harbour = find(id);
      if (!harbour) return;
      const { x, z } = harbour.berths[kind];
      Object.assign(craft, { x, y: 0, z, heading: harbour.angle, speed: 0, lean: 0 });
      cruise = CRUISE_HEIGHT;
      destination = null;
      final = false;
    },
    place(next) {
      Object.assign(craft, next);
    },
    near() {
      let [closest, least]: [string | null, number] = [null, 13];
      for (const { id, berths } of harbours) {
        const distance = Math.hypot(craft.x - berths[kind].x, craft.z - berths[kind].z);
        if (distance < least) [closest, least] = [id, distance];
      }
      return closest;
    },
  };
}

export const groundAt = (harbours: Harbour[], x: number, z: number) =>
  Math.max(0, ...harbours.map(({ levelAt, step }) => levelAt(x, z) * step));
