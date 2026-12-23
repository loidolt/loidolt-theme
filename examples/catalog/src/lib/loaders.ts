/*
 * Registers what the optional pieces of the chart, map and docs packages need, once, from the
 * root layout. MapLibre 6's web worker is a separate file its own code cannot point a bundler
 * at; `?worker&url` has Vite bundle it and hand back where it went.
 */
import { setHighlighterLoader, setMermaidLoader } from '@loidolt/theme-docs';
import { setDeckLoader, setMapLibreWorkerUrl } from '@loidolt/theme-maps';
import { setThreeLoader } from '@loidolt/theme-svelte';
import maplibreWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

setMapLibreWorkerUrl(maplibreWorker);

// deck.gl is optional for @loidolt/theme-maps; only the DeckOverlay page loads it.
setDeckLoader(() => import('@deck.gl/mapbox'));

// Shiki and Mermaid are optional for @loidolt/theme-docs: registered here, loaded on first use.
setHighlighterLoader(() => import('shiki'));
setMermaidLoader(() => import('mermaid').then((module) => module.default));

// three.js is optional for @loidolt/theme-svelte; only the ModelViewer and IslandWorld pages load it.
setThreeLoader(async () => {
  const [THREE, { GLTFLoader }, { OrbitControls }, { RoomEnvironment }] = await Promise.all([
    import('three'),
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    import('three/examples/jsm/controls/OrbitControls.js'),
    import('three/examples/jsm/environments/RoomEnvironment.js'),
  ]);
  return { THREE, GLTFLoader, OrbitControls, RoomEnvironment };
});
