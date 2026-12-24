/**
 * The island of a family band: its journal lies open in the water, with mountains drawn on the pages
 * and a photo of every song, whose picture has come out of it. The band's instruments stand around a
 * fire in the middle.
 */
import { moving } from './world-bake.js';
import { joiner, type Joiner, type Turn } from './world-join.js';
import type { PlaceKit } from './world-places.js';
import { inJournal, journal, MARGIN, SUMMITS, WITHIN } from './world-relief.js';
import { bench, fleet, hearth, standOn } from './world-scenery.js';
import type { Scene, Standing, Theme } from './world-themes.js';
import { paveTrails, trailsTo } from './world-trails.js';

const TURN = Math.PI * 2;
const ACROSS: Turn = [Math.PI / 2, 0, 0];
/** How high the cover lies above the water. */
const LEATHER = 0.3;
/** How large the photos and what comes out of them are. */
const LARGE = 1.3;
/** Photos look at whoever arrives, and a little outwards. */
const facing = ({ x, z }: { x: number; z: number }) => Math.atan2(x, z) * 0.28;

// ---------- Photos of the songs ----------

/** Where a point of a photo is on the island, for what isn't part of it. */
const inScene = ({ THREE }: PlaceKit, { x, y, z, turn }: Standing, [right, up, front]: Turn) =>
  new THREE.Vector3(right, up, front)
    .multiplyScalar(LARGE)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), turn)
    .add(new THREE.Vector3(x, y, z));

/** A photo that is taped to a stick, a little askew. What is added to it lies on the picture. */
function photo(kit: PlaceKit, to: Joiner, surface: any, roll: number) {
  const { THREE, paint } = kit;
  const add = (paper: any, geometry: any, x = 0, y = 0, lift = 0) =>
    to.add(paper, geometry.translate(x, y, lift).rotateZ(roll).rotateX(-0.13), 0, 0.98, -0.5);
  add(paint('foam'), new THREE.BoxGeometry(1.72, 1.72, 0.05));
  add(surface, new THREE.BoxGeometry(1.5, 1.44, 0.03), 0, 0.06, 0.03);
  for (const side of [-1, 1]) {
    const tape = new THREE.BoxGeometry(0.42, 0.13, 0.02).rotateZ(side * -0.75);
    add(paint('trail'), tape, side * 0.76, 0.78, 0.06);
    to.rod(paint('bark'), [0.04, 0.035, 1.3, 5], side * 0.5, -0.2, -0.64);
  }
  return add;
}
type Picture = ReturnType<typeof photo>;
type Song = (scene: Scene, to: Joiner, spot: Standing) => void;

const disc = ({ THREE }: PlaceKit, radius: number, thick: number, sides = 24) =>
  new THREE.CylinderGeometry(radius, radius, thick, sides).rotateX(Math.PI / 2);
/** Hills that are cut from paper, along the foot of a photo. */
function hills({ THREE }: PlaceKit, add: Picture, surface: any, tops: number[], lift: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.75, -0.66);
  tops.forEach((top, at) => shape.lineTo(-0.75 + (at / (tops.length - 1)) * 1.5, top));
  shape.lineTo(0.75, -0.66);
  add(surface, new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false }), 0, 0, lift);
}
function flower({ paint }: PlaceKit, to: Joiner, surface: any, x: number, z: number, high: number) {
  to.rod(paint('leaf'), [0.012, 0.012, high, 4], x, 0, z);
  to.rod(surface, [0.02, 0.085, 0.07, 6], x, high, z);
}

/** A helmet that looks up at an orange planet. */
const stars: Song = ({ kit, random }, to) => {
  const { THREE, paint } = kit;
  const add = photo(kit, to, paint('lake'), 0.05);
  const glint = kit.lamp(0xfff0c4, 0xf6f0e2);
  for (let index = 0; index < 22; index += 1) {
    const star = new THREE.OctahedronGeometry(0.018 + random() * 0.022);
    add(glint, star, (random() - 0.5) * 1.36, 0.06 + (random() - 0.5) * 1.3, 0.055);
  }
  add(paint('sun'), new THREE.IcosahedronGeometry(0.32, 2), 0.42, 0.45, 0.1);
  const ring = new THREE.TorusGeometry(0.48, 0.03, 4, 28).scale(1, 0.28, 1).rotateZ(0.35);
  add(paint('trail'), ring, 0.42, 0.45, 0.2);
  // Its visor is a ball inside another one with an opening.
  const shell = new THREE.SphereGeometry(0.5, 16, 10, 0, TURN, 0.78, 2).rotateX(1.05);
  shell.rotateY(0.35);
  to.add(paint('foam'), shell, -0.2, 0.56, 0.35);
  to.ball(paint('sky'), 0.455, -0.2, 0.56, 0.35);
  const rim = new THREE.TorusGeometry(0.355, 0.045, 6, 22).translate(0, 0, 0.355);
  to.add(paint('sun'), rim.rotateX(-0.52).rotateY(0.35), -0.2, 0.56, 0.35);
  to.rod(paint('foam'), [0.46, 0.38, 0.16, 16], -0.2, 0, 0.35);
  to.rod(paint('sun'), [0.475, 0.475, 0.05, 16], -0.2, 0.05, 0.35);
};

