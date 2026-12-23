import type { Craft, Rig } from './world-pilot.js';
import type { WorldKit } from './world-vehicles.js';

/** Where the mast stands, and what hangs on it. Lengths are in world units; the bow is along x. */
const MAST = { x: 0.42, foot: 0.45, top: 3.5 };
/** The mainsail: a boom at its foot, and a gaff at its head that lifts the outer corner. */
const MAIN = { foot: 1.24, luff: 1.15, boom: 1.72, gaff: 1.2, lift: 0.95 };
/** The jib runs from the bowsprit to the mast. */
const JIB = { x: 2.02, y: 0.84, top: 3.0, foot: 1.42 };
/** How many pieces a sail is made of, along and up. */
const CLOTH = [7, 7];

/** Where the streamer flies, and the lamp that lights the way. */
export const MASTHEAD = { x: MAST.x, y: MAST.top + 0.06 };
export const BOW_LAMP = { x: 1.5, y: 1.0 };
/** How far round from the bow a light at the side shows: to just behind abeam. */
const SIDELIGHT = (112.5 * Math.PI) / 180;
/** How far each of them also shows across the bow, so that both are seen from right ahead. */
const ACROSS = 0.1;

type Point = [number, number, number];

const mix = (from: Point, to: Point, part: number): Point => [
  from[0] + (to[0] - from[0]) * part,
  from[1] + (to[1] - from[1]) * part,
  from[2] + (to[2] - from[2]) * part,
];

/** The four corners of a sail, by its two edges: at the mast or stay, and the free one. */
interface Edges {
  low: Point;
  high: Point;
  lowOut: Point;
  highOut: Point;
}

/** Where the corners of the mainsail are. */
export function mainEdges({ hoist, boom, reef }: Rig): Edges {
  const luff = MAIN.luff * hoist * (1 - 0.38 * reef);
  const lift = MAIN.lift * hoist;
  // The gaff sags off to leeward a little more than the boom.
  const gaff = boom * (1 + 0.16 * hoist);
  const reach = Math.cos(lift) * MAIN.gaff;
  return {
    low: [MAST.x, MAIN.foot, 0],
    high: [MAST.x, MAIN.foot + luff + 0.05, 0],
    lowOut: [MAST.x - Math.cos(boom) * MAIN.boom, MAIN.foot, Math.sin(boom) * MAIN.boom],
    highOut: [
      MAST.x - Math.cos(gaff) * reach,
      MAIN.foot + luff + 0.05 + Math.sin(lift) * MAIN.gaff,
      Math.sin(gaff) * reach,
    ],
  };
}

/** Where the corners of the jib are. It rolls up around its stay. */
export function jibEdges({ hoist, jib, reef }: Rig): Edges {
  const foot = JIB.foot * hoist * (1 - 0.35 * reef);
  const head: Point = [MAST.x + 0.05, JIB.top, 0];
  return {
    low: [JIB.x, JIB.y, 0],
    high: head,
    lowOut: [JIB.x - Math.cos(jib) * foot, JIB.y + foot * 0.2, Math.sin(jib) * foot],
    highOut: head,
  };
}

/**
 * A sail as cloth between its edges: it bellies out to leeward, and flaps from its free edge when
 * the wind doesn't fill it.
 */
function drape(
  into: Float32Array,
  { low, high, lowOut, highOut }: Edges,
  angle: number,
  { fill, flutter }: Rig,
  deep: number,
  time: number
) {
  const [along, up] = CLOTH;
  // Leeward is the side the sail lies on. Through the middle it goes flat and round the other way.
  const side = Math.min(1, Math.max(-1, angle / 0.09)) * fill * deep;
  const [outX, outZ] = [Math.sin(angle), Math.cos(angle)];
  const at = (column: number, row: number): Point => {
    const [u, v] = [column / along, row / up];
    const point = mix(mix(low, high, v), mix(lowOut, highOut, v), u);
    const chord = Math.hypot(lowOut[0] - low[0], lowOut[2] - low[2]);
    // Roundest a little ahead of the middle, and flat where it is tied.
    const belly =
      side * chord * Math.sin(Math.PI * u ** 0.8) * (0.35 + Math.sin(Math.PI * v) * 0.65);
    const flap =
      flutter * u * (1 - v * 0.5) * chord * 0.13 * Math.sin(time * 15 - u * 6 + v * 3.5) +
      flutter * u * chord * 0.05 * Math.sin(time * 23 + v * 8);
    point[0] += outX * belly + outX * flap;
    point[2] += outZ * belly + outZ * flap;
    return point;
  };
  let index = 0;
  const grid = Array.from({ length: (along + 1) * (up + 1) }, (_, each) =>
    at(each % (along + 1), Math.floor(each / (along + 1)))
  );
  for (let row = 0; row < up; row += 1) {
    for (let column = 0; column < along; column += 1) {
      const first = row * (along + 1) + column;
      const next = first + along + 1;
      for (const corner of [first, first + 1, next + 1, first, next + 1, next]) {
        into.set(grid[corner], index);
        index += 3;
      }
    }
  }
}

