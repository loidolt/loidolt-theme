import { createTerrain } from './terrain.js';
import { loadThree } from './three.js';
import { colorSchemeOf, normalizeColor } from './token-colors.svelte.js';
import type { WorldIsland, WorldItem, WorldLocation, WorldPlace, WorldVehicle } from './types.js';
import { cloth, createMist, createSmoke, stream, sway } from './world-blown.js';
import { buildPine, buildRock, rise, shapeLand, type Cover } from './world-land.js';
import {
  angleTo,
  createPilot,
  groundAt,
  type Craft,
  type Destination,
  type Harbour,
  type Helm,
  type Pilot,
  type Rock,
} from './world-pilot.js';
import {
  buildPlace,
  ITEM_SIZE,
  MOST_ITEMS,
  placeRadius,
  showItem,
  type BuiltPlace,
  type PlaceKit,
} from './world-places.js';
import { createSea, shoreMap, swellAt } from './world-sea.js';
import { createPace, guessQuality } from './world-quality.js';
import { ARRIVAL, createSky, hourAt, HOURS } from './world-sky.js';
import { panBy, parentOf, whereIs, type Region, type View } from './world-view.js';
import {
  buildBoat,
  buildBuoy,
  buildDock,
  buildPlane,
  buildSock,
  buildStreamer,
} from './world-vehicles.js';
import { createCover, createFall, FAIR, roughness, type Weather } from './world-weather.js';
import { createWind } from './world-wind.js';

export interface WorldStageOptions {
  islands: WorldIsland[];
  /** Holds one element per `data-label`, which is the path of what it names. */
  labels: () => HTMLElement | null;
  /** Cuts between views instead of flying, and stills the water. */
  calm: boolean;
  /** Whose time of day it is. Without one, time passes as someone travels. */
  location?: WorldLocation | null;
  /** Someone picked something, or the space around it, which leads back out. */
  onpick: (path: string | null) => void;
  /** Someone moved the view until it was of something else. It is there already. */
  ondrift: (path: string | null) => void;
  onhover: (path: string | null) => void;
  /** Someone pressed the boat or the plane. */
  onboard: (vehicle: WorldVehicle) => void;
  /** The island whose dock the vehicle is close to has changed. */
  onnear: (island: string | null) => void;
  /** The vehicle has docked. */
  ondock: (island: string) => void;
}

/** What covers the picture, in pixels from its edges. */
export interface Margins {
  left: number;
  top: number;
  bottom: number;
  /** Boxes that labels keep clear of: left, top, right and bottom. */
  taken: Array<[number, number, number, number]>;
}

export interface WorldStage {
  /** Goes to `island`, `island/place` or `island/place/item`, or back out to the whole sea. */
  visit(path: string | null): void;
  highlight(path: string | null): void;
  /** So that the view centres in what is left. */
  setMargins(margins: Margins): void;
  /** Stills everything that moves by itself, or lets it go on. */
  setCalm(calm: boolean): void;
  turn(radians: number): void;
  zoom(factor: number): void;
  reset(): void;
  /** Takes the helm of a vehicle, or leaves it. */
  drive(vehicle: WorldVehicle | null): void;
  steer(helm: Helm): void;
  /** Lets the vehicle find its own way to an island and dock there. */
  sailTo(island: string): void;
  setWeather(weather: Weather): void;
  /** Moves on to the next time of day, stays there, and says what it is called. */
  pass(): string;
  /** Goes back to the time it really is. */
  live(): void;
  recolor(): void;
  destroy(): void;
}

type Point = [number, number];

/** The contour drawing's own units, and how many world units a small island's square covers. */
const DRAWING = 1000;
const SPAN = 20;
/** An island grows with what stands on it, so its buildings never crowd each other. */
const spanFor = (places: WorldPlace[]) =>
  Math.min(38, 14 + places.reduce((sum, place) => sum + radiusOf(place), 0));
const radiusOf = ({ kind, items }: Pick<WorldPlace, 'kind' | 'items'>) =>
  placeRadius(kind, Math.min(MOST_ITEMS, items?.length ?? 0));
/** Height of one layer. */
const STEP = 0.64;
const FIELD_OF_VIEW = 34;
/** Hours that go by for each unit of the world someone travels. Nothing passes while they rest. */
const HOURS_PER_UNIT = 0.006;

const smooth = (rate: number, seconds: number) => 1 - Math.exp(-rate * seconds);

/** A repeatable stream of 0–1 values. */
function randomFrom(seed: string): () => number {
  let state = 0x9e3779b9;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 0x85ebca6b) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Reads the closed `M … Q … Z` loops `createTerrain` writes, centred and in world units. */
export function readLoops(path: string, span = SPAN): Point[][] {
  const scale = span / DRAWING;
  const at = (x: number, y: number): Point => [
    (x - DRAWING / 2) * scale,
    (y - DRAWING / 2) * scale,
  ];
  return path
    .split('Z')
    .filter(Boolean)
    .map((loop) => {
      const numbers = loop.match(/-?\d+(\.\d+)?/g)!.map(Number);
      let from: Point = [numbers[0], numbers[1]];
      const points: Point[] = [];
      for (let index = 2; index + 3 < numbers.length; index += 4) {
        const [cx, cy, x, y] = numbers.slice(index, index + 4);
        points.push(at(from[0] * 0.25 + cx * 0.5 + x * 0.25, from[1] * 0.25 + cy * 0.5 + y * 0.25));
        points.push(at(x, y));
        from = [x, y];
      }
      return points;
    });
}

export function isInside(loops: Point[][], x: number, y: number): boolean {
  let inside = false;
  for (const loop of loops) {
    for (let index = 0, last = loop.length - 1; index < loop.length; last = index, index += 1) {
      const [ax, ay] = loop[index];
      const [bx, by] = loop[last];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
  }
  return inside;
}

const area = (loop: Point[]) =>
  loop.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = loop[(index + 1) % loop.length];
    return sum + x * nextY - nextX * y;
  }, 0) / 2;

export interface Spot {
  x: number;
  z: number;
  /** Layers under it, on average. */
  level: number;
}

/**
 * How many layers lie under a point. Drawn onto a grid once, row by row, because the spots below
 * ask for thousands of points.
 */
function levelMap(layers: Point[][][], span: number): (x: number, z: number) => number {
  const cells = 160;
  const cell = span / cells;
  const levels = new Uint8Array(cells * cells);
  for (const loops of layers) {
    for (let row = 0; row < cells; row += 1) {
      const y = (row + 0.5) * cell - span / 2;
      const crossings: number[] = [];
      for (const loop of loops) {
        loop.forEach(([ax, ay], index) => {
          const [bx, by] = loop[(index + 1) % loop.length];
          if (ay > y !== by > y) crossings.push(((bx - ax) * (y - ay)) / (by - ay) + ax);
        });
      }
      crossings.sort((one, other) => one - other);
      for (let index = 0; index + 1 < crossings.length; index += 2) {
        const from = Math.max(0, Math.ceil((crossings[index] + span / 2) / cell - 0.5));
        const to = Math.min(cells, (crossings[index + 1] + span / 2) / cell - 0.5);
        for (let column = from; column < to; column += 1) levels[row * cells + column] += 1;
      }
    }
  }
  return (x, z) => {
    const column = Math.floor((x + span / 2) / cell);
    const row = Math.floor((z + span / 2) / cell);
    const outside = column < 0 || row < 0 || column >= cells || row >= cells;
    return outside ? 0 : levels[row * cells + column];
  };
}

/**
 * Finds a spot for each place: level ground, apart from the others, and where its kind belongs.
 * Always the same for the same island and places.
 */
export function findSpots(
  layers: Point[][][],
  places: Pick<WorldPlace, 'kind' | 'items'>[],
  extra = 0,
  span = SPAN,
  /** Ground to leave free, such as where a dock comes ashore. */
  free: Point[] = []
): { spots: Spot[]; spare: Spot[] } {
  const levelAt = levelMap(layers, span);
  const taken = free.map(([x, z]) => ({ x, z, radius: 1 }));
  const candidates: Array<{ x: number; z: number; here: number }> = [];
  for (let index = 0; index < 900; index += 1) {
    const radius = (Math.sqrt(index / 900) * span) / 2;
    const angle = index * 2.399963;
    const [x, z] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    const here = levelAt(x, z);
    if (here > 0) candidates.push({ x, z, here });
  }

  function pick(kind: WorldPlace['kind'], radius: number): Spot {
    let best: Spot = { x: 0, z: 0, level: 1 };
    let most = -Infinity;
    for (const { x, z, here } of candidates) {
      const around = Array.from({ length: 8 }, (_, step) =>
        levelAt(x + Math.cos(step * 0.785) * radius, z + Math.sin(step * 0.785) * radius)
      );
      const level = Math.round((around.reduce((sum, each) => sum + each, here) / 9) * 2) / 2;
      const steep = Math.max(...around, here) - Math.min(...around, here);
      const wet = around.filter((each) => each === 0).length;
      const crowded = taken.reduce(
        (sum, each) => sum + Math.max(0, radius + each.radius - Math.hypot(x - each.x, z - each.z)),
        0
      );
      let score = -steep - wet * 3 - crowded * 40 + z * 0.12;
      // By the near shore, where whoever arrives sees it first.
      if (kind === 'post') score += z * 0.5 - level;
      // Out on a point.
      if (kind === 'lighthouse') score += Math.hypot(x, z) * 0.5;
      if (score > most) [best, most] = [{ x, z, level: Math.max(1, level) }, score];
    }
    taken.push({ x: best.x, z: best.z, radius });
    return best;
  }

  const spots: Spot[] = new Array(places.length);
  // The largest choose first: they are the hardest to find room for.
  const order = places
    .map((place, index) => ({ kind: place.kind, radius: radiusOf(place), index }))
    .sort((a, b) => b.radius - a.radius || a.index - b.index);
  for (const { kind, radius, index } of order) spots[index] = pick(kind, radius);

  const spare: Spot[] = [];
  for (let index = 0; index < extra; index += 1) {
    const open = candidates.filter(
      ({ x, z, here }) =>
        here > 1 &&
        here < layers.length &&
        [0, 1.57, 3.14, 4.71].every(
          (turn) => levelAt(x + Math.cos(turn) * 0.3, z + Math.sin(turn) * 0.3) === here
        ) &&
        taken.every((other) => Math.hypot(x - other.x, z - other.z) > other.radius + 0.7) &&
        spare.every((other) => Math.hypot(x - other.x, z - other.z) > 0.5)
    );
    if (open.length === 0) break;
    const { x, z, here } = open[(index * 37) % open.length];
    spare.push({ x, z, level: here });
  }
  return { spots, spare };
}