/** A river out of the picture with a raft on it, orange poppies, and fireworks over the hills. */
const summer: Song = ({ kit, group, move, random }, to, spot) => {
  const { THREE, paint } = kit;
  const add = photo(kit, to, paint('lake'), -0.05);
  hills(kit, add, paint('stone'), [-0.05, 0.12, -0.12, -0.3, -0.05, 0.2, 0.05], 0.05);
  hills(kit, add, paint('lime'), [-0.3, -0.2, -0.36, -0.5, -0.42, -0.18, -0.26], 0.09);
  const bend = (z: number) => Math.sin(z * 2.6) * 0.16;
  for (let index = 0; index < 8; index += 1) {
    const z = -0.42 + index * 0.17;
    const wide = 0.42 + index * 0.05;
    to.box(
      paint(index % 2 ? 'sky' : 'ice'),
      [wide, 0.05 + (index % 2) * 0.01, 0.18],
      bend(z),
      0,
      z
    );
  }
  const raft = to.at(bend(0.5), 0.07, 0.5, 0.5);
  for (const side of [-1, 1]) {
    raft.ball(paint('red'), 0.09, 0, 0.07, side * 0.15, [3.1, 1, 1]);
    raft.bar(paint('wood'), 0.025, [-0.05, 0.12, side * 0.1], [0.12, 0.2, side * 0.52]);
    raft.ball(paint('sun'), 0.09, side * 0.2, 0.07, 0, [1, 0.96, 2.2]);
  }
  raft.box(paint('bark'), [0.34, 0.03, 0.2], 0, 0.05);
  for (let index = 0; index < 18; index += 1) {
    const side = index % 2 ? 1 : -1;
    const x = side * (0.5 + random() * 0.4);
    flower(
      kit,
      to,
      paint(index % 5 ? 'sun' : 'red'),
      x,
      random() * 0.95 - 0.2,
      0.14 + random() * 0.16
    );
  }
  // They open slowly, and never flash.
  const bursts = (
    [
      [-0.7, 2.4, 0.95, 0xff9a3c, 0xe2a146],
      [0.25, 3.25, 0.75, 0x79c8c0, 0x79a9a8],
      [0.95, 2.45, 0.65, 0xffb45a, 0xc97a3e],
    ] as const
  ).map(([x, y, size, color, unlit]) => {
    const spark = kit.lamp(color, unlit);
    const burst = moving(new THREE.Group());
    const rays = joiner(kit, burst);
    for (let ray = 0; ray < 26; ray += 1) {
      const up = 1 - ((ray + 0.5) / 26) * 2;
      const way = new THREE.Vector3(Math.sqrt(1 - up * up), up, 0);
      way.applyAxisAngle(new THREE.Vector3(0, 1, 0), ray * 2.4);
      const line = new THREE.ConeGeometry(0.018, size * 0.62, 3).translate(0, size * 0.65, 0);
      const turned = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way);
      rays.add(spark, line.applyQuaternion(turned));
    }
    rays.done(false);
    burst.position.copy(inScene(kit, spot, [x, y, -0.5]));
    group.add(burst);
    return burst;
  });
  move((clock) => {
    for (const [index, burst] of bursts.entries()) {
      const open = clock ? Math.sin(clock * 0.55 + index * 2.1) : 1;
      burst.scale.setScalar(0.62 + 0.38 * open);
      burst.rotation.y = clock * 0.08;
    }
  });
};

