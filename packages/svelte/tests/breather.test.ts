import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBreather } from '../src/lib/breather.js';

/** Whether awaiting the breather let anything else on the page run. */
async function pauses(breathe: () => Promise<void>) {
  let ran = false;
  setTimeout(() => (ran = true));
  await breathe();
  return ran;
}

describe('createBreather', () => {
  afterEach(() => vi.restoreAllMocks());

  it('pauses only once the work has gone on for a while', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
    const breathe = createBreather();
    clock.mockReturnValue(5);
    expect(await pauses(breathe)).toBe(false);
    clock.mockReturnValue(20);
    expect(await pauses(breathe)).toBe(true);
    clock.mockReturnValue(25);
    expect(await pauses(breathe)).toBe(false);
  });

  it('goes straight on when the page is hidden', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
    const breathe = createBreather();
    clock.mockReturnValue(100);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    expect(await pauses(breathe)).toBe(false);
  });
});
