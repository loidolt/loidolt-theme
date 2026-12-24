/** A yard where all sorts of things are made at once, each craft with its own corner. */
import { moving } from './world-bake.js';
import { joiner, type Joiner, type Turn } from './world-join.js';
import type { PlaceKit } from './world-places.js';
import { standOn } from './world-scenery.js';
import type { Scene, Standing } from './world-themes.js';

const TURN = Math.PI * 2;
const ACROSS: Turn = [Math.PI / 2, 0, 0];

/** A canoe of cedar strips along x, about 2.6 long, its keel at y = 0. */
function canoe(kit: PlaceKit, to: Joiner) {
  const { THREE, paint } = kit;
  const [long, wide, deep] = [1.3, 0.27, 0.3];
  const [ribs, strips] = [16, 8];
  const at = (rib: number, strip: number, inside: number): [number, number, number] => {
    const share = (rib / ribs) * 2 - 1;
    const full = (1 - share ** 2) ** 0.7;
    const turn = (strip / strips) * Math.PI;
    const rise = 0.17 * share ** 4;
    return [
      share * (long - inside),
      rise + deep - Math.sin(turn) ** 0.75 * (deep - inside) * (0.35 + 0.65 * full),
      -Math.cos(turn) * Math.max(0, wide - inside) * full,
    ];
  };
  // Outside, and inside in the darker wood that nobody has sanded yet.
  for (const [surface, inside, strip] of [
    [paint('wood'), 0, 0],
    [paint('sun'), 0, 1],
    [paint('bark'), 0.022, -1],
  ] as const) {
    const points: number[] = [];
    for (let rib = 0; rib < ribs; rib += 1) {
      for (let each = 0; each < strips; each += 1) {
        // One strip of a lighter wood runs along either side.
        const light = each === 1 || each === strips - 2;
        if (strip >= 0 && Number(light) !== strip) continue;
        const [a, b, c, d] = [
          at(rib, each, inside),
          at(rib + 1, each, inside),
          at(rib, each + 1, inside),
          at(rib + 1, each + 1, inside),
        ];
        const outward = [...a, ...c, ...b, ...c, ...d, ...b];
        const inward = [...a, ...b, ...c, ...c, ...b, ...d];
        points.push(...(strip < 0 ? inward : outward));
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    to.add(surface, geometry);
  }
  for (const side of [0, strips]) {
    for (let rib = 0; rib < ribs; rib += 1) {
      to.bar(paint('bark'), 0.028, at(rib, side, 0), at(rib + 1, side, 0));
    }
  }
  for (const x of [-0.6, 0.6]) to.box(paint('wood'), [0.09, 0.025, 0.36], x, deep - 0.05);
  to.box(paint('wood'), [0.05, 0.03, 0.5], 0, deep - 0.02);
}

function trestle({ paint }: PlaceKit, to: Joiner, x: number, z: number) {
  to.box(paint('bark'), [0.08, 0.07, 0.62], x, 0.42, z);
  for (const side of [-1, 1]) {
    for (const lean of [-1, 1]) {
      const end = z + side * 0.24;
      to.bar(paint('bark'), 0.045, [x + lean * 0.14, 0, end], [x, 0.44, end]);
    }
  }
}

/** A target on its stand that looks along x, and a longbow on a rack beside it. */
function archery(kit: PlaceKit, to: Joiner) {
  const { THREE, paint } = kit;
  const lean: Turn = [0, 0, -Math.PI / 2 + 0.14];
  for (const z of [-0.24, 0.24]) to.bar(paint('bark'), 0.045, [0.06, 0, z], [-0.1, 0.98, z * 0.4]);
  to.bar(paint('bark'), 0.045, [-0.42, 0, 0], [-0.1, 0.98, 0]);
  for (const [index, wide] of [0.4, 0.3, 0.2, 0.09].entries()) {
    const color = (['paper', 'slate', 'red', 'sun'] as const)[index];
    to.rod(paint(color), [wide, wide, 0.09 + index * 0.008, 20], -0.04, 0.58, 0, lean);
  }
  for (const [y, z] of [
    [0.6, 0.05],
    [0.68, -0.09],
    [0.5, -0.04],
  ]) {
    to.bar(paint('wood'), 0.016, [0.04, y, z], [0.36, y + 0.03, z]);
    to.box(paint('red'), [0.08, 0.045, 0.008], 0.33, y + 0.008, z);
  }
  // The bow, with its string.
  const rack = to.at(0.15, 0, 0.78);
  rack.box(paint('bark'), [0.24, 0.05, 0.16], 0, 0);
  const limb = new THREE.TorusGeometry(0.86, 0.02, 5, 18, 1.35).rotateZ(-0.675);
  rack.add(paint('wood'), limb, -0.72, 0.6, 0);
  rack.bar(paint('foam'), 0.01, [-0.05, 0.06, 0], [-0.05, 1.14, 0]);
  rack.rod(paint('bark'), [0.028, 0.028, 0.16, 6], 0.14, 0.52);
}

/** A forge with its fire lit, an anvil, and a cart to weld with. */
function smithy(scene: Scene, spot: Standing, x: number, z: number) {
  const { kit, to, group } = scene;
  const { paint, THREE } = kit;
  const here = standOn(to, spot).at(x, 0, z);
  here.box(paint('stone'), [0.62, 0.42, 0.5], 0, -0.06);
  here.box(paint('ink'), [0.5, 0.05, 0.38], 0, 0.36);
  const coal = kit.lamp(0xff7a2c, 0xd8662c);
  for (const [cx, cz, size] of [
    [-0.08, 0.04, 0.09],
    [0.07, -0.03, 0.08],
    [0.02, 0.08, 0.06],
  ]) {
    here.ball(coal, size, cx, 0.41, cz, [1, 0.6, 1]);
  }
  for (const post of [-0.27, 0.27]) here.box(paint('ink'), [0.04, 0.5, 0.04], post, 0.36, -0.2);
  const hood = new THREE.CylinderGeometry(0.1, 0.42, 0.34, 4).rotateY(Math.PI / 4);
  here.add(paint('slate'), hood, 0, 1.0, -0.04);
  here.rod(paint('slate'), [0.09, 0.09, 0.62, 8], 0, 1.12, -0.04);
  here.rod(paint('ink'), [0.13, 0.11, 0.06, 8], 0, 1.72, -0.04);
  const [cos, sin] = [Math.cos(spot.turn), Math.sin(spot.turn)];
  const world = (lx: number, lz: number) => [
    spot.x + cos * lx + sin * lz,
    spot.z - sin * lx + cos * lz,
  ];
  const [gx, gz] = world(x, z + 0.1);
  kit.glow(group, gx, spot.y + 0.55, gz, 1.1, 2.2);
  const mouth = new THREE.Object3D();
  const [mx, mz] = world(x, z - 0.04);
  mouth.position.set(mx, spot.y + 1.8, mz);
  group.add(mouth);
  kit.mouths.push(mouth);

  const anvil = here.at(0.12, 0, 0.72, 0.35);
  anvil.rod(paint('bark'), [0.15, 0.14, 0.24, 9], 0, -0.02);
  anvil.box(paint('ink'), [0.17, 0.05, 0.13], 0, 0.22);
  anvil.box(paint('ink'), [0.1, 0.07, 0.08], 0, 0.27);
  anvil.box(paint('ink'), [0.27, 0.07, 0.13], 0, 0.33);
  anvil.rod(paint('ink'), [0.05, 0.008, 0.16, 7], 0.13, 0.365, 0, [0, 0, -Math.PI / 2]);
  anvil.bar(paint('wood'), 0.025, [-0.06, 0.42, 0.15], [-0.06, 0.42, -0.1]);
  anvil.box(paint('stone'), [0.12, 0.06, 0.06], -0.06, 0.4, -0.12);

  const cart = here.at(-0.62, 0, 0.1);
  cart.box(paint('ink'), [0.3, 0.04, 0.24], 0, 0.06);
  for (const [bz, color, high] of [
    [-0.065, 'leaf', 0.62],
    [0.065, 'red', 0.5],
  ] as const) {
    cart.rod(paint(color), [0.062, 0.062, high, 10], -0.03, 0.1, bz);
    cart.ball(paint(color), 0.062, -0.03, 0.1 + high, bz);
    cart.rod(paint('sun'), [0.022, 0.022, 0.09, 6], -0.03, 0.14 + high, bz);
  }
  cart.bar(paint('ink'), 0.03, [-0.14, 0.08, 0], [-0.24, 0.74, 0]);
  for (const side of [-0.14, 0.12])
    cart.rod(paint('ink'), [0.08, 0.08, 0.03, 10], -0.12, 0.08, side, ACROSS);
}

/** A machine that carves a board by itself, moving over it. */
function router({ kit, to, group, move }: Scene, spot: Standing, x: number, z: number) {
  const { THREE, paint } = kit;
  const here = standOn(to, spot).at(x, 0, z);
  for (const px of [-0.5, 0.5]) {
    for (const pz of [-0.36, 0.36]) here.box(paint('ink'), [0.07, 0.4, 0.07], px, 0, pz);
  }
  here.box(paint('slate'), [1.16, 0.08, 0.86], 0, 0.38);
  here.box(paint('wood'), [0.8, 0.05, 0.56], 0, 0.46);
  // What it has carved so far: a compass rose.
  for (let point = 0; point < 8; point += 1) {
    const turn = (point / 8) * TURN;
    const far = point % 2 ? 0.12 : 0.22;
    here.bar(
      paint('bark'),
      0.03,
      [0, 0.503, 0],
      [Math.cos(turn) * far, 0.503, Math.sin(turn) * far]
    );
  }
  for (const pz of [-0.4, 0.4]) here.box(paint('foam'), [1.16, 0.07, 0.05], 0, 0.46, pz);
  const table = new THREE.Group();
  table.position.set(
    spot.x + Math.cos(spot.turn) * x + Math.sin(spot.turn) * z,
    spot.y,
    spot.z - Math.sin(spot.turn) * x + Math.cos(spot.turn) * z
  );
  table.rotation.y = spot.turn;
  const bridge = moving(new THREE.Group());
  table.add(bridge);
  const frame = joiner(kit, bridge);
  for (const pz of [-0.4, 0.4]) frame.box(paint('ink'), [0.12, 0.42, 0.05], 0, 0.5, pz);
  frame.box(paint('ink'), [0.1, 0.12, 0.84], 0, 0.82);
  frame.done(false);
  const head = new THREE.Group();
  bridge.add(head);
  const tool = joiner(kit, head);
  tool.box(paint('red'), [0.12, 0.2, 0.13], 0.09, 0.78);
  tool.rod(paint('slate'), [0.045, 0.045, 0.12, 8], 0.09, 0.66);
  tool.rod(paint('foam'), [0.006, 0.014, 0.14, 6], 0.09, 0.52);
  tool.done(false);
  group.add(table);
  move((clock) => {
    bridge.position.x = Math.sin(clock * 0.37) * 0.26 - 0.09;
    head.position.z = Math.cos(clock * 0.61) * 0.2;
  });
}

/** A bench with a clock of glowing tubes, a soldering iron and what else is being wired up. */
function electronics({ kit, group }: Scene, to: Joiner, spot: Standing, x: number, z: number) {
  const { paint } = kit;
  const here = to.at(x, 0, z, 0.35);
  for (const px of [-0.42, 0.42]) {
    for (const pz of [-0.17, 0.17]) here.box(paint('bark'), [0.06, 0.38, 0.06], px, 0, pz);
  }
  here.box(paint('wood'), [1, 0.06, 0.46], 0, 0.38);
  here.box(paint('bark'), [0.5, 0.09, 0.17], -0.18, 0.44, -0.06);
  const digits = kit.lamp(0xff8a3c, 0xe0793a);
  const glass = paint('foam');
  for (let tube = 0; tube < 4; tube += 1) {
    const px = -0.34 + tube * 0.105 + (tube > 1 ? 0.03 : 0);
    here.rod(digits, [0.036, 0.036, 0.13, 8], px, 0.53, -0.06);
    here.rod(glass, [0.04, 0.012, 0.035, 8], px, 0.66, -0.06);
    here.rod(paint('ink'), [0.042, 0.042, 0.02, 8], px, 0.52, -0.06);
  }
  here.box(paint('leaf'), [0.2, 0.015, 0.14], 0.28, 0.445, 0.05);
  for (const off of [-0.05, 0.03])
    here.box(paint('ink'), [0.045, 0.02, 0.045], 0.28 + off, 0.46, 0.05);
  here.bar(paint('sky'), 0.03, [0.42, 0.47, -0.12], [0.34, 0.56, -0.02]);
  // A stool to sit on.
  here.rod(paint('red'), [0.12, 0.12, 0.04, 10], 0.05, 0.26, 0.46);
  here.rod(paint('ink'), [0.03, 0.03, 0.26, 6], 0.05, 0, 0.46);
  const [cos, sin] = [Math.cos(spot.turn), Math.sin(spot.turn)];
  kit.glow(group, spot.x + cos * x + sin * z, spot.y + 0.62, spot.z - sin * x + cos * z, 0.8, 1.2);
}

export function workyard(scene: Scene, spot: Standing) {
  const { kit, to, small } = scene;
  scene.cover(kit.paint('trail'), spot, spot.radius * 0.8);
  const here = standOn(to, spot);
  for (const x of [-0.62, 0.62]) trestle(kit, here, x, -1.05);
  canoe(kit, here.at(0, 0.5, -1.05));
  smithy(scene, spot, -1.15, -0.2);
  router(scene, spot, 1.15, -0.1);
  electronics(scene, standOn(small, spot), spot, -0.75, 1.2);
  archery(kit, here.at(0.95, 0, 1.15, -0.9, 0.95));
}
