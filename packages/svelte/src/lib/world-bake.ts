/*
 * An island is made of hundreds of small things in some twenty paints. Each of them costs the
 * processor a draw in every frame, and one more for its shadow. The paints only differ in colour,
 * so here everything that stands still becomes one thing that carries the colours itself.
 */

/** Something that moves by itself, and so can't become part of what stands still. */
export function moving(object: any): any {
  object.userData.moves = true;
  return object;
}

export interface Baked {
  mesh: any;
  /** Takes over the colours of the paints anew. */
  recolor(): void;
}

/** The parts of an object that can be baked: in one of the `paints`, and standing still. */
export function stillParts(
  object: any,
  paints: { has(material: any): boolean },
  skip: (object: any) => boolean = () => false
): any[] {
  const found: any[] = [];
  const look = (part: any) => {
    if (!part.visible || part.userData.moves || skip(part)) return;
    if (part.isMesh && !part.isInstancedMesh && paints.has(part.material)) found.push(part);
    for (const child of part.children) look(child);
  };
  look(object);
  return found;
}

/** One mesh with `surface` that looks like all of `parts` together, for a place inside `root`. */
export function bake(THREE: any, parts: any[], root: any, surface: any): Baked {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert();
  const place = new THREE.Matrix4();
  const upright = new THREE.Matrix3();
  const point = new THREE.Vector3();
  const lengthOf = ({ geometry }: any) =>
    geometry.index?.count ?? geometry.attributes.position.count;
  const total = parts.reduce((sum, part) => sum + lengthOf(part), 0);
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const cuts = parts.some(({ geometry }) => geometry.attributes.cut)
    ? new Float32Array(total * 3)
    : null;
  let start = 0;
  const runs = parts.map((part) => {
    const { index, attributes } = part.geometry;
    const count = lengthOf(part);
    place.multiplyMatrices(home, part.matrixWorld);
    upright.getNormalMatrix(place);
    for (let at = 0; at < count; at += 1) {
      const from = index ? index.getX(at) : at;
      const to = (start + at) * 3;
      point.fromBufferAttribute(attributes.position, from).applyMatrix4(place);
      point.toArray(positions, to);
      point.fromBufferAttribute(attributes.normal, from).applyNormalMatrix(upright);
      point.toArray(normals, to);
      if (cuts && attributes.cut) {
        point.fromBufferAttribute(attributes.cut, from).toArray(cuts, to);
      }
    }
    const run = { start, count, material: part.material, tones: null as Float32Array | null };
    if (part.material.vertexColors && attributes.color) {
      run.tones = new Float32Array(count * 3);
      for (let at = 0; at < count; at += 1) {
        point.fromBufferAttribute(attributes.color, index ? index.getX(at) : at);
        point.toArray(run.tones, at * 3);
      }
    }
    start += count;
    return run;
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (cuts) geometry.setAttribute('cut', new THREE.BufferAttribute(cuts, 3));
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.receiveShadow = true;
  const recolor = () => {
    for (const { start: first, count, material, tones } of runs) {
      const { r, g, b } = material.color;
      for (let at = 0; at < count; at += 1) {
        const to = (first + at) * 3;
        colors[to] = r * (tones?.[at * 3] ?? 1);
        colors[to + 1] = g * (tones?.[at * 3 + 1] ?? 1);
        colors[to + 2] = b * (tones?.[at * 3 + 2] ?? 1);
      }
    }
    geometry.attributes.color.needsUpdate = true;
  };
  return { mesh, recolor };
}
