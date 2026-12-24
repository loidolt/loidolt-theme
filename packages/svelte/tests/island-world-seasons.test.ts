import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import IslandWorld from '../src/lib/components/IslandWorld.svelte';
import { dayAt } from '../src/lib/world-seasons.js';

/** jsdom cannot draw the islands, so this stands in for them. */
const { stage } = vi.hoisted(() => {
  const known: Record<string, ReturnType<typeof vi.fn>> = {};
  return {
    stage: new Proxy(known, {
      get: (made, name: string) => (name === 'then' ? undefined : (made[name] ??= vi.fn())),
    }),
  };
});
vi.mock('../src/lib/world-stage.js', () => ({ createWorldStage: async () => stage }));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 24, 2, 40) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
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
          isNew: true,
          items: [
            { id: 'lamp', label: 'Reading lamp', href: '/lamp', isNew: true },
            { id: 'desk', label: 'Desk', href: '/desk' },
          ],
        },
      ],
    },
  ],
  title: 'Family',
  location: { name: 'Colorado', latitude: 39, longitude: -105, timeZone: 'America/Denver' },
  hrefFor: (path: string | null) => (path ? `?visit=${path}` : '/'),
};

describe('the time of year in IslandWorld', () => {
  it('says which holiday it is, in words', async () => {
    render(IslandWorld, { ...props, holidays: ['christmas' as const] });
    expect(await screen.findByText(/Christmas/)).toBeInTheDocument();
  });

  it('says nothing about holidays that nobody asked for', async () => {
    render(IslandWorld, props);
    expect(await screen.findByRole('button', { name: 'Next season' })).toBeInTheDocument();
    expect(screen.queryByText(/Christmas/)).toBeNull();
  });

  it('goes through the year at a press, and back to today', async () => {
    render(IslandWorld, { ...props, holidays: ['christmas' as const, 'new-year' as const] });
    const next = await screen.findByRole('button', { name: 'Next season or holiday' });
    await fireEvent.click(next);
    expect(dayAt(stage.setDay.mock.calls[0][0])).toMatchObject({ month: 12, day: 31 });
    expect(screen.getByText(/New Year/)).toBeInTheDocument();
    await fireEvent.click(next);
    expect(screen.getByText(/Winter/)).toBeInTheDocument();
    // January's snow is not what lies there today.
    expect(stage.setWeather.mock.lastCall![0].snowCover).toBeGreaterThan(0);
    await fireEvent.click(screen.getByRole('button', { name: /live/i }));
    expect(screen.queryByText(/Winter/)).toBeNull();
  });
});

describe('what is new in IslandWorld', () => {
  it('marks it on the way there, and links to it from the island', async () => {
    const { rerender } = render(IslandWorld, props);
    const islands = within(await screen.findByRole('navigation', { name: 'Islands' }));
    expect(islands.getByRole('link', { name: 'Ann New' })).toBeInTheDocument();
    expect(islands.getByRole('link', { name: 'Home' })).toBeInTheDocument();
    await rerender({ visiting: 'ann' });
    expect(screen.getByRole('heading', { name: 'New here' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reading lamp' })).toHaveAttribute(
      'href',
      '?visit=ann/shop/lamp'
    );
    expect(screen.queryByRole('link', { name: 'Desk' })).toBeNull();
  });
});
