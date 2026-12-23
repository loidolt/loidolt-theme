import type { WorldItem, WorldPlace } from './types.js';

/**
 * The buildings of an `IslandWorld`: one for each section of an island, all to the same scale. Those
 * with something inside open up like a toy box, with the things on show standing in rows.
 */

export type PlacePaint =
  'paper' | 'ink' | 'accent' | 'wood' | 'bark' | 'leaf' | 'slate' | 'stone' | 'foam';

/** What the world lends the buildings: its paints, lamps and textures. */
export interface PlaceKit {
  THREE: any;
  mesh(geometry: any, surface: any, x?: number, y?: number, z?: number): any;
  /** `indoors` gives a material that snow never covers. */
  paint(name: PlacePaint, indoors?: boolean): any;
  /** Glass that shines at night. */
  lamp(color?: number): any;
  /** A soft disc of light around a lamp. */
  glow(parent: any, x: number, y: number, z: number, size: number, width?: number): void;
  picture(src: string, ready: (texture: any) => void): void;
  /** A small island of cut sheets. */
  relief(seed: string, palette: string, levels: number, span: number, detail: number): any;
  /** Groups that turn on their pole with the wind. */
  flags: any[];
  /** Groups that go round with a lighthouse's light, and what their rays are made of. */
  beams: any[];
  shaft: any;
}

export interface BuiltPlace {
  /** Its origin is on the ground, and its front looks along z. */
  group: any;
  /** 0 is closed, 1 open. Does nothing for a building without an inside. */
  open(amount: number): void;
  /** Lights the windows from 0 to 1, whatever the time of day. */
  warm(amount: number): void;
  /** Where the base of each thing on show stands. Things fit in a cube of `ITEM_SIZE`. */
  stands: any[];
  /** The middle and size of the inside, in the group's own coordinates. */
  room: { x: number; y: number; z: number; width: number; depth: number; height: number } | null;
  /** Where a label hangs above it. */
  height: number;
  /** Level ground it needs around its origin. */
  radius: number;
}

export const ITEM_SIZE = 0.5;
export const MOST_ITEMS = 8;

type Kind = WorldPlace['kind'];

/** Height of the floor and of the walls on it. */
const FLOOR = 0.12;
const WALL = 1;
const THICK = 0.09;
const DEPTH = 2.1;
/** Behind the middle, so that the front has level ground to fold down on. */
const BACK = -1.55;
const FRONT = BACK + DEPTH;
const FRONT_HEIGHT = WALL - 0.04;

const closedKinds: Kind[] = ['lighthouse', 'post'];
const widthOf = (kind: Kind, items: number) => (kind === 'cabin' && items <= 3 ? 2.5 : 3);

/** Level ground a building needs, known before it is built. */
export function placeRadius(kind: Kind, items: number): number {
  if (closedKinds.includes(kind)) return 1.35;
  return Math.hypot(widthOf(kind, items) / 2 + 0.1, BACK - 0.1);
}

type Turn = [number, number, number];

/** Collects shapes and joins those of one paint, so that a building is only a few meshes. */
function joiner(kit: PlaceKit, parent: any) {
  const { THREE } = kit;
  const heaps = new Map<any, any[]>();
  const add = (surface: any, geometry: any, x = 0, y = 0, z = 0, turn: Turn = [0, 0, 0]) => {
    const loose = geometry.index ? geometry.toNonIndexed() : geometry;
    if (loose !== geometry) geometry.dispose();
    loose.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),
        new THREE.Vector3(1, 1, 1)
      )
    );
    heaps.set(surface, [...(heaps.get(surface) ?? []), loose]);
  };
  return {
    parent,
    add,
    /** A box that stands on `y`. */
    box: (
      surface: any,
      [w, h, d]: [number, number, number],
      x = 0,
      y = 0,
      z = 0,
      turn: Turn = [0, 0, 0]
    ) => add(surface, new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), x, y, z, turn),
    /** A round post that stands on `y`. */
    rod: (
      surface: any,
      [low, high, h, sides]: [number, number, number, number],
      x = 0,
      y = 0,
      z = 0,
      turn: Turn = [0, 0, 0]
    ) =>
      add(
        surface,
        new THREE.CylinderGeometry(high, low, h, sides).translate(0, h / 2, 0),
        x,
        y,
        z,
        turn
      ),
    done() {
      for (const [surface, parts] of heaps) {
        const joined = new THREE.BufferGeometry();
        for (const name of ['position', 'normal']) {
          const length = parts.reduce((sum, part) => sum + part.attributes[name].array.length, 0);
          const values = new Float32Array(length);
          let at = 0;
          for (const part of parts) {
            values.set(part.attributes[name].array, at);
            at += part.attributes[name].array.length;
          }
          joined.setAttribute(name, new THREE.BufferAttribute(values, 3));
        }
        for (const part of parts) part.dispose();
        parent.add(kit.mesh(joined, surface));
      }
      heaps.clear();
    },
  };
}
type Joiner = ReturnType<typeof joiner>;

