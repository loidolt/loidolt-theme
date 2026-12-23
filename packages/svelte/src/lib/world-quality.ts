/** How much a device can draw. Everything in the world that costs time takes it from here. */
export type Quality = 'low' | 'medium' | 'high';

/** A first guess, from what a browser tells about the device. */
export function guessQuality(): Quality {
  const cores = navigator.hardwareConcurrency || 4;
  const phone = window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  if (cores <= 4) return phone ? 'low' : 'medium';
  return phone ? 'medium' : 'high';
}

/** What is drawn: how much of it, and how sharp as a share of the best for that quality. */
export interface Level {
  quality: Quality;
  sharpness: number;
}

const LEVELS: Level[] = [
  { quality: 'high', sharpness: 1 },
  { quality: 'medium', sharpness: 1 },
  { quality: 'low', sharpness: 1 },
  { quality: 'low', sharpness: 0.8 },
  { quality: 'low', sharpness: 0.6 },
];
/** Slower than this, about 48 frames a second, is worth drawing less for. In milliseconds. */
const SLOW = 21;
/** How long to look before judging, and how long to let a change settle. In milliseconds. */
const LOOK = 2000;
const SETTLE = 1000;
/** A longer gap is a page in the background, not a slow device. */
const AWAY = 3000;
/** Drawing as little as possible has to bring a frame down to this share of what it took. */
const WORTH = 0.92;

/**
 * Watches how long frames take and draws less when they are slow. Never more again, so that the
 * picture doesn't keep changing. When drawing less does not help, something else sets the pace,
 * such as a phone that saves its battery, and the better picture comes back for good.
 */
export function createPace(start: Quality, apply: (level: Level) => void) {
  let at = LEVELS.findIndex((level) => level.quality === start);
  /** Where the slow frames were first seen, and how long they took. */
  let first: { at: number; usual: number } | null = null;
  let done = false;
  let wait = SETTLE;
  let seen = 0;
  let frames: number[] = [];

  const go = (to: number) => {
    at = to;
    apply(LEVELS[at]);
  };
  return {
    /** Takes the time since the last frame, in milliseconds. */
    tick(milliseconds: number) {
      if (done || milliseconds > AWAY) return;
      if (wait > 0) {
        wait -= milliseconds;
        return;
      }
      frames.push(milliseconds);
      seen += milliseconds;
      if (seen < LOOK) return;
      // The middle one, so that a hitch while a model loads doesn't count.
      const usual = frames.sort((a, b) => a - b)[Math.floor(frames.length / 2)];
      frames = [];
      seen = 0;
      if (usual <= SLOW) return;
      first ??= { at, usual };
      if (at < LEVELS.length - 1) {
        wait = SETTLE;
        go(at + 1);
        return;
      }
      done = true;
      if (usual > first.usual * WORTH) go(first.at);
    },
  };
}