/** A sun too large for its picture, and gumdrops with sugar on them. */
const sunny: Song = ({ kit, random }, to) => {
  const { THREE, paint } = kit;
  const add = photo(kit, to, paint('paper'), 0.04);
  add(paint('sky'), new THREE.BoxGeometry(1.5, 0.42, 0.03), 0, -0.45, 0.05);
  add(kit.lamp(0xff9238, 0xe08a35), disc(kit, 0.66, 0.05, 30), 0, 0.3, 0.07);
  for (let index = 0; index < 11; index += 1) {
    const turn = (index / 11) * TURN;
    const long = 0.2 + (index % 3) * 0.07;
    const ray = new THREE.BoxGeometry(0.025, long, 0.02).translate(0, 0.32, 0).rotateZ(turn);
    add(paint('foam'), ray, 0, 0.3, 0.105);
  }
  for (const [x, z, size, color] of [
    [-0.45, 0.25, 1.1, 'red'],
    [0.05, 0.5, 1, 'lime'],
    [0.5, 0.2, 1.2, 'sun'],
    [0.62, 0.72, 0.8, 'sky'],
    [-0.35, 0.8, 0.85, 'sun'],
  ] as const) {
    const drop = [0.2 * size, 0.13 * size, 0.24 * size, 12] as [number, number, number, number];
    to.rod(paint(color), drop, x, 0, z);
    to.ball(paint(color), 0.13 * size, x, 0.24 * size, z, [1, 0.8, 1]);
    for (let grain = 0; grain < 14; grain += 1) {
      const turn = random() * TURN;
      const high = random() * 0.22;
      const out = (0.2 - high * 0.3) * size;
      to.box(
        paint('foam'),
        [0.022, 0.022, 0.022],
        x + Math.cos(turn) * out,
        high * size,
        z + Math.sin(turn) * out,
        [turn, turn, 0]
      );
    }
  }
};

/** Breakfast in the woods, with a fork in it like a sword in a stone. */
const quest: Song = ({ kit, group }, to, spot) => {
  const { THREE, paint } = kit;
  const add = photo(kit, to, paint('leaf'), -0.04);
  add(kit.lamp(0xf6d774, 0xd9c274), disc(kit, 0.44, 0.02), 0, 0.26, 0.055);
  for (const [x, wide] of [
    [-0.6, 0.2],
    [0.56, 0.26],
    [-0.28, 0.09],
    [0.3, 0.1],
  ]) {
    add(paint('bark'), new THREE.BoxGeometry(wide, 1.43, 0.04), x, 0.06, 0.08);
  }
  for (const [x, z, size] of [
    [0, 0.3, 0.62],
    [-0.55, 0.55, 0.32],
    [0.6, 0.5, 0.36],
    [0.3, 0.85, 0.24],
  ]) {
    to.ball(paint(size > 0.5 ? 'leaf' : 'lime'), size, x, 0, z, [1, 0.42, 1]);
  }
  const syrup = kit.lamp(0xffa928, 0xd98a2b);
  for (let cake = 0; cake < 6; cake += 1) {
    const [x, z] = [Math.sin(cake * 2.3) * 0.03, 0.3 + Math.cos(cake * 1.7) * 0.03];
    const y = 0.22 + cake * 0.1;
    to.rod(paint(cake % 2 ? 'trail' : 'sun'), [0.4, 0.41, 0.08, 18], x, y, z);
    to.rod(paint('wood'), [0.36, 0.36, 0.022, 16], x, y + 0.079, z);
  }
  to.rod(syrup, [0.24, 0.2, 0.03, 14], 0, 0.815, 0.3);
  to.box(syrup, [0.1, 0.6, 0.05], 0.04, 0.23, 0.7);
  to.box(syrup, [0.07, 0.34, 0.05], -0.18, 0.49, 0.655, [0, -0.4, 0]);
  const silver = paint('ice');
  for (const x of [-0.06, -0.02, 0.02, 0.06]) to.box(silver, [0.022, 0.24, 0.022], x, 0.8, 0.3);
  to.box(silver, [0.15, 0.09, 0.03], 0, 1.03, 0.3);
  to.box(silver, [0.036, 0.5, 0.028], 0, 1.1, 0.3);
  to.ball(silver, 0.055, 0, 1.62, 0.3, [1, 1.8, 0.4]);
  const { x, y, z } = inScene(kit, spot, [0, 0.75, 0.3]);
  kit.glow(group, x, y, z, 1.5);
};

