import { createTerrain } from './terrain.js';
import { createBreather } from './breather.js';
import { loadThree } from './three.js';
import { colorSchemeOf, normalizeColor } from './token-colors.svelte.js';
import type {
  WorldHoliday,
  WorldIsland,
  WorldItem,
  WorldLocation,
  WorldPlace,
  WorldVehicle,
} from './types.js';
import { BOAT } from './world-boat.js';
import { BOW_LAMP, buildSailboat, letThrough, MASTHEAD } from './world-sailboat.js';
import { cloth, createMist, createSmoke, createStreaks, stream, sway } from './world-blown.js';
import { joiner } from './world-join.js';
import {
  buildPine,
  buildRock,
  cutSheets,
  rise,
  shapeLand,
  sheetTop,
  type Cover,
  type Flat,
} from './world-land.js';
import {
  createFireworks,
  createSparkle,
  decorate,
  type Nook,
  type Yard,
} from './world-holidays.js';
import { buildSign, newsOf } from './world-news.js';
import { bake, stillParts, type Baked } from './world-bake.js';
import {
  bedOf,
  between,
  pathFinder,
  ribbon,
  surfaceOf,
  type Step,
  type Waypoint,
} from './world-paths.js';
import {
  angleTo,
  clamp,
  createPilot,
  groundAt,
  type Craft,
  type Destination,
  type Harbour,
  type Helm,
  type Pilot,
  type BoatReading,
  type PlaneReading,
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
import { createFloat, type Hull } from './world-float.js';
import { createGrowth, frost, inGrove, type Root } from './world-growth.js';
import { createShore, GROUNDS, layLake, leftOf } from './world-lake.js';
import { createSea } from './world-sea.js';
import { shoreMapInSteps } from './world-shore.js';
import { mergeParts } from './world-merge.js';
import { createPace, guessQuality } from './world-quality.js';
import { disturb } from './world-wake.js';
import { heavensAt } from './world-heavens.js';
import { createLamps, createShade } from './world-lamps.js';
import {
  dayAt,
  hasFireworks,
  holidayOn,
  laterOn,
  mixSeasons,
  seasonAt,
  tintGrass,
  tintSnow,
  tintWoods,
  type Season,
} from './world-seasons.js';
import { arrival, createSky, DAY, nextTime, NOWHERE } from './world-sky.js';
import { cutFromSheets, FINISHES, finishWith, partsOf, type Finish } from './world-finish.js';
import { THEMES, TINTS, type Standing, type Theme } from './world-themes.js';
import { frameOf, landOf, outlines, placed, RELIEFS, seatPlaces, woodsOf } from './world-relief.js';
import {
  edgeOf,
  inOrder,
  openingView,
  panBy,
  parentOf,
  stackNames,
  whereIs,
  type Box,
  type Region,
  type View,
} from './world-view.js';
import { buildBuoy, buildDock, buildSock, buildStreamer, type WorldKit } from './world-vehicles.js';
import { buildCessna, CESSNA } from './world-cessna.js';
import { createCover, createFall, FAIR, type Weather } from './world-weather.js';
import { createWind } from './world-wind.js';

export interface WorldStageOptions {
  islands: WorldIsland[];
  /** Holds one element per `data-label`, which is the path of what it names. */
  labels: () => HTMLElement | null;
  /** Cuts between views instead of flying, and stills the water. */
  calm: boolean;
  /** Whose time of day it is. Without one, time passes as someone travels. */
  location?: WorldLocation | null;
  /** The holidays that people decorate for here. Without a `location` nobody knows the date. */
  holidays?: WorldHoliday[];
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
  right: number;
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
  /** Draws no more frames a second than this, for when people look at something else. 0 stops it. */
  setPace(frames: number): void;
  turn(radians: number): void;
  /** Lets people take hold of what is being visited and turn it, instead of moving the view. */
  inspect(on: boolean): void;
  zoom(factor: number): void;
  reset(): void;
  /** Takes the helm of a vehicle, or leaves it. */
  drive(vehicle: WorldVehicle | null): void;
  steer(helm: Helm): void;
  /** What the instruments of the plane show, while someone flies it. */
  reading(): PlaneReading | null;
  /** What there is to know at the helm of the boat. */
  log(): BoatReading | null;
  /** Lets the vehicle find its own way to an island and dock there. */
  sailTo(island: string): void;
  setWeather(weather: Weather): void;
  /** Moves on to the next time of day, stays there, and says what it is called. */
  pass(): string;
  /** Shows another day of the year at the same hour, or with `null` the one that it is. */
  setDay(time: number | null): void;
  /** Goes back to the time and the day it really is. */
  live(): void;
  recolor(): void;
  destroy(): void;
}

type Point = [number, number];

/** The contour drawing's own units, and how many world units a small island's square covers. */
const DRAWING = 1000;
const SPAN = 20;
/** How large a millimetre of an island's own models is: a car is as long as a door is high. */
const PART_SCALE = 0.0253;
/** How long an island waits for them before it does without. */
const PART_WAIT = 5000;
/** An island grows with what stands on it, so its buildings never crowd each other. */
const spanFor = ({ places, theme = 'village' }: Pick<WorldIsland, 'places' | 'theme'>) => {
  const { room } = THEMES[theme];
  return Math.min(
    room ? 44 : 38,
    14 + room + places.reduce((sum, place) => sum + radiusOf(place), 0)
  );
};
const radiusOf = ({ kind, items }: Pick<WorldPlace, 'kind' | 'items'>) =>
  placeRadius(kind, Math.min(MOST_ITEMS, items?.length ?? 0));
/** Height of one layer. */
const STEP = 0.64;
const FIELD_OF_VIEW = 34;
/** From further away nobody sees whether a small thing moves. */
const NEAR = 110;
/** From behind the plane: wide and close, so that the water rushes by instead of standing still. */
const FLYING_VIEW = 52;
/** Seconds for one season to turn into another that someone wants to see. */
const RIPENING = 1.6;
/** Where nothing grows that follows the seasons: the moon, and toys. */
const BARREN = new Set<WorldIsland['theme']>(['cosmos', 'toytown', 'plywood']);
/** Extra water between neighbouring islands. */
const CHANNEL = 90;
/** How far the way out from a dock is free of rocks: what the plane needs to take off and climb out. */
const LANE = 150;
/** What passes for each unit of the world someone travels nowhere. Nothing does while they rest. */
const TIME_PER_UNIT = 0.006 * 3_600_000;

/** How things lie in the water, and how they answer to it. */
type Keel = Hull & { deep: number; sunk: number };
const FLOATS: Keel = {
  length: 1.2,
  beam: 0.89,
  deep: 0.09,
  sunk: CESSNA.draught,
  heave: 6.5,
  pitch: 5,
  roll: 4.6,
  steady: 0.42,
};
/** The plane's water rudders steer it while it taxis, and come up before it runs faster than this. */
const TAXI = 2.9;
/** Over this much height the plane's nose comes down from how it sits on its floats. */
const LEVELLING = 3;
/** How high the land lies where the dock comes ashore: just under its planks. */
const ASHORE = 0.4;
/** Up to where it has its landing lights on. */
const LANDING = 22;
const BUOY: Hull = { length: 0.4, beam: 0.4, heave: 6, pitch: 3.6, roll: 3.6, steady: 0.14 };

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
export function levelMap(layers: Point[][][], span: number): (x: number, z: number) => number {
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

/** Something to find a spot for, and where it would like to be. */
export interface Wish {
  kind?: WorldPlace['kind'];
  radius: number;
  near?: Waypoint;
  /** It stays there, whatever the ground is like. */
  firm?: boolean;
}

/**
 * Finds a spot for each wish: level ground, apart from the others, and near where it wants to be,
 * or else where its kind belongs. Always the same for the same island and wishes.
 */
export function findSpots(
  /** Layers of land under a point. */
  levelAt: (x: number, z: number) => number,
  wishes: Wish[],
  extra = 0,
  span = SPAN,
  /** Ground to leave free, such as where a dock comes ashore. */
  free: Point[] = [],
  /** The highest layer that a building may stand on. */
  settled = Infinity,
  /** Where trees may grow. */
  grows: (x: number, z: number) => boolean = () => true
): { spots: Spot[]; spare: Spot[] } {
  const taken = free.map(([x, z]) => ({ x, z, radius: 1 }));
  const candidates: Array<{ x: number; z: number; here: number }> = [];
  for (let index = 0; index < 900; index += 1) {
    const radius = (Math.sqrt(index / 900) * span) / 2;
    const angle = index * 2.399963;
    const [x, z] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    const here = levelAt(x, z);
    if (here > 0) candidates.push({ x, z, here });
  }

  function pick({ kind, radius, near, firm }: Wish): Spot {
    if (near && firm) {
      taken.push({ x: near.x, z: near.z, radius });
      return { x: near.x, z: near.z, level: levelAt(near.x, near.z) };
    }
    let best: Spot = { x: 0, z: 0, level: 1 };
    let most = -Infinity;
    for (const { x, z, here } of near
      ? [{ ...near, here: levelAt(near.x, near.z) }, ...candidates]
      : candidates) {
      const around = Array.from({ length: 8 }, (_, step) =>
        levelAt(x + Math.cos(step * 0.785) * radius, z + Math.sin(step * 0.785) * radius)
      );
      const level = around.reduce((sum, each) => sum + each, here) / 9;
      const steep = Math.max(...around, here) - Math.min(...around, here);
      const wet = around.filter((each) => each === 0).length;
      const crowded = taken.reduce(
        (sum, each) => sum + Math.max(0, radius + each.radius - Math.hypot(x - each.x, z - each.z)),
        0
      );
      let score = -steep - wet * 3 - crowded * 40;
      if (level > settled) score -= (level - settled) * 20;
      if (near) score -= Math.hypot(x - near.x, z - near.z) * 1.4;
      else {
        score += z * 0.12;
        // By the near shore, where whoever arrives sees it first.
        if (kind === 'post') score += z * 0.5 - level;
        // Out on a point.
        if (kind === 'lighthouse') score += Math.hypot(x, z) * 0.5;
      }
      if (score > most) [best, most] = [{ x, z, level: Math.max(1, level) }, score];
    }
    taken.push({ x: best.x, z: best.z, radius });
    return best;
  }

  const spots: Spot[] = new Array(wishes.length);
  // The largest choose first: they are the hardest to find room for.
  const order = wishes
    .map((wish, index) => ({ wish, index }))
    .sort((a, b) => b.wish.radius - a.wish.radius || a.index - b.index);
  for (const { wish, index } of order) spots[index] = pick(wish);

  const spare: Spot[] = [];
  for (let index = 0; index < extra; index += 1) {
    const open = candidates.filter(
      ({ x, z, here }) =>
        here > 1 &&
        grows(x, z) &&
        [0, 1.57, 3.14, 4.71].every(
          (turn) =>
            Math.abs(levelAt(x + Math.cos(turn) * 0.3, z + Math.sin(turn) * 0.3) - here) < 0.3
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
  accent: 'color-mix(in srgb, var(--loidolt-color-orange) 34%, var(--loidolt-color-sequential-5))',
  wood: 'color-mix(in srgb, var(--loidolt-color-sequential-3) 58%, var(--loidolt-color-deep))',
  bark: 'color-mix(in srgb, var(--loidolt-color-sequential-5) 42%, var(--loidolt-color-deep))',
  leaf: 'color-mix(in srgb, var(--loidolt-color-series-3) 58%, var(--loidolt-color-deep))',
  slate: 'color-mix(in srgb, var(--loidolt-color-info) 72%, var(--loidolt-color-deep))',
  stone: 'color-mix(in srgb, var(--loidolt-color-deep) 58%, var(--loidolt-color-panel-alt))',
  foam: 'var(--loidolt-color-panel)',
  // Toys and machines, in the colors of ochre, brick, rain and moss.
  sun: '#cf9d3f',
  red: '#ad4f38',
  sky: '#7497a8',
  lime: '#818f50',
  ice: '#a3bcbb',
  lake: '#43678a',
  trail:
    'color-mix(in srgb, var(--loidolt-color-sequential-1) 60%, var(--loidolt-color-sequential-3))',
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
/** And the land around the lake. */
const SHORE: Record<(typeof GROUNDS)[number], string> = {
  sand: COVERS.moss.sand,
  grass: COVERS.moss.grass,
  wood: `color-mix(in srgb, ${PAINTS.leaf} 80%, ${COVERS.moss.grass})`,
  rock: COVERS.moss.rock,
  snow: 'color-mix(in srgb, var(--loidolt-color-panel) 90%, var(--loidolt-color-info))',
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

  const breathe = createBreather();

  const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
  let quality = guessQuality();
  /** How many pixels to draw for each on the page. */
  const sharpen = (sharpness: number) =>
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, { low: 1.25, medium: 1.5, high: 2 }[quality]) * sharpness
    );
  sharpen(1);
  renderer.shadowMap.enabled = true;
  /** Softer edges take more than twice as many looks at the map. */
  const soften = () =>
    (renderer.shadowMap.type = quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap);
  soften();
  // Nothing that casts a shadow moves by itself.
  renderer.shadowMap.autoUpdate = false;
  container.append(renderer.domElement);
  const canvas: HTMLCanvasElement = renderer.domElement;

  const scene = new THREE.Scene();
  /** Something for metal to mirror. Only models have any, so nothing else pays for it. */
  let room: any = null;
  function mirror() {
    if (room) return room;
    const generator = new THREE.PMREMGenerator(renderer);
    const walls = new RoomEnvironment();
    room = generator.fromScene(walls, 0.04).texture;
    walls.dispose?.();
    generator.dispose();
    return room;
  }
  const mirrors: any[] = [];

  const air = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024);
  sun.shadow.radius = 2;
  scene.add(air, sun, sun.target);
  const sky = createSky(THREE, quality);
  scene.add(sky.dome);
  const wind = createWind(THREE, calm);
  scene.fog = new THREE.Fog(0xffffff, 60, 200);
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.5, 2400);

  // ---------- Colours ----------
  const painted: Array<{ material: any; css: string; palette?: string }> = [];
  const cache = new Map<string, any>();
  const plain = new Set<any>();
  const baked: Baked[] = [];
  const foam = new THREE.Color();

  const { cover, amount: covered } = createCover(THREE);
  function material(
    css: string,
    palette?: string,
    grained = false,
    indoors = false,
    finish?: Finish
  ) {
    const key = `${palette ?? ''}|${css}|${grained}|${indoors}|${finish ?? ''}`;
    if (!cache.has(key)) {
      const made = new THREE.MeshStandardMaterial({
        roughness: 0.95,
        metalness: 0,
        flatShading: true,
        vertexColors: grained,
      });
      if (!indoors) cover(made);
      if (finish) finishWith(made, finish);
      // All alike but for their colour, so that they can become one.
      if (!indoors && !palette) plain.add(made);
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
  const sailcloth = letThrough(material(PAINTS.paper, 'sail', true));
  sailcloth.side = THREE.DoubleSide;
  /** What turns to point down the wind. */
  const vanes: any[] = [];

  let scheme: 'light' | 'dark' | null = null;
  const location = options.location ?? null;
  const place = location ?? NOWHERE;
  /** The time it is in the world, in milliseconds like any other. */
  let moment = location ? Date.now() : arrival('light');
  /** The time the light is on its way to. */
  let wanted = moment;
  /** Someone looks at another time of day than it is. */
  let held = false;
  /** And this much later in the year than it is, in whole days. */
  let later = 0;
  let season = seasonAt(moment, place.latitude);
  /** The one it is turning from, and how far along it is: 0 to 1. */
  let earlier = season;
  let ripened = 1;
  /** What the land wears, which follows in steps because it takes longer to change. */
  let worn: Season = season;
  /** From this height up the mountains are white. */
  const snowFrom = { value: 0 };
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
      meadows.get(target)?.copy(target.color);
    }
    GROUNDS.forEach((ground) => {
      probe.className = 'ldt-terrain--moss';
      probe.style.color = SHORE[ground];
      const color = normalizeColor(getComputedStyle(probe).color) ?? '#888888';
      banks[ground].set(color.slice(0, 7));
    });
    probe.style.color = PAINTS.foam;
    foam.set((normalizeColor(getComputedStyle(probe).color) ?? '#eeeeee').slice(0, 7));
    probe.remove();
    const next = colorSchemeOf(container);
    if (next !== scheme) {
      scheme = next;
      if (!location) moment = wanted = arrival(next);
    }
    dress();
    light();
  }

  /** Everything that grass covers, with its colour in high summer. */
  const meadows = new Map<any, any>();
  const banks = Object.fromEntries(GROUNDS.map((ground) => [ground, new THREE.Color()])) as Record<
    (typeof GROUNDS)[number],
    any
  >;
  /** Puts the colours of the season on the land. */
  function dress() {
    worn = season;
    for (const [target, base] of meadows) tintGrass(target.color.copy(base), season);
    const copy = (ground: keyof typeof banks) => banks[ground].clone();
    shore.paint(
      GROUNDS.map((ground) => {
        if (ground === 'grass') return tintGrass(copy(ground), season);
        if (ground === 'wood') return tintWoods(copy(ground), season);
        return ground === 'snow' ? tintSnow(copy(ground), banks.rock, season) : copy(ground);
      })
    );
    for (const each of baked) each.recolor();
    ripen();
    shadows = dirty = true;
  }
  /** What takes no work, and so can change in every frame. */
  function ripen() {
    snowFrom.value = season.snowLine * waters.highest;
    growth.grow(season);
    dirty = true;
  }
  /** Goes along with the days. */
  function age(seconds: number) {
    const due = seasonAt(moment + later, place.latitude);
    if (ripened < 1) {
      ripened = calm ? 1 : Math.min(1, ripened + seconds / RIPENING);
      season = mixSeasons(earlier, due, ripened * ripened * (3 - 2 * ripened));
      ripen();
    } else season = due;
    const apart = (Object.keys(due) as Array<keyof Season>).reduce(
      (most, key) => Math.max(most, Math.abs(season[key] - worn[key])),
      0
    );
    if (apart > (ripened < 1 ? 0.12 : 0.01)) dress();
  }

  function setDay(time: number | null) {
    const next = time === null ? 0 : laterOn(time, moment, location?.timeZone);
    if (next === later) return;
    later = next;
    [earlier, ripened] = [season, 0];
    light();
  }

  // ---------- Holidays ----------
  const kept = location ? (options.holidays ?? []) : [];
  let holiday: WorldHoliday | null = null;
  let party: { group: any; sparkle: ReturnType<typeof createSparkle> | null; done: Baked } | null =
    null;
  /** Fireworks go up tonight, as soon as it is dark. */
  let festive = false;
  let today = NaN;
  /** Puts out what belongs to the day, and takes away what doesn't. */
  function celebrate() {
    if (!location || kept.length === 0) return;
    // Dates only change by the hour, wherever it is.
    const hour = Math.floor((moment + later) / 900_000);
    if (hour === today) return;
    today = hour;
    const day = dayAt(moment + later, location.timeZone);
    const next = holidayOn(day, kept);
    festive = hasFireworks(next, day);
    if (next === holiday) return;
    // Both have the same decorations.
    const alike = [next, holiday].every((each) => each === 'christmas' || each === 'new-year');
    holiday = next;
    if (alike) return;
    if (party) {
      party.group.removeFromParent();
      party.done.mesh.geometry.dispose();
      party.sparkle?.points.geometry.dispose();
      party.sparkle?.points.material.dispose();
      baked.splice(baked.indexOf(party.done), 1);
      party = null;
    }
    if (next) {
      const surface = (css: string) => {
        const made = material(css);
        made.color.set(css);
        return made;
      };
      const parts = { THREE, surface, bark: paint('bark'), leaf: paint('leaf'), pine };
      const { group: made, lights } = decorate(parts, next, yards);
      const group = new THREE.Group();
      const all = stillParts(made, plain);
      const done = bake(THREE, all, made, material('white', undefined, true));
      for (const { geometry } of all) geometry.dispose();
      done.recolor();
      done.mesh.castShadow = true;
      done.mesh.raycast = () => {};
      baked.push(done);
      const sparkle = lights.length ? createSparkle(THREE, lights, sky.uniforms.time) : null;
      group.add(done.mesh);
      if (sparkle) group.add(sparkle.points);
      scene.add(group);
      party = { group, sparkle, done };
    }
    shadows = dirty = true;
  }

  /** The colour of rain and snow in this light. */
  const glimmer = new THREE.Color();
  let lit = NaN;
  const lightFrom = new THREE.Vector3();
  /** Puts the light of the moment on everything. */
  function light() {
    lit = moment;
    sky.set({ ...heavensAt(moment + later, place.latitude, place.longitude), ...weather });
    covered.value = weather.snowCover;
    const { now: there } = sky;
    air.color.copy(there.air);
    air.groundColor.copy(there.deep).lerp(there.air, 0.35);
    air.intensity = there.fill * 1.5;
    sun.color.copy(there.sun);
    sun.intensity = there.strength * 1.25;
    for (const each of mirrors) each.envMapIntensity = 0.3 * (1 - there.lamps * 0.75);
    sun.shadow.intensity = there.contrast;
    scene.fog.color.copy(there.horizon);
    lamps.light(there.lamps, there.haze);
    sea.uniforms.foam.value.copy(foam);
    glimmer.copy(there.horizon).lerp(foam, 0.6 - there.lamps * 0.3);
    buoy.material.color.copy(foam);
    // Weather comes and goes without moving a shadow.
    if (lightFrom.distanceToSquared(there.direction) > 1e-7) {
      lightFrom.copy(there.direction);
      shadows = true;
    }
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

  const lamps = createLamps(THREE, sky);
  const { lamp, glow, signal, spill } = lamps;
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
    /** What it is made of. */
    kit: PlaceKit;
    parts: Map<string, any>;
    group: any;
    slots: Slot[];
    top: number;
    /** Points that have to be in view to see all of it. */
    reach: any[];
    /** How far from its middle the land goes. */
    radius: number;
    /** All its closed buildings as one, and the parts that it stands in for. */
    closed?: { whole: any; parts: any[] };
  }

  const kit: PlaceKit & WorldKit = {
    THREE,
    mesh,
    paint,
    lamp,
    glow,
    signal,
    spill,
    picture,
    relief: stack,
    fabric,
    vanes,
    mouths,
    sweep: lamps.sweep,
    dress: sky.dress,
  };
  let destroyed = false;
  let dirty = true;
  /** The islands' shadows have to be worked out anew. */
  let shadows = true;
  const homes: Home[] = [];
  const harbours: Harbour[] = [];
  const outer = Math.max(1, islands.length - 1);
  // Far enough out to keep clear of the middle one and of each other.
  const widest = Math.max(...islands.slice(1).map(spanFor), 0);
  // And with open water between them, or there would be nowhere to sail, take off and land.
  const ring = Math.max(
    (spanFor(islands[0] ?? { places: [] }) + widest) * 1.08 + CHANNEL,
    outer > 1 ? (widest * 1.2 + CHANNEL) / (2 * Math.sin(Math.PI / outer)) : 0
  );
  const pine = buildPine(THREE);
  const lands: Array<{
    x: number;
    z: number;
    /** How far from there its land can be. */
    reach: number;
    heightAt: (x: number, z: number) => number;
  }> = [];
  /** What goes on by itself on an island, for as long as someone is near enough to see it. */
  const lively: Array<{ x: number; z: number; step: (clock: number) => void }> = [];

  /** What follows the seasons, all over the world. It has luck of its own, or the rest would move. */
  const aspens: Root[] = [];
  const flowers: Root[] = [];
  const pines: Yard['pines'] = [];
  const yards: Yard[] = [];
  const chance = randomFrom('growth');
  const rootAt = (x: number, y: number, z: number, size = 1): Root => ({
    x,
    y,
    z,
    size: size * (0.8 + chance() * 0.45),
    own: chance(),
  });

  /** Puts shaped land into a group, and a little unevenness into its colours. */
  function settle(
    group: any,
    faces: Record<Cover, number[]>,
    covers: Record<Cover, string>,
    random: () => number,
    /** Where wildflowers can come up. */
    open: ((x: number, z: number) => boolean) | null,
    finish?: Finish
  ) {
    for (const [cover, points] of Object.entries(faces) as Array<[Cover, number[]]>) {
      if (points.length === 0) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      const tones: number[] = [];
      for (let index = 0; index < points.length; index += 9) {
        // A printer has one spool for all of it.
        const tone = finish ? 0.97 + random() * 0.05 : 0.86 + random() * 0.24;
        for (let corner = 0; corner < 9; corner += 1) tones.push(tone);
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
      geometry.computeVertexNormals();
      const surface = material(covers[cover], undefined, true, false, finish);
      group.add(mesh(geometry, surface));
      if (!open || (cover !== 'grass' && cover !== 'top')) continue;
      meadows.set(surface, new THREE.Color());
      for (let index = 0; index < points.length; index += 9) {
        const [x, y, z] = [0, 1, 2].map(
          (axis) => (points[index + axis] + points[index + 3 + axis] + points[index + 6 + axis]) / 3
        );
        const level = Math.min(points[index + 1], points[index + 4], points[index + 7]);
        if (y - level > 0.12 || chance() > 0.09 || !open(x, z)) continue;
        flowers.push(rootAt(x + group.position.x, y, z + group.position.z));
      }
    }
  }
  function plant(
    group: any,
    spots: Array<{ x: number; y: number; z: number }>,
    random: () => number,
    mixed = true
  ) {
    const needles = new THREE.InstancedMesh(pine.needles, needle, spots.length);
    const trunks = new THREE.InstancedMesh(pine.trunk, paint('bark'), spots.length);
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const tone = new THREE.Color();
    let at = 0;
    spots.forEach(({ x, y, z }) => {
      const scale = 0.7 + random() * 0.85;
      turn.setFromEuler(
        new THREE.Euler((random() - 0.5) * 0.12, random() * 6, (random() - 0.5) * 0.12)
      );
      const tall = scale * (0.95 + random() * 0.45);
      matrix.compose(
        new THREE.Vector3(x, y - 0.05, z),
        turn,
        new THREE.Vector3(scale, tall, scale)
      );
      tone.setScalar(0.72 + random() * 0.5);
      const [worldX, worldZ] = [x + group.position.x, z + group.position.z];
      if (mixed && inGrove(worldX, worldZ)) {
        aspens.push(rootAt(worldX, y, worldZ));
        return;
      }
      needles.setMatrixAt(at, matrix);
      trunks.setMatrixAt(at, matrix);
      needles.setColorAt(at, tone);
      pines.push({ x: worldX, y: y - 0.05, z: worldZ, wide: scale, tall });
      at += 1;
    });
    needles.count = trunks.count = at;
    needles.castShadow = needles.receiveShadow = trunks.castShadow = true;
    group.add(needles, trunks);
  }

  /** Land cut from sheets of plywood, with burnt edges and a lake of blue acrylic. */
  function stackSheets(
    group: any,
    sheets: Point[][][],
    thick: number,
    lake: { x: number; z: number; level: number; radius: number } | null
  ) {
    sheets.forEach((loops, sheet) => {
      const outward = Math.sign(
        area(
          loops.reduce((a, b) => (Math.abs(area(a)) > Math.abs(area(b)) ? a : b), loops[0] ?? [])
        )
      );
      const vectors = (loop: Point[]) => loop.map(([x, y]) => new THREE.Vector2(x, -y));
      const holes = loops.filter((loop) => Math.sign(area(loop)) !== outward);
      const shapes = loops
        .filter((loop) => Math.sign(area(loop)) === outward)
        .map((loop) => {
          const shape = new THREE.Shape(vectors(loop));
          for (const hole of holes) {
            if (isInside([loop], ...hole[0])) shape.holes.push(new THREE.Path(vectors(hole)));
          }
          return shape;
        });
      // The lowest one stands on the ground under the water.
      const deep = sheet === 0 ? thick * 0.5 + 1 : thick;
      const geometry = new THREE.ExtrudeGeometry(shapes, { depth: deep, bevelEnabled: false });
      geometry.rotateX(-Math.PI / 2);
      // Where in the sheet each corner is: on its face, or in one of the plies of its edge.
      const { position, normal } = geometry.attributes;
      const cuts = new Float32Array(position.count * 3);
      const seed = (sheet * 0.37 + 0.11) % 1;
      for (let at = 0; at < position.count; at += 1) {
        const [x, y, z] = [position.getX(at), position.getY(at), position.getZ(at)];
        const isFace = Math.abs(normal.getY(at)) > 0.5;
        cuts.set(isFace ? [x, z, seed] : [x + z, (y / thick) * 7, 2 + seed], at * 3);
      }
      geometry.setAttribute('cut', new THREE.BufferAttribute(cuts, 3));
      const wood = material(sheet % 2 ? '#d8b27c' : '#e3c493', undefined, false, false, 'ply');
      group.add(mesh(geometry, wood, 0, sheetTop(sheet + 1, thick) - deep));
    });
    if (!lake) return;
    const acrylic = new THREE.MeshStandardMaterial({ color: 0x477c8c, roughness: 0.12 });
    cover(acrylic);
    const water = new THREE.CylinderGeometry(lake.radius + 0.7, lake.radius + 0.7, thick * 0.7, 40);
    const made = mesh(water, acrylic, lake.x, sheetTop(lake.level, thick) + thick * 0.35, lake.z);
    made.castShadow = false;
    group.add(made);
  }

  /**
   * Someone's color is for the buildings. Flags and all else look alike everywhere, but for an
   * island that is made of something else.
   */
  function kitFor({ tint, theme }: WorldIsland): typeof kit {
    const { finish } = THEMES[theme ?? 'village'];
    const own = tint && TINTS[tint];
    if (!own && !finish) return kit;
    const colors: Record<Paint, string> = finish ? FINISHES[finish] : PAINTS;
    const isCut = (surface: any) => surface?.userData?.finish === 'ply';
    const made = {
      ...kit,
      paint: (name: Paint, indoors?: boolean) =>
        material(
          name === 'accent' && own ? own : colors[name],
          undefined,
          false,
          indoors ?? false,
          finish
        ),
    };
    if (finish !== 'ply') return made;
    return {
      ...made,
      cut: (geometry: any, surface: any) =>
        isCut(surface) ? cutFromSheets(THREE, geometry) : geometry,
      mesh: (geometry: any, surface: any, x?: number, y?: number, z?: number) =>
        mesh(isCut(surface) ? cutFromSheets(THREE, geometry) : geometry, surface, x, y, z),
    };
  }

  // ---------- Models that islands bring themselves ----------
  /** They ask for them early, and wait a little when it is their turn. */
  const brought = new Map<string, Promise<Map<string, any> | null>>();
  for (const { parts } of islands) {
    if (!parts || brought.has(parts)) continue;
    const loading: Promise<Map<string, any>> = new GLTFLoader()
      .loadAsync(parts)
      .then(({ scene: loaded }: any) => partsOf(THREE, loaded, PART_SCALE));
    const late = new Promise<null>((done) => setTimeout(done, PART_WAIT, null));
    brought.set(
      parts,
      Promise.race([loading, late]).catch(() => null)
    );
  }
  const partOf = async ({ parts }: WorldIsland) =>
    (parts ? await brought.get(parts) : null) ?? new Map<string, any>();
  /** One surface for all of them: their colors are their own. */
  const showPart = (parts: Map<string, any>, name: string) => {
    const shape = parts.get(name);
    return shape ? mesh(shape.clone(), material('white', undefined, true, false, 'print')) : null;
  };

  const raise = async (island: WorldIsland, index: number) => {
    const theme: Theme = THEMES[island.theme ?? 'village'];
    const parts = await partOf(island);
    const kit = { ...kitFor(island), part: (name: string) => showPart(parts, name) };
    const span = spanFor(island);
    const group = new THREE.Group();
    const step = ((STEP * span) / SPAN) * (theme.land?.tall ?? 1);
    // The first island is home; the others lie around it, the nearest ones in front.
    const angle = outer === 1 ? 0.35 : Math.PI * 0.12 + ((index - 1) / outer) * Math.PI * 2;
    if (index > 0) group.position.set(Math.cos(angle) * ring, 0, Math.sin(angle) * ring);
    group.userData = { island: island.id };

    const random = randomFrom(island.id);
    // The dock looks to the other islands and to whoever is watching, whichever is nearer.
    const others = index > 0 ? angle + Math.PI : outer === 1 ? 0.35 : Math.PI / 2;
    const dockAngle = Math.atan2(Math.sin(others) + 0.9, Math.cos(others));
    const [outX, outZ] = [Math.cos(dockAngle), Math.sin(dockAngle)];
    const relief = RELIEFS[island.theme ?? 'village'];
    const frame = frameOf(span, dockAngle);
    const levelAt = landOf(relief, island.seed ?? island.id, frame, dockAngle);
    const layers = outlines(levelAt, span);
    const coast = layers[0].reduce((a, b) => (Math.abs(area(a)) > Math.abs(area(b)) ? a : b));
    let shore = span / 2;
    while (shore > 1 && levelAt(outX * shore, outZ * shore) === 0) shore -= 0.1;
    const landing = {
      x: outX * (shore - 0.9),
      z: outZ * (shore - 0.9),
      level: 0.5 + ASHORE / step,
    };
    const wishes = theme.sites.map(({ at, radius, firm }) => ({
      radius,
      firm,
      near: placed(at, frame),
    }));
    const buildings = island.places.map((place) => ({ kind: place.kind, radius: radiusOf(place) }));
    const seats = seatPlaces(
      relief,
      buildings,
      wishes.map(({ radius, near }) => ({ ...near, radius })),
      frame,
      landing,
      levelAt
    );
    const { spots: found, spare } = findSpots(
      levelAt,
      [...buildings.map((each, at) => ({ ...each, near: seats[at] })), ...wishes],
      theme.pines,
      span,
      [[outX * (shore - 0.6), outZ * (shore - 0.6)]],
      theme.land?.settled,
      woodsOf(relief, island.id, frame, levelAt)
    );
    const spots = found.slice(0, island.places.length);
    const sites = theme.sites.map((wish, at) => ({ ...wish, ...found[spots.length + at] }));
    const lake = sites.find(({ id }) => id === 'lake') ?? null;
    // Two sheets down, or it would only be a puddle.
    if (lake) lake.level = Math.max(1, Math.round(lake.level) - 2);
    /** They look out to sea, and those in front a little more to whoever arrives. */
    const facing = ({ x, z }: { x: number; z: number }) => {
      const out = Math.atan2(x, z);
      return out * (Math.abs(out) > 1.9 ? 1 : 0.7);
    };

    // Paths come first, because the ground gives way to them.
    const standing = [
      ...spots.map((spot, at) => ({ ...spot, radius: radiusOf(island.places[at]) })),
      ...sites,
    ];
    const doors = spots.map((spot) => ({
      x: spot.x + Math.sin(facing(spot)) * 1.85,
      z: spot.z + Math.cos(facing(spot)) * 1.85,
      level: spot.level,
    }));
    const routes =
      theme.routes?.({
        dock: landing,
        doors,
        site: (id) => sites.find((each) => each.id === id)!,
        at: (seat) => placed(seat, frame),
        front: (id, share = 0.8) => {
          const spot = sites.find((each) => each.id === id)!;
          const out = spot.radius * share;
          return {
            x: spot.x + Math.sin(facing(spot)) * out,
            z: spot.z + Math.cos(facing(spot)) * out,
            level: spot.level,
          };
        },
        round: (share, points) => {
          const loop = Array.from({ length: points }, (_, at) => {
            const turn = dockAngle + (at / points) * Math.PI * 2;
            const [x, z] = [Math.cos(turn), Math.sin(turn)];
            let edge = span / 2;
            while (edge > 1 && levelAt(x * edge, z * edge) === 0) edge -= 0.1;
            // Not through a building.
            let out = edge * share;
            for (const lower of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.2, -2.2, 3, -3]) {
              const tried = edge * share + lower;
              if (tried > edge - 1.1) continue;
              out = tried;
              if (
                standing.every(
                  (each) => Math.hypot(each.x - x * out, each.z - z * out) > each.radius + 0.6
                )
              )
                break;
            }
            return out;
          });
          // In one smooth round, whatever it goes around.
          const even = loop.map((out, at) => {
            const turn = dockAngle + (at / points) * Math.PI * 2;
            const wide = (loop.at(at - 1)! + out * 2 + loop[(at + 1) % points]) / 4;
            return { x: Math.cos(turn) * wide, z: Math.sin(turn) * wide };
          });
          return [...even, even[0]];
        },
      }) ?? [];
    await breathe();
    const findPath = pathFinder(levelAt, span);
    const paths = new Map<string, Step[]>();
    // Sheets have stairs instead.
    const grade = theme.sheets ? undefined : 0.11;
    for (const { id, width, stops, steep, off } of routes) {
      await breathe();
      // Right up to the door, where it leads to one.
      const door = doors.indexOf(stops.at(-1) as (typeof doors)[number]);
      const inside = doors[door] && [
        {
          level: spots[door].level,
          x: doors[door].x * 0.4 + spots[door].x * 0.6,
          z: doors[door].z * 0.4 + spots[door].z * 0.6,
        },
      ];
      const blocks = standing.map((each) => ({ ...each, radius: each.radius + width * 0.5 }));
      // Not out of the building that another one ends in.
      const from = off
        ?.flatMap((other) => paths.get(other) ?? [])
        .filter(({ x, z }) => spots.every((spot) => Math.hypot(spot.x - x, spot.z - z) > 1.7));
      paths.set(id, findPath({ stops: [...stops, ...(inside ?? [])], from, blocks, steep, grade }));
    }
    const flats: Flat[] = [
      ...routes.flatMap(({ id, width }) =>
        paths
          .get(id)!
          .filter((_, at) => at % 2 === 0)
          .map((each) => ({ ...each, radius: width * 0.5 + 0.35, edge: 0.7 }))
      ),
      // A rim all around the lake keeps the water in.
      ...(lake ? [{ x: lake.x, z: lake.z, level: lake.level + 1, radius: lake.radius + 1.5 }] : []),
      ...standing.map(({ x, z, level, radius, ...more }) => ({
        x,
        z,
        level,
        radius,
        bowl: 'bowl' in more ? (more.bowl as number | undefined) : undefined,
      })),
      // On sheets, room for the stairs up.
      { ...landing, radius: theme.sheets ? 2.2 : 1 },
    ];
    await breathe();
    let heightAt: (x: number, z: number) => number;
    let groundAt: (x: number, z: number) => number;
    const heightOf = (level: number) =>
      theme.sheets ? sheetTop(level, step) : rise(level, step) + (theme.land?.lift?.(level) ?? 0);
    if (theme.sheets) {
      const cut = cutSheets(levelAt, span, step, flats);
      stackSheets(group, cut.sheets, step, lake);
      heightAt = groundAt = cut.heightAt;
    } else {
      const land = shapeLand(levelAt, span, step, flats, random, theme.land);
      const clear = [
        ...standing,
        ...[...paths.values()].flat().map(({ x, z }) => ({ x, z, radius: 0.6 })),
        { ...landing, radius: 1.4 },
      ];
      settle(
        group,
        land.faces,
        theme.covers ?? COVERS[island.palette ?? 'warm'],
        random,
        BARREN.has(island.theme)
          ? null
          : (x, z) => clear.every((each) => Math.hypot(each.x - x, each.z - z) > each.radius),
        theme.finish
      );
      heightAt = land.heightAt;
      groundAt = theme.furnish ? surfaceOf(Object.values(land.faces), span * 1.12) : heightAt;
    }
    while (shore < span * 0.55 && heightAt(outX * shore, outZ * shore) > 0.1) shore += 0.1;
    // Trails begin where the dock ends, however far the shore came out.
    const end = { x: outX * (shore - 1), z: outZ * (shore - 1) };
    for (const { id, stops } of routes) {
      const path = paths.get(id)!;
      if (stops[0] === landing) path.unshift(...between(end, path[0]));
      if (stops.at(-1) === landing) path.push(...between(end, path.at(-1)!).reverse());
    }
    await breathe();
    const dock = buildDock(kit);
    dock.position.set(outX * shore, 0, outZ * shore);
    dock.rotation.y = -dockAngle;
    group.add(dock);
    const sock = buildSock(kit, kit.fabric);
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
      jetty: [berth(0, -0.9), berth(0, 2.6)],
      levelAt: (x, z) => Math.max(0, heightAt(x - homeX, z - homeZ)),
      step: 1,
    });
    lands.push({ x: homeX, z: homeZ, reach: span * 0.56, heightAt });

    const slots = island.places.map((place, at): Slot => {
      const spot = spots[at];
      const path = `${island.id}/${place.id}`;
      const built = buildPlace(kit, place);
      const made = built.group;
      made.position.set(spot.x, heightOf(spot.level), spot.z);
      made.rotation.y = facing(spot);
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
        holder.scale.copy(stand.scale);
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

    await breathe();
    /** Ground that something small can stand on, until something else does. */
    const used = [...paths.values()].flat().map(({ x, z }) => ({ x, z, gap: 0.75 }));
    const isOpen = (x: number, z: number, gap: number) =>
      standing.every((each) => Math.hypot(each.x - x, each.z - z) > each.radius + gap * 0.5) &&
      Math.hypot(landing.x - x, landing.z - z) > 2.2 &&
      used.every((each) => Math.hypot(each.x - x, each.z - z) > Math.max(gap, each.gap));
    if (theme.furnish) {
      const toStand = (each: Spot & { radius: number; bowl?: number }): Standing => ({
        x: each.x,
        y: heightOf(each.level) - (each.bowl ?? 0) * 0.98,
        z: each.z,
        radius: each.radius,
        turn: facing(each),
      });
      const to = joiner(kit, group);
      const small = joiner(kit, group);
      const radius = Math.max(...coast.map(([x, z]) => Math.hypot(x, z)));
      theme.furnish({
        kit,
        group,
        random,
        radius,
        to,
        small,
        dock: landing,
        site: (id) => toStand(sites.find((each) => each.id === id)!),
        places: standing.slice(0, spots.length).map(toStand),
        path: (id) => paths.get(id)!,
        groundAt,
        scatter(count, gap, fits = () => true) {
          const open: Array<{ x: number; y: number; z: number }> = [];
          for (let attempt = 0; attempt < count * 30 && open.length < count; attempt += 1) {
            const turn = random() * Math.PI * 2;
            const out = Math.sqrt(random()) * radius;
            const [x, z] = [Math.cos(turn) * out, Math.sin(turn) * out];
            const y = groundAt(x, z);
            const near = [0.3, -0.3].flatMap((off) => [groundAt(x + off, z), groundAt(x, z + off)]);
            const even = near.every((each) => Math.abs(each - y) < 0.22);
            if (y < 0.2 || !even || !isOpen(x, z, gap) || !fits(x, z, y)) continue;
            used.push({ x, z, gap });
            open.push({ x, y, z });
          }
          return open;
        },
        pave(surface, path, strip) {
          const laid = kit.mesh(
            ribbon(THREE, path, bedOf(path, groundAt, strip.bed ?? strip.width), strip),
            surface
          );
          laid.castShadow = false;
          group.add(laid);
        },
        cover(surface, middle, wide) {
          const rings = 6;
          const points: number[] = [];
          const at = (ring: number, turn: number) => {
            const out = (ring / rings) * wide * (0.93 + 0.07 * Math.sin(turn * 5));
            const [x, z] = [middle.x + Math.cos(turn) * out, middle.z + Math.sin(turn) * out];
            return [x, groundAt(x, z) + 0.05, z];
          };
          for (let part = 0; part < 26; part += 1) {
            const [one, next] = [part, part + 1].map((each) => (each / 26) * Math.PI * 2);
            for (let ring = 0; ring < rings; ring += 1) {
              const [a, b, c, d] = [
                at(ring, one),
                at(ring + 1, one),
                at(ring, next),
                at(ring + 1, next),
              ];
              points.push(...a, ...c, ...b, ...c, ...d, ...b);
            }
          }
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
          geometry.computeVertexNormals();
          const laid = kit.mesh(geometry, surface);
          laid.castShadow = false;
          group.add(laid);
        },
        put(name, x, y, z, turn = 0, scale = 1) {
          const made = showPart(parts, name);
          if (!made) return null;
          made.position.set(x, y, z);
          made.rotation.y = turn;
          made.scale.setScalar(scale);
          group.add(made);
          return made;
        },
        move: (step) => lively.push({ x: group.position.x, z: group.position.z, step }),
      });
      to.done();
      small.done(false);
    }
    await breathe();
    if (spare.length)
      plant(
        group,
        spare
          .filter(({ x, z }) => isOpen(x, z, 0.4))
          .map(({ x, z }) => ({ x, y: heightAt(x, z), z }))
          // Not on a cliff.
          .filter(({ x, y, z }) =>
            [0.4, -0.4].every(
              (off) => Math.abs(heightAt(x + off, z + off) - y) < (theme.land?.lift ? 0.6 : 0.35)
            )
          ),
        random,
        !BARREN.has(island.theme)
      );
    scene.add(group);
    {
      const { x: homeX, z: homeZ } = group.position;
      const stands = standing.slice(0, spots.length);
      const trails = [...paths.values()].flat();
      const high = (x: number, z: number) => heightAt(x - homeX, z - homeZ);
      /** Level ground beside the inner end of the dock, clear of trails. */
      const nook = (): Nook | null => {
        for (const inland of [0.75, 1.1, 1.5, 2, 2.5]) {
          for (const off of [1.1, 1.35, 1.7]) {
            const x = outX * (shore - inland) - outZ * off;
            const z = outZ * (shore - inland) + outX * off;
            const y = heightAt(x, z);
            const even = [0.3, -0.3].every(
              (step) =>
                Math.abs(heightAt(x + step, z) - y) < 0.2 &&
                Math.abs(heightAt(x, z + step) - y) < 0.2
            );
            if (y < 0.25 || !even) continue;
            if (stands.some((each) => Math.hypot(each.x - x, each.z - z) < each.radius + 0.4))
              continue;
            if (trails.some((each) => Math.hypot(each.x - x, each.z - z) < 0.8)) continue;
            return { x: x + homeX, y, z: z + homeZ, turn: Math.PI / 2 - dockAngle };
          }
        }
        return null;
      };
      const away = (tree: { x: number; z: number }) =>
        Math.hypot(tree.x - homeX - landing.x, tree.z - homeZ - landing.z);
      yards.push({
        dock,
        corner: nook(),
        doors: spots.map((spot, at) => ({
          x: doors[at].x + homeX,
          y: high(doors[at].x + homeX, doors[at].z + homeZ),
          z: doors[at].z + homeZ,
          turn: facing(spot),
        })),
        pines: pines.splice(0).sort((one, other) => away(one) - away(other)),
        heightAt: high,
      });
    }
    const top = heightOf(layers.length);
    const reach = coast
      .filter((_, at) => at % 6 === 0)
      .map(([x, z]) => new THREE.Vector3(x * 1.05, 0, z * 1.05).add(group.position));
    reach.push(new THREE.Vector3(0, top + 3.4, 0).add(group.position));
    homes.push({
      island,
      kit,
      parts,
      group,
      slots,
      top,
      reach,
      radius: Math.max(...coast.map(([x, z]) => Math.hypot(x, z))),
    });
  };
  for (const [index, island] of islands.entries()) {
    await breathe();
    await raise(island, index);
  }
  await breathe();

  const bounds = new THREE.Box3();
  for (const { group } of homes) bounds.expandByPoint(group.position);
  const middle = bounds.getCenter(new THREE.Vector3());
  const world = Math.max(
    ...homes.flatMap(({ reach }) => reach.map((point) => point.distanceTo(middle)))
  );
  // Room to sail round the islands, and to take off from each dock.
  const waters = layLake(
    harbours.map(({ x, z, radius, angle, berths: { plane } }) => ({
      x,
      z,
      radius,
      lane: { ...plane, angle, length: LANE },
    })),
    randomFrom('shore')
  );
  await breathe();
  const shore = createShore(THREE, {
    lake: waters,
    land: frost(material('#ffffff', 'lake', true), snowFrom),
    needles: sway(material(PAINTS.leaf, 'lake'), wind),
    quality,
    random: randomFrom('lake'),
  });
  scene.add(shore.group);
  await breathe();
  /** The larger the lake, the clearer its air, so that its mountains are in sight from anywhere. */
  const openness = Math.min(2, Math.max(1, waters.radius / 150));
  /** All there is to stand above. */
  const grounds = [...harbours, { levelAt: shore.heightAt, step: 1 }];

  // ---------- Rocks, islets and buoys: something to steer by, and to steer round ----------
  const rocks: Rock[] = [];
  const islets: any[] = [];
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
        const out = Math.sqrt(random()) * waters.shore.widest;
        const [x, z] = [waters.x + Math.cos(angle) * out, waters.z + Math.sin(angle) * out];
        if (leftOf(waters, x, z) > radius + 15 && free(x, z, radius)) return { x, z };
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
      settle(group, faces, COVERS[index % 3 === 0 ? 'warm' : 'moss'], random, () => true);
      const trees: Array<{ x: number; y: number; z: number }> = [];
      for (let tree = 0; tree < 26; tree += 1) {
        const [x, z] = [(random() - 0.5) * span * 0.6, (random() - 0.5) * span * 0.6];
        const y = heightAt(x, z);
        if (y > 0.6 && Math.abs(heightAt(x + 0.4, z) - y) < 0.35) trees.push({ x, y, z });
      }
      plant(group, trees, random);
      scene.add(group);
      islets.push(group);
      const reach = Math.max(
        ...layers[0].flatMap((loop) => loop.map(([x, z]) => Math.hypot(x, z)))
      );
      rocks.push({ ...spot, radius: reach + 0.8, top: layers.length * 0.7 + 1.5 });
      lands.push({ ...spot, reach: 18, heightAt });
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
        lands.push({ x, z, reach: 6, heightAt: (dx, dz) => 0.9 - Math.hypot(dx, dz) / size });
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
  await breathe();
  {
    // More aspens and flowers by the lake, below where hills make way for the camera.
    const most = quality === 'low' ? 320 : 700;
    const wide = waters.shore.widest + 25;
    for (let attempt = 0, count = 0; attempt < most * 30 && count < most; attempt += 1) {
      const [x, z] = [waters.x, waters.z].map((from) => from + (chance() * 2 - 1) * wide);
      const inland = -leftOf(waters, x, z);
      if (inland < 3 || inland > 30) continue;
      const y = waters.shore.heightAt(x, z);
      if (y < 0.95 || y > 2.6) continue;
      if (inGrove(x, z)) aspens.push(rootAt(x, y - 0.1, z, 1.5));
      else if (chance() < 0.5) flowers.push(rootAt(x, y, z, 1.7));
      else continue;
      count += 1;
    }
  }
  const growth = createGrowth(THREE, {
    wind,
    leaves: sway(material(PAINTS.leaf, 'aspen'), wind),
    stems: material('#d9d5c6', 'stem'),
    petals: material('#ffffff', 'petal'),
    aspens,
    flowers,
    time: sky.uniforms.time,
    fog: scene.fog,
    quality,
  });
  scene.add(growth.group);
  const fireworks = createFireworks(THREE, middle, world + 30);
  scene.add(fireworks.points);
  {
    const fonts = getComputedStyle(container);
    const read = (name: string) => fonts.getPropertyValue(name).trim() || 'sans-serif';
    const signs = {
      THREE,
      wood: paint('wood'),
      bark: paint('bark'),
      board: (map: any) => {
        const made = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
        cover(made);
        return made;
      },
      fonts: {
        display: read('--loidolt-font-display'),
        body: read('--loidolt-font-utility'),
      },
    };
    islands.forEach((island, index) => {
      const news = newsOf(island);
      if (news.length) yards[index].dock.add(buildSign(signs, news, Boolean(island.isNew)));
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
      return { made, floats: createFloat(BUOY) };
    })
  );

  await breathe();
  const size = (waters.shore.widest + 16) * 2;
  const shores = await shoreMapInSteps(
    breathe,
    (x, z) =>
      leftOf(waters, x, z) < 0.3 ||
      lands.some((land) => {
        const [dx, dz] = [x - land.x, z - land.z];
        return (
          Math.abs(dx) < land.reach && Math.abs(dz) < land.reach && land.heightAt(dx, dz) > -0.1
        );
      }),
    waters,
    size,
    // Fine enough for the surf to follow the shore, however big the sea is.
    Math.min(quality === 'low' ? 448 : 704, Math.max(256, Math.ceil(size / 0.7)))
  );
  await breathe();
  const sea = createSea(THREE, {
    sky,
    wind,
    shores,
    middle: waters,
    lake: waters,
    size,
    quality,
    calm,
  });
  scene.add(sea.water);
  await breathe();
  const fall = createFall(THREE, quality);
  scene.add(fall.rain, fall.snow);

  const smoking = mouths.map((mouth) => mouth.getWorldPosition(new THREE.Vector3()));
  const smoke = createSmoke(THREE, wind, sky.uniforms.time, scene.fog, smoking);
  if (smoking.length > 0) scene.add(smoke.smoke);
  const mist = createMist(THREE, wind, quality);
  mist.mist.visible = !calm;
  scene.add(mist.mist);
  const streaks = createStreaks(THREE, wind, quality, calm);
  scene.add(streaks.streaks);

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
  const { boat, trim, show } = buildSailboat(kit, sailcloth);
  const streamer = buildStreamer(kit, streaming, MASTHEAD.x, MASTHEAD.y);
  boat.add(streamer);
  lamps.headlamp(boat, BOW_LAMP.x, BOW_LAMP.y);
  const cessna = buildCessna(kit);
  const { plane } = cessna;
  for (const side of [-1, 1]) {
    const { x, y, z, slope } = CESSNA.lights;
    lamps.landing(plane, x, y, z * side, slope);
  }
  /** What the plane's landing lights shine at, for as long as someone flies it. */
  const beaming = { x: 0, y: 0, z: 0, heading: 0, slope: 0, power: 0 };
  let rudders = 1;
  const crafts: Record<WorldVehicle, any> = { boat, plane };
  const keels = { plane: { hull: FLOATS, floats: createFloat(FLOATS) } };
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
  // Their shadows are laid on the water, not cast: the real ones are only worked out when the sun
  // has moved or an island has changed.
  const boatShade = createShade(THREE, sky, boat);
  const planeShade = createShade(THREE, sky, plane);
  scene.add(boatShade.mesh, planeShade.mesh);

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
    const local = driving() || visiting !== null;
    // As far as the view goes, in steps, so that moving closer doesn't draw them all the time.
    const wide = driving() ? now.distance * 2.8 : visiting ? now.distance * 1.1 : world + 6;
    const reach = local
      ? Math.min(60, Math.max(4, 1.3 ** Math.ceil(Math.log(wide) / Math.log(1.3))))
      : wide;
    const x = local ? now.x : middle.x;
    const z = local ? now.z : middle.z;
    const moved = Math.hypot(x - shaded.x, z - shaded.z) > reach * 0.12;
    if (!shadows && !moved && reach === shaded.reach) return;
    shadows = false;
    // By whole texels as the light sees them, or the edges would crawl along.
    const texel = (reach * 2) / sun.shadow.mapSize.x;
    const { direction } = sky.now;
    const right = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
    const up = direction.clone().cross(right);
    const at = new THREE.Vector3(x, 0, z);
    const whole = (axis: any) => {
      const along = at.dot(axis);
      at.addScaledVector(axis, Math.round(along / texel) * texel - along);
    };
    whole(right);
    whole(up);
    Object.assign(shaded, { x, z, reach });
    // Finer the closer it is, so that the small things in a room keep their shadows.
    sun.shadow.normalBias = Math.min(0.12, reach * 0.006);
    sun.target.position.copy(at);
    sun.position.copy(direction).multiplyScalar(180).add(at);
    sun.target.updateMatrixWorld();
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
    sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  }

  // ---------- At the helm ----------
  const spot = new THREE.Vector3();
  const pilots: Record<WorldVehicle, Pilot> = {
    boat: createPilot(
      'boat',
      harbours,
      waters,
      [
        ...rocks,
        ...markers.map(({ made }) => ({
          x: made.position.x,
          z: made.position.z,
          radius: 1.05,
          soft: true,
        })),
      ],
      { water: sea.swellAt }
    ),
    plane: createPilot('plane', harbours, waters, rocks, { air: wind.airAt }),
  };
  const first = islands[0]?.id;
  if (first) pilots.plane.moor(first);
  let vehicle: WorldVehicle | null = null;
  /** The boat goes about by itself until someone has steered it. */
  let adrift = true;
  let helm: Helm = { turn: 0, push: 0 };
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
    for (const { made } of markers) {
      const speed = wind.now.speed + wind.gustAt(made.position.x, made.position.z);
      const lean = (speed / (speed + 25)) * 0.3;
      made.rotation.x += z * lean;
      made.rotation.z -= x * lean;
    }
  }

  function voyage(seconds: number) {
    if (vehicle && driving()) {
      const pilot = pilots[vehicle];
      const docked = pilot.step(
        seconds,
        helm,
        calm && vehicle === 'plane' ? undefined : wind.airAt(pilot.craft.x, pilot.craft.z)
      );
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
    pilots.boat.ride?.(seconds, calm, wind.airAt(sailing.x, sailing.z));
    boat.position.set(sailing.x, (sailing.heave ?? 0) - BOAT.sunk, sailing.z);
    boat.rotation.set(sailing.roll ?? 0, -sailing.heading, sailing.pitch ?? 0, 'YXZ');
    disturb(sea, BOAT, sailing, { slam: sailing.slam ?? 0 }, seconds);
    sea.uniforms.hulls.value[0].set(
      sailing.x,
      sailing.z,
      Math.cos(sailing.heading),
      Math.sin(sailing.heading)
    );

    float(plane, flying, keels.plane, seconds);
    // The waves carry it as long as it is on them, and less the faster it skims over them.
    const aloft = Math.min(1, flying.y / 1.5);
    const riding = (1 - aloft) / (1 + (flying.speed / 5) ** 2);
    const { x: tilt, z: rock } = plane.rotation;
    const { sunk } = keels.plane.hull;
    plane.position.y = flying.y - sunk + (plane.position.y + sunk) * (1 - aloft);
    plane.rotation.set(
      (flying.roll ?? 0) + tilt * riding,
      -flying.heading,
      (flying.pitch ?? 0) - CESSNA.rigging * Math.min(1, flying.y / LEVELLING) + rock * riding,
      'YZX'
    );
    const afloat = flying.y < 0.3;
    if (afloat) {
      const slam = Math.max(keels.plane.floats.slam, (flying.slam ?? 0) * 2.5);
      // Its propeller turns in the air, so it leaves the water alone.
      disturb(sea, keels.plane.hull, { ...flying, throttle: undefined }, { slam }, seconds);
    }
    sea.uniforms.hulls.value[1].set(
      afloat ? flying.x : 1e6,
      flying.z,
      Math.cos(flying.heading),
      Math.sin(flying.heading)
    );
    rudders += ((afloat && Math.abs(flying.speed) < TAXI ? 1 : 0) - rudders) * smooth(2.5, seconds);
    cessna.pose(flying.surfaces ?? {}, rudders);
    if (vehicle === 'plane') cessna.spin(seconds * (9 + (flying.throttle ?? 0) * 32));
    boatShade.lay(boat.position.y + 0.14);
    show(sailing);
    if (sailing.rig && trim(sailing.rig, calm ? 0 : clock, sailing.lean)) boatShade.stir();
    planeShade.lay(groundAt(grounds, flying.x, flying.z) || sea.swellAt(flying.x, flying.z));

    if (location && !held) {
      const present = Date.now();
      // Time only runs forward: from another time of day, on to when it is this late again.
      const days = Math.max(0, Math.ceil((moment - present - 60_000) / DAY));
      wanted = Math.max(moment, present + days * DAY);
      if (days > 0 && wanted - moment < 1000) moment = wanted = present;
    } else if (!location && vehicle && driving()) {
      const passed = Math.abs(pilots[vehicle].craft.speed) * seconds * TIME_PER_UNIT;
      moment += passed;
      wanted += passed;
    }
    if (wanted > moment) {
      moment = calm
        ? wanted
        : Math.min(wanted, moment + Math.max(720_000, (wanted - moment) * 1.6) * seconds);
    }
    age(seconds);
    celebrate();
    if (turning && forecast) {
      turning = false;
      for (const key of Object.keys(weather) as Array<keyof Weather>) {
        const left = forecast[key] - weather[key];
        const there = calm || Math.abs(left) < 0.004;
        weather[key] = there ? forecast[key] : weather[key] + left * smooth(1.1, seconds);
        turning ||= !there;
      }
      light();
    } else if (Math.abs(moment - lit) > 40_000) light();

    const destination = vehicle && driving() ? pilots[vehicle].destination : null;
    buoy.visible = destination !== null;
    if (destination) {
      buoy.position.set(
        destination.x,
        groundAt(grounds, destination.x, destination.z) +
          sea.heightAt(destination.x, destination.z) +
          0.1,
        destination.z
      );
      buoy.scale.setScalar(calm ? 1 : 1 + Math.sin(clock * 4) * 0.12);
    }
    if (vehicle && driving()) follow(pilots[vehicle].craft, seconds);
  }

  /** Lays something on the water. It has weight, so it follows the waves in its own time. */
  function float(
    group: any,
    craft: Craft,
    { hull, floats }: (typeof keels)['plane'],
    seconds: number
  ) {
    floats.step(calm ? 0 : seconds, craft, sea.heightAt);
    group.position.set(craft.x, floats.y - hull.sunk, craft.z);
    group.rotation.set(-floats.roll, -craft.heading, floats.pitch, 'YXZ');
  }

  /** Looking around from the helm, which eases back once someone is under way again. */
  const glance = { theta: 0, phi: 0, since: 9 };

  /** Half of what the camera shows around the boat, in units: its mast and wake, and its boom. */
  const ROOM = { tall: 4.4, wide: 3.6 };
  /** How far back the whole boat fits in what the controls leave free of the picture. */
  function roomFor() {
    const tall = Math.max(120, height - margins.top - margins.bottom) / height;
    const wide = Math.max(120, width - margins.left - margins.right) / height;
    return Math.min(34, Math.max(17, ROOM.tall / (HALF * tall), ROOM.wide / (HALF * wide)));
  }

  /** The side on which the camera keeps out of the way of an island behind the boat. */
  let beside = 1;
  /** How much of an island lies right behind the boat, 0 to 1, and to which side the way is free. */
  function astern(x: number, z: number, course: number) {
    let most = 0;
    for (const each of harbours) {
      const [offX, offZ] = [x - each.x, z - each.z];
      const away = Math.hypot(offX, offZ) || 1;
      const close = 1 - THREE.MathUtils.smoothstep(away - each.radius, 5, 24);
      const straight = (Math.cos(course) * offX + Math.sin(course) * offZ) / away;
      const much = close * THREE.MathUtils.smoothstep(straight, 0, 0.8);
      if (much <= most) continue;
      most = much;
      // Once it has begun it stays on that side.
      if (much < 0.05) beside = Math.sign(Math.cos(course) * offZ - Math.sin(course) * offX) || 1;
    }
    return most;
  }

  /** Keeps the camera behind whatever is being steered. */
  function follow({ x, y, z, heading, speed, pitch = 0, drift = 0 }: Craft, seconds: number) {
    const air = vehicle === 'plane';
    // Halfway between where the boat points and where it is going, so that a slide shows.
    const course = heading + Math.atan2(drift, Math.max(4, Math.abs(speed))) * 0.5;
    const ahead = calm ? 0 : air ? 2.5 : 1;
    goal.x = x + Math.cos(heading) * ahead;
    goal.y = air ? y + 1.8 - Math.min(1, y * 0.07) : y * 0.9 + 2.4;
    goal.z = z + Math.sin(heading) * ahead;
    // A little further back at speed, which is most of what makes it feel fast.
    goal.distance =
      ((air ? 13.5 : roomFor()) + (calm ? 0 : Math.abs(speed) * (air ? 0.16 : 0.3))) / closeness;
    goal.field = air ? FLYING_VIEW : FIELD_OF_VIEW;
    glance.since += seconds;
    if (glance.since > 1.6 && Math.abs(speed) > 1) {
      glance.theta *= 1 - smooth(1.5, seconds);
      glance.phi *= 1 - smooth(1.5, seconds);
    }
    goal.phi = Math.min(
      1.5,
      Math.max(
        0.35,
        (calm ? 1.05 : air ? 1.36 + clamp(pitch, -0.3, 0.3) * 0.35 : 1.35) + glance.phi
      )
    );
    // A view that swings round with every turn is just what `calm` is there to spare people.
    goal.theta = (calm ? START.theta : -course - Math.PI / 2) + glance.theta;
    if (!calm) {
      if (!air) {
        // Leaving an island it looks along the shore, past the roofs instead of over them.
        const much = astern(x, z, heading);
        goal.theta += beside * much * 1.05;
        goal.phi -= much * 0.1;
      }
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
      const land = groundAt(grounds, x + (spot.x - x) * along, z + (spot.z - z) * along);
      return land > 0 && land + 2 > y + (spot.y - y) * along;
    });
  }

  // ---------- Camera ----------
  const START = { theta: 0.12, phi: 1.34 };
  /** Which way it all begins. The same until the page is loaded again, for whoever goes back to it. */
  const turn = Math.random();
  const goal: View & { field: number } = {
    ...{ x: 0, y: 0, z: 0, ...START, distance: 60 },
    field: FIELD_OF_VIEW,
  };
  const now = { ...goal };
  /** How closely the camera keeps to the plane, 0 to 1, and how far it leans with it. */
  let [tied, banked] = [0, 0];
  let margins: Margins = { left: 0, right: 0, top: 0, bottom: 0, taken: [] };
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
    const wide = (HALF * 0.9 * Math.max(120, width - margins.left - margins.right)) / height;
    const back = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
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
    const [across, along] = [fit(right, wide), fit(up, tall)];
    const depth = Math.max(across.depth, along.depth);
    const middle = points.reduce((sum, point) => sum + point.dot(back), 0) / points.length;
    const centre = new THREE.Vector3()
      .addScaledVector(right, across.at)
      .addScaledVector(up, along.at)
      .addScaledVector(back, middle);
    return { x: centre.x, y: centre.y, z: centre.z, theta, phi, distance: depth - middle };
  }

  /** The view that shows the whole of something, from the side it is best seen from. */
  /** All islands, with the sky they stand against. */
  function farView(): View {
    const points = homes.flatMap(({ reach, group, top }) => [
      ...reach,
      group.position.clone().setY(top + 11),
    ]);
    // From higher up in a tall picture, where the lake would be a narrow strip.
    const phi = START.phi - 0.42 * clamp((1.2 - width / height) / 0.7, 0, 1);
    return frameAll(points, { theta: widestTheta(), phi });
  }
  /** With more islands than fit at a size that says something: home, with another one behind it. */
  function openingOf(): View {
    const wide = (HALF * Math.max(120, width - margins.left)) / height;
    // Not so close that moving the view a little would already count as going there.
    const distance = viewOf(homes[0].island.id).distance * 1.2;
    return { ...openingView(harbours, { wide, distance, turn }), y: homes[0].top * 0.5 };
  }
  function viewOf(path: string | null): View {
    const home = homes.find(({ island }) => island.id === path?.split('/')[0]);
    if (!home) return homes.length > 3 ? openingOf() : farView();
    const slot = slotAt(path);
    if (!slot) return frameAll(home.reach, { theta: START.theta, phi: 1.02 });
    const { group, room, radius, height: top } = slot.built;
    group.updateWorldMatrix(true, true);
    const theta = group.rotation.y;
    const stand = slot.stands.find((each) => each.path === path);
    if (stand) {
      const middle = stand.group.getWorldPosition(new THREE.Vector3());
      const size = ITEM_SIZE * stand.group.scale.x;
      const half = size * 1.15;
      return frameAll(
        [-1, 1].flatMap((x) =>
          [-0.75, 1.4].map((y) => {
            const point = new THREE.Vector3(x * half, y * size, 0);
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

  /** Whether one island stands in front of another in a view of all of them. */
  function crowded({ x, y, z, theta, phi, distance }: View) {
    const back = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    const right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
    const eye = new THREE.Vector3(x, y, z).addScaledVector(back, distance);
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
      const framed = frameAll(points, { theta, phi: START.phi });
      const cost = framed.distance * (crowded(framed) ? 4 : 1);
      if (cost < nearest) [best, nearest] = [theta, cost];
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
    Object.assign(goal, view, { theta: nearestTurn(view.theta), field: FIELD_OF_VIEW });
    if (calm) Object.assign(now, goal);
  }

  /** After someone has moved the view: keeps it over the sea, and finds out where they are. */
  function roam(towards: { x: number; z: number } = goal) {
    dirty = true;
    roaming = true;
    const out = Math.hypot(goal.x - waters.x, goal.z - waters.z) / Math.max(world, waters.radius);
    if (out > 1) {
      goal.x = waters.x + (goal.x - waters.x) / out;
      goal.z = waters.z + (goal.z - waters.z) / out;
    }
    const before = here();
    const { distance } = goal;
    const next = whereIs({ x: towards.x, z: towards.z, distance }, before, map());
    if (next === before) return;
    settleIn(next);
    const view = viewOf(next);
    if (next && parentOf(next) === before) {
      // From here on it is about all of this, best seen from the front.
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
  /**
   * As near as there is something to see. That is until the next thing in there fills the picture,
   * and sooner the farther it is from where someone comes closer.
   */
  function closestView(towards: { x: number; z: number }) {
    const at = here();
    const own = viewOf(at).distance;
    const inside = map().filter(({ path }) => parentOf(path) === at);
    if (inside.length === 0) return own * 0.7;
    if (!at) return Math.min(...inside.map(({ view }) => view.distance)) * 0.6;
    const each = inside.map(({ view, radius }) => {
      const beside = Math.hypot(view.x - towards.x, view.z - towards.z) - radius;
      return view.distance * 0.9 + Math.max(0, beside) * 2;
    });
    return Math.min(own * 0.8, ...each);
  }
  function zoomBy(factor: number, at?: { x: number; y: number }) {
    if (driving()) {
      closeness = Math.min(2.4, Math.max(0.6, closeness * factor));
      return;
    }
    const all = farView();
    const before = goal.distance;
    const towards = at ? pointAt(at) : ahead();
    const least = Math.min(before, closestView(towards));
    goal.distance = Math.min(all.distance * 1.15, Math.max(least, before / factor));
    const left = goal.distance / before;
    if (factor < 1) {
      // Out at sea, going back leads to the view with everything in sight.
      if (!visiting) {
        const rest = all.distance - before;
        const part = goal.distance < all.distance ? (goal.distance - before) / rest : 1;
        goal.theta += (nearestTurn(all.theta) - goal.theta) * part;
        goal.phi += (all.phi - goal.phi) * part;
        goal.x += (all.x - goal.x) * part;
        goal.y += (all.y - goal.y) * part;
        goal.z += (all.z - goal.z) * part;
      }
      return roam();
    }
    goal.x = towards.x + (goal.x - towards.x) * left;
    goal.y = towards.y + (goal.y - towards.y) * left;
    goal.z = towards.z + (goal.z - towards.z) * left;
    roam(towards);
  }
  /** What someone comes closer to without pointing at it: from the sea, the nearest island. */
  function ahead(): { x: number; y: number; z: number } {
    if (visiting || homes.length === 0) return goal;
    const off = ({ group }: Home) =>
      Math.hypot(group.position.x - goal.x, group.position.z - goal.z);
    const [{ group }] = [...homes].sort((a, b) => off(a) - off(b));
    return group.position;
  }
  /** What lies at a point of the picture: land, or else the sea. */
  function pointAt({ x, y }: { x: number; y: number }): { x: number; y: number; z: number } {
    caster.setFromCamera(new THREE.Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), camera);
    const [hit] = caster.intersectObjects(
      homes.map(({ group }) => group),
      true
    );
    if (hit) return hit.point;
    const { origin, direction } = caster.ray;
    if (direction.y > -0.02) return goal;
    return caster.ray.at(-origin.y / direction.y, new THREE.Vector3());
  }
  /** The model of what is being visited, once it is there. */
  const lookedAt = () => slotAt(here())?.stands.find(({ path }) => path === here())?.furnished;
  /** Whether people turn that model instead of the view, and whether someone has done so. */
  let inspecting = false;
  let taken = false;
  function turnBy(radians: number, tilt = 0) {
    const model = inspecting && lookedAt();
    if (model) {
      // The near side follows the hand.
      model.rotation.y -= radians * 1.6;
      goal.phi = Math.min(1.45, Math.max(0.3, goal.phi + tilt));
      taken = shadows = dirty = true;
      return;
    }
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
      for (const { item, group } of each.stands) {
        const made = item.part && !item.model && home ? showPart(home.parts, item.part) : null;
        if (made) {
          const { min, max } = made.geometry.boundingBox;
          made.scale.setScalar(ITEM_SIZE / Math.max(max.x - min.x, max.y - min.y));
          made.rotation.y = 0.6;
          group.add(made);
        } else showItem(home?.kit ?? kit, item, group);
      }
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
        const { scene: loaded } = await new GLTFLoader().loadAsync(stand.item.model!);
        const model = mergeParts(THREE, loaded);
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
            // Pure white would burn out in the sun, and lose its shape with it.
            const { r = 0, g = 0, b = 0 } = surface.map ? {} : (surface.color ?? {});
            const glare = Math.max(r, g, b) / 0.5;
            // Bare CAD shapes take the accent, as in ModelViewer.
            surface.envMap = mirror();
            mirrors.push(surface);
            const bare =
              !surface.name && !surface.map && surface.color?.getHexString() === 'ffffff';
            if (glare > 1) surface.color.multiplyScalar(1 / glare);
            return bare ? paint('accent', true) : surface;
          });
          if (part.material.length === 1) part.material = part.material[0];
        });
        sky.dressAll(model);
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
    // The middle button opens tabs and scrolls, but never here.
    if (event.button === 1) return;
    cancelAnimationFrame(hovering);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // Two fingers are never a press.
    drag = {
      moved: pointers.size > 1,
      turning: event.button === 2 || event.shiftKey || event.ctrlKey,
    };
    canvas.setPointerCapture(event.pointerId);
  }
  let hovering = 0;
  function onpointermove(event: PointerEvent) {
    const from = pointers.get(event.pointerId);
    if (!from || !drag) {
      if (event.pointerType !== 'mouse') return;
      // A mouse can move many times within a frame, and looking through everything takes a while.
      cancelAnimationFrame(hovering);
      hovering = requestAnimationFrame(() => {
        const hit = under(event);
        const active = hit && !hit.ground && (hit.vehicle || hit.path !== here());
        canvas.style.cursor = active || driving() ? 'pointer' : 'grab';
        options.onhover(active ? hit.path : null);
      });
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
    } else if (drag.turning || (inspecting && lookedAt())) {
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
        if (spot && leftOf(waters, spot.x, spot.z) > 4) head(spot);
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
  const onleave = () => {
    cancelAnimationFrame(hovering);
    options.onhover(null);
  };
  /** So little height, as when everything is enlarged, that the page itself has to scroll. */
  const scrolls = window.matchMedia?.('(max-height: 18rem)');
  function onwheel(event: WheelEvent) {
    if (scrolls?.matches && !event.ctrlKey) return;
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
  /** Asking for it each frame would lay out the page each frame, so it is told of changes. */
  const labelSizes = new WeakMap<Element, [number, number]>();
  const measured = new ResizeObserver((changes) => {
    for (const { target } of changes) {
      const { offsetWidth, offsetHeight } = target as HTMLElement;
      labelSizes.set(target, [offsetWidth, offsetHeight]);
    }
    dirty = true;
  });
  function sizeOf(element: HTMLElement) {
    let size = labelSizes.get(element);
    if (!size) {
      size = [element.offsetWidth, element.offsetHeight];
      labelSizes.set(element, size);
      measured.observe(element, { box: 'border-box' });
    }
    return size;
  }
  /** Where each name was last, so that it glides to its next place instead of jumping there. */
  interface Placed {
    left: number;
    top: number;
    /** From where it belongs to where it is. */
    aside: [number, number];
    step: number[];
    edge?: 'left' | 'right';
    stands: Stands;
    /** For how many seconds it has stood like that, and has been shown or hidden. */
    since: number;
    held: number;
    shown: boolean;
  }
  /** At an edge, at the top because of the haze, or by what it names. */
  type Stands = 'left' | 'right' | 'ahead' | 'there';
  const placings = new WeakMap<Element, Placed>();
  /** It waits until the others have made room. */
  const FADE = { duration: 260, delay: 160, fill: 'backwards', easing: 'ease-out' } as const;
  const columns: Record<'left' | 'right', HTMLElement[]> = { left: [], right: [] };
  function letter(seconds = 0) {
    const glide = calm ? 1 : smooth(9, seconds);
    // Out there, haze hides islands. Their names then show the way, instead of floating over the sea.
    const seen = driving() ? scene.fog.near + (scene.fog.far - scene.fog.near) * 0.85 : Infinity;
    const placed: Box[] = [...margins.taken];
    if (vehicle) {
      // Nothing is in the way of what someone steers.
      const { x, y, z } = pilots[vehicle].craft;
      spot.set(x, y + 0.6, z);
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const size = height / (2 * half * spot.distanceTo(camera.position));
      spot.project(camera);
      const [left, top] = [((spot.x + 1) / 2) * width, ((1 - spot.y) / 2) * height];
      const above = vehicle === 'boat' ? size * 2.6 : size;
      placed.push([left - size * 1.5, top - above, left + size * 1.5, top + size]);
    }
    const entries = [...(labels()?.querySelectorAll<HTMLElement>('[data-label]') ?? [])].flatMap(
      (element) => {
        const path = element.dataset.label!;
        const home = homes.find(({ island }) => island.id === path.split('/')[0]);
        const slot = slotAt(path);
        const stand = slot?.stands.find((each) => each.path === path);
        if (stand)
          stand.group.getWorldPosition(spot).setY(spot.y + ITEM_SIZE * stand.group.scale.x * 1.15);
        else if (slot) slot.built.group.getWorldPosition(spot).setY(spot.y + slot.built.height);
        else if (home) spot.copy(home.group.position).setY(home.top + 3);
        else return [];
        const away = spot.distanceTo(camera.position);
        const focused = element === document.activeElement;
        const last = placings.get(element);
        facing.copy(spot).applyMatrix4(camera.matrixWorldInverse);
        const bearing = Math.atan2(facing.x, -facing.z);
        const behind = facing.z > 0;
        spot.project(camera);
        const [x, y] = [((spot.x + 1) / 2) * width, ((1 - spot.y) / 2) * height];
        // One that has been at the edge has to be well in view to leave it.
        const inset = last?.edge || last?.shown === false ? 28 : 0;
        let off =
          behind ||
          x < inset ||
          x > width - inset ||
          y < margins.top + inset ||
          y > height - margins.bottom - inset;
        let hazy = away > seen;
        // Shown at the edge when it is out of view: the focus, and the way to other islands.
        const kept = focused || element.dataset.keep !== undefined;
        let stands: Stands = off ? edgeOf(bearing, last?.edge) : hazy ? 'ahead' : 'there';
        if (last?.shown && stands !== last.stands && !calm && kept) {
          // In a turn, the reason to stand elsewhere is often gone again in a moment.
          if (last.since < 0.7 && (last.edge || !behind)) {
            stands = last.stands;
            off = last.edge !== undefined;
            hazy = stands === 'ahead';
            dirty = true;
          }
        }
        return {
          element,
          focused,
          last,
          stands,
          pinned: off && kept,
          // One that made room for another goes on doing so when they are about as far away.
          rank: focused ? 0 : away * (last?.step.some(Boolean) ? 1.15 : 1),
          hazy,
          bearing,
          off,
          x,
          y,
        };
      }
    );
    // At the edges first. They stand in a column there, which the others keep clear of.
    const spots = new Map<HTMLElement, { left: number; top: number }>();
    const edges = new Map<HTMLElement, 'left' | 'right'>();
    for (const { element, pinned, stands } of entries) {
      if (pinned && (stands === 'left' || stands === 'right')) edges.set(element, stands);
    }
    /** Those that change places with another one in their column. */
    const passing = new Set<HTMLElement>();
    for (const side of ['left', 'right'] as const) {
      const names = entries
        .filter(({ element }) => edges.get(element) === side)
        .map(({ element, bearing }) => {
          const [w, h] = sizeOf(element);
          return { name: element, bearing, width: w, height: h };
        });
      const ordered = inOrder(names, columns[side]);
      const before = columns[side].filter((name) => edges.get(name) === side);
      columns[side] = ordered.map(({ name }) => name);
      const stayed = columns[side].filter((name) => before.includes(name));
      stayed.forEach((name, at) => name !== before[at] && passing.add(name));
      const area = { width, top: margins.top, bottom: height - margins.bottom };
      const stacked = stackNames(ordered, side, { ...area, taken: margins.taken });
      for (const { name, width: w, height: h } of ordered) {
        const at = stacked.get(name);
        if (!at) continue;
        spots.set(name, at);
        placed.push([at.left, at.top, at.left + w, at.top + h]);
      }
    }
    // Near ones first: a label that would cover another one steps back until there is room.
    entries.sort((a, b) => a.rank - b.rank);
    for (const { element, focused, pinned, stands, x, y, hazy, off, last } of entries) {
      const [w, h] = sizeOf(element);
      const edge = 8;
      const bottom = height - margins.bottom;
      let [left, top] = [x - w / 2, y - h];
      let step: number[] | undefined = [0, 0];
      let fits = (_step: number[], _room?: number) => true;
      const place = spots.get(element);
      if (place) {
        ({ left, top } = place);
      } else if (pinned) {
        // No room is left at the edge. Whoever moves through the names by keyboard still sees it.
        [left, top] = [(width - w) / 2, margins.top + edge];
        if (!focused) step = undefined;
      } else {
        if (hazy && !off) {
          left = Math.min(width - w - edge, Math.max(edge, left));
          top = margins.top + edge;
          for (const box of margins.taken) {
            const beside = left > box[2] || left + w < box[0];
            if (!beside && top < box[3] && top + h > box[1]) top = box[3] + edge;
          }
        } else if (!off) {
          left = Math.min(width - w - edge, Math.max(edge, left));
          top = Math.min(bottom - h - edge, Math.max(margins.top + edge, top));
        }
        fits = ([dx, dy]: number[], room = 4) =>
          left + dx >= edge &&
          left + dx + w <= width - edge &&
          top + dy >= margins.top &&
          top + dy + h <= bottom &&
          !placed.some(
            (other) =>
              left + dx < other[2] + room &&
              left + dx + w > other[0] - room &&
              top + dy < other[3] + room &&
              top + dy + h > other[1] - room
          );
        // Another name in its place: a little to the side or up is still near enough. It stays
        // where it went until there is plenty of room again.
        const moved = last?.shown && !last.edge && last.step.some(Boolean) ? last.step : null;
        const beside = [
          [0, 0],
          [0, -h - 5],
          [w * 0.55, 0],
          [-w * 0.55, 0],
          [0, h + 5],
          [0, -2 * h - 10],
          [0, 2 * h + 10],
        ];
        if (!moved || !fits([0, 0], 18)) {
          step = moved && fits(moved) ? moved : beside.find((each) => fits(each));
        }
        if (!step && (focused || (element.dataset.keep !== undefined && !off))) {
          // An island can always be found.
          const free: number[][] = [];
          for (let down = margins.top + edge; down + h < bottom; down += 12) {
            for (const right of [edge, left, (width - w) / 2, width - w - edge]) {
              free.push([right - left, down - top]);
            }
          }
          free.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
          step = free.find((each) => fits(each));
        }
      }
      const side = edges.get(element);
      let tucked = !focused && ((off && !pinned) || !step);
      if (last && !last.shown && !tucked && !focused && !calm && last.held < 0.4) {
        // Hidden a moment ago. Coming back at once would be a flicker.
        tucked = dirty = true;
      }
      const [dx, dy] = step ?? [0, 0];
      // Glides there. Where that would be a long way, or across another name, it fades in instead.
      let aside: [number, number] = [dx, dy];
      let fades = !tucked && last !== undefined;
      if (last?.shown && !tucked && last.stands === stands) {
        // In view, it goes along with what it names. At the edge, it only goes to its place.
        const from = side ? [last.left - left, last.top - top] : last.aside;
        const on = [from[0] + (dx - from[0]) * glide, from[1] + (dy - from[1]) * glide];
        const far = Math.hypot(from[0] - dx, from[1] - dy) > 130;
        fades = far || passing.has(element) || !fits(on, 0);
        if (!fades && Math.hypot(on[0] - dx, on[1] - dy) >= 0.5) {
          aside = [on[0], on[1]];
          dirty = true;
        }
      }
      if (fades && !calm) element.animate({ opacity: [0, 1] }, FADE);
      if (!tucked) placed.push([left + dx, top + dy, left + dx + w, top + dy + h]);
      [left, top] = [left + aside[0], top + aside[1]];
      const same = last?.stands === stands;
      placings.set(element, {
        ...{ left, top, aside, step: [dx, dy], edge: side, stands, shown: !tucked },
        since: same ? last.since + seconds : 0,
        held: last?.shown === !tucked ? last.held + seconds : 0,
      });
      element.toggleAttribute('data-tucked', tucked);
      if (hazy && !off) element.dataset.edge = 'ahead';
      else if (side) element.dataset.edge = side;
      else delete element.dataset.edge;
      // A line to what it names, for a name that had to move aside.
      const [toX, toY] = [x - (left + w / 2), y - (top + h / 2)];
      const inside = Math.min(w / 2 / Math.abs(toX || 1e-6), h / 2 / Math.abs(toY || 1e-6));
      const line = off || hazy ? 0 : Math.hypot(toX, toY) * (1 - inside);
      element.toggleAttribute('data-aside', line > 4);
      element.style.setProperty('--line', `${Math.max(0, line).toFixed(1)}px`);
      element.style.setProperty('--line-x', `${(toX * inside + w / 2).toFixed(1)}px`);
      element.style.setProperty('--line-y', `${(toY * inside + h / 2).toFixed(1)}px`);
      element.style.setProperty('--line-turn', `${Math.atan2(toY, toX).toFixed(3)}rad`);
      element.style.translate = `${Math.round(left)}px ${Math.round(top)}px`;
    }
  }
  const facing = new THREE.Vector3();

  /** Seconds until the lightning is over. */
  let bolt = 3;
  /** Everything that moves by itself, or goes along with the camera. */
  function surround(seconds: number) {
    const { x, z } = camera.position;
    sky.dome.position.copy(camera.position);
    shore.look(camera.position, driving(), calm ? 1 : smooth(3, seconds));
    sky.uniforms.time.value = clock;
    sea.look(camera.position, { x: now.x - x, z: now.z - z });
    // As much fog as there is at this hour, but never between the view and what it is of.
    const clear = now.distance * (0.95 - weather.fog * 0.45);
    // From the air there is further to see, and further to find the way back.
    const lookout = vehicle === 'plane' && driving() ? 140 + pilots.plane.craft.y * 6 : 0;
    scene.fog.near = sky.uniforms.clear.value = clear;
    scene.fog.far = sky.uniforms.sight.value =
      clear + sky.now.sight * openness + now.distance * weather.fog + lookout * (1 - weather.fog);
    if (!calm) {
      // Up there it blows evenly, without the gusts.
      sky.uniforms.blown.value.x += wind.now.x * wind.now.speed * seconds * 0.0025;
      sky.uniforms.blown.value.y += wind.now.z * wind.now.speed * seconds * 0.0025;
      const tall = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
      fall.step(weather, wind.airAt(camera.position.x, camera.position.z), glimmer, seconds, tall);
      // Slow, soft and rare: flashing light is a danger to some people.
      if (weather.thunder > 0.5) {
        bolt -= seconds;
        if (bolt < 0) bolt = 7 + Math.random() * 11;
      } else bolt = 3;
      const flash = bolt > 0 && bolt < 0.9 ? Math.sin((bolt / 0.9) * Math.PI) ** 2 : 0;
      sky.uniforms.flash.value = flash * 0.7;
      air.intensity = sky.now.fill * 1.5 * (1 + flash * 0.5);
      for (const each of markers) {
        const { made, floats } = each;
        floats.step(seconds, { x: made.position.x, z: made.position.z, heading: 0 }, sea.heightAt);
        made.position.y = floats.y;
        made.rotation.set(-floats.roll, 0, floats.pitch);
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
    const pixels = renderer.domElement.height;
    growth.update(sky.now, pixels);
    party?.sparkle?.update(sky.now, scene.fog, pixels);
    if (!calm) {
      const dark = sky.now.lamps > 0.75 && weather.rain + weather.snow + weather.fog < 0.5;
      fireworks.step(seconds, festive && dark, camera, pixels);
    } else fireworks.points.visible = false;
    mist.update(sky.now, weather.fog, wind.now.speed, camera.position);
    const sailing = vehicle === 'boat' && driving();
    streaks.update(seconds, sailing, pilots.boat.craft, sky.now, scene.fog);
    if (vehicle === 'plane') {
      const { x, z, heading } = pilots.plane.craft;
      const { x: ahead, y, slope } = CESSNA.lights;
      const high = plane.position.y;
      Object.assign(beaming, {
        x: x + Math.cos(heading) * ahead,
        z: z + Math.sin(heading) * ahead,
        y: high + y,
        heading,
        slope: clamp(Math.tan(plane.rotation.z + slope), -0.8, 0.4),
        // Off again well above the water, where they reach nothing.
        power: clamp((LANDING - high) / 6, 0, 1),
      });
    }
    cessna.light(vehicle === 'plane', beaming.power, calm ? 0 : seconds);
    lamps.step(
      camera.position,
      calm ? 0 : seconds,
      pilots.boat.craft,
      vehicle === 'plane' ? beaming : null
    );
  }

  const pace = createPace(quality, (level) => {
    quality = level.quality;
    sharpen(level.sharpness);
    fall.setQuality(quality);
    soften();
    sky.setQuality(quality);
    sea.setQuality(quality);
    shore.setQuality(quality);
    mist.setQuality(quality);
    growth.setQuality(quality);
    streaks.setQuality(quality);
    const size = quality === 'high' ? 2048 : 1024;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.setScalar(size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      shadows = true;
    }
    dirty = true;
  });

  /** Draws what stands still on each island as one thing, and its closed buildings as another. */
  function unite() {
    /** By what they are made of, because that is one surface each. */
    const alike = (parts: any[]) => {
      const sorts = new Map<Finish | undefined, any[]>();
      for (const part of parts) {
        const { finish } = part.material.userData;
        sorts.set(finish, [...(sorts.get(finish) ?? []), part]);
      }
      return [...sorts].map(([finish, sort]) => ({
        sort,
        surface: material('white', undefined, true, false, finish),
      }));
    };
    const settleDown = (group: any, skip?: (object: any) => boolean) => {
      const still = stillParts(group, plain, skip);
      for (const casts of [true, false]) {
        for (const { sort, surface } of alike(
          still.filter(({ castShadow }) => castShadow === casts)
        )) {
          const made = bake(THREE, sort, group, surface);
          made.mesh.castShadow = casts;
          for (const part of sort) {
            part.removeFromParent();
            part.geometry.dispose();
          }
          group.add(made.mesh);
          baked.push(made);
        }
      }
    };
    for (const group of [...islets, ...markers.map(({ made }) => made)]) settleDown(group);
    for (const home of homes) {
      const { group, slots } = home;
      const buildings = new Set(slots.map(({ built }) => built.group));
      settleDown(group, (object) => buildings.has(object) || vanes.includes(object));
      const parts = slots.flatMap(({ built }) =>
        stillParts(built.group, plain, (object) => vanes.includes(object))
      );
      if (!parts.length) continue;
      const whole = new THREE.Group();
      for (const { sort, surface } of alike(parts)) {
        const made = bake(THREE, sort, group, surface);
        made.mesh.castShadow = true;
        // The buildings themselves are still there to be pointed at.
        made.mesh.raycast = () => {};
        whole.add(made.mesh);
        baked.push(made);
      }
      group.add(whole);
      home.closed = { whole, parts };
      for (const part of parts) part.visible = false;
    }
  }

  /** Opens the building someone is in, and lights the windows of what they point at. */
  function liven(seconds: number) {
    const inside = slotAt(here());
    for (const { slots, closed } of homes) {
      const whole = !slots.some((slot) => slot.open > 0 || (slot === inside && slot.built.room));
      if (closed && closed.whole.visible !== whole) {
        closed.whole.visible = whole;
        for (const part of closed.parts) part.visible = !whole;
        shadows = dirty = true;
      }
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
    if (stand) {
      stand.group.getWorldPosition(underfoot.position).y += 0.012;
      underfoot.scale.setScalar(stand.group.scale.x);
    }
    // Whatever someone looks at closely turns, to be seen from all sides.
    const turning = inside && lookedAt();
    if (turning && !calm && !taken) {
      turning.rotation.y += seconds * 0.5;
      shadows = true;
    }
  }

  let last = 0;
  let clock = 0;
  // Everything in its place, also for whoever wants nothing to move.
  for (const { step } of lively) step(0);
  /** The most frames to draw in a second while the view stands still. */
  let most = Infinity;
  /** Whether the view is being moved, or still on its way: that takes every frame to look smooth. */
  const moving = () =>
    drag !== null ||
    Math.hypot(goal.x - now.x, goal.y - now.y, goal.z - now.z) > now.distance * 0.003 ||
    Math.abs(goal.distance - now.distance) > now.distance * 0.003 ||
    Math.abs(goal.theta - now.theta) + Math.abs(goal.phi - now.phi) > 0.003;
  function frame(time: number) {
    // Screens are never quite on time, so a frame that comes a little early counts.
    if (time - last < 1000 / most - 4 && !moving()) return;
    const seconds = Math.min(0.05, (time - last) / 1000);
    // Without motion, frames come only when something changes, which tells nothing about speed.
    // Neither do frames that were left out.
    if (!calm && most === Infinity) pace.tick(time - last);
    last = time;
    if (calm && !dirty && !driving()) return;
    dirty = false;
    if (!calm) {
      clock += seconds;
      for (const { x, z, step } of lively) {
        if (Math.hypot(camera.position.x - x, camera.position.z - z) < NEAR) step(clock);
      }
    }
    wind.update(seconds, camera.position);
    const { rain } = weather;
    const { x: nearX, z: nearZ } = pilots[driving() ? vehicle! : 'boat'].craft;
    sea.update(seconds, { wind: wind.now, rain }, { x: nearX, z: nearZ });
    voyage(seconds);
    const step = smooth(driving() ? 3 : 2.6, seconds);
    // Flying, the camera is tied to the plane and only swings round after it. One that trails
    // behind on a rubber band makes the plane seem to weigh nothing.
    const flown = driving() && vehicle === 'plane' ? pilots.plane.craft : null;
    const jump = Math.hypot(goal.x - now.x, goal.z - now.z) > 12;
    tied = flown && !(jump && tied === 1) ? Math.min(1, tied + seconds / 1.5) : 0;
    const tight = smooth(3 + 11 * tied, seconds);
    const swing = smooth(3 + 1.5 * tied, seconds);
    for (const key of Object.keys(goal) as Array<keyof typeof goal>) {
      const share =
        !flown || key === 'distance' || key === 'field'
          ? step
          : key === 'theta' || key === 'phi'
            ? swing
            : tight;
      now[key] = calm ? goal[key] : now[key] + (goal[key] - now[key]) * share;
    }
    // The horizon leans a little with the wings.
    banked += ((calm ? 0 : (flown?.roll ?? 0) * 0.14) - banked) * swing;
    if (camera.fov !== now.field) {
      camera.fov = Math.abs(now.field - goal.field) < 0.01 ? (now.field = goal.field) : now.field;
      camera.updateProjectionMatrix();
    }
    camera.position
      .setFromSphericalCoords(now.distance, now.phi, now.theta)
      .add(spot.set(now.x, now.y, now.z));
    camera.position.y = Math.max(
      camera.position.y,
      groundAt(grounds, camera.position.x, camera.position.z) + Math.min(1.2, now.distance * 0.12)
    );
    camera.lookAt(now.x, now.y, now.z);
    if (Math.abs(banked) > 1e-4) camera.rotateZ(-banked);
    camera.updateMatrixWorld();
    const near = Math.min(0.5, Math.max(0.05, now.distance * 0.06));
    if (Math.abs(near - camera.near) > camera.near * 0.1) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    const aside = { x: margins.left - margins.right, y: margins.bottom - margins.top };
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
    letter(seconds);
  }

  await breathe();
  lamps.enclose(scene, middle, (world + 48) * 2);
  await breathe();
  unite();
  await breathe();
  sky.dressAll(scene);
  recolor();
  // Beside the page rather than in its way: the first frame would wait for every shader.
  await renderer.compileAsync(scene, camera);
  resize();
  aim();
  Object.assign(now, goal);
  if (!calm) now.distance *= 1.35;
  const sizes = new ResizeObserver(resize);
  sizes.observe(container);
  let inSight = false;
  const run = () => renderer.setAnimationLoop(inSight && most > 0 ? frame : null);
  const sight = new IntersectionObserver(([entry]) => {
    inSight = entry.isIntersecting;
    run();
  });
  sight.observe(container);
  dirty = true;
  frame(last);

  return {
    visit(path) {
      if (path === here()) return;
      const before = visiting;
      // Ready to leave, even if it was still being turned round.
      if (!path && visiting && vehicle) pilots[vehicle].moor(visiting);
      settleIn(path);
      if (visiting && vehicle && visiting !== before) {
        // However someone got here, what they came with is at the dock.
        pilots[vehicle].moor(visiting, !calm);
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
      const { left, right, top, bottom } = margins;
      margins = next;
      dirty = true;
      const same = left === next.left && right === next.right;
      if (same && top === next.top && bottom === next.bottom) return;
      regions = null;
      const first = Number.isNaN(shift.x);
      if (!roaming) aim();
      if (first) Object.assign(now, goal);
    },
    setCalm(next) {
      calm = next;
      wind.setCalm(next);
      sea.setCalm(next);
      streaks.setCalm(next);
      growth.setCalm(next);
      // Whatever began still has none of these yet.
      if (!next) mist.mist.visible = true;
      dirty = true;
    },
    setPace(frames) {
      if (frames === most) return;
      most = frames;
      run();
    },
    turn: turnBy,
    inspect(on) {
      inspecting = on;
      taken = false;
      dirty = true;
    },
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
      // The first time it waits at the dock in the middle, after that wherever it was left.
      const called = visiting ?? (next === 'boat' && adrift ? first : null);
      if (next === 'boat') adrift = false;
      if (next && called) pilots[next].moor(called);
      else if (next) pilots[next].rest?.();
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
    reading: () => (vehicle === 'plane' ? (pilots.plane.reading?.() ?? null) : null),
    log: () => (vehicle === 'boat' ? (pilots.boat.log?.() ?? null) : null),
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
      const next = nextTime(wanted + later, place);
      wanted = next.time - later;
      dirty = true;
      return next.name;
    },
    setDay,
    live() {
      held = false;
      setDay(null);
      dirty = true;
    },
    recolor,
    destroy() {
      destroyed = true;
      sizes.disconnect();
      measured.disconnect();
      cancelAnimationFrame(hovering);
      sight.disconnect();
      renderer.setAnimationLoop(null);
      for (const [name, listener] of listeners) canvas.removeEventListener(name, listener);
      dispose(scene);
      lamps.dispose();
      sea.dispose();
      room?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
