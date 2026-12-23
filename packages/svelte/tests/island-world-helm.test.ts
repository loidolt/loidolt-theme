import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import IslandWorld from '../src/lib/components/IslandWorld.svelte';
import type { WorldStage } from '../src/lib/world-stage.js';

/** jsdom cannot draw the sea, so these tests stand in for it. */
const { stage, sea } = vi.hoisted(() => ({
  stage: {
    visit: vi.fn(),
    highlight: vi.fn(),
    turn: vi.fn(),
    zoom: vi.fn(),
    reset: vi.fn(),
    setInset: vi.fn(),
    recolor: vi.fn(),
    drive: vi.fn(),
    steer: vi.fn(),
    reading: vi.fn(() => null),
    log: vi.fn(() => null),
    sailTo: vi.fn(),
    pass: vi.fn(() => 'Sunset'),
    live: vi.fn(),
    setWeather: vi.fn(),
    destroy: vi.fn(),
  } satisfies WorldStage,
  sea: { onnear: (_island: string | null) => {} },
}));
vi.mock('../src/lib/world-stage.js', () => ({
  createWorldStage: async (_: HTMLElement, options: typeof sea) => {
    sea.onnear = options.onnear;
    return stage;
  },
}));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const props = {
  islands: [
    { id: 'home', name: 'Home', visitHref: '?visit=home', places: [] },
    { id: 'ann', name: 'Ann', visitHref: '?visit=ann', places: [] },
  ],
  title: 'Family',
  homeHref: '/',
};
const takeHelm = async (name = 'Sail the boat') => {
  render(IslandWorld, props);
  await fireEvent.click(await screen.findByRole('button', { name }));
  const helm = await screen.findByRole('application');
  await waitFor(() => expect(helm).toHaveFocus());
  return helm;
};

describe('the helm of IslandWorld', () => {
  it('takes the focus, and gives it back on Escape', async () => {
    const helm = await takeHelm('Fly the Cessna');
    expect(stage.drive).toHaveBeenLastCalledWith('plane');
    await fireEvent.keyDown(helm, { key: 'Escape', code: 'Escape' });
    expect(stage.drive).toHaveBeenLastCalledWith(null);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Fly the Cessna' })).toHaveFocus()
    );
  });

  it('steers with arrow keys and WASD, and lets go with them', async () => {
    const helm = await takeHelm();
    await fireEvent.keyDown(helm, { key: 'ArrowUp', code: 'ArrowUp' });
    await fireEvent.keyDown(helm, { key: 'a', code: 'KeyA' });
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: -1, push: 1 });
    await fireEvent.keyUp(helm, { key: 'a', code: 'KeyA' });
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: 0, push: 1 });
    await fireEvent.blur(helm);
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: 0, push: 0 });
  });

  it('offers the dock that is close, as a button and on Enter', async () => {
    const helm = await takeHelm();
    await fireEvent.keyDown(helm, { key: 'Enter', code: 'Enter' });
    expect(stage.sailTo).not.toHaveBeenCalled();
    sea.onnear('ann');
    await fireEvent.click(await screen.findByRole('button', { name: 'Dock at Ann' }));
    await fireEvent.keyDown(helm, { key: 'Enter', code: 'Enter' });
    expect(stage.sailTo.mock.calls).toEqual([['ann'], ['ann']]);
  });

  it('moves on to the next time of day', async () => {
    await takeHelm();
    await fireEvent.click(screen.getByRole('button', { name: 'Next time of day' }));
    expect(stage.pass).toHaveBeenCalledOnce();
  });

  it('can be left out', async () => {
    render(IslandWorld, { ...props, vehicles: false });
    await screen.findByRole('button', { name: 'Zoom in' });
    expect(screen.queryByRole('button', { name: 'Sail the boat' })).toBeNull();
  });
});