/** Lets the sun through the cloth of a sail, so that it glows from behind instead of going grey. */
export function letThrough(material: any) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: any, renderer: any) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      /* glsl */ `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        reflectedLight.directDiffuse += directionalLights[0].color * BRDF_Lambert(diffuseColor.rgb)
          * (0.12 + 0.55 * max(0.0, -dot(normal, directionalLights[0].direction)));
      #endif`
    );
  };
  material.customProgramCacheKey = () => `${key}|sail`;
  return material;
}

/**
 * A small gaff-rigged sailboat with a cabin, a bowsprit and a lamp at the bow. `trim` sets its
 * sails and tiller, and says whether anything about them has moved.
 */
export function buildSailboat(
  { THREE, mesh, paint, lamp, glow, signal, spill }: WorldKit,
  sailcloth: any
) {
  const boat = new THREE.Group();
  const still = new THREE.Group();

  // Half the hull's outline from stern to bow, at the keel, the waterline and the rail.
  const ribs = [-1.42, -0.98, -0.3, 0.42, 1.05, 1.55];
  const lines = [
    { y: -0.3, half: [0.06, 0.16, 0.24, 0.2, 0.09, 0], stem: 0.74 },
    { y: 0.14, half: [0.34, 0.5, 0.6, 0.51, 0.27, 0.01], stem: 0.92 },
    { y: 0.48, half: [0.42, 0.58, 0.67, 0.59, 0.36, 0.02], stem: 1 },
    { y: 0.6, half: [0.44, 0.6, 0.69, 0.62, 0.39, 0.03], stem: 1.02 },
  ];
  // The rail sweeps up to the bow, and a little to the stern.
  const sheer = (x: number, line: number) =>
    line > 0 ? (Math.max(0, x) ** 2 * 0.1 + Math.max(0, -x - 0.4) ** 2 * 0.09) * line * 0.5 : 0;
  const at = (line: number, rib: number, side: number) => [
    ribs[rib] * lines[line].stem,
    lines[line].y + sheer(ribs[rib], line),
    lines[line].half[rib] * side,
  ];
  const surface = (quads: number[][][], material: any) => {
    const geometry = new THREE.BufferGeometry();
    const points = quads.flatMap(([a, b, c, d]) => [...a, ...b, ...c, ...a, ...c, ...d]);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    still.add(mesh(geometry, material));
  };
  const strake = (line: number, material: any) => {
    const quads: number[][][] = [];
    for (const side of [-1, 1]) {
      for (let rib = 0; rib + 1 < ribs.length; rib += 1) {
        const quad = [
          at(line, rib, side),
          at(line, rib + 1, side),
          at(line + 1, rib + 1, side),
          at(line + 1, rib, side),
        ];
        quads.push(side > 0 ? quad : quad.reverse());
      }
    }
    quads.push([at(line, 0, 1), at(line + 1, 0, 1), at(line + 1, 0, -1), at(line, 0, -1)]);
    surface(quads, material);
  };
  strake(0, paint('accent'));
  strake(1, paint('slate'));
  strake(2, paint('paper'));
  const deck: number[][][] = [];
  for (let rib = 0; rib + 1 < ribs.length; rib += 1) {
    const low = (point: number[]) => [point[0], point[1] - 0.04, point[2]];
    deck.push([
      low(at(2, rib, 1)),
      low(at(2, rib + 1, 1)),
      low(at(2, rib + 1, -1)),
      low(at(2, rib, -1)),
    ]);
  }
  surface(deck, paint('wood'));

  const box = (w: number, h: number, d: number, material: any, x: number, y: number, z = 0) => {
    const made = mesh(new THREE.BoxGeometry(w, h, d), material, x, y + h / 2, z);
    still.add(made);
    return made;
  };
  /** A pole or a rope between two points. */
  const upright = new THREE.Vector3(0, 1, 0);
  const span = (made: any, from: Point, to: Point) => {
    const [start, end] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
    made.position.copy(start).add(end).multiplyScalar(0.5);
    end.sub(start);
    made.scale.y = Math.max(0.001, end.length());
    made.quaternion.setFromUnitVectors(upright, end.normalize());
    return made;
  };
  const pole = (radius: number, material: any, from: Point, to: Point, sides = 6) =>
    span(mesh(new THREE.CylinderGeometry(radius, radius, 1, sides), material), from, to);
  const rope = (from: Point, to: Point) => pole(0.009, paint('ink'), from, to, 3);

  // The keel, which shows when it heels, and the rudder behind it.
  box(1.25, 0.34, 0.09, paint('accent'), -0.2, -0.62);
  // A low cabin, with a hatch and round-cornered windows that are lit in the evening.
  const cabin = { x: -0.12, y: 0.44, long: 0.86, wide: 0.72, high: 0.4 };
  box(cabin.long, cabin.high, cabin.wide, paint('paper'), cabin.x, cabin.y);
  box(cabin.long + 0.1, 0.06, cabin.wide + 0.1, paint('accent'), cabin.x, cabin.y + cabin.high);
  box(0.34, 0.06, 0.34, paint('wood'), cabin.x - 0.2, cabin.y + cabin.high + 0.06);
  const glass = lamp();
  for (const side of [-1, 1]) {
    for (const along of [-0.26, 0, 0.26]) {
      box(0.16, 0.14, 0.03, glass, cabin.x + along, 0.63, side * (cabin.wide / 2 + 0.002));
    }
    // The benches in the cockpit.
    box(0.62, 0.1, 0.17, paint('bark'), -0.92, 0.5, side * 0.33);
  }
  box(0.03, 0.26, 0.24, paint('bark'), cabin.x - cabin.long / 2 - 0.01, 0.5);
  // Mast, bowsprit and the ropes that hold them.
  still.add(
    pole(0.042, paint('bark'), [MAST.x, MAST.foot, 0], [MAST.x, MAST.top, 0], 7),
    pole(0.035, paint('bark'), [1.2, 0.68, 0], [JIB.x + 0.06, JIB.y - 0.03, 0]),
    rope([JIB.x, JIB.y, 0], [MAST.x + 0.03, JIB.top + 0.06, 0]),
    rope([JIB.x, JIB.y - 0.04, 0], [1.42, 0.2, 0])
  );
  for (const side of [-1, 1]) {
    still.add(rope([MAST.x - 0.16, 0.6, side * 0.6], [MAST.x, 2.95, 0]));
    // Fenders, for the docks.
    const fender = mesh(new THREE.CapsuleGeometry(0.06, 0.14, 2, 7), paint('ink'), -0.5, 0.36);
    fender.position.z = side * 0.68;
    still.add(fender);
  }
  // Things that are used: a coil of rope, a crate and a life ring.
  const coil = mesh(new THREE.TorusGeometry(0.1, 0.035, 4, 9), paint('wood'), 0.86, 0.6);
  coil.rotation.x = Math.PI / 2;
  const ring = mesh(new THREE.TorusGeometry(0.12, 0.035, 5, 10), paint('accent'), -1.33, 0.68);
  ring.rotation.y = Math.PI / 2;
  still.add(coil, ring);
  box(0.2, 0.15, 0.2, paint('bark'), 0.68, 0.54, 0.2).rotation.y = 0.3;
  // The lamp that lights the way, on a post at the bow, and the one on the masthead.
  still.add(pole(0.02, paint('ink'), [BOW_LAMP.x - 0.12, 0.6, 0], [BOW_LAMP.x - 0.12, 0.96, 0], 5));
  const lens = mesh(
    new THREE.CylinderGeometry(0.09, 0.065, 0.15, 8),
    lamp(0xffe2a0),
    BOW_LAMP.x - 0.1,
    BOW_LAMP.y
  );
  lens.rotation.z = -Math.PI / 2;
  still.add(lens);
  glow(boat, BOW_LAMP.x + 0.02, BOW_LAMP.y, 0, 1.6);
  // What is aboard and the water around it are lit from a lantern in the cockpit.
  still.add(mesh(new THREE.SphereGeometry(0.05, 8, 6), lamp(0xffe2a0), -0.62, 0.98));
  glow(boat, -0.62, 1, 0, 0.7, 2.4);
  // The lights a boat has to carry: under way red to port, green to starboard and white astern,
  // with a white one ahead on the mast under engine; at rest a single white one that shows all round.
  const white = 0xfff1d6;
  const side = (way: number, color: number) => {
    box(0.26, 0.2, 0.03, paint('ink'), 0.42, 0.92, way * 0.56);
    const arc = SIDELIGHT + ACROSS;
    const facing = (way * (SIDELIGHT - ACROSS)) / 2;
    const of = { x: 0.44, y: 0.93, z: way * 0.62, color, size: 1.5, lens: 0.075, facing, arc };
    const set = signal(boat, of);
    spill(boat, of, set);
    return set;
  };
  const signals = {
    port: side(-1, 0xff1408),
    starboard: side(1, 0x08ff50),
    stern: signal(boat, {
      ...{ x: -1.46, y: 0.86, z: 0, color: white, size: 0.9 },
      ...{ facing: Math.PI, arc: 2 * (Math.PI - SIDELIGHT) },
    }),
    steaming: signal(boat, {
      ...{ x: MAST.x + 0.08, y: 2.7, z: 0, color: white, size: 1.1 },
      ...{ facing: 0, arc: 2 * SIDELIGHT },
    }),
    riding: signal(boat, { x: MAST.x, y: MAST.top + 0.03, z: 0, color: white, size: 1.2 }),
  };
  /** Shows the lights for what it is doing. */
  function show({ moored = false, rig }: Craft) {
    const way = moored ? 0 : 1;
    for (const each of ['port', 'starboard', 'stern'] as const) signals[each].on = way;
    // Whoever has the sails up counts as sailing, whatever the engine does.
    signals.steaming.on = way * Math.max(0, 1 - (rig?.hoist ?? 0) * 2);
    signals.riding.on = 1 - way;
  }
  for (const part of weld(THREE, mesh, still)) boat.add(part);

  // ---------- What moves ----------
  const [along, up] = CLOTH;
  const sail = (weather: number) => {
    const geometry = new THREE.BufferGeometry();
    const points = new THREE.BufferAttribute(new Float32Array(along * up * 18), 3);
    points.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', points);
    // Sewn from strips, none quite like the next.
    const tones: number[] = [];
    for (let row = 0; row < up; row += 1) {
      const tone = weather - (row % 2) * 0.07 - ((row * 5) % 3) * 0.02;
      for (let corner = 0; corner < along * 18; corner += 1) tones.push(tone);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(tones.length), 3));
    const made = mesh(geometry, sailcloth);
    made.frustumCulled = false;
    made.raycast = () => {};
    return made;
  };
  const main = sail(1);
  const jib = sail(0.95);
  const boom = pole(0.03, paint('bark'), [0, 0, 0], [0, 1, 0]);
  const gaff = pole(0.026, paint('bark'), [0, 0, 0], [0, 1, 0]);
  const halyard = rope([0, 0, 0], [0, 1, 0]);
  const sheets = [rope([0, 0, 0], [0, 1, 0]), rope([0, 0, 0], [0, 1, 0])];
  // What is left to see of a sail that is down: a roll on the boom, and one around the stay.
  const roll = pole(0.085, sailcloth, [0, 0, 0], [0, 1, 0], 7);
  const furled = pole(0.05, sailcloth, [JIB.x, JIB.y + 0.04, 0], [MAST.x + 0.1, JIB.top - 0.1, 0]);
  for (const { geometry } of [roll, furled]) {
    const { count } = geometry.attributes.position;
    const tones = new Float32Array(count * 3).fill(0.94);
    geometry.setAttribute('color', new THREE.BufferAttribute(tones, 3));
  }
  const tiller = new THREE.Group();
  tiller.position.set(-1.42, 0.3, 0);
  tiller.add(
    mesh(new THREE.BoxGeometry(0.2, 0.86, 0.05), paint('bark'), -0.1, -0.1),
    span(
      mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 5), paint('wood')),
      [-0.05, 0.36, 0],
      [0.52, 0.48, 0]
    )
  );
  const loose = [main, jib, boom, gaff, halyard, ...sheets, roll, furled];
  for (const part of loose) part.userData.loose = true;
  boat.add(...loose, tiller);

  let before = '';
  function trim(rig: Rig, time: number, turning = 0) {
    tiller.rotation.y += (turning * -0.45 - tiller.rotation.y) * 0.2;
    const now = [rig.hoist, rig.boom, rig.jib, rig.fill, rig.reef]
      .map((each) => each.toFixed(3))
      .join();
    if (now === before && rig.flutter < 0.01) return false;
    before = now;
    const { hoist } = rig;
    const [spread, headsail] = [mainEdges(rig), jibEdges(rig)];
    main.visible = jib.visible = hoist > 0.02;
    if (main.visible) {
      drape(main.geometry.attributes.position.array, spread, rig.boom, rig, 0.17, time);
      drape(jib.geometry.attributes.position.array, headsail, rig.jib, rig, 0.2, time + 1.7);
      main.geometry.attributes.position.needsUpdate = true;
      jib.geometry.attributes.position.needsUpdate = true;
    }
    const drop = 0.035;
    const { low, high, lowOut, highOut } = spread;
    span(boom, [low[0], low[1] - drop, 0], mix(low, lowOut, 1.04));
    span(gaff, high, mix(high, highOut, 1.05));
    span(halyard, mix(high, highOut, 0.6), [MAST.x, MAST.top - 0.1, 0]);
    span(sheets[0], mix(low, lowOut, 0.93), [-1.22, 0.56, 0]);
    // The sheet of the jib leads to the side it lies on.
    const lee = Math.sign(rig.jib) || 1;
    span(sheets[1], headsail.lowOut, [-0.62, 0.6, lee * 0.5]);
    sheets[1].visible = hoist > 0.3;
    roll.visible = hoist < 0.6 || rig.reef > 0.05;
    const thick = Math.max(1 - hoist / 0.6, rig.reef * 0.6);
    span(roll, mix(low, lowOut, 0.04), mix(low, lowOut, 0.94));
    roll.scale.x = roll.scale.z = Math.max(0.2, thick);
    furled.visible = hoist < 0.8 || rig.reef > 0.05;
    furled.scale.x = furled.scale.z = Math.max(0.3, 1 - hoist * 0.8);
    return true;
  }
  trim({ hoist: 1, boom: 0.35, jib: 0.35, fill: 1, flutter: 0, reef: 0 }, 0);
  return { boat, trim, show };
}

/** Makes one mesh of all that has the same material, so that a boat isn't drawn in fifty parts. */
function weld(THREE: any, mesh: WorldKit['mesh'], group: any) {
  const parts = new Map<any, { points: number[]; normals: number[] }>();
  const point = new THREE.Vector3();
  const upright = new THREE.Matrix3();
  for (const part of group.children) {
    part.updateMatrix();
    upright.getNormalMatrix(part.matrix);
    const { geometry, material, matrix } = part;
    const { position, normal } = geometry.attributes;
    if (!parts.has(material)) parts.set(material, { points: [], normals: [] });
    const { points, normals } = parts.get(material)!;
    const count = geometry.index?.count ?? position.count;
    for (let at = 0; at < count; at += 1) {
      const from = geometry.index ? geometry.index.getX(at) : at;
      point.fromBufferAttribute(position, from).applyMatrix4(matrix);
      points.push(point.x, point.y, point.z);
      point.fromBufferAttribute(normal, from).applyMatrix3(upright).normalize();
      normals.push(point.x, point.y, point.z);
    }
    geometry.dispose();
  }
  return [...parts].map(([material, { points, normals }]) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return mesh(geometry, material);
  });
}
