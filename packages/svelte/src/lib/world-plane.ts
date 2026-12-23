import { createFlight, STALL, type Controls, type Vector } from './world-flight.js';
import {
  angleTo,
  clamp,
  groundAt,
  type Craft,
  type Destination,
  type Harbour,
  type Helm,
  type Pilot,
  type PlaneReading,
  type Rock,
} from './world-pilot.js';

/**
 * Metres to a unit of the world. The islands are a tiny world, so distances are short in it, but
 * speeds, angles and times in the air are those of the real airplane.
 */
export const METRES = 4;
/** How far past the sea the plane may fly before it comes round, in units. */
const AIRSPACE = 320;

export type Air = (x: number, z: number, height: number) => Vector;
const STILL: Air = () => ({ x: 0, y: 0, z: 0 });

/** Metres per second. */
const EASY_SPEED = 42;
const EASY_BOOST = 2.2;
const EASY_BANK = 0.84;
/** Units. */
const EASY_HIGHEST = 70;
const CLEARANCE = 3.4;
/** Coming down faster than this, in metres per second, or flying into land, ends in a crash. */
const HARDEST = 5.5;

/** Flies a Cessna 195: by its controls, with help, or by itself to wherever someone pointed. */
export function createPlanePilot(
  harbours: Harbour[],
  sea: { x: number; z: number; radius: number },
  rocks: Rock[] = [],
  air: Air = STILL
): Pilot {
  const craft: Craft = { x: 0, y: 0, z: 0, heading: 0, speed: 0, lean: 0, pitch: 0, roll: 0 };
  const flight = createFlight();
  const controls: Controls = { aileron: 0, elevator: 0, rudder: 0, throttle: 0, flaps: 0 };
  let destination: Destination | null = null;
  /** On the last straight stretch to a dock. */
  let final = false;
  /** Whether `craft` has been moved by something other than `flight`. */
  let stale = true;
  /** What the easy mode is up to, and the height it holds, in units. */
  let easy: 'resting' | 'flying' | 'landing' = 'resting';
  let hold = 7;
  /** The yoke moves to where it is asked to be, and the trim follows someone who keeps pulling. */
  let [yokeRoll, yokePitch, trim, balance] = [0, 0, 0, 0];
  let mishap = 0;
  let cut = false;
  /** The bank the yoke was let go in. */
  let bank = 0;
  /** The way it was last pointed on the water. */
  let course = 0;
  let climbing = 0;

  const find = (id: string | undefined) => harbours.find((harbour) => harbour.id === id);

  /** Height of whatever stands at a point. */
  function obstacle(x: number, z: number) {
    let top = groundAt(harbours, x, z);
    for (const rock of rocks) {
      if (Math.hypot(x - rock.x, z - rock.z) < rock.radius) top = Math.max(top, rock.top ?? 2);
    }
    return top;
  }
  const ahead = (distance: number, turned = 0) =>
    obstacle(
      craft.x + Math.cos(craft.heading + turned) * distance,
      craft.z + Math.sin(craft.heading + turned) * distance
    );
  /** The least turn that has open water in front of it, to take off over. */
  function clearWay(distance: number) {
    const open = (turned: number) => {
      for (let out = 1.5; out <= distance; out += 1.5) if (ahead(out, turned) > 0) return false;
      return true;
    };
    for (let turned = 0; turned < Math.PI; turned += 0.12) {
      if (open(turned)) return turned;
      if (open(-turned)) return -turned;
    }
    return 0;
  }
  /** The edge of the airspace, where the plane brings itself round. */
  function homeward() {
    const [outX, outZ] = [craft.x - sea.x, craft.z - sea.z];
    if (Math.hypot(outX, outZ) < sea.radius + AIRSPACE) return 0;
    const home = angleTo(Math.atan2(-outZ, -outX), craft.heading);
    return Math.abs(home) > 0.6 ? clamp(home * 2, -1, 1) : 0;
  }

  function read() {
    const { at, velocity } = flight;
    craft.x = at.x / METRES;
    craft.y = Math.max(0, at.y / METRES);
    craft.z = at.z / METRES;
    craft.heading += angleTo(flight.heading, craft.heading);
    craft.speed = Math.hypot(velocity.x, velocity.z) / METRES;
    craft.pitch = flight.pitch;
    craft.roll = flight.roll;
    craft.lean = clamp(flight.roll / 0.8, -1, 1);
    craft.throttle = controls.throttle;
    climbing = velocity.y;
  }
  function write() {
    const speed = craft.speed * METRES;
    flight.put({
      at: { x: craft.x * METRES, y: craft.y * METRES, z: craft.z * METRES },
      heading: craft.heading,
      pitch: craft.pitch,
      roll: craft.roll,
      speed,
      climb: craft.y > 0.05 ? climbing : 0,
    });
    hold = Math.max(craft.y, 5);
    easy = craft.y > 0.1 ? 'flying' : 'resting';
    [yokeRoll, yokePitch, trim, balance] = [0, 0, 0, 0];
    bank = craft.roll ?? 0;
    course = craft.heading;
    stale = false;
  }

  /** Banks to an angle, with feet on the rudder. */
  function bankTo(wanted: number) {
    controls.aileron = clamp((wanted - flight.roll) * 2.4 - flight.rollRate * 0.9, -1, 1);
    controls.rudder = clamp(flight.slip * 5 - flight.yawRate * 0.4 + controls.aileron * 0.1, -1, 1);
  }

  /** Rudder that turns on the water, and otherwise keeps straight against the pull of the engine. */
  function keepStraight(turn: number) {
    if (turn) course = craft.heading;
    return clamp(turn || angleTo(course, craft.heading) * 4 - flight.yawRate * 3, -1, 1);
  }

  /** Up goes up, down lands, and letting go flies on level. */
  function assist(seconds: number, { turn, push }: Helm) {
    const height = flight.at.y / METRES;
    const speed = Math.max(flight.airspeed, 15);
    const wet = flight.afloat > 0.02;
    controls.flaps = 0;
    controls.boost = EASY_BOOST;
    controls.brake = easy === 'flying' ? 0 : 1;
    if (push > 0) {
      if (easy !== 'flying') hold = Math.max(height, 5);
      easy = 'flying';
    } else if (push < 0) {
      if (wet) easy = 'resting';
      else if (height < 6) easy = 'landing';
    }
    if (easy === 'landing' && wet && flight.airspeed < 22) easy = 'resting';

    // Land ahead comes first, whatever is asked for.
    let least = -Infinity;
    for (let out = 0; out <= 40; out += 2) {
      const land = ahead(out);
      if (land <= 0) continue;
      const rise = ((land + CLEARANCE - height) * METRES) / Math.max(0.4, (out * METRES) / speed);
      least = Math.max(least, rise);
    }
    if (least > -1 && easy === 'landing') {
      easy = 'flying';
      hold = Math.max(height, 5);
    }

    if (easy === 'resting') {
      controls.throttle = 0;
      controls.brake = 1;
      controls.elevator = wet && flight.airspeed < 12 ? 0.6 : 0.1;
      controls.aileron = clamp(-flight.roll * 2 - flight.rollRate, -1, 1);
      controls.rudder = keepStraight(turn);
      // Taxies in a turn, or it would never come round.
      if (turn && flight.airspeed < 5) controls.throttle = 0.12;
      return;
    }
    if (wet && easy === 'flying') {
      const way = clearWay(flight.airspeed > 12 ? 30 : 50);
      const wanted = keepStraight(turn || (way ? clamp(way * 2.5, -1, 1) : 0));
      controls.throttle = Math.abs(way) > 0.35 && flight.airspeed < 9 ? 0.25 : 1;
      controls.aileron = clamp(-flight.roll * 3 - flight.rollRate, -1, 1);
      controls.rudder = wanted;
      const nose = flight.airspeed < 27 ? 0.09 : 0.17;
      controls.elevator = clamp((nose - flight.pitch) * 6 - flight.pitchRate * 2, -1, 1);
      return;
    }

    const landing = easy === 'landing';
    const near = clamp((height - 0.4) / 3, 0, 1);
    bankTo(turn * EASY_BANK * (0.3 + 0.7 * near) * (landing ? 0.5 : 1));
    let rise: number;
    if (landing) rise = -clamp(height * METRES * 0.28 + 0.35, 0.35, 4.5);
    else if (push) {
      rise = push > 0 ? 7 : -6;
      hold = clamp(height + (rise * 0.6) / METRES, 5, EASY_HIGHEST);
      if (height > EASY_HIGHEST) rise = Math.min(rise, 0);
    } else rise = clamp((hold - height) * METRES * 0.32, -5, 6);
    rise = Math.min(Math.max(rise, least), 14);
    const wantedSpeed = landing ? 31 + 6 * near : EASY_SPEED;
    controls.throttle = clamp(0.3 + rise * 0.05 + (wantedSpeed - flight.airspeed) * 0.12, 0, 1);
    const slope = Math.asin(clamp((rise - flight.velocity.y) / speed, -0.4, 0.4));
    const { roll } = flight;
    const round = (Math.tan(clamp(roll, -1.1, 1.1)) * Math.sin(roll) * 9.81) / speed;
    // Never more than the wing can carry.
    const spare = clamp((STALL - 0.05 - flight.attack) * 8, -1, 1);
    const wanted = Math.min(clamp(slope * 1.9, -0.5, 0.5) + round, spare);
    const off = wanted - flight.pitchRate;
    balance = clamp(balance + off * 1.6 * seconds, -0.8, 0.8);
    controls.elevator = clamp(off * 1.6 + balance, -1, 1);
  }

  /** Every control as in the airplane. */
  function hands(seconds: number, helm: Helm) {
    const { turn, push, rudder, flaps = 0 } = helm;
    let { throttle = 0 } = helm;
    // After a crash the engine waits until someone has pulled the lever back.
    if (throttle < 0.15) cut = false;
    if (cut) throttle = 0;
    const reach = (from: number, to: number, pace: number) =>
      from + clamp(to - from, -pace * seconds, pace * seconds);
    // Coming back to the middle is quicker than pushing on.
    yokeRoll = reach(yokeRoll, turn, turn ? 2.6 : 5);
    yokePitch = reach(yokePitch, -push, push ? 1.8 : 4);
    // The faster the air, the heavier the controls.
    const pull = Math.min(1, (30 / Math.max(flight.airspeed, 1)) ** 2 * 1.15 + 0.04);
    const wet = flight.afloat > 0.02;
    if (wet) {
      trim = reach(trim, 0.12, 0.4);
      if (rudder) course = craft.heading;
    } else if (Math.abs(flight.roll) < 0.35)
      trim = clamp(trim + yokePitch * pull * 0.14 * seconds, -0.35, 0.5);
    controls.boost = 1;
    // Throttle closed, it settles off the step sooner than the real floats would.
    controls.brake = flight.airspeed > 6 ? clamp(0.7 - throttle * 4, 0, 0.7) : 0;
    controls.throttle = reach(controls.throttle, throttle, 0.7);
    controls.flaps = reach(controls.flaps, flaps, 0.25);
    controls.elevator = clamp(yokePitch * pull + trim, -1, 1);
    // Keys and fingers can't hold a bank the way a hand on the yoke does, so letting go keeps it,
    // and a wing that is nearly level comes level.
    if (turn || Math.abs(yokeRoll) > 0.05) bank = flight.roll + flight.rollRate * 0.25;
    if (Math.abs(bank) < 0.09) bank = 0;
    const steady =
      Math.abs(bank) < 1.1 ? clamp((bank - flight.roll) * 0.9 - flight.rollRate, -0.3, 0.3) : 0;
    controls.aileron = clamp(yokeRoll * Math.min(1, 0.25 + pull) + (turn ? 0 : steady), -1, 1);
    if (rudder !== undefined) controls.rudder = rudder;
    else if (wet) controls.rudder = keepStraight(turn);
    else controls.rudder = clamp(flight.slip * 5 - flight.yawRate * 0.3, -1, 1);
  }

  function crash() {
    const away = ({ berths: { plane } }: Harbour) =>
      Math.hypot(plane.x - craft.x, plane.z - craft.z);
    if (harbours.length === 0) return;
    moor(harbours.reduce((a, b) => (away(b) < away(a) ? b : a)).id);
    mishap = 4;
    cut = true;
  }

  /** What the plane has run into, if anything. */
  function meet(real: boolean) {
    const { at, velocity } = flight;
    const height = at.y / METRES;
    const land = groundAt(harbours, craft.x, craft.z);
    const speed = Math.hypot(velocity.x, velocity.z);
    if (land > 0 && height < land + 0.1) {
      if (real && speed > 6) return crash();
      if (height > 0.3) {
        // The easy plane is set over the hill it was too low for.
        at.y = (land + 0.4) * METRES;
        velocity.y = Math.max(velocity.y, 4);
      } else {
        // Nudged back off the beach.
        const harbour = harbours.reduce((a, b) =>
          Math.hypot(b.x - craft.x, b.z - craft.z) < Math.hypot(a.x - craft.x, a.z - craft.z)
            ? b
            : a
        );
        const off = Math.atan2(craft.z - harbour.z, craft.x - harbour.x);
        at.x += Math.cos(off) * 0.4;
        at.z += Math.sin(off) * 0.4;
        velocity.x = Math.cos(off) * 1.5;
        velocity.z = Math.sin(off) * 1.5;
      }
    }
    for (const rock of rocks) {
      const [offX, offZ] = [craft.x - rock.x, craft.z - rock.z];
      const away = Math.hypot(offX, offZ) || 1;
      if (away >= rock.radius || height > (rock.top ?? 2)) continue;
      if (real && speed > 6) return crash();
      at.x = (rock.x + (offX / away) * rock.radius) * METRES;
      at.z = (rock.z + (offZ / away) * rock.radius) * METRES;
      if (height > 0.3) velocity.y = Math.max(velocity.y, 4);
      else {
        velocity.x *= 0.95;
        velocity.z *= 0.95;
      }
    }
  }

  function fly(seconds: number, helm: Helm) {
    if (stale) write();
    const real = helm.real ?? false;
    const round = homeward();
    if (real) hands(seconds, helm);
    else assist(seconds, round ? { ...helm, turn: round } : helm);
    if (real && round && flight.afloat === 0) bankTo(round * 0.6);
    flight.step(seconds, controls, air(craft.x, craft.z, craft.y));
    const hard = flight.touch();
    if (flight.afloat === 0) course = craft.heading;
    if (hard > 0) craft.slam = clamp(hard / 4, 0.15, 1);
    read();
    if (real) {
      hold = Math.max(craft.y, 5);
      easy = craft.y > 0.4 ? 'flying' : 'resting';
      const over = Math.abs(flight.roll) > 0.6 || flight.pitch < -0.22;
      if (hard > HARDEST || (over && craft.y < 0.4)) return crash();
    }
    meet(real);
    if (!stale) read();
  }

  // ---------- By itself ----------
  /** Where to head for next on the way to the destination. */
  function waypoint(target: Destination): { x: number; z: number } {
    const harbour = find(target.harbour);
    if (!harbour) return target;
    const berth = harbour.berths.plane;
    if (final) return berth;
    const run = 45;
    const x = berth.x + Math.cos(harbour.angle) * run;
    const z = berth.z + Math.sin(harbour.angle) * run;
    const off = Math.atan2(craft.z - berth.z, craft.x - berth.x);
    const inFront = Math.abs(angleTo(off, harbour.angle)) < 0.35;
    const distance = Math.hypot(craft.x - berth.x, craft.z - berth.z);
    if (Math.hypot(craft.x - x, craft.z - z) < 9 || (inFront && distance < run + 6)) {
      final = true;
      return berth;
    }
    return { x, z };
  }

  /**
   * Flies like the airplane looks, not by its forces: whoever points at an island wants to be there,
   * and the real thing would still be on its takeoff run.
   */
  function guide(seconds: number, to: Destination): string | null {
    stale = true;
    const target = waypoint(to);
    const left = Math.hypot(target.x - craft.x, target.z - craft.z);
    if (final && left < 0.7) {
      destination = null;
      final = false;
      Object.assign(craft, { speed: 0, y: 0, pitch: 0, roll: 0, lean: 0, throttle: 0 });
      return to.harbour ?? null;
    }
    if (!to.harbour && left < 5) destination = null;
    const off = angleTo(Math.atan2(target.z - craft.z, target.x - craft.x), craft.heading);
    const low = craft.y < 0.3;
    let pace = final ? clamp(left * 0.45, 2.5, 9) : left < 40 ? 9.5 : 15;
    if (!final && low && Math.abs(off) > 1.2) pace = Math.min(pace, 9.5);
    craft.speed += clamp((pace - craft.speed) * 1.6, -6, 5.5) * seconds;

    const agility = final ? (low ? 3 : 1.4) : craft.y < 1 ? 1.1 : 0.95;
    const rate = clamp(off * 2, -1, 1) * agility * Math.min(1, craft.speed / 4);
    craft.heading += rate * seconds;

    let height = 8;
    if (final) height = Math.max(0, (left - 20) * 0.3);
    else if (craft.speed < 7.5) height = 0;
    let land = 0;
    for (let out = 0; out <= 16; out += 2) land = Math.max(land, ahead(out));
    if (!final && land > 0) height = Math.max(height, land + CLEARANCE);
    const before = craft.y;
    craft.y += clamp((height - craft.y) * 1.5, -3.2, 5) * seconds;
    if (!final && land > 0) craft.y = Math.max(craft.y, Math.min(ahead(0) + 0.6, before + 0.4));
    climbing = ((craft.y - before) / seconds) * METRES;

    const settle = 1 - Math.exp(-4 * seconds);
    const lean = clamp(Math.atan(rate * craft.speed * 0.2), -0.85, 0.85) * Math.min(1, craft.y);
    craft.roll! += (lean - craft.roll!) * settle;
    craft.lean = clamp(craft.roll! / 0.8, -1, 1);
    const flare = final && craft.y < 1.5 ? 0.09 : 0.03;
    const nose = Math.atan2(craft.y - before, craft.speed * seconds) + flare;
    craft.pitch! += (nose - craft.pitch!) * settle;
    craft.throttle = final ? 0.2 : height > craft.y + 0.5 ? 1 : 0.6;
    if (before > 0.05 && craft.y <= 0.05) craft.slam = 0.3;
    craft.x += Math.cos(craft.heading) * craft.speed * seconds;
    craft.z += Math.sin(craft.heading) * craft.speed * seconds;
    return null;
  }

  function moor(id: string) {
    const harbour = find(id);
    if (!harbour) return;
    const { x, z } = harbour.berths.plane;
    Object.assign(craft, { x, y: 0, z, heading: harbour.angle, speed: 0, lean: 0 });
    Object.assign(craft, { pitch: 0, roll: 0, throttle: 0, slam: 0 });
    Object.assign(controls, { throttle: 0, flaps: 0 });
    climbing = 0;
    destination = null;
    final = false;
    stale = true;
  }

  return {
    craft,
    get destination() {
      return destination;
    },
    step(seconds, helm) {
      if (seconds <= 0) return null;
      mishap = Math.max(0, mishap - seconds);
      craft.slam = Math.max(0, (craft.slam ?? 0) - 2 * seconds);
      if (helm.turn || helm.push || (helm.real && helm.rudder)) {
        destination = null;
        final = false;
      }
      if (destination) return guide(seconds, destination);
      fly(seconds, helm);
      return null;
    },
    goTo(next) {
      destination = next;
      final = false;
    },
    moor,
    place(next) {
      Object.assign(craft, next);
      stale = true;
    },
    near() {
      let [closest, least]: [string | null, number] = [null, 16];
      for (const { id, berths } of harbours) {
        const distance = Math.hypot(craft.x - berths.plane.x, craft.z - berths.plane.z);
        if (distance < least) [closest, least] = [id, distance];
      }
      return closest;
    },
    reading() {
      const airspeed = stale ? craft.speed * METRES : flight.airspeed;
      const degrees = (craft.heading * 180) / Math.PI + 90;
      return {
        airspeed: airspeed * 2.237,
        altitude: craft.y * METRES * 3.281,
        climb: climbing * 196.85,
        heading: ((degrees % 360) + 360) % 360,
        throttle: craft.throttle ?? 0,
        flaps: controls.flaps,
        slip: stale ? 0 : clamp(flight.slip * 5, -1, 1),
        stall: !stale && craft.y > 0.1 && flight.attack > STALL - 0.055,
        afloat: stale ? craft.y < 0.05 : flight.afloat > 0,
        mishap: mishap > 0,
      } satisfies PlaneReading;
    },
  };
}
