import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import IslandWorld from '../src/lib/components/IslandWorld.svelte';
import { createTerrain } from '../src/lib/terrain.js';
import type { WorldIsland, WorldPlace } from '../src/lib/types.js';
import { findSpots, isInside, readLoops } from '../src/lib/world-stage.js';

afterEach(cleanup);

const layers = createTerrain({
  seed: 'ann',
  levels: 7,
  width: 1000,
  height: 1000,
  detail: 48,
  spread: 0.37,
}).layers.map((path) => readLoops(path));
const kinds: WorldPlace['kind'][] = ['project', 'project', 'cabin', 'mailbox', 'flag', 'map'];
const places = kinds.map((kind) => ({ kind }));

describe('findSpots', () => {
  const { spots, spare } = findSpots(layers, places, 20);

  it('puts every place on land, apart from the others', () => {
    for (const [index, spot] of spots.entries()) {
      expect(isInside(layers[0], spot.x, spot.z)).toBe(true);
      for (const other of spots.slice(index + 1)) {
        expect(Math.hypot(spot.x - other.x, spot.z - other.z)).toBeGreaterThan(2);
      }
    }
  });

  it('flies the flag highest and keeps the mailbox lowest', () => {
    const levels = spots.map(({ level }) => level);
    expect(levels[4]).toBe(Math.max(...levels));
    expect(levels[3]).toBe(Math.min(...levels));
  });

  it('leaves room around places for trees', () => {
    expect(spare.length).toBeGreaterThan(0);
    for (const tree of spare) {
      for (const spot of spots) {
        expect(Math.hypot(spot.x - tree.x, spot.z - tree.z)).toBeGreaterThan(1.5);
      }
    }
  });

  it('is the same every time', () => {
    expect(findSpots(layers, places, 20)).toEqual({ spots, spare });
  });
});

describe('IslandWorld', () => {
  const islands: WorldIsland[] = [
    { id: 'home', name: 'Home', visitHref: '?visit=home', places: [] },
    {
      id: 'ann',
      name: 'Ann',
      visitHref: '?visit=ann',
      href: 'https://ann.example.com/',
      external: true,
      places: [
        { id: 'about', label: 'About', href: 'https://ann.example.com/about', kind: 'cabin' },
      ],
    },
  ];
  const props = { islands, title: 'Family', homeHref: '/' };

  it('lists the islands as links', () => {
    render(IslandWorld, props);
    const list = within(screen.getByRole('navigation', { name: 'Islands' }));
    expect(list.getByRole('link', { name: 'Ann' })).toHaveAttribute('href', '?visit=ann');
  });

  it('lists the places of the island being visited, and moves on to its name', async () => {
    const { rerender } = render(IslandWorld, props);
    await rerender({ visiting: 'ann' });
    const about = screen.getByRole('link', { name: 'About' });
    expect(about).toHaveAttribute('href', 'https://ann.example.com/about');
    expect(about).toHaveAttribute('data-sveltekit-reload');
    expect(screen.getByRole('link', { name: 'All islands' })).toHaveAttribute('href', '/');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Ann' })).toHaveFocus());
  });

  it('shows all islands for an unknown one', () => {
    render(IslandWorld, { ...props, visiting: 'nobody' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Family');
  });

  it('says so when there is no 3D, and keeps the list', async () => {
    render(IslandWorld, props);
    expect(await screen.findByText(/3D view can't be shown/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Ann' })).toHaveLength(1);
  });
});
