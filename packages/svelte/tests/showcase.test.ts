import { render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ModelViewer from '../src/lib/components/ModelViewer.svelte';
import Terrain from '../src/lib/components/Terrain.svelte';
import Timeline from '../src/lib/components/Timeline.svelte';
import { createTerrain } from '../src/lib/terrain.js';
import { loadThree, setThreeLoader } from '../src/lib/three.js';

describe('createTerrain', () => {
  it('draws the same island for the same seed, and another one for another', () => {
    const first = createTerrain({ seed: 'crater-lake' });
    expect(createTerrain({ seed: 'crater-lake' })).toEqual(first);
    expect(createTerrain({ seed: 'grand-teton' }).layers).not.toEqual(first.layers);
  });

  it('gives every level a closed path, whatever the seed', () => {
    for (let index = 0; index < 60; index += 1) {
      const { layers } = createTerrain({ seed: `seed-${index}`, detail: 40 });
      expect(layers).toHaveLength(7);
      for (const layer of layers) {
        expect(layer).toMatch(/^M.*Z$/);
        expect(layer).not.toMatch(/NaN|Infinity/);
      }
    }
  });

  it('draws one level', () => {
    expect(createTerrain({ seed: 'a', levels: 1 }).layers[0]).toMatch(/^M.*Z$/);
  });
});

describe('Terrain', () => {
  it('keeps ids apart when the same island is drawn twice', () => {
    const { container } = render(Terrain, { seed: 'crater-lake' });
    render(Terrain, { seed: 'crater-lake' }, { baseElement: document.body });
    const ids = [...document.querySelectorAll('[id]')].map(({ id }) => id);
    expect(container.querySelectorAll('.ldt-terrain__layer')).toHaveLength(7);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('Timeline', () => {
  it('is an ordered list and links only the entries with an address', () => {
    render(Timeline, {
      items: [
        { id: 'a', title: 'Now', when: '2022 to now', current: true },
        { id: 'b', title: 'Then', href: '/then' },
      ],
    });
    expect(screen.getByRole('list').tagName).toBe('OL');
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['Then']);
  });
});

describe('ModelViewer', () => {
  afterEach(() => setThreeLoader(null));

  it('says so when three.js is missing', async () => {
    render(ModelViewer, { src: 'a.glb', label: 'A bracket' });
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('The 3D model could not be loaded.')
    );
    expect(screen.getByRole('application', { name: 'A bracket' })).toBeTruthy();
  });

  it('loads three.js once, and tries again after a failure', async () => {
    const modules = { THREE: {}, GLTFLoader: {}, OrbitControls: {}, RoomEnvironment: {} };
    const loader = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(modules);
    setThreeLoader(loader);
    await expect(loadThree()).rejects.toThrow('offline');
    await expect(loadThree()).resolves.toBe(modules);
    await loadThree();
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
