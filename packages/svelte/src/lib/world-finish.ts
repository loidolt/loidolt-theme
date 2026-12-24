import type { PlacePaint } from './world-places.js';

/**
 * What an island is made of, when it isn't painted like the others: printed in plastic, cut from
 * plywood by a laser, or drawn in a journal. A finish changes the colors of all paints and adds the
 * marks of the tool. `page` is the paper that things in `sketch` are drawn on.
 */
export type Finish = 'print' | 'ply' | 'sketch' | 'page';

/** Washes of ink and watercolor on cream paper. */
const WASHES: Record<PlacePaint, string> = {
  paper: '#efe5d1',
  foam: '#f6f0e2',
  ink: '#38404f',
  slate: '#66778a',
  stone: '#bcb09b',
  wood: '#c79f6d',
  bark: '#7d5538',
  leaf: '#73895c',
  lime: '#a9ad6c',
  trail: '#cbaa79',
  accent: '#3a6892',
  sun: '#e2a146',
  red: '#b05f45',
  sky: '#79a9a8',
  ice: '#bcd3cf',
  lake: '#2f5b6b',
};

/** The paints in each finish: spools of filament, kinds and shades of wood, and watercolors. */
export const FINISHES: Record<Finish, Record<PlacePaint, string>> = {
  sketch: WASHES,
  page: WASHES,
  print: {
    paper: '#e9e2d3',
    foam: '#ece6d8',
    ink: '#434447',
    slate: '#56585b',
    stone: '#b5ada0',
    wood: '#c58648',
    bark: '#6f5034',
    leaf: '#4c8649',
    lime: '#93a23b',
    trail: '#dcc6ac',
    accent: '#d27a37',
    sun: '#dcab30',
    red: '#b3402d',
    sky: '#477ea8',
    ice: '#9dbccb',
    lake: '#39648f',
  },
  ply: {
    paper: '#e9cf9f',
    foam: '#e9cf9f',
    ink: '#5b3d27',
    slate: '#a67748',
    stone: '#c99f69',
    wood: '#dab37a',
    bark: '#855935',
    leaf: '#b88a56',
    lime: '#cfa366',
    trail: '#855935',
    accent: '#b06f3e',
    sun: '#e5bd77',
    red: '#a5623c',
    sky: '#e2c38c',
    ice: '#e9cf9f',
    lake: '#477c8c',
  },
};

const AT = '#include <normal_fragment_begin>';

/** Pencil lines on whatever turns away from the light, `apart` from each other. */
const pencil = (apart: number, strong: number) => `
  vec3 upright = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  vec3 lamp = (viewMatrix * vec4(-0.52, 0.64, 0.56, 0.0)).xyz;
  float flatness = smoothstep(0.9, 0.985, dot(normal, upright));
  float dark = (1.0 - flatness) * smoothstep(0.95, 0.1, dot(normal, lamp));
  float shaky = drawNoise(madeAt.xz * 1.7 + madeAt.y) * 0.9;
  float hatch = dot(madeAt, vec3(0.62, 1.0, 0.38)) / ${apart.toFixed(3)} + shaky;
  float broken = smoothstep(0.12, 0.45, drawNoise(vec2(floor(hatch) * 7.3, dot(madeAt, vec3(1.0, -0.6, 0.8)) * 1.6)));
  float line = smoothstep(0.86 - dark * 0.36, 1.0, abs(fract(hatch) - 0.5) * 2.0);
  float plain = 1.0 - smoothstep(0.35, 0.9, fwidth(hatch));
  float drawn = dark * ${strong.toFixed(3)} * mix(0.3, line * broken, plain);`;
