import type { WorldVehicle } from './types.js';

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
  /** How the wind leans on it: to its right or left, and up or down on a gust, −1 to 1. */
  heel: number;
  lift: number;
}

/** Moving air, in metres per second along x and z. */
export interface Air {
  x: number;
  z: number;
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
  step(seconds: number, helm: Helm, air?: Air): string | null;
  goTo(destination: Destination | null): void;
  /** Ties up at an island, facing the open water. */
  moor(harbour: string): void;
  place(craft: Partial<Craft>): void;
  /** The island whose dock is close enough to call at. */
  near(): string | null;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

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

const CRUISE_HEIGHT = 7;
const HIGHEST = 16;

const STILL: Air = { x: 0, z: 0 };
/**
 * How far the wind carries each of them, in units a second, however hard it blows, and the wind at
 * which it is half of that. Always far less than their own speed: this is how people get around.
 */
const DRIFT: Record<WorldVehicle, { most: number; half: number }> = {
  boat: { most: 1.5, half: 14 },
  plane: { most: 3, half: 16 },
};

/** Steers one boat or plane: by hand, or by itself to wherever someone pointed. */
export function createPilot(
  kind: WorldVehicle,
  harbours: Harbour[],
  sea: { x: number; z: number; radius: number },
  /** Rocks that stand in the water. */
  rocks: Rock[] = []
): Pilot {
  const flying = kind === 'plane';
  const craft: Craft = { x: 0, y: 0, z: 0, heading: 0, speed: 0, lean: 0, heel: 0, lift: 0 };
  let destination: Destination | null = null;
  /** On the last straight stretch to a dock. */
  let final = false;
  let cruise = CRUISE_HEIGHT;
  /** How fast it is coming round. A boat takes a moment to start turning, and to stop. */
  let swing = 0;
  /** Tied up, until someone takes it out. */
  let moored = false;
  /** The wind as it feels it, a little behind the gusts, because it has weight. */
  const felt = { x: 0, z: 0 };
  /** Where the wind is carrying it. */
  const drift = { x: 0, z: 0 };

  const find = (id: string | undefined) => harbours.find((harbour) => harbour.id === id);

  /** Where to head for next on the way to the destination. */
  function waypoint(target: Destination): { x: number; z: number } {
    const harbour = find(target.harbour);
    if (final && harbour) return harbour.berths[kind];
    let { x, z } = target;
    if (harbour) {
      const berth = harbour.berths[kind];
      const run = flying ? 15 : 6;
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
    if (flying) return { x, z };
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

  const landAt = (x: number, z: number) => groundAt(harbours, x, z);

  /** Lets the wind lean on it, and works out where that carries it. */
  function blow(seconds: number, air: Air) {
    const before = Math.hypot(felt.x, felt.z);
    const share = 1 - Math.exp(-seconds / (flying ? 0.7 : 1.1));
    felt.x += (air.x - felt.x) * share;
    felt.z += (air.z - felt.z) * share;
    const strength = Math.hypot(felt.x, felt.z);
    const { most, half } = DRIFT[kind];
    // In shelter near a dock and on the water, and never when tied up.
    const free = moored || final ? 0 : flying ? Math.min(1, craft.y / 3) : 1;
    let amount = (most / (strength + half)) * free;
    const [outX, outZ] = [craft.x - sea.x, craft.z - sea.z];
    const out = Math.hypot(outX, outZ);
    // It never carries anyone over the edge of the sea.
    if (outX * felt.x + outZ * felt.z > 0) amount *= clamp((sea.radius - out) / 8, 0, 1);
    // Nor onto a shore: the water that runs back from it holds a boat off.
    if (!flying && strength > 0) {
      const [wayX, wayZ] = [felt.x / strength, felt.z / strength];
      if ([1.5, 3].some((far) => landAt(craft.x + wayX * far, craft.z + wayZ * far) > 0)) {
        amount = 0;
      }
    }
    const settle = 1 - Math.exp(-2 * seconds);
    drift.x += (felt.x * amount - drift.x) * settle;
    drift.z += (felt.z * amount - drift.z) * settle;
    const across = felt.z * Math.cos(craft.heading) - felt.x * Math.sin(craft.heading);
    craft.heel = (across / (strength + 15)) * (moored ? 0.4 : 1);
    const rising = (strength - before) / Math.max(seconds, 1e-3);
    const lift = flying ? clamp(rising / 5, -1, 1) * free : 0;
    craft.lift += (lift - craft.lift) * (1 - Math.exp(-2.5 * seconds));
  }

  function step(seconds: number, helm: Helm, air: Air = STILL): string | null {
    let { turn, push } = helm;
    if (turn || push) {
      destination = null;
      final = false;
    }
    if (turn || push || destination) moored = false;
    blow(seconds, air);
    let pace = flying ? 9 : 0;
    let height = cruise;
    let agility = flying ? 1 : 1.05;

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
      if (flying) {
        pace = final ? clamp(left * 0.9, 2.5, 8) : left < 14 ? 6 : 9;
        if (final) height = Math.max(0, (left - 4) * 0.45);
      } else {
        const wanted = final ? Math.min(5, left * 0.8 + 0.7) : Math.abs(off) > 1 ? 2.5 : 7.5;
        push = clamp(wanted - craft.speed, -1, 1);
      }
    }

    // The sea has an edge, where the helm brings itself round.
    const [outX, outZ] = [craft.x - sea.x, craft.z - sea.z];
    if (!final && Math.hypot(outX, outZ) > sea.radius) {
      const home = angleTo(Math.atan2(-outZ, -outX), craft.heading);
      if (Math.abs(home) > 0.6) turn = clamp(home * 2, -1, 1);
    }

    if (flying) {
      craft.speed += (pace - craft.speed) * (1 - Math.exp(-1.2 * seconds));
      if (!final) {
        cruise = clamp(cruise + push * 6 * seconds, 2.5, HIGHEST);
        // Never into a hill: looks a little ahead of the nose.
        const land = Math.max(0, ...[0, 2, 4, 6].map((ahead) => ground(ahead, true)));
        height = craft.speed < 4 ? 0 : Math.max(cruise, land + (land > 0 ? 3.4 : 0));
      }
      craft.y += (height - craft.y) * (1 - Math.exp(-(final ? 3 : 1.4) * seconds));
      craft.heading += turn * agility * seconds * Math.min(1, craft.speed / 4);
    } else {
      // Slow to get going and slow to stop: there is weight in it.
      craft.speed += (push * (push > 0 ? 5.2 : 3.4) - craft.speed * 0.6) * seconds;
      const grip = clamp(Math.abs(craft.speed) / 3.5, final ? 1 : 0.2, 1);
      const wanted = turn * agility * grip * Math.sign(craft.speed || 1);
      swing += (wanted - swing) * (1 - Math.exp(-(destination ? 9 : 2.6) * seconds));
      craft.heading += swing * seconds;
    }
    craft.lean += (turn - craft.lean) * (1 - Math.exp(-5 * seconds));

    const { x, z } = craft;
    craft.x += (Math.cos(craft.heading) * craft.speed + drift.x) * seconds;
    craft.z += (Math.sin(craft.heading) * craft.speed + drift.z) * seconds;
    if (!flying && !final && (ground(0) > 0 || ground(1.3 * Math.sign(craft.speed)) > 0)) {
      craft.x = x;
      craft.z = z;
      // Bounces off if it sailed there, and only comes to rest if it was blown.
      craft.speed *= Math.abs(craft.speed) > 0.3 ? -0.35 : 0;
    }
    if (!flying) {
      for (const rock of rocks) {
        const [offX, offZ] = [craft.x - rock.x, craft.z - rock.z];
        const away = Math.hypot(offX, offZ) || 1;
        if (away >= rock.radius) continue;
        // Slides off along its side.
        craft.x = rock.x + (offX / away) * rock.radius;
        craft.z = rock.z + (offZ / away) * rock.radius;
        craft.speed *= 1 - 1.5 * seconds;
      }
    }
    return null;
  }

  /** Height of the land some way ahead, or where it is `carried` along with the wind. */
  function ground(ahead: number, carried = false) {
    const blown = carried ? ahead / Math.max(craft.speed, 4) : 0;
    const x = craft.x + Math.cos(craft.heading) * ahead + drift.x * blown;
    const z = craft.z + Math.sin(craft.heading) * ahead + drift.z * blown;
    return landAt(x, z);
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
      swing = drift.x = drift.z = 0;
      const harbour = find(id);
      if (!harbour) return;
      const { x, z } = harbour.berths[kind];
      Object.assign(craft, { x, y: 0, z, heading: harbour.angle, speed: 0, lean: 0 });
      moored = true;
      cruise = CRUISE_HEIGHT;
      destination = null;
      final = false;
    },
    place(next) {
      Object.assign(craft, next);
    },
    near() {
      const reach = flying ? 13 : 7;
      let [closest, least]: [string | null, number] = [null, reach];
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