/** A green notebook with a blue pen, and a record that plays next to it. */
const owner: Song = ({ kit, group, move }, to, spot) => {
  const { THREE, paint } = kit;
  const add = photo(kit, to, paint('wood'), 0.06);
  // Cut out as large as the photo, and in front of it.
  add(paint('leaf'), new THREE.BoxGeometry(0.98, 1.3, 0.09), 0.08, 0.08, 0.11);
  add(paint('foam'), new THREE.BoxGeometry(0.94, 1.26, 0.05), 0.1, 0.07, 0.045);
  for (let coil = 0; coil < 11; coil += 1) {
    const loop = new THREE.TorusGeometry(0.075, 0.014, 4, 10).rotateX(Math.PI / 2);
    add(paint('ink'), loop, -0.41, -0.48 + coil * 0.112, 0.12);
  }
  const pen = (surface: any, low: number, high: number, long: number, along: number) =>
    add(
      surface,
      new THREE.CylinderGeometry(high, low, long, 8).translate(0, along, 0).rotateZ(-0.55),
      0.1,
      0.1,
      0.22
    );
  pen(paint('ice'), 0.045, 0.045, 0.5, 0);
  pen(paint('lake'), 0.05, 0.05, 0.26, 0.36);
  pen(paint('lake'), 0.045, 0.05, 0.24, -0.35);
  pen(paint('ink'), 0.006, 0.04, 0.12, -0.53);
  // The record player.
  const player = to.at(0.05, 0, 0.55, 0.15);
  player.box(paint('bark'), [0.98, 0.2, 0.76]);
  player.box(paint('trail'), [0.9, 0.03, 0.68], 0, 0.19);
  player.bar(paint('ice'), 0.03, [0.38, 0.29, -0.22], [0.2, 0.29, 0.12]);
  player.rod(paint('ice'), [0.05, 0.05, 0.1, 8], 0.38, 0.21, -0.22);
  const record = moving(new THREE.Group());
  record.add(
    kit.mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.025, 26), paint('ink')),
    kit.mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 5), paint('red'))
  );
  record.position.copy(inScene(kit, spot, [0.05 - 0.12, 0.23, 0.55]));
  record.scale.setScalar(LARGE);
  group.add(record);
  move((clock) => {
    record.rotation.y = -clock * 0.9;
  });
};

/** A path through tall trees and flowers, to where it is light. */
const bright: Song = ({ kit, group, random }, to, spot) => {
  const { THREE, paint } = kit;
  const add = photo(kit, to, paint('foam'), -0.03);
  add(kit.lamp(0xfff2c0, 0xf6e6b0), disc(kit, 0.4, 0.02), 0, 0.2, 0.055);
  for (const [x, wide] of [
    [-0.4, 0.05],
    [0.42, 0.05],
    [-0.56, 0.07],
  ]) {
    add(paint('stone'), new THREE.BoxGeometry(wide, 1.3, 0.02), x, 0.05, 0.06);
  }
  for (let index = 0; index < 6; index += 1) {
    const wide = 0.3 + index * 0.06;
    to.box(
      paint('trail'),
      [wide, 0.03 + (index % 2) * 0.008, 0.22],
      Math.sin(index) * 0.05,
      0,
      -0.36 + index * 0.2
    );
  }
  for (const [x, z, high] of [
    [-0.72, 0.05, 1.9],
    [0.74, -0.1, 2.05],
    [-0.88, 0.62, 1.6],
    [0.86, 0.5, 1.75],
  ]) {
    to.rod(paint('slate'), [0.07, 0.045, high, 6], x, -0.1, z);
    for (let leaf = 0; leaf < 5; leaf += 1) {
      const turn = leaf * 2.4;
      to.ball(
        paint(leaf % 3 ? 'lime' : 'leaf'),
        0.2 + random() * 0.09,
        x + Math.cos(turn) * 0.2,
        high - 0.42 + leaf * 0.13,
        z + Math.sin(turn) * 0.2,
        [1.2, 0.62, 1.1]
      );
    }
  }
  const blooms = (['red', 'sun', 'accent', 'foam', 'red'] as const).map((name) => paint(name));
  for (let index = 0; index < 26; index += 1) {
    const side = index % 2 ? 1 : -1;
    const x = side * (0.36 + random() * 0.44);
    flower(kit, to, blooms[index % 5], x, random() * 1.15 - 0.25, 0.12 + random() * 0.2);
  }
  const { x, y, z } = inScene(kit, spot, [0, 1.2, -0.3]);
  kit.glow(group, x, y, z, 1.3);
};

const SONGS = { stars, summer, sunny, quest, owner, bright };

// ---------- The band ----------

