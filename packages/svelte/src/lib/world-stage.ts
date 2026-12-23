import { createTerrain } from './terrain.js';
import { loadThree } from './three.js';
import { colorSchemeOf, normalizeColor } from './token-colors.svelte.js';
import type { WorldIsland, WorldLocation, WorldPlace, WorldVehicle } from './types.js';
import { cloth, createMist, createSmoke, stream, sway } from './world-blown.js';
import { buildPine, buildRock, rise, shapeLand, type Cover } from './world-land.js';
import {
  clamp,
  createPilot,
  groundAt,
  type Craft,
  type Destination,
  type Harbour,
  type Helm,
  type Pilot,
  type PlaneReading,
  type Rock,
} from './world-pilot.js';
import { createSea, shoreMap, swellAt } from './world-sea.js';
import { createPace, guessQuality } from './world-quality.js';
import { ARRIVAL, createSky, hourAt, HOURS } from './world-sky.js';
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
  /** Holds one element per `data-label`: an island's id, or `island/place`. */
  labels: () => HTMLElement | null;
  /** Cuts between views instead of flying, and stills the water. */
  calm: boolean;
  /** Whose time of day it is. Without one, time passes as someone travels. */
  location?: WorldLocation | null;
  /** Someone picked an island, or a place on the island they are visiting. */
  onpick: (island: string, place: string | null) => void;
  onhover: (island: string | null, place: string | null) => void;
  /** Someone pressed the boat or the plane. */
  onboard: (vehicle: WorldVehicle) => void;
  /** The island whose dock the vehicle is close to has changed. */
  onnear: (island: string | null) => void;
  /** The vehicle has docked. */
  ondock: (island: string) => void;
}

export interface WorldStage {
  /** Goes to an island, one place on it, or back out to the whole sea. */
  visit(island: string | null, place?: string | null): void;
  highlight(island: string | null, place?: string | null): void;
  /** Pixels on the left that something else covers, so the view centres in what is left. */
  setInset(pixels: number): void;
  turn(radians: number): void;
  zoom(factor: number): void;
  reset(): void;
  /** Takes the helm of a vehicle, or leaves it. */
  drive(vehicle: WorldVehicle | null): void;
  steer(helm: Helm): void;
  /** What the instruments of the plane show, while someone flies it. */
  reading(): PlaneReading | null;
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
/** An island grows with what stands on it, so its places never crowd each other. */
const spanFor = (places: number) => Math.min(32, 17 + places * 0.65);
/** Height of one layer. */
const STEP = 0.64;
const FIELD_OF_VIEW = 34;
/** Extra water between neighbouring islands. */
const CHANNEL = 55;
/** How far the way out from a dock is free of rocks: what the plane needs to take off and climb out. */
const LANE = 150;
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
  /** Layers under it. */
  level: number;
  /** Lowest layer under its edge: what a base has to reach down to. */
  foot: number;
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
 * Finds a spot for each place: level ground, apart from the others, and where its kind belongs —
 * a flag at the summit, a mailbox by the shore. Always the same for the same island and places.
 */
export function findSpots(
  layers: Point[][][],
  places: Pick<WorldPlace, 'kind'>[],
  extra = 0,
  span = SPAN,
  /** Ground to leave free, such as where a dock comes ashore. */
  free: Point[] = []
): { spots: Spot[]; spare: Spot[] } {
  const levelAt = levelMap(layers, span);
  const candidates: Array<Spot & { flat: boolean; here: number }> = [];
  for (let index = 0; index < 900; index += 1) {
    const radius = (Math.sqrt(index / 900) * span) / 2;
    const angle = index * 2.399963;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const level = levelAt(x, z);
    if (level === 0) continue;
    let foot = level;
    let top = level;
    for (let step = 0; step < 6; step += 1) {
      const edge = levelAt(x + Math.cos(step * 1.047) * 0.8, z + Math.sin(step * 1.047) * 0.8);
      foot = Math.min(foot, edge);
      top = Math.max(top, edge);
    }
    if (foot === 0) continue;
    candidates.push({ x, z, level: top, foot, flat: top === foot, here: level });
  }

  const taken: Spot[] = free.map(([x, z]) => ({ x, z, level: 0, foot: 0 }));
  const clearance = (spot: Spot) =>
    taken.reduce(
      (least, other) => Math.min(least, Math.hypot(spot.x - other.x, spot.z - other.z)),
      9
    );
  const pick = (score: (spot: (typeof candidates)[number]) => number): Spot => {
    let best = candidates[0];
    let most = -Infinity;
    for (const candidate of candidates) {
      const value = score(candidate) - (clearance(candidate) < 2.4 ? 100 : 0);
      if (value > most) [best, most] = [candidate, value];
    }
    const spot = {
      x: best?.x ?? 0,
      z: best?.z ?? 0,
      level: best?.level ?? 0,
      foot: best?.foot ?? 0,
    };
    taken.push(spot);
    return spot;
  };

  const spots: Spot[] = new Array(places.length);
  // Those with a place of their own choose first.
  const order = places
    .map((place, index) => ({ kind: place.kind, index }))
    .sort((a, b) => rank(a.kind) - rank(b.kind) || a.index - b.index);
  for (const { kind, index } of order) {
    spots[index] = pick((spot) => {
      const level = Number(spot.flat) * 2 - (spot.level - spot.foot);
      if (kind === 'flag') return spot.level * 3 + level;
      // The near shore, where whoever arrives sees it first.
      if (kind === 'mailbox') return -spot.level * 3 + level + spot.z * 0.8;
      return level + Math.min(clearance(spot), 4.5) + spot.z * 0.12;
    });
  }
  const spare: Spot[] = [];
  for (let index = 0; index < extra; index += 1) {
    const open = candidates.filter(
      (spot) =>
        spot.level > 1 &&
        spot.level < layers.length &&
        [0, 1.57, 3.14, 4.71].every(
          (turn) =>
            levelAt(spot.x + Math.cos(turn) * 0.3, spot.z + Math.sin(turn) * 0.3) === spot.here
        ) &&
        taken.every((other) => Math.hypot(spot.x - other.x, spot.z - other.z) > 1.6) &&
        spare.every((other) => Math.hypot(spot.x - other.x, spot.z - other.z) > 0.5)
    );
    if (open.length === 0) break;
    const { x, z, here } = open[(index * 37) % open.length];
    spare.push({ x, z, level: here, foot: here });
  }
  return { spots, spare };
}

/** Where a label hangs above each kind. */
const HEIGHTS: Record<WorldPlace['kind'], number> = {
  project: 2.3,
  cabin: 2.1,
  workshop: 1.8,
  lighthouse: 3,
  flag: 3.1,
  map: 2.6,
  mailbox: 2,
};

const rank = (kind: WorldPlace['kind']) => (kind === 'flag' ? 0 : kind === 'mailbox' ? 1 : 2);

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
  const { islands, labels, calm } = options;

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
  canvas.style.touchAction = 'pan-y';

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
  function material(css: string, palette?: string, grained = false) {
    const key = `${palette ?? ''}|${css}|${grained}`;
    if (!cache.has(key)) {
      const made = new THREE.MeshStandardMaterial({
        roughness: 0.95,
        metalness: 0,
        flatShading: true,
        vertexColors: grained,
      });
      cover(made);
      cache.set(key, made);
      painted.push({ material: made, css, palette });
    }
    return cache.get(key);
  }
  const paint = (name: Paint) => material(PAINTS[name]);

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
  const box = (w: number, h: number, d: number, name: Paint, x = 0, y = 0, z = 0) =>
    mesh(new THREE.BoxGeometry(w, h, d), paint(name), x, y + h / 2, z);
  const rod = (radius: number, h: number, name: Paint, x = 0, y = 0, z = 0) =>
    mesh(new THREE.CylinderGeometry(radius, radius, h, 12), paint(name), x, y + h / 2, z);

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

