import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import IslandWorld from '../src/lib/components/IslandWorld.svelte';
import type { BoatReading, PlaneReading } from '../src/lib/world-pilot.js';
import type { Heard } from '../src/lib/world-sound.js';
import type { WorldStage } from '../src/lib/world-stage.js';

/** jsdom cannot draw the sea, so these tests stand in for it. */
const { stage, sea } = vi.hoisted(() => ({
  stage: {
    visit: vi.fn(),
    highlight: vi.fn(),
    turn: vi.fn(),
    zoom: vi.fn(),
    reset: vi.fn(),
    setMargins: vi.fn(),
    setCalm: vi.fn(),
    setPace: vi.fn(),
    inspect: vi.fn(),
    recolor: vi.fn(),
    drive: vi.fn(),
    steer: vi.fn(),
    reading: vi.fn((): PlaneReading | null => null),
    log: vi.fn((): BoatReading | null => null),
    cove: vi.fn(() => 'arm-1'),
    darkness: vi.fn(() => 0.25),
    outlook: vi.fn(() => '#000000'),
    sailTo: vi.fn(),
    pass: vi.fn(() => 'Sunset'),
    setDay: vi.fn(),
    live: vi.fn(),
    setWeather: vi.fn(),
    hear: vi.fn((): Heard => ({}) as Heard),
    destroy: vi.fn(),
  } satisfies WorldStage,
  sea: {
    onnear: (_island: string | null) => {},
    ondock: (_island: string) => {},
    onpick: (_path: string | null) => {},
    ondrift: (_path: string | null) => {},
  },
}));
vi.mock('../src/lib/world-stage.js', () => ({
  createWorldStage: async (_: HTMLElement, options: typeof sea) => {
    Object.assign(sea, options);
    return stage;
  },
}));

/** jsdom doesn't follow links, so this is where the last one would have led. */
let followed: string | null = null;
const follow = (event: MouseEvent) => {
  const link = (event.target as Element).closest('a');
  if (!link || event.defaultPrevented) return;
  event.preventDefault();
  followed = link.getAttribute('href');
};
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  followed = null;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
  window.addEventListener('click', follow);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.removeEventListener('click', follow);
});

const props = {
  islands: [
    { id: 'home', name: 'Home', places: [] },
    {
      id: 'ann',
      name: 'Ann',
      places: [
        {
          id: 'shop',
          label: 'Woodworking',
          href: '/shop',
          kind: 'sawmill' as const,
          items: [{ id: 'lamp', label: 'Reading lamp', href: '/lamp' }],
        },
        { id: 'about', label: 'About', href: '/about', kind: 'cabin' as const },
      ],
    },
  ],
  title: 'Family',
  hrefFor: (path: string | null) => (path ? `?visit=${path}` : '/'),
};
const label = (name: string) => screen.findByRole('link', { name });