/** Windows: glass for the night, and a warm pane over it for when someone points at the place. */
function glazier(kit: PlaceKit) {
  const { THREE } = kit;
  const glass = kit.lamp();
  const warmth = new THREE.MeshBasicMaterial({
    color: 0xffb964,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const panes: any[] = [];
  return {
    glass,
    /** A window with its frame, facing z before it is turned. */
    window(to: Joiner, w: number, h: number, x: number, y: number, z: number, turn = 0) {
      const at = (off: number, side = 0): [number, number] => [
        x + Math.sin(turn) * off + Math.cos(turn) * side,
        z + Math.cos(turn) * off - Math.sin(turn) * side,
      ];
      const put = (surface: any, size: [number, number, number], rise: number, off: number) => {
        const [px, pz] = at(off);
        to.box(surface, size, px, y + rise, pz, [0, turn, 0]);
      };
      const frame = kit.paint('paper');
      put(frame, [w + 0.1, h + 0.1, 0.05], -0.05, 0.01);
      put(glass, [w, h, 0.05], 0, 0.025);
      put(frame, [0.03, h, 0.03], 0, 0.05);
      put(frame, [w, 0.03, 0.03], h / 2 - 0.015, 0.05);
      put(kit.paint('wood'), [w + 0.18, 0.05, 0.12], -0.09, 0.04);
      const pane = new THREE.PlaneGeometry(w, h);
      pane.rotateY(turn);
      const [px, pz] = at(0.054);
      pane.translate(px, y + h / 2, pz);
      const made = new THREE.Mesh(pane, warmth);
      made.visible = false;
      made.raycast = () => {};
      to.parent.add(made);
      panes.push(made);
    },
    warm(amount: number) {
      warmth.opacity = Math.min(1, Math.max(0, amount)) * 0.92;
      for (const pane of panes) pane.visible = amount > 0.004;
    },
  };
}

/** A pitched roof along x with rows of shingles, its gables and the boards under it. */
function gable(kit: PlaceKit, to: Joiner, width: number, high: number, colour: PlacePaint) {
  const { THREE } = kit;
  const half = DEPTH / 2;
  const slope = Math.atan2(high, half);
  const long = Math.hypot(high, half) + 0.16;
  const rows = 4;
  const row = long / rows;
  for (const side of [1, -1]) {
    // From the ridge down; each row lies on the one below it.
    const lay = (
      surface: any,
      w: number,
      from: number,
      length: number,
      thick: number,
      up: number
    ) => {
      const shape = new THREE.BoxGeometry(w, thick, length);
      shape.translate(0, up + thick / 2, side * (from + length / 2));
      to.add(surface, shape, 0, high, half, [side * slope, 0, 0]);
    };
    lay(kit.paint('wood', true), width + 0.16, 0, long - 0.03, 0.04, 0);
    for (let index = 0; index < rows; index += 1) {
      lay(kit.paint(colour), width + 0.2, index * row, row + 0.03, 0.05, 0.075 - index * 0.012);
    }
  }
  // Rafters, for when it stands open.
  for (let index = 0; index < 4; index += 1) {
    const x = (index - 1.5) * (width / 4);
    for (const side of [1, -1]) {
      const rafter = new THREE.BoxGeometry(0.06, 0.05, long - 0.22);
      rafter.translate(0, -0.02, side * (long / 2 - 0.06));
      to.add(kit.paint('bark', true), rafter, x, high, half, [side * slope, 0, 0]);
    }
  }
  to.box(kit.paint('bark'), [width + 0.24, 0.07, 0.13], 0, high + 0.1, half);
  const shape = new THREE.Shape([
    new THREE.Vector2(-half, 0),
    new THREE.Vector2(half, 0),
    new THREE.Vector2(0, high),
  ]);
  for (const side of [-1, 1]) {
    const wall = new THREE.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false });
    wall.translate(0, 0, -THICK / 2);
    to.add(kit.paint('wood'), wall, side * (width / 2 - THICK / 2), 0, half, [0, Math.PI / 2, 0]);
  }
}

/** Beams under a flat roof, thin enough to lie on the walls. */
function beamsUnder(kit: PlaceKit, to: Joiner, width: number) {
  for (let index = 0; index < 5; index += 1) {
    const x = (index - 2) * (width / 5.4);
    to.box(kit.paint('bark', true), [0.07, 0.05, DEPTH - 0.3], x, -0.05, DEPTH / 2);
  }
}

/** A flat roof with an edge around it, for what stands on top. */
function flat(kit: PlaceKit, to: Joiner, width: number, colour: PlacePaint) {
  const half = DEPTH / 2;
  beamsUnder(kit, to, width);
  to.box(kit.paint('wood', true), [width + 0.1, 0.05, DEPTH + 0.1], 0, 0, half);
  to.box(kit.paint(colour), [width + 0.2, 0.1, DEPTH + 0.2], 0, 0.05, half);
  for (const side of [-1, 1]) {
    to.box(kit.paint('bark'), [0.09, 0.09, DEPTH + 0.2], side * (width / 2 + 0.055), 0.15, half);
    to.box(kit.paint('bark'), [width + 0.02, 0.09, 0.09], 0, 0.15, half + side * (half + 0.055));
  }
}

/** Walls, look and landmark of each kind with an inside. */
const LOOKS: Record<
  Exclude<Kind, 'lighthouse' | 'post'>,
  { wall: PlacePaint; trim: PlacePaint; height: number }
> = {
  cabin: { wall: 'wood', trim: 'bark', height: 2.3 },
  workshop: { wall: 'slate', trim: 'ink', height: 2.1 },
  sawmill: { wall: 'accent', trim: 'paper', height: 3 },
  printworks: { wall: 'paper', trim: 'slate', height: 2.8 },
  station: { wall: 'leaf', trim: 'paper', height: 3.2 },
  clubhouse: { wall: 'foam', trim: 'slate', height: 2.7 },
  observatory: { wall: 'stone', trim: 'paper', height: 2.7 },
};

