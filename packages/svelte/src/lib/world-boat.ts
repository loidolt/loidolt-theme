import { createFloat } from './world-float.js';
import { angleTo, clamp, passes } from './world-pilot.js';
import type { Craft, Destination, Harbour, Helm, Pilot, Rig, Rock } from './world-pilot.js';
import { inwardOf, leftOf, type Waters } from './world-lake.js';
import { createRoutes } from './world-route.js';
import { createSail } from './world-sail.js';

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
/** How close to the bank the helm brings itself round, and where the hull touches it. */
const BANK = 3;
const AGROUND = 1;
/** Steps are never longer than this, so that it handles the same on a slow phone. */
const STEP = 1 / 60;
/** Seconds for it to be turned round at the dock. */
const WARP = 5;
/** Seconds to get the sails up or down. */
const HOIST = 2.2;
/** How far from a dock the sails go up after leaving it, and come down again on the way in. */
const HARBOUR = { out: 6, in: 13 };
/**
 * When it finds its own way: how much longer than by engine it may take to beat to windward, for
 * what distance that is worth it, and seconds by engine before it tries the sails again.
 */
const BEAT = { longer: 3.2, least: 20, motor: 5 };
/** The engine lends a hand when it sets off: how hard, up to what speed, and for how many seconds. */
const START = { push: 5, until: 5, most: 4 };
/** What it ran into it turns away from, until it points this far from it, in radians. */
const SHEER = { off: 1.75, pace: 1.6 };
/**
 * With the sheets hauled in and nobody turning, the bow doesn't stay so close to the wind that the
 * sails only flap: from `flaps` it falls off to `fills`. In radians, with units of clear water.
 */
const FALL_OFF = { flaps: 0.76, fills: 1.05, room: 14 };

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

type Wind = { x: number; z: number };

/**
 * Steers the boat: by hand, or by itself to wherever someone pointed. It sails when there is wind,
 * unless the helm asks for the engine. Out of a dock and into one it always goes by engine.
 */
