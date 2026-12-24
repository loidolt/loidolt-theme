import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createWorldSound,
  mixOf,
  revsFor,
  wildlifeOf,
  type Heard,
} from '../src/lib/world-sound.js';
import { CALLS, LOOPS, RATE, REVS, voice, type Call, type Loop } from '../src/lib/world-voices.js';

/** A fair day by the shore, with nobody at the helm. */
const CALM: Heard = {
  height: 8,
  wind: 3,
  rain: 0,
  snow: 0,
  snowCover: 0,
  night: 0,
  month: 6,
  shore: 1,
  fire: { close: 0, side: 0 },
  vehicle: null,
  speed: 0,
  power: 0,
  aloft: 0,
  strain: 0,
  hoist: 0,
  flutter: 0,
  stall: false,
  slam: 0,
  flash: false,
};
const loops = Object.keys(LOOPS) as Loop[];
const calls = Object.keys(CALLS) as Call[];

/** How much there is of one pitch, by Goertzel's algorithm. */
function muchOf(samples: Float32Array, pitch: number) {
  const turn = 2 * Math.cos((2 * Math.PI * pitch) / RATE);
  let [one, two] = [0, 0];
  for (const each of samples) [two, one] = [one, each + turn * one - two];
  return Math.sqrt(one * one + two * two - turn * one * two) / samples.length;
}

describe('the sounds of the world', () => {
  const made = new Map<Loop | Call, Float32Array>();
  beforeAll(async () => {
    for (const name of [...loops, ...calls]) made.set(name, await voice(name));
  });

  it.each([...loops, ...calls])('%s is loud enough, and never too loud', (name) => {
    const samples = made.get(name)!;
    const most = samples.reduce((max, each) => Math.max(max, Math.abs(each)), 0);
    expect(most).toBeGreaterThan(0.15);
    expect(most).toBeLessThan(1);
  });

  it.each(loops.filter((name) => !['rush', 'rain'].includes(name)))(
    '%s goes on without a click where it begins again',
    (name) => {
      const samples = made.get(name)!;
      const steps = samples.slice(1).map((each, at) => Math.abs(each - samples[at]));
      const seam = Math.abs(samples[0] - samples[samples.length - 1]);
      expect(seam).toBeLessThanOrEqual(steps.reduce((max, each) => Math.max(max, each), 0) * 0.5);
    }
  );

  it.each(calls)('%s begins and ends in silence', (name) => {
    const samples = made.get(name)!;
    expect(Math.abs(samples[0])).toBeLessThan(0.02);
    expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.02);
  });

  it('gives the engine the beat of seven cylinders', () => {
    for (const [index, name] of (['idle', 'cruise', 'full'] as const).entries()) {
      const samples = made.get(name)!;
      // Each fires once in two turns.
      const beat = (REVS[index] / 120) * 7;
      expect(muchOf(samples, beat)).toBeGreaterThan(muchOf(samples, beat * 1.07) * 4);
    }
  });
});

