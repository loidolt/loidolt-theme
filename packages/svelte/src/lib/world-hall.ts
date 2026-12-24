import { createBreather } from './breather.js';
import { loadThree } from './three.js';
import { normalizeColor } from './token-colors.svelte.js';
import type { WorldIsland, WorldItem, WorldPlace } from './types.js';
import {
  areaAt,
  BAY,
  ENTRANCE,
  fitHall,
  fitThing,
  HEIGHT,
  OUT,
  planHall,
  spotAt,
  type HallPlan,
} from './world-hall-plan.js';
import { buildHall, GLASS } from './world-hall-room.js';
import { prepareModel } from './world-models.js';
import { ITEM_SIZE, showItem, type PlaceKit, type PlacePaint } from './world-places.js';
import { guessQuality } from './world-quality.js';
import { buildRelief } from './world-charts.js';
import { PAINTS, type Margins } from './world-stage.js';
import { TINTS } from './world-themes.js';

/*
 * The inside of a place with areas. It has a picture of its own, laid over the islands: nobody sees
 * the two at once, and in here there is no sky, no water and no weather to pay for.
 */

export interface WorldHallOptions {
  place: WorldPlace;
  tint?: WorldIsland['tint'];
  /** Holds one element per `data-spot`, which is the `id` of what it names. */
  labels: () => HTMLElement | null;
  /** Cuts between views instead of moving there. */
  calm: boolean;
  /** Someone picked something, or the space around it, which leads back to all of it. */
  onpick: (item: string | null) => void;
  onhover: (item: string | null) => void;
  /** Someone picked the door. */
  onleave: () => void;
  /** Someone came to another area. */
  onarea: (area: string) => void;
}

export interface WorldHall {
  /** Goes up to something, or back to where all of it is in view. */
  visit(item: string | null): void;
  highlight(item: string | null): void;
  setMargins(margins: Margins): void;
  setCalm(calm: boolean): void;
  setPace(frames: number): void;
  /** Goes to the beginning of an area. */
  goTo(area: string): void;
  /** Brings something into view without going up to it. */
  reveal(item: string): void;
  /** Goes on by one bay, or back. */
  step(bays: number): void;
  turn(radians: number): void;
  zoom(factor: number): void;
  recolor(): void;
  /** Shows a sky of this color through the windows. */
  setOutlook(css: string): void;
  destroy(): void;
}

const FIELD_OF_VIEW = 30;
const SPREAD = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
/** What people look at is this far from the wall. */
const FRONT = 0.7;
/** How far above the middle of the picture people's eyes are. */
const EYES = 0.42;
/** Higher than the middle: the signs matter more than the floor. */
const MIDDLE = HEIGHT / 2 + 0.07;
/** Things and their models are put out this many bays ahead of what is in view. */
const AHEAD = 0.75;
/** Further away than this many bays, a model is put away again. */
const KEPT = 4;

