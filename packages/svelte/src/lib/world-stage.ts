import { createTerrain } from './terrain.js';
import { loadThree } from './three.js';
import { colorSchemeOf, normalizeColor } from './token-colors.svelte.js';
import type { WorldIsland, WorldPlace, WorldVehicle } from './types.js';
import {
  createPilot,
  groundAt,
  type Destination,
  type Harbour,
  type Helm,
  type Pilot,
} from './world-pilot.js';
import { buildBoat, buildDock, buildPlane } from './world-vehicles.js';

export interface WorldStageOptions {
  islands: WorldIsland[];
  /** Holds one element per `data-label`: an island's id, or `island/place`. */
  labels: () => HTMLElement | null;
  /** Cuts between views instead of flying, and stills the water. */
  calm: boolean;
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
  /** Lets the vehicle find its own way to an island and dock there. */
  sailTo(island: string): void;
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
const STEP = 0.42;
const FIELD_OF_VIEW = 24;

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

/** Paints the scene uses, as CSS, so presets and dark mode reach into the world too. */
const PAINTS = {
  paper: 'light-dark(var(--loidolt-surface), var(--loidolt-text))',
  ink: 'var(--loidolt-chart-sequential-5)',
  accent: 'var(--loidolt-accent)',
  wood: 'var(--loidolt-chart-sequential-2)',
  bark: 'var(--loidolt-chart-sequential-3)',
  leaf: 'var(--loidolt-chart-3)',
  slate: 'var(--loidolt-chart-2)',
  foam: 'var(--ldt-on-water)',
} as const;
type Paint = keyof typeof PAINTS;

/** Draws the islands in `container`. Browser only. */
export async function createWorldStage(
  container: HTMLElement,
  options: WorldStageOptions
): Promise<WorldStage> {
  const { THREE, GLTFLoader, RoomEnvironment } = await loadThree();
  const { islands, labels, calm } = options;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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

  const sky = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 3;
  scene.add(sky, sun, sun.target);
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.5, 600);

  // ---------- Colours ----------
  const painted: Array<{ material: any; css: string; palette?: string }> = [];
  const lamps: any[] = [];
  const cache = new Map<string, any>();

  function material(css: string, palette?: string) {
    const key = `${palette ?? ''}|${css}`;
    if (!cache.has(key)) {
      const made = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
      cache.set(key, made);
      painted.push({ material: made, css, palette });
    }
    return cache.get(key);
  }
  const paint = (name: Paint) => material(PAINTS[name]);

  function recolor() {
    const probe = document.createElement('span');
    probe.hidden = true;
    container.append(probe);
    for (const { material: target, css, palette } of painted) {
      probe.className = palette ? `ldt-terrain--${palette}` : '';
      probe.style.color = css;
      target.color.set((normalizeColor(getComputedStyle(probe).color) ?? '#888888').slice(0, 7));
    }
    probe.remove();
    const night = colorSchemeOf(container) === 'dark';
    sky.intensity = night ? 0.9 : 1.15;
    sky.color.set(night ? 0x9db4d0 : 0xffffff);
    sky.groundColor.set(night ? 0x23323a : 0xb9c7c9);
    sun.intensity = night ? 1.3 : 1.9;
    sun.color.set(night ? 0xbdd0ff : 0xfff1dc);
    scene.environmentIntensity = night ? 0.12 : 0.25;
    for (const lamp of lamps) lamp.emissiveIntensity = night ? 1.6 : 0;
    lantern.intensity = night ? 14 : 0;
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

  function stack(seed: string, palette: string, levels: number, span: number, detail: number) {
    const terrain = createTerrain({
      seed,
      levels,
      width: DRAWING,
      height: DRAWING,
      detail,
      spread: 0.37,
    });
    const layers = terrain.layers.map((path) => readLoops(path, span));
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
    return { group, layers };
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
    } else if (place.kind === 'flag') {
      add(rod(0.05, 2.7, 'paper'));
      const cloth = new THREE.PlaneGeometry(1.15, 0.7, 10, 1);
      const points = cloth.attributes.position;
      for (let index = 0; index < points.count; index += 1) {
        const x = points.getX(index);
        points.setZ(index, Math.sin(x * 5) * 0.09 * (x + 0.6));
      }
      cloth.computeVertexNormals();
      const banner = mesh(cloth, material(PAINTS.accent, 'flag'), 0.6, 2.3);
      banner.material.side = THREE.DoubleSide;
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
      add(mesh(new THREE.ConeGeometry(0.36, 0.36, 20), paint('accent'), 0, 2.55));
    } else {
      // Something someone made, on a stand like in a museum.
      add(mesh(new THREE.CylinderGeometry(0.95, 1.02, 0.2, 36), paint('paper'), 0, 0.1));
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
        stand.add(stack(place.seed ?? place.id, place.palette ?? 'warm', 6, 2.3, 26).group);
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

  const kit = { THREE, mesh, paint, lamp };
  let destroyed = false;
  let dirty = true;
  const homes: Home[] = [];
  const harbours: Harbour[] = [];
  const outer = Math.max(1, islands.length - 1);
  // Far enough out to keep clear of the middle one and of each other.
  const widest = Math.max(...islands.slice(1).map(({ places }) => spanFor(places.length)), 0);
  const ring = Math.max(
    (spanFor(islands[0]?.places.length ?? 0) + widest) * 0.47,
    outer > 1 ? (widest * 0.95) / (2 * Math.sin(Math.PI / outer)) : 0
  );
  const foam = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.32 });
  painted.push({ material: foam, css: PAINTS.foam });

