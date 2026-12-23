/**
 * How a Cessna 195 on floats flies: forces and moments on one rigid body, in metres, kilograms
 * and seconds. Published numbers are for the 195 on wheels; the drag of the floats is an estimate.
 */

export interface Vector {
  x: number;
  y: number;
  z: number;
}

/** Positions of the controls, −1 to 1 unless noted. */
export interface Controls {
  /** Right wing down. */
  aileron: number;
  /** Pulled back, nose up. */
  elevator: number;
  /** Nose to the right. */
  rudder: number;
  /** 0 to 1. */
  throttle: number;
  /** 0 to 1. */
  flaps: number;
  /** Times the thrust of the real engine, to hurry up those who only want to get somewhere. */
  boost?: number;
  /** 0 to 1: how much harder the water holds it than it really would, for a short landing. */
  brake?: number;
  /** Times the lift of the real wing, for turns that fit between small islands. */
  grip?: number;
  /** Drag on top of that of the real airplane, to keep the speed down where islands are close. */
  spoil?: number;
}

export interface Flight {
  /** Metres. Height 0 is afloat at rest. */
  readonly at: Vector;
  /** Over the ground, metres per second. */
  readonly velocity: Vector;
  readonly heading: number;
  /** Nose up, in radians. */
  readonly pitch: number;
  /** Right wing down, in radians. */
  readonly roll: number;
  readonly rollRate: number;
  readonly pitchRate: number;
  readonly yawRate: number;
  /** Through the air, metres per second. */
  readonly airspeed: number;
  /** Angle between the wing's zero-lift line and the air. */
  readonly attack: number;
  /** How far it slides to the right, as an angle. */
  readonly slip: number;
  /** Thrust that is left after drag, as a share of the weight: what it can climb or speed up with. */
  readonly surplus: number;
  /** How much of its weight the water carries, 0 to about 1. */
  readonly afloat: number;
  /** How fast it was coming down when it last touched, until it is read. */
  touch(): number;
  /** Moves on in `air`, the wind where it is. */
  step(seconds: number, controls: Controls, air: Vector): void;
  put(to: {
    at: Vector;
    heading: number;
    pitch?: number;
    roll?: number;
    speed?: number;
    climb?: number;
  }): void;
}

const GRAVITY = 9.81;
const DENSITY = 1.225;
/** 3,350 lb, 218 sq ft and 36 ft 2 in. */
export const MASS = 1520;
export const WING = 20.25;
const SPAN = 11.02;
const CHORD = WING / SPAN;
const INERTIA = { roll: 2100, pitch: 2900, yaw: 4500 };
/** Lift for each radian of attack, and the attack at which the wing stalls. */
const LIFT_SLOPE = 4.6;
export const STALL = 0.32;
/** From the body's own axis to the zero-lift line. */
export const INCIDENCE = 0.07;
/** Where the lift of one half of the wing acts, from the middle: what makes it resist rolling. */
const HALF_ARM = 2.49;
const DRAG_WHEELS = 0.026;
const DRAG_FLOATS = 0.037;
/** Drag that comes with lift. */
const INDUCED = 0.0709;
/** Area the propeller sweeps. */
const DISC = 4.67;

/** Of a float: forefoot, step and heel. Along, above the keel, and newtons per metre of depth. */
const FLOAT_POINTS = [
  { along: 2.5, up: 0.16, firm: 5200 },
  { along: -0.25, up: 0, firm: 7400 },
  { along: -2.7, up: 0.36, firm: 6400 },
];
const FLOAT_ARM = 1.35;
/** From the centre of gravity down to the keels. */
const KEEL = 2;
/** How deep the keels lie at rest. */
const REST = 0.52;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const ease = (from: number, to: number, value: number) => {
  const along = clamp((value - from) / (to - from), 0, 1);
  return along * along * (3 - 2 * along);
};
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vector, b: Vector): Vector => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const unit = (a: Vector): Vector => {
  const length = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / length, y: a.y / length, z: a.z / length };
};

/** Full throttle of the 300 hp Jacobs with its constant-speed propeller, in newtons. */
const thrustAt = (speed: number) => Math.max(0, 4700 - 37.1 * speed + 0.079 * speed * speed);

