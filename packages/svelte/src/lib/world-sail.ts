import { angleTo, clamp } from './world-pilot.js';
import type { Craft, Helm as Hands } from './world-pilot.js';

type Helm = Hands & {
  /** How far out the sheets are, 0 in to 1 out. Without it they trim themselves. */
  sheet?: number;
};

/**
 * How the boat moves under sail. The forces are those of a real keelboat of about seven metres,
 * worked out in metres, newtons and seconds; only `SCALE` and `HASTE` make it a boat of this world.
 */

/** Units of the world a second for each metre a second: distances here are short, so it is quick. */
const SCALE = 2.4;
/** How much sooner than a real boat it gathers way and loses it. */
const HASTE = 2.2;
/** Half the density of air times the area of the sails, and kilograms with the water it drags. */
const SAILS = 0.6 * 24;
const MASS = 1650;
/** Lift of the sails at its most, and drag of them at rest, by their lift, and square to the wind. */
const LIFT = 1.45;
const DRAG = { rest: 0.07, lift: 0.07, square: 1.15 };
/** The angle to the wind at which the sails pull best, and the least at which they fill. */
const ATTACK = 0.3;
const FILLS = 0.07;
/** Closer to the wind on deck than this, in radians, the jib folds; it is full a little further off. */
const POINTS = { least: 0.31, full: 0.46 };
/** As far as the boom goes out: the shrouds stop it. */
const OUT = 1.45;
const IN = 0.1;
/** Drag of the hull: at a crawl, of its skin, and of the wave it makes, which it can't easily outrun. */
const HULL = { slow: 80, skin: 14, wave: 330, pace: 3, steep: 5, most: 1450 };
/** What the keel holds against, for each metre a second forward and sideways, and at rest. */
const KEEL = { bite: 1900, rest: 500, cost: 0.9 };
/** The keel's weight against the sails: heel is where the two are even. */
const UPRIGHT = { arm: 4.6, righting: 13200 };
/** The heel at which sail is taken in, and beyond which it doesn't go, in radians. */
const HEEL = { reef: 0.38, most: 0.62 };
/** The least of the sail that is left when it is reefed. */
const REEFED = 0.35;
/** The breeze that is always there, how much more a storm adds, and how soon that is reached. */
const BREEZE = { least: 3.8, more: 8.4, over: 11 };
/** Seconds for things to follow: gusts, the boom, the sheets, the heel, the rudder and the hull. */
const ANSWER = {
  gust: 0.9,
  boom: 0.22,
  sheet: 0.45,
  heel: 0.45,
  reef: 1.2,
  rudder: 0.16,
  hull: 0.36,
};
/** What a slope of the water does to it, as under motor. */
const SURF = 5;
/** How hard the backed sails work with the sheets held out, and the sternway that comes of it. */
const BACK = { grip: 420, pace: 1.4 };
/** Speed of the motor, and of the boat to windward and elsewhere in a good wind. */
const PACES = { motor: 8.2, upwind: 3.4, free: 7.4 };
/** Units it stays on one tack at least, unless something is in the way. */
const HOLD = 14;
/** How fast it turns at speed, and with none, when a backed jib pushes the bow round. */
const TURN = { most: 1.1, least: 0.42 };
/** Closer to the wind than this it doesn't sail. */
const NO_GO = 0.62;
/** How far the bow falls off from there before it is left to itself, for the sails to pull. */
const CLEAR = 1.2;
/** The boom swings over no faster than this, in radians a second, and heels the boat as it does. */
const SWING = { most: 5, heel: 0.13 };
/** The angle to the wind it beats at, when it finds its own way. */
const BEAT = 0.77;
/** Steps are never longer than this. */
const STEP = 1 / 60;
/** The wind when nobody says what it is: west-southwest, as in `world-wind.ts`. */
const UNKNOWN = { x: 0.94, z: -0.34 };

export type PointOfSail = 'head to wind' | 'close-hauled' | 'reach' | 'broad reach' | 'run';

/** What the rig looks like, and what there is to tell about it. */
export interface SailState {
  /** Radians from midships, positive to starboard. */
  boom: number;
  jib: number;
  /** How much of the sails is up, 0 to 1. */
  hoist: number;
  /** How full the sails are, and how much they flap, 0 to 1. */
  fill: number;
  flutter: number;
  /** Radians, positive with the starboard side down, like `Craft.roll`. */
  heel: number;
  /** How much of the sail has been taken in, 0 to 1. */
  reef: number;
  /** How far the sheets are out, 0 to 1. */
  sheet: number;
  /** The wind on deck: metres a second, and where from, radians off the bow, positive starboard. */
  apparent: { speed: number; from: number };
  /** Where the wind itself comes from, off the bow. */
  wind: { speed: number; from: number };
  point: PointOfSail;
  /** Head to wind without way on. The bow falls off by itself. */
  stuck: boolean;
}