  function roof(width: number, height: number, depth: number, name: Paint, y: number) {
    const gable = new THREE.Shape([
      new THREE.Vector2(-width / 2, 0),
      new THREE.Vector2(width / 2, 0),
      new THREE.Vector2(0, height),
    ]);
    const made = mesh(
      new THREE.ExtrudeGeometry(gable, { depth, bevelEnabled: false }),
      paint(name),
      0,
      y,
      -depth / 2
    );
    return made;
  }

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

  function build(place: WorldPlace, slot: Slot) {
    const group = new THREE.Group();
    const add = (...parts: any[]) => group.add(...parts);
    if (place.kind === 'cabin') {
      add(box(1.5, 0.9, 1.1, 'wood'), roof(1.8, 0.75, 1.35, 'accent', 0.9));
      add(
        box(0.28, 0.75, 0.24, 'paper', 0.42, 1.05, -0.2),
        box(0.3, 0.58, 0.05, 'ink', -0.35, 0, 0.56)
      );
      add(mesh(new THREE.BoxGeometry(0.36, 0.32, 0.05), lamp(), 0.3, 0.5, 0.56));
      add(mesh(new THREE.BoxGeometry(0.05, 0.32, 0.36), lamp(), 0.76, 0.5, 0));
      glow(group, 0.3, 0.5, 0.75, 1.5);
      const mouth = new THREE.Object3D();
      mouth.position.set(0.42, 1.8, -0.2);
      add(mouth);
      mouths.push(mouth);
    } else if (place.kind === 'flag') {
      add(rod(0.05, 2.7, 'paper'));
      const sheet = new THREE.PlaneGeometry(1.15, 0.7, 12, 2);
      sheet.translate(0.575, 0, 0);
      const banner = mesh(sheet, fabric, 0, 2.3);
      // Its shadow would stay where it is while the flag flies.
      banner.castShadow = false;
      vanes.push(banner);
      add(banner, mesh(new THREE.SphereGeometry(0.1, 12, 8), paint('wood'), 0, 2.75));
    } else if (place.kind === 'map') {
      const head = mesh(new THREE.SphereGeometry(0.55, 24, 16), paint('accent'), 0, 1.75);
      const tip = mesh(new THREE.ConeGeometry(0.47, 1.35, 24), paint('accent'), 0, 0.78);
      tip.rotation.x = Math.PI;
      add(head, tip, mesh(new THREE.SphereGeometry(0.24, 16, 12), paint('paper'), 0, 1.78, 0.4));
    } else if (place.kind === 'mailbox') {
      add(rod(0.07, 0.95, 'bark'), box(0.62, 0.32, 0.9, 'accent', 0, 0.95));
      const lid = mesh(
        new THREE.CylinderGeometry(0.31, 0.31, 0.9, 16, 1, false, 0, Math.PI),
        paint('accent'),
        0,
        1.27
      );
      lid.rotation.set(Math.PI / 2, -Math.PI / 2, 0, 'XYZ');
      lid.rotation.set(-Math.PI / 2, 0, 0);
      lid.rotateY(-Math.PI / 2);
      add(
        lid,
        box(0.04, 0.42, 0.06, 'paper', 0.34, 1.15, 0.1),
        box(0.04, 0.16, 0.24, 'paper', 0.34, 1.5, 0.18)
      );
    } else if (place.kind === 'workshop') {
      add(box(1.8, 0.95, 1.2, 'slate'));
      for (const x of [-0.6, 0, 0.6]) {
        const tooth = new THREE.Shape([
          new THREE.Vector2(-0.3, 0),
          new THREE.Vector2(0.3, 0),
          new THREE.Vector2(-0.3, 0.45),
        ]);
        add(
          mesh(
            new THREE.ExtrudeGeometry(tooth, { depth: 1.2, bevelEnabled: false }),
            paint('paper'),
            x,
            0.95,
            -0.6
          )
        );
      }
      add(
        mesh(new THREE.BoxGeometry(0.8, 0.55, 0.05), lamp(), -0.3, 0.42, 0.61),
        box(0.36, 0.7, 0.05, 'ink', 0.5, 0, 0.61)
      );
    } else if (place.kind === 'lighthouse') {
      add(mesh(new THREE.CylinderGeometry(0.3, 0.48, 1.9, 20), paint('paper'), 0, 0.95));
      add(mesh(new THREE.CylinderGeometry(0.375, 0.42, 0.45, 20), paint('accent'), 0, 1.05));
      add(
        rod(0.42, 0.08, 'ink', 0, 1.9),
        mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.4, 16), lamp(0xffe2a0), 0, 2.18)
      );
      add(mesh(new THREE.ConeGeometry(0.36, 0.36, 10), paint('accent'), 0, 2.55));
      glow(group, 0, 2.18, 0, 5.5, 5);
      const turning = new THREE.Group();
      turning.position.y = 2.18;
      for (const side of [-1, 1]) {
        const cone = new THREE.ConeGeometry(1.5, 26, 20, 12, true);
        // Brightest at the lamp, and gone before it ends.
        const along = cone.attributes.position;
        const tones: number[] = [];
        for (let index = 0; index < along.count; index += 1) {
          const tone = Math.max(0, along.getY(index) / 26 + 0.5) ** 2;
          tones.push(tone, tone, tone);
        }
        cone.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
        cone.rotateZ((side * Math.PI) / 2);
        cone.translate(side * 13, 0, 0);
        const ray = new THREE.Mesh(cone, shaft);
        ray.raycast = () => {};
        turning.add(ray);
      }
      beams.push(turning);
      add(turning);
    } else {
      // Something someone made, on a stand like in a museum.
      add(mesh(new THREE.CylinderGeometry(1, 1.06, 0.2, 9), paint('wood'), 0, 0.1));
      const stand = new THREE.Group();
      stand.position.y = 0.2;
      add(stand);
      slot.stand = stand;
      if (place.model && place.poster) {
        // From afar a still of the model does; the model itself comes when someone visits.
        picture(place.poster, (map) => {
          if (slot.furnished) return map.dispose();
          const still = new THREE.Sprite(new THREE.SpriteMaterial({ map }));
          still.scale.set(3.1, (3.1 * map.image.height) / map.image.width, 1);
          still.position.y = 0.95;
          stand.add(still);
        });
      } else if (place.image) {
        stand.add(
          box(1.7, 1.3, 0.08, 'wood', 0, 0.12),
          box(0.08, 0.2, 0.3, 'bark', -0.6),
          box(0.08, 0.2, 0.3, 'bark', 0.6)
        );
        picture(place.image, (map) => {
          const ratio = map.image.width / map.image.height / (1.54 / 1.14);
          map.repeat.set(Math.min(1, 1 / ratio), Math.min(1, ratio));
          map.offset.set((1 - map.repeat.x) / 2, (1 - map.repeat.y) / 2);
          const print = new THREE.MeshStandardMaterial({ map, roughness: 0.7 });
          // On both sides, because a place at the back is looked at from there.
          for (const side of [1, -1]) {
            const face = mesh(new THREE.PlaneGeometry(1.54, 1.14), print, 0, 0.77, side * 0.045);
            if (side < 0) face.rotation.y = Math.PI;
            stand.add(face);
          }
        });
      } else {
        stand.add(stack(place.seed ?? place.id, place.palette ?? 'warm', 6, 2.3, 26));
      }
    }
    return group;
  }

  interface Slot {
    island: string;
    place: WorldPlace;
    group: any;
    /** Where the camera looks, and where the label hangs. */
    centre: any;
    stand?: any;
    /** Its model is on the way, or there. */
    loaded?: boolean;
    furnished?: boolean;
    size: number;
    height: number;
  }
  interface Home {
    island: WorldIsland;
    group: any;
    slots: Slot[];
    top: number;
    /** Points that have to be in view to see all of it. */
    reach: any[];
  }

  const kit = { THREE, mesh, paint, lamp, glow };
  let destroyed = false;
  let dirty = true;
  /** The islands' shadows have to be worked out anew. */
  let shadows = true;
  const homes: Home[] = [];
  const harbours: Harbour[] = [];
  const outer = Math.max(1, islands.length - 1);
  // Far enough out to keep clear of the middle one and of each other.
  const widest = Math.max(...islands.slice(1).map(({ places }) => spanFor(places.length)), 0);
  // And with open water between them, or there would be nowhere to sail, take off and land.
  const ring = Math.max(
    (spanFor(islands[0]?.places.length ?? 0) + widest) * 1.08 + CHANNEL,
    outer > 1 ? (widest * 1.2 + CHANNEL) / (2 * Math.sin(Math.PI / outer)) : 0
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
    const span = spanFor(island.places.length);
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
        ...spots.map(({ x, z, level }) => ({ x, z, level, radius: 1.2 })),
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
      const slot = { island: island.id, place, size: 1 } as Slot;
      const made = build(place, slot);
      made.position.set(spot.x, rise(spot.level, step), spot.z);
      // Buildings turn a little toward the middle; stands face the visitor.
      if (place.kind !== 'project') made.rotation.y = (random() - 0.5) * 0.9;
      const reach = mesh(
        new THREE.CylinderGeometry(1.15, 1.15, 2.4, 12),
        new THREE.MeshBasicMaterial(),
        0,
        1.2
      );
      reach.visible = false;
      reach.castShadow = false;
      made.add(reach);
      made.userData = { island: island.id, place: place.id };
      group.add(made);
      slot.group = made;
      slot.centre = new THREE.Vector3(spot.x, rise(spot.level, step) + 1, spot.z).add(
        group.position
      );
      const low = place.kind === 'project' && !place.image && !(place.model && place.poster);
      slot.height = low ? 1.4 : HEIGHTS[place.kind];
      return slot;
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
    homes.push({ island, group, slots, top, reach });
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
        const [offX, offZ] = [x - berthX, z - berthZ];
        const along = offX * Math.cos(each.angle) + offZ * Math.sin(each.angle);
        const out = Math.min(LANE, Math.max(0, along));
        const approach =
          Math.hypot(offX - Math.cos(each.angle) * out, offZ - Math.sin(each.angle) * out) >
          radius + 7;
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
      rocks.push({ ...spot, radius: reach + 0.8, top: layers.length * 0.7 + 1.5 });
      lands.push({ ...spot, heightAt });
    }
    const kinds = [0, 1, 2].map(() => buildRock(THREE, random));
    const places: any[][] = [[], [], []];
    for (let index = 0; index < 60; index += 1) {
      const tall = random() < 0.35;
      const wide = tall ? 0.9 + random() * 0.8 : 0.8 + random() * 1.6;
      const spot = somewhere(wide);
      if (!spot) continue;
      rocks.push({ ...spot, radius: wide * 1.15 + 0.8, top: tall ? 3.8 : wide * 1.1 });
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
  const swell = (x: number, z: number) => swellAt(x, z, calm ? 0 : clock, shoreAt(x, z), rough);
  const fall = createFall(THREE, quality);
  scene.add(fall.rain, fall.snow);

  const smoking = mouths.map((mouth) => mouth.getWorldPosition(new THREE.Vector3()));
  const smoke = createSmoke(THREE, wind, sky.uniforms.time, scene.fog, smoking);
  if (smoking.length > 0) scene.add(smoke.smoke);
  const mist = createMist(THREE, wind, quality);
  if (!calm) scene.add(mist.mist);

  // Gulls.
  const wing = new THREE.BufferGeometry();
  wing.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0.14, 0, 0, -0.12, 0, 0, -0.05, 0.05, 0.75], 3)
  );
  wing.computeVertexNormals();
  const feather = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  painted.push({ material: feather, css: PAINTS.foam });
  const gulls = Array.from({ length: calm ? 0 : 7 }, (_, index) => {
    const made = new THREE.Group();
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

  Object.assign(sun.shadow.camera, { near: 1, far: 420 });
  const shaded = { x: NaN, z: NaN, reach: 0 };
  /** Keeps the shadows sharp by casting them only around what is being looked at. */
  function shadow() {
    const reach = driving() ? 46 : visiting ? 22 : world + 6;
    const x = driving() || visiting ? Math.round(now.x / 4) * 4 : middle.x;
    const z = driving() || visiting ? Math.round(now.z / 4) * 4 : middle.z;
    if (!shadows && x === shaded.x && z === shaded.z && reach === shaded.reach) return;
    shadows = false;
    Object.assign(shaded, { x, z, reach });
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
    plane: createPilot('plane', harbours, waters, rocks, wind.airAt),
  };
  const first = islands[0]?.id;
  if (first) pilots.plane.moor(first);
  let vehicle: WorldVehicle | null = null;
  /** The boat goes about by itself until someone has steered it. */
  let adrift = true;
  let helm: Helm = { turn: 0, push: 0 };
  /** Steering by dragging, which counts next to the keys. */
  let pull: Helm = { turn: 0, push: 0 };
  let close: string | null = null;
  const driving = () => vehicle !== null && visiting === null;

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
      const docked = pilot.step(seconds, {
        ...helm,
        turn: helm.turn || pull.turn,
        push: helm.push || pull.push,
      });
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

    float(plane, flying, -0.08);
    // The waves carry it as long as it is on them, and less the faster it skims over them.
    const aloft = Math.min(1, flying.y / 1.5);
    const riding = (1 - aloft) / (1 + (flying.speed / 5) ** 2);
    const { x: tilt, z: rock } = plane.rotation;
    plane.position.y = flying.y - 0.08 + (plane.position.y + 0.08) * (1 - aloft);
    plane.rotation.set(
      (flying.roll ?? 0) + tilt * riding,
      -flying.heading,
      (flying.pitch ?? 0) + rock * riding,
      'YZX'
    );
    if (vehicle === 'plane') propeller.rotation.x += seconds * (9 + (flying.throttle ?? 0) * 32);
    const below = groundAt(harbours, flying.x, flying.z) || swell(flying.x, flying.z);
    planeShadow.position.set(flying.x, below + 0.12, flying.z);
    planeShadow.rotation.y = -flying.heading;
    planeShadow.visible = flying.y > 0.2;
    // Smaller and smaller, as the sun is no point.
    planeShadow.scale.setScalar(Math.max(0.35, 1 - flying.y * 0.012));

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
  function follow({ x, y, z, heading, speed, pitch = 0 }: Craft, seconds: number) {
    const air = vehicle === 'plane';
    const ahead = calm ? 0 : air ? 4 : 2.5;
    goal.x = x + Math.cos(heading) * ahead;
    goal.y = air ? y + 2.6 - Math.min(1.4, y * 0.1) : y * 0.9 + 3.6;
    goal.z = z + Math.sin(heading) * ahead;
    // A little further back at speed, which is most of what makes it feel fast.
    goal.distance = ((air ? 23 : 15.5) + (calm ? 0 : Math.abs(speed) * 0.35)) / closeness;
    glance.since += seconds;
    if (glance.since > 1.6 && Math.abs(speed) > 1) {
      glance.theta *= 1 - smooth(1.5, seconds);
      glance.phi *= 1 - smooth(1.5, seconds);
    }
    goal.phi = Math.min(
      1.5,
      Math.max(0.35, (calm ? 1.05 : air ? 1.36 + clamp(pitch, -0.3, 0.3) * 0.35 : 1.4) + glance.phi)
    );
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
  const goal = { x: 0, y: 0, z: 0, ...START, distance: 60 };
  const now = { ...goal };
  let inset = 0;
  /** How far the picture has moved aside for it. */
  let shift = NaN;
  let width = 1;
  let height = 1;
  let closeness = 1;
  let visiting: string | null = null;
  let selected: string | null = null;
  let hovered: string | null = null;

  /** Closest view, from the direction in `goal`, that has all points in it with some air. */
  function frameAll(points: any[]) {
    const tall = Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2)) * 0.9;
    const wide = (tall * Math.max(120, width - inset)) / height;
    const back = new THREE.Vector3().setFromSphericalCoords(1, goal.phi, goal.theta);
    const right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
    const up = back.clone().cross(right);
    /** Where the camera has to be along one axis of the picture, and how far back at least. */
    const fit = (axis: any, slope: number) => {
      let [low, high] = [-Infinity, Infinity];
      for (const point of points) {
        const [across, near] = [point.dot(axis), point.dot(back) * slope];
        [low, high] = [Math.max(low, across + near), Math.min(high, across - near)];
      }
      return { at: (low + high) / 2, depth: (low - high) / 2 / slope };
    };
    const [x, y] = [fit(right, wide), fit(up, tall)];
    const depth = Math.max(x.depth, y.depth);
    const middle = points.reduce((sum, point) => sum + point.dot(back), 0) / points.length;
    const centre = new THREE.Vector3()
      .addScaledVector(right, x.at)
      .addScaledVector(up, y.at)
      .addScaledVector(back, middle);
    return { centre, distance: depth - middle };
  }

  /** Looks at a place from its side of the island, so that the summit is never in the way. */
  function outside(slot: Slot, home: Home) {
    const x = slot.centre.x - home.group.position.x;
    const z = slot.centre.z - home.group.position.z;
    return Math.hypot(x, z) < 3 ? START.theta : Math.atan2(x, z);
  }

  /** Whether one island stands in front of another, seen from where `frameAll` puts the camera. */
  function crowded({ centre, distance }: { centre: any; distance: number }) {
    const back = new THREE.Vector3().setFromSphericalCoords(1, goal.phi, goal.theta);
    const right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
    const eye = centre.clone().addScaledVector(back, distance);
    const seen = homes.map(({ group, reach }) => {
      const offset = group.position.clone().sub(eye);
      const away = Math.max(1, -offset.dot(back));
      return {
        at: offset.dot(right) / away,
        size: reach[0].distanceTo(group.position) / away,
      };
    });
    return seen.some((a, index) =>
      seen.slice(index + 1).some((b) => Math.abs(a.at - b.at) < (a.size + b.size) * 1.1)
    );
  }

  /**
   * The direction from which the islands fill the frame best, each of them in plain view. Mostly
   * that is along a row of them: one up close, and the others further out to sea.
   */
  function widestTheta() {
    const points = homes.flatMap(({ reach }) => reach);
    let [best, nearest] = [START.theta, Infinity];
    for (let theta = -1.2; theta <= 1.2; theta += 0.1) {
      goal.theta = theta;
      const framed = frameAll(points);
      const cost = framed.distance * (crowded(framed) ? 4 : 1);
      if (cost < nearest) [best, nearest] = [theta, cost];
    }
    return best;
  }

  function aim(turned = false) {
    // A drag steers at the helm; otherwise an upward one still scrolls the page.
    canvas.style.touchAction = driving() ? 'none' : 'pan-y';
    if (driving()) {
      dirty = true;
      return;
    }
    const home = homes.find(({ island }) => island.id === visiting);
    const slot = home?.slots.find(({ place }) => place.id === selected);
    if (turned) {
      goal.phi = slot ? 1.2 : home ? 1.06 : START.phi;
      goal.theta = slot && home ? outside(slot, home) : home ? START.theta : widestTheta();
      // The short way round.
      const turns = Math.round((now.theta - goal.theta) / (2 * Math.PI));
      goal.theta += turns * 2 * Math.PI;
    }
    if (slot) {
      const half = Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2));
      const across = half * Math.min(1, Math.max(120, width - inset) / height);
      Object.assign(goal, { x: slot.centre.x, y: slot.centre.y, z: slot.centre.z });
      goal.distance = 3.6 / across / closeness;
    } else {
      // All of them, with the sky they stand against.
      const points = home
        ? home.reach
        : homes.flatMap(({ reach, group, top }) => [
            ...reach,
            group.position.clone().setY(top + 11),
          ]);
      const { centre, distance } = frameAll(points);
      Object.assign(goal, { x: centre.x, y: centre.y, z: centre.z });
      goal.distance = distance / closeness;
    }
    if (calm) Object.assign(now, goal);
    dirty = true;
  }

  function resize() {
    width = container.clientWidth;
    height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    shift = NaN;
    aim();
    // Resizing empties the canvas, and the next frame can be a while off in a hidden tab.
    frame(last);
  }

  // ---------- Models, only for the island someone visits ----------
  const saving = Boolean((navigator as any).connection?.saveData);

  async function furnish(home: Home) {
    const wanted = home.slots.filter(
      ({ place, loaded }) =>
        place.model && !loaded && (place.id === selected || (quality !== 'low' && !saving))
    );
    wanted.sort((a, b) => Number(b.place.id === selected) - Number(a.place.id === selected));
    for (const slot of wanted) {
      if (destroyed || visiting !== slot.island) return;
      if (slot.loaded) continue;
      slot.loaded = true;
      try {
        const { scene: model } = await new GLTFLoader().loadAsync(slot.place.model!);
        if (destroyed) return dispose(model);
        const size = new THREE.Box3().setFromObject(model);
        const extent = size.getSize(new THREE.Vector3());
        const scale = 1.75 / Math.max(extent.x, extent.y, extent.z, 1e-6);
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
            return bare ? paint('accent') : surface;
          });
          if (part.material.length === 1) part.material = part.material[0];
        });
        const turned = new THREE.Group();
        turned.rotation.y = 0.6;
        turned.add(model);
        // Compiled before it is shown, so that the flight there doesn't stutter.
        await renderer.compileAsync(turned, camera, scene);
        if (destroyed) return dispose(model);
        for (const still of [...slot.stand.children]) slot.stand.remove(still);
        slot.stand.add(turned);
        slot.furnished = true;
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
  function under(event: PointerEvent): {
    island: string;
    place: string | null;
    vehicle?: WorldVehicle;
  } | null {
    point(event);
    const groups = [...homes.map(({ group }) => group), boat, plane];
    for (const { object } of caster.intersectObjects(groups, true)) {
      let island: string | undefined;
      let place: string | undefined;
      for (let node = object; node; node = node.parent) {
        if (node.userData?.vehicle) {
          return { island: '', place: null, vehicle: node.userData.vehicle };
        }
        place ??= node.userData?.place;
        island ??= node.userData?.island;
      }
      if (island) return { island, place: island === visiting ? (place ?? null) : null };
    }
    return null;
  }

  /** Where the pointer meets the water. */
  function onWater(event: PointerEvent): Destination | null {
    point(event);
    const { origin, direction } = caster.ray;
    if (direction.y > -0.02) return null;
    const far = -origin.y / direction.y;
    return { x: origin.x + direction.x * far, z: origin.z + direction.z * far };
  }

  let drag: { x: number; y: number; moved: boolean } | null = null;
  function onpointerdown(event: PointerEvent) {
    drag = { x: event.clientX, y: event.clientY, moved: false };
    canvas.setPointerCapture(event.pointerId);
  }
  function onpointermove(event: PointerEvent) {
    if (drag) {
      const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      if (driving() && event.pointerType === 'mouse') {
        Object.assign(drag, { x: event.clientX, y: event.clientY, moved: true });
        glance.theta -= dx * 0.006;
        glance.phi -= dy * 0.004;
        glance.since = 0;
        dirty = true;
        return;
      }
      if (driving()) {
        // Like a joystick, held from where the press began.
        drag.moved = true;
        const tilt = (by: number) => (Math.abs(by) < 10 ? 0 : Math.min(1, Math.max(-1, by / 60)));
        pull = { turn: tilt(dx), push: tilt(-dy) };
        dirty = true;
        return;
      }
      Object.assign(drag, { x: event.clientX, y: event.clientY, moved: true });
      goal.theta -= dx * 0.006;
      goal.phi = Math.min(1.45, Math.max(0.4, goal.phi - dy * 0.004));
      now.theta = goal.theta;
      now.phi = goal.phi;
      dirty = true;
    } else if (event.pointerType === 'mouse') {
      const hit = under(event);
      const active = hit && (hit.vehicle || hit.place || hit.island !== visiting);
      canvas.style.cursor = active || driving() ? 'pointer' : 'grab';
      options.onhover(hit?.island || null, hit?.place ?? null);
    }
  }
  function onpointerup(event: PointerEvent) {
    const click = drag && !drag.moved;
    drag = null;
    pull = { turn: 0, push: 0 };
    if (!click) return;
    const hit = under(event);
    if (driving()) {
      if (hit?.island) sailTo(hit.island);
      else if (hit?.vehicle !== vehicle) {
        const spot = onWater(event);
        if (spot && Math.hypot(spot.x - waters.x, spot.z - waters.z) < waters.radius) head(spot);
      }
      return;
    }
    if (hit?.vehicle) return options.onboard(hit.vehicle);
    if (hit && (hit.place || hit.island !== visiting)) options.onpick(hit.island, hit.place);
  }
  const oncancel = () => {
    drag = null;
    pull = { turn: 0, push: 0 };
  };
  const onleave = () => options.onhover(null, null);
  canvas.addEventListener('pointerdown', onpointerdown);
  canvas.addEventListener('pointermove', onpointermove);
  canvas.addEventListener('pointerup', onpointerup);
  canvas.addEventListener('pointercancel', oncancel);
  canvas.addEventListener('pointerleave', onleave);

  // ---------- Frames ----------
  function letter() {
    // An island's name does not float over the haze that hides the island from whoever is out there.
    const seen = driving() ? scene.fog.near + (scene.fog.far - scene.fog.near) * 0.85 : Infinity;
    const placed: Array<[number, number, number, number]> = [];
    const entries = [...(labels()?.querySelectorAll<HTMLElement>('[data-label]') ?? [])].map(
      (element) => {
        const [island, place] = element.dataset.label!.split('/');
        const home = homes.find((each) => each.island.id === island);
        const slot = home?.slots.find((each) => each.place.id === place);
        if (slot) spot.copy(slot.centre).setY(slot.centre.y - 1 + slot.height);
        else if (home) spot.copy(home.group.position).setY(home.top + 3);
        const away = spot.distanceTo(camera.position);
        spot.project(camera);
        const first =
          element.dataset.label === `${visiting}/${selected}` || element.dataset.label === hovered;
        return {
          element,
          away: first ? 0 : away,
          hazy: away > seen,
          x: ((spot.x + 1) / 2) * width,
          y: ((1 - spot.y) / 2) * height,
        };
      }
    );
    // Near ones first: a label that would cover another one steps back until there is room.
    entries.sort((a, b) => a.away - b.away);
    for (const { element, x, y, hazy } of entries) {
      const [w, h] = [element.offsetWidth, element.offsetHeight];
      const frame: [number, number, number, number] = [x - w / 2, y - h, x + w / 2, y];
      const tucked =
        hazy ||
        frame[0] < inset ||
        frame[2] > width ||
        frame[1] < 0 ||
        y > height ||
        placed.some(
          (other) =>
            frame[0] < other[2] + 4 &&
            frame[2] > other[0] - 4 &&
            frame[1] < other[3] + 4 &&
            frame[3] > other[1] - 4
        );
      element.toggleAttribute('data-tucked', tucked);
      element.style.translate = `${Math.round(frame[0])}px ${Math.round(frame[1])}px`;
      if (!tucked) placed.push(frame);
    }
  }

  /** Seconds until the lightning is over. */
  let bolt = 3;
  /** Everything that moves by itself, or goes along with the camera. */
  function surround(seconds: number) {
    const { x, z } = camera.position;
    sky.dome.position.set(x, 0, z);
    sky.uniforms.time.value = calm ? 0 : clock;
    sea.water.position.set(x, 0, z);
    // As much fog as there is at this hour, but never between the view and what it is of.
    const clear = now.distance * (0.95 - weather.fog * 0.45);
    scene.fog.near = sea.uniforms.clear.value = clear;
    // From the air there is further to see, and further to find the way back.
    const lookout = vehicle === 'plane' && driving() ? 140 + pilots.plane.craft.y * 6 : 0;
    scene.fog.far = sea.uniforms.sight.value =
      clear + sky.now.sight + now.distance * weather.fog + lookout * (1 - weather.fog);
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

  let last = 0;
  let clock = 0;
  function frame(time: number) {
    const seconds = Math.min(0.05, (time - last) / 1000);
    // Without motion, frames come only when something changes, which tells nothing about speed.
    if (!calm) pace.tick(time - last);
    last = time;
    if (calm && !dirty && !driving()) return;
    dirty = false;
    clock += seconds;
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
      groundAt(harbours, camera.position.x, camera.position.z) + 1.2
    );
    camera.lookAt(now.x, now.y, now.z);
    camera.updateMatrixWorld();
    if (shift !== inset) {
      const still = calm || Number.isNaN(shift) || Math.abs(inset - shift) < 1;
      shift = still ? inset : shift + (inset - shift) * step;
      dirty = true;
      camera.setViewOffset(width, height, -shift / 2, 0, width, height);
    }
    surround(seconds);
    shadow();

    for (const { slots } of homes) {
      for (const slot of slots) {
        const id = `${slot.island}/${slot.place.id}`;
        const wanted = id === hovered || id === `${visiting}/${selected}` ? 1.16 : 1;
        slot.size += (wanted - slot.size) * (calm ? 1 : smooth(10, seconds));
        slot.group.scale.setScalar(slot.size);
      }
    }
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
  aim(true);
  Object.assign(now, goal);
  if (!calm) now.distance *= 1.35;
  dirty = true;
  frame(last);

  return {
    visit(island, place = null) {
      if (island !== visiting) closeness = 1;
      const same = island === visiting && place === selected;
      visiting = island;
      selected = place;
      if (island && vehicle) {
        // However someone got here, what they came with is at the dock.
        pilots[vehicle].moor(island);
        close = null;
        options.onnear(null);
      }
      if (!same) aim(true);
      const home = homes.find((each) => each.island.id === island);
      if (home) void furnish(home);
      letter();
    },
    highlight(island, place = null) {
      hovered = island && (place ? `${island}/${place}` : island);
      dirty = true;
    },
    setInset(pixels) {
      if (pixels === inset) return;
      const first = Number.isNaN(shift);
      inset = pixels;
      aim(true);
      if (first) Object.assign(now, goal);
    },
    turn(radians) {
      goal.theta += radians;
      dirty = true;
    },
    zoom(factor) {
      closeness = Math.min(2.4, Math.max(0.6, closeness * factor));
      aim();
    },
    reset() {
      closeness = 1;
      aim(true);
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
      pull = { turn: 0, push: 0 };
      close = null;
      options.onnear(null);
      closeness = 1;
      aim(true);
    },
    steer(next) {
      helm = next;
      dirty = true;
    },
    reading: () => (vehicle === 'plane' ? (pilots.plane.reading?.() ?? null) : null),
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
      canvas.removeEventListener('pointerdown', onpointerdown);
      canvas.removeEventListener('pointermove', onpointermove);
      canvas.removeEventListener('pointerup', onpointerup);
      canvas.removeEventListener('pointercancel', oncancel);
      canvas.removeEventListener('pointerleave', onleave);
      dispose(scene);
      halo.map.dispose();
      sea.uniforms.shores.value.dispose();
      scene.environment?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
