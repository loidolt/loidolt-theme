import {
  attackFor,
  createFlight,
  INCIDENCE,
  STALL,
  type Controls,
  type Vector,
} from './world-flight.js';
import { airOf, roomwardOf, inwardOf, leftOf, type Waters } from './world-lake.js';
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
  type Surfaces,
} from './world-pilot.js';

/**
 * Metres to a unit of the world. Distances are short in this tiny world, while the plane is drawn
 * about twice as large, at some two metres to the unit.
 */
export const METRES = 5;
/**
 * Seconds of flight to a second on screen. Next to its own size the plane would otherwise crawl and
 * fall as if it weighed nothing, just as film of a model does until it is played faster. The
 * instruments and the turns stay those of the real airplane.
 */
export const PACE = 1.6;
/** How far past the water the plane may fly before it comes round, in units, with nothing there. */
const AIRSPACE = 320;
/** Units beyond the shore from which it turns back whichever way it goes. */
const BEYOND = 12;
/** How close to the shore it comes round when it only taxies. */
const SHALLOWS = 5;

export type Air = (x: number, z: number, height: number) => Vector;
const STILL: Air = () => ({ x: 0, y: 0, z: 0 });

/** Drag that easy flying adds, so that the speed answers to the lever within a few seconds. */
const SPOIL = 0.045;
/** Metres per second: the speeds it climbs and glides at when nobody pulls or pushes, and the least it lets happen. */
const [CLIMBING, GLIDING, SLOWEST] = [41, 37, 33];
/** Between these the lever only sets the speed. With less it comes down, and with more it climbs. */
const CRUISE = [0.45, 0.78];
/** Units: by itself it climbs no higher than this. */
const HIGH = 24;
const EASY_BOOST = 2.4;
const EASY_BANK = 1.03;
/** As much power as it taxies with. Any more is a takeoff. */
const TAXI_POWER = 0.6;
/** Units: the height it levels off at, and the one from which down means landing. */
const LEVEL = 5;
const LOW = 7;
const EASY_HIGHEST = 70;
const CLEARANCE = 3.4;
/** Units: how high the woods around the lake stand. */
const WOODS = 6;
/** Units: the least height for coming round at the shore, and the least power for it. */
const SAFE = 10;
const ROUND_POWER = 0.7;
/** Coming down faster than this, in metres per second, or flying into land, ends in a crash. */
const HARDEST = 5.5;