/** A guitar, a banjo or a fiddle, which leans on a stand. */
function strings(kit: PlaceKit, to: Joiner, kind: 'guitar' | 'banjo' | 'fiddle') {
  const { paint } = kit;
  for (const side of [-1, 1]) {
    to.bar(paint('ink'), 0.025, [side * 0.12, 0.2, 0.06], [side * 0.22, 0, 0.16]);
    to.bar(paint('ink'), 0.025, [side * 0.1, 0.5, -0.06], [side * 0.18, 0, -0.26]);
  }
  const neck = (low: number, long: number) => {
    to.box(paint('bark'), [0.06, long, 0.04], 0, low, 0.03);
    to.box(paint('ink'), [0.1, 0.14, 0.05], 0, low + long, 0.025);
  };
  if (kind === 'banjo') {
    to.rod(paint('bark'), [0.25, 0.25, 0.1, 18], 0, 0.36, -0.05, ACROSS);
    to.rod(paint('foam'), [0.21, 0.21, 0.02, 18], 0, 0.36, 0.05, ACROSS);
    to.box(paint('wood'), [0.12, 0.03, 0.03], 0, 0.28, 0.07);
    neck(0.52, 0.66);
    return;
  }
  const [size, body] = kind === 'guitar' ? [1, paint('sun')] : [0.62, paint('red')];
  const base = kind === 'guitar' ? 0.12 : 0.24;
  to.rod(body, [0.22 * size, 0.22 * size, 0.09, 16], 0, base + 0.22 * size, -0.045, ACROSS);
  to.rod(body, [0.165 * size, 0.165 * size, 0.088, 14], 0, base + 0.5 * size, -0.044, ACROSS);
  to.rod(paint('ink'), [0.07 * size, 0.07 * size, 0.012, 12], 0, base + 0.4 * size, 0.045, ACROSS);
  neck(base + 0.56 * size, 0.62 * size);
  if (kind === 'fiddle') to.bar(paint('wood'), 0.018, [0.2, 0.12, 0.08], [0.14, 0.86, 0.02]);
}

function piano({ paint }: PlaceKit, to: Joiner) {
  to.box(paint('bark'), [1.24, 0.98, 0.34], 0, 0, -0.1);
  to.box(paint('wood'), [1.32, 0.05, 0.42], 0, 0.98, -0.1);
  to.box(paint('bark'), [1.24, 0.09, 0.26], 0, 0.44, 0.2);
  to.box(paint('foam'), [1.12, 0.03, 0.2], 0, 0.525, 0.21);
  for (let key = 0; key < 14; key += 1) {
    if (key % 7 === 2 || key % 7 === 6) continue;
    to.box(paint('ink'), [0.035, 0.03, 0.12], -0.48 + key * 0.08, 0.545, 0.17);
  }
  for (const side of [-1, 1]) to.box(paint('wood'), [0.07, 0.45, 0.07], side * 0.54, 0, 0.27);
  to.box(paint('foam'), [0.4, 0.28, 0.02], 0, 0.66, 0.1, [-0.2, 0, 0]);
  to.rod(paint('red'), [0.17, 0.17, 0.06, 12], 0, 0.27, 0.66);
  to.rod(paint('ink'), [0.05, 0.03, 0.27, 6], 0, 0, 0.66);
}

/** Bars of falling length on a frame. */
function chimes({ paint }: PlaceKit, to: Joiner) {
  for (const side of [-1, 1]) {
    to.bar(paint('bark'), 0.04, [-0.36, 0.42, side * 0.13], [0.36, 0.42, side * 0.07]);
    for (const x of [-0.3, 0.3]) to.box(paint('bark'), [0.04, 0.42, 0.04], x, 0, side * 0.1);
  }
  const colors = ['red', 'sun', 'lime', 'sky', 'accent'] as const;
  for (let bar = 0; bar < 8; bar += 1) {
    to.box(paint(colors[bar % 5]), [0.065, 0.025, 0.38 - bar * 0.026], -0.31 + bar * 0.088, 0.445);
  }
  to.bar(paint('wood'), 0.016, [-0.1, 0.5, 0.3], [0.05, 0.5, -0.02]);
}

function drum({ paint }: PlaceKit, to: Joiner) {
  const lean: Turn = [1.15, 0, 0];
  to.rod(paint('wood'), [0.32, 0.32, 0.15, 20], 0, 0.36, -0.06, lean);
  to.rod(paint('foam'), [0.29, 0.29, 0.165, 20], 0, 0.36, -0.06, lean);
  for (const side of [-1, 1]) {
    to.bar(paint('bark'), 0.035, [side * 0.24, 0.3, 0], [side * 0.28, 0, 0.12]);
    to.bar(paint('bark'), 0.035, [side * 0.2, 0.4, -0.04], [side * 0.24, 0, -0.3]);
  }
  to.bar(paint('bark'), 0.03, [0.02, 0.38, 0.14], [0.26, 0.58, 0.24]);
}

