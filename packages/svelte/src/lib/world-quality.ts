/** How much a device can draw. Everything in the world that costs time takes it from here. */
export type Quality = 'low' | 'medium' | 'high';

/** A first guess, from what a browser tells about the device. */
export function guessQuality(): Quality {
  const cores = navigator.hardwareConcurrency || 4;
  const phone = window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  if (cores <= 4) return phone ? 'low' : 'medium';
  return phone ? 'medium' : 'high';
}
