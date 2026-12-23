import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mergeParts } from '../src/lib/world-merge.js';

const wood = () => new THREE.MeshStandardMaterial({ color: 0xcc9966, name: `${Math.random()}` });
const parts = (model: any) => {
  const found: any[] = [];
  model.traverse((part: any) => part.geometry && found.push(part));
  return found;
};
const box = (object: any) => {
  const { min, max } = new THREE.Box3().setFromObject(object, true);
  return [...min.toArray(), ...max.toArray()].map((value) => Math.round(value * 1e4) / 1e4);
};

describe('mergeParts', () => {
  it('draws parts that look the same as one, where they were', () => {
    const model = new THREE.Group();
    const shelf = new THREE.Group();
    shelf.position.set(3, 1, -2);
    shelf.rotation.y = 0.4;
    for (let at = 0; at < 20; at += 1) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 2), wood());
      plank.position.y = at;
      shelf.add(plank);
    }
    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.2),
      new THREE.MeshStandardMaterial({ color: 0x333333 })
    );
    shelf.children[3].add(knob);
    model.add(shelf);
    const before = box(model);

    const merged = mergeParts(THREE, model);
    expect(parts(merged)).toHaveLength(2);
    expect(box(merged)).toEqual(before);
  });

  it('keeps the faces of mirrored parts pointing outward', () => {
    const model = new THREE.Group();
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), wood());
    const other = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), wood());
    other.position.x = 4;
    other.scale.x = -1;
    model.add(plank, other);

    const [{ geometry }] = parts(mergeParts(THREE, model));
    const { position, normal } = geometry.attributes;
    const corner = (at: number) =>
      new THREE.Vector3().fromBufferAttribute(position, geometry.index.getX(at));
    for (let at = 0; at < geometry.index.count; at += 3) {
      const face = new THREE.Triangle(corner(at), corner(at + 1), corner(at + 2));
      const said = new THREE.Vector3().fromBufferAttribute(normal, geometry.index.getX(at));
      expect(face.getNormal(new THREE.Vector3()).dot(said)).toBeCloseTo(1);
    }
  });

  it('leaves surfaces that differ apart', () => {
    const model = new THREE.Group();
    const glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.3 });
    const picture = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    for (const surface of [glass, picture, wood(), wood()]) {
      model.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), surface));
    }
    expect(parts(mergeParts(THREE, model))).toHaveLength(3);
  });
});