/**
 * Paints the scene uses, as CSS, so presets reach into the world too. The base colours rather than
 * the roles: a wall is the same red at night, there is only less light on it.
 */
const PAINTS = {
  paper: 'color-mix(in srgb, var(--loidolt-color-panel) 88%, var(--loidolt-color-sequential-3))',
  ink: 'color-mix(in srgb, var(--loidolt-color-deep) 86%, var(--loidolt-color-info))',
  accent: 'color-mix(in srgb, var(--loidolt-color-orange) 84%, var(--loidolt-color-sequential-5))',
  wood: 'color-mix(in srgb, var(--loidolt-color-sequential-3) 58%, var(--loidolt-color-deep))',
  bark: 'color-mix(in srgb, var(--loidolt-color-sequential-5) 42%, var(--loidolt-color-deep))',
  leaf: 'color-mix(in srgb, var(--loidolt-color-series-3) 58%, var(--loidolt-color-deep))',
  slate: 'color-mix(in srgb, var(--loidolt-color-info) 72%, var(--loidolt-color-deep))',
  stone: 'color-mix(in srgb, var(--loidolt-color-deep) 58%, var(--loidolt-color-panel-alt))',
  foam: 'var(--loidolt-color-panel)',
} as const;
/** What an island is covered with, by its palette. */
const COVERS: Record<string, Record<Cover, string>> = {
  warm: {
    sand: 'color-mix(in srgb, var(--loidolt-color-sequential-1) 62%, var(--loidolt-color-sequential-3))',
    rock: 'color-mix(in srgb, var(--loidolt-color-sequential-5) 26%, color-mix(in srgb, var(--loidolt-color-deep) 55%, var(--loidolt-color-panel-alt)))',
    grass:
      'color-mix(in srgb, var(--loidolt-color-sequential-3) 48%, var(--loidolt-color-series-3))',
    top: 'color-mix(in srgb, var(--loidolt-color-orange) 20%, var(--loidolt-color-sequential-3))',
  },
  moss: {
    sand: 'color-mix(in srgb, var(--loidolt-color-panel-alt) 62%, var(--loidolt-color-sequential-3))',
    rock: 'color-mix(in srgb, var(--loidolt-color-info) 24%, color-mix(in srgb, var(--loidolt-color-deep) 55%, var(--loidolt-color-panel-alt)))',
    grass:
      'color-mix(in srgb, var(--loidolt-color-series-3) 88%, var(--loidolt-color-sequential-3))',
    top: 'color-mix(in srgb, var(--loidolt-color-series-3) 66%, var(--loidolt-color-panel-alt))',
  },
  slate: {
    sand: 'color-mix(in srgb, var(--loidolt-color-panel-alt) 70%, var(--loidolt-color-info))',
    rock: 'color-mix(in srgb, var(--loidolt-color-info) 40%, var(--loidolt-color-deep))',
    grass: 'color-mix(in srgb, var(--loidolt-color-info) 45%, var(--loidolt-color-series-3))',
    top: 'color-mix(in srgb, var(--loidolt-color-panel) 80%, var(--loidolt-color-info))',
  },
};
type Paint = keyof typeof PAINTS;

