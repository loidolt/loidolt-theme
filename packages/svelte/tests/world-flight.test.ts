import { describe, expect, it } from 'vitest';
import { createFlight, STALL, type Controls } from '../src/lib/world-flight.js';

const TICK = 1 / 60;
const still = { x: 0, y: 0, z: 0 };
const MPH = 2.237;
const FPM = 196.85;
const within = (value: number) => Math.min(1, Math.max(-1, value));
const idle = (): Controls => ({ aileron: 0, elevator: 0, rudder: 0, throttle: 0, flaps: 0 });

/** A patient test pilot: wings level, ball in the middle, and one speed or one height. */
function trimmed(floats: boolean, throttle: number, speed: number | null) {
  const flight = createFlight({ floats });
  flight.put({ at: { x: 0, y: 1000, z: 0 }, heading: 0, speed: speed ?? 65 });
  const controls = { ...idle(), throttle };
  let [nose, pull] = [0, 0];
  let from = 0;
  for (let time = 0; time < 150; time += TICK) {
    const off = speed ? flight.airspeed - speed : -flight.velocity.y;
    nose = Math.min(0.6, Math.max(-0.6, nose + off * 0.001 * TICK * (speed ? 5 : 8)));
    const pitch = nose + off * (speed ? 0.02 : 0.015) - flight.pitch;
    pull = within(pull + pitch * 0.8 * TICK);
    controls.elevator = within(pull + pitch * 2.5 - flight.pitchRate * 1.5);
    controls.aileron = within(-flight.roll * 3 - flight.rollRate);
    controls.rudder = within(flight.slip * 6);
    if (time < 120) from = flight.at.y;
    flight.step(TICK, controls, still);
  }
  return { speed: flight.airspeed * MPH, climb: ((flight.at.y - from) / 30) * FPM };
}

/** Slows down in level flight, power off, until the wing lets go. */
function stallSpeed(flaps: number) {
  const flight = createFlight({ floats: false });
  flight.put({ at: { x: 0, y: 1000, z: 0 }, heading: 0, speed: 45 });
  const controls = { ...idle(), flaps };
  let pull = 0;
  for (let time = 0; time < 60 && flight.attack < STALL; time += TICK) {
    const wanted = -flight.velocity.y * 0.05 - flight.pitchRate;
    pull = within(pull + wanted * 1.5 * TICK);
    controls.elevator = within(pull + wanted * 1.5);
    flight.step(TICK, controls, still);
  }
  return flight.airspeed * MPH;
}

describe('a Cessna 195 as published', () => {
  it('stalls at about 64 mph, and at about 62 with its flaps down', () => {
    expect(stallSpeed(0)).toBeGreaterThan(61);
    expect(stallSpeed(0)).toBeLessThan(67);
    expect(stallSpeed(1)).toBeGreaterThan(58);
    expect(stallSpeed(1)).toBeLessThan(stallSpeed(0));
  });

  it('reaches 178 mph on wheels, and less with floats', () => {
    const wheels = trimmed(false, 1, null).speed;
    expect(wheels).toBeGreaterThan(173);
    expect(wheels).toBeLessThan(183);
    const floats = trimmed(true, 1, null).speed;
    expect(floats).toBeGreaterThan(145);
    expect(floats).toBeLessThan(wheels - 12);
  });

  it('climbs at 1,135 to 1,200 feet per minute on wheels', () => {
    const { speed, climb } = trimmed(false, 1, 104 / MPH);
    expect(speed).toBeCloseTo(104, -0.5);
    expect(climb).toBeGreaterThan(1090);
    expect(climb).toBeLessThan(1290);
  });

  it('floats off the water in 20 to 30 seconds and 300 to 550 metres', () => {
    const flight = createFlight();
    const controls = { ...idle(), throttle: 1 };
    let time = 0;
    for (; time < 60 && flight.at.y < 2; time += TICK) {
      const nose = flight.airspeed < 29 ? 0.08 : 0.17;
      controls.elevator = within((nose - flight.pitch) * 6 - flight.pitchRate * 2);
      controls.aileron = within(-flight.roll * 3 - flight.rollRate);
      controls.rudder = within(-flight.heading * 5 - flight.yawRate * 4);
      flight.step(TICK, controls, still);
    }
    expect(time).toBeGreaterThan(18);
    expect(time).toBeLessThan(30);
    expect(flight.at.x).toBeGreaterThan(300);
    expect(flight.at.x).toBeLessThan(550);
    expect(flight.airspeed * MPH).toBeGreaterThan(62);
  });
});

describe('the feel of it', () => {
  const aloft = (speed = 50) => {
    const flight = createFlight();
    flight.put({ at: { x: 0, y: 1000, z: 0 }, heading: 0, speed });
    return flight;
  };
  const run = (flight: ReturnType<typeof aloft>, seconds: number, controls: Controls) => {
    for (let time = 0; time < seconds; time += TICK) flight.step(TICK, controls, still);
  };

  it('rolls unhurriedly, and yaws the wrong way first without rudder', () => {
    const flight = aloft();
    run(flight, 0.4, { ...idle(), throttle: 0.5, aileron: 1 });
    expect(flight.yawRate).toBeLessThan(0);
    run(flight, 1, { ...idle(), throttle: 0.5, aileron: 1 });
    expect(flight.roll).toBeGreaterThan(0.6);
    expect(flight.rollRate).toBeGreaterThan(0.5);
    expect(flight.rollRate).toBeLessThan(1.1);
  });

  it('pulls to the left at full power and low speed', () => {
    const flight = createFlight();
    run(flight, 10, { ...idle(), throttle: 1 });
    expect(flight.heading).toBeLessThan(-0.02);
  });

  it('drops its nose in a stall, and flies again once the yoke goes forward', () => {
    const flight = aloft(40);
    let pull = 0;
    for (let time = 0; time < 12; time += TICK) {
      pull = Math.min(1, pull + 0.12 * TICK);
      const aileron = within(-flight.roll * 2 - flight.rollRate);
      flight.step(TICK, { ...idle(), elevator: pull, aileron }, still);
    }
    expect(flight.attack).toBeGreaterThan(STALL);
    run(flight, 3, { ...idle(), throttle: 1, elevator: -0.2 });
    expect(flight.attack).toBeLessThan(STALL - 0.1);
    expect(flight.airspeed * MPH).toBeGreaterThan(70);
  });

  it('floats at rest, and stays put', () => {
    const flight = createFlight();
    run(flight, 10, { ...idle(), brake: 1 });
    expect(Math.abs(flight.at.y)).toBeLessThan(0.1);
    expect(Math.abs(flight.pitch)).toBeLessThan(0.05);
    expect(flight.afloat).toBeCloseTo(1, 1);
    expect(Math.hypot(flight.velocity.x, flight.velocity.z)).toBeLessThan(0.5);
  });

  it('flies the same at 20 and at 120 frames a second', () => {
    const ends = [20, 120].map((rate) => {
      const flight = aloft();
      for (let frame = 0; frame < rate * 10; frame += 1) {
        flight.step(1 / rate, { ...idle(), throttle: 0.7, aileron: 0.1 }, still);
      }
      return flight;
    });
    expect(ends[0].at.x).toBeCloseTo(ends[1].at.x, -0.5);
    expect(ends[0].at.y).toBeCloseTo(ends[1].at.y, -0.5);
    expect(ends[0].roll).toBeCloseTo(ends[1].roll, 1);
  });
});
