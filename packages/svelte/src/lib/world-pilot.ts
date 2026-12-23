import type { WorldVehicle } from './types.js';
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
}

/** A rock the boat has to go round. */
export interface Rock {
  x: number;
  z: number;
  radius: number;
  /** How high it stands, for whoever flies over it. */
  top?: number;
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
  /** Nose or bow up, in radians. */
  pitch?: number;
  /** Right side down, in radians. */
  roll?: number;
  /** 0 to 1. */
  throttle?: number;
  /** How hard it has just come down on the water, 0 to 1. */
  slam?: number;
}

export interface Helm {
  /** −1 is left, 1 is right. */
  turn: number;
  /** Forward and back in the boat, up and down in the plane. */
  push: number;
  /** Flies the plane by its own controls, where `push` is the yoke: forward is nose down. */
  real?: boolean;
  /** Only in `real`, 0 to 1. */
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
  step(seconds: number, helm: Helm): string | null;
  goTo(destination: Destination | null): void;
  /** Ties up at an island, facing the open water. */
  moor(harbour: string): void;
  place(craft: Partial<Craft>): void;
  /** The island whose dock is close enough to call at. */
  near(): string | null;
  /** What the instruments show, in the plane. */
  reading?(): PlaneReading;
}

export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/** Signed way round from one direction to another, −π to π. */
export const angleTo = (to: number, from: number) => {
  const turn = (to - from) % (2 * Math.PI);
  return turn > Math.PI ? turn - 2 * Math.PI : turn < -Math.PI ? turn + 2 * Math.PI : turn;
};

/** Distance from a point to the line between two others. */
function passes(cx: number, cz: number, ax: number, az: number, bx: number, bz: number) {
  const [dx, dz] = [bx - ax, bz - az];
  const along = clamp(((cx - ax) * dx + (cz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(ax + dx * along - cx, az + dz * along - cz);
}

/** Steers one boat or plane: by hand, or by itself to wherever someone pointed. */
export function createPilot(
  kind: WorldVehicle,
  harbours: Harbour[],
  sea: { x: number; z: number; radius: number },
  /** Rocks that stand in the water. */
  rocks: Rock[] = [],
  /** The wind at a point and a height above the water, in metres per second. */
  air?: Air
): Pilot {
  if (kind === 'plane') return createPlanePilot(harbours, sea, rocks, air);
  const craft: Craft = { x: 0, y: 0, z: 0, heading: 0, speed: 0, lean: 0 };
  let destination: Destination | null = null;
  /** On the last straight stretch to a dock. */
  let final = false;
  /** How fast it is coming round. A boat takes a moment to start turning, and to stop. */
  let swing = 0;

  const find = (id: string | undefined) => harbours.find((harbour) => harbour.id === id);

  /** Where to head for next on the way to the destination. */
  function waypoint(target: Destination): { x: number; z: number } {
    const harbour = find(target.harbour);
    if (final && harbour) return harbour.berths[kind];
    let { x, z } = target;
    if (harbour) {
      const berth = harbour.berths[kind];
      const run = 6;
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
    // Round the islands that are in the way.
    for (const each of [...harbours, ...rocks]) {
      const clear = each.radius + 1;
      const from = Math.atan2(craft.z - each.z, craft.x - each.x);
      const inside = Math.hypot(craft.x - each.x, craft.z - each.z) < clear;
      if (!inside && passes(each.x, each.z, craft.x, craft.z, x, z) >= clear) continue;
      if (inside && Math.hypot(x - each.x, z - each.z) < clear) continue;
      const way = Math.sign(angleTo(Math.atan2(z - each.z, x - each.x), from)) || 1;
      const next = from + way * (inside ? 0.15 : 0.55);
      return {
        x: each.x + Math.cos(next) * (clear + 2.5),
        z: each.z + Math.sin(next) * (clear + 2.5),
      };
    }
    return { x, z };
  }

  function step(seconds: number, helm: Helm): string | null {
    let { turn, push } = helm;
    if (turn || push) {
      destination = null;
      final = false;
    }
    let agility = 1.05;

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
      const wanted = final ? Math.min(5, left * 0.8 + 0.7) : Math.abs(off) > 1 ? 2.5 : 7.5;
      push = clamp(wanted - craft.speed, -1, 1);
    }

    // The sea has an edge, where the helm brings itself round.
    const [outX, outZ] = [craft.x - sea.x, craft.z - sea.z];
    if (!final && Math.hypot(outX, outZ) > sea.radius) {
      const home = angleTo(Math.atan2(-outZ, -outX), craft.heading);
      if (Math.abs(home) > 0.6) turn = clamp(home * 2, -1, 1);
    }

    // Slow to get going and slow to stop: there is weight in it.
    craft.speed += (push * (push > 0 ? 5.2 : 3.4) - craft.speed * 0.6) * seconds;
    const grip = clamp(Math.abs(craft.speed) / 3.5, final ? 1 : 0.2, 1);
    const wanted = turn * agility * grip * Math.sign(craft.speed || 1);
    swing += (wanted - swing) * (1 - Math.exp(-(destination ? 9 : 2.6) * seconds));
    craft.heading += swing * seconds;
    craft.lean += (turn - craft.lean) * (1 - Math.exp(-5 * seconds));

    const { x, z } = craft;
    craft.x += Math.cos(craft.heading) * craft.speed * seconds;
    craft.z += Math.sin(craft.heading) * craft.speed * seconds;
    if (!final && (ground(0) > 0 || ground(1.3 * Math.sign(craft.speed)) > 0)) {
      craft.x = x;
      craft.z = z;
      craft.speed *= -0.35;
    }
    for (const rock of rocks) {
      const [offX, offZ] = [craft.x - rock.x, craft.z - rock.z];
      const away = Math.hypot(offX, offZ) || 1;
      if (away >= rock.radius) continue;
      // Slides off along its side.
      craft.x = rock.x + (offX / away) * rock.radius;
      craft.z = rock.z + (offZ / away) * rock.radius;
      craft.speed *= 1 - 1.5 * seconds;
    }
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
      swing = 0;
      const harbour = find(id);
      if (!harbour) return;
      const { x, z } = harbour.berths[kind];
      Object.assign(craft, { x, y: 0, z, heading: harbour.angle, speed: 0, lean: 0 });
      destination = null;
      final = false;
    },
    place(next) {
      Object.assign(craft, next);
    },
    near() {
      let [closest, least]: [string | null, number] = [null, 7];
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
