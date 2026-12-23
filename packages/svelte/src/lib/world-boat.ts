import { createFloat } from './world-float.js';
import { angleTo, clamp, passes } from './world-pilot.js';
import type { Craft, Destination, Harbour, Helm, Pilot, Rock } from './world-pilot.js';

/**
 * How the boat handles. Lengths are in units of the world, of which the boat is three long; a
 * top speed follows from where the push of the engine and the drag of the water are even.
 */
const ENGINE = 6;
/** Going astern the screw pulls less, except to take the way off. */
const ASTERN = 1.5;
const BRAKE = 3.8;
/** Drag that grows with the speed, and with its square. */
const DRAG = { slow: 0.36, fast: 0.034 };
/** How firmly the keel holds it against going sideways: less is more of a slide. */
const KEEL = 2.6;
/** Seconds, more or less, for the engine and the rudder to do as they are told. */
const ANSWER = { engine: 0.32, rudder: 0.16, hull: 0.38 };
/** What the wind does to it, along and across, for each metre a second. */
const WINDAGE = { along: 0.012, across: 0.03 };
/** How a slope of the water speeds it up or holds it back. */
const SURF = 5;
/** Where the hull touches things: along it, and out to the side. */
const HULL = [
  [1.4, 0],
  [0.5, 0.6],
  [0.5, -0.6],
  [-1.25, 0.5],
  [-1.25, -0.5],
];
/** Half the width of a jetty. */
const JETTY = 0.5;
/** Steps are never longer than this, so that it handles the same on a slow phone. */
const STEP = 1 / 60;
/** Seconds for it to be turned round at the dock. */
const WARP = 5;

/** How it lies in the water, and how it answers to it. */
export const BOAT = {
  length: 1.15,
  beam: 0.6,
  deep: 0.2,
  sunk: 0.14,
  heave: 8,
  pitch: 5.6,
  roll: 3.6,
  steady: 0.5,
};

const ease = (along: number) => along * along * (3 - 2 * along);

