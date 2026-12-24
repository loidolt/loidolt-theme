/** What people put out for a holiday: lights, lilies, bunting, pumpkins, and a few fireworks. */

import type { WorldHoliday } from './types.js';

/** A spot on the ground of the world. `turn` is the way it faces, as `rotation.y`. */
export interface Nook {
  x: number;
  y: number;
  z: number;
  turn: number;
}
/** What there is to decorate on an island. */
export interface Yard {
  /** The dock as it stands in the world: it runs out along its own x, from the shore at 0. */
  dock: any;
  /** A free spot beside its inner end. */
  corner: Nook | null;
  /** In front of each door. */
  doors: Nook[];
  /** Pines, those next to the dock first, with how wide and how tall they have grown. */
  pines: Array<{ x: number; y: number; z: number; wide: number; tall: number }>;
  heightAt(x: number, z: number): number;
}

interface HolidayKit {
  THREE: any;
  /** A surface like all others in the world, in one color. */
  surface: (css: string) => any;
  bark: any;
  leaf: any;
  pine: { needles: any; trunk: any };
}

interface Light {
  at: [number, number, number];
  color: number;
  size: number;
}

const BULBS = [0xffc873, 0xd8543a, 0x6fa36a, 0x5d8fb8, 0xffc873, 0xe39a3b];
const CANDLE = 0xffb45e;
const WAX = ['#9db3b5', '#c98f7f', '#d3b160', '#93a274', '#a893a6'];
/** Between the pole of the wind sock and the lantern's. */
const ROPE = { from: [0.3, 2.3, -0.45], to: [2.85, 1.5, 0.45], sag: 0.42 } as const;

