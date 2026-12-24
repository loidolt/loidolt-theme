/**
 * How far the light of lamps gets before something solid stops it. The height of everything that
 * stands still is kept as a map. From that follows, for every direction around a lamp, how high its
 * shadow reaches further out. That is worked out once for a lamp that stays where it is, and costs
 * the graphics chip a single look at a picture, where real shadows would mean drawing it all again.
 */

/** Directions around a lamp, steps outward, and how far the last of those is. */
export const AROUND = 192;
export const ALONG = 56;
export const FURTHEST = 44;
/** A row more on either side, so that the directions close into a circle. */
export const ROWS = AROUND + 2;
const LOWEST = -2;
const RANGE = 20;
const CELL = 0.25;

const byteOf = (height: number) =>
  Math.min(255, Math.max(0, Math.round(((height - LOWEST) / RANGE) * 255)));
const heightOf = (byte: number) => (byte / 255) * RANGE + LOWEST;

/** The height of what stands in a square around a spot. */
export function createTops(middle: { x: number; z: number }, size: number) {
  const count = Math.ceil(size / CELL);
  const west = middle.x - size / 2;
  const north = middle.z - size / 2;
  const tops = new Uint8Array(count * count);

  /** Adds a triangle, given as the x, y and z of its three corners. */
  function add(points: ArrayLike<number>) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = Array.from(points, (value, index) =>
      index % 3 === 1 ? value : (value - (index % 3 ? north : west)) / CELL - 0.5
    );
    const flat = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    // Upright ones hide nothing that the ones on top of them don't.
    if (Math.abs(flat) < 1e-6) return;
    const last = count - 1;
    for (
      let z = Math.max(0, Math.ceil(Math.min(az, bz, cz)));
      z <= Math.min(last, Math.max(az, bz, cz));
      z += 1
    ) {
      for (
        let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx)));
        x <= Math.min(last, Math.max(ax, bx, cx));
        x += 1
      ) {
        const a = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / flat;
        const b = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / flat;
        if (a < 0 || b < 0 || a + b > 1) continue;
        const byte = byteOf(a * ay + b * by + (1 - a - b) * cy);
        if (byte > tops[z * count + x]) tops[z * count + x] = byte;
      }
    }
  }

  function topAt(x: number, z: number) {
    const column = Math.floor((x - west) / CELL);
    const row = Math.floor((z - north) / CELL);
    if (column < 0 || row < 0 || column >= count || row >= count) return LOWEST;
    return heightOf(tops[row * count + column]);
  }

  /**
   * Looks around from a lamp, and writes how high its shadows are into a block of rows. What is
   * closer than `from` belongs to the lamp itself; beyond `until` nobody would see its light.
   */
  function survey(
    lamp: { x: number; y: number; z: number },
    from: number,
    until: number,
    into: Uint8Array,
    block = 0
  ) {
    const start = block * ROWS * ALONG;
    for (let row = 0; row < AROUND; row += 1) {
      const angle = (row / AROUND) * Math.PI * 2;
      const [outX, outZ] = [Math.cos(angle), Math.sin(angle)];
      let away = from;
      let steepest = -Infinity;
      for (let step = 0; step < ALONG; step += 1) {
        const far = ((step + 0.5) / ALONG) ** 2 * FURTHEST;
        while (away <= far && away <= until) {
          const top = topAt(lamp.x + outX * away, lamp.z + outZ * away);
          if (top > LOWEST) steepest = Math.max(steepest, (top - lamp.y) / away);
          away += Math.max(CELL, away * 0.03);
        }
        into[start + (row + 1) * ALONG + step] = byteOf(lamp.y + steepest * far);
      }
    }
    into.copyWithin(start, start + AROUND * ALONG, start + (AROUND + 1) * ALONG);
    into.copyWithin(start + (AROUND + 1) * ALONG, start + ALONG, start + 2 * ALONG);
  }

  return { add, topAt, survey };
}

export type Tops = ReturnType<typeof createTops>;

/** All on an object that casts a shadow, except what `skip` leaves out. */
export function castersOf(object: any, skip: (material: any) => boolean): any[] {
  object.updateMatrixWorld(true);
  const parts: any[] = [];
  object.traverse((part: any) => {
    if (part.isMesh && part.castShadow && !skip(part.material)) parts.push(part);
  });
  return parts;
}

/** Adds things that cast a shadow. */
export function addTops(THREE: any, tops: Tops, parts: any[]) {
  const point = new THREE.Vector3();
  const place = new THREE.Matrix4();
  const corners = new Float32Array(9);
  for (const part of parts) {
    const { index, attributes } = part.geometry;
    const count = index?.count ?? attributes.position.count;
    for (let copy = 0; copy < (part.isInstancedMesh ? part.count : 1); copy += 1) {
      place.copy(part.matrixWorld);
      if (part.isInstancedMesh) {
        part.getMatrixAt(copy, place);
        place.premultiply(part.matrixWorld);
      }
      for (let at = 0; at < count; at += 1) {
        point.fromBufferAttribute(attributes.position, index ? index.getX(at) : at);
        point.applyMatrix4(place).toArray(corners, (at % 3) * 3);
        if (at % 3 === 2) tops.add(corners);
      }
    }
  }
}

/** A picture of so many blocks, for the shaders to look at. */
export function reachMap(THREE: any, blocks: number) {
  const map = new THREE.DataTexture(
    new Uint8Array(ALONG * ROWS * blocks),
    ALONG,
    ROWS * blocks,
    THREE.RedFormat
  );
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** `reached(map, block, lamp, at)`: how much of a lamp's light gets to a spot, 0–1. */
export const REACHED = /* glsl */ `
  float reached(sampler2D map, float block, vec3 lamp, vec3 at) {
    vec2 off = at.xz - lamp.xz;
    // From a little closer, so that what faces the lamp doesn't lie in its own shadow.
    float along = sqrt(max(length(off) - 0.45, 0.0) / ${FURTHEST.toFixed(1)});
    float around = fract(atan(off.y, off.x + 1e-5) / 6.2831853) * ${AROUND.toFixed(1)} + 1.5;
    float row = (block * ${ROWS.toFixed(1)} + around) / float(textureSize(map, 0).y);
    float shadow = texture2D(map, vec2(along, row)).r * ${RANGE.toFixed(1)} + ${LOWEST.toFixed(1)};
    return smoothstep(-0.35, 0.1, at.y - shadow);
  }
`;