/** Steers the boat: by hand, or by itself to wherever someone pointed. */
export function createBoatPilot(
  harbours: Harbour[],
  sea: { x: number; z: number; radius: number },
  rocks: Rock[] = [],
  /** Height of the water. Without it the boat lies still on a flat sea. */
  water?: (x: number, z: number) => number
): Pilot {
  const craft: Craft = {
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    speed: 0,
    lean: 0,
    drift: 0,
    throttle: 0,
    heave: 0,
    pitch: 0,
    roll: 0,
  };
  const solid = rocks.filter(({ soft }) => !soft);
  let destination: Destination | null = null;
  /** On the last straight stretch to a dock. */
  let final = false;
  /** Tied up, until someone touches the helm. */
  let moored = false;
  let rudder = 0;
  /** How fast it is coming round. */
  let swing = 0;
  /** The dock it has just left, which it doesn't tie up at again before it is clear of it. */
  let leaving: string | null = null;
  /** Seconds it has got nowhere by itself, and those left of backing off after that. */
  let stuck = 0;
  let backing = 0;
  /** Seconds it has been lying quietly beside a dock. */
  let alongside = 0;
  /** On its way from where it touched to lying at the dock with its bow to the sea. */
  let warp: { from: Craft; harbour: Harbour; turn: number; along: number } | null = null;
  const float = createFloat(BOAT);
  let before = 0;

  const find = (id: string | undefined) => harbours.find((harbour) => harbour.id === id);
  const toBerth = ({ berths }: Harbour) =>
    Math.hypot(craft.x - berths.boat.x, craft.z - berths.boat.z);

  /** Where to head for next on the way to the destination. */
  function waypoint(target: Destination): { x: number; z: number } {
    const harbour = find(target.harbour);
    if (final && harbour) return harbour.berths.boat;
    let { x, z } = target;
    if (harbour) {
      const berth = harbour.berths.boat;
      const run = 7;
      x = berth.x + Math.cos(harbour.angle) * run;
      z = berth.z + Math.sin(harbour.angle) * run;
      const off = Math.atan2(craft.z - berth.z, craft.x - berth.x);
      const inFront = Math.abs(angleTo(off, harbour.angle)) < 0.6;
      if (Math.hypot(craft.x - x, craft.z - z) < 3 || (inFront && toBerth(harbour) < run + 2)) {
        final = true;
        return berth;
      }
    }
    // Round what is in the way, the nearest first.
    let [nearest, least]: [Rock | null, number] = [null, Infinity];
    const whole = Math.hypot(x - craft.x, z - craft.z);
    for (const each of [...harbours, ...solid]) {
      const clear = each.radius + 1;
      const away = Math.hypot(craft.x - each.x, craft.z - each.z);
      if (away - clear > whole) continue;
      const inside = away < clear;
      if (!inside && passes(each.x, each.z, craft.x, craft.z, x, z) >= clear) continue;
      if (inside && Math.hypot(x - each.x, z - each.z) < clear) continue;
      if (away - clear < least) [nearest, least] = [each, away - clear];
    }
    if (!nearest) return { x, z };
    const from = Math.atan2(craft.z - nearest.z, craft.x - nearest.x);
    const way = Math.sign(angleTo(Math.atan2(z - nearest.z, x - nearest.x), from)) || 1;
    const next = from + way * (least < 0 ? 0.15 : 0.55);
    const out = nearest.radius + 3.5;
    return { x: nearest.x + Math.cos(next) * out, z: nearest.z + Math.sin(next) * out };
  }

  /** Turns the helm to where it wants to go. */
  function navigate(target: Destination, seconds: number): Helm {
    stuck = Math.abs(craft.speed) < 0.4 ? stuck + seconds : 0;
    if (stuck > 1.4) [stuck, backing] = [0, 1.8];
    backing -= seconds;
    if (backing > 0) return { turn: 0, push: -1 };
    let next = waypoint(target);
    const dock = leaving !== target.harbour && find(leaving ?? undefined);
    if (dock) {
      // Straight out first, clear of the jetty.
      const { x, z } = dock.berths.boat;
      next = { x: x + Math.cos(dock.angle) * 9, z: z + Math.sin(dock.angle) * 9 };
    }
    const left = Math.hypot(next.x - craft.x, next.z - craft.z);
    const off = angleTo(Math.atan2(next.z - craft.z, next.x - craft.x), craft.heading);
    const turn = clamp(off * 2.6 - swing * 0.7, -1, 1);
    // Slower in a sharp turn, and early enough to stop.
    let wanted = Math.abs(off) > 1 ? 2.2 : 8.2 - Math.abs(off) * 4;
    if (final) wanted = Math.abs(off) > 0.8 ? 0.6 : Math.min(4.5, 0.7 + left * 0.75);
    else if (!target.harbour) wanted = Math.min(wanted, 1 + left * 0.6);
    return { turn, push: clamp((wanted - craft.speed) * 0.9 + wanted * 0.07, -1, 1) };
  }

  function move(
    seconds: number,
    helm: Helm,
    wind: { x: number; z: number } | undefined,
    slope: number
  ) {
    const { turn, push } = helm;
    craft.throttle! += (push - craft.throttle!) * (1 - Math.exp(-seconds / ANSWER.engine));
    rudder += (turn - rudder) * (1 - Math.exp(-seconds / ANSWER.rudder));

    // A rudder bites in water that goes past it: from the way it has, or from the screw. The
    // little that is left at rest is not real, but keeps anyone from getting stuck.
    const { speed, throttle } = craft as Required<Craft>;
    const past = clamp(Math.abs(speed) / 3.2, 0, 1);
    const grip = Math.max(past, Math.max(0, throttle) * 0.7, final ? 1 : 0.32);
    // Going astern it answers the other way round, as a car does.
    const astern = clamp((-speed - 0.3) / 0.8, 0, 1) * (throttle > 0.2 ? 0 : 1);
    const wanted = rudder * grip * (final ? 1.5 : 1.08) * (1 - 2 * astern);
    swing += (wanted - swing) * (1 - Math.exp(-seconds / ANSWER.hull));

    // What it had of speed keeps going the way it went, while the bow comes round.
    const by = swing * seconds;
    craft.heading += by;
    let ahead = speed * Math.cos(by) + craft.drift! * Math.sin(by);
    let aside = craft.drift! * Math.cos(by) - speed * Math.sin(by);

    const [alongX, alongZ] = [Math.cos(craft.heading), Math.sin(craft.heading)];
    const power = throttle > 0 ? ENGINE : ahead > 0.3 ? BRAKE : ASTERN;
    let gain = throttle * power - ahead * (DRAG.slow + DRAG.fast * Math.abs(ahead));
    gain -= slope * SURF;
    let slide = 0;
    // In the lee of a dock it is quiet.
    if (wind && !final && !harbours.some((each) => toBerth(each) < 6)) {
      gain += (wind.x * alongX + wind.z * alongZ) * WINDAGE.along;
      slide = (wind.z * alongX - wind.x * alongZ) * WINDAGE.across;
    }
    ahead += gain * seconds;
    aside = aside * Math.exp(-KEEL * (final ? 2 : 1) * seconds) + slide * seconds;
    craft.speed = ahead;
    craft.drift = aside;
    craft.lean = swing;
    craft.x += (alongX * ahead - alongZ * aside) * seconds;
    craft.z += (alongZ * ahead + alongX * aside) * seconds;
  }

  /** Pushes the hull off something it touches at a point, along `nx, nz`, and lets it slide on. */
  function touch(x: number, z: number, nx: number, nz: number, deep: number) {
    craft.x += nx * deep;
    craft.z += nz * deep;
    const [alongX, alongZ] = [Math.cos(craft.heading), Math.sin(craft.heading)];
    let vx = alongX * craft.speed - alongZ * craft.drift!;
    let vz = alongZ * craft.speed + alongX * craft.drift!;
    const into = vx * nx + vz * nz;
    if (into >= 0) return;
    // A hard knock throws it back a little; when it only leans on something, it stays there.
    const back = 1 + 0.25 * clamp((-into - 1) / 2, 0, 1);
    vx -= nx * into * back;
    vz -= nz * into * back;
    // It scrapes along, and is turned by where it was hit.
    const pace = Math.hypot(vx, vz) || 1;
    const scrape = Math.max(0, 1 + (into * 0.25) / pace);
    swing += clamp((x - craft.x) * nz - (z - craft.z) * nx, -1, 1) * -into * 0.3;
    craft.speed = (vx * alongX + vz * alongZ) * scrape;
    craft.drift = (vz * alongX - vx * alongZ) * scrape;
  }

  function collide() {
    for (const rock of rocks) {
      const [offX, offZ] = [craft.x - rock.x, craft.z - rock.z];
      const away = Math.hypot(offX, offZ) || 1;
      if (away >= rock.radius) continue;
      const [nx, nz] = [offX / away, offZ / away];
      if (rock.soft) {
        craft.x += nx * (rock.radius - away) * 0.4;
        craft.z += nz * (rock.radius - away) * 0.4;
        continue;
      }
      // Where along the hull it hit, so that the bow is turned aside.
      const bow = Math.sign(craft.speed) * 0.9;
      const [x, z] = [Math.cos(craft.heading) * bow, Math.sin(craft.heading) * bow];
      touch(craft.x + x, craft.z + z, nx, nz, rock.radius - away);
    }
    for (const harbour of harbours) {
      if (Math.hypot(craft.x - harbour.x, craft.z - harbour.z) > harbour.radius + 8) continue;
      for (const [out, side] of HULL) {
        const [alongX, alongZ] = [Math.cos(craft.heading), Math.sin(craft.heading)];
        const x = craft.x + alongX * out - alongZ * side;
        const z = craft.z + alongZ * out + alongX * side;
        const height = harbour.levelAt(x, z) * harbour.step;
        if (height > 0.05) {
          const at = (dx: number, dz: number) => harbour.levelAt(x + dx, z + dz) * harbour.step;
          let nx = at(-0.4, 0) - at(0.4, 0);
          let nz = at(0, -0.4) - at(0, 0.4);
          let steep = Math.hypot(nx, nz);
          // On something flat, away from the middle is as good as any.
          if (steep < 0.01) [nx, nz, steep] = [x - harbour.x, z - harbour.z, 1];
          const long = Math.hypot(nx, nz) || 1;
          touch(x, z, nx / long, nz / long, clamp(((height - 0.05) * 0.8) / steep, 0, 0.2));
        }
        if (!harbour.jetty || final) continue;
        const [from, to] = harbour.jetty;
        const [dx, dz] = [to.x - from.x, to.z - from.z];
        const along = clamp(
          ((x - from.x) * dx + (z - from.z) * dz) / (dx * dx + dz * dz || 1),
          0,
          1
        );
        const [offX, offZ] = [x - from.x - dx * along, z - from.z - dz * along];
        const away = Math.hypot(offX, offZ);
        if (away > 0 && away < JETTY) {
          touch(x, z, offX / away, offZ / away, Math.min(0.2, JETTY - away));
        }
      }
    }
  }

  function step(seconds: number, helm: Helm, wind?: { x: number; z: number }): string | null {
    if (helm.turn || helm.push) {
      destination = null;
      final = moored = false;
      warp = null;
    }
    if (moored) return null;
    if (leaving && toBerth(find(leaving) ?? harbours[0]) > 5) leaving = null;

    const slope = water ? climb() : 0;
    const parts = Math.max(1, Math.ceil(seconds / STEP - 0.01));
    for (let part = 0; part < parts; part += 1) {
      let { turn, push } = helm;
      if (destination) {
        ({ turn, push } = navigate(destination, seconds / parts));
        const left = Math.hypot(destination.x - craft.x, destination.z - craft.z);
        const harbour = find(destination.harbour);
        if (final && harbour && toBerth(harbour) < 1.3) return arrive(harbour);
        if (!harbour && left < 2) destination = null;
      }
      // The sea has an edge, where the helm brings itself round, a little before it gets there.
      const outX = craft.x + Math.cos(craft.heading) * craft.speed * 0.4 - sea.x;
      const outZ = craft.z + Math.sin(craft.heading) * craft.speed * 0.4 - sea.z;
      if (!final && Math.hypot(outX, outZ) > sea.radius) {
        const home = angleTo(Math.atan2(-outZ, -outX), craft.heading);
        if (Math.abs(home) > 0.6) {
          turn = clamp(home * 2, -1, 1);
          push = Math.max(push, 0.5);
        }
      }
      move(seconds / parts, { turn, push }, wind, slope);
      collide();
    }

    // Brought in by hand, slowly and close enough, it ties up as well.
    const beside = harbours.find((each) => each.id !== leaving && toBerth(each) < 2.2);
    const quiet = !destination && helm.push <= 0 && Math.abs(craft.speed) < 1.5;
    alongside = beside && quiet ? alongside + seconds : 0;
    return beside && alongside > 0.35 ? arrive(beside) : null;
  }

  function arrive(harbour: Harbour) {
    destination = null;
    final = false;
    alongside = 0;
    tie(harbour, true);
    return harbour.id;
  }

  function tie(harbour: Harbour, gently: boolean) {
    leaving = harbour.id;
    moored = true;
    destination = null;
    final = false;
    swing = rudder = 0;
    const { x, z } = harbour.berths.boat;
    if (gently && toBerth(harbour) < 4) {
      if (warp?.harbour === harbour) return;
      const turn = angleTo(harbour.angle, craft.heading);
      warp = { from: { ...craft }, harbour, turn, along: 0 };
    } else {
      // Where it is already lying, or on its way to.
      warp = null;
      Object.assign(craft, { x, z, heading: harbour.angle });
    }
    Object.assign(craft, { speed: 0, drift: 0, throttle: 0, lean: 0 });
  }

  /** Turned round on its lines: off the jetty a little, round, and back in. */
  function warpOn(seconds: number) {
    if (!warp) return;
    const { from, harbour, turn } = warp;
    warp.along = Math.min(1, warp.along + seconds / WARP);
    const { along } = warp;
    const berth = harbour.berths.boat;
    const over = ease(along);
    const off = Math.sin(along * Math.PI) * 2.1 * Math.min(1, Math.abs(turn));
    craft.x = from.x + (berth.x - from.x) * over + Math.cos(harbour.angle) * off;
    craft.z = from.z + (berth.z - from.z) * over + Math.sin(harbour.angle) * off;
    craft.heading = from.heading + turn * over;
    if (along === 1) warp = null;
  }

  /** How steeply the water rises ahead of it. */
  function climb() {
    const [alongX, alongZ] = [Math.cos(craft.heading), Math.sin(craft.heading)];
    const { length } = BOAT;
    const bow = water!(craft.x + alongX * length, craft.z + alongZ * length);
    return (bow - water!(craft.x - alongX * length, craft.z - alongZ * length)) / length / 2;
  }

  /** Lies on the water: with some weight, so that it lags behind a wave and settles after it. */
  function ride(seconds: number, still = false) {
    warpOn(seconds);
    if (!water) return;
    const { speed } = craft;
    const gain = seconds > 0 ? clamp((speed - before) / seconds, -9, 9) : 0;
    before = speed;
    // The bow comes up under power and drops when the way comes off. In a turn it leans out, as
    // a boat with a keel does.
    float.step(still ? 0 : seconds, craft, water, {
      pitch: clamp(speed, -3, 9) * 0.007 + gain * 0.011,
      roll: craft.lean * speed * 0.02,
    });
    craft.heave = float.y;
    craft.pitch = still ? 0 : float.pitch;
    craft.roll = still ? 0 : -float.roll;
    craft.slam = float.slam;
  }

  return {
    craft,
    get destination() {
      return destination;
    },
    step,
    ride,
    goTo(next) {
      destination = next;
      final = false;
      stuck = backing = 0;
      if (next) {
        moored = false;
        warp = null;
      }
    },
    moor(id, gently = false) {
      const harbour = find(id);
      if (harbour) tie(harbour, gently);
    },
    place(next) {
      moored = false;
      warp = null;
      Object.assign(craft, { drift: 0 }, next);
    },
    near() {
      let [closest, least]: [string | null, number] = [null, 8];
      for (const each of harbours) {
        const distance = toBerth(each);
        if (distance < least) [closest, least] = [each.id, distance];
      }
      return closest;
    },
  };
}