const follow = (seconds: number, time: number) => 1 - Math.exp(-seconds / time);

/** Lift and drag of the sails at an angle to the wind. */
function foil(angle: number) {
  const full = clamp((angle - FILLS * 0.4) / FILLS, 0, 1);
  const rise = Math.min(1, angle / ATTACK);
  // Past its best the flow lets go, and what is left is more and more a parachute.
  const stall = clamp((angle - ATTACK) / 0.5, 0, 1);
  const lift =
    angle < ATTACK
      ? LIFT * Math.sin((rise * Math.PI) / 2)
      : LIFT * (1 - stall) + stall * 1.05 * Math.max(0, Math.sin(2 * angle));
  const square = Math.sin(Math.min(angle, Math.PI / 2)) ** 2 * stall;
  return {
    full,
    lift: lift * full,
    drag: DRAG.rest + DRAG.lift * lift * lift * full * (1 - stall) + DRAG.square * square,
  };
}

/** A weather report made fit to sail in: never quite calm, and never more than the boat can take. */
export const breeze = (speed: number) =>
  BREEZE.least + BREEZE.more * (1 - Math.exp(-speed / BREEZE.over));

export function createSail() {
  const state: SailState = {
    boom: 0,
    jib: 0,
    hoist: 1,
    fill: 0,
    flutter: 0,
    heel: 0,
    reef: 0,
    sheet: 1,
    apparent: { speed: 0, from: 0 },
    wind: { speed: 0, from: 0 },
    point: 'reach',
    stuck: false,
  };
  /** The wind the boat feels, after the gusts have been taken the edge off. */
  const air = { x: UNKNOWN.x, z: UNKNOWN.z, speed: NaN };
  /** How far the sheets are let go, when they trim themselves: 0 trimmed, 1 all the way. */
  let slack = 1;
  let rudder = 0;
  /** The side the boom is on: 1 starboard. */
  let side = 1;
  /** The side to which the bow falls off when it is stuck. */
  let falls = 1;
  /** Which way it is beating: the wind on this side, or 0 when it isn't. */
  let tack = 0;
  /** Where it last came about. */
  const turned = { x: NaN, z: NaN };

  /** Takes in the wind. `move` does so by itself; under engine it keeps `course` up to date. */
  function feel(seconds: number, wind: { x: number; z: number } | undefined) {
    const real = wind ? Math.hypot(wind.x, wind.z) : 0;
    const speed = breeze(real);
    if (Number.isNaN(air.speed)) air.speed = speed;
    air.speed += (speed - air.speed) * follow(seconds, ANSWER.gust);
    // In a dead calm it keeps coming from where it came from.
    if (wind && real > 0.05) [air.x, air.z] = [wind.x / real, wind.z / real];
  }

  /** How far out the boom belongs for the wind on deck. */
  const trim = (from: number) => clamp(from - ATTACK, IN, OUT);

  function turn(seconds: number, craft: Craft, helm: Helm, from: number) {
    rudder += (helm.turn - rudder) * follow(seconds, ANSWER.rudder);
    if (Math.abs(helm.turn) > 0.2) falls = Math.sign(helm.turn);
    else if (Math.abs(from) > 0.12) falls = -Math.sign(from);
    const past = clamp(Math.abs(craft.speed) / 3.4, 0, 1);
    let wanted = rudder * (TURN.least + (TURN.most - TURN.least) * past);
    const lost = Math.abs(from) < (state.stuck ? CLEAR : NO_GO + 0.35) && craft.speed < 1.2;
    state.stuck = lost && slack < 0.5 && state.hoist > 0.5;
    // The jib is backed, and pushes the bow off the wind until the sails fill.
    if (state.stuck && Math.abs(helm.turn) < 0.2) wanted = falls * TURN.least;
    craft.lean += (wanted - craft.lean) * follow(seconds, ANSWER.hull);

    // What it had of speed keeps going the way it went, while the bow comes round.
    const by = craft.lean * seconds;
    const { speed, drift = 0 } = craft;
    craft.heading += by;
    craft.speed = speed * Math.cos(by) + drift * Math.sin(by);
    craft.drift = drift * Math.cos(by) - speed * Math.sin(by);
  }

  /** The wind over the deck, seen from the bow. */
  function look(craft: Craft) {
    const [alongX, alongZ] = [Math.cos(craft.heading), Math.sin(craft.heading)];
    const ahead = -(air.x * alongX + air.z * alongZ) * air.speed;
    const aside = -(air.z * alongX - air.x * alongZ) * air.speed;
    state.wind.speed = air.speed;
    state.wind.from = Math.atan2(aside, ahead);
    const [onBow, onBeam] = [ahead + craft.speed / SCALE, aside + craft.drift! / SCALE];
    state.apparent.speed = Math.hypot(onBow, onBeam);
    state.apparent.from = Math.atan2(onBeam, onBow);
  }

  function rig(seconds: number, helm: Helm) {
    const { from } = state.apparent;
    const off = Math.abs(from);
    // With the wind right behind, the boom stays where it is until it is well round.
    if (off < 2.95 || Math.sign(from) === side) side = -Math.sign(from) || side;
    let out: number;
    if (helm.sheet === undefined) {
      // Let go it takes a moment, and stays the way it is left.
      slack = clamp(slack - (helm.push * seconds) / ANSWER.sheet, 0, 1);
      out = trim(off) + slack * (OUT - trim(off));
    } else {
      slack = 0;
      out = IN + clamp(helm.sheet, 0, 1) * (OUT - IN);
    }
    state.sheet += ((out - IN) / (OUT - IN) - state.sheet) * follow(seconds, ANSWER.boom);
    // It flies out no further than the wind blows it.
    const boom = side * Math.min(IN + state.sheet * (OUT - IN), off);
    const most = SWING.most * seconds;
    const swung = clamp((boom - state.boom) * follow(seconds, ANSWER.boom), -most, most);
    state.boom += swung;
    state.heel += swung * SWING.heel * state.hoist;
    // On a run the jib goes out on the other side, where there is wind for it.
    const wing = off > 2.75 && state.fill > 0.3;
    const jib = wing ? -side * 1.1 : boom * 0.9 + side * 0.06;
    state.jib += (jib - state.jib) * follow(seconds, ANSWER.boom * 1.4);
  }

  function push(seconds: number, craft: Craft, helm: Helm, slope: number) {
    const { speed: wind, from } = state.apparent;
    const off = Math.abs(from);
    // Midway through a tack or a gybe the sails are empty.
    const crossed = state.boom * side > 0 ? Math.abs(state.boom) : 0;
    const attack = Math.max(0, off - crossed);
    const { lift, drag, full: drawn } = foil(attack);
    const full = drawn * clamp((off - POINTS.least) / (POINTS.full - POINTS.least), 0, 1);
    const loose = helm.sheet === undefined ? 1 - slack : 1;
    const upright = Math.cos(state.heel) ** 2;
    const force = SAILS * wind * wind * upright * (1 - state.reef * (1 - REEFED)) * state.hoist;
    const [pull, hold] = [
      lift * (full / (drawn || 1)) * loose * force,
      (drag * loose + DRAG.rest * (1 - loose)) * force,
    ];
    const drive = pull * Math.sin(off) - hold * Math.cos(off);
    const press = pull * Math.cos(off) + hold * Math.sin(off);
    state.fill += (full * loose * state.hoist - state.fill) * follow(seconds, 0.2);
    state.flutter = (1 - state.fill) * clamp(wind / 7, 0.15, 1) * state.hoist;

    // Sail comes in when it heels too far, and goes back up when there is less wind.
    const righted = (press * UPRIGHT.arm) / UPRIGHT.righting;
    const heel = Math.min(HEEL.most, Math.asin(Math.min(1, righted)));
    state.heel += (-Math.sign(from) * heel - state.heel) * follow(seconds, ANSWER.heel);
    const over = (heel - HEEL.reef) * 4;
    state.reef = clamp(state.reef + (over * seconds) / ANSWER.reef, 0, 1);

    // From here in metres a second.
    let ahead = craft.speed / SCALE;
    let aside = craft.drift! / SCALE;
    const pace = Math.abs(ahead);
    const wave = Math.min(HULL.most * pace * 0.25, HULL.wave * (pace / HULL.pace) ** HULL.steep);
    const bite = KEEL.bite * pace + KEEL.rest;
    // Holding against the sails costs the keel some speed as well.
    const cost = (KEEL.cost * aside * aside * bite * pace) / (pace + 0.5) ** 2;
    // Letting the sheets fly and backing the jib takes the way off.
    const brake = helm.sheet === undefined ? Math.max(0, -helm.push) * slack : 0;
    const water =
      Math.sign(ahead) * (HULL.skin * pace * pace + HULL.slow * pace + wave + cost) +
      brake * BACK.grip * (ahead + BACK.pace / SCALE);
    const quick = (HASTE * seconds) / MASS;
    ahead += (drive - water) * quick;
    // The keel is stiff, so this is worked out from where it ends up.
    aside = (aside - Math.sign(from) * press * quick) / (1 + bite * quick);
    craft.speed = ahead * SCALE - slope * SURF * seconds;
    craft.drift = aside * SCALE;
  }

  /**
   * Moves the boat on under sail. Its turn rate is in `craft.lean`. `slope` is how steeply the
   * water rises ahead of it.
   */
  function move(
    seconds: number,
    craft: Craft,
    helm: Helm,
    wind?: { x: number; z: number },
    slope = 0
  ) {
    craft.drift ??= 0;
    const parts = Math.max(1, Math.ceil(seconds / STEP - 0.01));
    const tick = seconds / parts;
    for (let part = 0; part < parts; part += 1) {
      feel(tick, wind);
      look(craft);
      turn(tick, craft, helm, state.wind.from);
      look(craft);
      rig(tick, helm);
      push(tick, craft, helm, slope);
      const [alongX, alongZ] = [Math.cos(craft.heading), Math.sin(craft.heading)];
      craft.x += (alongX * craft.speed - alongZ * craft.drift) * tick;
      craft.z += (alongZ * craft.speed + alongX * craft.drift) * tick;
    }
    const off = Math.abs(state.wind.from);
    state.point =
      off < NO_GO
        ? 'head to wind'
        : off < 1.05
          ? 'close-hauled'
          : off < 1.95
            ? 'reach'
            : off < 2.7
              ? 'broad reach'
              : 'run';
  }

  /**
   * How to sail to a place: the heading to steer now, which is one tack and then the other when it
   * lies `upwind`, and how many times as long it takes as under motor. `open` tells whether there is
   * water that way, for some distance. The heading is null when neither tack is open.
   */
  function course(
    craft: Craft,
    to: { x: number; z: number },
    open: (heading: number, distance: number) => boolean = () => true
  ): Course {
    const bearing = Math.atan2(to.z - craft.z, to.x - craft.x);
    const left = Math.hypot(to.x - craft.x, to.z - craft.z);
    const from = Math.atan2(-air.z, -air.x);
    const strength = 1 - Math.exp(-(air.speed || BREEZE.least) / 2.6);
    /** Where it lies from straight upwind. */
    const off = angleTo(bearing, from);
    // Leaves a little over, so that it doesn't change its mind right on the edge.
    if (Math.abs(off) > (tack ? BEAT + 0.02 : BEAT - 0.06)) {
      tack = 0;
      return { heading: bearing, upwind: false, longer: PACES.motor / (PACES.free * strength) };
    }
    const longer = PACES.motor / (PACES.upwind * strength);
    const leg = (on: number) => from + on * BEAT;
    const ahead = Math.min(left, HOLD);
    if (!tack) {
      // Begins on the side it lies to, or else the way it is going.
      tack = Math.sign(Math.abs(off) > 0.25 ? off : angleTo(craft.heading, from)) || 1;
      turned.x = NaN;
    }
    const strayed = -tack * Math.sin(off) * left > Math.max(6, Math.min(26, left * 0.3));
    const sailed = Math.hypot(craft.x - turned.x, craft.z - turned.z);
    const clear = open(leg(tack), ahead);
    if (!clear || (strayed && !(sailed < HOLD))) {
      if (open(leg(-tack), ahead)) {
        tack = -tack;
        Object.assign(turned, { x: craft.x, z: craft.z });
      } else if (!clear) return { heading: null, upwind: true, longer };
    }
    return { heading: leg(tack), upwind: true, longer };
  }

  return {
    state: state as Readonly<SailState>,
    move,
    feel,
    course,
    /** How much of the sails is up, 0 to 1. */
    get hoist() {
      return state.hoist;
    },
    set hoist(much: number) {
      state.hoist = clamp(much, 0, 1);
    },
    /** Sheets in at once, for when it sets off by itself. */
    fillAway() {
      slack = 0;
    },
    /** Forgets what the helm and the sheets were doing, for a boat that is put somewhere. */
    reset() {
      slack = 1;
      rudder = tack = 0;
      air.speed = NaN;
      Object.assign(state, { boom: 0, jib: 0, fill: 0, flutter: 0, heel: 0, reef: 0 });
      Object.assign(state, { sheet: 1, stuck: false });
    },
  };
}

export interface Course {
  heading: number | null;
  upwind: boolean;
  /** Time it takes, for each second under motor. */
  longer: number;
}

export type Sail = ReturnType<typeof createSail>;
