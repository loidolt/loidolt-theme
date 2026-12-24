/** What is new on an island, and the sign at its dock that says so. */

import type { WorldIsland } from './types.js';

export interface News {
  name: string;
  /** `island/place` or `island/place/item`. */
  path: string;
}

/** Everything marked as new on an island, or the island itself. */
export function newsOf({ id, name, isNew, places }: WorldIsland): News[] {
  if (isNew) return [{ name, path: id }];
  return places.flatMap((place) => {
    const items = (place.items ?? [])
      .filter((item) => item.isNew)
      .map((item) => ({ name: item.label, path: `${id}/${place.id}/${item.id}` }));
    // What is new there can also be further in than what is on show.
    return items.length || !place.isNew
      ? items
      : [{ name: place.label, path: `${id}/${place.id}` }];
  });
}

interface SignKit {
  THREE: any;
  wood: any;
  bark: any;
  /** A surface like all others, for the painted board. */
  board: (texture: any) => any;
  fonts: { display: string; body: string };
}

/** Breaks a name into lines that fit, and leaves out what is too much. */
export function fitLines(
  words: string,
  width: number,
  most: number,
  measure: (text: string) => number
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of words.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (measure(longer) <= width || !line) {
      line = longer;
      continue;
    }
    lines.push(line);
    line = word;
  }
  lines.push(line);
  if (lines.length <= most) return lines;
  let last = lines[most - 1];
  while (last && measure(`${last}…`) > width) last = last.slice(0, -1).trimEnd();
  return [...lines.slice(0, most - 1), `${last}…`];
}

const BOARD = { wide: 1.15, high: 0.72 };

/** A board on two posts, for a dock. Whoever arrives can read it, and so can whoever leaves. */
export function buildSign(
  { THREE, wood, bark, board, fonts }: SignKit,
  news: News[],
  whole: boolean
) {
  const sign = new THREE.Group();
  // Next to the dock near its inner end, on the side without the lantern.
  // Turned half away from it, so that it isn't seen edge-on from the water or the shore.
  sign.position.set(0.85, 0, -1.4);
  sign.rotation.y = Math.PI * 0.7;
  const add = (geometry: any, material: any, x: number, y: number, z = 0) => {
    const made = new THREE.Mesh(geometry, material);
    made.position.set(x, y, z);
    made.castShadow = made.receiveShadow = true;
    sign.add(made);
    return made;
  };
  const middle = 1.2;
  for (const side of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.035, 0.045, 2.2, 6), bark, side * 0.5, 0.5);
  }
  add(new THREE.BoxGeometry(BOARD.wide + 0.08, BOARD.high + 0.08, 0.06), wood, 0, middle);

  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [BOARD.wide, BOARD.high].map((each) => Math.round(each * 480));
  const pen = canvas.getContext('2d');
  if (pen) {
    const { width, height } = canvas;
    pen.fillStyle = '#f1e7d2';
    pen.fillRect(0, 0, width, height);
    pen.fillStyle = '#3a2f26';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.font = `104px ${fonts.display}`;
    pen.fillText(whole ? 'New island' : 'New', width / 2, height * 0.24, width * 0.9);
    const size = 50;
    pen.font = `${size}px ${fonts.body}`;
    const [first, ...others] = news;
    const more = others.length ? 1 : 0;
    const lines = fitLines(
      first.name,
      width * 0.9,
      2 + (1 - more),
      (text) => pen.measureText(text).width
    );
    if (more) lines.push(`and ${others.length} more`);
    lines.forEach((line, index) =>
      pen.fillText(line, width / 2, height * 0.5 + index * size * 1.16, width * 0.94)
    );
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const face = board(texture);
  for (const back of [0, 1]) {
    const made = add(
      new THREE.PlaneGeometry(BOARD.wide, BOARD.high),
      face,
      0,
      middle,
      back ? -0.036 : 0.036
    );
    made.castShadow = false;
    made.rotation.y = back * Math.PI;
  }
  return sign;
}
