import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { setMapLibreLoader } from '../src/lib/maplibre.js';
import type { FeatureCollection, LngLat } from '../src/lib/core/types.js';
import { FakeMarker, createFakeMapLibre, lastMap } from './fakes/maplibre.js';
import DrawHarness from './fixtures/DrawHarness.svelte';

const markers: FakeMarker[] = [];

beforeEach(() => {
  markers.length = 0;
  setMapLibreLoader(() => ({
    ...createFakeMapLibre(),
    Marker: class extends FakeMarker {
      constructor(options: Record<string, unknown>) {
        super(options);
        markers.push(this);
      }
    },
  }));
});

const setup = async (props: { value?: FeatureCollection } = {}) => {
  const onChange = vi.fn<(value: FeatureCollection) => void>();
  const { container } = render(DrawHarness, { ...props, onChange });
  await screen.findByRole('button', { name: 'Line' });
  const map = lastMap();
  const press = async (...spots: LngLat[]) => {
    for (const [lng, lat] of spots) {
      map.fire('click', { lngLat: { lng, lat }, point: map.project([lng, lat]) });
      await Promise.resolve();
    }
  };
  return { map, press, onChange, container, last: () => onChange.mock.lastCall![0].features };
};

const start = (name: string) => userEvent.click(screen.getByRole('button', { name }));

const line: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'path',
      geometry: {
        type: 'LineString',
        coordinates: [
          [0, 0],
          [0, 1],
        ],
      },
      properties: { note: 'kept' },
    },
  ],
};

describe('MapDraw', () => {
  it('draws a line, finished by pressing its last point again', async () => {
    const { map, press, onChange, last } = await setup();
    await start('Line');
    expect(map.doubleClickZoom.enabled).toBe(false);
    await press([0, 0], [0, 5]);
    expect(onChange).not.toHaveBeenCalled();
    await press([0, 5]);
    expect(last()[0].geometry).toEqual({
      type: 'LineString',
      coordinates: [
        [0, 0],
        [0, 5],
      ],
    });
    expect(await screen.findByRole('button', { name: /^Line 1, ?556 km$/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await waitFor(() => expect(map.doubleClickZoom.enabled).toBe(true));
  });

  it('draws an area, closed by pressing its first corner', async () => {
    const { press, last } = await setup();
    await start('Area');
    await press([0, 0], [0, 5], [5, 5], [0, 0]);
    expect(last()[0].geometry).toEqual({
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [0, 5],
          [5, 5],
          [0, 0],
        ],
      ],
    });
  });

  it('draws a point with one press', async () => {
    const { press, last } = await setup();
    await start('Point');
    await press([3, 4]);
    expect(last()[0].geometry).toEqual({ type: 'Point', coordinates: [3, 4] });
    expect(screen.queryByText(/Select a spot/)).toBeNull();
  });

  it('can be used without a pointer, and undoes and cancels', async () => {
    const { map, onChange, last } = await setup();
    await start('Line');
    const finish = screen.getByRole('button', { name: 'Finish' });
    expect(finish).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Add map centre' }));
    map.jumpTo({ center: [6, 6] });
    await fireEvent.keyDown(map.canvas, { key: 'Enter' });
    expect(finish).toBeEnabled();
    await fireEvent.keyDown(map.canvas, { key: 'Backspace' });
    expect(finish).toBeDisabled();
    await fireEvent.keyDown(map.canvas, { key: 'Enter' });
    await userEvent.click(finish);
    expect(last()[0].geometry).toEqual({
      type: 'LineString',
      coordinates: [
        [5, 5],
        [6, 6],
      ],
    });
    // The buttons changed under the focus; it stays in the tool.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Point' })).toHaveFocus());

    await start('Area');
    await fireEvent.keyDown(map.canvas, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('reshapes a chosen shape by dragging a point, keeping its properties', async () => {
    const { last } = await setup({ value: line });
    expect(markers).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: /^Line 1/ }));
    await waitFor(() => expect(markers).toHaveLength(2));
    expect(screen.getByRole('button', { name: 'Point 2 of Line 1' })).toBeInTheDocument();
    markers[1].setLngLat([2, 2]);
    markers[1].fire('dragend');
    expect(last()[0]).toEqual({
      ...line.features[0],
      geometry: {
        type: 'LineString',
        coordinates: [
          [0, 0],
          [2, 2],
        ],
      },
    });
  });

  it('deletes a shape', async () => {
    const { last } = await setup({ value: line });
    await userEvent.click(screen.getByRole('button', { name: 'Delete Line 1' }));
    expect(last()).toEqual([]);
    expect(screen.queryByRole('list', { name: 'Drawn shapes' })).toBeNull();
  });

  it('passes axe while idle and while drawing', async () => {
    const { container } = await setup({ value: line });
    expect((await axe(container)).violations).toEqual([]);
    await start('Line');
    expect((await axe(container)).violations).toEqual([]);
  });
});
