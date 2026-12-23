/**
 * Small things that several islands use, at the scale of the buildings: a door is 0.78 high. Each
 * stands on y = 0 and looks along x.
 */
import type { Joiner, Turn } from './world-join.js';
import type { PlaceKit, PlacePaint } from './world-places.js';

const ROUND: Turn = [Math.PI / 2, 0, 0];

/** Four wheels, whose middles are at `x` ahead and behind. */
export function wheels(
  kit: PlaceKit,
  to: Joiner,
  radius: number,
  x: number[],
  z: number,
  indoors = false
) {
  for (const at of x) {
    for (const side of [-1, 1]) {
      const wide = radius * 0.7;
      to.rod(
        kit.paint('ink', indoors),
        [radius, radius, wide, 12],
        at,
        radius,
        side * z - wide / 2,
        ROUND
      );
      to.rod(
        kit.paint('paper', indoors),
        [radius * 0.5, radius * 0.5, wide + 0.02, 8],
        at,
        radius,
        side * z - wide / 2 - 0.01,
        ROUND
      );
    }
  }
}

/** A chunky toy car, about one long. */
export function smallCar(kit: PlaceKit, to: Joiner, body: any, indoors = false) {
  const paint = (name: PlacePaint) => kit.paint(name, indoors);
  to.box(body, [1, 0.2, 0.5], 0, 0.13);
  to.box(body, [0.94, 0.06, 0.46], 0, 0.33);
  to.box(paint('ink'), [0.5, 0.16, 0.42], -0.06, 0.39);
  to.box(body, [0.46, 0.05, 0.42], -0.06, 0.55);
  for (const side of [-1, 1]) to.box(body, [0.07, 0.16, 0.44], -0.06 + side * 0.02, 0.39);
  to.box(paint('paper'), [0.02, 0.07, 0.38], 0.5, 0.23);
  to.box(paint('red'), [0.02, 0.06, 0.38], -0.5, 0.24);
  wheels(kit, to, 0.14, [-0.3, 0.3], 0.24, indoors);
}

/** A rocket of about 2.4, on its fins. */
export function smallRocket(kit: PlaceKit, to: Joiner, indoors = false) {
  const { THREE } = kit;
  const paint = (name: PlacePaint) => kit.paint(name, indoors);
  const outline = [
    [0.2, 0.3],
    [0.36, 0.6],
    [0.4, 1],
    [0.36, 1.5],
    [0.26, 1.86],
  ];
  outline.slice(1).forEach(([wide, y], index) => {
    const [low, from] = outline[index];
    to.rod(paint(index === 2 ? 'accent' : 'paper'), [low, wide, y - from, 14], 0, from);
  });
  to.rod(paint('accent'), [0.26, 0.02, 0.42, 14], 0, 1.86);
  to.rod(paint('ink'), [0.22, 0.14, 0.18, 12], 0, 0.14);
  for (let index = 0; index < 3; index += 1) {
    const fin = new THREE.Shape([
      new THREE.Vector2(0.24, 0.42),
      new THREE.Vector2(0.62, 0.06),
      new THREE.Vector2(0.64, 0),
      new THREE.Vector2(0.56, 0),
      new THREE.Vector2(0.36, 0.86),
    ]);
    to.add(
      paint('accent'),
      new THREE.ExtrudeGeometry(fin, { depth: 0.07, bevelEnabled: false }).translate(0, 0, -0.035),
      0,
      0,
      0,
      [0, (index / 3) * Math.PI * 2 + 0.5, 0]
    );
  }
  const ring = new THREE.TorusGeometry(0.13, 0.035, 6, 14).rotateY(Math.PI / 2);
  to.add(paint('ink'), ring, 0.385, 1.2);
  to.ball(paint('sky'), 0.12, 0.36, 1.2, 0, [0.4, 1, 1]);
}

