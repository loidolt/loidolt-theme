/*
 * CAD programs often write every face of a model as a part of its own, thousands of them in a few
 * colors. Each part costs the processor a draw in every frame, so here the ones that look the same
 * become one.
 */

const SHARED = ['position', 'normal', 'uv', 'color'];

/** What two surfaces must have in common to be drawn as one. Their names don't count. */
function lookOf(surface: any): string {
  const { color, emissive, map } = surface;
  // Pictures other than the plain one are rare here, so those surfaces are left as they are.
  const special = Object.entries(surface).some(
    ([name, value]) => name !== 'map' && (value as any)?.isTexture
  );
  return [
    special && surface.uuid,
    surface.type,
    color?.getHexString(),
    emissive?.getHexString(),
    surface.emissiveIntensity,
    map?.uuid,
    surface.metalness,
    surface.roughness,
    surface.opacity,
    surface.transparent,
    surface.alphaTest,
    surface.side,
    surface.flatShading,
    surface.vertexColors,
  ].join();
}

/** The same model in as few parts as its looks allow. One that moves by itself is left as it is. */
export function mergeParts(THREE: any, model: any): any {
  const alike = new Map<string, any[]>();
  let plain = true;
  model.updateMatrixWorld(true);
  model.traverse((part: any) => {
    if (!part.geometry) return;
    const { attributes, morphAttributes } = part.geometry;
    if (
      part.isSkinnedMesh ||
      part.isInstancedMesh ||
      Array.isArray(part.material) ||
      Object.keys(morphAttributes).length
    ) {
      plain = false;
      return;
    }
    const kept = SHARED.filter((name) => attributes[name]);
    const key = [part.type, lookOf(part.material), ...kept].join();
    alike.set(key, [...(alike.get(key) ?? []), part]);
  });
  if (!plain) return model;

  const merged = new THREE.Group();
  const point = new THREE.Vector3();
  const upright = new THREE.Matrix3();
  for (const parts of alike.values()) {
    const [first] = parts;
    // Lines and points that hang together can't be joined end to end.
    if (parts.length === 1 || !(first.isMesh || first.isLineSegments)) {
      for (const part of parts) {
        // Its own children are in the list too.
        part.clear();
        part.matrix.copy(part.matrixWorld);
        part.matrixAutoUpdate = false;
        merged.add(part);
      }
      continue;
    }
    const names = SHARED.filter((name) => first.geometry.attributes[name]);
    const values: Record<string, number[]> = Object.fromEntries(names.map((name) => [name, []]));
    const corners: number[] = [];
    let start = 0;
    for (const { geometry, matrixWorld } of parts) {
      const { index, attributes } = geometry;
      const count = attributes.position.count;
      upright.getNormalMatrix(matrixWorld);
      for (const name of names) {
        const from = attributes[name];
        const into = values[name];
        for (let at = 0; at < count; at += 1) {
          if (name === 'position' || name === 'normal') {
            point.fromBufferAttribute(from, at);
            if (name === 'position') point.applyMatrix4(matrixWorld);
            else point.applyNormalMatrix(upright);
            into.push(point.x, point.y, point.z);
          } else {
            into.push(from.getX(at), from.getY(at));
            if (name === 'color') into.push(from.getZ(at));
          }
        }
      }
      // A mirrored part has its faces the other way round.
      const flip = first.isMesh && matrixWorld.determinant() < 0 ? [0, 2, 1] : [0, 1, 2];
      const size = index?.count ?? count;
      for (let at = 0; at < size; at += 1) {
        const corner = first.isMesh ? at - (at % 3) + flip[at % 3] : at;
        corners.push(start + (index ? index.getX(corner) : corner));
      }
      start += count;
    }
    const geometry = new THREE.BufferGeometry();
    for (const name of names) {
      const width = name === 'uv' ? 2 : 3;
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(values[name], width));
    }
    geometry.setIndex(corners);
    merged.add(new first.constructor(geometry, first.material));
  }
  return merged;
}