/** Flies a Cessna 195: by its controls, with help, or by itself to wherever someone pointed. */
export function createPlanePilot(
  harbours: Harbour[],
  sea: Waters,
  rocks: Rock[] = [],
  air: Air = STILL
): Pilot {
  const surfaces: Surfaces = { aileron: 0, elevator: 0, rudder: 0, flaps: 0 };
  const craft: Craft = {
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    speed: 0,
    lean: 0,
    pitch: 0,
    roll: 0,
    surfaces,
  };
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
  /** Whether a climb or a descent has just been let go of, and there is no height to hold yet. */
  let levelling = false;
  /** The yoke moves to where it is asked to be, and the trim follows someone who keeps pulling. */
  let [yokeRoll, yokePitch, trim, balance] = [0, 0, 0, 0];
  /** How much more nose up it takes than expected, and how fast it rose a moment ago. */
  let [missing, rose] = [0, 0];
  /** The power lever, which stays where it was put. */
  let lever = 0;
  /** The climb and the bank that easy mode is after. */
  let [sinking, leaning] = [0, 0];
  /** The nose the yoke was let go with, and the speed and power that belong to it. */
  let [nose, trimSpeed, trimPower] = [0, 0, 0];
  /** The power it has got used to. */
  let settled = 0;
  /** The air as the plane feels it. */
  const felt = { x: 0, y: 0, z: 0 };
  let mishap = 0;
  let cut = false;
  /** The bank the yoke was let go in. */
  let bank = 0;
  /** The way it was last pointed on the water. */
  let course = 0;
  let turning = false;
  /** The side to which it comes round at the edge, or 0, and whether that is under way. */
  let homing = 0;
  let rounding = false;
  let climbing = 0;

  const find = (id: string | undefined) => harbours.find((harbour) => harbour.id === id);

  /** Height of the land at a point. */
  const landAt = (x: number, z: number) =>
    Math.max(groundAt(harbours, x, z), sea.shore?.heightAt(x, z) ?? 0);
  /** Height of whatever stands at a point. */
  function obstacle(x: number, z: number) {
    const shore = sea.shore?.heightAt(x, z) ?? 0;
    let top = Math.max(landAt(x, z), shore > 0.9 ? shore + WOODS : 0);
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
  /**
   * The edge of the airspace, where the plane brings itself round. Once begun, a turn goes on to the
   * same side until the plane points back at the open water. Gives the side, 0 to fly straight on,
   * or null to leave the turns to whoever flies.
   */
  function homeward(real: boolean): number | null {
    // A turn takes this much, in a bank of 45 degrees or as tight as easy mode makes it.
    const banked = flight.airspeed ** 2 / 9.81 / METRES;
    const room = real ? banked : Math.max(20, banked * 0.55);
    const wet = flight.afloat > 0;
    if (wet && flight.airspeed < 11) {
      // Taxiing it turns on the spot, so whoever steers has the water almost up to the beach.
      const home = angleTo(inwardOf(sea, craft.x, craft.z), craft.heading);
      if (leftOf(sea, craft.x, craft.z) > SHALLOWS || Math.abs(home) < 1.3) homing = 0;
      else homing ||= Math.sign(home) || 1;
      return homing || null;
    }
    const leftAt = wet && sea.shore ? leftOf : airOf;
    const left = leftAt(sea, craft.x, craft.z);
    if (!sea.shore) {
      const home = angleTo(inwardOf(sea, craft.x, craft.z), craft.heading);
      if (homing ? Math.abs(home) < 0.6 : left > -AIRSPACE || Math.abs(home) < 0.6) homing = 0;
      else homing ||= Math.sign(home) || 1;
      return homing || null;
    }
    // Close to the water it has to climb before it can bank, and on it, to slow down or take off.
    const low = 1 - clamp((flight.at.y / METRES - 0.4) / 3, 0, 1);
    const straight = craft.speed * (0.8 + low * 0.9);
    // Nowhere near the end of it, which is where it nearly always is.
    if (!homing && left > straight + room * 2 + 12) return null;
    const home = angleTo(roomwardOf(sea, craft.x, craft.z, !wet), craft.heading);
    /** With a turn held it would only circle out here, further and further from the water. */
    const back = left < 0 ? 0 : null;
    if (Math.abs(home) < 0.6) homing = 0;
    if (homing || Math.abs(home) < 0.6) return homing || back;
    if (left < -BEYOND) return (homing = Math.sign(home) || 1);
    const airAt = (out: number, aside: number) => {
      const [alongX, alongZ] = [Math.cos(craft.heading), Math.sin(craft.heading)];
      return leftAt(
        sea,
        craft.x + alongX * out - alongZ * aside,
        craft.z + alongZ * out + alongX * aside
      );
    };
    if (airAt(straight + room, 0) > left - 1) return back;
    /** The least room that a turn leaves which begins now, until it leads back. */
    const leaves = (side: number) => {
      let least = Math.min(airAt(straight / 2, 0), airAt(straight, 0));
      const whole = side * home > 0 ? Math.abs(home) : Math.PI * 2 - Math.abs(home);
      for (let turned = 0.4; turned < whole; turned += 0.4) {
        const [out, aside] = [Math.sin(turned) * room, (1 - Math.cos(turned)) * room];
        least = Math.min(least, airAt(straight + out, aside * side));
      }
      return least;
    };
    const near = Math.sign(home) || 1;
    const [one, other] = [leaves(near), leaves(-near)];
    // Whoever still has room for a turn to either side goes on.
    if (Math.max(one, other) > (wet ? 10 : real ? 5 : 7)) return back;
    return (homing = one > other - 6 ? near : -near);
  }

  /**
   * Brings the real plane round, with the controls out of the pilot's hands for that long. `before`
   * is the power it had until now.
   */
  function comeRound(seconds: number, side: number, before: number) {
    if (!rounding) [balance, missing, rose] = [controls.elevator, 0, climbing];
    rounding = true;
    bankTo(side * (sea.shore ? 0.78 : 0.6));
    const speed = Math.max(flight.airspeed, 15);
    // It climbs by what the engine has to spare, and by the speed it can do without.
    const spare = speed * flight.surplus + (speed - SLOWEST - 6) * 0.5;
    // Low over a slope on its way round, it gets all of the power, whatever was set.
    const height = flight.at.y / METRES;
    const room = speed ** 2 / 9.81 / METRES;
    let least = -Infinity;
    for (let out = 0; out <= 60; out += 4) {
      const land = ahead(out, (side * out) / room / 2);
      if (land <= 0) continue;
      const rise = ((land + CLEARANCE - height) * METRES) / Math.max(1, (out * METRES) / speed);
      least = Math.max(least, rise);
    }
    if (least > spare - 1) controls.throttle = Math.min(1, before + 0.7 * seconds);
    pitchFor(seconds, clamp(Math.max(spare, Math.min(least, spare + 3)), -4, 8), speed);
    // Handed back with the wings coming level, trimmed for level flight as fast as it is by then.
    bank = 0;
    turning = true;
    course = craft.heading;
    nose = attackFor(1, speed, controls.flaps);
    [trimSpeed, trimPower] = [flight.airspeed, controls.throttle];
  }

  function read() {
    const { at, velocity } = flight;
    craft.x = at.x / METRES;
    craft.y = Math.max(0, at.y / METRES);
    craft.z = at.z / METRES;
    craft.heading += angleTo(flight.heading, craft.heading);
    craft.speed = (Math.hypot(velocity.x, velocity.z) * PACE) / METRES;
    craft.pitch = flight.pitch;
    craft.roll = flight.roll;
    craft.lean = clamp(flight.roll / 0.8, -1, 1);
    craft.throttle = controls.throttle;
    climbing = velocity.y;
  }
  function write() {
    const speed = (craft.speed * METRES) / PACE;
    flight.put({
      at: { x: craft.x * METRES, y: craft.y * METRES, z: craft.z * METRES },
      heading: craft.heading,
      pitch: craft.pitch,
      roll: craft.roll,
      speed,
      climb: craft.y > 0.05 ? climbing : 0,
    });
    hold = Math.max(craft.y, LEVEL);
    easy = craft.y > 0.1 ? 'flying' : 'resting';
    [sinking, leaning] = [climbing, craft.roll ?? 0];
    // Whoever takes over from the autopilot gets the power it flew with.
    if (craft.y > 0.1) lever = craft.throttle || Math.max(lever, 0.5);
    [yokeRoll, yokePitch, trim, balance] = [0, 0, 0, 0];
    [missing, rose] = [0, climbing];
    levelling = false;
    homing = 0;
    rounding = false;
    bank = craft.roll ?? 0;
    nose = craft.pitch ?? 0;
    course = craft.heading;
    turning = Math.abs(bank) > 0.12;
    stale = false;
  }

  /** Banks to an angle, with feet on the rudder. */
  function bankTo(wanted: number) {
    controls.aileron = clamp((wanted - flight.roll) * 3.2 - flight.rollRate * 0.9, -1, 1);
    controls.rudder = clamp(flight.slip * 5 - flight.yawRate * 0.4 + controls.aileron * 0.1, -1, 1);
  }

  /**
   * The wind reaches it softened. Gusts are as small as everything else in this world, so the plane
   * is through one in a moment, where the real one takes seconds; and a real wind would carry it
   * past an island before someone has turned round.
   */
  function feel(seconds: number, real: boolean) {
    const wind = air(craft.x, craft.z, craft.y);
    const most = real ? 18 : 5;
    const share = most / (most + Math.hypot(wind.x, wind.z));
    const settle = 1 - Math.exp(-seconds / (real ? 0.9 : 1.6));
    felt.x += (wind.x * share - felt.x) * settle;
    felt.y += (wind.y * (real ? 0.6 : 0.25) - felt.y) * settle;
    felt.z += (wind.z * share - felt.z) * settle;
    return felt;
  }

  /** A turn sets a new course, until the wings are level after it. */
  function comeAbout(asked: boolean) {
    turning = asked || (turning && Math.abs(flight.roll) > 0.12);
    if (turning) course = craft.heading;
  }

  /** The bank that keeps it pointing where it was left, against the wind and the engine. */
  function onCourse(most: number) {
    return clamp(angleTo(course, craft.heading) * 1.6, -most, most);
  }

  /**
   * Under power at low speed the propeller pulls the nose to the left. The course drifts with it
   * until someone holds against it.
   */
  function pullLeft(seconds: number, much: number) {
    course -= much * controls.throttle ** 2 * clamp((44 - flight.airspeed) / 14, 0, 1) * seconds;
  }

  /** Rudder on the water: it turns when it is slow, and holds or corrects its course at speed. */
  function keepStraight(turn: number, seconds: number) {
    // The water rudders turn it on the spot while it taxies. Under takeoff power, holding against
    // the pull must not swerve it off to the other side.
    if (turn && flight.airspeed < 11 && lever <= TAXI_POWER) {
      course = craft.heading;
      return turn;
    }
    if (turn)
      course =
        craft.heading + clamp(angleTo(course, craft.heading) + turn * 0.12 * seconds, -0.3, 0.3);
    return clamp(angleTo(course, craft.heading) * 4 - flight.yawRate * 3, -1, 1);
  }

  /** What was asked for is reached gradually: there is a ton and a half to move. */
  const weigh = (from: number, to: number, slowness: number, seconds: number) =>
    from + (to - from) * (1 - Math.exp(-seconds / slowness));

  /** Points the nose so that the plane climbs at `rise` metres per second, in a turn as well. */
  function pitchFor(seconds: number, rise: number, speed: number) {
    // The nose goes straight to where the plane flies as asked, and the plane follows it there.
    // Chasing the climb itself would overshoot, because the wing answers later than the nose.
    const roll = clamp(flight.roll, -1.1, 1.1);
    const round = (Math.tan(roll) * Math.sin(roll) * 9.81) / speed;
    const carrying = attackFor(1 / Math.cos(roll), speed, controls.flaps, controls.grip);
    const path = Math.asin(clamp((rise - felt.y) / speed, -0.4, 0.4));
    // What the propeller blows over the wing, and the like, shows in how it flies just now.
    const load = 1 + (flight.velocity.y - rose) / seconds / 9.81;
    rose = flight.velocity.y;
    const expected = attackFor(load / Math.cos(roll), speed, controls.flaps, controls.grip);
    const off = clamp(flight.attack - INCIDENCE - expected, -0.1, 0.1);
    missing = weigh(missing, off, 0.5, seconds);
    const aim = path + (carrying + missing) * Math.cos(roll);
    // Never more than the wing can carry.
    const spare = clamp((STALL - 0.05 - flight.attack) * 8, -1, 1);
    const wanted = Math.min(clamp((aim - flight.pitch) * 3, -0.5, 0.5) + round, spare);
    const late = wanted - flight.pitchRate;
    balance = clamp(balance + late * 1.6 * seconds, -0.8, 0.8);
    controls.elevator = clamp(late * 1.6 + balance, -1, 1);
  }

  /**
   * Power takes off and flies on level, up and down climb and sink, and without power it comes
   * down, flares and settles on the water by itself.
   */
  function assist(seconds: number, { turn, push, rudder = 0 }: Helm) {
    // As on a yoke: forward lowers the nose and back raises it.
    const pull = -push;
    const height = flight.at.y / METRES;
    const speed = Math.max(flight.airspeed, 15);
    const wet = flight.afloat > 0.02;
    controls.grip = 1;
    // Too close to the shore to land, it goes round again.
    if (homing && !wet) easy = 'flying';
    else if (easy === 'flying') {
      if (lever < 0.28 || (lever < 0.42 && height < LOW)) easy = wet ? 'resting' : 'landing';
    } else if (lever > (wet ? TAXI_POWER : 0.45)) {
      // Only the lever decides: on the water it taxies until there is real power.
      easy = 'flying';
      hold = Math.max(height, LEVEL);
    }
    if (easy === 'landing' && wet && flight.airspeed < 22) easy = 'resting';
    // Skimming over the water at the shore it stops, instead of trying to get up in time.
    if (homing && wet) easy = 'resting';

    // Land ahead comes first, whatever is asked for.
    let least = -Infinity;
    for (let out = 0; out <= 40; out += 2) {
      const land = ahead(out);
      if (land <= 0) continue;
      const rise = ((land + CLEARANCE - height) * METRES) / Math.max(0.4, (out * METRES) / speed);
      least = Math.max(least, rise);
    }
    const over = least > -1;

    if (easy === 'resting') {
      [sinking, leaning] = [0, 0];
      controls.boost = 1;
      controls.flaps = 0;
      // Faster than it can turn on the water, it has to slow down first where the lake ends.
      const slowing = homing && flight.airspeed >= 11;
      controls.brake = lever > 0.05 && !slowing ? 0 : 1;
      controls.spoil = 0;
      settled = lever;
      // With a little power it taxies, and in a turn, or it would never come round.
      const steer = turn || rudder;
      controls.throttle = slowing ? 0 : Math.max(lever, steer && flight.airspeed < 5 ? 0.12 : 0);
      controls.elevator = clamp((wet && flight.airspeed < 12 ? 0.6 : 0.1) + pull * 0.4, -1, 1);
      controls.aileron = clamp(-flight.roll * 2 - flight.rollRate, -1, 1);
      controls.rudder = keepStraight(steer, seconds);
      return;
    }
    if (wet && easy === 'flying') {
      const way = clearWay(flight.airspeed > 12 ? 30 : 50);
      pullLeft(seconds, 0.02);
      const wanted = keepStraight(turn || rudder, seconds);
      controls.boost = pull < 0 ? 1.3 : EASY_BOOST;
      controls.flaps = 0;
      controls.brake = 0;
      controls.spoil = 0;
      const most = Math.abs(way) > 0.35 && flight.airspeed < 9 ? 0.25 : lever;
      controls.throttle = weigh(controls.throttle, most, 0.3, seconds);
      settled = controls.throttle;
      controls.aileron = clamp(-flight.roll * 3 - flight.rollRate, -1, 1);
      controls.rudder = turn || rudder || !way ? wanted : clamp(way * 2.5, -1, 1);
      if (way) course = craft.heading;
      // Held down it stays on the water, however fast it gets.
      const nose = pull < 0 ? 0.02 : (flight.airspeed < 27 ? 0.09 : 0.17) + pull * 0.04;
      controls.elevator = clamp((nose - flight.pitch) * 6 - flight.pitchRate * 2, -1, 1);
      sinking = 0;
      return;
    }

    const landing = easy === 'landing';
    const power = homing ? Math.max(lever, ROUND_POWER) : lever;
    const near = clamp((height - 0.4) / 3, 0, 1);
    comeAbout(Boolean(turn || rudder));
    pullLeft(seconds, 0.004);
    const bank = turn * EASY_BANK * (0.25 + 0.75 * near) || rudder * 0.25 || onCourse(0.25);
    leaning = weigh(leaning, bank, 0.25, seconds);
    bankTo(leaning);
    controls.rudder = clamp(controls.rudder + rudder * 0.6, -1, 1);
    // The wing carries more in a steep turn than the real one could.
    const steep = Math.min(1, Math.abs(flight.roll) / 0.8);
    controls.grip = 1 + 0.9 * steep;
    // A turn costs speed, but someone who isn't a pilot shouldn't sink into the water for it.
    const slow = clamp((40 - flight.airspeed) / 6, 0, 1);
    controls.boost = over ? 2.4 : 1.7 - 0.5 * power + steep * (1.1 * (1 - power) + slow);
    controls.brake = 1;
    controls.spoil = SPOIL;
    controls.throttle = weigh(controls.throttle, over ? 1 : power, 0.3, seconds);
    controls.flaps = weigh(controls.flaps, landing && height < 9 && !over ? 1 : 0, 1.5, seconds);

    // What the engine gives beyond what the air takes can only become height or speed. This is how
    // fast it goes up or down if the speed is to stay what it should be.
    const energy = (kept: number, firmly: number) =>
      speed * flight.surplus + (flight.airspeed - kept) * firmly;
    // How far the power is from what the plane has got used to.
    const surge = controls.throttle - settled;
    settled = weigh(settled, controls.throttle, 2.5, seconds);
    let rise: number;
    if (pull) {
      rise = pull * (landing ? 9 : 7.5);
      levelling = true;
      if (height > EASY_HIGHEST) rise = Math.min(rise, 0);
    } else if (landing) {
      rise = -clamp(-energy(GLIDING, 0.8), clamp(3 - surge * 6, 3, 6), 8);
    } else {
      // It levels off first and keeps the height it has then: going back to one it has passed is
      // what would make the nose swing.
      if (levelling) hold = clamp(height, LEVEL, EASY_HIGHEST);
      if (Math.abs(flight.velocity.y) < 0.4) levelling = false;
      const level = clamp((hold - height) * METRES * 0.4, -5, 6);
      const [low, high] = CRUISE;
      const free = clamp(Math.max(low - power, power - high) / 0.12, 0, 1);
      const powered = clamp(energy(power > high ? CLIMBING : GLIDING, 0.5), -7, 6);
      const ceiling = clamp((HIGH - height) / 6, 0, 1);
      rise = level + ((powered > 0 ? powered * ceiling : powered) - level) * free;
      // Trimmed for the power it had, the nose drops when that goes, and comes up when it is back.
      rise += clamp(surge * 10, -5, 3) * (1 - free);
      if (free > 0 || Math.abs(surge) > 0.06) levelling = true;
    }
    // A height that the engine can't hold is not held, and a climb ends when the speed is gone.
    if (pull || !landing) rise = Math.min(rise, energy(SLOWEST, 1));
    if (homing && height < SAFE) rise = Math.max(rise, Math.min((SAFE - height) * METRES * 0.4, 6));
    // Whatever is asked for, it meets the water softly.
    if (pull || landing) rise = Math.max(rise, -Math.max(0.3, (height * METRES - 1) * 0.24 + 0.3));
    sinking = weigh(sinking, rise, near < 1 ? 0.15 : 0.35, seconds);
    rise = Math.min(Math.max(sinking, least), 14);
    pitchFor(seconds, rise, speed);
  }

  /** Every control as in the airplane. */
  function hands(seconds: number, helm: Helm) {
    const { turn, push, rudder, flaps = 0 } = helm;
    let throttle = lever;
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
      nose = Math.max(flight.pitch, 0.1);
    } else if (push && Math.abs(flight.roll) < 0.35)
      trim = clamp(trim + yokePitch * pull * 0.14 * seconds, -0.35, 0.5);
    controls.boost = controls.grip = 1;
    controls.spoil = 0;
    // Throttle closed, it settles off the step sooner than the real floats would.
    controls.brake = flight.airspeed > 6 ? clamp(0.7 - throttle * 4, 0, 0.7) : 0;
    controls.throttle = reach(controls.throttle, throttle, 0.7);
    controls.flaps = reach(controls.flaps, flaps, 0.25);
    // The same goes for the nose, unless the wing is about to stall.
    if (wet || push || Math.abs(yokePitch) > 0.05) {
      if (!wet) nose = flight.pitch + flight.pitchRate * 0.3;
      [trimSpeed, trimPower] = [flight.airspeed, controls.throttle];
    }
    // It is trimmed for the speed it had: with less of that, or less power, the nose goes down.
    const slower = (flight.airspeed - trimSpeed) * 0.012;
    const trimmed = nose + clamp(slower + (controls.throttle - trimPower) * 0.08, -0.22, 0.12);
    const held = !wet && !push && flight.attack < STALL - 0.06;
    if (held) trim = clamp(trim + (trimmed - flight.pitch) * 0.9 * seconds, -0.35, 0.5);
    const hold = held
      ? clamp((trimmed - flight.pitch) * 2.4 - flight.pitchRate * 0.9, -0.3, 0.3)
      : 0;
    controls.elevator = clamp(yokePitch * pull + trim + hold, -1, 1);
    // Keys and fingers can't hold a bank the way a hand on the yoke does, so letting go keeps it,
    // and a wing that is nearly level comes level.
    if (turn || Math.abs(yokeRoll) > 0.05) bank = flight.roll + flight.rollRate * 0.25;
    if (Math.abs(bank) < 0.09) bank = 0;
    if (!wet) comeAbout(Boolean(turn || rudder || bank));
    if (!wet) pullLeft(seconds, 0.008);
    const wanted = bank || onCourse(0.2);
    const steady =
      Math.abs(bank) < 1.1 ? clamp((wanted - flight.roll) * 1.4 - flight.rollRate, -0.4, 0.4) : 0;
    controls.aileron = clamp(yokeRoll * Math.min(1, 0.25 + pull) + (turn ? 0 : steady), -1, 1);
    if (rudder !== undefined) controls.rudder = rudder;
    else if (wet) {
      pullLeft(seconds, 0.022);
      controls.rudder = keepStraight(turn, seconds);
    } else {
      // Left and right are aileron and rudder together.
      controls.rudder = clamp(yokeRoll * 0.2 + flight.slip * 5 - flight.yawRate * 0.3, -1, 1);
    }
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
    const land = landAt(craft.x, craft.z);
    const speed = Math.hypot(velocity.x, velocity.z);
    if (land > 0 && height < land + 0.1) {
      if (real && speed > 6) return crash();
      if (height > 0.3) {
        // The easy plane is set over the hill it was too low for.
        at.y = (land + 0.4) * METRES;
        velocity.y = Math.max(velocity.y, 4);
      } else {
        // Nudged back off the beach.
        let off = inwardOf(sea, craft.x, craft.z);
        if (leftOf(sea, craft.x, craft.z) >= 0 && harbours.length > 0) {
          const { x, z } = harbours.reduce((a, b) =>
            Math.hypot(b.x - craft.x, b.z - craft.z) < Math.hypot(a.x - craft.x, a.z - craft.z)
              ? b
              : a
          );
          off = Math.atan2(craft.z - z, craft.x - x);
        }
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

  /** Flies on, in steps that are short enough to answer well when frames are few. */
  function fly(seconds: number, helm: Helm) {
    lever = clamp(helm.throttle ?? lever + (helm.power ?? 0) * 0.6 * seconds, 0, 1);
    const steps = Math.ceil((seconds * PACE) / 0.03);
    for (let index = 0; index < steps; index += 1) advance((seconds * PACE) / steps, helm);
  }
  function advance(seconds: number, helm: Helm) {
    if (stale) write();
    const real = helm.real ?? false;
    const round = homeward(real);
    // It needs some height to bank, so it isn't held down for that long either.
    const push = real ? helm.push : Math.min(0, helm.push);
    const steered = round !== null ? { ...helm, turn: round, push, rudder: undefined } : helm;
    if (!real) assist(seconds, steered);
    else if (round !== null && flight.afloat === 0) {
      const [trimmed, before] = [trim, controls.throttle];
      hands(seconds, helm);
      trim = trimmed;
      comeRound(seconds, round, before);
    } else {
      hands(seconds, flight.airspeed < 11 ? steered : helm);
      rounding = false;
    }
    flight.step(seconds, controls, feel(seconds, real));
    const hard = flight.touch();
    if (hard > 0) craft.slam = clamp(hard / 4, 0.15, 1);
    read();
    if (real) {
      hold = Math.max(craft.y, LEVEL);
      [sinking, leaning] = [climbing, flight.roll];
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
    climbing = ((craft.y - before) / seconds) * (METRES / PACE);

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

  /** Moves the parts to be drawn, without the twitches of whoever is helping to fly. */
  function deflect(seconds: number, to: Surfaces) {
    for (const part of ['aileron', 'elevator', 'rudder', 'flaps'] as const) {
      surfaces[part] = weigh(surfaces[part], to[part], part === 'flaps' ? 0.6 : 0.09, seconds);
    }
  }

  function moor(id: string) {
    const harbour = find(id);
    if (!harbour) return;
    const { x, z } = harbour.berths.plane;
    Object.assign(craft, { x, y: 0, z, heading: harbour.angle, speed: 0, lean: 0 });
    Object.assign(craft, { pitch: 0, roll: 0, throttle: 0, slam: 0 });
    Object.assign(controls, { throttle: 0, flaps: 0 });
    climbing = lever = 0;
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
      const { turn, push, power, throttle, rudder } = helm;
      if (turn || push || power || rudder || throttle !== undefined) {
        destination = null;
        final = false;
      }
      if (destination) {
        const { roll = 0, pitch = 0, heading } = craft;
        const reached = guide(seconds, destination);
        // Nobody holds these controls, so they are read off from how it moves.
        deflect(seconds, {
          aileron: clamp((craft.roll! - roll) / seconds, -1, 1),
          elevator: clamp((craft.pitch! - pitch) / seconds, -1, 1),
          rudder: craft.y < 0.1 ? clamp(angleTo(craft.heading, heading) / seconds, -1, 1) : 0,
          flaps: final ? 1 : 0,
        });
        return reached;
      }
      fly(seconds, helm);
      // In a turn that is held the real controls are nearly back in the middle. Someone who presses
      // a key wants to see it do something, so what is asked for shows as well.
      const { aileron, elevator, flaps } = controls;
      deflect(seconds, {
        aileron: clamp(aileron * 0.6 + turn * 0.7, -1, 1),
        elevator: clamp(elevator * 0.5 - push * 0.75, -1, 1),
        rudder: clamp(controls.rudder * 0.6 + turn * 0.6 + (rudder ?? 0) * 0.5, -1, 1),
        flaps,
      });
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
      const airspeed = stale ? (craft.speed * METRES) / PACE : flight.airspeed;
      const degrees = (craft.heading * 180) / Math.PI + 90;
      return {
        airspeed: airspeed * 2.237,
        altitude: craft.y * METRES * 3.281,
        climb: climbing * 196.85,
        heading: ((degrees % 360) + 360) % 360,
        pitch: ((craft.pitch ?? 0) * 180) / Math.PI,
        roll: ((craft.roll ?? 0) * 180) / Math.PI,
        throttle: stale ? (craft.throttle ?? 0) : lever,
        flaps: controls.flaps,
        slip: stale ? 0 : clamp(flight.slip * 5, -1, 1),
        stall: !stale && craft.y > 0.1 && flight.attack > STALL - 0.055,
        afloat: stale ? craft.y < 0.05 : flight.afloat > 0,
        mishap: mishap > 0,
        homing: !stale && homing !== 0,
      } satisfies PlaneReading;
    },
  };
}