/** Animals made of a few round shapes. The name picks one. */
export function smallAnimal(kit: PlaceKit, to: Joiner, name: string, indoors = false) {
  const paint = (colour: PlacePaint) => kit.paint(colour, indoors);
  const kinds = ['giraffe', 'elephant', 'bear', 'penguin', 'lion', 'turtle'] as const;
  const kind =
    kinds.find((each) => name.toLowerCase().includes(each)) ??
    kinds[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % kinds.length];
  const legs = (surface: any, high: number, thick: number, x: number, z: number) => {
    for (const ahead of [-x, x]) {
      for (const side of [-z, z]) to.rod(surface, [thick, thick * 0.9, high, 7], ahead, 0, side);
    }
  };
  if (kind === 'giraffe') {
    const [coat, spots] = [paint('sun'), paint('bark')];
    legs(coat, 0.55, 0.045, 0.2, 0.09);
    to.ball(coat, 0.2, 0, 0.62, 0, [1.55, 0.9, 0.8]);
    to.rod(coat, [0.09, 0.06, 0.72, 8], 0.22, 0.62, 0, [0, 0, -0.28]);
    to.ball(coat, 0.1, 0.5, 1.33, 0, [1.4, 0.8, 0.8]);
    for (const side of [-1, 1]) to.rod(spots, [0.012, 0.018, 0.12, 5], 0.42, 1.38, side * 0.035);
    for (const [x, y, z] of [
      [-0.16, 0.7, 0.13],
      [0, 0.64, 0.16],
      [0.15, 0.72, 0.13],
      [-0.08, 0.72, -0.13],
      [0.1, 0.64, -0.155],
      [0.3, 0.86, 0.055],
      [0.35, 1.06, 0.05],
      [0.3, 0.92, -0.055],
      [0.36, 1.12, -0.045],
    ]) {
      to.ball(spots, 0.05, x, y, z, [1, 0.9, 0.5]);
    }
  } else if (kind === 'elephant') {
    const skin = paint('slate');
    legs(skin, 0.3, 0.08, 0.2, 0.13);
    to.ball(skin, 0.3, 0, 0.47, 0, [1.25, 0.95, 0.9]);
    to.ball(skin, 0.2, 0.42, 0.58, 0);
    for (const side of [-1, 1]) {
      to.ball(skin, 0.17, 0.36, 0.6, side * 0.2, [0.3, 1.1, 0.9], [0, side * 0.5, 0]);
      to.rod(paint('foam'), [0.02, 0.008, 0.16, 6], 0.55, 0.46, side * 0.08, [0, 0, -1.2]);
    }
    to.rod(skin, [0.065, 0.045, 0.3, 7], 0.66, 0.24, 0, [0, 0, 0.25]);
    to.rod(skin, [0.04, 0.045, 0.14, 7], 0.66, 0.26, 0, [0, 0, -1.1]);
  } else if (kind === 'bear') {
    const fur = paint('bark');
    legs(fur, 0.22, 0.075, 0.18, 0.11);
    to.ball(fur, 0.25, 0, 0.36, 0, [1.35, 0.95, 0.9]);
    to.ball(fur, 0.16, 0.38, 0.5, 0);
    to.ball(paint('wood'), 0.08, 0.52, 0.46, 0, [1.1, 0.8, 0.9]);
    for (const side of [-1, 1]) to.ball(fur, 0.05, 0.34, 0.65, side * 0.1);
  } else if (kind === 'penguin') {
    to.ball(paint('ink'), 0.17, 0, 0.26, 0, [0.9, 1.45, 0.95]);
    to.ball(paint('foam'), 0.14, 0.045, 0.23, 0, [0.9, 1.35, 0.85]);
    to.ball(paint('ink'), 0.11, 0.01, 0.52, 0);
    to.rod(paint('sun'), [0.03, 0.005, 0.09, 6], 0.1, 0.52, 0, [0, 0, -Math.PI / 2]);
    for (const side of [-1, 1]) {
      to.ball(paint('ink'), 0.12, 0, 0.28, side * 0.17, [0.5, 1.1, 0.25], [side * -0.25, 0, 0]);
      to.ball(paint('sun'), 0.05, 0.05, 0.02, side * 0.07, [1.5, 0.4, 1]);
    }
  } else if (kind === 'lion') {
    const coat = paint('sun');
    legs(coat, 0.26, 0.055, 0.19, 0.09);
    to.ball(coat, 0.2, 0, 0.36, 0, [1.5, 0.85, 0.8]);
    to.ball(paint('bark'), 0.2, 0.3, 0.52, 0, [0.7, 1.05, 1.05]);
    to.ball(coat, 0.13, 0.4, 0.53, 0);
    to.bar(coat, 0.035, [-0.28, 0.4, 0], [-0.5, 0.58, 0.06]);
    to.ball(paint('bark'), 0.05, -0.51, 0.6, 0.06);
  } else {
    const skin = paint('lime');
    to.ball(paint('leaf'), 0.3, 0, 0.14, 0, [1.1, 0.7, 0.95]);
    to.rod(paint('leaf'), [0.33, 0.33, 0.05, 12], 0, 0.1);
    to.ball(skin, 0.1, 0.38, 0.2, 0, [1.2, 0.9, 0.9]);
    for (const ahead of [-0.22, 0.22]) {
      for (const side of [-1, 1]) to.ball(skin, 0.09, ahead, 0.06, side * 0.26, [1.2, 0.5, 0.8]);
    }
  }
}

