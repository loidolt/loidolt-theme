import { mergeParts } from './world-merge.js';
import { ITEM_SIZE } from './world-places.js';

interface Looks {
  /** What metal mirrors. */
  environment: any;
  /** For bare CAD shapes, as in `ModelViewer`. */
  bare: any;
  /** Told about each surface that mirrors the environment. */
  onsurface?: (surface: any) => void;
}

/**
 * Makes a loaded model ready to stand among the things on show: `ITEM_SIZE` large, its base in the
 * middle, turned a little to the side, and with surfaces that suit the light there.
 */
export function prepareModel(THREE: any, loaded: any, { environment, bare, onsurface }: Looks) {
  const model = mergeParts(THREE, loaded);
  const size = new THREE.Box3().setFromObject(model);
  const extent = size.getSize(new THREE.Vector3());
  const scale = ITEM_SIZE / Math.max(extent.x, extent.y, extent.z, 1e-6);
  const centre = size.getCenter(new THREE.Vector3());
  model.position.set(-centre.x * scale, -size.min.y * scale, -centre.z * scale);
  model.scale.multiplyScalar(scale);
  model.traverse((part: any) => {
    if (!part.isMesh) return;
    part.castShadow = part.receiveShadow = true;
    part.material = [part.material].flat().map((surface: any) => {
      if (surface.metalness === 1 && surface.roughness === 1 && !surface.metalnessMap) {
        surface.metalness = 0;
        surface.roughness = 0.62;
      }
      surface.side = THREE.DoubleSide;
      // Pure white would burn out in the sun, and lose its shape with it.
      const { r = 0, g = 0, b = 0 } = surface.map ? {} : (surface.color ?? {});
      const glare = Math.max(r, g, b) / 0.5;
      surface.envMap = environment;
      onsurface?.(surface);
      const isBare = !surface.name && !surface.map && surface.color?.getHexString() === 'ffffff';
      if (glare > 1) surface.color.multiplyScalar(1 / glare);
      return isBare ? bare : surface;
    });
    if (part.material.length === 1) part.material = part.material[0];
  });
  const turned = new THREE.Group();
  turned.rotation.y = 0.6;
  turned.add(model);
  return turned;
}