describe('getting around IslandWorld', () => {
  it('names what lies ahead, and what is beside it', async () => {
    const { rerender } = render(IslandWorld, props);
    const islands = within(await screen.findByRole('navigation', { name: 'Islands' }));
    expect(islands.getAllByRole('link').map((link) => link.textContent)).toEqual(['Home', 'Ann']);
    await rerender({ visiting: 'ann' });
    const inside = within(screen.getByRole('navigation', { name: 'In Ann' }));
    expect(inside.getByRole('link', { name: 'Woodworking' })).toHaveAttribute(
      'href',
      '?visit=ann/shop'
    );
    const others = within(screen.getByRole('navigation', { name: 'Other islands' }));
    expect(others.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '?visit=home');
  });

  it('goes to what is pressed in the picture, and reads on from its name', async () => {
    const { rerender } = render(IslandWorld, props);
    await label('Ann');
    sea.onpick('ann/shop');
    expect(followed).toBe('?visit=ann/shop');
    await rerender({ visiting: 'ann/shop' });
    expect(stage.visit).toHaveBeenLastCalledWith('ann/shop');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Woodworking' })).toHaveFocus());
  });

  it('leaves the focus alone when someone only moved the view, but says where they are', async () => {
    const { rerender } = render(IslandWorld, props);
    const zoom = await screen.findByRole('button', { name: 'Zoom in' });
    zoom.focus();
    sea.ondrift('ann');
    expect(followed).toBe('?visit=ann');
    await rerender({ visiting: 'ann' });
    expect(zoom).toHaveFocus();
    await waitFor(() =>
      expect(screen.getAllByRole('status').map((each) => each.textContent)).toContain('Ann')
    );
  });

  it('keeps whoever logs a trip up to date, until they leave the helm', async () => {
    const [ontravel, ondock] = [vi.fn(), vi.fn()];
    render(IslandWorld, { ...props, ontravel, ondock });
    const start = await screen.findByRole('button', { name: 'Sail the boat' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const wind = { angle: 1, speed: 6 };
    stage.log.mockReturnValue({ speed: -5, motor: false, hoist: 1, wind, caught: false });
    await fireEvent.click(start);
    await vi.advanceTimersByTimeAsync(600);
    expect(ontravel).toHaveBeenLastCalledWith(
      expect.objectContaining({
        vehicle: 'boat',
        near: null,
        cove: 'arm-1',
        night: 0.25,
        motor: false,
      })
    );
    expect(ontravel.mock.lastCall![0].speed).toBeCloseTo(4.05);
    sea.ondock('ann');
    expect(ondock).toHaveBeenCalledWith('ann', 'boat');
    await fireEvent.click(screen.getByRole('button', { name: 'Stop sailing' }));
    expect(ontravel).toHaveBeenLastCalledWith(null);
    stage.log.mockReturnValue(null);
  });

  it('goes one step out on Escape', async () => {
    render(IslandWorld, { ...props, visiting: 'ann/shop' });
    await label('Reading lamp');
    await fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(followed).toBe('?visit=ann');
  });

  it('leads from one to the next', async () => {
    render(IslandWorld, { ...props, visiting: 'ann/about' });
    for (const name of ['Previous: Woodworking', 'Next: Woodworking']) {
      expect(await label(name)).toHaveAttribute('href', '?visit=ann/shop');
    }
  });

  it('marks what has the pointer or the focus', async () => {
    render(IslandWorld, props);
    const ann = await label('Ann');
    await fireEvent.pointerEnter(ann);
    expect(stage.highlight).toHaveBeenLastCalledWith('ann');
    await fireEvent.pointerLeave(ann);
    expect(stage.highlight).toHaveBeenLastCalledWith(null);
    await fireEvent.focus(ann);
    expect(stage.highlight).toHaveBeenLastCalledWith('ann');
  });

  it('can be told to keep still', async () => {
    render(IslandWorld, props);
    await fireEvent.click(await screen.findByRole('button', { name: 'Pause motion' }));
    expect(stage.setCalm).toHaveBeenLastCalledWith(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Play motion' }));
    expect(stage.setCalm).toHaveBeenLastCalledWith(false);
  });

  it('can be silenced, and stays silent the next time', async () => {
    const { unmount } = render(IslandWorld, props);
    await fireEvent.click(await screen.findByRole('button', { name: 'Turn sound off' }));
    unmount();
    render(IslandWorld, props);
    await fireEvent.click(await screen.findByRole('button', { name: 'Turn sound on' }));
    expect(screen.getByRole('button', { name: 'Turn sound off' })).toBeVisible();
  });

  it('makes no sound before someone presses something, or while they only use the keyboard', async () => {
    const made = vi.fn();
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          made();
          throw new Error('Enough to know that it was asked for');
        }
      }
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(IslandWorld, props);
    const button = await screen.findByRole('button', { name: 'Zoom in' });
    await fireEvent.click(button, { detail: 0 });
    expect(made).not.toHaveBeenCalled();
    await fireEvent.click(button, { detail: 1 });
    expect(made).toHaveBeenCalledOnce();
  });
});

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
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: -1, push: 1, motor: false });
    await fireEvent.keyUp(helm, { key: 'a', code: 'KeyA' });
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: 0, push: 1, motor: false });
    await fireEvent.blur(helm);
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: 0, push: 0, motor: false });
  });

  it('goes by sail or by motor, and remembers which', async () => {
    const helm = await takeHelm();
    await fireEvent.keyDown(helm, { key: 'm', code: 'KeyM' });
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: 0, push: 0, motor: true });
    expect(screen.getByRole('switch', { name: 'Motor' })).toBeChecked();
    // Sending it somewhere doesn't change the choice.
    await fireEvent.click(screen.getByRole('link', { name: /Ann/ }));
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: 0, push: 0, motor: true });
    cleanup();
    await takeHelm();
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: 0, push: 0, motor: true });
    await fireEvent.click(screen.getByRole('switch', { name: 'Motor' }));
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: 0, push: 0, motor: false });
  });

  it('has a lever that stays for the motor, and springs back under sail', async () => {
    const helm = await takeHelm();
    const lever = screen.getByRole<HTMLInputElement>('slider', { name: 'Sails, filled or loose' });
    await fireEvent.input(lever, { target: { value: '1' } });
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: 0, push: 1, motor: false });
    await fireEvent.pointerUp(lever);
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: 0, push: 0, motor: false });
    await fireEvent.keyDown(helm, { key: 'm', code: 'KeyM' });
    await fireEvent.input(lever, { target: { value: '1' } });
    await fireEvent.pointerUp(lever);
    expect(stage.steer).toHaveBeenLastCalledWith({ turn: 0, push: 1, motor: true });
  });

  it('shows the wind, and says when the boat lies head to it', async () => {
    const wind = { angle: -Math.PI / 2, speed: 5 };
    stage.log.mockReturnValue({ speed: 0, motor: false, hoist: 1, wind, caught: true });
    await takeHelm();
    expect(await screen.findByText('Head to wind: turn away.')).toBeVisible();
    expect(screen.getByText('10 knots, from the left')).toBeInTheDocument();
    stage.log.mockReturnValue(null);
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

  it('sends the vehicle to an island whose name is pressed', async () => {
    await takeHelm();
    await fireEvent.click(await label('Ann'));
    expect(stage.sailTo).toHaveBeenLastCalledWith('ann');
    expect(followed).toBeNull();
    await waitFor(() =>
      expect(screen.getAllByRole('status').map((each) => each.textContent)).toContain(
        'Sailing to Ann'
      )
    );
  });

  it('steers on after a press on a button, but leaves the keyboard where it is', async () => {
    const helm = await takeHelm();
    const zoom = screen.getByRole('button', { name: 'Zoom in' });
    zoom.focus();
    await fireEvent.click(zoom, { detail: 0 });
    expect(zoom).toHaveFocus();
    await fireEvent.click(zoom, { detail: 1 });
    await waitFor(() => expect(helm).toHaveFocus());
  });

  it('stops on Escape from anywhere in it', async () => {
    await takeHelm();
    await fireEvent.keyDown(screen.getByRole('button', { name: 'Zoom in' }), { key: 'Escape' });
    expect(stage.drive).toHaveBeenLastCalledWith(null);
  });

  it('flies with power, rudder and yoke', async () => {
    const helm = await takeHelm('Fly the Cessna');
    await fireEvent.keyDown(helm, { key: 'w', code: 'KeyW' });
    await fireEvent.keyDown(helm, { key: 'a', code: 'KeyA' });
    await fireEvent.keyDown(helm, { key: 'ArrowRight', code: 'ArrowRight' });
    const flown = { turn: 1, push: 0, power: 1, rudder: -1, throttle: undefined };
    expect(stage.steer).toHaveBeenLastCalledWith(flown);
    await fireEvent.keyUp(helm, { key: 'w', code: 'KeyW' });
    await fireEvent.keyUp(helm, { key: 'a', code: 'KeyA' });
    expect(stage.steer).toHaveBeenLastCalledWith({ ...flown, power: 0, rudder: undefined });
  });

  it('has a power lever that is only sent while someone holds it', async () => {
    await takeHelm('Fly the Cessna');
    const lever = screen.getByRole('slider', { name: 'Power' });
    await fireEvent.pointerDown(lever);
    await fireEvent.input(lever, { target: { value: '0.6' } });
    expect(stage.steer).toHaveBeenLastCalledWith(expect.objectContaining({ throttle: 0.6 }));
    await fireEvent.pointerUp(lever);
    await waitFor(() =>
      expect(stage.steer).toHaveBeenLastCalledWith(expect.objectContaining({ throttle: undefined }))
    );
    // With the keyboard there is nothing to let go of.
    await fireEvent.input(lever, { target: { value: '0.7' } });
    expect(stage.steer).toHaveBeenLastCalledWith(expect.objectContaining({ throttle: 0.7 }));
    await waitFor(() =>
      expect(stage.steer).toHaveBeenLastCalledWith(expect.objectContaining({ throttle: undefined }))
    );
  });

  it('gives a plane its real controls, and remembers that', async () => {
    const helm = await takeHelm('Fly the Cessna');
    await fireEvent.click(screen.getByRole('switch', { name: 'Real controls' }));
    await fireEvent.keyDown(helm, { key: 'ArrowDown', code: 'ArrowDown' });
    for (const shiftKey of [false, false, true]) {
      await fireEvent.keyDown(helm, { key: 'f', code: 'KeyF', shiftKey });
    }
    expect(stage.steer).toHaveBeenLastCalledWith(
      expect.objectContaining({ real: true, push: -1, flaps: 0.5 })
    );
    cleanup();
    await takeHelm('Fly the Cessna');
    expect(screen.getByRole('switch', { name: 'Real controls' })).toBeChecked();
  });

  it('shows the instruments', async () => {
    stage.reading.mockReturnValue({
      airspeed: 71.6,
      altitude: 212,
      climb: 480,
      heading: 7,
      pitch: 5,
      roll: -20.4,
      throttle: 1,
      flaps: 0,
      slip: 0,
      stall: false,
      mishap: false,
      homing: true,
    } as PlaneReading);
    await takeHelm('Fly the Cessna');
    expect(await screen.findByText('Airspeed')).toBeInTheDocument();
    expect(screen.getByText('72')).toBeInTheDocument();
    expect(screen.getByText('210')).toBeInTheDocument();
    expect(screen.getByText('Banked 20° to the left, nose 5° up')).toBeInTheDocument();
    expect(screen.queryByText('Climb')).toBeNull();
    await fireEvent.click(screen.getByRole('switch', { name: 'Real controls' }));
    expect(await screen.findByText('Climb')).toBeInTheDocument();
    // Without a word about it, it would seem that the controls are broken.
    expect(screen.getByText('Mountains ahead: turning back to the lake.')).toBeInTheDocument();
    stage.reading.mockReturnValue(null);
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
