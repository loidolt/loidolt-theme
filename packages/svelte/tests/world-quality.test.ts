import { describe, expect, it } from 'vitest';
import { createPace, type Level, type Quality } from '../src/lib/world-quality.js';

/** Runs a device for a while, where `cost` is how long it takes for a frame at each level. */
function run(start: Quality, cost: (level: Level) => number, seconds = 60) {
  let level: Level = { quality: start, sharpness: 1 };
  const steps: string[] = [];
  const pace = createPace(start, (next) => {
    level = next;
    steps.push(`${next.quality} ${next.sharpness}`);
  });
  for (let time = 0; time < seconds * 1000;) {
    const took = cost(level);
    pace.tick(took);
    time += took;
  }
  return { level, steps, pace };
}

describe('createPace', () => {
  it('leaves a fast device alone', () => {
    expect(run('high', () => 16.7).steps).toEqual([]);
  });

  it('draws less until it is fast enough, and no further', () => {
    const { steps } = run('high', ({ quality }) => ({ high: 40, medium: 28, low: 17 })[quality]);
    expect(steps).toEqual(['medium 1', 'low 1']);
  });

  it('ends at the lowest level on a very slow device', () => {
    const { level } = run('medium', ({ quality, sharpness }) =>
      quality === 'low' ? 100 * sharpness : 130
    );
    expect(level).toEqual({ quality: 'low', sharpness: 0.6 });
  });

  it('keeps the better picture when something else sets the pace', () => {
    const { steps, level } = run('medium', () => 33.3);
    expect(steps).toEqual(['low 1', 'low 0.8', 'low 0.6', 'medium 1']);
    expect(level.quality).toBe('medium');
  });

  it('does not count time in the background or single hitches', () => {
    let count = 0;
    expect(run('high', () => ((count += 1) % 20 ? 16.7 : 180)).steps).toEqual([]);
    expect(run('high', () => 5000).steps).toEqual([]);
  });
});