/** The roof of a kind and what makes it known from the sea. The roof turns with the lid. */
function crown(kit: PlaceKit, kind: Kind, width: number, lid: Joiner, yard: Joiner, glass: any) {
  const { THREE } = kit;
  const half = DEPTH / 2;
  const side = width / 2;
  const { paint } = kit;
  if (kind === 'cabin') {
    gable(kit, lid, width, 0.8, 'accent');
    // Outside the gable, so that the roof opens past it.
    const x = -side - 0.31;
    yard.box(paint('stone'), [0.38, 1.6, 0.5], x, -0.4, -0.5);
    yard.box(paint('stone'), [0.28, 1, 0.34], x, 1.2, -0.5);
    yard.box(paint('ink'), [0.36, 0.08, 0.42], x, 2.16, -0.5);
    for (const [at, up] of [
      [0, 0],
      [0.2, 0],
      [0.1, 0.16],
    ]) {
      yard.rod(paint('bark'), [0.085, 0.085, 0.42, 7], side + 0.08, 0.1 + up, -0.9 + at, [
        0,
        0,
        -Math.PI / 2,
      ]);
    }
  } else if (kind === 'workshop') {
    beamsUnder(kit, lid, width);
    lid.box(paint('wood', true), [width + 0.06, 0.05, DEPTH + 0.06], 0, 0, half);
    lid.box(paint('ink'), [width + 0.16, 0.06, DEPTH + 0.16], 0, 0.05, half);
    const pitch = width / 3;
    for (let index = 0; index < 3; index += 1) {
      const tooth = new THREE.Shape([
        new THREE.Vector2(0, 0),
        new THREE.Vector2(pitch, 0),
        new THREE.Vector2(0, 0.62),
      ]);
      const left = -side + index * pitch;
      lid.add(
        paint('paper'),
        new THREE.ExtrudeGeometry(tooth, { depth: DEPTH, bevelEnabled: false }),
        left,
        0.11,
        0
      );
      const slope = Math.atan2(0.62, pitch);
      const long = Math.hypot(0.62, pitch);
      lid.add(
        paint('slate'),
        new THREE.BoxGeometry(long + 0.08, 0.05, DEPTH + 0.14),
        left + pitch / 2 + 0.02,
        0.45,
        half,
        [0, 0, -slope]
      );
      lid.box(glass, [0.04, 0.4, DEPTH - 0.24], left - 0.01, 0.2, half);
    }
    // A cog over the door.
    const cog = new THREE.CylinderGeometry(0.26, 0.26, 0.08, 16).rotateX(Math.PI / 2);
    lid.add(paint('accent'), cog, 0, 0.46, DEPTH + 0.1);
    for (let index = 0; index < 8; index += 1) {
      const turn = (index / 8) * Math.PI * 2;
      lid.add(
        paint('accent'),
        new THREE.BoxGeometry(0.11, 0.12, 0.08),
        Math.sin(turn) * 0.29,
        0.46 + Math.cos(turn) * 0.29,
        DEPTH + 0.1,
        [0, 0, -turn]
      );
    }
    const hub = new THREE.CylinderGeometry(0.1, 0.1, 0.1, 10).rotateX(Math.PI / 2);
    lid.add(paint('ink'), hub, 0, 0.46, DEPTH + 0.12);
  } else if (kind === 'sawmill') {
    gable(kit, lid, width, 0.95, 'slate');
    // The blade stands in the ridge.
    const teeth = 18;
    const blade = new THREE.Shape();
    for (let index = 0; index < teeth; index += 1) {
      const turn = (index / teeth) * Math.PI * 2;
      const next = ((index + 0.75) / teeth) * Math.PI * 2;
      blade[index ? 'lineTo' : 'moveTo'](Math.cos(turn) * 0.6, Math.sin(turn) * 0.6);
      blade.lineTo(Math.cos(next) * 0.74, Math.sin(next) * 0.74);
    }
    const disc = new THREE.ExtrudeGeometry(blade, { depth: 0.07, bevelEnabled: false });
    lid.add(paint('paper'), disc, 0, 1.2, half - 0.035);
    const hub = new THREE.CylinderGeometry(0.17, 0.17, 0.14, 10).rotateX(Math.PI / 2);
    lid.add(paint('ink'), hub, 0, 1.36, half);
    // Logs beside the wall.
    const log = (x: number, y: number) => {
      const turned: Turn = [Math.PI / 2, 0, 0];
      yard.rod(paint('bark'), [0.15, 0.15, 1.3, 8], x, y, -1.15, turned);
      yard.rod(paint('wood'), [0.115, 0.115, 1.34, 8], x, y, -1.17, turned);
    };
    log(side + 0.2, 0.15);
    log(side + 0.2, 0.43);
    log(-side - 0.2, 0.15);
  } else if (kind === 'printworks') {
    flat(kit, lid, width, 'slate');
    // A spool of filament, as big as a water tank.
    const across: Turn = [0, 0, Math.PI / 2];
    const x = 0.35;
    for (const off of [-0.42, 0.42]) {
      lid.add(
        paint('ink'),
        new THREE.CylinderGeometry(0.62, 0.62, 0.08, 18),
        x + off,
        0.85,
        half,
        across
      );
      lid.box(paint('bark'), [0.12, 0.6, 0.2], x + off * 1.3, 0.14, half);
    }
    lid.add(paint('accent'), new THREE.CylinderGeometry(0.5, 0.5, 0.78, 18), x, 0.85, half, across);
    for (const off of [-0.26, 0, 0.26]) {
      lid.add(paint('accent'), new THREE.TorusGeometry(0.5, 0.035, 5, 18), x + off, 0.85, half, [
        0,
        Math.PI / 2,
        0,
      ]);
    }
    lid.add(paint('paper'), new THREE.CylinderGeometry(0.14, 0.14, 1.1, 10), x, 0.85, half, across);
    lid.rod(paint('accent'), [0.035, 0.035, 0.74, 6], x, 0.14, half + 0.48);
    yard.rod(paint('stone'), [0.2, 0.14, 2.6, 9], -side - 0.24, -0.3, -0.95);
    yard.rod(paint('accent'), [0.165, 0.16, 0.16, 9], -side - 0.24, 1.98, -0.95);
  } else if (kind === 'station') {
    flat(kit, lid, width, 'ink');
    // A dish that listens.
    const x = -0.65;
    lid.rod(paint('stone'), [0.12, 0.07, 0.5, 8], x, 0.14, half);
    const dish = new THREE.SphereGeometry(0.62, 14, 5, 0, Math.PI * 2, 0, 0.95).rotateX(Math.PI);
    dish.translate(0, 0.62, 0);
    const back = dish.clone();
    // The same bowl seen from behind.
    const corners = back.index.array;
    for (let index = 0; index < corners.length; index += 3) {
      [corners[index], corners[index + 1]] = [corners[index + 1], corners[index]];
    }
    const tilt: Turn = [0.85, 0, 0.35];
    lid.add(paint('paper'), dish, x, 0.62, half, tilt);
    lid.add(paint('foam'), back, x, 0.62, half, tilt);
    const horn = new THREE.CylinderGeometry(0.02, 0.02, 0.5, 5).translate(0, 0.25, 0);
    lid.add(paint('ink'), horn, x, 0.62, half, tilt);
    lid.add(
      paint('accent'),
      new THREE.SphereGeometry(0.07, 8, 6).translate(0, 0.52, 0),
      x,
      0.62,
      half,
      tilt
    );
    lid.box(paint('stone'), [0.5, 0.3, 0.42], 0.75, 0.14, half - 0.3);
    lid.box(paint('ink'), [0.38, 0.16, 0.02], 0.75, 0.2, half - 0.08);
    // The mast has its feet on the ground.
    const [mx, mz] = [side + 0.3, -0.9];
    const feet = [0, 1, 2].map((index) => {
      const turn = (index / 3) * Math.PI * 2 + 0.5;
      return [Math.cos(turn), Math.sin(turn)];
    });
    for (const [fx, fz] of feet) {
      yard.rod(paint('ink'), [0.028, 0.022, 3.1, 5], mx + fx * 0.17, -0.2, mz + fz * 0.17, [
        -fz * 0.05,
        0,
        fx * 0.05,
      ]);
    }
    for (let level = 0; level < 6; level += 1) {
      const wide = 0.17 - level * 0.024;
      yard.rod(
        paint(level % 2 ? 'accent' : 'paper'),
        [wide, wide, 0.05, 3],
        mx,
        0.4 + level * 0.44,
        mz,
        [0, -0.5 + Math.PI / 2, 0]
      );
    }
    yard.add(paint('accent'), new THREE.SphereGeometry(0.09, 8, 6), mx, 2.98, mz);
    for (const [index, long] of [0.55, 0.4].entries()) {
      yard.add(paint('ink'), new THREE.BoxGeometry(long, 0.03, 0.03), mx, 2.4 + index * 0.24, mz);
    }
  } else if (kind === 'clubhouse') {
    gable(kit, lid, width, 0.7, 'slate');
    // An awning in stripes over the door side.
    const stripes = 10;
    const wide = (width + 0.1) / stripes;
    for (let index = 0; index < stripes; index += 1) {
      lid.add(
        paint(index % 2 ? 'accent' : 'paper'),
        new THREE.BoxGeometry(wide, 0.04, 0.46).translate(0, 0, 0.23),
        -width / 2 - 0.05 + (index + 0.5) * wide,
        -0.02,
        DEPTH + 0.02,
        [0.42, 0, 0]
      );
    }
    // A cup on the ridge.
    lid.box(paint('wood'), [0.3, 0.14, 0.3], 0, 0.8, half);
    cup(kit, lid, 0, 0.94, half, 1.35);
    // The flag has its own pole beside it.
    const [px, pz] = [-side - 0.3, -0.3];
    yard.rod(paint('paper'), [0.045, 0.035, 3.1, 8], px, -0.2, pz);
    yard.add(paint('accent'), new THREE.SphereGeometry(0.075, 10, 8), px, 2.94, pz);
    const cloth = new THREE.PlaneGeometry(0.95, 0.56, 8, 1);
    const points = cloth.attributes.position;
    for (let index = 0; index < points.count; index += 1) {
      const x = points.getX(index);
      points.setZ(index, Math.sin(x * 6) * 0.07 * (x + 0.5));
    }
    cloth.computeVertexNormals();
    // Seen from both sides without a material of its own.
    const reverse = cloth.clone();
    const corners = reverse.index.array;
    for (let index = 0; index < corners.length; index += 3) {
      [corners[index], corners[index + 1]] = [corners[index + 1], corners[index]];
    }
    const pole = new THREE.Group();
    pole.position.set(px, 2.58, pz);
    yard.parent.add(pole);
    const banner = joiner(kit, pole);
    banner.add(paint('accent'), cloth, 0.5);
    banner.add(paint('accent'), reverse, 0.5, 0, -0.004);
    banner.done();
    kit.flags.push(pole);
  } else {
    flat(kit, lid, width, 'stone');
    lid.rod(paint('paper'), [0.96, 0.96, 0.22, 16], 0, 0.14, half);
    const dome = new THREE.SphereGeometry(0.93, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    lid.add(paint('slate'), dome, 0, 0.36, half);
    // The slit, with the telescope looking out of it.
    for (let index = 0; index < 6; index += 1) {
      const turn = 0.12 + index * 0.23;
      lid.add(
        paint('ink'),
        new THREE.BoxGeometry(0.34, 0.05, 0.25),
        0,
        0.36 + Math.cos(turn) * 0.93,
        half + Math.sin(turn) * 0.93,
        [turn, 0, 0]
      );
    }
    const aim: Turn = [0.75, 0, 0];
    lid.add(
      paint('paper'),
      new THREE.CylinderGeometry(0.13, 0.13, 0.8, 10).translate(0, 1.05, 0),
      0,
      0.36,
      half,
      aim
    );
    lid.add(
      paint('accent'),
      new THREE.CylinderGeometry(0.16, 0.16, 0.12, 10).translate(0, 1.45, 0),
      0,
      0.36,
      half,
      aim
    );
  }
}

/** A cup with two handles. */
function cup(kit: PlaceKit, to: Joiner, x: number, y: number, z: number, scale = 1) {
  const { THREE } = kit;
  const gold = kit.paint('accent', true);
  const s = scale;
  to.rod(gold, [0.1 * s, 0.05 * s, 0.05 * s, 10], x, y, z);
  to.rod(gold, [0.025 * s, 0.025 * s, 0.1 * s, 8], x, y + 0.04 * s, z);
  to.rod(gold, [0.05 * s, 0.13 * s, 0.17 * s, 12], x, y + 0.13 * s, z);
  to.rod(kit.paint('bark', true), [0.11 * s, 0.11 * s, 0.006, 12], x, y + 0.297 * s, z);
  for (const side of [-1, 1]) {
    to.add(
      gold,
      new THREE.TorusGeometry(0.06 * s, 0.014 * s, 5, 10),
      x + side * 0.125 * s,
      y + 0.225 * s,
      z
    );
  }
}

/** Rows of places to stand on: one for a few things, two for more. */
function layOut(count: number, width: number) {
  const inner = width - 2 * THICK;
  const line = (many: number, y: number, z: number, most: number) => {
    const gap = Math.min(most, inner / many);
    return Array.from({ length: many }, (_, at) => ({ x: (at - (many - 1) / 2) * gap, y, z }));
  };
  if (count <= 3) return { back: line(count, 0.3, BACK + 0.95, 0.88), front: [] };
  const behind = Math.ceil(count / 2);
  return {
    back: line(behind, 0.42, BACK + 0.45, 0.9),
    front: line(count - behind, 0.12, BACK + 1.38, 0.9),
  };
}

/** Floor, bench, plinths and the small things that make it lived in. */
function furnishRoom(kit: PlaceKit, kind: Kind, width: number, count: number, inside: any) {
  const { THREE } = kit;
  const to = joiner(kit, inside);
  const indoors = (name: PlacePaint) => kit.paint(name, true);
  const inner = width - 2 * THICK;
  const depth = DEPTH - THICK;
  const boards = 7;
  for (let index = 0; index < boards; index += 1) {
    const deep = depth / boards;
    to.box(
      indoors('wood'),
      [inner, 0.03, deep - 0.018],
      0,
      FLOOR,
      BACK + THICK + (index + 0.5) * deep
    );
  }
  // Panelled walls: pale above, boards below.
  const wainscot = 0.4;
  const line = (w: number, x: number, z: number, turn: number) => {
    to.box(indoors('paper'), [w, WALL - 0.02, 0.02], x, FLOOR, z, [0, turn, 0]);
    to.box(indoors('wood'), [w, wainscot, 0.035], x, FLOOR, z, [0, turn, 0]);
    to.box(indoors('bark'), [w, 0.035, 0.055], x, FLOOR + wainscot, z, [0, turn, 0]);
  };
  line(inner, 0, BACK + THICK + 0.01, 0);
  const middle = BACK + THICK / 2 + DEPTH / 2;
  for (const side of [-1, 1]) line(depth, side * (inner / 2 - 0.01), middle, Math.PI / 2);

  const { back, front } = layOut(count, width);
  const ground = FLOOR + 0.03;
  if (front.length) {
    const deep = 0.6;
    const z = back[0].z;
    to.box(indoors('wood'), [inner - 0.06, 0.05, deep], 0, ground + 0.37, z);
    to.box(indoors('bark'), [inner - 0.16, 0.06, 0.04], 0, ground + 0.31, z + deep / 2 - 0.06);
    for (const x of [-inner / 2 + 0.12, 0, inner / 2 - 0.12]) {
      to.box(indoors('bark'), [0.07, 0.37, 0.07], x, ground, z + deep / 2 - 0.06);
    }
    // A runner of carpet down the front.
    to.box(indoors('slate'), [inner - 0.2, 0.012, 0.7], 0, ground, front[0].z);
    for (const { x, z: at } of front) {
      to.rod(indoors('paper'), [0.29, 0.27, 0.12, 8], x, ground, at, [0, Math.PI / 8, 0]);
    }
  } else {
    const z = back[0].z;
    to.box(indoors('accent'), [inner - 0.4, 0.012, 1.15], 0, ground, z);
    to.box(indoors('paper'), [inner - 0.55, 0.016, 1], 0, ground, z);
    to.box(indoors('slate'), [inner - 0.65, 0.02, 0.9], 0, ground, z);
    for (const { x } of back) {
      to.rod(indoors('bark'), [0.24, 0.2, 0.24, 8], x, ground, z, [0, Math.PI / 8, 0]);
      to.rod(indoors('wood'), [0.33, 0.33, 0.06, 8], x, ground + 0.24, z, [0, Math.PI / 8, 0]);
    }
  }

  // High on the side walls, where nothing is behind it.
  const ledge = (side: number) => {
    const x = side * (inner / 2 - 0.09);
    // Between the rows, or in front of the only one.
    const z = front.length ? BACK + 0.93 : FRONT - 0.32;
    to.box(indoors('bark'), [0.14, 0.03, 0.46], x, FLOOR + 0.62, z);
    return { x, y: FLOOR + 0.65, z };
  };
  const [left, right] = [ledge(-1), ledge(1)];
  const colours: PlacePaint[] = ['accent', 'slate', 'leaf', 'bark'];
  const books = ({ x, y, z }: typeof left) => {
    for (let index = 0; index < 6; index += 1) {
      const tall = 0.15 + ((index * 7) % 4) * 0.018;
      to.box(indoors(colours[index % 4]), [0.1, tall, 0.045], x, y, z - 0.14 + index * 0.052);
    }
  };
  const pots = ({ x, y, z }: typeof left) => {
    for (const [index, off] of [-0.18, 0, 0.18].entries()) {
      to.rod(indoors(colours[index]), [0.045, 0.055, 0.12, 8], x, y, z + off);
    }
  };
  if (kind === 'cabin' || kind === 'observatory') {
    books(left);
    to.rod(indoors('accent'), [0.05, 0.065, 0.1, 8], right.x, right.y, right.z);
    to.add(
      indoors('leaf'),
      new THREE.IcosahedronGeometry(0.1, 0),
      right.x,
      right.y + 0.16,
      right.z
    );
  } else if (kind === 'printworks') {
    for (const each of [left, right]) {
      for (const [index, off] of [-0.17, 0.05].entries()) {
        const turned: Turn = [Math.PI / 2, 0, 0];
        const at = each.z + off;
        const colour = colours[(index + (each === left ? 0 : 1)) % 3];
        to.rod(indoors(colour), [0.055, 0.055, 0.1, 10], each.x, each.y + 0.075, at, turned);
        to.rod(indoors('ink'), [0.075, 0.075, 0.015, 10], each.x, each.y + 0.075, at, turned);
        to.rod(indoors('ink'), [0.075, 0.075, 0.015, 10], each.x, each.y + 0.075, at + 0.1, turned);
      }
    }
  } else if (kind === 'clubhouse') {
    for (const off of [-0.17, 0.12]) cup(kit, to, left.x, left.y, left.z + off, 0.5);
    books(right);
  } else if (kind === 'station') {
    to.box(indoors('ink'), [0.12, 0.2, 0.34], left.x, left.y, left.z);
    for (const off of [-0.1, 0, 0.1]) {
      to.box(indoors('accent'), [0.02, 0.04, 0.04], left.x + 0.065, left.y + 0.08, left.z + off);
    }
    pots(right);
  } else {
    pots(left);
    to.box(indoors('accent'), [0.11, 0.12, 0.28], right.x, right.y, right.z);
    to.box(indoors('ink'), [0.03, 0.03, 0.16], right.x, right.y + 0.14, right.z);
  }
  to.done();
  return [...back, ...front].map(({ x, y, z }) => ({ x, y: ground + y, z }));
}

/** Lighthouse, with the keeper's shed at its foot. */
function buildLighthouse(kit: PlaceKit, group: any, panes: ReturnType<typeof glazier>) {
  const { THREE, paint } = kit;
  const to = joiner(kit, group);
  to.rod(paint('stone'), [0.86, 0.74, 0.62, 9], 0, -0.4);
  const tower = (from: number, h: number, colour: PlacePaint) => {
    const wide = (y: number) => 0.52 - (y / 2.4) * 0.19;
    to.rod(paint(colour), [wide(from), wide(from + h), h, 14], 0, 0.2 + from);
  };
  for (let band = 0; band < 5; band += 1) tower(band * 0.48, 0.48, band % 2 ? 'accent' : 'paper');
  to.rod(paint('ink'), [0.36, 0.52, 0.1, 14], 0, 2.58);
  for (let post = 0; post < 10; post += 1) {
    const turn = (post / 10) * Math.PI * 2;
    to.rod(
      paint('ink'),
      [0.014, 0.014, 0.2, 4],
      Math.cos(turn) * 0.48,
      2.68,
      Math.sin(turn) * 0.48
    );
  }
  to.add(paint('ink'), new THREE.TorusGeometry(0.48, 0.016, 5, 20), 0, 2.88, 0, [
    Math.PI / 2,
    0,
    0,
  ]);
  to.rod(kit.lamp(0xffe2a0), [0.25, 0.25, 0.42, 10], 0, 2.68);
  for (let post = 0; post < 5; post += 1) {
    const turn = (post / 5) * Math.PI * 2;
    to.rod(
      paint('ink'),
      [0.016, 0.016, 0.42, 4],
      Math.cos(turn) * 0.26,
      2.68,
      Math.sin(turn) * 0.26
    );
  }
  to.rod(paint('accent'), [0.38, 0.05, 0.34, 10], 0, 3.1);
  to.add(paint('ink'), new THREE.SphereGeometry(0.06, 8, 6), 0, 3.48);
  // The shed, and its door to the sea.
  to.box(paint('stone'), [0.8, 0.5, 0.72], 0.72, -0.4, 0.12);
  to.box(paint('paper'), [0.7, 0.62, 0.62], 0.72, 0.1, 0.12);
  for (const side of [-1, 1]) {
    to.add(
      paint('accent'),
      new THREE.BoxGeometry(0.82, 0.05, 0.48).translate(0, 0, side * 0.2),
      0.72,
      0.93,
      0.12,
      [side * 0.62, 0, 0]
    );
  }
  to.box(paint('paper'), [0.66, 0.16, 0.3], 0.72, 0.68, 0.12);
  panes.window(to, 0.24, 0.24, 0.82, 0.3, 0.43);
  panes.window(to, 0.16, 0.26, 0, 1.3, 0.415);
  to.box(paint('ink'), [0.26, 0.5, 0.06], 0, 0.22, 0.49, [-0.08, 0, 0]);
  to.done();

  const light = 2.89;
  kit.glow(group, 0, light, 0, 5.5, 5);
  const turning = new THREE.Group();
  turning.position.y = light;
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
    const ray = new THREE.Mesh(cone, kit.shaft);
    ray.raycast = () => {};
    turning.add(ray);
  }
  kit.beams.push(turning);
  group.add(turning);
}

