/*
 * 3D models need three.js, which this package never imports itself. It is an optional peer you
 * register once, so apps without models do not pay for it:
 *
 *   import { setThreeLoader } from '@loidolt/theme-svelte';
 *   setThreeLoader(async () => {
 *     const [THREE, { GLTFLoader }, { OrbitControls }, { RoomEnvironment }] = await Promise.all([
 *       import('three'),
 *       import('three/examples/jsm/loaders/GLTFLoader.js'),
 *       import('three/examples/jsm/controls/OrbitControls.js'),
 *       import('three/examples/jsm/environments/RoomEnvironment.js'),
 *     ]);
 *     return { THREE, GLTFLoader, OrbitControls, RoomEnvironment };
 *   });
 */

/**
 * The parts of three.js the viewer uses. Left untyped on purpose: naming three's types here would
 * make every app install them.
 */
export interface ThreeModules {
  THREE: any;
  GLTFLoader: any;
  OrbitControls: any;
  RoomEnvironment: any;
}

export type ThreeLoader = () => Promise<ThreeModules>;

let registered: ThreeLoader | null = null;
let cached: Promise<ThreeModules> | null = null;

/** Registers how to load three.js — dynamic imports. `null` unregisters. */
export function setThreeLoader(loader: ThreeLoader | null): void {
  registered = loader;
  cached = null;
}

/** Resolves three.js through the registered loader, once. Rejects when none is registered. */
export function loadThree(): Promise<ThreeModules> {
  if (!registered) {
    return Promise.reject(
      new Error('ModelViewer needs three.js. Register it once with setThreeLoader().')
    );
  }
  cached ??= registered().catch((error) => {
    // A dropped connection should not stick: the next viewer tries again.
    cached = null;
    throw error;
  });
  return cached;
}
