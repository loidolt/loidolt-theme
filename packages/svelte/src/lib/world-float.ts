/** Something that floats: it has weight, so it follows the water with a delay and overshoots. */

export interface Hull {
  /** Half its length and half its beam at the waterline. */
  length: number;
  beam: number;
  /** How briskly it rises, pitches and rolls, in turns of its own, as radians a second. */
  heave: number;
  pitch: number;
  roll: number;
  /** How soon that dies down: 0 never, 1 at once. */
  steady: number;
}
export interface Float {
  y: number;
  /** Bow up, and starboard side up, in radians. */
  pitch: number;
  roll: number;
  /** How hard the bow has just come down on the water, in world units a second. */
  slam: number;
  step(
    seconds: number,
    at: { x: number; z: number; heading: number },
    heightAt: (x: number, z: number) => number,
    /** How it would lie on flat water, from its own weight and what drives it. */
    trim?: { pitch: number; roll: number }
  ): void;
}

const LONGEST = 1 / 50;

export function createFloat(hull: Hull): Float {
  let [rising, pitching, rolling] = [0, 0, 0];
  let [lastX, lastZ] = [NaN, NaN];

  const float: Float = {
    y: 0,
    pitch: 0,
    roll: 0,
    slam: 0,
    step(seconds, { x, z, heading }, heightAt, trim = { pitch: 0, roll: 0 }) {
      const [aheadX, aheadZ] = [Math.cos(heading) * hull.length, Math.sin(heading) * hull.length];
      const [asideX, asideZ] = [-Math.sin(heading) * hull.beam, Math.cos(heading) * hull.beam];
      const bow = heightAt(x + aheadX, z + aheadZ);
      const stern = heightAt(x - aheadX, z - aheadZ);
      const starboard = heightAt(x + asideX, z + asideZ);
      const port = heightAt(x - asideX, z - asideZ);
      const height = (bow + stern + starboard + port) / 4;
      const pitch = Math.atan2(bow - stern, hull.length * 2);
      const roll = Math.atan2(starboard - port, hull.beam * 2);
      const moved = Math.hypot(x - lastX, z - lastZ);
      [lastX, lastZ] = [x, z];
      float.slam = 0;
      // The first time, somewhere else all at once, or in a world that stands still.
      if (!(moved < 4) || seconds <= 0) {
        Object.assign(float, { y: height, pitch, roll });
        rising = pitching = rolling = 0;
        return;
      }
      const before = float.y + Math.sin(float.pitch) * hull.length - bow;
      const steps = Math.ceil(seconds / LONGEST);
      const tick = seconds / steps;
      // Each is a weight on a spring that hangs from the water.
      const spring = (value: number, pace: number, wanted: number, brisk: number) =>
        pace + ((wanted - value) * brisk * brisk - pace * 2 * hull.steady * brisk) * tick;
      for (let step = 0; step < steps; step += 1) {
        rising = spring(float.y, rising, height, hull.heave);
        pitching = spring(float.pitch, pitching, pitch + trim.pitch, hull.pitch);
        rolling = spring(float.roll, rolling, roll + trim.roll, hull.roll);
        float.y += rising * tick;
        float.pitch += pitching * tick;
        float.roll += rolling * tick;
      }
      const after = float.y + Math.sin(float.pitch) * hull.length - bow;
      if (after < 0) float.slam = Math.max(0, (before - after) / seconds);
    },
  };
  return float;
}