/** Builds one holiday. What stands still is in `group`, and what shines is in `lights`. */
export function decorate(
  { THREE, surface, bark, leaf, pine }: HolidayKit,
  holiday: WorldHoliday,
  yards: Yard[]
) {
  const group = new THREE.Group();
  const lights: Light[] = [];
  const add = (to: any, geometry: any, material: any, x = 0, y = 0, z = 0) => {
    const made = new THREE.Mesh(geometry, material);
    made.position.set(x, y, z);
    made.castShadow = made.receiveShadow = true;
    to.add(made);
    return made;
  };
  const at = ({ x, y, z, turn }: Nook, side = 0, out = 0) => {
    const made = new THREE.Group();
    made.position.set(
      x + Math.cos(turn) * side + Math.sin(turn) * out,
      y,
      z - Math.sin(turn) * side + Math.cos(turn) * out
    );
    made.rotation.y = turn;
    group.add(made);
    return made;
  };
  /** Beside a door, on the ground as it is there. */
  const beside = (yard: Yard, door: Nook, side: number, out = 0.1) => {
    const made = at(door, side, out);
    made.position.y = yard.heightAt(made.position.x, made.position.z);
    return made;
  };
  const shine = (from: any, x: number, y: number, z: number, color: number, size: number) => {
    from.updateWorldMatrix(true, false);
    const point = new THREE.Vector3(x, y, z).applyMatrix4(from.matrixWorld);
    lights.push({ at: point.toArray(), color, size });
  };

  /** A cord over the dock, with something every so often. */
  function string(yard: Yard, count: number, hang: (rope: any, point: any, index: number) => void) {
    const rope = new THREE.Group();
    yard.dock.updateWorldMatrix(true, false);
    yard.dock.matrixWorld.decompose(rope.position, rope.quaternion, rope.scale);
    group.add(rope);
    const pointAt = (share: number) =>
      new THREE.Vector3(...ROPE.from)
        .lerp(new THREE.Vector3(...ROPE.to), share)
        .setY(
          ROPE.from[1] + (ROPE.to[1] - ROPE.from[1]) * share - 4 * share * (1 - share) * ROPE.sag
        );
    const up = new THREE.Vector3(0, 1, 0);
    for (let part = 0; part < 8; part += 1) {
      const [one, two] = [pointAt(part / 8), pointAt((part + 1) / 8)];
      const way = two.clone().sub(one);
      const cord = add(rope, new THREE.CylinderGeometry(0.012, 0.012, way.length(), 4), bark);
      cord.position.copy(one).add(two).multiplyScalar(0.5);
      cord.quaternion.setFromUnitVectors(up, way.normalize());
    }
    for (let index = 0; index < count; index += 1) {
      hang(rope, pointAt((index + 0.5) / count), index);
    }
  }
  /** Lights round and round a pine. */
  function wind(tree: { x: number; y: number; z: number; wide: number; tall: number }) {
    const count = 22;
    for (let index = 0; index < count; index += 1) {
      const up = (index + 0.5) / count;
      const turn = index * 2.4;
      // Just outside the needles, which get narrower to the top.
      const out = (0.53 * (1 - up) + 0.04) * tree.wide;
      lights.push({
        at: [
          tree.x + Math.cos(turn) * out,
          tree.y + (0.35 + up * 1.35) * tree.tall,
          tree.z + Math.sin(turn) * out,
        ],
        color: BULBS[index % BULBS.length],
        size: 0.05,
      });
    }
  }
  function pumpkin(to: any, x: number, z: number, size: number) {
    const geometry = new THREE.SphereGeometry(size, 14, 8);
    const { position } = geometry.attributes;
    for (let index = 0; index < position.count; index += 1) {
      const turn = Math.atan2(position.getZ(index), position.getX(index));
      const rib = 0.92 + 0.08 * Math.abs(Math.cos(turn * 3.5));
      position.setXYZ(
        index,
        position.getX(index) * rib,
        position.getY(index) * 0.76,
        position.getZ(index) * rib
      );
    }
    geometry.computeVertexNormals();
    add(to, geometry, surface(size > 0.17 ? '#b9652c' : '#c9893a'), x, size * 0.7, z);
    const stem = new THREE.CylinderGeometry(size * 0.1, size * 0.17, size * 0.4, 5);
    add(to, stem, bark, x, size * 1.55, z).rotation.z = 0.25;
  }

  const build: Record<WorldHoliday, (yard: Yard, index: number) => void> = {
    christmas(yard, index) {
      string(yard, 12, (rope, { x, y, z }, bulb) =>
        shine(rope, x, y - 0.05, z, BULBS[bulb % BULBS.length], 0.055)
      );
      yard.pines.slice(0, 4).forEach(wind);
      if (yard.corner) {
        const tree = at(yard.corner);
        const size = index === 0 ? 1.15 : 0.8;
        add(tree, pine.needles.clone(), leaf).scale.setScalar(size);
        add(tree, pine.trunk.clone(), bark).scale.setScalar(size);
        wind({ ...yard.corner, wide: size, tall: size });
        // The one on the first island has a star.
        if (index === 0) {
          const star = new THREE.OctahedronGeometry(0.11, 0);
          star.scale(0.8, 1.3, 0.8);
          add(tree, star, surface('#dcb35a'), 0, 1.86 * size, 0);
          shine(tree, 0, 1.86 * size, 0, 0xffdf9c, 0.13);
        }
      }
      // Candles in paper bags full of sand, as people put them out in the Southwest.
      for (const door of yard.doors) {
        for (const [side, out] of [
          [-0.48, 0.1],
          [0.48, 0.1],
        ]) {
          const bag = beside(yard, door, side, out);
          add(bag, new THREE.BoxGeometry(0.15, 0.22, 0.12), surface('#c9a26b'), 0, 0.11);
          shine(bag, 0, 0.14, 0, CANDLE, 0.085);
        }
      }
    },
    'new-year': (yard, index) => build.christmas(yard, index),
    easter(yard) {
      const lily = (to: any, x: number, z: number) => {
        add(to, new THREE.CylinderGeometry(0.1, 0.075, 0.14, 8), surface('#a8694a'), x, 0.07, z);
        for (let stem = 0; stem < 4; stem += 1) {
          const [offX, offZ] = [Math.cos(stem * 2.2) * 0.06, Math.sin(stem * 2.2) * 0.06];
          const high = 0.3 + (stem % 3) * 0.06;
          add(
            to,
            new THREE.CylinderGeometry(0.01, 0.012, high, 4),
            leaf,
            x + offX,
            high / 2,
            z + offZ
          );
          const bloom = new THREE.ConeGeometry(0.06, 0.14, 6);
          bloom.rotateX(Math.PI);
          bloom.rotateZ(-offX * 9);
          bloom.rotateX(offZ * 9);
          add(to, bloom, surface('#f1ede0'), x + offX * 1.6, high + 0.05, z + offZ * 1.6);
        }
      };
      for (const door of yard.doors) {
        for (const side of [-0.45, 0.45]) lily(beside(yard, door, side), 0, 0);
      }
      if (yard.corner) {
        const pots = at(yard.corner);
        for (const [x, z] of [
          [-0.2, 0],
          [0.08, 0.14],
          [0.12, -0.18],
        ]) {
          lily(pots, x, z);
        }
      }
      // Eggs, half hidden under the trees.
      yard.pines.slice(0, 7).forEach(({ x, z, wide }, index) => {
        const turn = index * 2.1;
        const [eggX, eggZ] = [x + Math.cos(turn) * 0.5 * wide, z + Math.sin(turn) * 0.5 * wide];
        const egg = new THREE.SphereGeometry(0.075, 8, 6);
        egg.scale(1, 1.35, 1);
        egg.rotateZ(0.9);
        const high = yard.heightAt(eggX, eggZ) + 0.06;
        add(group, egg, surface(WAX[index % WAX.length]), eggX, high, eggZ);
      });
    },
    independence(yard) {
      const flag = new THREE.BufferGeometry();
      // From both sides.
      const corners = [-0.09, 0, 0, 0.09, 0, 0, 0, -0.24, 0];
      const behind = [0.09, 0, 0, -0.09, 0, 0, 0, -0.24, 0];
      flag.setAttribute('position', new THREE.Float32BufferAttribute([...corners, ...behind], 3));
      flag.computeVertexNormals();
      const colors = ['#a8453a', '#ece5d4', '#46627f'];
      string(yard, 13, (rope, { x, y, z }, index) => {
        const made = add(rope, flag.clone(), surface(colors[index % 3]), x, y, z);
        made.rotation.y = -Math.atan2(ROPE.to[2] - ROPE.from[2], ROPE.to[0] - ROPE.from[0]);
      });
      flag.dispose();
      for (const door of yard.doors) {
        for (const side of [-0.45, 0.45]) {
          const pot = beside(yard, door, side);
          add(pot, new THREE.CylinderGeometry(0.11, 0.08, 0.16, 8), surface('#6f5a48'), 0, 0.08);
          colors.forEach((color, index) => {
            const turn = index * 2.1;
            const petal = new THREE.IcosahedronGeometry(0.075, 0);
            add(pot, petal, surface(color), Math.cos(turn) * 0.06, 0.2, Math.sin(turn) * 0.06);
          });
        }
      }
    },
    harvest(yard, index) {
      yard.doors.forEach((door, at) => {
        const step = beside(yard, door, at % 2 ? 0.5 : -0.5);
        pumpkin(step, 0, 0, 0.19);
        pumpkin(step, at % 2 ? 0.2 : -0.2, 0.2, 0.12);
      });
      if (!yard.corner) return;
      const heap = at(yard.corner);
      const straw = surface('#c4a35c');
      add(heap, new THREE.BoxGeometry(0.62, 0.34, 0.38), straw, -0.1, 0.17).rotation.y = 0.3;
      if (index === 0) {
        add(heap, new THREE.BoxGeometry(0.6, 0.32, 0.36), straw, -0.1, 0.5).rotation.y = -0.15;
      }
      pumpkin(heap, 0.28, 0.28, 0.23);
      pumpkin(heap, 0.36, -0.12, 0.15);
      pumpkin(heap, -0.02, 0.42, 0.13);
    },
  };
  yards.forEach((yard, index) => build[holiday](yard, index));
  return { group, lights };
}