/** Lift of the wing at an attack; past the stall it lets go quickly, and never entirely. */
function liftAt(attack: number) {
  const past = ease(STALL, STALL + 0.1, Math.abs(attack));
  return LIFT_SLOPE * attack * (1 - past) + 0.95 * Math.sin(2 * attack) * past;
}

/** The angle between the body and the air at which the wing carries `load` times the weight. */
export function attackFor(load: number, speed: number, flaps = 0, grip = 1) {
  const pressure = 0.5 * DENSITY * Math.max(speed, 15) ** 2 * WING * grip;
  return ((load * MASS * GRAVITY) / pressure - flaps * 0.12) / LIFT_SLOPE - INCIDENCE;
}

/** Drag of the floats on the water, as a share of the weight on them. */
function waterDrag(speed: number, pitch: number) {
  // Ploughs up to the hump, and slides from there on.
  const ploughing = Math.min(0.19, 0.0019 * speed * speed);
  const planing = 0.1 + 0.0009 * Math.max(0, speed - 16);
  const trim = Math.abs(pitch - 0.09) - 0.05;
  return (
    ploughing + (planing - ploughing) * ease(10, 17, speed) + Math.max(0, trim) * ease(8, 14, speed)
  );
}

export function createFlight({ floats = true }: { floats?: boolean } = {}): Flight {
  const at = { x: 0, y: 0, z: 0 };
  const velocity = { x: 0, y: 0, z: 0 };
  let forward: Vector = { x: 1, y: 0, z: 0 };
  let up: Vector = { x: 0, y: 1, z: 0 };
  let [rollRate, pitchRate, yawRate] = [0, 0, 0];
  let [airspeed, attack, slip, afloat, touched] = [0, INCIDENCE, 0, 1, 0];
  let wet = true;
  let surplus = 0;

  function advance(seconds: number, controls: Controls, air: Vector) {
    const right = cross(forward, up);
    const {
      aileron,
      elevator,
      rudder,
      throttle,
      flaps,
      boost = 1,
      brake = 0,
      grip = 1,
      spoil = 0,
    } = controls;

    // ---------- Air ----------
    const past = { x: velocity.x - air.x, y: velocity.y - air.y, z: velocity.z - air.z };
    const [along, down, across] = [dot(past, forward), -dot(past, up), dot(past, right)];
    airspeed = Math.hypot(past.x, past.y, past.z);
    const safe = Math.max(airspeed, 4);
    const pressure = 0.5 * DENSITY * airspeed * airspeed;
    const body = Math.atan2(down, Math.max(along, 1));
    attack = body + INCIDENCE;
    slip = Math.asin(clamp(across / safe, -1, 1));
    const thrust =
      (0.04 * (1 - brake) + 0.96 * throttle) * thrustAt(along) * boost -
      (1 - throttle) * 0.018 * pressure * WING;
    // The propeller blows over the tail and the middle of the wing.
    const blown = Math.max(0, thrust) / boost / DISC;
    const tail = pressure + 0.5 * blown;

    // Each half of the wing meets the air in its own way as the plane rolls and turns, which is
    // what damps a roll, and what drops a wing in a stall.
    const halves = [-1, 1].map((side) => {
      const speed = Math.max(0, airspeed - side * yawRate * HALF_ARM);
      const own = attack + (side * rollRate * HALF_ARM) / safe;
      const lift = liftAt(own) + flaps * 0.12 * (1 - ease(STALL, STALL + 0.1, own));
      return { lift, force: (grip * lift * DENSITY * speed * speed * WING) / 4 };
    });
    const lift = (halves[0].lift + halves[1].lift) / 2;
    const slipstream = 0.3 * clamp(lift, -1.5, 1.5) * blown * 4.5 * ease(8, 20, airspeed);
    const lifted = halves[0].force + halves[1].force + slipstream;
    // Close to the water the wing drags less: the plane floats on in a landing.
    const above = ((at.y + 3) / SPAN) * 16;
    const cushion = (above * above) / (1 + above * above);
    const stalled = ease(STALL, STALL + 0.2, Math.abs(attack));
    const drag =
      pressure *
      WING *
      ((floats ? DRAG_FLOATS : DRAG_WHEELS) +
        flaps * 0.065 +
        spoil +
        // Whatever a wing carries more has to be paid for.
        INDUCED * (lift * grip) ** 2 * cushion +
        stalled * 1.7 * Math.sin(attack) ** 2 +
        0.25 * slip * slip);
    surplus = (thrust - drag) / (MASS * GRAVITY);
    const wind = airspeed > 0.1 ? unit(past) : forward;
    const lifting = unit(cross(right, wind));
    const sideways = -0.55 * slip * pressure * WING;
    const force = {
      x: thrust * forward.x + lifted * lifting.x - drag * wind.x + sideways * right.x,
      y:
        thrust * forward.y +
        lifted * lifting.y -
        drag * wind.y +
        sideways * right.y -
        MASS * GRAVITY,
      z: thrust * forward.z + lifted * lifting.z - drag * wind.z + sideways * right.z,
    };

    const damp = SPAN / (2 * safe);
    let rolling =
      (halves[0].force - halves[1].force) * HALF_ARM * (1 - 0.35 * stalled) +
      pressure *
        WING *
        SPAN *
        (0.046 * aileron * (1 - 0.6 * stalled) - 0.05 * slip + 0.004 * rudder) -
      // The engine turns one way and the plane would like to turn the other.
      0.03 * thrust;
    let pitching =
      pressure * WING * CHORD * (0.025 - 0.85 * body + 0.004 * flaps) +
      tail * WING * CHORD * (0.36 * elevator - (14 * pitchRate * CHORD) / (2 * safe));
    let yawing =
      pressure *
        WING *
        SPAN *
        (0.065 * slip - 0.12 * yawRate * damp - 0.03 * lift * rollRate * damp - 0.004 * aileron) +
      tail * WING * SPAN * 0.03 * rudder -
      // It pulls to the left at full power and low speed.
      thrust * (0.1 + 1.1 * Math.max(0, body)) * ease(0, 8, airspeed);

    // ---------- Water ----------
    const speed = Math.hypot(velocity.x, velocity.z);
    const firmer = 1 + (speed / 8) ** 2;
    let carried = 0;
    for (const { along: x, up: raised, firm } of FLOAT_POINTS) {
      for (const side of [-1, 1]) {
        const low = KEEL - raised;
        const lever = {
          x: forward.x * x + right.x * side * FLOAT_ARM - up.x * low,
          y: forward.y * x + right.y * side * FLOAT_ARM - up.y * low,
          z: forward.z * x + right.z * side * FLOAT_ARM - up.z * low,
        };
        const depth = -(at.y + KEEL - REST + lever.y);
        if (depth <= 0) continue;
        const sinking = -(velocity.y + pitchRate * x - rollRate * side * FLOAT_ARM);
        const push = clamp(
          firm * depth * firmer + sinking * 2300 * Math.min(1, depth * 6 + 0.25),
          0,
          MASS * 14
        );
        carried += push;
        rolling -= push * side * FLOAT_ARM;
        pitching += push * x;
      }
    }
    force.y += carried;
    if (carried > 0 && !wet) touched = Math.max(touched, -velocity.y);
    wet = carried > 0;
    afloat = carried / (MASS * GRAVITY);
    const pitch = Math.asin(clamp(forward.y, -1, 1));
    if (wet) {
      const flat = Math.hypot(forward.x, forward.z) || 1;
      const nose = { x: forward.x / flat, z: forward.z / flat };
      const ahead = velocity.x * nose.x + velocity.z * nose.z;
      const aside = -velocity.x * nose.z + velocity.z * nose.x;
      const held = Math.min(1.3, afloat);
      const resisting =
        Math.sign(ahead) * waterDrag(Math.abs(ahead), pitch) * carried * (1 + brake * 1.6);
      const gripping = clamp(aside * 2.2, -5, 5) * MASS * held;
      force.x += -resisting * nose.x + gripping * nose.z;
      force.z += -resisting * nose.z - gripping * nose.x;
      pitching -= resisting * KEEL * 0.3;
      // The bow comes up on the way over the hump.
      pitching += 4200 * held * ease(3, 8, ahead) * (1 - ease(9, 15, ahead));
      // On the step it wants to run a little nose up; the elevator moves it either way from there.
      pitching += 55000 * held * (0.075 - pitch) * ease(11, 17, ahead);
      rolling += gripping * 0.25;
      // The water rudders turn it, and are up by the time it planes.
      const wanted = rudder * clamp(ahead * 0.13, -0.3, 0.42) * (1 - ease(9, 14, ahead));
      yawing += (wanted - yawRate) * INERTIA.yaw * 2.4 * held;
      rolling -= rollRate * 2600 * held;
      pitching -= pitchRate * 5200 * held;
    }

    // ---------- Motion ----------
    velocity.x += (force.x / MASS) * seconds;
    velocity.y += (force.y / MASS) * seconds;
    velocity.z += (force.z / MASS) * seconds;
    at.x += velocity.x * seconds;
    at.y += velocity.y * seconds;
    at.z += velocity.z * seconds;
    rollRate = clamp(rollRate + (rolling / INERTIA.roll) * seconds, -4, 4);
    pitchRate = clamp(pitchRate + (pitching / INERTIA.pitch) * seconds, -3, 3);
    yawRate = clamp(yawRate + (yawing / INERTIA.yaw) * seconds, -3, 3);
    const spin = {
      x: forward.x * rollRate + right.x * pitchRate - up.x * yawRate,
      y: forward.y * rollRate + right.y * pitchRate - up.y * yawRate,
      z: forward.z * rollRate + right.z * pitchRate - up.z * yawRate,
    };
    const nose = cross(spin, forward);
    const roof = cross(spin, up);
    forward = unit({
      x: forward.x + nose.x * seconds,
      y: forward.y + nose.y * seconds,
      z: forward.z + nose.z * seconds,
    });
    const lean = {
      x: up.x + roof.x * seconds,
      y: up.y + roof.y * seconds,
      z: up.z + roof.z * seconds,
    };
    const off = dot(lean, forward);
    up = unit({
      x: lean.x - off * forward.x,
      y: lean.y - off * forward.y,
      z: lean.z - off * forward.z,
    });
  }

  return {
    at,
    velocity,
    get heading() {
      return Math.atan2(forward.z, forward.x);
    },
    get pitch() {
      return Math.asin(clamp(forward.y, -1, 1));
    },
    get roll() {
      // Right wing down lowers what points to the right.
      return Math.atan2(-cross(forward, up).y, up.y);
    },
    get rollRate() {
      return rollRate;
    },
    get pitchRate() {
      return pitchRate;
    },
    get yawRate() {
      return yawRate;
    },
    get airspeed() {
      return airspeed;
    },
    get attack() {
      return attack;
    },
    get slip() {
      return slip;
    },
    get surplus() {
      return surplus;
    },
    get afloat() {
      return afloat;
    },
    touch() {
      const hard = touched;
      touched = 0;
      return hard;
    },
    step(seconds, controls, air) {
      // Small steps, because the water is stiff at speed.
      const steps = Math.max(1, Math.ceil(seconds * 180));
      for (let index = 0; index < steps; index += 1) advance(seconds / steps, controls, air);
    },
    put({ at: to, heading, pitch = 0, roll = 0, speed = 0, climb = 0 }) {
      Object.assign(at, to);
      Object.assign(velocity, {
        x: Math.cos(heading) * speed,
        y: climb,
        z: Math.sin(heading) * speed,
      });
      const [level, steep] = [Math.cos(pitch), Math.sin(pitch)];
      forward = { x: Math.cos(heading) * level, y: steep, z: Math.sin(heading) * level };
      const flat = { x: -Math.sin(heading), y: 0, z: Math.cos(heading) };
      const top = cross(flat, forward);
      const [even, bank] = [Math.cos(roll), Math.sin(roll)];
      up = unit({
        x: top.x * even + flat.x * bank,
        y: top.y * even,
        z: top.z * even + flat.z * bank,
      });
      [rollRate, pitchRate, yawRate, touched] = [0, 0, 0, 0];
      wet = to.y < 0.3;
      afloat = wet ? 1 : 0;
      airspeed = speed;
      attack = pitch + INCIDENCE - Math.atan2(climb, Math.max(1, speed));
      slip = 0;
    },
  };
}