/** Five wires between two poles, with lamps on them that are a tune. */
function staff(kit: PlaceKit, to: Joiner, small: Joiner) {
  const { THREE, paint } = kit;
  const [half, base, apart, pieces] = [2, 1.55, 0.17, 14];
  const point = (line: number, x: number): Turn => [
    x,
    base + line * apart + Math.sin((x / half) * 2.4) * 0.12 - (1 - (x / half) ** 2) * 0.16,
    -1.35 - (1 - (x / half) ** 2) * 0.45,
  ];
  for (const side of [-1, 1]) {
    const [x, , z] = point(0, side * half);
    to.rod(paint('bark'), [0.06, 0.04, base + apart * 5 + 0.1, 6], x, -0.1, z);
    to.ball(paint('sun'), 0.075, x, base + apart * 5 + 0.03, z);
  }
  for (let line = 0; line < 5; line += 1) {
    for (let piece = 0; piece < pieces; piece += 1) {
      const [a, b] = [piece, piece + 1].map((at) => (at / pieces) * 2 * half - half);
      small.bar(paint('ink'), 0.016, point(line, a), point(line, b));
    }
  }
  const lit = kit.lamp(0xffd68a, 0xe9bd62);
  const tune = [0, 1, 2, 4, 3, 2, 1, 2.5, 3.5, 2, 0.5, 1.5];
  tune.forEach((line, index) => {
    const x = -half + 0.42 + index * 0.29;
    const [, low, z] = point(line, x);
    const head = new THREE.SphereGeometry(0.085, 9, 6).scale(1.25, 0.9, 1).rotateZ(0.35);
    small.add(lit, head, x, low, z);
    small.box(paint('ink'), [0.02, 0.42, 0.02], x + 0.085, low + 0.02, z);
    if (index % 3 === 1) small.box(paint('ink'), [0.14, 0.06, 0.02], x + 0.15, low + 0.36, z);
  });
}

function band(scene: Scene) {
  const { kit, to, small, group, move, site } = scene;
  const { THREE, paint } = kit;
  const fire = site('fire');
  const stage = standOn(to, fire);
  hearth(kit, stage, 1.15);
  stage.rod(kit.lamp(0xff8f35, 0xf0782a), [0.22, 0.01, 0.58, 6], 0, 0.08);
  stage.rod(paint('sun'), [0.12, 0.01, 0.4, 5], 0.06, 0.1, 0.05);
  kit.glow(group, fire.x, fire.y + 0.5, fire.z, 1.7, 4.6);
  const mouth = new THREE.Object3D();
  mouth.position.set(fire.x, fire.y + 0.7, fire.z);
  mouth.userData.fire = true;
  group.add(mouth);
  kit.mouths.push(mouth);

  /** Around the fire, from the back to the right, and turned to whoever comes. */
  const around = (turn: number, out: number, look = turn * 0.35) =>
    stage.at(Math.sin(turn) * out, 0, -Math.cos(turn) * out, -look);
  piano(kit, around(0, 1.25));
  strings(kit, around(0.95, 1.4), 'guitar');
  strings(kit, around(-0.95, 1.4), 'banjo');
  strings(kit, around(-1.42, 1.5), 'fiddle');
  drum(kit, around(1.55, 1.5));
  chimes(kit, around(2.2, 1.4, 0.5));
  for (const side of [-1, 1]) bench(kit, stage, side * 0.72, 1.12, 0.78);
  staff(kit, stage, standOn(small, fire));

  // Notes rise with the smoke.
  const notes = fleet(scene, 7, (note) => {
    note.ball(paint('ink'), 0.09, 0, 0, 0, [1.2, 0.85, 0.7]);
    note.box(paint('ink'), [0.024, 0.4, 0.024], 0.09, 0);
    note.box(paint('ink'), [0.15, 0.06, 0.024], 0.15, 0.34);
  });
  move((clock) => {
    for (let index = 0; index < 7; index += 1) {
      const up = (clock * 0.055 + index / 7) % 1;
      const turn = index * 2.4 + up * 2.2;
      const out = 0.25 + up * 1.3;
      const size = Math.min(1, up * 6, (1 - up) * 4);
      notes.put(
        index,
        fire.x + Math.cos(turn) * out,
        fire.y + 1 + up * 3.6,
        fire.z + Math.sin(turn) * out * 0.6,
        Math.sin(turn) * 0.4,
        Math.sin(clock * 0.8 + index) * 0.15,
        Math.max(0.001, size)
      );
    }
    notes.done();
  });
}

// ---------- What is drawn on the pages ----------