/** Someone about as tall as a door handle's height and a half, on the move. */
export function smallPerson(kit: PlaceKit, to: Joiner, shirt: any) {
  to.rod(kit.paint('ink'), [0.035, 0.05, 0.17, 6], 0.03, 0, 0.03, [0, 0, -0.35]);
  to.rod(kit.paint('ink'), [0.035, 0.05, 0.17, 6], -0.03, 0, -0.03, [0, 0, 0.35]);
  to.rod(shirt, [0.055, 0.075, 0.19, 7], 0, 0.15, 0, [0, 0, -0.12]);
  to.ball(kit.paint('wood'), 0.06, 0.035, 0.41, 0);
  to.ball(shirt, 0.062, 0.03, 0.43, 0, [1.05, 0.6, 1.05]);
}

/** A tent with an open front, for two. */
export function smallTent(kit: PlaceKit, to: Joiner, colour: PlacePaint = 'accent') {
  const { THREE, paint } = kit;
  const side = new THREE.Shape([
    new THREE.Vector2(-0.5, 0),
    new THREE.Vector2(0.5, 0),
    new THREE.Vector2(0, 0.72),
  ]);
  const body = new THREE.ExtrudeGeometry(side, { depth: 1, bevelEnabled: false });
  to.add(paint(colour), body.translate(0, 0, -0.5).rotateY(Math.PI / 2), 0, 0, 0);
  const mouth = new THREE.Shape([
    new THREE.Vector2(-0.24, 0),
    new THREE.Vector2(0.24, 0),
    new THREE.Vector2(0, 0.5),
  ]);
  to.add(paint('ink'), new THREE.ShapeGeometry(mouth).rotateY(Math.PI / 2), 0.506, 0.01, 0);
  to.bar(paint('paper'), 0.03, [-0.56, 0.71, 0], [0.56, 0.71, 0]);
  for (const x of [-0.52, 0.52]) {
    for (const z of [-0.5, 0.5]) to.bar(paint('paper'), 0.022, [x, 0, z], [x, 0.72, 0]);
  }
}

/** An airplane with a high wing, about 2.6 across. */
export function smallPlane(kit: PlaceKit, to: Joiner) {
  const { paint } = kit;
  const along: Turn = [0, 0, -Math.PI / 2];
  to.rod(paint('paper'), [0.12, 0.27, 0.85, 10], -1.15, 0.5, 0, along);
  to.rod(paint('paper'), [0.27, 0.27, 0.75, 10], -0.3, 0.5, 0, along);
  to.rod(paint('accent'), [0.27, 0.2, 0.3, 10], 0.45, 0.5, 0, along);
  to.rod(paint('ink'), [0.05, 0.02, 0.12, 8], 0.75, 0.5, 0, along);
  to.box(paint('ink'), [0.02, 0.8, 0.07], 0.82, 0.1, 0, [0.6, 0, 0]);
  to.box(paint('ink'), [0.46, 0.18, 0.42], 0.05, 0.62);
  to.box(paint('accent'), [0.5, 0.05, 2.6], 0.06, 0.8);
  for (const side of [-1, 1]) to.box(paint('paper'), [0.51, 0.055, 0.3], 0.06, 0.797, side * 1.02);
  for (const side of [-1, 1]) {
    to.bar(paint('ink'), 0.03, [0.06, 0.42, side * 0.2], [0.06, 0.81, side * 0.8]);
    to.bar(paint('ink'), 0.035, [0.25, 0.4, side * 0.12], [0.25, 0.1, side * 0.36]);
    to.rod(paint('ink'), [0.1, 0.1, 0.07, 10], 0.25, 0.1, side * 0.36 - 0.035, ROUND);
  }
  to.box(paint('accent'), [0.3, 0.04, 0.9], -1.02, 0.53);
  to.box(paint('accent'), [0.3, 0.42, 0.05], -1.05, 0.54, 0, [0, 0, 0.12]);
  to.rod(paint('ink'), [0.05, 0.05, 0.05, 8], -1.05, 0.28, -0.025, ROUND);
  to.bar(paint('ink'), 0.03, [-1.05, 0.28, 0], [-1, 0.46, 0]);
}