/** A post office of one room, with its mailbox out in front. */
function buildPost(kit: PlaceKit, group: any, panes: ReturnType<typeof glazier>) {
  const { THREE, paint } = kit;
  const to = joiner(kit, group);
  const z = -0.42;
  to.box(paint('stone'), [1.56, 0.5, 1.2], 0, -0.4, z);
  to.box(paint('slate'), [1.4, 0.95, 1.04], 0, 0.1, z);
  for (const x of [-0.7, 0.7]) {
    for (const off of [-0.52, 0.52]) to.box(paint('paper'), [0.1, 0.97, 0.1], x, 0.1, z + off);
  }
  const roof = new THREE.ConeGeometry(1.17, 0.68, 4).rotateY(Math.PI / 4);
  roof.scale(1, 1, 0.8);
  to.add(paint('accent'), roof, 0, 1.39, z);
  to.box(paint('ink'), [0.16, 0.16, 0.16], 0, 1.62, z);
  panes.window(to, 0.34, 0.36, -0.36, 0.5, z + 0.52);
  panes.window(to, 0.34, 0.34, 0.7, 0.5, z, Math.PI / 2);
  to.box(paint('ink'), [0.34, 0.68, 0.05], 0.3, 0.1, z + 0.52);
  // An envelope for a sign, up on the roof.
  to.box(paint('paper'), [0.72, 0.46, 0.06], 0, 1.14, z + 0.5);
  for (const side of [-1, 1]) {
    to.add(
      paint('accent'),
      new THREE.BoxGeometry(0.4, 0.035, 0.02),
      side * 0.165,
      1.47,
      z + 0.535,
      [0, 0, side * 0.62]
    );
  }
  // The mailbox.
  const [x, front] = [-0.42, 0.66];
  to.rod(paint('bark'), [0.055, 0.05, 0.68, 7], x, -0.2, front);
  to.box(paint('accent'), [0.3, 0.17, 0.5], x, 0.46, front);
  to.add(
    paint('accent'),
    new THREE.CylinderGeometry(0.149, 0.149, 0.5, 12).rotateX(Math.PI / 2),
    x,
    0.63,
    front
  );
  to.box(paint('ink'), [0.2, 0.03, 0.02], x, 0.62, front + 0.25);
  to.box(paint('paper'), [0.025, 0.26, 0.03], x + 0.165, 0.55, front + 0.02);
  to.box(paint('paper'), [0.025, 0.09, 0.14], x + 0.165, 0.76, front + 0.07);
  to.done();
  kit.glow(group, -0.36, 0.7, z + 0.72, 1.4);
}