export function createBoatPilot(
  harbours: Harbour[],
  sea: Waters,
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
    rig: { hoist: 0, boom: 0, jib: 0, fill: 0, flutter: 0, reef: 0 },
  };
  const rig = craft.rig as Rig;
  const sail = createSail();
  /** How far the sails are up, and whether they should be. */
  let hoist = 0;
  let sailing = false;
  /** The side to which the bow is falling off the wind, or 0. */
  let falling = 0;
  /** Seconds the engine still helps it to get going. */
  let starting = 0;
  /** Whether the helm was pushing before. */
  let pushed = false;
  /** Where the land lies that it ran into, and the side to which it turns away from it. */
  let sheer: { land: number; side: number } | null = null;
  /** What the helm asked for last. */
  let motor = false;
  /** Seconds it goes on by engine, on its own way, before it tries the sails again. */
  let motoring = 0;
  /** It has moved since it last lay on the water, so that the sails are trimmed already. */
  let stepped = false;
  const solid = rocks.filter(({ soft }) => !soft);
  const routes = createRoutes(sea, harbours);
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

  /** How far to stay from the middle of something: at an island in passing, clear of its jetty. */
  function reach(each: Harbour | Rock) {
    if (!('jetty' in each) || !each.jetty) return each.radius;
    if (each.id === leaving || each.id === destination?.harbour) return each.radius;
    const [, end] = each.jetty;
    return Math.max(each.radius, Math.hypot(end.x - each.x, end.z - each.z) + JETTY);
  }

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
    // Past headlands first, and then round what else is in the way, the nearest first.
    ({ x, z } = routes.next(craft, { x, z }));
    let [nearest, least]: [Rock | null, number] = [null, Infinity];
    const whole = Math.hypot(x - craft.x, z - craft.z);
    for (const each of [...harbours, ...solid]) {
      const clear = reach(each) + 1;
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
    const out = reach(nearest) + 3.5;
    return { x: nearest.x + Math.cos(next) * out, z: nearest.z + Math.sin(next) * out };
  }

  /** Whether nothing is in the way for a while in some direction. */
  function clearAhead(heading: number, far: number) {
    const x = craft.x + Math.cos(heading) * far;
    const z = craft.z + Math.sin(heading) * far;
    if (leftOf(sea, x, z) < BANK) return false;
    return ![...harbours, ...solid].some((each) => {
      const clear = reach(each) + 0.8;
      // What it is moving away from is not in the way.
      const away = Math.hypot(craft.x - each.x, craft.z - each.z);
      if (Math.hypot(x - each.x, z - each.z) > away && away > clear) return false;
      return passes(each.x, each.z, craft.x, craft.z, x, z) < clear;
    });
  }

  /** Whether to have the sails up. */
  function underSail(helm: Helm, wind?: Wind) {
    if (!wind || helm.motor || moored || final || leaving || motoring > 0) return false;
    const harbour = destination && find(destination.harbour);
    return !harbour || toBerth(harbour) > HARBOUR.in;
  }

  /** Turns the bow away from what it ran into, for someone who only pushes on. */
  function sheerOff({ turn, push }: Helm) {
    if (turn || push <= 0) sheer = null;
    if (!sheer) return 0;
    const off = angleTo(craft.heading, sheer.land);
    if (sheer.side * off > SHEER.off) sheer = null;
    return sheer?.side ?? 0;
  }

  /** Turns the bow off the wind, for someone who wants to get going and doesn't steer. */
  function fallOff({ turn, push }: Helm, wind?: Wind) {
    // Once begun it goes on without a hand on the sheets, until someone lets them go.
    if (!wind || !sailing || turn || push < (falling ? 0 : 0.01)) return (falling = 0);
    const upwind = Math.atan2(-wind.z, -wind.x);
    const from = angleTo(upwind, craft.heading);
    if (!falling && Math.abs(from) < FALL_OFF.flaps) {
      falling = -Math.sign(from) || 1;
      // The other way round if there is land on this side.
      const open = (side: number) => clearAhead(upwind + side * FALL_OFF.fills, FALL_OFF.room);
      if (!open(falling) && open(-falling)) falling = -falling;
    }
    if (falling && -falling * from >= FALL_OFF.fills) falling = 0;
    return falling;
  }

  /** Turns the helm to where it wants to go. */
  function navigate(target: Destination, seconds: number, wind?: Wind): Helm {
    stuck = Math.abs(craft.speed) < 0.4 ? stuck + seconds : 0;
    if (stuck > 1.4) [stuck, backing] = [0, 1.8];
    backing -= seconds;
    if (backing > 0) motoring = BEAT.motor;
    if (backing > 0) return { turn: 0, push: -1 };
    let next = waypoint(target);
    const dock = leaving !== target.harbour && find(leaving ?? undefined);
    if (dock) {
      // Straight out first, clear of the jetty.
      const { x, z } = dock.berths.boat;
      next = { x: x + Math.cos(dock.angle) * 9, z: z + Math.sin(dock.angle) * 9 };
    }
    const left = Math.hypot(next.x - craft.x, next.z - craft.z);
    let towards = Math.atan2(next.z - craft.z, next.x - craft.x);
    motoring -= seconds;
    if (wind) {
      // By engine it still has to feel where the wind is.
      if (hoist === 0) sail.feel(seconds, wind);
      const { heading, upwind, longer } = sail.course(craft, next, clearAhead);
      const worth = !upwind || (longer < BEAT.longer && left > BEAT.least);
      if (heading === null || !worth) motoring = BEAT.motor;
      else if (sailing) towards = heading;
    }
    const off = angleTo(towards, craft.heading);
    const turn = clamp(off * 2.6 - swing * 0.7, -1, 1);
    // Under sail it goes as fast as the wind has it.
    if (sailing) {
      sail.fillAway();
      return { turn, push: 0 };
    }
    // Slower in a sharp turn, and early enough to stop.
    let wanted = Math.abs(off) > 1 ? 2.2 : 8.2 - Math.abs(off) * 4;
    if (final) wanted = Math.abs(off) > 0.8 ? 0.6 : Math.min(4.5, 0.7 + left * 0.75);
    else if (!target.harbour) wanted = Math.min(wanted, 1 + left * 0.6);
    return { turn, push: clamp((wanted - craft.speed) * 0.9 + wanted * 0.07, -1, 1) };
  }

  /** Moves by sail, by engine, or by some of each while the sails go up or down. */
  function go(seconds: number, helm: Helm, wind: Wind | undefined, slope: number) {
    if (!wind || hoist === 0) return move(seconds, helm, wind, slope);
    const before = { ...craft };
    craft.lean = swing;
    sail.hoist = hoist;
    sail.move(seconds, craft, helm, wind, slope);
    const spun = craft.lean;
    if (hoist === 1) {
      swing = spun;
      craft.throttle! *= Math.exp(-seconds / ANSWER.engine);
      rudder = helm.turn;
      return;
    }
    const sailed = { ...craft };
    Object.assign(craft, before);
    move(seconds, helm, wind, slope);
    for (const key of ['x', 'z', 'heading', 'speed', 'drift', 'lean'] as const) {
      craft[key] = craft[key]! + (sailed[key]! - craft[key]!) * hoist;
    }
    swing = craft.lean;
  }

  function move(seconds: number, helm: Helm, wind: Wind | undefined, slope: number) {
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
    if (!sheer && into < -0.05 && Math.abs(craft.speed) < SHEER.pace) {
      const land = Math.atan2(-nz, -nx);
      const off = angleTo(craft.heading, land);
      // Along the side of it that it points to already. Going astern there is nothing to turn from.
      if (Math.abs(off) < 1.4) sheer = { land, side: Math.sign(off) || 1 };
    }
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
    const left = leftOf(sea, craft.x, craft.z);
    if (left < AGROUND) {
      const inward = inwardOf(sea, craft.x, craft.z);
      const [nx, nz] = [Math.cos(inward), Math.sin(inward)];
      touch(craft.x - nx, craft.z - nz, nx, nz, Math.min(0.2, AGROUND - left));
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

  function step(seconds: number, helm: Helm, wind?: Wind): string | null {
    if (helm.turn || helm.push) {
      destination = null;
      final = moored = false;
      warp = null;
    }
    if (moored) return null;
    if (leaving && toBerth(find(leaving) ?? harbours[0]) > HARBOUR.out) leaving = null;

    stepped = true;
    motor = helm.motor ?? false;
    if (!destination) motoring = 0;
    const before = sailing;
    sailing = underSail(helm, wind);
    // Whoever is under way already doesn't have to haul the sheets in first.
    if (sailing && !before && (helm.push > 0 || craft.speed > 1.5)) sail.fillAway();

    if (helm.push > 0 && !pushed && craft.speed < 1.5) starting = START.most;
    if (helm.push <= 0 || craft.speed > START.until) starting = 0;
    pushed = helm.push > 0;

    const slope = water ? climb() : 0;
    const parts = Math.max(1, Math.ceil(seconds / STEP - 0.01));
    for (let part = 0; part < parts; part += 1) {
      let { turn, push } = helm;
      if (destination) {
        ({ turn, push } = navigate(destination, seconds / parts, wind));
        const left = Math.hypot(destination.x - craft.x, destination.z - craft.z);
        const harbour = find(destination.harbour);
        if (final && harbour && toBerth(harbour) < 1.3) return arrive(harbour);
        if (!harbour && left < 2) destination = null;
      } else turn ||= sheerOff(helm) || fallOff(helm, wind);
      // Before it runs onto the bank the helm brings itself round, until it goes along it.
      const outX = craft.x + Math.cos(craft.heading) * craft.speed * 0.8;
      const outZ = craft.z + Math.sin(craft.heading) * craft.speed * 0.8;
      if (!final && leftOf(sea, outX, outZ) < BANK) {
        const home = angleTo(inwardOf(sea, craft.x, craft.z), craft.heading);
        if (Math.abs(home) > 1.3 && craft.speed > -0.3) {
          turn = clamp(home * 2, -1, 1);
          push = Math.max(push, 0.5);
        }
      }
      go(seconds / parts, { turn, push, sheet: destination ? undefined : helm.sheet }, wind, slope);
      collide();
      // From a standstill, and again off whatever it lies against, until the sails do it.
      if (starting > 0 || sheer) {
        starting -= seconds / parts;
        const left = 1 - craft.speed / (sheer ? 2 : START.until);
        craft.speed += (Math.max(0, left) * hoist * START.push * seconds) / parts;
      }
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
    swing = rudder = motoring = falling = starting = 0;
    sheer = null;
    sailing = false;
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

  /** Gets the sails up or down, and shows how they stand. */
  function trim(seconds: number, still: boolean, wind?: Wind) {
    if (!stepped) {
      // Nobody is at the helm: on its way by itself, or at a dock.
      sailing = !moored && wind !== undefined;
      if (sailing) {
        sail.fillAway();
        sail.move(seconds, { ...craft }, { turn: 0, push: 0 }, wind);
      }
    }
    stepped = false;
    hoist = still ? Number(sailing) : clamp(hoist + (sailing ? seconds : -seconds) / HOIST, 0, 1);
    if (hoist === 0 && !sailing) sail.reset();
    const { boom, jib, fill, flutter, reef } = sail.state;
    // The boom comes to the middle as the sail comes down.
    Object.assign(rig, { hoist: ease(hoist), boom: boom * hoist, jib, fill, reef });
    rig.flutter = still ? 0 : Math.max(flutter, hoist < 1 ? 0.5 * hoist : 0);
  }

  /** Lies on the water: with some weight, so that it lags behind a wave and settles after it. */
  function ride(seconds: number, still = false, wind?: Wind) {
    craft.moored = moored;
    warpOn(seconds);
    trim(seconds, still, wind);
    if (!water) return;
    const { speed } = craft;
    const gain = seconds > 0 ? clamp((speed - before) / seconds, -9, 9) : 0;
    before = speed;
    // The bow comes up under power and drops when the way comes off. In a turn it leans out, as
    // a boat with a keel does; under sail, away from the wind.
    float.step(still ? 0 : seconds, craft, water, {
      pitch: clamp(speed, -3, 9) * 0.007 + gain * 0.011,
      roll: craft.lean * speed * 0.02 * (1 - hoist) - (moored ? 0 : sail.state.heel),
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
      stuck = backing = motoring = 0;
      if (next) {
        moored = false;
        warp = null;
      }
    },
    moor(id, gently = false) {
      const harbour = find(id);
      if (harbour) tie(harbour, gently);
    },
    rest() {
      Object.assign(craft, { speed: 0, drift: 0, throttle: 0, lean: 0 });
      destination = null;
      swing = rudder = 0;
      moored = true;
    },
    place(next) {
      if (Math.hypot((next.x ?? craft.x) - craft.x, (next.z ?? craft.z) - craft.z) > 4)
        sail.reset();
      moored = false;
      warp = null;
      Object.assign(craft, { drift: 0 }, next);
    },
    log() {
      const { apparent, stuck: caught } = sail.state;
      return {
        speed: craft.speed,
        motor,
        hoist,
        wind: hoist > 0 ? { angle: apparent.from, speed: apparent.speed } : null,
        caught: hoist === 1 && caught,
      };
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