describe('what is heard', () => {
  it('is only air and a distant lake from high up', () => {
    const high = mixOf({ ...CALM, height: 200 });
    const low = mixOf(CALM);
    expect(high.lapping.loud).toBeLessThan(0.001);
    expect(high.wash.loud).toBeLessThan(low.wash.loud / 3);
  });

  it('grows with the wind', () => {
    const storm = mixOf({ ...CALM, wind: 20 });
    expect(storm.gale.loud).toBeGreaterThan(mixOf(CALM).gale.loud * 3);
    expect(storm.gale.tone).toBeGreaterThan(mixOf(CALM).gale.tone!);
  });

  it('has an engine that is steady when it is, at every speed', () => {
    const flying: Heard = { ...CALM, vehicle: 'plane', power: 0.6 };
    for (let revs = REVS[0]; revs <= REVS[2]; revs += 40) {
      const { idle, cruise, full } = mixOf(flying, revs);
      const together = Math.hypot(idle.loud, cruise.loud, full.loud);
      const later = mixOf(flying, revs + 40);
      const next = Math.hypot(later.idle.loud, later.cruise.loud, later.full.loud);
      expect(Math.abs(next - together)).toBeLessThan(0.01);
      expect(idle.rate! * REVS[0]).toBeCloseTo(revs);
      expect(full.rate! * REVS[2]).toBeCloseTo(revs);
    }
    expect(mixOf(flying, 0).idle.loud).toBe(0);
  });

  it('has a propeller that holds the revolutions once there is power enough', () => {
    expect(revsFor(0)).toBe(REVS[0]);
    expect(revsFor(0.4)).toBeLessThan(REVS[2]);
    expect(revsFor(0.8)).toBe(REVS[2]);
    expect(revsFor(1)).toBe(REVS[2]);
  });

  it('has sails that flap only when they are up and the wind does not fill them', () => {
    const sailing: Heard = { ...CALM, vehicle: 'boat', wind: 8, hoist: 1, flutter: 0 };
    expect(mixOf(sailing).flap.loud).toBe(0);
    expect(mixOf({ ...sailing, flutter: 1 }).flap.loud).toBeGreaterThan(0.2);
    expect(mixOf({ ...sailing, flutter: 1, hoist: 0 }).flap.loud).toBe(0);
    expect(mixOf(sailing).putter.loud).toBe(0);
    expect(mixOf({ ...sailing, power: 1 }).putter.loud).toBeGreaterThan(0.2);
  });

  it('has the animals of the hour, when the weather lets them', () => {
    const day = wildlifeOf(CALM);
    expect([day.chickadee, day.gull]).toEqual([1, 1]);
    expect([day.loon, day.owl]).toEqual([0, 0]);
    const night = wildlifeOf({ ...CALM, night: 1 });
    expect([night.chickadee, night.gull]).toEqual([0, 0]);
    expect([night.loon, night.owl]).toEqual([1, 1]);
    const storm = Object.values(wildlifeOf({ ...CALM, rain: 1, wind: 18 }));
    expect(storm.every((each) => each === 0)).toBe(true);
  });

  it('knows the season', () => {
    const night: Heard = { ...CALM, night: 1 };
    expect(mixOf(night).crickets.loud).toBeGreaterThan(0.05);
    expect(mixOf({ ...night, month: 0 }).crickets.loud).toBe(0);
    expect(wildlifeOf({ ...night, month: 0 }).loon).toBe(0);
    expect(wildlifeOf({ ...night, month: 0 }).owl).toBe(1);
  });
});

describe('playing the world', () => {
  /** A browser's sound, as far as it matters when it runs and when it rests. */
  const made: Array<{ state: string }> = [];
  const param = () => ({ value: 0, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = (): any => {
    const params = ['gain', 'frequency', 'Q', 'pan', 'playbackRate'];
    params.push('threshold', 'ratio', 'attack', 'release');
    const parts = Object.fromEntries(params.map((name) => [name, param()]));
    return { ...parts, connect: (to: unknown) => to, disconnect() {}, start() {}, stop() {} };
  };
  class Context {
    state = 'suspended';
    currentTime = 0;
    destination = {};
    createGain = node;
    createDynamicsCompressor = node;
    createBiquadFilter = node;
    createStereoPanner = node;
    createBufferSource = node;
    createBuffer = () => ({ copyToChannel() {} });
    resume = async () => void (this.state = 'running');
    suspend = async () => void (this.state = 'suspended');
    close = async () => void (this.state = 'closed');
    constructor() {
      made.push(this);
    }
  }
  beforeEach(() => {
    made.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal('AudioContext', Context);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('waits for someone to press something, and rests while they read or want no sound', async () => {
    const hear = vi.fn(() => CALM);
    const sound = createWorldSound(hear);
    expect(made).toHaveLength(0);
    sound.wake();
    await vi.advanceTimersByTimeAsync(500);
    expect(made[0].state).toBe('running');
    expect(hear).toHaveBeenCalled();

    sound.setQuiet(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(made[0].state).toBe('suspended');
    // Pressing something on a page that is open doesn't bring it back.
    sound.wake();
    await vi.advanceTimersByTimeAsync(100);
    expect(made[0].state).toBe('suspended');
    sound.setQuiet(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(made[0].state).toBe('running');

    sound.setOn(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(made[0].state).toBe('suspended');
    hear.mockClear();
    await vi.advanceTimersByTimeAsync(1000);
    expect(hear).not.toHaveBeenCalled();
    sound.destroy();
    expect(made[0].state).toBe('closed');
  });

  it('makes nothing at all for someone who has turned it off', () => {
    const sound = createWorldSound(() => CALM, false);
    sound.wake();
    expect(made).toHaveLength(0);
  });
});