const ease = (value: number) => {
  const share = Math.min(1, Math.max(0, value));
  return share * share * (3 - 2 * share);
};

export function buildPlace(kit: PlaceKit, place: WorldPlace): BuiltPlace {
  const { THREE, paint } = kit;
  const { kind } = place;
  const group = new THREE.Group();
  const panes = glazier(kit);
  const count = Math.min(MOST_ITEMS, place.items?.length ?? 0);
  const radius = placeRadius(kind, count);
  const warm = panes.warm;
  if (kind === 'lighthouse' || kind === 'post') {
    (kind === 'post' ? buildPost : buildLighthouse)(kit, group, panes);
    const height = kind === 'post' ? 2.1 : 3.9;
    return { group, open: () => {}, warm, stands: [], room: null, height, radius };
  }

  const look = LOOKS[kind];
  const width = widthOf(kind, count);
  const side = width / 2;
  const middle = BACK + DEPTH / 2;
  const shell = joiner(kit, group);
  // Down into the ground, which is not quite even.
  shell.box(paint('stone'), [width + 0.12, FLOOR + 0.5, DEPTH + 0.12], 0, -0.5, middle);
  const wall = paint(look.wall);
  const trim = paint(look.trim);
  shell.box(wall, [width, WALL, THICK], 0, FLOOR, BACK + THICK / 2);
  for (const each of [-1, 1]) {
    shell.box(wall, [THICK, WALL, DEPTH - THICK], each * (side - THICK / 2), FLOOR, middle);
    for (const z of [BACK + 0.03, FRONT - 0.05]) {
      shell.box(trim, [0.11, WALL, 0.11], each * (side - 0.03), FLOOR, z);
    }
    for (let index = 1; index < 5; index += 1) {
      const z = BACK + (index * DEPTH) / 5;
      shell.box(trim, [0.025, WALL, 0.035], each * (side + 0.008), FLOOR, z);
    }
    panes.window(shell, 0.42, 0.36, each * side, FLOOR + 0.42, middle, (each * Math.PI) / 2);
  }

  // The front hangs on its lower edge and folds down to a deck.
  const face = new THREE.Group();
  face.position.set(0, FLOOR + 0.02, FRONT);
  group.add(face);
  const leaf = joiner(kit, face);
  const across = width - 0.24;
  leaf.box(wall, [across, FRONT_HEIGHT, 0.05], 0, 0, -0.035);
  leaf.box(paint('wood', true), [across - 0.04, FRONT_HEIGHT - 0.04, 0.03], 0, 0.02, -0.075);
  for (let index = 1; index < 6; index += 1) {
    leaf.box(
      paint('bark', true),
      [across - 0.04, 0.014, 0.005],
      0,
      (index * FRONT_HEIGHT) / 6,
      -0.0925
    );
  }
  leaf.box(trim, [across, 0.06, 0.03], 0, FRONT_HEIGHT - 0.06, 0);
  for (const each of [-1, 1]) {
    leaf.box(trim, [0.05, FRONT_HEIGHT, 0.03], each * 0.3, 0, 0);
    panes.window(leaf, 0.44, 0.38, each * (across / 4 + 0.13), 0.4, -0.01);
  }
  leaf.box(paint(look.wall === 'accent' ? 'ink' : 'accent'), [0.5, 0.78, 0.035], 0, 0, 0);
  leaf.box(trim, [0.58, 0.05, 0.04], 0, 0.78, 0);
  leaf.add(paint('paper'), new THREE.SphereGeometry(0.03, 6, 5), 0.17, 0.38, 0.03);
  leaf.done();
  kit.glow(face, across / 4 + 0.13, 0.6, 0.18, 1.5);

  // The roof turns on the top edge of the back wall.
  const lid = new THREE.Group();
  lid.position.set(0, FLOOR + WALL, BACK);
  group.add(lid);
  const roof = joiner(kit, lid);
  crown(kit, kind, width, roof, shell, panes.glass);
  roof.done();
  shell.done();

  if (count === 0) {
    return { group, open: () => {}, warm, stands: [], room: null, height: look.height, radius };
  }
  const inside = new THREE.Group();
  inside.visible = false;
  group.add(inside);
  const stands = furnishRoom(kit, kind, width, count, inside).map(({ x, y, z }) => {
    const stand = new THREE.Group();
    stand.position.set(x, y, z);
    inside.add(stand);
    return stand;
  });
  return {
    group,
    open(amount) {
      inside.visible = amount > 0.001;
      lid.rotation.x = -ease(amount / 0.8) * 1.95;
      face.rotation.x = ease((amount - 0.25) / 0.75) * (Math.PI / 2);
    },
    warm,
    stands,
    room: {
      x: 0,
      y: FLOOR + WALL / 2,
      z: middle,
      width: width - 2 * THICK,
      depth: DEPTH - THICK,
      height: WALL,
    },
    height: look.height,
    radius,
  };
}