/** A mountain as someone draws it: ribs that run down from the summit, with a line along each. */
function mountain(scene: Scene, x: number, z: number, wide: number, high: number) {
  const { kit, to, small, random, groundAt } = scene;
  const { THREE, paint } = kit;
  const [ribs, rings] = [9, 6];
  const summit: Turn = [x, high, z];
  const start = random() * TURN;
  const rows = Array.from({ length: ribs * 2 }, (_, spoke): Turn[] => {
    const isRib = spoke % 2 === 0;
    const turn = start + ((spoke + (random() - 0.5) * 0.7) / (ribs * 2)) * TURN;
    const long = wide * (0.85 + random() * 0.35);
    let bend = 0;
    return Array.from({ length: rings + 1 }, (_, ring): Turn => {
      if (ring === 0) return summit;
      const out = ring / rings;
      bend += (random() - 0.5) * 0.12;
      const [px, pz] = [
        x + Math.cos(turn + bend) * long * out,
        z + Math.sin(turn + bend) * long * out,
      ];
      const foot = groundAt(px, pz) - (ring === rings ? 0.5 : 0);
      const steep = (1 - out) ** 1.25 * (isRib ? 1 : 1 - 0.55 * Math.sin(Math.PI * out ** 0.6));
      const jut = ring === rings ? 0 : (random() - 0.4) * 0.2 * high * (1 - out);
      return [px, Math.max(foot, foot + (high - foot) * steep + jut), pz];
    });
  });
  const points: number[] = [];
  rows.forEach((row, at) => {
    const next = rows[(at + 1) % rows.length];
    for (let ring = 0; ring < rings; ring += 1) {
      const [a, b, c, d] = [row[ring], row[ring + 1], next[ring], next[ring + 1]];
      if (ring) points.push(...a, ...c, ...b);
      points.push(...c, ...d, ...b);
    }
    if (at % 2) return;
    const down = 2 + Math.floor(random() * 3.4);
    for (let ring = 0; ring < down; ring += 1) {
      const [a, b] = [row[ring], row[ring + 1]];
      if (b[1] < groundAt(b[0], b[2]) + 0.05) break;
      const lift = ([px, py, pz]: Turn): Turn => [px, py + 0.02, pz];
      small.bar(paint('bark'), 0.048 - ring * 0.005, lift(a), lift(b));
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  to.add(paint('paper'), geometry);
}

/** The journal itself: a leather cover, and the edges of all its pages. */
function journalUnder({ kit, to, small, at, dock, groundAt }: Scene) {
  const { THREE, paint } = kit;
  const count = 160;
  const unit = Math.abs(at([1, 0]).x);
  const [margin, inside] = MARGIN;
  const point = (turn: number, inland: number) => {
    const out = journal(turn) * (1 - inland / WITHIN) * unit;
    return { x: Math.cos(turn) * out, z: Math.sin(turn) * out };
  };
  const turns = Array.from({ length: count + 1 }, (_, each) => (each / count) * TURN);
  /** Bands of paper or leather, from one line around the journal to the next. */
  const band = (joiner: Joiner, surface: any, lines: Array<(turn: number) => Turn>) => {
    const points: number[] = [];
    for (let each = 0; each < count; each += 1) {
      for (let line = 0; line + 1 < lines.length; line += 1) {
        const [a, b] = [lines[line](turns[each]), lines[line](turns[each + 1])];
        const [c, d] = [lines[line + 1](turns[each]), lines[line + 1](turns[each + 1])];
        points.push(...a, ...b, ...c, ...b, ...d, ...c);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    joiner.add(surface, geometry);
  };
  const ring =
    (inland: number, y: number | ((x: number, z: number) => number)) =>
    (turn: number): Turn => {
      const { x, z } = point(turn, inland);
      return [x, typeof y === 'number' ? y : y(x, z), z];
    };
  // The top page reaches as high as the land does further in.
  const top = (turn: number) => {
    const { x, z } = point(turn, inside);
    return Math.max(LEATHER, groundAt(x, z) + 0.02);
  };
  const edge =
    (inland: number, share: number) =>
    (turn: number): Turn => {
      const { x, z } = point(turn, inland);
      const high = LEATHER + (top(turn) - LEATHER) * share;
      // At the dock the pages lie under the trail that leads up to them.
      const away = Math.min(1, Math.max(0, Math.hypot(x - dock.x, z - dock.z) / 1.3 - 1.3));
      return [x, away * high + (1 - away) * Math.min(high, groundAt(x, z) - 0.04), z];
    };
  band(to, kit.paint('foam'), [
    edge(inside, 1),
    edge(margin + 0.012, 1),
    edge(margin, 0.93),
    edge(margin + 0.006, 0.5),
    edge(margin, 0),
  ]);
  band(to, paint('bark'), [
    ring(inside, LEATHER),
    ring(0.012, LEATHER),
    ring(0, LEATHER - 0.06),
    ring(0, -0.3),
    ring(0.03, -1.2),
  ]);
  // Stitches along the cover.
  for (let each = 0; each < count; each += 1) {
    const [a, b] = [point(turns[each], 0.02), point(turns[each] + 0.02, 0.02)];
    small.bar(paint('trail'), 0.035, [a.x, LEATHER, a.z], [b.x, LEATHER, b.z]);
  }
}

/** The pencil on the summit that is still being drawn, and clouds above the others. */
function drawing(scene: Scene) {
  const { kit, to, at } = scene;
  const { THREE, paint } = kit;
  const unit = Math.abs(at([1, 0]).x);
  const summits = SUMMITS.map(([right, front, wide, high]) => {
    const { x, z } = at([right, front]);
    const y = high * 1.02 + 1.4;
    mountain(scene, x, z, wide * unit, y);
    return { x, y, z };
  });

  const tip = summits.at(-1)!;
  const side = Math.sign(at([1, 0]).x);
  const part = (surface: any, low: number, high: number, long: number, from: number, sides = 6) =>
    to.add(
      surface,
      new THREE.CylinderGeometry(high, low, long, sides)
        .translate(0, from + long / 2, 0)
        .rotateZ(side * -0.62)
        .rotateX(-0.2),
      tip.x,
      tip.y,
      tip.z
    );
  part(paint('ink'), 0.015, 0.06, 0.18, 0);
  part(paint('trail'), 0.06, 0.2, 0.42, 0.18);
  part(paint('sun'), 0.2, 0.2, 3.1, 0.6);
  part(paint('ice'), 0.21, 0.21, 0.26, 3.7, 12);
  part(paint('red'), 0.19, 0.17, 0.3, 3.96, 12);

  // Clouds that drift over the mountains.
  const clouds = fleet(scene, 4, (cloud) => {
    for (const [x, y, size] of [
      [0, 0, 0.34],
      [0.4, -0.05, 0.26],
      [-0.42, -0.06, 0.25],
      [0.16, 0.15, 0.27],
      [-0.2, 0.12, 0.22],
    ]) {
      cloud.ball(paint('foam'), size, x, y, 0, [1.25, 0.8, 0.5]);
    }
  });
  const high = Math.max(...summits.map(({ y }) => y));
  scene.move((clock) => {
    [0, 2, 4, 1].forEach((summit, index) => {
      const drift = Math.sin(clock * 0.05 + index * 2) * 0.8;
      const { x, z } = summits[summit];
      const y = high + 0.5 + (index % 3) * 0.45;
      clouds.put(index, x + 0.9 + drift, y, z + 0.3 - index * 0.2, 0, 0, 1.1 - index * 0.12);
    });
    clouds.done();
  });
}

export const campfire: Theme = {
  room: 14,
  pines: 0,
  finish: 'sketch',
  ground: 'page',
  land: {
    terrace: 0,
    rough: 0.12,
    crest: 99,
    settled: 3,
    shelf: (x, z) => inJournal(x, z) < 0.085,
  },
  sites: [
    { id: 'fire', radius: 2.1, at: [0, 0.16] },
    { id: 'stars', radius: 1.55, at: [-0.64, -0.24] },
    { id: 'summer', radius: 1.55, at: [-0.66, 0.2] },
    { id: 'quest', radius: 1.55, at: [0.64, -0.24] },
    { id: 'sunny', radius: 1.55, at: [0.66, 0.2] },
    { id: 'owner', radius: 1.55, at: [0.36, 0.42] },
    { id: 'bright', radius: 1.55, at: [-0.36, 0.42] },
  ],
  routes: ({ dock, front, site, doors }) => {
    const songs = Object.keys(SONGS).map((name) => {
      const song = site(name);
      const turn = facing(song);
      return { ...song, x: song.x + Math.sin(turn) * 1.6, z: song.z + Math.cos(turn) * 1.6 };
    });
    return trailsTo([front('fire', 0.9), ...songs, ...doors], { dock });
  },
  furnish(scene) {
    const { kit, to, random } = scene;
    const { THREE, paint } = kit;
    paveTrails(scene, paint('trail'));
    band(scene);
    for (const [name, build] of Object.entries(SONGS)) {
      const place = scene.site(name);
      const spot = { ...place, turn: facing(place) };
      build(scene, standOn(to, spot, 0, LARGE), spot);
    }
    journalUnder(scene);
    drawing(scene);
    for (const { x, y, z } of scene.scatter(
      34,
      0.8,
      (_, z, y) => z < scene.radius * 0.2 && y < 2
    )) {
      const size = 0.75 + random() * 0.6;
      const color = paint((['leaf', 'slate', 'lime'] as const)[Math.floor(random() * 3)]);
      to.rod(paint('bark'), [0.05, 0.04, 0.3, 5], x, y - 0.05, z);
      for (const [tier, wide] of [0.36, 0.28, 0.19].entries()) {
        const cone = new THREE.ConeGeometry(wide * size, 0.5 * size, 7);
        to.add(color, cone, x, y + (0.42 + tier * 0.29) * size, z, [0, tier + size, 0]);
      }
    }
  },
};
