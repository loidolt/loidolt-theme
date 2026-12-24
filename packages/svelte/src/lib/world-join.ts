/** Puts small shapes together into few meshes: one for each paint, however many shapes there are. */

export type Turn = [number, number, number];

export interface Joiner {
  parent: any;
  add(surface: any, geometry: any, x?: number, y?: number, z?: number, turn?: Turn): void;
  /** A box that stands on `y`. */
  box(
    surface: any,
    size: [number, number, number],
    x?: number,
    y?: number,
    z?: number,
    turn?: Turn
  ): void;
  /** A round post that stands on `y`: its radius below and above, its height and its sides. */
  rod(
    surface: any,
    shape: [number, number, number, number],
    x?: number,
    y?: number,
    z?: number,
    turn?: Turn
  ): void;
  /** A ball around a point, wider or flatter with `stretch`. */
  ball(
    surface: any,
    radius: number,
    x?: number,
    y?: number,
    z?: number,
    stretch?: Turn,
    turn?: Turn
  ): void;
  /** A thin bar from one point to another. */
  bar(surface: any, thick: number, from: Turn, to: Turn): void;
  /** The same joiner from another point of view: what it adds is moved, turned and scaled. */
  at(x: number, y: number, z: number, turn?: number, scale?: number): Joiner;
  /** Makes the meshes, and gives them back. */
  done(shadows?: boolean): any[];
}

export function joiner(
  kit: { THREE: any; mesh: any; cut?(geometry: any, surface: any): any },
  parent: any
): Joiner {
  const { THREE } = kit;
  const heaps = new Map<any, any[]>();

  function from(base: any): Joiner {
    const add: Joiner['add'] = (surface, geometry, x = 0, y = 0, z = 0, turn = [0, 0, 0]) => {
      const made = kit.cut?.(geometry, surface) ?? geometry;
      const loose = made.index ? made.toNonIndexed() : made;
      if (loose !== made) made.dispose();
      const place = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),
        new THREE.Vector3(1, 1, 1)
      );
      loose.applyMatrix4(base ? place.premultiply(base) : place);
      const heap = heaps.get(surface);
      if (heap) heap.push(loose);
      else heaps.set(surface, [loose]);
    };
    return {
      parent,
      add,
      box: (surface, [w, h, d], x, y, z, turn) =>
        add(surface, new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), x, y, z, turn),
      rod: (surface, [low, high, h, sides], x, y, z, turn) =>
        add(
          surface,
          new THREE.CylinderGeometry(high, low, h, sides).translate(0, h / 2, 0),
          x,
          y,
          z,
          turn
        ),
      ball: (surface, radius, x, y, z, stretch = [1, 1, 1], turn) =>
        add(surface, new THREE.SphereGeometry(radius, 9, 6).scale(...stretch), x, y, z, turn),
      bar(surface, thick, [ax, ay, az], [bx, by, bz]) {
        const way = new THREE.Vector3(bx - ax, by - ay, bz - az);
        const long = way.length();
        const bar = new THREE.BoxGeometry(thick, long, thick).translate(0, long / 2, 0);
        bar.applyQuaternion(
          new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())
        );
        add(surface, bar, ax, ay, az);
      },
      at(x, y, z, turn = 0, scale = 1) {
        const moved = new THREE.Matrix4().compose(
          new THREE.Vector3(x, y, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)),
          new THREE.Vector3(scale, scale, scale)
        );
        return from(base ? moved.premultiply(base) : moved);
      },
      done(shadows = true) {
        const made: any[] = [];
        for (const [surface, parts] of heaps) {
          const joined = new THREE.BufferGeometry();
          const cut = parts.every((part) => part.attributes.cut);
          for (const name of ['position', 'normal', ...(cut ? ['cut'] : [])]) {
            const length = parts.reduce((sum, part) => sum + part.attributes[name].array.length, 0);
            const values = new Float32Array(length);
            let at = 0;
            for (const part of parts) {
              values.set(part.attributes[name].array, at);
              at += part.attributes[name].array.length;
            }
            joined.setAttribute(name, new THREE.BufferAttribute(values, 3));
          }
          for (const part of parts) part.dispose();
          const whole = kit.mesh(joined, surface);
          if (!shadows) whole.castShadow = false;
          parent.add(whole);
          made.push(whole);
        }
        heaps.clear();
        return made;
      },
    };
  }
  return from(null);
}