const DRAWN = `varying vec3 madeAt;
  float drawHash(vec2 at) { return fract(sin(dot(at, vec2(41.3, 289.1))) * 4375.85); }
  float drawNoise(vec2 at) {
    vec2 cell = floor(at);
    vec2 part = smoothstep(0.0, 1.0, fract(at));
    return mix(
      mix(drawHash(cell), drawHash(cell + vec2(1.0, 0.0)), part.x),
      mix(drawHash(cell + vec2(0.0, 1.0)), drawHash(cell + vec2(1.0, 1.0)), part.x),
      part.y
    );
  }`;
/** How high the pages of a journal are stacked; what is higher is drawn on them. */
const PAGES = 1.3;
const SEPIA = 'vec3(0.13, 0.078, 0.045)';

const LOOKS: Record<Finish, { vertex: [string, string]; fragment: [string, string] }> = {
  // Thin layers, one on top of the other, and the lines of the last one where it is flat.
  print: {
    vertex: ['varying vec3 madeAt;', 'madeAt = position;'],
    fragment: [
      'varying vec3 madeAt;',
      `{
        vec3 upright = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
        float flatness = smoothstep(0.985, 0.999, abs(dot(normal, upright)));
        float layer = madeAt.y / 0.055;
        float seen = (1.0 - smoothstep(0.3, 0.85, fwidth(layer))) * (1.0 - flatness);
        float groove = abs(fract(layer) - 0.5) * 2.0;
        diffuseColor.rgb *= 1.0 - seen * 0.24 * smoothstep(0.5, 1.0, groove);
        normal = normalize(normal + upright * (fract(layer) - 0.5) * 0.45 * seen);
        float pass = (madeAt.x + madeAt.z) * 0.7071 / 0.055;
        float drawn = (1.0 - smoothstep(0.3, 0.85, fwidth(pass))) * flatness;
        diffuseColor.rgb *= 1.0 - drawn * 0.13 * smoothstep(0.4, 1.0, abs(fract(pass) - 0.5) * 2.0);
      }`,
    ],
  },
  // Watercolor that dried unevenly, shaded with a pencil.
  sketch: {
    vertex: ['varying vec3 madeAt;', 'madeAt = position;'],
    fragment: [
      DRAWN,
      `{
        ${pencil(0.1, 0.5)}
        diffuseColor.rgb *= 0.93 + 0.13 * drawNoise(madeAt.xz * 2.6 + madeAt.y * 2.1);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${SEPIA}, drawn);
      }`,
    ],
  },
  // A ruled page: the edges of all the pages below it at its sides, and hills drawn on it.
  page: {
    vertex: ['varying vec3 madeAt;', 'madeAt = position;'],
    fragment: [
      DRAWN,
      `{
        ${pencil(0.2, 0.85)}
        float low = smoothstep(${PAGES.toFixed(2)}, ${(PAGES - 0.2).toFixed(2)}, madeAt.y);
        float leaf = madeAt.y / 0.085;
        float edge = smoothstep(0.35, 1.0, abs(fract(leaf) - 0.5) * 2.0);
        edge = mix(edge, 0.35, smoothstep(0.35, 0.9, fwidth(leaf)));
        drawn = mix(drawn, edge * 0.42 * (1.0 - flatness), low);
        float row = madeAt.z / 0.62;
        float ruled = smoothstep(0.055, 0.02, abs(fract(row) - 0.5)) * flatness;
        ruled *= 1.0 - smoothstep(0.03, 0.12, fwidth(row));
        float wash = drawNoise(madeAt.xz * 0.21 + 3.7) * 0.7 + drawNoise(madeAt.xz * 0.8) * 0.3;
        diffuseColor.rgb = mix(
          diffuseColor.rgb,
          diffuseColor.rgb * vec3(0.66, 0.8, 0.5),
          smoothstep(0.42, 0.7, wash) * flatness * 0.8 * step(${(PAGES * 0.6).toFixed(2)}, madeAt.y)
        );
        diffuseColor.rgb *= 0.95 + 0.08 * drawNoise(madeAt.xz * 5.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.25, 0.42), ruled * 0.4);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${SEPIA}, drawn);
      }`,
    ],
  },
  // Grain on the face of a sheet, and burnt plies along its edge.
  ply: {
    vertex: ['attribute vec3 cut;\nvarying vec3 cutAt;', 'cutAt = cut;'],
    fragment: [
      `varying vec3 cutAt;
      float plyHash(vec2 at) { return fract(sin(dot(at, vec2(41.3, 289.1))) * 4375.85); }
      float plyNoise(vec2 at) {
        vec2 cell = floor(at);
        vec2 part = smoothstep(0.0, 1.0, fract(at));
        return mix(
          mix(plyHash(cell), plyHash(cell + vec2(1.0, 0.0)), part.x),
          mix(plyHash(cell + vec2(0.0, 1.0)), plyHash(cell + vec2(1.0, 1.0)), part.x),
          part.y
        );
      }`,
      `{
        float seed = fract(cutAt.z);
        if (cutAt.z < 1.0) {
          vec2 along = vec2(cutAt.x * 0.55, cutAt.y * 5.0) + seed * 37.0;
          float wave = plyNoise(along * vec2(1.0, 0.35)) * 2.6;
          float ring = plyNoise(vec2(along.x, along.y + wave));
          float fine = plyNoise(vec2(along.x * 2.0, along.y * 7.0));
          float clear = 1.0 - smoothstep(0.4, 1.4, fwidth(along.y * 7.0));
          diffuseColor.rgb *= 0.93 + 0.1 * seed;
          diffuseColor.rgb *= mix(vec3(1.05), vec3(0.8, 0.74, 0.66), ring * 0.75);
          diffuseColor.rgb *= 1.0 - clear * 0.13 * fine;
        } else {
          float clear = 1.0 - smoothstep(0.4, 1.1, fwidth(cutAt.y));
          float dark = step(0.5, fract(cutAt.y * 0.5));
          vec3 burnt = diffuseColor.rgb * vec3(0.44, 0.35, 0.28);
          diffuseColor.rgb = burnt * (1.0 + clear * (0.42 - dark * 0.75));
        }
      }`,
    ],
  },
};

