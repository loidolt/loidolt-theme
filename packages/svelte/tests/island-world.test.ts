import { cleanup, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import IslandWorld from '../src/lib/components/IslandWorld.svelte';
import { createTerrain } from '../src/lib/terrain.js';
import type { WorldIsland } from '../src/lib/types.js';
import { isInside, readLoops } from '../src/lib/world-charts.js';
import { findSpots, levelMap } from '../src/lib/world-stage.js';

afterEach(cleanup);

const layers = createTerrain({
  seed: 'ann',
  levels: 7,
  width: 1000,
  height: 1000,
  detail: 48,
  spread: 0.37,
}).layers.map((path) => readLoops(path));
const levelAt = levelMap(
  layers.map((loops) =>
    loops.map((loop) => loop.map(([x, z]): [number, number] => [x * 1.5, z * 1.5]))
  ),
  30
);
const places = (['workshop', 'cabin', 'post', 'lighthouse', 'observatory'] as const).map(
  (kind) => ({
    kind,
    radius: 1.6,
  })
);

describe('findSpots', () => {
  const { spots, spare } = findSpots(levelAt, places, 20, 30);

  it('puts every building on land, apart from the others', () => {
    for (const [index, spot] of spots.entries()) {
      expect(isInside(layers[0], (spot.x / 30) * 20, (spot.z / 30) * 20)).toBe(true);
      for (const other of spots.slice(index + 1)) {
        expect(Math.hypot(spot.x - other.x, spot.z - other.z)).toBeGreaterThan(2);
      }
    }
  });

  it('puts the post by the near shore', () => {
    expect(spots[2].z).toBeGreaterThan(0);
    expect(spots[2].level).toBeLessThanOrEqual(2);
  });

  it('leaves room around buildings for trees', () => {
    expect(spare.length).toBeGreaterThan(0);
    for (const tree of spare) {
      for (const spot of spots) {
        expect(Math.hypot(spot.x - tree.x, spot.z - tree.z)).toBeGreaterThan(1.5);
      }
    }
  });

  it('leaves the ground free that it is told to', () => {
    const [{ x, z }] = spots;
    const [moved] = findSpots(levelAt, places, 0, 30, [[x, z]]).spots;
    expect(Math.hypot(moved.x - x, moved.z - z)).toBeGreaterThan(1);
  });

  it('is the same every time', () => {
    expect(findSpots(levelAt, places, 20, 30)).toEqual({ spots, spare });
  });
});

/** jsdom has no 3D, so this is what people get whose browser can't show the islands. */
describe('IslandWorld without 3D', () => {
  const islands: WorldIsland[] = [
    { id: 'home', name: 'Home', places: [] },
    {
      id: 'ann',
      name: 'Ann',
      href: 'https://ann.example.com/',
      external: true,
      places: [
        {
          id: 'shop',
          label: 'Woodworking',
          href: 'https://ann.example.com/shop',
          kind: 'sawmill',
          items: [{ id: 'lamp', label: 'Reading lamp', href: 'https://ann.example.com/lamp' }],
        },
      ],
    },
  ];
  const props = {
    islands,
    title: 'Family',
    hrefFor: (path: string | null) => (path ? `?visit=${path}` : '/'),
  };

  it('says so, and lists everything as links', async () => {
    render(IslandWorld, props);
    expect(await screen.findByText(/3D islands can't be shown/)).toBeInTheDocument();
    const list = within(screen.getByRole('navigation', { name: 'Everything on the islands' }));
    for (const [name, href] of [
      ['Ann', 'https://ann.example.com/'],
      ['Woodworking', 'https://ann.example.com/shop'],
      ['Reading lamp', 'https://ann.example.com/lamp'],
    ]) {
      const link = list.getByRole('link', { name });
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('data-sveltekit-reload');
    }
    expect(list.getByRole('heading', { name: 'Home' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows what is being visited, with the way back out of it', () => {
    render(IslandWorld, { ...props, visiting: 'ann/shop/lamp' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Reading lamp');
    expect(screen.getByRole('link', { name: 'Read about it: Reading lamp' })).toHaveAttribute(
      'href',
      'https://ann.example.com/lamp'
    );
    const trail = within(screen.getByRole('navigation', { name: 'Where you are' }));
    expect(trail.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '?visit=ann',
      '?visit=ann/shop',
    ]);
  });

  it('has the shortcut on the view of all islands only', async () => {
    const shortcut = { href: '/projects', label: 'See all projects' };
    const { rerender } = render(IslandWorld, { ...props, shortcut });
    expect(screen.getByRole('link', { name: 'See all projects' })).toHaveAttribute(
      'href',
      '/projects'
    );
    await rerender({ visiting: 'ann' });
    expect(screen.queryByRole('link', { name: 'See all projects' })).toBeNull();
  });

  it('shows what is around something unknown', async () => {
    const { rerender } = render(IslandWorld, { ...props, visiting: 'nobody' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Family');
    await rerender({ visiting: 'ann/gone' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ann');
  });
});