/** Draws the islands in `container`. Browser only. */
export async function createWorldStage(
  container: HTMLElement,
  options: WorldStageOptions
): Promise<WorldStage> {
  const { THREE, GLTFLoader, RoomEnvironment } = await loadThree();
  const { islands, labels } = options;
  let { calm } = options;

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  let quality = guessQuality();
  /** How many pixels to draw for each on the page. */
  const sharpen = (sharpness: number) =>
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, { low: 1.25, medium: 1.5, high: 2 }[quality]) * sharpness
    );
  sharpen(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Nothing that casts a shadow moves by itself.
  renderer.shadowMap.autoUpdate = false;
  container.append(renderer.domElement);
  const canvas: HTMLCanvasElement = renderer.domElement;
  canvas.style.touchAction = 'none';

  const scene = new THREE.Scene();
  const generator = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = generator.fromScene(room, 0.04).texture;
  room.dispose?.();
  generator.dispose();

  const air = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024);
  sun.shadow.normalBias = 0.12;
  sun.shadow.radius = 2;
  scene.add(air, sun, sun.target);
  const sky = createSky(THREE);
  scene.add(sky.dome);
  const wind = createWind(THREE, calm);
  scene.fog = new THREE.Fog(0xffffff, 60, 200);
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.5, 1500);

  // ---------- Colours ----------
  const painted: Array<{ material: any; css: string; palette?: string }> = [];
  const lamps: any[] = [];
  const cache = new Map<string, any>();
  const foam = new THREE.Color();

  const { cover, amount: covered } = createCover(THREE);
  function material(css: string, palette?: string, grained = false, indoors = false) {
    const key = `${palette ?? ''}|${css}|${grained}|${indoors}`;
    if (!cache.has(key)) {
      const made = new THREE.MeshStandardMaterial({
        roughness: 0.95,
        metalness: 0,
        flatShading: true,
        vertexColors: grained,
      });
      if (!indoors) cover(made);
      cache.set(key, made);
      painted.push({ material: made, css, palette });
    }
    return cache.get(key);
  }
  const paint = (name: Paint, indoors = false) => material(PAINTS[name], undefined, false, indoors);

  // Of their own, because the wind moves everything that is made of them.
  const needle = sway(material(PAINTS.leaf, 'needle'), wind);
  const fabric = cloth(material(PAINTS.accent, 'cloth'), wind);
  fabric.side = THREE.DoubleSide;
  /** The wind on the boat's own streamer, which is partly of its own making. */
  const apparent = { value: 0 };
  const streaming = cloth(material(PAINTS.accent, 'streamer'), wind, apparent);
  streaming.side = THREE.DoubleSide;
  /** What turns to point down the wind. */
  const vanes: any[] = [];

  let scheme: 'light' | 'dark' | null = null;
  const location = options.location ?? null;
  const clockHour = () =>
    location ? hourAt(Date.now(), location.latitude, location.longitude) : 12;
  let hour = clockHour();
  /** The hour the light is on its way to. */
  let wanted = hour;
  /** Someone looks at another time of day than it is. */
  let held = false;
  /** The weather there is now, on its way to the one that was asked for. */
  const weather: Weather = { ...FAIR };
  let forecast: Weather | null = null;
  let turning = true;
  function recolor() {
    const probe = document.createElement('span');
    probe.hidden = true;
    container.append(probe);
    for (const { material: target, css, palette } of painted) {
      probe.className = palette ? `ldt-terrain--${palette}` : '';
      probe.style.color = css;
      target.color.set((normalizeColor(getComputedStyle(probe).color) ?? '#888888').slice(0, 7));
    }
    probe.style.color = PAINTS.foam;
    foam.set((normalizeColor(getComputedStyle(probe).color) ?? '#eeeeee').slice(0, 7));
    probe.remove();
    const next = colorSchemeOf(container);
    if (next !== scheme) {
      scheme = next;
      if (!location) hour = wanted = ARRIVAL[next];
    }
    light();
  }

  /** The colour of rain and snow in this light. */
  const glimmer = new THREE.Color();
  let lit = NaN;
  let rough = 1;
  /** Puts the light of the hour on everything. */
  function light() {
    lit = hour;
    sky.set(hour, weather);
    covered.value = weather.snowCover;
    sea.uniforms.rough.value = rough = roughness(weather.wind);
    sea.uniforms.rain.value = calm ? 0 : weather.rain;
    const { now: there } = sky;
    air.color.copy(there.air);
    air.groundColor.copy(there.deep).lerp(there.air, 0.35);
    air.intensity = there.fill * 1.5;
    sun.color.copy(there.sun);
    sun.intensity = there.strength * 1.25;
    scene.environmentIntensity = 0.1 * (1 - there.lamps * 0.7);
    scene.fog.color.copy(there.horizon);
    for (const each of lamps) each.emissiveIntensity = there.lamps * 1.7;
    halo.opacity = there.lamps * 0.8;
    shaft.opacity = there.lamps * 0.3;
    lantern.intensity = there.lamps * 16;
    headlamp.intensity = there.lamps * 260;
    sea.uniforms.glow.value = there.lamps;
    sea.uniforms.foam.value.copy(foam);
    const bright = 1 - Math.max(0, there.lamps - 0.4) * 1.05;
    glimmer.copy(there.horizon).lerp(foam, 0.6 - there.lamps * 0.3);
    spray.color.copy(foam).multiplyScalar(bright);
    buoy.material.color.copy(foam);
    shadows = true;
    dirty = true;
  }

  // ---------- Building ----------
  const mesh = (geometry: any, surface: any, x = 0, y = 0, z = 0) => {
    const made = new THREE.Mesh(geometry, surface);
    made.position.set(x, y, z);
    made.castShadow = true;
    made.receiveShadow = true;
    return made;
  };

  function lamp(color = 0xffc46b) {
    const glass = new THREE.MeshStandardMaterial({ color: 0x2f4a55, emissive: color });
    lamps.push(glass);
    return glass;
  }
  // A soft disc around every lamp, which is what light looks like in fog.
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = haloCanvas.height = 64;
  const brush = haloCanvas.getContext('2d');
  if (brush) {
    const fade = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, 'rgba(255, 214, 150, 1)');
    fade.addColorStop(0.18, 'rgba(255, 190, 110, 0.5)');
    fade.addColorStop(1, 'rgba(255, 170, 80, 0)');
    brush.fillStyle = fade;
    brush.fillRect(0, 0, 64, 64);
  }
  const halo = new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(haloCanvas),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    fog: false,
  });
  /** Lamps the water mirrors, and how wide their light falls. */
  const shining: Array<{ from: any; width: number }> = [];
  function glow(parent: any, x: number, y: number, z: number, size: number, width = 0) {
    const made = new THREE.Sprite(halo);
    made.position.set(x, y, z);
    made.scale.setScalar(size);
    made.raycast = () => {};
    parent.add(made);
    if (width) shining.push({ from: made, width });
  }
  const shaft = new THREE.MeshBasicMaterial({
    color: 0xffd9a0,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const beams: any[] = [];
  /** Where smoke comes out. */
  const mouths: any[] = [];

  function chart(seed: string, levels: number, span: number, detail: number) {
    const terrain = createTerrain({
      seed,
      levels,
      width: DRAWING,
      height: DRAWING,
      detail,
      spread: 0.37,
    });
    return terrain.layers.map((path) => readLoops(path, span));
  }

  /** A small relief of cut sheets, for something that has no picture. */
  function stack(seed: string, palette: string, levels: number, span: number, detail: number) {
    const layers = chart(seed, levels, span, detail);
    const group = new THREE.Group();
    const step = (STEP * span) / SPAN;
    layers.forEach((loops, index) => {
      const outward = Math.sign(
        area(
          loops.reduce((a, b) => (Math.abs(area(a)) > Math.abs(area(b)) ? a : b), loops[0] ?? [])
        )
      );
      const vectors = (loop: Point[]) => loop.map(([x, y]) => new THREE.Vector2(x, -y));
      const lands = loops.filter((loop) => Math.sign(area(loop)) === outward);
      const lakes = loops.filter((loop) => Math.sign(area(loop)) !== outward);
      const shapes = lands.map((land) => {
        const shape = new THREE.Shape(vectors(land));
        for (const lake of lakes) {
          if (isInside([land], ...lake[0])) shape.holes.push(new THREE.Path(vectors(lake)));
        }
        return shape;
      });
      const geometry = new THREE.ExtrudeGeometry(shapes, { depth: step, bevelEnabled: false });
      geometry.rotateX(-Math.PI / 2);
      const land = mesh(
        geometry,
        material(`var(--ldt-land-${index + 1})`, palette),
        0,
        index * step
      );
      group.add(land);
    });
    return group;
  }

  const loader = new THREE.TextureLoader();
  function picture(src: string, ready: (texture: any) => void) {
    loader.load(src, (texture: any) => {
      if (destroyed) return texture.dispose();
      texture.colorSpace = THREE.SRGBColorSpace;
      ready(texture);
      dirty = true;
    });
  }

  /** Something on show in a place. */
  interface Stand {
    item: WorldItem;
    path: string;
    group: any;
    /** Its model is on the way, or there. */
    loaded?: boolean;
    furnished?: any;
  }
  interface Slot {
    island: string;
    path: string;
    place: WorldPlace;
    built: BuiltPlace;
    stands: Stand[];
    /** Its things on show are there, or on the way. */
    stocked: boolean;
    /** How far open it is, and how warm its windows are: 0 to 1. */
    open: number;
    warmth: number;
  }
  interface Home {
    island: WorldIsland;
    group: any;
    slots: Slot[];
    top: number;
    /** Points that have to be in view to see all of it. */
    reach: any[];
    /** How far from its middle the land goes. */
    radius: number;
  }

  const kit: PlaceKit & { mesh: any; paint: any } = {
    THREE,
    mesh,
    paint,
    lamp,
    glow,
    picture,
    relief: stack,
    fabric,
    vanes,
    mouths,
    beams,
    shaft,
  };
  let destroyed = false;
  let dirty = true;
  /** The islands' shadows have to be worked out anew. */
  let shadows = true;
  const homes: Home[] = [];
  const harbours: Harbour[] = [];
  const outer = Math.max(1, islands.length - 1);
  // Far enough out to keep clear of the middle one and of each other.
  const widest = Math.max(...islands.slice(1).map(({ places }) => spanFor(places)), 0);
  // And with open water between them, or there would be nowhere to sail.
  const ring = Math.max(
    (spanFor(islands[0]?.places ?? []) + widest) * 1.08,
    outer > 1 ? (widest * 1.7) / (2 * Math.sin(Math.PI / outer)) : 0
  );
  const pine = buildPine(THREE);
  const lands: Array<{ x: number; z: number; heightAt: (x: number, z: number) => number }> = [];

  /** Puts shaped land into a group, and a little unevenness into its colours. */
  function settle(
    group: any,
    faces: Record<Cover, number[]>,
    palette: string,
    random: () => number
  ) {
    for (const [cover, points] of Object.entries(faces) as Array<[Cover, number[]]>) {
      if (points.length === 0) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      const tones: number[] = [];
      for (let index = 0; index < points.length; index += 9) {
        const tone = 0.86 + random() * 0.24;
        for (let corner = 0; corner < 9; corner += 1) tones.push(tone);
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
      geometry.computeVertexNormals();
      group.add(mesh(geometry, material((COVERS[palette] ?? COVERS.warm)[cover], undefined, true)));
    }
  }
  function plant(
    group: any,
    spots: Array<{ x: number; y: number; z: number }>,
    random: () => number
  ) {
    const needles = new THREE.InstancedMesh(pine.needles, needle, spots.length);
    const trunks = new THREE.InstancedMesh(pine.trunk, paint('bark'), spots.length);
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const tone = new THREE.Color();
    spots.forEach(({ x, y, z }, at) => {
      const scale = 0.7 + random() * 0.85;
      turn.setFromEuler(
        new THREE.Euler((random() - 0.5) * 0.12, random() * 6, (random() - 0.5) * 0.12)
      );
      matrix.compose(
        new THREE.Vector3(x, y - 0.05, z),
        turn,
        new THREE.Vector3(scale, scale * (0.95 + random() * 0.45), scale)
      );
      needles.setMatrixAt(at, matrix);
      trunks.setMatrixAt(at, matrix);
      needles.setColorAt(at, tone.setScalar(0.72 + random() * 0.5));
    });
    needles.castShadow = needles.receiveShadow = trunks.castShadow = true;
    group.add(needles, trunks);
  }

  islands.forEach((island, index) => {
    const palette = island.palette ?? 'warm';
    const span = spanFor(island.places);
    const layers = chart(island.seed ?? island.id, 7, span, 48);
    const group = new THREE.Group();
    const step = (STEP * span) / SPAN;
    // The first island is home; the others lie around it, the nearest ones in front.
    const angle = outer === 1 ? 0.35 : Math.PI * 0.12 + ((index - 1) / outer) * Math.PI * 2;
    if (index > 0) group.position.set(Math.cos(angle) * ring, 0, Math.sin(angle) * ring);
    group.userData = { island: island.id };

    const coast = layers[0].reduce((a, b) => (Math.abs(area(a)) > Math.abs(area(b)) ? a : b));
    const random = randomFrom(island.id);
    // The dock looks to the other islands and to whoever is watching, whichever is nearer.
    const others = index > 0 ? angle + Math.PI : outer === 1 ? 0.35 : Math.PI / 2;
    const dockAngle = Math.atan2(Math.sin(others) + 0.9, Math.cos(others));
    const [outX, outZ] = [Math.cos(dockAngle), Math.sin(dockAngle)];
    const levelAt = levelMap(layers, span);
    let shore = span / 2;
    while (shore > 1 && levelAt(outX * shore, outZ * shore) === 0) shore -= 0.1;
    const { spots, spare } = findSpots(layers, island.places, 90, span, [
      [outX * (shore - 0.6), outZ * (shore - 0.6)],
    ]);
    const { heightAt, faces } = shapeLand(
      levelAt,
      span,
      step,
      [
        ...spots.map(({ x, z, level }, at) => ({
          x,
          z,
          level,
          radius: radiusOf(island.places[at]),
        })),
        { x: outX * (shore - 0.9), z: outZ * (shore - 0.9), level: 1.1, radius: 0.8 },
      ],
      random
    );
    settle(group, faces, palette, random);
    while (shore < span * 0.55 && heightAt(outX * shore, outZ * shore) > 0.1) shore += 0.1;
    const dock = buildDock(kit);
    dock.position.set(outX * shore, 0, outZ * shore);
    dock.rotation.y = -dockAngle;
    group.add(dock);
    const sock = buildSock(kit, fabric);
    dock.add(sock);
    vanes.push(sock);
    const { x: homeX, z: homeZ } = group.position;
    const berth = (side: number, out: number) => ({
      x: homeX + outX * (shore + out) - outZ * side,
      z: homeZ + outZ * (shore + out) + outX * side,
    });
    harbours.push({
      id: island.id,
      x: homeX,
      z: homeZ,
      radius: Math.max(...coast.map(([x, z]) => Math.hypot(x, z))),
      angle: dockAngle,
      berths: { boat: berth(1.35, 1.6), plane: berth(-3.4, 2) },
      levelAt: (x, z) => Math.max(0, heightAt(x - homeX, z - homeZ)),
      step: 1,
    });
    lands.push({ x: homeX, z: homeZ, heightAt });

    const slots = island.places.map((place, at): Slot => {
      const spot = spots[at];
      const path = `${island.id}/${place.id}`;
      const built = buildPlace(kit, place);
      const made = built.group;
      made.position.set(spot.x, rise(spot.level, step), spot.z);
      // They look out to sea, and those in front a little more to whoever arrives.
      const out = Math.atan2(spot.x, spot.z);
      made.rotation.y = out * (Math.abs(out) > 1.9 ? 1 : 0.7);
      const area = mesh(
        new THREE.CylinderGeometry(built.radius * 0.8, built.radius * 0.8, built.height, 12),
        new THREE.MeshBasicMaterial(),
        0,
        built.height / 2
      );
      area.visible = false;
      area.castShadow = false;
      area.userData = { area: true };
      made.add(area);
      made.userData = { island: island.id, place: place.id };
      group.add(made);
      const stands = (place.items ?? []).slice(0, built.stands.length).map((item, index): Stand => {
        const stand = built.stands[index];
        stand.userData = { item: item.id };
        const reach = mesh(
          new THREE.BoxGeometry(ITEM_SIZE * 1.2, ITEM_SIZE * 1.3, ITEM_SIZE * 1.2),
          new THREE.MeshBasicMaterial(),
          0,
          ITEM_SIZE * 0.6
        );
        reach.visible = false;
        reach.castShadow = false;
        // Next to the stand, whose contents change.
        const holder = new THREE.Group();
        holder.position.copy(stand.position);
        holder.userData = { item: item.id };
        holder.add(reach);
        stand.parent.add(holder);
        return { item, path: `${path}/${item.id}`, group: stand };
      });
      return {
        island: island.id,
        path,
        place,
        built,
        stands,
        stocked: false,
        open: 0,
        warmth: 0,
      };
    });

    plant(
      group,
      spare
        .map(({ x, z }) => ({ x, y: heightAt(x, z), z }))
        // Not on a cliff.
        .filter(({ x, y, z }) =>
          [0.4, -0.4].every((off) => Math.abs(heightAt(x + off, z + off) - y) < 0.35)
        ),
      random
    );
    scene.add(group);
    const top = layers.length * step;
    const reach = coast
      .filter((_, at) => at % 6 === 0)
      .map(([x, z]) => new THREE.Vector3(x * 1.05, 0, z * 1.05).add(group.position));
    reach.push(new THREE.Vector3(0, top + 3.4, 0).add(group.position));
    homes.push({
      island,
      group,
      slots,
      top,
      reach,
      radius: Math.max(...coast.map(([x, z]) => Math.hypot(x, z))),
    });
  });

  const bounds = new THREE.Box3();
  for (const { group } of homes) bounds.expandByPoint(group.position);
  const middle = bounds.getCenter(new THREE.Vector3());
  const world = Math.max(
    ...homes.flatMap(({ reach }) => reach.map((point) => point.distanceTo(middle)))
  );
  const waters = { x: middle.x, z: middle.z, radius: world + 48 };

  // ---------- Rocks, islets and buoys: something to steer by, and to steer round ----------
  const rocks: Rock[] = [];
  {
    const random = randomFrom('rocks');
    /** Clear of the islands, their docks and what is already there. */
    const free = (x: number, z: number, radius: number) =>
      harbours.every((each) => {
        const { x: berthX, z: berthZ } = each.berths.boat;
        const approach = [6, 14, 22].every(
          (out) =>
            Math.hypot(
              x - berthX - Math.cos(each.angle) * out,
              z - berthZ - Math.sin(each.angle) * out
            ) >
            radius + 7
        );
        return approach && Math.hypot(x - each.x, z - each.z) > each.radius + radius + 5;
      }) && rocks.every((rock) => Math.hypot(x - rock.x, z - rock.z) > rock.radius + radius + 6);
    const somewhere = (radius: number) => {
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const angle = random() * Math.PI * 2;
        const out = Math.sqrt(random()) * (waters.radius + 25);
        const [x, z] = [waters.x + Math.cos(angle) * out, waters.z + Math.sin(angle) * out];
        if (free(x, z, radius)) return { x, z };
      }
      return null;
    };
    for (let index = 0; index < 9; index += 1) {
      const span = 8 + random() * 5;
      const spot = somewhere(span * 0.45);
      if (!spot) continue;
      const layers = chart(`islet-${index}`, 4, span, 30);
      const levelAt = levelMap(layers, span);
      const { heightAt, faces } = shapeLand(levelAt, span, 0.7, [], random);
      const group = new THREE.Group();
      group.position.set(spot.x, 0, spot.z);
      settle(group, faces, index % 3 === 0 ? 'warm' : 'moss', random);
      const trees: Array<{ x: number; y: number; z: number }> = [];
      for (let tree = 0; tree < 26; tree += 1) {
        const [x, z] = [(random() - 0.5) * span * 0.6, (random() - 0.5) * span * 0.6];
        const y = heightAt(x, z);
        if (y > 0.6 && Math.abs(heightAt(x + 0.4, z) - y) < 0.35) trees.push({ x, y, z });
      }
      plant(group, trees, random);
      scene.add(group);
      const reach = Math.max(
        ...layers[0].flatMap((loop) => loop.map(([x, z]) => Math.hypot(x, z)))
      );
      rocks.push({ ...spot, radius: reach + 0.8 });
      lands.push({ ...spot, heightAt });
    }
    const kinds = [0, 1, 2].map(() => buildRock(THREE, random));
    const places: any[][] = [[], [], []];
    for (let index = 0; index < 44; index += 1) {
      const tall = random() < 0.35;
      const wide = tall ? 0.9 + random() * 0.8 : 0.8 + random() * 1.6;
      const spot = somewhere(wide);
      if (!spot) continue;
      rocks.push({ ...spot, radius: wide * 1.15 + 0.8 });
      for (let part = 0; part < 1 + Math.floor(random() * 3); part += 1) {
        const size = part === 0 ? wide : wide * (0.35 + random() * 0.3);
        const [offX, offZ] = part === 0 ? [0, 0] : [random() * 2 - 1, random() * 2 - 1];
        const height = part === 0 && tall ? 2 + random() * 1.7 : size * (0.6 + random() * 0.5);
        places[index % 3].push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(spot.x + offX * wide, -0.25, spot.z + offZ * wide),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, random() * 6, 0)),
            new THREE.Vector3(size, height, size)
          )
        );
        const [x, z] = [spot.x + offX * wide, spot.z + offZ * wide];
        lands.push({ x, z, heightAt: (dx, dz) => 0.9 - Math.hypot(dx, dz) / size });
      }
    }
    kinds.forEach((geometry, kind) => {
      const made = new THREE.InstancedMesh(geometry, paint('stone'), places[kind].length);
      places[kind].forEach((matrix, at) => made.setMatrixAt(at, matrix));
      made.castShadow = made.receiveShadow = true;
      made.frustumCulled = false;
      scene.add(made);
    });
  }
  const markers = harbours.flatMap(({ angle, berths }) =>
    [-1, 1].map((side) => {
      const made = buildBuoy(kit, side < 0);
      const [outX, outZ] = [Math.cos(angle), Math.sin(angle)];
      made.position.set(
        berths.boat.x + outX * 8 - outZ * side * 4.5,
        0,
        berths.boat.z + outZ * 8 + outX * side * 4.5
      );
      scene.add(made);
      return made;
    })
  );

  const size = (waters.radius + 30) * 2;
  const shoreAt = shoreMap(
    (x, z) =>
      lands.some((land) => {
        const [dx, dz] = [x - land.x, z - land.z];
        return Math.abs(dx) < 18 && Math.abs(dz) < 18 && land.heightAt(dx, dz) > -0.1;
      }),
    waters,
    size
  );
  const sea = createSea(THREE, sky, shoreAt, waters, size);
  scene.add(sea.water);
  const swell = (x: number, z: number) => swellAt(x, z, clock, shoreAt(x, z), rough);
  const fall = createFall(THREE, quality);
  scene.add(fall.rain, fall.snow);

  const smoking = mouths.map((mouth) => mouth.getWorldPosition(new THREE.Vector3()));
  const smoke = createSmoke(THREE, wind, sky.uniforms.time, scene.fog, smoking);
  if (smoking.length > 0) scene.add(smoke.smoke);
  const mist = createMist(THREE, wind, quality);
  mist.mist.visible = !calm;
  scene.add(mist.mist);

  // Gulls.
  const wing = new THREE.BufferGeometry();
  wing.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0.14, 0, 0, -0.12, 0, 0, -0.05, 0.05, 0.75], 3)
  );
  wing.computeVertexNormals();
  const feather = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  painted.push({ material: feather, css: PAINTS.foam });
  const gulls = Array.from({ length: 7 }, (_, index) => {
    const made = new THREE.Group();
    made.visible = false;
    const left = new THREE.Mesh(wing, feather);
    const right = new THREE.Mesh(wing, feather);
    right.scale.z = -1;
    made.add(left, right);
    scene.add(made);
    const over = harbours[index % harbours.length];
    return { made, left, right, over, phase: index * 2.4, wide: 7 + (index % 3) * 4 };
  });

  // The boat is always on its way between the islands, until someone takes the helm.
  const boat = buildBoat(kit);
  const streamer = buildStreamer(kit, streaming);
  boat.add(streamer);
  const lantern = new THREE.PointLight(0xffd09a, 0, 14, 1.6);
  lantern.position.set(0.2, 2.7, 0);
  boat.add(lantern);
  // The lamp on the wheelhouse, for what is ahead in the dark.
  const headlamp = new THREE.SpotLight(0xffd9a4, 0, 60, 0.42, 0.7, 1.4);
  headlamp.position.set(0.4, 1.9, 0);
  headlamp.target.position.set(12, 0.4, 0);
  boat.add(headlamp, headlamp.target);
  const { plane, propeller } = buildPlane(kit);
  const crafts: Record<WorldVehicle, any> = { boat, plane };
  const darkness = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.2 });
  for (const [vehicle, group] of Object.entries(crafts)) {
    group.traverse((part: any) => (part.castShadow = false));
    const reach = new THREE.Mesh(
      new THREE.SphereGeometry(1.7, 10, 8),
      new THREE.MeshBasicMaterial()
    );
    reach.visible = false;
    group.add(reach);
    group.userData = { vehicle };
    scene.add(group);
  }
  // Their shadows are drawn, not cast: the real ones are only worked out when an island changes.
  const cross = new THREE.Shape();
  for (const [index, [x, z]] of [
    [1.4, 0.3],
    [0.6, 0.45],
    [0.5, 2.5],
    [-0.2, 2.5],
    [-0.3, 0.4],
    [-1.5, 0.2],
    [-1.6, 0.8],
    [-2, 0.8],
  ].entries()) {
    if (index === 0) cross.moveTo(x, z);
    else cross.lineTo(x, z);
  }
  for (const [x, z] of [
    [-2, -0.8],
    [-1.6, -0.8],
    [-1.5, -0.2],
    [-0.3, -0.4],
    [-0.2, -2.5],
    [0.5, -2.5],
    [0.6, -0.45],
    [1.4, -0.3],
  ]) {
    cross.lineTo(x, z);
  }
  const planeShadow = new THREE.Mesh(new THREE.ShapeGeometry(cross), darkness);
  planeShadow.geometry.rotateX(-Math.PI / 2);
  scene.add(planeShadow);

  // What the boat leaves behind it: two arms that open, and the churn between them.
  const TRAIL = 44;
  const spray = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const wash = new THREE.BufferGeometry();
  const washAt = new Float32Array(TRAIL * 6 * 3);
  const washTone = new Float32Array(TRAIL * 6 * 4).fill(1);
  wash.setAttribute('position', new THREE.BufferAttribute(washAt, 3));
  wash.setAttribute('color', new THREE.BufferAttribute(washTone, 4));
  wash.setIndex(
    Array.from({ length: TRAIL - 1 }, (_, at) =>
      [0, 2, 4].flatMap((strip) => {
        const [a, b] = [at * 6 + strip, (at + 1) * 6 + strip];
        return [a, b, a + 1, a + 1, b, b + 1];
      })
    ).flat()
  );
  const wake = new THREE.Mesh(wash, spray);
  wake.frustumCulled = false;
  scene.add(wake);
  let trail: Array<{ x: number; z: number; heading: number; age: number; force: number }> = [];

  function churn({ x, z, heading, speed }: Craft, seconds: number) {
    for (const each of trail) each.age += seconds;
    trail = trail.filter(({ age }) => age < 5);
    const stern = { x: x - Math.cos(heading) * 1.25, z: z - Math.sin(heading) * 1.25 };
    const since = trail[0] ? Math.hypot(trail[0].x - stern.x, trail[0].z - stern.z) : 9;
    // It was put somewhere else.
    if (since > 6) trail = [];
    if (since > 0.5) {
      trail.unshift({ ...stern, heading, age: 0, force: Math.min(1, Math.abs(speed) / 6) });
      trail.length = Math.min(trail.length, TRAIL - 1);
    }
    const points = [
      { ...stern, heading, age: 0, force: Math.min(1, Math.abs(speed) / 6) },
      ...trail,
    ];
    for (let at = 0; at < TRAIL; at += 1) {
      const each = points[Math.min(at, points.length - 1)];
      const [sideX, sideZ] = [-Math.sin(each.heading), Math.cos(each.heading)];
      const open = 0.38 + each.age * 0.85 * (0.4 + each.force * 0.6);
      const thick = 0.16 + each.age * 0.1;
      const fade = (1 - each.age / 5) ** 1.6 * each.force;
      const middle = 0.3 + each.age * 0.18;
      [-open - thick, -open, open, open + thick, -middle, middle].forEach((off, corner) => {
        const index = at * 6 + corner;
        const [px, pz] = [each.x + sideX * off, each.z + sideZ * off];
        washAt.set([px, swell(px, pz) + 0.05, pz], index * 3);
        washTone[index * 4 + 3] =
          at >= points.length
            ? 0
            : corner > 3
              ? fade * 0.34 * Math.max(0, 1 - each.age / 2.4)
              : fade * (corner === 1 || corner === 2 ? 0.75 : 0.2);
      });
    }
    wash.attributes.position.needsUpdate = true;
    wash.attributes.color.needsUpdate = true;
  }

  const buoy = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 0.75, 32),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthTest: false })
  );
  buoy.geometry.rotateX(-Math.PI / 2);
  buoy.visible = false;
  scene.add(buoy);

  // A lamp for whichever building is open. It is always there, because a scene that gains a light
  // has to compile all its materials anew.
  const roomLight = new THREE.PointLight(0xffd3a0, 0, 7, 1.4);
  scene.add(roomLight);
  const underfoot = new THREE.Mesh(
    new THREE.RingGeometry(ITEM_SIZE * 0.56, ITEM_SIZE * 0.63, 32),
    new THREE.MeshBasicMaterial({ color: 0xffc46b })
  );
  underfoot.geometry.rotateX(-Math.PI / 2);
  underfoot.visible = false;
  scene.add(underfoot);

  Object.assign(sun.shadow.camera, { near: 1, far: 420 });
  const shaded = { x: NaN, z: NaN, reach: 0 };
  /** Keeps the shadows sharp by casting them only around what is being looked at. */
  function shadow() {
    const near = closeUp();
    const local = driving() || visiting !== null;
    const reach = near ? 5 : driving() ? 46 : visiting ? 24 : world + 6;
    const snap = near ? 1 : 4;
    const x = local ? Math.round(now.x / snap) * snap : middle.x;
    const z = local ? Math.round(now.z / snap) * snap : middle.z;
    if (!shadows && x === shaded.x && z === shaded.z && reach === shaded.reach) return;
    shadows = false;
    Object.assign(shaded, { x, z, reach });
    sun.shadow.normalBias = near ? 0.02 : 0.12;
    sun.target.position.set(x, 0, z);
    sun.position.copy(sky.now.direction).multiplyScalar(180).add(sun.target.position);
    sun.target.updateMatrixWorld();
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
    sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  }

  // ---------- At the helm ----------
  const spot = new THREE.Vector3();
  const pilots: Record<WorldVehicle, Pilot> = {
    boat: createPilot('boat', harbours, waters, rocks),
    plane: createPilot('plane', harbours, waters),
  };
  const first = islands[0]?.id;
  if (first) pilots.plane.moor(first);
  let vehicle: WorldVehicle | null = null;
  /** The boat goes about by itself until someone has steered it. */
  let adrift = true;
  let helm: Helm = { turn: 0, push: 0 };
  let close: string | null = null;
  const driving = () => vehicle !== null && visiting === null;
  /** Whether someone is inside a place, where everything is small. */
  const closeUp = () => selected !== null && now.distance < 14;

  function head(destination: Destination | null) {
    if (vehicle) pilots[vehicle].goTo(destination);
    dirty = true;
  }
  function sailTo(island: string) {
    const harbour = harbours.find(({ id }) => id === island);
    if (harbour && vehicle) head({ ...harbour.berths[vehicle], harbour: island });
  }

  /** Turns flags and socks down the wind, and leans on what floats. */
  function catchWind() {
    const { x, z } = wind.now;
    const phase = wind.uniforms.windPhase.value.z;
    vanes.forEach((vane, index) => {
      const held = vane.parent.rotation.y;
      vane.rotation.y =
        stream(x, z) - held + Math.sin(phase * 0.35 + index * 2) * (calm ? 0 : 0.12);
    });
    const { craft } = pilots.boat;
    const air = wind.airAt(craft.x, craft.z);
    // Half of what it makes itself: a boat here is quicker than one at sea.
    const own = craft.speed * 0.55;
    air.x -= Math.cos(craft.heading) * own;
    air.z -= Math.sin(craft.heading) * own;
    apparent.value = Math.hypot(air.x, air.z);
    streamer.rotation.y = stream(air.x, air.z) + craft.heading;
    if (calm) return;
    for (const each of markers) {
      const speed = wind.now.speed + wind.gustAt(each.position.x, each.position.z);
      const lean = (speed / (speed + 25)) * 0.3;
      each.rotation.x += z * lean;
      each.rotation.z -= x * lean;
    }
  }

  function voyage(seconds: number) {
    if (vehicle && driving()) {
      const pilot = pilots[vehicle];
      const docked = pilot.step(seconds, helm);
      const next = docked ? null : pilot.near();
      if (next !== close) options.onnear((close = next));
      if (docked) options.ondock(docked);
    }
    if (adrift) {
      const along = clock * 0.05 + 2.2;
      const course = (harbours[0]?.radius ?? 8) + 3.2;
      pilots.boat.place({
        x: Math.cos(along) * course,
        z: Math.sin(along) * course,
        heading: along + Math.PI / 2,
        speed: 0.05 * course,
      });
    }
    const { craft: sailing } = pilots.boat;
    const { craft: flying } = pilots.plane;
    float(boat, sailing, -0.14);
    boat.rotation.x += calm ? 0 : sailing.lean * Math.min(1, Math.abs(sailing.speed) / 5) * 0.13;
    // The bow comes up as it gathers way.
    boat.rotation.z += calm ? 0 : Math.max(0, sailing.speed) * 0.009;
    churn(sailing, seconds);

    const aloft = Math.min(1, flying.y);
    float(plane, flying, -0.08);
    const rest = plane.rotation.x;
    plane.position.y = flying.y + plane.position.y * (1 - aloft);
    plane.rotation.x = rest * (1 - aloft) + (calm ? 0 : flying.lean * 0.5 * aloft);
    plane.rotation.z *= 1 - aloft;
    propeller.rotation.x += seconds * flying.speed * 4;
    const below = groundAt(harbours, flying.x, flying.z) || swell(flying.x, flying.z);
    planeShadow.position.set(flying.x, below + 0.12, flying.z);
    planeShadow.rotation.y = -flying.heading;
    planeShadow.visible = aloft > 0.2;

    if (location && !held) {
      // The long way round only when it is really earlier, not when the clock was a little ahead.
      const ahead = (((clockHour() - hour) % 24) + 24) % 24;
      wanted = ahead > 23.5 ? hour : hour + ahead;
    } else if (!location && vehicle && driving()) {
      const passed = Math.abs(pilots[vehicle].craft.speed) * seconds * HOURS_PER_UNIT;
      hour += passed;
      wanted += passed;
    }
    if (wanted > hour) {
      hour = calm
        ? wanted
        : Math.min(wanted, hour + Math.max(0.2, (wanted - hour) * 1.6) * seconds);
    }
    if (hour >= 48) [hour, wanted] = [hour - 24, wanted - 24];
    if (turning && forecast) {
      turning = false;
      for (const key of Object.keys(weather) as Array<keyof Weather>) {
        const left = forecast[key] - weather[key];
        const there = calm || Math.abs(left) < 0.004;
        weather[key] = there ? forecast[key] : weather[key] + left * smooth(1.1, seconds);
        turning ||= !there;
      }
      light();
    } else if (Math.abs(hour - lit) > 0.012) light();

    const destination = vehicle && driving() ? pilots[vehicle].destination : null;
    buoy.visible = destination !== null;
    if (destination) {
      buoy.position.set(
        destination.x,
        groundAt(harbours, destination.x, destination.z) +
          swell(destination.x, destination.z) +
          0.1,
        destination.z
      );
      buoy.scale.setScalar(calm ? 1 : 1 + Math.sin(clock * 4) * 0.12);
    }
    if (vehicle && driving()) follow(pilots[vehicle].craft, seconds);
  }

  /** Lays something on the water, tilted the way the water under it is. */
  function float(group: any, { x, z, heading }: Craft, draught: number) {
    const [alongX, alongZ] = [Math.cos(heading), Math.sin(heading)];
    const bow = swell(x + alongX * 1.2, z + alongZ * 1.2);
    const stern = swell(x - alongX * 1.2, z - alongZ * 1.2);
    const port = swell(x + alongZ * 0.6, z - alongX * 0.6);
    const starboard = swell(x - alongZ * 0.6, z + alongX * 0.6);
    group.position.set(x, (bow + stern) / 2 + draught, z);
    const roll = calm ? 0 : Math.sin(clock * 1.3 + x) * 0.02;
    group.rotation.set(
      Math.atan2(port - starboard, 1.2) * 0.8 + roll,
      -heading,
      Math.atan2(bow - stern, 2.4) * 0.9,
      'YXZ'
    );
  }

  /** Looking around from the helm, which eases back once someone is under way again. */
  const glance = { theta: 0, phi: 0, since: 9 };

  /** Keeps the camera behind whatever is being steered. */
  function follow({ x, y, z, heading, speed }: Craft, seconds: number) {
    const air = vehicle === 'plane';
    const ahead = calm ? 0 : air ? 4 : 2.5;
    goal.x = x + Math.cos(heading) * ahead;
    goal.y = y * 0.9 + (air ? 2.6 : 3.6);
    goal.z = z + Math.sin(heading) * ahead;
    // A little further back at speed, which is most of what makes it feel fast.
    goal.distance = ((air ? 23 : 15.5) + (calm ? 0 : Math.abs(speed) * 0.35)) / closeness;
    glance.since += seconds;
    if (glance.since > 1.6 && Math.abs(speed) > 1) {
      glance.theta *= 1 - smooth(1.5, seconds);
      glance.phi *= 1 - smooth(1.5, seconds);
    }
    goal.phi = Math.min(1.5, Math.max(0.35, (calm ? 1.05 : air ? 1.33 : 1.4) + glance.phi));
    // A view that swings round with every turn is just what `calm` is there to spare people.
    goal.theta = (calm ? START.theta : -heading - Math.PI / 2) + glance.theta;
    if (!calm) {
      goal.theta -= Math.round((goal.theta - now.theta) / (2 * Math.PI)) * 2 * Math.PI;
    }
    // Closer, and over a hill or trees that would be in the way.
    for (let attempt = 0; attempt < 16 && hidden(x, y + 0.6, z); attempt += 1) {
      goal.phi -= 0.06;
      goal.distance *= 0.975;
      // From above there is no horizon to leave room for.
      goal.x += (x - goal.x) * 0.15;
      goal.y += (y + 0.8 - goal.y) * 0.15;
      goal.z += (z - goal.z) * 0.15;
    }
  }
  /** Whether land is between the camera and something it follows. */
  function hidden(x: number, y: number, z: number) {
    spot
      .setFromSphericalCoords(goal.distance, goal.phi, goal.theta)
      .add(new THREE.Vector3(goal.x, goal.y, goal.z));
    return [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].some((along) => {
      const land = groundAt(harbours, x + (spot.x - x) * along, z + (spot.z - z) * along);
      return land > 0 && land + 2 > y + (spot.y - y) * along;
    });
  }

  // ---------- Camera ----------
  const START = { theta: 0.12, phi: 1.34 };
  const goal: View = { x: 0, y: 0, z: 0, ...START, distance: 60 };
  const now = { ...goal };
  let margins: Margins = { left: 0, top: 0, bottom: 0, taken: [] };
  /** How far the picture has moved aside for them. */
  let shift = { x: NaN, y: NaN };
  let width = 1;
  let height = 1;
  let closeness = 1;
  /** The island, the place on it and the item in that. */
  let visiting: string | null = null;
  let selected: string | null = null;
  let chosen: string | null = null;
  let hovered: string | null = null;
  /** Someone has moved the view themselves since they came here. */
  let roaming = false;
  const here = () => [visiting, selected, chosen].filter(Boolean).join('/') || null;
  function settleIn(path: string | null) {
    [visiting = null, selected = null, chosen = null] = path?.split('/') ?? [];
  }
  const slotAt = (path: string | null) => {
    const wanted = path?.split('/').slice(0, 2).join('/');
    return homes.flatMap(({ slots }) => slots).find((slot) => slot.path === wanted);
  };

  const HALF = Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2));
  /** Closest view from a direction that has all points in it with some air. */
  function frameAll(points: any[], { theta, phi }: Pick<View, 'theta' | 'phi'>): View {
    const tall = (HALF * 0.9 * Math.max(120, height - margins.top - margins.bottom)) / height;
    const wide = (HALF * 0.9 * Math.max(120, width - margins.left)) / height;
    const back = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    const right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
    const up = back.clone().cross(right);
    const centre = points
      .reduce((sum, point) => sum.add(point), new THREE.Vector3())
      .divideScalar(points.length);
    let distance = 60;
    for (let round = 0; round < 8; round += 1) {
      let [left, most, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const point of points) {
        const offset = point.clone().sub(centre);
        const away = Math.max(0.1, distance - offset.dot(back));
        const x = offset.dot(right) / away / wide;
        const y = offset.dot(up) / away / tall;
        [left, most] = [Math.min(left, x), Math.max(most, x)];
        [low, high] = [Math.min(low, y), Math.max(high, y)];
      }
      centre.addScaledVector(right, ((left + most) / 2) * wide * distance);
      centre.addScaledVector(up, ((low + high) / 2) * tall * distance);
      distance *= Math.max((most - left) / 2, (high - low) / 2);
    }
    return { x: centre.x, y: centre.y, z: centre.z, theta, phi, distance };
  }

  /** The view that shows the whole of something, from the side it is best seen from. */
  function viewOf(path: string | null): View {
    const home = homes.find(({ island }) => island.id === path?.split('/')[0]);
    if (!home) {
      // All of them, with the sky they stand against.
      const points = homes.flatMap(({ reach, group, top }) => [
        ...reach,
        group.position.clone().setY(top + 11),
      ]);
      return frameAll(points, { theta: widestTheta(), phi: START.phi });
    }
    const slot = slotAt(path);
    if (!slot) return frameAll(home.reach, { theta: START.theta, phi: 1.02 });
    const { group, room, radius, height: top } = slot.built;
    group.updateWorldMatrix(true, true);
    const theta = group.rotation.y;
    const stand = slot.stands.find((each) => each.path === path);
    if (stand) {
      const middle = stand.group.getWorldPosition(new THREE.Vector3());
      const half = ITEM_SIZE * 0.95;
      return frameAll(
        [-1, 1].flatMap((x) =>
          [-0.35, 1.25].map((y) => {
            const point = new THREE.Vector3(x * half, y * ITEM_SIZE, 0);
            return point.applyAxisAngle(new THREE.Vector3(0, 1, 0), theta).add(middle);
          })
        ),
        { theta: theta + 0.12, phi: 1.02 }
      );
    }
    const corners = room
      ? [-1, 1].flatMap((x) =>
          [-1, 1].flatMap((z) =>
            [0, 1].map((y) => [
              room.x + x * (room.width / 2 + 0.2),
              room.y + y * room.height,
              room.z + z * (room.depth / 2 + 0.1),
            ])
          )
        )
      : [
          [-radius, 0, 0],
          [radius, 0, 0],
          [0, 0, radius],
          [0, top, 0],
        ];
    return frameAll(
      corners.map(([x, y, z]) => group.localToWorld(new THREE.Vector3(x, y, z))),
      { theta, phi: room ? 0.8 : 1.12 }
    );
  }

  /** What someone can reach by moving the view, worked out once for each size of the picture. */
  let regions: Region[] | null = null;
  function map(): Region[] {
    return (regions ??= homes.flatMap(({ island, slots, radius }) => [
      { path: island.id, view: viewOf(island.id), radius, open: true },
      ...slots.flatMap(({ path, stands }) => [
        { path, view: viewOf(path), radius: 2.4, open: true },
        ...stands.map((stand) => ({
          path: stand.path,
          view: viewOf(stand.path),
          radius: 0.5,
          open: false,
        })),
      ]),
    ]));
  }

  /** The direction in which the islands fill the frame best: across a wide one, along a tall one. */
  function widestTheta() {
    const points = homes.flatMap(({ reach }) => reach);
    let [best, nearest] = [START.theta, Infinity];
    for (let theta = -1.2; theta <= 1.2; theta += 0.15) {
      const { distance } = frameAll(points, { theta, phi: START.phi });
      if (distance < nearest) [best, nearest] = [theta, distance];
    }
    return best;
  }

  /** The short way round. */
  const nearestTurn = (theta: number) =>
    theta + Math.round((now.theta - theta) / (2 * Math.PI)) * 2 * Math.PI;

  /** Shows what someone is visiting. */
  function aim() {
    dirty = true;
    if (driving()) return;
    roaming = false;
    const view = viewOf(here());
    Object.assign(goal, view, { theta: nearestTurn(view.theta) });
    if (calm) Object.assign(now, goal);
  }

  /** After someone has moved the view: keeps it over the sea, and finds out where they are. */
  function roam() {
    dirty = true;
    roaming = true;
    const out = Math.hypot(goal.x - waters.x, goal.z - waters.z) / world;
    if (out > 1) {
      goal.x = waters.x + (goal.x - waters.x) / out;
      goal.z = waters.z + (goal.z - waters.z) / out;
    }
    const before = here();
    const next = whereIs(goal, before, map());
    if (next === before) return;
    settleIn(next);
    const view = viewOf(next);
    if (next && next.includes('/') && parentOf(next) === before) {
      // Its room opens up, and is best seen from the front.
      aim();
    } else {
      goal.y = view.y;
      if (next?.length !== before?.length) goal.phi = view.phi;
    }
    void furnish();
    options.ondrift(next);
  }
  const unitsPerPixel = () => (2 * HALF * goal.distance) / height;
  function pan(right: number, down: number) {
    const { x, z } = panBy(goal, right, down, unitsPerPixel());
    goal.x += x;
    goal.z += z;
    now.x += x;
    now.z += z;
    roam();
  }
  /** Comes closer to a point of the picture, or goes away from it. */
  function zoomBy(factor: number, at?: { x: number; y: number }) {
    if (driving()) {
      closeness = Math.min(2.4, Math.max(0.6, closeness * factor));
      return;
    }
    const before = unitsPerPixel();
    goal.distance = Math.min(viewOf(null).distance * 1.15, Math.max(1.2, goal.distance / factor));
    if (at) {
      const right = at.x - (width + margins.left) / 2;
      const down = at.y - (height + margins.top - margins.bottom) / 2;
      const { x, z } = panBy(goal, -right, -down, before - unitsPerPixel());
      goal.x += x;
      goal.z += z;
    }
    roam();
  }
  function turnBy(radians: number, tilt = 0) {
    goal.theta += radians;
    goal.phi = Math.min(1.45, Math.max(0.3, goal.phi + tilt));
    roaming = true;
    dirty = true;
  }

  function resize() {
    width = container.clientWidth;
    height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    shift = { x: NaN, y: NaN };
    regions = null;
    if (!roaming) aim();
    // Resizing empties the canvas, and the next frame can be a while off in a hidden tab.
    frame(last);
  }

  // ---------- Things on show, only where someone visits ----------
  const saving = Boolean((navigator as any).connection?.saveData);

  /** Puts out the things on show, and then their models: first of what someone looks at. */
  async function furnish() {
    const home = homes.find(({ island }) => island.id === visiting);
    const slot = slotAt(here());
    for (const each of home?.slots ?? []) {
      if (each.stocked || (each !== slot && (quality === 'low' || saving))) continue;
      each.stocked = true;
      for (const { item, group } of each.stands) showItem(kit, item, group);
    }
    if (!slot) return;
    const wanted = slot.stands
      .filter(({ item, loaded }) => item.model && !loaded)
      .filter(({ path }) => path === here() || (quality !== 'low' && !saving))
      .sort((a, b) => Number(b.path === here()) - Number(a.path === here()));
    for (const stand of wanted) {
      if (destroyed || slot.path !== slotAt(here())?.path) return;
      if (stand.loaded) continue;
      stand.loaded = true;
      try {
        const { scene: model } = await new GLTFLoader().loadAsync(stand.item.model!);
        if (destroyed) return dispose(model);
        const size = new THREE.Box3().setFromObject(model);
        const extent = size.getSize(new THREE.Vector3());
        const scale = ITEM_SIZE / Math.max(extent.x, extent.y, extent.z, 1e-6);
        const centre = size.getCenter(new THREE.Vector3());
        model.position.set(-centre.x * scale, -size.min.y * scale, -centre.z * scale);
        model.scale.multiplyScalar(scale);
        model.traverse((part: any) => {
          if (!part.isMesh) return;
          part.castShadow = part.receiveShadow = true;
          part.material = [part.material].flat().map((surface: any) => {
            if (surface.metalness === 1 && surface.roughness === 1 && !surface.metalnessMap) {
              surface.metalness = 0;
              surface.roughness = 0.62;
            }
            surface.side = THREE.DoubleSide;
            // Bare CAD shapes take the accent, as in ModelViewer.
            const bare =
              !surface.name && !surface.map && surface.color?.getHexString() === 'ffffff';
            return bare ? paint('accent', true) : surface;
          });
          if (part.material.length === 1) part.material = part.material[0];
        });
        const turned = new THREE.Group();
        turned.rotation.y = 0.6;
        turned.add(model);
        // Compiled before it is shown, so that the way there doesn't stutter.
        await renderer.compileAsync(turned, camera, scene);
        if (destroyed) return dispose(model);
        for (const still of [...stand.group.children]) stand.group.remove(still);
        stand.group.add(turned);
        stand.furnished = turned;
        shadows = true;
        dirty = true;
      } catch {
        // The still stays, which shows the same thing.
      }
    }
  }

  function dispose(object: any) {
    object?.traverse((child: any) => {
      child.geometry?.dispose();
      for (const surface of [child.material].flat()) {
        surface?.map?.dispose();
        surface?.dispose();
      }
    });
  }

  // ---------- Pointer ----------
  const caster = new THREE.Raycaster();
  function point(event: PointerEvent) {
    const frame = canvas.getBoundingClientRect();
    caster.setFromCamera(
      new THREE.Vector2(
        ((event.clientX - frame.left) / frame.width) * 2 - 1,
        1 - ((event.clientY - frame.top) / frame.height) * 2
      ),
      camera
    );
  }
  /**
   * What someone points at, as a path: from the sea a whole island, on it a building, and in that
   * something on show. `ground` is land around the buildings.
   */
  function under(event: PointerEvent): {
    path: string | null;
    ground?: boolean;
    vehicle?: WorldVehicle;
  } | null {
    point(event);
    const groups = [...homes.map(({ group }) => group), boat, plane];
    const hits = caster
      .intersectObjects(groups, true)
      .map(({ object }: { object: any }) => {
        let island: string | undefined;
        let place: string | undefined;
        let item: string | undefined;
        let around = false;
        for (let node = object; node; node = node.parent) {
          if (node.userData?.vehicle) return { vehicle: node.userData.vehicle as WorldVehicle };
          around ||= Boolean(node.userData?.area);
          item ??= node.userData?.item;
          place ??= node.userData?.place;
          island ??= node.userData?.island;
        }
        return { island, place, item, around };
      })
      .filter((hit: any) => hit.vehicle || hit.island);
    // The space around the open building someone is in must not hide what is in it.
    const inside = hits.find(
      (hit: any) => selected && hit.island === visiting && hit.place === selected && hit.item
    );
    if (inside) return { path: `${visiting}/${selected}/${inside.item}` };
    const [hit] = hits;
    if (!hit) return null;
    if ('vehicle' in hit) return { path: null, vehicle: hit.vehicle };
    if (hit.island !== visiting) return { path: hit.island! };
    return hit.place ? { path: `${hit.island}/${hit.place}` } : { path: hit.island!, ground: true };
  }

  /** Where the pointer meets the water. */
  function onWater(event: PointerEvent): Destination | null {
    point(event);
    const { origin, direction } = caster.ray;
    if (direction.y > -0.02) return null;
    const far = -origin.y / direction.y;
    return { x: origin.x + direction.x * far, z: origin.z + direction.z * far };
  }

  /** Fingers and buttons that are down. */
  const pointers = new Map<number, { x: number; y: number }>();
  let drag: { moved: boolean; turning: boolean } | null = null;
  function onpointerdown(event: PointerEvent) {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // Two fingers are never a press.
    drag = {
      moved: pointers.size > 1,
      turning: event.button === 2 || event.shiftKey || event.ctrlKey,
    };
    canvas.setPointerCapture(event.pointerId);
  }
  function onpointermove(event: PointerEvent) {
    const from = pointers.get(event.pointerId);
    if (!from || !drag) {
      if (event.pointerType !== 'mouse') return;
      const hit = under(event);
      const active = hit && !hit.ground && (hit.vehicle || hit.path !== here());
      canvas.style.cursor = active || driving() ? 'pointer' : 'grab';
      options.onhover(active ? hit.path : null);
      return;
    }
    const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
    if (!drag.moved && Math.hypot(dx, dy) < (event.pointerType === 'mouse' ? 5 : 9)) return;
    drag.moved = true;
    const others = [...pointers].filter(([id]) => id !== event.pointerId).map(([, at]) => at);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (driving()) {
      glance.theta -= dx * 0.006;
      glance.phi -= dy * 0.004;
      glance.since = 0;
      dirty = true;
    } else if (others.length > 0) {
      // Two fingers move the view, spread to come closer and twist to turn it.
      const [other] = others;
      const [ax, ay] = [from.x - other.x, from.y - other.y];
      const [bx, by] = [event.clientX - other.x, event.clientY - other.y];
      const box = canvas.getBoundingClientRect();
      const at = {
        x: (event.clientX + other.x) / 2 - box.left,
        y: (event.clientY + other.y) / 2 - box.top,
      };
      turnBy(angleTo(Math.atan2(ay, ax), Math.atan2(by, bx)));
      now.theta = goal.theta;
      pan(dx / 2, dy / 2);
      zoomBy(Math.hypot(bx, by) / Math.max(1, Math.hypot(ax, ay)), at);
    } else if (drag.turning) {
      turnBy(-dx * 0.006, -dy * 0.004);
      now.theta = goal.theta;
      now.phi = goal.phi;
    } else pan(dx, dy);
  }
  function onpointerup(event: PointerEvent) {
    pointers.delete(event.pointerId);
    const click = drag && !drag.moved && !drag.turning;
    if (pointers.size > 0) return;
    drag = null;
    if (!click) return;
    const hit = under(event);
    if (driving()) {
      if (hit?.path) sailTo(hit.path);
      else if (hit?.vehicle !== vehicle) {
        const spot = onWater(event);
        if (spot && Math.hypot(spot.x - waters.x, spot.z - waters.z) < waters.radius) head(spot);
      }
      return;
    }
    if (hit?.vehicle) return options.onboard(hit.vehicle);
    if (hit && !hit.ground) {
      if (hit.path !== here()) options.onpick(hit.path);
      return;
    }
    // Beside everything there is: one step back out. On the ground of an island, back to it.
    if (visiting && (selected || !hit)) options.onpick(parentOf(here()));
  }
  const oncancel = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    if (pointers.size === 0) drag = null;
  };
  const onleave = () => options.onhover(null);
  function onwheel(event: WheelEvent) {
    event.preventDefault();
    const lines = event.deltaMode === 1 ? 16 : 1;
    // Pinching on a trackpad comes as a wheel with small steps.
    const strength = event.ctrlKey ? 0.01 : 0.0016;
    const step = Math.max(-120, Math.min(120, event.deltaY * lines));
    zoomBy(Math.exp(-step * strength), { x: event.offsetX, y: event.offsetY });
  }
  const onmenu = (event: Event) => event.preventDefault();
  const listeners: Array<[string, (event: any) => void]> = [
    ['pointerdown', onpointerdown],
    ['pointermove', onpointermove],
    ['pointerup', onpointerup],
    ['pointercancel', oncancel],
    ['pointerleave', onleave],
    ['wheel', onwheel],
    ['contextmenu', onmenu],
  ];
  for (const [name, listener] of listeners) {
    canvas.addEventListener(name, listener, { passive: false });
  }

  // ---------- Frames ----------
  function letter() {
    // An island's name does not float over the haze that hides the island from whoever is out there.
    const seen = driving() ? scene.fog.near + (scene.fog.far - scene.fog.near) * 0.85 : Infinity;
    const placed = [...margins.taken];
    const entries = [...(labels()?.querySelectorAll<HTMLElement>('[data-label]') ?? [])].flatMap(
      (element) => {
        const path = element.dataset.label!;
        const home = homes.find(({ island }) => island.id === path.split('/')[0]);
        const slot = slotAt(path);
        const stand = slot?.stands.find((each) => each.path === path);
        if (stand) stand.group.getWorldPosition(spot).setY(spot.y + ITEM_SIZE * 1.15);
        else if (slot) slot.built.group.getWorldPosition(spot).setY(spot.y + slot.built.height);
        else if (home) spot.copy(home.group.position).setY(home.top + 3);
        else return [];
        const away = spot.distanceTo(camera.position);
        const focused = element === document.activeElement;
        // Behind the camera, everything comes out upside down.
        const behind = spot.clone().sub(camera.position).dot(camera.getWorldDirection(ahead)) < 0;
        spot.project(camera);
        const flip = behind ? -1 : 1;
        return {
          element,
          focused,
          // Shown at the edge when it is out of view: the focus, and the way to other islands.
          kept: focused || element.dataset.keep !== undefined,
          rank: focused || path === hovered ? 0 : away,
          hazy: away > seen,
          behind,
          x: ((spot.x * flip + 1) / 2) * width,
          y: behind ? height : ((1 - spot.y) / 2) * height,
        };
      }
    );
    // Near ones first: a label that would cover another one steps back until there is room.
    entries.sort((a, b) => a.rank - b.rank);
    for (const { element, focused, kept, x, y, hazy, behind } of entries) {
      const [w, h] = [element.offsetWidth, element.offsetHeight];
      const edge = 8;
      let [left, top] = [x - w / 2, y - h];
      const out =
        behind || left < edge || left + w > width - edge || top < margins.top || y > height - edge;
      if (out && kept) {
        left = Math.min(width - w - edge, Math.max(edge, left));
        top = Math.min(height - h - margins.bottom - edge, Math.max(margins.top + edge, top));
      }
      const frame: [number, number, number, number] = [left, top, left + w, top + h];
      const tucked =
        !focused &&
        (hazy ||
          (out && !kept) ||
          placed.some(
            (other) =>
              frame[0] < other[2] + 4 &&
              frame[2] > other[0] - 4 &&
              frame[1] < other[3] + 4 &&
              frame[3] > other[1] - 4
          ));
      element.toggleAttribute('data-tucked', tucked);
      if (out && kept) element.dataset.edge = x < width / 2 ? 'left' : 'right';
      else delete element.dataset.edge;
      element.style.translate = `${Math.round(left)}px ${Math.round(top)}px`;
      if (!tucked) placed.push(frame);
    }
  }
  const ahead = new THREE.Vector3();

  /** Seconds until the lightning is over. */
  let bolt = 3;
  /** Everything that moves by itself, or goes along with the camera. */
  function surround(seconds: number) {
    const { x, z } = camera.position;
    sky.dome.position.set(x, 0, z);
    sky.uniforms.time.value = clock;
    sea.water.position.set(x, 0, z);
    // As much fog as there is at this hour, but never between the view and what it is of.
    const clear = now.distance * (0.95 - weather.fog * 0.45);
    scene.fog.near = sea.uniforms.clear.value = clear;
    scene.fog.far = sea.uniforms.sight.value = clear + sky.now.sight + now.distance * weather.fog;
    if (!calm) {
      // Up there it blows evenly, without the gusts.
      sky.uniforms.blown.value.x += wind.now.x * wind.now.speed * seconds * 0.0025;
      sky.uniforms.blown.value.y += wind.now.z * wind.now.speed * seconds * 0.0025;
      const tall = renderer.domElement.height / (2 * Math.tan((FIELD_OF_VIEW * Math.PI) / 360));
      fall.step(weather, wind.airAt(camera.position.x, camera.position.z), glimmer, seconds, tall);
      // Slow, soft and rare: flashing light is a danger to some people.
      if (weather.thunder > 0.5) {
        bolt -= seconds;
        if (bolt < 0) bolt = 7 + Math.random() * 11;
      } else bolt = 3;
      const flash = bolt > 0 && bolt < 0.9 ? Math.sin((bolt / 0.9) * Math.PI) ** 2 : 0;
      sky.uniforms.flash.value = flash * 0.7;
      air.intensity = sky.now.fill * 1.5 * (1 + flash * 0.5);
      for (const each of beams) each.rotation.y += seconds * 0.45;
      for (const each of markers) {
        each.position.y = swell(each.position.x, each.position.z) * 0.9;
        each.rotation.set(
          Math.sin(clock * 1.2 + each.position.x) * 0.09,
          0,
          Math.sin(clock * 1.5 + each.position.z) * 0.09
        );
      }
      const blown = wind.now.speed / (wind.now.speed + 12);
      for (const { made, left, right, over, phase, wide } of gulls) {
        const along = clock * 0.28 + phase;
        made.visible =
          sky.now.lamps < 0.8 && weather.rain + weather.snow < 0.3 && wind.now.speed < 12;
        made.position.set(
          over.x + Math.cos(along) * wide,
          9 + Math.sin(clock * 0.4 + phase) * 1.4 - blown * 3 + wind.now.gust * 0.05,
          over.z + Math.sin(along) * wide
        );
        // Nose into the wind the harder it blows, so that they slide across it.
        const [towardX, towardZ] = [-Math.sin(along), Math.cos(along)];
        made.rotation.y = stream(
          towardX - wind.now.x * blown * 1.4,
          towardZ - wind.now.z * blown * 1.4
        );
        // A few beats, then a glide.
        const beat = Math.sin(clock * 9 + phase) * Math.max(0, Math.sin(clock * 0.9 + phase)) * 0.6;
        left.rotation.x = -0.15 - beat;
        right.rotation.x = 0.15 + beat;
      }
    }
    catchWind();
    smoke.update(sky.now, renderer.domElement.height);
    mist.update(sky.now, weather.fog, wind.now.speed, camera.position);
    const { lights, beam, beamGlow } = sea.uniforms;
    const nearest = shining
      .map(({ from, width }) => {
        const at = from.getWorldPosition(new THREE.Vector3());
        return { at, width, away: at.distanceTo(camera.position) };
      })
      .sort((a, b) => a.away - b.away);
    lights.value.forEach((light: any, index: number) => {
      const each = nearest[index];
      if (each) light.set(each.at.x, each.at.y, each.at.z, each.width);
      else light.set(0, 0, 0, 0);
    });
    const { craft } = pilots.boat;
    beam.value.set(craft.x, craft.z, Math.cos(craft.heading), Math.sin(craft.heading));
    beamGlow.value = 1;
  }

  const pace = createPace(quality, (level) => {
    quality = level.quality;
    sharpen(level.sharpness);
    fall.setQuality(quality);
    mist.setQuality(quality);
    const size = quality === 'high' ? 2048 : 1024;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.setScalar(size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      shadows = true;
    }
    dirty = true;
  });

  /** Opens the building someone is in, and lights the windows of what they point at. */
  function liven(seconds: number) {
    const inside = slotAt(here());
    for (const { slots } of homes) {
      for (const slot of slots) {
        const open = slot === inside && slot.built.room ? 1 : 0;
        if (slot.open !== open) {
          const by = calm ? 1 : seconds / 0.9;
          slot.open = Math.min(1, Math.max(0, slot.open + (open ? by : -by)));
          slot.built.open(slot.open);
          shadows = dirty = true;
        }
        const pointed = hovered === slot.path || hovered === slot.island;
        const warmth = slot !== inside && pointed ? 1 : 0;
        if (slot.warmth !== warmth) {
          const left = warmth - slot.warmth;
          slot.warmth = calm || Math.abs(left) < 0.01 ? warmth : slot.warmth + left * 0.2;
          slot.built.warm(slot.warmth);
          dirty = true;
        }
      }
    }
    if (inside?.built.room) {
      const { x, y, z, height: high } = inside.built.room;
      inside.built.group.localToWorld(roomLight.position.set(x, y + high + 0.7, z + 0.4));
    }
    roomLight.intensity = inside?.built.room ? inside.open * (1.2 + sky.now.lamps * 3.5) : 0;
    const pointed = slotAt(hovered)?.stands.find(({ path }) => path === hovered);
    const stand = pointed ?? inside?.stands.find(({ path }) => path === here());
    underfoot.visible = Boolean(stand && inside);
    if (stand) stand.group.getWorldPosition(underfoot.position).y += 0.012;
    // Whatever someone looks at closely turns, to be seen from all sides.
    const turning = inside?.stands.find(({ path }) => path === here())?.furnished;
    if (turning && !calm) {
      turning.rotation.y += seconds * 0.5;
      shadows = true;
    }
  }

  let last = 0;
  let clock = 0;
  function frame(time: number) {
    const seconds = Math.min(0.05, (time - last) / 1000);
    // Without motion, frames come only when something changes, which tells nothing about speed.
    if (!calm) pace.tick(time - last);
    last = time;
    if (calm && !dirty && !driving()) return;
    dirty = false;
    if (!calm) clock += seconds;
    wind.update(seconds, camera.position);
    voyage(seconds);
    const step = smooth(driving() ? 3 : 2.6, seconds);
    for (const key of Object.keys(goal) as Array<keyof typeof goal>) {
      now[key] = calm ? goal[key] : now[key] + (goal[key] - now[key]) * step;
    }
    camera.position
      .setFromSphericalCoords(now.distance, now.phi, now.theta)
      .add(spot.set(now.x, now.y, now.z));
    camera.position.y = Math.max(
      camera.position.y,
      groundAt(harbours, camera.position.x, camera.position.z) + Math.min(1.2, now.distance * 0.12)
    );
    camera.lookAt(now.x, now.y, now.z);
    camera.updateMatrixWorld();
    const near = Math.min(0.5, Math.max(0.05, now.distance * 0.06));
    if (Math.abs(near - camera.near) > camera.near * 0.1) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    const aside = { x: margins.left, y: margins.bottom - margins.top };
    if (shift.x !== aside.x || shift.y !== aside.y) {
      const left = Math.abs(aside.x - shift.x) + Math.abs(aside.y - shift.y);
      const still = calm || Number.isNaN(left) || left < 1;
      shift = still
        ? aside
        : { x: shift.x + (aside.x - shift.x) * step, y: shift.y + (aside.y - shift.y) * step };
      dirty = true;
      camera.setViewOffset(width, height, -shift.x / 2, shift.y / 2, width, height);
    }
    surround(seconds);
    shadow();

    liven(seconds);
    renderer.render(scene, camera);
    letter();
  }

  const sizes = new ResizeObserver(resize);
  sizes.observe(container);
  const sight = new IntersectionObserver(([entry]) => {
    renderer.setAnimationLoop(entry.isIntersecting ? frame : null);
  });
  sight.observe(container);
  recolor();
  resize();
  aim();
  Object.assign(now, goal);
  if (!calm) now.distance *= 1.35;
  dirty = true;
  frame(last);

  return {
    visit(path) {
      if (path === here()) return;
      const before = visiting;
      settleIn(path);
      if (visiting && vehicle && visiting !== before) {
        // However someone got here, what they came with is at the dock.
        pilots[vehicle].moor(visiting);
        close = null;
        options.onnear(null);
      }
      closeness = 1;
      aim();
      void furnish();
      letter();
    },
    highlight(path) {
      hovered = path;
      dirty = true;
    },
    setMargins(next) {
      const { left, top, bottom } = margins;
      margins = next;
      dirty = true;
      if (left === next.left && top === next.top && bottom === next.bottom) return;
      regions = null;
      const first = Number.isNaN(shift.x);
      if (!roaming) aim();
      if (first) Object.assign(now, goal);
    },
    setCalm(next) {
      calm = next;
      wind.setCalm(next);
      // Whatever began still has none of these yet.
      if (!next) mist.mist.visible = true;
      sea.uniforms.rain.value = next ? 0 : weather.rain;
      dirty = true;
    },
    turn: turnBy,
    zoom: zoomBy,
    reset() {
      closeness = 1;
      aim();
    },
    drive(next) {
      if (next === vehicle) return;
      // Nobody leaves a plane in the air.
      if (vehicle === 'plane' && first) {
        const { x, z } = pilots.plane.craft;
        const away = (each: Harbour) => Math.hypot(each.x - x, each.z - z);
        pilots.plane.moor(harbours.reduce((a, b) => (away(b) < away(a) ? b : a)).id);
      }
      if (vehicle) head(null);
      vehicle = next;
      if (next === 'boat') adrift = false;
      if (next && visiting) pilots[next].moor(visiting);
      helm = { turn: 0, push: 0 };
      close = null;
      options.onnear(null);
      closeness = 1;
      aim();
    },
    steer(next) {
      helm = next;
      dirty = true;
    },
    sailTo,
    setWeather(next) {
      const first = !forecast;
      forecast = next;
      // The first news is what it was like all along.
      if (first) Object.assign(weather, next);
      wind.set({ speed: next.wind, gusts: next.gusts, from: next.windFrom }, first || calm);
      turning = true;
      dirty = true;
    },
    pass() {
      held = true;
      const at = wanted % 24;
      const next = HOURS.find((each) => each.hour > at + 0.3);
      wanted += (next ?? HOURS[0]).hour + (next ? 0 : 24) - at;
      dirty = true;
      return (next ?? HOURS[0]).name;
    },
    live() {
      held = false;
      dirty = true;
    },
    recolor,
    destroy() {
      destroyed = true;
      sizes.disconnect();
      sight.disconnect();
      renderer.setAnimationLoop(null);
      for (const [name, listener] of listeners) canvas.removeEventListener(name, listener);
      dispose(scene);
      halo.map.dispose();
      sea.uniforms.shores.value.dispose();
      scene.environment?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