/** Gives a material the marks of its finish. Before it gets anything else but snow. */
export function finishWith(material: any, finish: Finish): any {
  const before = material.onBeforeCompile;
  const { vertex, fragment } = LOOKS[finish];
  material.onBeforeCompile = (shader: any, renderer: any) => {
    before?.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vertex[0]}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex[1]}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragment[0]}`)
      .replace(AT, `${AT}\n${fragment[1]}`);
  };
  const snow = String(before);
  material.customProgramCacheKey = () => `${finish}|${snow}`;
  material.userData.finish = finish;
  // Plastic shines a little.
  if (finish === 'print') material.roughness = 0.58;
  return material;
}

type Corner = [number, number, number];

/** Kinds of shape that no saw could cut from a sheet, so they are stacked from slices. */
const ROUND = ['SphereGeometry', 'IcosahedronGeometry', 'ConeGeometry'];

/** The outline around some points. */
export function hullOf(points: Array<[number, number]>): Array<[number, number]> {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (from: typeof sorted) => {
    const line: typeof sorted = [];
    for (const point of from) {
      while (line.length > 1) {
        const [[ax, ay], [bx, by]] = line.slice(-2);
        if ((bx - ax) * (point[1] - ay) - (by - ay) * (point[0] - ax) > 1e-9) break;
        line.pop();
      }
      line.push(point);
    }
    line.pop();
    return line;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/**
 * The same shape as something cut from sheets. Its corners know where in the sheet they are: along
 * and across the grain for a face, or which ply for an edge.
 */
export function cutFromSheets(THREE: any, geometry: any): any {
  if (geometry.attributes.cut) return geometry;
  const loose = geometry.index ? geometry.toNonIndexed() : geometry;
  const { position, normal } = loose.attributes;
  loose.computeBoundingBox();
  const { min, max } = loose.boundingBox;
  const size: Corner = [max.x - min.x, max.y - min.y, max.z - min.z];
  const seed = Math.abs(Math.sin(size[0] * 91.7 + size[1] * 47.3 + size[2] * 13.1 + min.x)) * 0.98;
  const tapered =
    geometry.type === 'CylinderGeometry' &&
    Math.abs(geometry.parameters.radiusTop - geometry.parameters.radiusBottom) > 0.08;
  const points: number[] = [];
  const normals: number[] = [];
  const cuts: number[] = [];
  const corner = (at: Corner, way: Corner, u: number, v: number, w: number) => {
    points.push(...at);
    normals.push(...way);
    cuts.push(u, v, w);
  };

  if ((ROUND.includes(geometry.type) || tapered) && Math.max(...size) > 0.12) {
    const count = Math.min(12, Math.max(2, Math.round(size[1] / 0.09)));
    const thick = size[1] / count;
    for (let slice = 0; slice < count; slice += 1) {
      const level = min.y + (slice + 0.5) * thick;
      const met: Array<[number, number]> = [];
      for (let face = 0; face < position.count; face += 3) {
        for (const [one, two] of [
          [0, 1],
          [1, 2],
          [2, 0],
        ]) {
          const [ay, by] = [position.getY(face + one), position.getY(face + two)];
          if (ay > level === by > level) continue;
          const share = (level - ay) / (by - ay);
          const between = (a: number, b: number) => a + (b - a) * share;
          met.push([
            between(position.getX(face + one), position.getX(face + two)),
            between(position.getZ(face + one), position.getZ(face + two)),
          ]);
        }
      }
      const outline = hullOf(met);
      if (outline.length < 3) continue;
      const [low, high] = [min.y + slice * thick, min.y + (slice + 1) * thick];
      const w = (seed + slice * 0.37) % 0.98;
      let run = 0;
      outline.forEach(([ax, az], at) => {
        const [bx, bz] = outline[(at + 1) % outline.length];
        const long = Math.hypot(bx - ax, bz - az) || 1;
        const out: Corner = [(bz - az) / long, 0, -(bx - ax) / long];
        const [from, to] = [slice * 5, slice * 5 + 5];
        corner([ax, low, az], out, run, from, 2 + w);
        corner([ax, high, az], out, run, to, 2 + w);
        corner([bx, high, bz], out, run + long, to, 2 + w);
        corner([ax, low, az], out, run, from, 2 + w);
        corner([bx, high, bz], out, run + long, to, 2 + w);
        corner([bx, low, bz], out, run + long, from, 2 + w);
        run += long;
        if (at === 0 || at === outline.length - 1) return;
        const [ox, oz] = outline[0];
        for (const [x, z] of [
          [ox, oz],
          [bx, bz],
          [ax, az],
        ])
          corner([x, high, z], [0, 1, 0], x, z, w);
        for (const [x, z] of [
          [ox, oz],
          [ax, az],
          [bx, bz],
        ])
          corner([x, low, z], [0, -1, 0], x, z, w);
      });
    }
  } else {
    const thin = size.indexOf(Math.min(...size));
    const [first, second] = [0, 1, 2].filter((axis) => axis !== thin);
    // The grain runs along a board.
    const [along, across] = size[first] >= size[second] ? [first, second] : [second, first];
    // Something thick is a box of sheets, and all its sides are faces.
    const box = size[thin] > 0.3;
    const plies = 5 * Math.max(1, Math.ceil(size[thin] / 0.14));
    for (let at = 0; at < position.count; at += 1) {
      const spot: Corner = [position.getX(at), position.getY(at), position.getZ(at)];
      const way: Corner = [normal.getX(at), normal.getY(at), normal.getZ(at)];
      if (box) {
        const facing = way.map(Math.abs);
        const [u, v] =
          facing[1] > 0.7 ? [0, 2] : facing[0] > facing[2] ? [2, 1] : ([0, 1] as const);
        corner(spot, way, spot[u], spot[v], seed);
      } else if (Math.abs(way[thin]) > 0.6) corner(spot, way, spot[along], spot[across], seed);
      else {
        const from = [min.x, min.y, min.z][thin];
        corner(spot, way, spot[along], ((spot[thin] - from) / size[thin]) * plies, 2 + seed);
      }
    }
    const square = (at: number) => {
      const near = (value: number, a: number, b: number) =>
        Math.min(Math.abs(value - a), Math.abs(value - b)) < 1e-4;
      return (
        near(position.getX(at), min.x, max.x) &&
        near(position.getY(at), min.y, max.y) &&
        near(position.getZ(at), min.z, max.z)
      );
    };
    if (box && Array.from({ length: position.count }, (_, at) => at).every(square)) {
      // Its sides hold on to each other by their fingers.
      const count = Math.max(3, Math.round(size[1] / 0.17) | 1);
      const tall = size[1] / count;
      const wide = 0.055;
      for (const [axis, other] of [
        [0, 2],
        [2, 0],
      ]) {
        for (const side of [-1, 1]) {
          for (const end of [-1, 1]) {
            for (let finger = axis === 0 ? 0 : 1; finger < count; finger += 2) {
              const flat = (side > 0 ? [max.x, max.y, max.z] : [min.x, min.y, min.z])[axis];
              const rim = (end > 0 ? [max.x, max.y, max.z] : [min.x, min.y, min.z])[other];
              const put = (off: number, up: number) => {
                const spot: Corner = [0, min.y + (finger + up) * tall, 0];
                spot[axis] = flat + side * 0.006;
                spot[other] = rim - end * off * wide;
                const way: Corner = [0, 0, 0];
                way[axis] = side;
                corner(spot, way, spot[1], off * 5, 2 + seed);
              };
              const quad: Array<[number, number]> = [
                [0, 0],
                [0, 1],
                [1, 1],
                [0, 0],
                [1, 1],
                [1, 0],
              ];
              // Which way round it is seen from outside.
              if (side * end > 0 !== (axis === 0)) quad.reverse();
              for (const [off, up] of quad) put(off, up);
            }
          }
        }
      }
    }
  }
  geometry.dispose();
  if (loose !== geometry) loose.dispose();
  const made = new THREE.BufferGeometry();
  made.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  made.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  made.setAttribute('cut', new THREE.Float32BufferAttribute(cuts, 3));
  return made;
}

/**
 * The parts of a model by their names, `scale` times as large: on the ground, around their middle,
 * and in colors that are a little weathered, like all else here.
 */
export function partsOf(THREE: any, model: any, scale: number): Map<string, any> {
  const parts = new Map<string, any>();
  const worn = new THREE.Color('#8b7b66');
  const tone = new THREE.Color();
  const point = new THREE.Vector3();
  model.updateMatrixWorld(true);
  model.traverse((part: any) => {
    if (!part.isMesh || !part.name || !part.geometry.attributes.color) return;
    const { index, attributes } = part.geometry;
    const count = index?.count ?? attributes.position.count;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let at = 0; at < count; at += 1) {
      const from = index ? index.getX(at) : at;
      point.fromBufferAttribute(attributes.position, from).applyMatrix4(part.matrixWorld);
      point.multiplyScalar(scale).toArray(positions, at * 3);
      tone.fromBufferAttribute(attributes.color, from).lerp(worn, 0.26);
      // White would burn out in the sun.
      tone.multiplyScalar(0.88).toArray(colors, at * 3);
    }
    const made = new THREE.BufferGeometry();
    made.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    made.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    made.computeBoundingBox();
    const { min, max } = made.boundingBox;
    made.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2);
    made.computeVertexNormals();
    parts.set(part.name, made);
    part.geometry.dispose();
  });
  return parts;
}