/** Draws the hall in `container`. Browser only. */
export async function createWorldHall(
  container: HTMLElement,
  { place, tint, labels, calm, onpick, onhover, onleave, onarea }: WorldHallOptions
): Promise<WorldHall> {
  const { THREE, GLTFLoader, RoomEnvironment } = await loadThree();
  const items = place.items ?? [];
  const plan: HallPlan = planHall(items, place.areas ?? []);
  const breathe = createBreather();
  const quality = guessQuality();
  const saving = Boolean((navigator as any).connection?.saveData);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, { low: 1.25, medium: 1.5, high: 2 }[quality])
  );
  renderer.shadowMap.enabled = quality !== 'low';
  renderer.shadowMap.type = quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const canvas: HTMLCanvasElement = renderer.domElement;
  container.append(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.3, 80);
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x8a7a68, 1.75));
  // From the lamps on the ceiling, a little to the left.
  const light = new THREE.DirectionalLight(0xffedd0, 2);
  light.castShadow = true;
  light.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024);
  light.shadow.radius = 3;
  light.shadow.bias = -0.0006;
  light.shadow.normalBias = 0.02;
  const cast = light.shadow.camera;
  Object.assign(cast, { left: -7, right: 7, top: 4, bottom: -4, near: 0.5, far: 14 });
  scene.add(light, light.target);

  let destroyed = false;
  let dirty = true;
  let shadows = true;

  // ---------- Paints ----------
  const painted: Array<{ material: any; css: string; palette?: string }> = [];
  const cache = new Map<string, any>();
  function material(css: string, palette?: string) {
    const key = `${palette ?? ''}|${css}`;
    if (!cache.has(key)) {
      const made = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
      cache.set(key, made);
      painted.push({ material: made, css, palette });
    }
    return cache.get(key);
  }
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
    scene.background = new THREE.Color(0x1d1a17);
    dirty = true;
  }

  const mesh = (geometry: any, surface: any, x = 0, y = 0, z = 0) => {
    const made = new THREE.Mesh(geometry, surface);
    made.position.set(x, y, z);
    made.castShadow = made.receiveShadow = true;
    return made;
  };
  const lit = new Map<number, any>();
  const loader = new THREE.TextureLoader();
  const kit: PlaceKit = {
    THREE,
    mesh,
    paint: (name: PlacePaint) => material(name === 'accent' && tint ? TINTS[tint] : PAINTS[name]),
    lamp(color = 0xffe2ab) {
      if (!lit.has(color)) lit.set(color, new THREE.MeshBasicMaterial({ color }));
      return lit.get(color);
    },
    glow() {},
    picture(src, ready) {
      loader.load(src, (texture: any) => {
        if (destroyed) return texture.dispose();
        texture.colorSpace = THREE.SRGBColorSpace;
        ready(texture);
        shadows = dirty = true;
      });
    },
    relief: (...asked) => buildRelief(THREE, { mesh, material }, ...asked),
    fabric: null,
    vanes: [],
    mouths: [],
    sweep: () => new THREE.Group(),
    dress() {},
  };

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

  // ---------- Building ----------
  const hall = new THREE.Group();
  scene.add(hall);
  try {
    await buildHall(kit, place.kind, plan, hall, breathe);
  } catch (error) {
    renderer.dispose();
    canvas.remove();
    throw error;
  }
  for (const area of plan.areas) hall.add(sign(area.label, area.count, area.from + BAY / 2));

  /** A board that hangs over the beginning of an area. The same words are in the page as text. */
  function sign(words: string, count: number, x: number) {
    const [w, h] = [1.7, 0.34];
    const sheet = document.createElement('canvas');
    [sheet.width, sheet.height] = [680, 136];
    const pen = sheet.getContext('2d');
    const board = new THREE.Group();
    board.position.set(x, HEIGHT - 0.42, 0.98);
    board.add(mesh(new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.05), kit.paint('ink', true)));
    for (const side of [-0.6, 0.6]) {
      const rope = new THREE.CylinderGeometry(0.012, 0.012, 0.3, 5);
      board.add(mesh(rope, kit.paint('ink', true), side, h / 2 + 0.16, 0));
    }
    if (pen) {
      const { fontFamily } = getComputedStyle(container);
      const display = getComputedStyle(container).getPropertyValue('--loidolt-font-display');
      pen.fillStyle = '#f4ead6';
      pen.fillRect(0, 0, sheet.width, sheet.height);
      pen.fillStyle = '#2b2621';
      pen.textBaseline = 'middle';
      pen.textAlign = 'center';
      let size = 74;
      const text = `${words}  ${count}`;
      do pen.font = `600 ${(size -= 4)}px ${display || fontFamily}`;
      while (pen.measureText(text).width > sheet.width - 50 && size > 24);
      pen.fillText(text, sheet.width / 2, sheet.height / 2 + 4);
    }
    const map = new THREE.CanvasTexture(sheet);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const face = new THREE.MeshBasicMaterial({ map });
    const front = mesh(new THREE.PlaneGeometry(w, h), face, 0, 0, 0.03);
    front.castShadow = false;
    board.add(front);
    return board;
  }

  /** What makes something stand out while someone points at it. Nothing changes its size. */
  const shine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 0.84),
    new THREE.MeshBasicMaterial({
      color: 0xffc56b,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );
  shine.visible = false;
  hall.add(shine);

  // ---------- Things on show ----------
  const stands = plan.spots.map((spot) => {
    const group = new THREE.Group();
    group.position.set(spot.x, spot.y, OUT);
    group.scale.setScalar(spot.scale);
    hall.add(group);
    return { spot, item: items[spot.index] as WorldItem, group, model: null as any, state: '' };
  });
  type Stand = (typeof stands)[number];
  const standOf = (id: string | null) => stands.find(({ item }) => item.id === id);

  let working = false;
  /** Puts out what is in view and just beyond it, the closest first. */
  async function stock() {
    if (working) return;
    working = true;
    const away = ({ spot }: Stand) => Math.abs(spot.x - now.x);
    const near = () => {
      const reach = (width * now.unit) / 2 + BAY * AHEAD;
      return stands.filter((each) => away(each) < reach).sort((a, b) => away(a) - away(b));
    };
    for (;;) {
      if (destroyed) return;
      const next = near().find(({ state }) => !state);
      if (!next) break;
      next.state = 'shown';
      showItem(kit, next.item, next.group);
      shadows = dirty = true;
      await breathe();
    }
    working = false;
    void fetchModels(near);
  }

  let fetching = false;
  /** The renderer looks at its materials until this is done, so they have to stay that long. */
  let compiling: Promise<unknown> = Promise.resolve();
  /** Models take the place of their stills. On a slow device, only the one people go up to. */
  async function fetchModels(near: () => Stand[]) {
    if (fetching) return;
    fetching = true;
    for (;;) {
      const all = near().filter(({ item, state }) => item.model && state === 'shown');
      const next =
        all.find(({ item }) => item.id === visiting) ??
        (quality === 'low' || saving || moving ? undefined : all[0]);
      if (!next || destroyed) break;
      next.state = 'loaded';
      try {
        const { scene: loaded } = await new GLTFLoader().loadAsync(next.item.model!);
        if (destroyed) return dispose(loaded);
        const model = prepareModel(THREE, loaded, {
          environment: mirror(),
          bare: kit.paint('accent', true),
          onsurface: (surface) => (surface.envMapIntensity = 0.35),
        });
        await (compiling = renderer.compileAsync(model, camera, scene));
        if (destroyed) return dispose(model);
        for (const still of next.group.children) still.visible = false;
        next.group.add(model);
        next.model = model;
        shadows = dirty = true;
      } catch {
        // The still stays, which shows the same thing.
      }
    }
    fetching = false;
    for (const stand of stands) {
      if (!stand.model || Math.abs(stand.spot.x - now.x) < BAY * KEPT) continue;
      stand.group.remove(stand.model);
      dispose(stand.model);
      stand.model = null;
      stand.state = 'shown';
      for (const still of stand.group.children) still.visible = true;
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

  // ---------- View ----------
  let [width, height] = [1, 1];
  let margins: Margins = { left: 0, right: 0, top: 0, bottom: 0, taken: [] };
  let visiting: string | null = null;
  let hovered: string | null = null;
  /** Where someone walks along the wall. It stays while they look at one thing. */
  let along = 0;
  let entered = false;
  let closeness = 1;
  let speed = 0;
  let moving = false;
  /** The middle of the view, and how much of the hall one pixel shows. */
  const goal = { x: 0, y: MIDDLE, unit: 0.005 };
  const now = { ...goal, x: -ENTRANCE, unit: 0 };

  const space = () => ({
    width: width - margins.left - margins.right,
    height: height - margins.top - margins.bottom,
  });
  /** Nobody walks through the walls at the ends, but a short hall still stands in the middle. */
  function within(x: number) {
    const half = (space().width * fitHall(space())) / 2;
    const [from, to] = [-ENTRANCE + half - 0.2, plan.end - half + 0.4];
    return from > to ? (from + to) / 2 : Math.min(to, Math.max(from, x));
  }
  function aim() {
    const stand = standOf(visiting);
    if (stand) {
      const tall = ITEM_SIZE * stand.spot.scale;
      Object.assign(goal, {
        x: stand.spot.x,
        y: stand.spot.y + tall / 2,
        unit: fitThing(space(), tall) / closeness,
      });
    } else {
      along = within(along);
      Object.assign(goal, { x: along, y: MIDDLE, unit: fitHall(space()) });
    }
    dirty = true;
  }

  let area = '';
  function look() {
    const far = (height * now.unit) / 2 / SPREAD;
    // The middle of what is left of the picture, rather than of all of it.
    camera.setViewOffset(
      width,
      height,
      (margins.right - margins.left) / 2,
      (margins.bottom - margins.top) / 2,
      width,
      height
    );
    const up = EYES * Math.min(1, now.unit / fitHall(space()));
    camera.position.set(now.x, now.y + up, FRONT + far);
    camera.lookAt(now.x, now.y, FRONT);
    camera.updateMatrixWorld();
    if (Math.abs(light.target.position.x - now.x) > 1.5) shadows = true;
    if (shadows) {
      light.target.position.set(now.x, 1.4, 0);
      light.position.set(now.x - 1.7, 6.4, 5.2);
      light.target.updateMatrixWorld();
      renderer.shadowMap.needsUpdate = true;
      shadows = false;
    }
    const here = plan.areas[areaAt(plan, visiting ? now.x : along)]?.id ?? '';
    if (here !== area) onarea((area = here));
  }

  const corner = new THREE.Vector3();
  /** Puts each name on the edge of the shelf under what it names. */
  function letter() {
    const holder = labels();
    if (!holder) return;
    const wide = Math.max(64, Math.min(200, 0.98 / now.unit));
    holder.style.setProperty('--wide', `${wide}px`);
    for (const label of holder.querySelectorAll<HTMLElement>('[data-spot]')) {
      const stand = standOf(label.dataset.spot!);
      if (!stand) continue;
      corner.set(stand.spot.x, stand.spot.y - 0.03, OUT + 0.36).project(camera);
      const x = ((corner.x + 1) / 2) * width;
      const y = ((1 - corner.y) / 2) * height;
      const seen =
        x > margins.left + wide * 0.4 &&
        x < width - margins.right - wide * 0.4 &&
        y > margins.top &&
        y < height - margins.bottom - 16 &&
        stand.item.id !== visiting;
      label.toggleAttribute('data-tucked', !seen);
      label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateX(-50%)`;
    }
  }

  let last = 0;
  let most = Infinity;
  let drawn = 0;
  function frame(time: number) {
    if (time - drawn < 1000 / most - 2) return;
    const seconds = Math.min(0.05, (time - last) / 1000);
    last = drawn = time;
    if (!held && Math.abs(speed) > 0.02 && !visiting) {
      along += speed * seconds;
      speed *= Math.exp(-3.4 * seconds);
      aim();
    }
    const share = calm ? 1 : 1 - Math.exp(-(held ? 24 : 5.5) * seconds);
    let left = 0;
    for (const name of ['x', 'y', 'unit'] as const) {
      const step = (goal[name] - now[name]) * share;
      now[name] += step;
      left = Math.max(left, Math.abs(goal[name] - now[name]) / (name === 'unit' ? 0.01 : 1));
    }
    moving = left > 0.002;
    if (moving) dirty = true;
    else Object.assign(now, goal);
    if (!dirty) return;
    dirty = false;
    look();
    letter();
    const stand = standOf(hovered);
    shine.visible = Boolean(stand) && hovered !== visiting;
    if (stand) shine.position.set(stand.spot.x, stand.spot.y + 0.36, 0.09);
    renderer.render(scene, camera);
    void stock();
  }

  function resize() {
    width = container.clientWidth;
    height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    aim();
    frame(performance.now());
  }

  // ---------- Pointer ----------
  let held: { x: number; y: number; at: number; dragged: boolean; id: number } | null = null;
  /** The point on the front of the shelves under the pointer. */
  function under({ clientX, clientY }: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(
        ((clientX - box.left) / box.width) * 2 - 1,
        1 - ((clientY - box.top) / box.height) * 2
      ),
      camera
    );
    const { origin, direction } = ray.ray;
    const far = (OUT + 0.2 - origin.z) / direction.z;
    const [x, y] = [origin.x + direction.x * far, origin.y + direction.y * far];
    const spot = plan.spots[spotAt(plan, x, y)];
    const door = Math.abs(x + ENTRANCE - 0.55) < 0.65 && y > 0 && y < 2.5;
    return { item: spot ? items[spot.index].id : null, door };
  }
  const turnBy = (radians: number) => {
    const stand = standOf(visiting);
    if (!stand) return;
    stand.group.rotation.y += radians;
    shadows = dirty = true;
  };
  const listeners: Array<[string, (event: any) => void]> = [
    [
      'pointerdown',
      (event: PointerEvent) => {
        if (event.button > 0) return;
        held = {
          x: event.clientX,
          y: event.clientY,
          at: event.timeStamp,
          dragged: false,
          id: event.pointerId,
        };
        speed = 0;
        if (event.isTrusted) canvas.setPointerCapture(event.pointerId);
      },
    ],
    [
      'pointermove',
      (event: PointerEvent) => {
        if (!held) {
          if (event.pointerType !== 'mouse') return;
          const { item, door } = under(event);
          canvas.style.cursor = item || door ? 'pointer' : '';
          return onhover(item);
        }
        if (event.pointerId !== held.id) return;
        const moved = event.clientX - held.x;
        const far = Math.hypot(moved, event.clientY - held.y);
        if (!held.dragged && far < (event.pointerType === 'mouse' ? 5 : 9)) return;
        if (!held.dragged) onhover(null);
        const since = Math.max(8, event.timeStamp - held.at);
        Object.assign(held, {
          x: event.clientX,
          y: event.clientY,
          at: event.timeStamp,
          dragged: true,
        });
        if (visiting) return turnBy(moved * 0.012);
        along -= moved * now.unit;
        speed = speed * 0.5 - ((moved * now.unit) / since) * 500;
        aim();
      },
    ],
    [
      'pointerup',
      (event: PointerEvent) => {
        if (!held) return;
        const { dragged, at } = held;
        held = null;
        if (event.timeStamp - at > 90 || calm) speed = 0;
        dirty = true;
        if (dragged) return;
        const { item, door } = under(event);
        if (item && item !== visiting) onpick(item);
        else if (visiting && !item) onpick(null);
        else if (door) onleave();
      },
    ],
    ['pointercancel', () => (held = null)],
    ['pointerleave', () => !held && onhover(null)],
    [
      'wheel',
      (event: WheelEvent) => {
        event.preventDefault();
        if (visiting) return;
        const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
        along += delta * (event.deltaMode ? 30 : 1) * goal.unit;
        speed = 0;
        aim();
      },
    ],
  ];
  for (const [name, listener] of listeners) {
    canvas.addEventListener(name, listener, { passive: false });
  }

  recolor();
  resize();
  now.unit = goal.unit * (calm ? 1 : 1.25);
  now.x = calm ? goal.x : goal.x - 0.6;
  const sizes = new ResizeObserver(resize);
  sizes.observe(container);
  await renderer.compileAsync(scene, camera);
  const run = () => renderer.setAnimationLoop(most > 0 ? frame : null);
  run();

  return {
    visit(next) {
      if (next === visiting) return;
      const before = standOf(visiting);
      if (before) before.group.rotation.y = 0;
      visiting = next;
      closeness = 1;
      speed = 0;
      const stand = standOf(next);
      if (stand) along = stand.spot.x;
      aim();
      shadows = true;
    },
    highlight(next) {
      if (next === hovered) return;
      hovered = next;
      dirty = true;
    },
    setMargins(next) {
      margins = next;
      // The first look has a piece of the entrance in it, where there is room for that.
      if (!entered && !visiting) {
        along = now.x = Math.max((space().width * fitHall(space())) / 2 - 1.2, BAY / 2);
        entered = true;
      }
      aim();
    },
    setCalm: (next) => void (calm = next),
    setPace(frames) {
      if (frames === most) return;
      most = frames;
      dirty = true;
      run();
    },
    goTo(id) {
      const to = plan.areas.find((each) => each.id === id);
      if (!to) return;
      speed = 0;
      along = to.from + (space().width * fitHall(space())) / 2 - 0.2;
      along = Math.min(along, Math.max((to.from + to.to) / 2, to.from + BAY / 2));
      aim();
    },
    reveal(id) {
      const stand = standOf(id);
      const half = (space().width * goal.unit) / 2;
      if (!stand || visiting || Math.abs(stand.spot.x - along) < half - 0.6) return;
      speed = 0;
      along = stand.spot.x;
      aim();
    },
    step(bays) {
      speed = 0;
      along += bays * BAY;
      aim();
    },
    turn: turnBy,
    zoom(factor) {
      closeness = Math.min(2.5, Math.max(0.5, closeness * factor));
      aim();
    },
    recolor,
    setOutlook(css) {
      kit.lamp(GLASS).color.set(css);
      dirty = true;
    },
    destroy() {
      destroyed = true;
      sizes.disconnect();
      renderer.setAnimationLoop(null);
      for (const [name, listener] of listeners) canvas.removeEventListener(name, listener);
      canvas.remove();
      void compiling
        .catch(() => {})
        .then(() => {
          dispose(scene);
          room?.dispose();
          renderer.dispose();
        });
    },
  };
}