// ---------- What shines ----------

export interface Sparkle {
  points: any;
  update(light: { lamps: number }, fog: { near: number; far: number }, pixels: number): void;
}

/** Small lamps as one draw: glass by day, and with a glow around each when it gets dark. */
export function createSparkle(THREE: any, lights: Light[], time: { value: number }): Sparkle {
  const uniforms = {
    time,
    lit: { value: 0 },
    tall: { value: 1 },
    sight: { value: new THREE.Vector2(1, 2) },
  };
  const geometry = new THREE.BufferGeometry();
  const color = new THREE.Color();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      lights.flatMap(({ at }) => at),
      3
    )
  );
  geometry.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(
      lights.flatMap(({ color: hex }) => color.setHex(hex).toArray()),
      3
    )
  );
  geometry.setAttribute(
    'size',
    new THREE.Float32BufferAttribute(
      lights.map(({ size }) => size),
      1
    )
  );
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      // The bulb covers what is behind it, and its glow only adds to that.
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec3 color;
        attribute float size;
        uniform float time, tall;
        uniform vec2 sight;
        varying vec3 tint;
        varying float shown, core;
        const float GLOW = 5.0;
        void main() {
          vec4 seen = viewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * seen;
          float pixels = size * projectionMatrix[1][1] * tall / gl_Position.w;
          // From far away they are still there, only fainter.
          float drawn = max(pixels, 1.6);
          gl_PointSize = drawn * GLOW;
          core = 1.0 / GLOW;
          shown = min(1.0, 0.25 + 0.75 * pixels / drawn)
            * (1.0 - smoothstep(sight.x, sight.y, -seen.z));
          // Slow, like a candle, and never off.
          tint = color * (0.9 + 0.1 * sin(time * 1.6 + position.x * 9.0 + position.z * 7.0));
        }`,
      fragmentShader: /* glsl */ `
        uniform float lit;
        varying vec3 tint;
        varying float shown, core;
        void main() {
          float away = length(gl_PointCoord - 0.5) * 2.0;
          float bulb = 1.0 - smoothstep(core * 0.75, core, away);
          float glow = pow(max(0.0, 1.0 - away), 3.0) * lit * 0.55;
          vec3 glass = mix(tint * 0.55, mix(tint, vec3(1.0), 0.35), lit);
          gl_FragColor = vec4(glass * bulb + tint * glow, bulb) * shown;
          #include <colorspace_fragment>
        }`,
    })
  );
  points.raycast = () => {};
  return {
    points,
    update({ lamps }, fog, pixels) {
      uniforms.lit.value = lamps;
      uniforms.tall.value = pixels;
      uniforms.sight.value.set(fog.near, fog.far);
    },
  };
}

// ---------- Fireworks ----------

const SPARKS = 110;
const SHELLS = 4;
/** Seconds from one to the next at the least: no more than one starts at a time. */
export const REST = 2.6;
const BURN = 3.4;

/**
 * Fireworks over the lake. They swell and fade instead of flashing, because flashing light is a
 * danger to some people.
 */
export function createFireworks(THREE: any, over: { x: number; z: number }, away: number) {
  const uniforms = {
    clock: { value: 0 },
    tall: { value: 1 },
    /** Where each of them is, and when it began. */
    shells: { value: Array.from({ length: SHELLS }, () => new THREE.Vector4(0, 0, 0, -100)) },
    tints: { value: Array.from({ length: SHELLS }, () => new THREE.Color()) },
  };
  const ways: number[] = [];
  const shell: number[] = [];
  for (let each = 0; each < SHELLS; each += 1) {
    for (let index = 0; index < SPARKS; index += 1) {
      // Evenly over a ball.
      const up = 1 - ((index + 0.5) / SPARKS) * 2;
      const flat = Math.sqrt(1 - up * up);
      const turn = index * 2.39996 + each;
      const far = 0.82 + ((index * 0.618) % 1) * 0.18;
      ways.push(Math.cos(turn) * flat * far, up * far, Math.sin(turn) * flat * far);
      shell.push(each);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(ways, 3));
  geometry.setAttribute('shell', new THREE.Float32BufferAttribute(shell, 1));
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float shell;
        uniform float clock, tall;
        uniform vec4 shells[${SHELLS}];
        uniform vec3 tints[${SHELLS}];
        varying vec3 tint;
        varying float bright;
        void main() {
          int which = int(shell + 0.5);
          vec4 burst = shells[which];
          float age = (clock - burst.w) / ${BURN.toFixed(1)};
          float open = 1.0 - pow(1.0 - clamp(age, 0.0, 1.0), 3.0);
          vec3 at = burst.xyz + position * open * 9.0;
          at.y -= age * age * 5.0;
          vec4 seen = viewMatrix * vec4(at, 1.0);
          gl_Position = projectionMatrix * seen;
          gl_PointSize = clamp(0.5 * projectionMatrix[1][1] * tall / gl_Position.w, 2.0, 22.0);
          bright = age < 0.0 || age > 1.0 ? 0.0
            : smoothstep(0.0, 0.16, age) * pow(1.0 - age, 1.3);
          tint = mix(tints[which], vec3(1.0, 0.78, 0.5), age * 0.6);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 tint;
        varying float bright;
        void main() {
          float away = length(gl_PointCoord - 0.5) * 2.0;
          float glow = pow(max(0.0, 1.0 - away), 2.2) * bright;
          if (glow < 0.004) discard;
          gl_FragColor = vec4(tint * glow, 1.0);
          #include <colorspace_fragment>
        }`,
    })
  );
  points.frustumCulled = false;
  points.visible = false;
  points.raycast = () => {};
  const tints = [0xffc46b, 0xe5684a, 0x9cc4e0, 0xf2e6c8, 0xa9c38a];
  let next = 0;
  let rest = 1;
  return {
    points,
    /** `on` when more may go up. Those in the air always finish. */
    step(seconds: number, on: boolean, camera: any, pixels: number) {
      const now = (uniforms.clock.value += seconds);
      uniforms.tall.value = pixels;
      rest -= seconds;
      if (on && rest < 0) {
        rest = REST + Math.random() * 2.2;
        const burst = uniforms.shells.value[next % SHELLS];
        // Over the lake behind the islands, in the upper part of what whoever is watching sees.
        const eye = camera.position;
        const ray = new THREE.Vector3(Math.random() * 1.3 - 0.65, 0.4 + Math.random() * 0.35, 0.5)
          .unproject(camera)
          .sub(eye);
        const flat = Math.max(Math.hypot(ray.x, ray.z), ray.length() * 0.2);
        const far = (Math.hypot(over.x - eye.x, over.z - eye.z) + away * 0.4) / flat;
        burst.set(
          eye.x + ray.x * far,
          Math.min(42, Math.max(17, eye.y + ray.y * far)),
          eye.z + ray.z * far,
          now
        );
        uniforms.tints.value[next % SHELLS].setHex(tints[Math.floor(Math.random() * tints.length)]);
        next += 1;
      }
      points.visible = uniforms.shells.value.some((each) => now - each.w < BURN);
      return points.visible;
    },
  };
}