  islands.forEach((island, index) => {
    const palette = island.palette ?? 'warm';
    const span = spanFor(island.places.length);
    const { group, layers } = stack(island.seed ?? island.id, palette, 7, span, 48);
    const step = (STEP * span) / SPAN;
    // The first island is home; the others lie around it, the nearest ones in front.
    const angle = outer === 1 ? 0.35 : Math.PI * 0.12 + ((index - 1) / outer) * Math.PI * 2;
    if (index > 0) group.position.set(Math.cos(angle) * ring, 0, Math.sin(angle) * ring);
    group.userData = { island: island.id };

    const coast = layers[0].reduce((a, b) => (Math.abs(area(a)) > Math.abs(area(b)) ? a : b));
    for (const scale of [1.06, 1.14, 1.25]) {
      const line = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(
          coast.map(([x, z]) => new THREE.Vector3(x * scale, 0.02, z * scale))
        ),
        foam
      );
      group.add(line);
    }

    const random = randomFrom(island.id);
    // The dock looks to the other islands and to whoever is watching, whichever is nearer.
    const others = index > 0 ? angle + Math.PI : outer === 1 ? 0.35 : Math.PI / 2;
    const dockAngle = Math.atan2(Math.sin(others) + 0.9, Math.cos(others));
    const [outX, outZ] = [Math.cos(dockAngle), Math.sin(dockAngle)];
    const levelAt = levelMap(layers, span);
    let shore = span / 2;
    while (shore > 1 && levelAt(outX * shore, outZ * shore) === 0) shore -= 0.1;
    const dock = buildDock(kit);
    dock.position.set(outX * shore, 0, outZ * shore);
    dock.rotation.y = -dockAngle;
    group.add(dock);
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
      levelAt: (x, z) => levelAt(x - homeX, z - homeZ),
      step,
    });

    const { spots, spare } = findSpots(layers, island.places, 40, span, [
      [outX * (shore - 0.6), outZ * (shore - 0.6)],
    ]);
    const slots = island.places.map((place, at): Slot => {
      const spot = spots[at];
      const slot = { island: island.id, place, size: 1 } as Slot;
      const made = build(place, slot);
      made.position.set(spot.x, spot.level * step, spot.z);
      // Buildings turn a little toward the middle; stands face the visitor.
      if (place.kind !== 'project') made.rotation.y = (random() - 0.5) * 0.9;
      if (spot.level > spot.foot) {
        const depth = (spot.level - spot.foot) * step;
        made.add(
          mesh(
            new THREE.CylinderGeometry(1.02, 1.02, depth, 36),
            paint('wood'),
            0,
            0.02 - depth / 2
          )
        );
      }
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
      slot.centre = new THREE.Vector3(spot.x, spot.level * step + 1, spot.z).add(group.position);
      const low = place.kind === 'project' && !place.image && !(place.model && place.poster);
      slot.height = low ? 1.4 : HEIGHTS[place.kind];
      return slot;
    });

    const trunk = new THREE.ConeGeometry(0.27, 0.95, 7);
    trunk.translate(0, 0.55, 0);
    const trees = new THREE.InstancedMesh(trunk, paint('leaf'), spare.length);
    trees.castShadow = true;
    trees.receiveShadow = true;
    const matrix = new THREE.Matrix4();
    spare.forEach((spot, at) => {
      const scale = 0.7 + random() * 0.75;
      matrix.makeScale(scale, scale * (0.9 + random() * 0.4), scale);
      matrix.setPosition(spot.x, spot.level * step, spot.z);
      trees.setMatrixAt(at, matrix);
    });
    group.add(trees);
    scene.add(group);
    const top = layers.length * step;
    const reach = coast
      .filter((_, at) => at % 6 === 0)
      .map(([x, z]) => new THREE.Vector3(x * 1.05, 0, z * 1.05).add(group.position));
    reach.push(new THREE.Vector3(0, top + 3.4, 0).add(group.position));
    homes.push({ island, group, slots, top, reach });
  });

  // The water is the page's own background; this only catches the islands' shadows.
  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.ShadowMaterial({ opacity: 0.22 })
  );
  shade.rotation.x = -Math.PI / 2;
  shade.receiveShadow = true;
  scene.add(shade);

  // Short strokes on the open water, so that moving over it shows.
  const stroke = new THREE.PlaneGeometry(1, 0.05);
  stroke.rotateX(-Math.PI / 2);
  const swell = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22 });
  painted.push({ material: swell, css: PAINTS.foam });
  const strokes = new THREE.InstancedMesh(stroke, swell, 420);
  {
    const random = randomFrom('swell');
    const at = new THREE.Matrix4();
    for (let index = 0; index < strokes.count; index += 1) {
      const [x, z] = [(random() - 0.5) * 130, (random() - 0.5) * 130];
      const clear = harbours.every((each) => Math.hypot(x - each.x, z - each.z) > each.radius + 3);
      const length = clear ? 0.5 + random() * 1.3 : 0;
      at.makeScale(length, 1, 1).setPosition(x, 0.03, z);
      strokes.setMatrixAt(index, at);
    }
  }
  strokes.frustumCulled = false;
  scene.add(strokes);

  // The boat is always on its way between the islands, until someone takes the helm.
  const boat = buildBoat(kit);
  const lantern = new THREE.PointLight(0xffd9a0, 0, 12, 1.6);
  lantern.position.set(1, 2.6, 0);
  boat.add(lantern);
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

  // What the boat leaves behind it, and a ring where it is going.
  const ripple = new THREE.CircleGeometry(0.42, 16);
  ripple.rotateX(-Math.PI / 2);
  const wake = Array.from({ length: 36 }, () => {
    const made = new THREE.Mesh(ripple, swell);
    made.scale.setScalar(0);
    scene.add(made);
    return { made, age: 9 };
  });
  let wakeNext = 0;
  let wakeSince = 0;
  const buoy = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 0.75, 32),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8 })
  );
  painted.push({ material: buoy.material, css: PAINTS.foam });
  buoy.geometry.rotateX(-Math.PI / 2);
  buoy.visible = false;
  scene.add(buoy);

  const bounds = new THREE.Box3();
  for (const { group } of homes) bounds.expandByPoint(group.position);
  const middle = bounds.getCenter(new THREE.Vector3());
  const world = Math.max(
    ...homes.flatMap(({ reach }) => reach.map((point) => point.distanceTo(middle)))
  );
  sun.position.set(middle.x - world, world * 1.55, middle.z + world * 0.65);
  sun.target.position.copy(middle);
  Object.assign(sun.shadow.camera, {
    left: -world,
    right: world,
    top: world,
    bottom: -world,
    near: 1,
    far: world * 4,
  });

  // ---------- At the helm ----------
  const sea = { x: middle.x, z: middle.z, radius: world + 12 };
  const pilots: Record<WorldVehicle, Pilot> = {
    boat: createPilot('boat', harbours, sea),
    plane: createPilot('plane', harbours, sea),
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

  function voyage(seconds: number) {
    if (vehicle && driving()) {
      const pilot = pilots[vehicle];
      const docked = pilot.step(seconds, {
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
    const bob = calm ? 0 : Math.sin(clock * 1.6) * 0.05;
    boat.position.set(sailing.x, bob - 0.12, sailing.z);
    boat.rotation.set(
      calm ? 0 : Math.sin(clock * 1.1) * 0.04 + sailing.lean * 0.1,
      -sailing.heading,
      calm ? 0 : Math.sin(clock * 1.4) * 0.03 + sailing.speed * 0.012,
      'YXZ'
    );
    const { craft: flying } = pilots.plane;
    const aloft = Math.min(1, flying.y);
    plane.position.set(flying.x, flying.y + (1 - aloft) * bob - 0.08, flying.z);
    plane.rotation.set(calm ? 0 : flying.lean * 0.5 * aloft, -flying.heading, 0, 'YXZ');
    propeller.rotation.x += seconds * flying.speed * 4;
    planeShadow.position.set(flying.x, groundAt(harbours, flying.x, flying.z) + 0.05, flying.z);
    planeShadow.rotation.y = -flying.heading;

    wakeSince += Math.abs(sailing.speed) * seconds;
    if (!calm && wakeSince > 0.42) {
      wakeSince = 0;
      const each = wake[wakeNext++ % wake.length];
      each.age = 0;
      each.made.position.set(
        sailing.x - Math.cos(sailing.heading) * 1.1,
        0.025,
        sailing.z - Math.sin(sailing.heading) * 1.1
      );
    }
    for (const each of wake) {
      each.age += seconds;
      each.made.scale.setScalar(Math.max(0, Math.sin(Math.min(1, each.age / 2.6) * Math.PI)));
    }

    const destination = vehicle && driving() ? pilots[vehicle].destination : null;
    buoy.visible = destination !== null;
    if (destination) {
      buoy.position.set(
        destination.x,
        groundAt(harbours, destination.x, destination.z) + 0.06,
        destination.z
      );
      buoy.scale.setScalar(calm ? 1 : 1 + Math.sin(clock * 4) * 0.12);
    }
    if (vehicle && driving()) follow(pilots[vehicle].craft);
  }

  /** Keeps the camera behind whatever is being steered. */
  function follow({ x, y, z, heading }: { x: number; y: number; z: number; heading: number }) {
    const ahead = calm ? 0 : vehicle === 'plane' ? 4 : 3;
    goal.x = x + Math.cos(heading) * ahead;
    goal.y = y * 0.85 + 0.6;
    goal.z = z + Math.sin(heading) * ahead;
    goal.distance = (vehicle === 'plane' ? 34 : 27) / closeness;
    // A view that swings round with every turn is just what `calm` is there to spare people.
    goal.phi = calm ? 0.8 : 1.12;
    goal.theta = calm ? START.theta : -heading - Math.PI / 2;
    if (!calm) {
      goal.theta -= Math.round((goal.theta - now.theta) / (2 * Math.PI)) * 2 * Math.PI;
    }
  }

  // ---------- Camera ----------
  const START = { theta: 0.12, phi: 0.98 };
  const goal = { x: 0, y: 0, z: 0, ...START, distance: 60 };
  const now = { ...goal };
  let inset = 0;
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
    const centre = points
      .reduce((sum, point) => sum.add(point), new THREE.Vector3())
      .divideScalar(points.length);
    let distance = 60;
    for (let round = 0; round < 6; round += 1) {
      let [left, most, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const point of points) {
        const offset = point.clone().sub(centre);
        const away = distance - offset.dot(back);
        const x = offset.dot(right) / away / wide;
        const y = offset.dot(up) / away / tall;
        [left, most] = [Math.min(left, x), Math.max(most, x)];
        [low, high] = [Math.min(low, y), Math.max(high, y)];
      }
      centre.addScaledVector(right, ((left + most) / 2) * wide * distance);
      centre.addScaledVector(up, ((low + high) / 2) * tall * distance);
      distance *= Math.max((most - left) / 2, (high - low) / 2);
    }
    return { centre, distance };
  }

  /** Looks at a place from its side of the island, so that the summit is never in the way. */
  function outside(slot: Slot, home: Home) {
    const x = slot.centre.x - home.group.position.x;
    const z = slot.centre.z - home.group.position.z;
    return Math.hypot(x, z) < 3 ? START.theta : Math.atan2(x, z);
  }

  /** The direction in which the islands fill the frame best: across a wide one, along a tall one. */
  function widestTheta() {
    const points = homes.flatMap(({ reach }) => reach);
    let [best, nearest] = [START.theta, Infinity];
    for (let theta = -1.2; theta <= 1.2; theta += 0.15) {
      goal.theta = theta;
      const { distance } = frameAll(points);
      if (distance < nearest) [best, nearest] = [theta, distance];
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
      goal.phi = slot ? 1.12 : home ? 0.92 : START.phi;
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
      const points = home ? home.reach : homes.flatMap(({ reach }) => reach);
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
    camera.setViewOffset(width, height, -inset / 2, 0, width, height);
    aim();
    // Resizing empties the canvas, and the next frame can be a while off in a hidden tab.
    frame(last);
  }

  // ---------- Models, only for the island someone visits ----------
  const small = window.matchMedia('(max-width: 760px)').matches;
  const saving = Boolean((navigator as any).connection?.saveData);

  async function furnish(home: Home) {
    const wanted = home.slots.filter(
      ({ place, loaded }) =>
        place.model && !loaded && (place.id === selected || (!small && !saving))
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
        renderer.shadowMap.needsUpdate = true;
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
      goal.phi = Math.min(1.36, Math.max(0.4, goal.phi - dy * 0.004));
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
        if (spot && Math.hypot(spot.x - sea.x, spot.z - sea.z) < sea.radius) head(spot);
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
  const spot = new THREE.Vector3();
  function letter() {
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
          x: ((spot.x + 1) / 2) * width,
          y: ((1 - spot.y) / 2) * height,
        };
      }
    );
    // Near ones first: a label that would cover another one steps back until there is room.
    entries.sort((a, b) => a.away - b.away);
    for (const { element, x, y } of entries) {
      const [w, h] = [element.offsetWidth, element.offsetHeight];
      const frame: [number, number, number, number] = [x - w / 2, y - h, x + w / 2, y];
      const covered =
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
      element.toggleAttribute('data-tucked', covered);
      element.style.translate = `${Math.round(frame[0])}px ${Math.round(frame[1])}px`;
      if (!covered) placed.push(frame);
    }
  }

  let last = 0;
  let clock = 0;
  function frame(time: number) {
    const seconds = Math.min(0.05, (time - last) / 1000);
    last = time;
    if (calm && !dirty && !driving()) return;
    dirty = false;
    clock += seconds;
    voyage(seconds);
    const step = smooth(3.4, seconds);
    for (const key of Object.keys(goal) as Array<keyof typeof goal>) {
      now[key] = calm ? goal[key] : now[key] + (goal[key] - now[key]) * step;
    }
    camera.position
      .setFromSphericalCoords(now.distance, now.phi, now.theta)
      .add(spot.set(now.x, now.y, now.z));
    camera.lookAt(now.x, now.y, now.z);
    camera.updateMatrixWorld();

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
  renderer.shadowMap.needsUpdate = true;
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
      inset = pixels;
      resize();
      aim(true);
      Object.assign(now, goal);
      frame(last);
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
    sailTo,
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
      scene.environment?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