/** Puts a thing on its stand: a still of its model, its picture, or a shape that stands for it. */
export function showItem(kit: PlaceKit, item: WorldItem, stand: any): void {
  const { THREE } = kit;
  const indoors = (name: PlacePaint) => kit.paint(name, true);
  if (item.model && item.poster) {
    kit.picture(item.poster, (map) => {
      // The model itself can have been quicker.
      if (stand.children.length) return map.dispose();
      const surface = new THREE.SpriteMaterial({ map, alphaTest: 0.05 });
      const still = new THREE.Sprite(surface);
      const wide = ITEM_SIZE * 1.75;
      still.scale.set(wide, (wide * map.image.height) / map.image.width, 1);
      still.position.y = ITEM_SIZE * 0.54;
      stand.add(still);
    });
    return;
  }
  const made = new THREE.Group();
  stand.add(made);
  const to = joiner(kit, made);
  if (item.image) {
    made.rotation.x = -0.2;
    const [w, h] = [ITEM_SIZE * 0.98, ITEM_SIZE * 0.76];
    to.box(indoors('bark'), [w, h, 0.035], 0, 0.05);
    to.box(indoors('paper'), [w - 0.05, h - 0.05, 0.01], 0, 0.075, 0.018);
    to.box(indoors('wood'), [w * 0.8, 0.05, 0.12], 0, 0, 0.01);
    to.box(indoors('wood'), [0.05, h * 0.8, 0.025], 0, 0, -0.1, [0.25, 0, 0]);
    const [pw, ph] = [w - 0.09, h - 0.09];
    kit.picture(item.image, (map) => {
      const ratio = map.image.width / map.image.height / (pw / ph);
      map.repeat.set(Math.min(1, 1 / ratio), Math.min(1, ratio));
      map.offset.set((1 - map.repeat.x) / 2, (1 - map.repeat.y) / 2);
      const print = new THREE.MeshStandardMaterial({ map, roughness: 0.7 });
      const face = kit.mesh(new THREE.PlaneGeometry(pw, ph), print, 0, 0.05 + h / 2, 0.025);
      face.castShadow = false;
      made.add(face);
    });
  } else if (item.shape === 'book') {
    // Open on a lectern, leaning to whoever looks.
    to.box(indoors('bark'), [0.4, 0.05, 0.3]);
    const lean: Turn = [0.65, 0, 0];
    to.add(indoors('bark'), new THREE.BoxGeometry(0.44, 0.03, 0.36), 0, 0.17, 0, lean);
    to.box(indoors('bark'), [0.06, 0.14, 0.06], 0, 0.03, -0.03);
    for (const side of [-1, 1]) {
      const page = (surface: any, w: number, d: number, up: number) =>
        to.add(
          surface,
          new THREE.BoxGeometry(w, 0.025, d).translate((side * w) / 2, up, 0).rotateZ(side * 0.13),
          0,
          0.18,
          0.005,
          lean
        );
      page(indoors('accent'), 0.225, 0.32, 0.014);
      page(indoors('paper'), 0.205, 0.29, 0.036);
      for (const off of [-0.08, -0.03, 0.02, 0.07]) {
        to.add(
          indoors('stone'),
          new THREE.BoxGeometry(0.13, 0.004, 0.014)
            .translate(side * 0.105, 0.051, off)
            .rotateZ(side * 0.13),
          0,
          0.18,
          0.005,
          lean
        );
      }
    }
  } else if (item.shape === 'trophy') {
    to.box(indoors('ink'), [0.24, 0.08, 0.24]);
    to.box(indoors('paper'), [0.12, 0.035, 0.01], 0, 0.022, 0.121);
    cup(kit, to, 0, 0.08, 0, 1.3);
  } else if (item.shape === 'medal') {
    // On a small stand, by its ribbon.
    to.box(indoors('bark'), [0.32, 0.05, 0.2]);
    to.box(indoors('paper'), [0.3, 0.42, 0.035], 0, 0.04, -0.05, [-0.14, 0, 0]);
    for (const side of [-1, 1]) {
      to.box(indoors('slate'), [0.05, 0.19, 0.012], side * 0.045, 0.25, -0.045, [
        -0.14,
        0,
        side * -0.22,
      ]);
    }
    const disc = new THREE.CylinderGeometry(0.1, 0.1, 0.03, 16).rotateX(Math.PI / 2);
    to.add(indoors('accent'), disc, 0, 0.2, -0.035, [-0.14, 0, 0]);
    const inner = new THREE.CylinderGeometry(0.065, 0.065, 0.04, 5).rotateX(Math.PI / 2);
    to.add(indoors('paper'), inner, 0, 0.2, -0.034, [-0.14, 0, 0]);
  } else {
    const span = ITEM_SIZE * 1.3;
    to.rod(indoors('wood'), [0.25, 0.23, 0.05, 9]);
    const land = kit.relief(item.seed ?? item.id, item.palette ?? 'warm', 6, span, 22);
    land.position.y = 0.05;
    made.add(land);
  }
  to.done();
}
