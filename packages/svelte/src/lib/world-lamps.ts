/** Everything that shines at night, and the shadows of what moves. */
import { AIR, AIR_UNIFORMS, LAMPS, NOISE, SWEEPS } from './world-air.js';
import { addTops, castersOf, createTops, reachMap, REACHED, type Tops } from './world-reach.js';
import type { Sky } from './world-sky.js';

/** How far a lighthouse is to be seen in the air. */
const SWEEP = 30;
/** How dark it is when boats and planes put their lights on: a little before most lamps, and by day
 * in fog and heavy weather. */
const SIGNALS = 0.14;
/** How much of a headlamp is to be seen in the air. */
const AHEAD = 0.17;

/** A cone of light that is brightest at its tip, at 0, and runs out along x. */
function rayGeometry(THREE: any, length: number, radius: number, block: number) {
  const cone = new THREE.ConeGeometry(radius, length, 24, 6, true);
  cone.rotateZ(Math.PI / 2);
  cone.translate(length / 2, 0, 0);
  const at = cone.attributes.position;
  cone.setAttribute(
    'along',
    new THREE.Float32BufferAttribute(
      Array.from({ length: at.count }, (_, index) => at.getX(index) / length),
      1
    )
  );
  cone.setAttribute(
    'block',
    new THREE.Float32BufferAttribute(new Float32Array(at.count).fill(block), 1)
  );
  return cone;
}

/** A light that tells others where something is and which way it goes. */
export interface Signal {
  x: number;
  y: number;
  z: number;
  color: number;
  size: number;
  /** How big its glass is. */
  lens?: number;
  /** The middle of where it is seen from: 0 is ahead along x, and more is to the right. */
  facing?: number;
  /** How far around it is seen; all the way if left out. */
  arc?: number;
  /** Lit in daylight as well. */
  always?: boolean;
}

export function createLamps(THREE: any, sky: Sky) {
  /** Every lamp's glass, and how dark it has to be before someone lights it. */
  const glasses: Array<{ glass: any; onset: number }> = [];
  interface Glow {
    made: any;
    size: number;
    /** How wide it lights up what is around it; 0 if it doesn't. */
    width: number;
    onset: number;
    glass: any;
    /** A buoy's light comes and goes, each in its own time. */
    blink: number;
    turning?: any;
    at: any;
    on: number;
    away: number;
    /** On the boat, which goes about. */
    aboard: boolean;
    signal?: Signal;
    /** What its owner turns it up and down with. */
    switch: { on: number };
  }
  /** A lamp that shines ahead of whatever carries it. */
  interface Beam {
    x: number;
    y: number;
    z: number;
    heading: number;
    /** How much it rises on its way out. */
    slope: number;
    power: number;
  }
  const glows: Glow[] = [];
  const turnings: any[] = [];
  let dark = 0;
  let haze = 0;
  let clock = 0;

  /** Glass that lights up when it gets dark. Windows do so one after the other. */
  function lamp(color = 0xffc46b, unlit = 0x2f4a55, when?: number) {
    const glass = new THREE.MeshStandardMaterial({ color: unlit, emissive: color });
    const onset = when ?? (color === 0xffc46b ? 0.12 + ((glasses.length * 0.618) % 1) * 0.5 : 0.22);
    glasses.push({ glass, onset });
    return glass;
  }
  const lit = (onset: number) => Math.min(1, Math.max(0, (dark - onset) / 0.16));

  // A soft disc around every lamp, which is what light looks like in haze.
  function haloOf(...stops: string[]) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const brush = canvas.getContext('2d');
    if (brush) {
      const fade = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
      fade.addColorStop(0, `rgba(${stops[0]}, 1)`);
      fade.addColorStop(0.1, `rgba(${stops[1]}, 0.55)`);
      fade.addColorStop(0.35, `rgba(${stops[2]}, 0.16)`);
      fade.addColorStop(1, `rgba(${stops[3]}, 0)`);
      brush.fillStyle = fade;
      brush.fillRect(0, 0, 64, 64);
    }
    return new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(canvas),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    });
  }
  const warm = haloOf('255, 222, 168', '255, 200, 125', '255, 180, 95', '255, 170, 80');
  const halos = new Map<number, any>([[0, warm]]);
  /** The light around the lamp that was made last. With a width, it also falls on things. */
  function glow(parent: any, x: number, y: number, z: number, size: number, width = 0, blink = 0) {
    return hang(warm, parent, { x, y, z }, { size, width, blink });
  }
  /**
   * A light on a boat or a plane, only seen from within its arc. It is no more than a sprite, and
   * lights nothing up. What it returns has `on`, 0 to 1, to turn it up and down with.
   */
  function signal(parent: any, light: Signal): { on: number } {
    const { x, y, z, color, size, always } = light;
    const glass = lamp(color, undefined, always ? -1 : SIGNALS);
    // Out, it is still colored glass.
    glass.color.set(color).multiplyScalar(0.2);
    const made = new THREE.Mesh(new THREE.SphereGeometry(light.lens ?? 0.035, 6, 4), glass);
    made.position.set(x, y, z);
    parent.add(made);
    if (!halos.has(color)) {
      const own = [16, 8, 0].map((shift) => (color >> shift) & 255).join(', ');
      halos.set(color, haloOf('255, 255, 255', own, own, own));
    }
    const each = hang(halos.get(color), parent, light, { size, signal: light });
    return each.switch;
  }
  function hang(
    halo: any,
    parent: any,
    { x, y, z }: { x: number; y: number; z: number },
    given: { size: number; width?: number; blink?: number; signal?: Signal }
  ) {
    const made = new THREE.Sprite(halo);
    made.position.set(x, y, z);
    made.raycast = () => {};
    made.renderOrder = 3;
    parent.add(made);
    const { glass, onset } = glasses[glasses.length - 1];
    const at = new THREE.Vector3();
    const each: Glow = {
      ...{ width: 0, blink: 0, ...given, made, onset, glass, at },
      ...{ on: 0, away: 0, aboard: false, switch: { on: 1 } },
    };
    glows.push(each);
    return each;
  }
  /** How much of a lamp is to be seen from where the eye is. */
  function facing({ made, signal: light }: Glow, eye: any) {
    if (!light) return 1;
    const seen = made.parent.worldToLocal(spot.copy(eye)).sub(made.position.copy(light));
    const off = Math.atan2(seen.z, seen.x) - (light.facing ?? 0);
    // In front of whatever it is fixed to, which would swallow half of it.
    made.position.addScaledVector(seen.normalize(), 0.3);
    if (!light.arc) return 1;
    const aside = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
    return Math.min(1, Math.max(0, (light.arc / 2 - aside) / 0.1 + 1));
  }
  const spot = new THREE.Vector3();

  const pools: Array<{ pool: any; of: Signal; set: { on: number }; parent: any }> = [];
  /** Lets the light of a signal fall on the water around it, for whoever can't see it directly. */
  function spill(parent: any, of: Signal, set: { on: number }) {
    const { color, facing = 0, arc = 2 * Math.PI } = of;
    const geometry = new THREE.CircleGeometry(2.8, 20, -facing - arc / 2, arc);
    geometry.rotateX(-Math.PI / 2);
    const pool = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color(color) }, on: { value: 0 } },
        defines: { ARC: arc.toFixed(4), FACING: facing.toFixed(4) },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
          varying vec2 off;
          void main() {
            off = position.xz;
            vec4 seen = modelViewMatrix * vec4(position, 1.0);
            // A little closer than it is, so that no wave cuts through it.
            seen.xyz *= 1.0 - min(0.5 / length(seen.xyz), 0.1);
            gl_Position = projectionMatrix * seen;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 color;
          uniform float on;
          varying vec2 off;
          void main() {
            float far = length(off) / 2.8;
            vec2 ahead = vec2(cos(FACING), sin(FACING));
            float angle = acos(clamp(dot(off / max(length(off), 0.001), ahead), -1.0, 1.0));
            float edge = 1.0 - smoothstep(ARC * 0.2, ARC * 0.5, angle);
            float near = smoothstep(0.02, 0.2, far) * pow(max(1.0 - far, 0.0), 1.7);
            gl_FragColor = vec4(color * near * edge * on, 1.0);
            #include <colorspace_fragment>
          }`,
      })
    );
    pool.matrixAutoUpdate = false;
    pool.visible = false;
    pool.raycast = () => {};
    pool.renderOrder = 2;
    parent.add(pool);
    pools.push({ pool, of, set, parent });
  }
  const [level, turned] = [new THREE.Matrix4(), new THREE.Matrix4()];
  function showPools() {
    for (const { pool, of, set, parent } of pools) {
      const on = lit(SIGNALS) * set.on * Math.min(1, dark) * 0.42;
      pool.visible = on > 0.02;
      if (!pool.visible) continue;
      pool.material.uniforms.on.value = on;
      // Level on the water, however far the craft leans.
      const { elements: way } = parent.matrixWorld;
      const heading = Math.atan2(-way[2], way[0]);
      const place = spot.set(of.x, of.y, of.z).applyMatrix4(parent.matrixWorld);
      level.makeRotationY(heading).setPosition(place.x, way[13] + 0.24, place.z);
      pool.matrix.multiplyMatrices(turned.copy(parent.matrixWorld).invert(), level);
    }
  }

  /** Light on its way through the air: soft at the edges, and more of it the hazier it is. */
  const rays = (strength: number, map: 'lampReach' | 'boatReach') =>
    new THREE.ShaderMaterial({
      uniforms: { ...sky.uniforms, strength: { value: strength } },
      defines: sky.defines,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute float along, block;
        varying float far, own;
        varying vec3 world, out3, lamp;
        void main() {
          far = along;
          own = block;
          lamp = modelMatrix[3].xyz;
          world = (modelMatrix * vec4(position, 1.0)).xyz;
          out3 = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${AIR_UNIFORMS}
        uniform float strength;
        varying float far, own;
        varying vec3 world, out3, lamp;
        ${NOISE}
        ${AIR}
        ${REACHED}
        void main() {
          vec3 back = cameraPosition - world;
          float away = length(back);
          float soft = smoothstep(0.0, 1.0, abs(dot(normalize(out3), back / away)));
          float fade = pow(1.0 - far, 2.6) * smoothstep(0.0, 0.03, far) * soft * soft;
          #if AIR_DETAIL > 0
            fade *= 0.65 + 0.7 * noise(world.xz * 0.35 + vec2(time * 0.25, world.y * 0.6));
          #endif
          fade *= smoothstep(1.0, 7.0, away) * (1.0 - hazeAt(world)) * (0.3 + haze * 0.9);
          if (fade > 0.001) fade *= reached(${map}, floor(own + 0.5), lamp, world);
          gl_FragColor = vec4(warm * fade * strength * glow * glow, 1.0);
          #include <colorspace_fragment>
        }`,
    });
  const wide = rays(0.42, 'lampReach');
  const ahead = rays(AHEAD, 'boatReach');

  /** The two arms of a lighthouse, which turn. */
  function sweep(height: number) {
    const turning = new THREE.Group();
    turning.position.y = height;
    turning.rotation.y = turnings.length * 1.3;
    for (const side of [0, Math.PI]) {
      const ray = new THREE.Mesh(rayGeometry(THREE, SWEEP, 1.9, LAMPS + turnings.length), wide);
      ray.rotation.y = side;
      ray.raycast = () => {};
      ray.renderOrder = 3;
      turning.add(ray);
    }
    turnings.push(turning);
    glows[glows.length - 1].turning = turning;
    return turning;
  }

  /** The light in the air ahead of a lamp that shines forward. */
  function headlight(parent: any, x: number, y: number, z: number, slope: number, radius: number) {
    const ray = new THREE.Mesh(rayGeometry(THREE, 17, radius, 0), ahead);
    ray.position.set(x, y, z);
    ray.rotation.z = slope;
    ray.raycast = () => {};
    ray.renderOrder = 3;
    parent.add(ray);
    return ray;
  }
  /** The lamp at the bow, for what is ahead in the dark. */
  function headlamp(boat: any, x: number, y: number) {
    bow.push(headlight(boat, x, y, 0, -0.05, 3.8));
    for (const each of glows) boat.traverse((part: any) => (each.aboard ||= part === each.made));
  }
  /** The plane's landing lights. The boat's lamp is out while they are in use. */
  function landing(plane: any, x: number, y: number, z: number, slope: number) {
    wings.push(headlight(plane, x, y, z, slope, 2.6));
  }
  const bow: any[] = [];
  const wings: any[] = [];
  /** Only one of them is lit at a time, because every light on the water costs. */
  let flown = false;
  let power = 1;
  /** Fades one out before the other comes on. */
  function shine(
    boat: { x: number; z: number; heading: number },
    plane: Beam | null,
    time: number
  ) {
    const goal = flown === !!plane ? (plane?.power ?? 1) : 0;
    const most = time > 0 ? time * 2.5 : 1;
    power += Math.min(most, Math.max(-most, goal - power));
    if (flown !== !!plane && power < 0.001) {
      flown = !!plane;
      // The boat's lamp moves along with it, or stands still like any other.
      surveyed.length = 0;
      berth.x = NaN;
      if (time <= 0) power = plane?.power ?? 1;
    }
    for (const ray of bow) ray.visible = !flown && power > 0;
    for (const ray of wings) ray.visible = flown && power > 0;
    ahead.uniforms.strength.value = AHEAD * power;
    const from = flown && plane ? plane : { ...boat, y: 1.9, slope: -0.06 };
    const { beam, beamTilt, beamGlow } = sky.uniforms;
    beam.value.set(from.x, from.z, Math.cos(from.heading), Math.sin(from.heading));
    beamTilt.value.set(from.y, from.slope);
    beamGlow.value = lit(0.22) * power;
    return from;
  }

  // ---------- What stands in the way ----------
  let tops: Tops | null = null;
  /** The lamps in reach, each in the place it keeps for as long as it is. */
  const places: Array<Glow | null> = Array.from({ length: LAMPS }, () => null);
  const surveyed: Array<Glow | null> = [];
  const berth = { x: NaN, y: NaN, z: NaN };
  const isGlass = (material: any) => glasses.some(({ glass }) => glass === material);

  /** Takes in all that stands around, once it has been built. `breathe` can pause it. */
  async function enclose(
    breathe: () => Promise<void>,
    object: any,
    middle: { x: number; z: number },
    size: number
  ) {
    const all = (tops = createTops(middle, size));
    for (const part of castersOf(object, isGlass)) {
      await breathe();
      addTops(THREE, all, [part]);
    }
    sky.uniforms.lampReach.value.dispose();
    sky.uniforms.lampReach.value = reachMap(THREE, LAMPS + turnings.length);
  }
  /** Takes in something that came later. */
  function obstruct(object: any) {
    if (!tops) return;
    addTops(THREE, tops, castersOf(object, isGlass));
    surveyed.length = 0;
    berth.x = NaN;
  }
  /** Works out how far the light gets, wherever that is not known yet. */
  function survey(from: { x: number; y: number; z: number }) {
    if (!tops || dark < 0.02) return;
    const map = sky.uniforms.lampReach.value;
    const houses = glows.filter(({ turning }) => turning);
    [...places, ...houses].forEach((each, block) => {
      // Until a lamp is lit, where it stands isn't known.
      if (!each?.made.visible || (each.aboard && !flown) || surveyed[block] === each) return;
      surveyed[block] = each;
      const until = block < LAMPS ? each.width * 2.3 : SWEEP;
      tops!.survey(each.at, each.turning ? 0.7 : 0.3, until, map.image.data, block);
      map.needsUpdate = true;
    });
    if (flown && !power) return;
    // A little way on, it sees nearly the same.
    if (Math.hypot(from.x - berth.x, from.y - berth.y, from.z - berth.z) < 0.25) return;
    Object.assign(berth, { x: from.x, y: from.y, z: from.z });
    const own = sky.uniforms.boatReach.value;
    tops.survey({ ...berth, y: berth.y - 0.2 }, 0.3, 32, own.image.data);
    own.needsUpdate = true;
  }

  function light(howDark: number, howHazy: number) {
    dark = howDark;
    haze = howHazy;
    for (const { glass, onset } of glasses) glass.emissiveIntensity = lit(onset) * 1.7;
    for (const halo of halos.values()) halo.opacity = 0.62 + haze * 0.3;
    for (const each of turnings) each.visible = dark > 0.2;
    sky.uniforms.beamGlow.value = lit(0.22) * power;
  }

  /** Lets lighthouses turn and buoys blink, and tells the shaders which lamps are near. */
  function step(
    eye: any,
    seconds: number,
    boat: { x: number; z: number; heading: number },
    plane: Beam | null
  ) {
    const { lights, sweeps } = sky.uniforms;
    const from = shine(boat, plane, seconds);
    clock += seconds;
    for (const each of turnings) each.rotation.y += seconds * 0.45;
    let houses = 0;
    for (const each of glows) {
      const { made, glass, turning, blink, at } = each;
      each.on = lit(each.onset) * each.switch.on * facing(each, eye);
      made.visible = each.on > 0.01;
      if (each.signal) glass.emissiveIntensity = each.on * 1.7;
      if (!made.visible) continue;
      at.setFromMatrixPosition(made.matrixWorld);
      each.away = at.distanceToSquared(eye);
      if (blink && seconds) {
        // Slow and soft: flashing light is a danger to some people.
        each.on *= 0.12 + 0.88 * Math.max(0, Math.sin(clock * 1.5 + blink)) ** 0.6;
        glass.emissiveIntensity = each.on * 1.7;
      }
      let flare = 1;
      if (turning && houses < SWEEPS) {
        const { elements } = turning.matrixWorld;
        const angle = Math.atan2(elements[2], elements[0]);
        sweeps.value[houses].set(at.x, at.y, at.z, angle);
        houses += 1;
        // It is brightest for whoever looks right into it.
        const toward = Math.cos(Math.atan2(eye.z - at.z, eye.x - at.x) - angle);
        flare = 0.75 + 0.7 * Math.abs(toward) ** 40;
      }
      made.scale.setScalar(each.size * (0.55 + each.on * 0.45) * (1 + haze * 0.8) * flare);
    }
    const near = glows
      .filter(({ made, width }) => made.visible && width)
      .sort((a, b) => a.away - b.away);
    // As many as the shaders look at.
    near.length = Math.min(near.length, sky.defines.AIR_LAMPS);
    places.forEach((each, index) => {
      if (each && (!near.includes(each) || index >= sky.defines.AIR_LAMPS)) places[index] = null;
    });
    for (const each of near) if (!places.includes(each)) places[places.indexOf(null)] = each;
    showPools();
    sky.uniforms.lantern.value = flown ? -1 : places.findIndex((each) => each?.aboard);
    survey(from);
    for (let index = 0; index < LAMPS; index += 1) {
      const each = places[index];
      if (each) lights.value[index].set(each.at.x, each.at.y, each.at.z, each.width * each.on);
      else lights.value[index].set(0, 0, 0, 0);
    }
  }

  function dispose() {
    for (const halo of halos.values()) halo.map.dispose();
    sky.uniforms.lampReach.value.dispose();
    sky.uniforms.boatReach.value.dispose();
  }

  return {
    lamp,
    glow,
    signal,
    spill,
    sweep,
    headlamp,
    landing,
    enclose,
    obstruct,
    light,
    step,
    dispose,
  };
}

/**
 * The shadow of something that moves, laid flat on what is under it. One draw for all of it, where
 * a real shadow would mean drawing every island again in each frame. Parts marked `loose` move on
 * their own, and `stir` takes in how they are now.
 */
export function createShade(THREE: any, sky: Sky, object: any) {
  const points: number[] = [];
  const point = new THREE.Vector3();
  const home = new THREE.Matrix4();
  const place = new THREE.Matrix4();
  const loose: Array<{ part: any; from: number }> = [];
  function trace(part: any, into: { [at: number]: number }, from: number) {
    const { position } = part.geometry.attributes;
    const { index } = part.geometry;
    place.multiplyMatrices(home, part.matrixWorld);
    const count = index?.count ?? position.count;
    for (let at = 0; at < count; at += 1) {
      point.fromBufferAttribute(position, index ? index.getX(at) : at).applyMatrix4(place);
      into[from + at * 3] = point.x;
      into[from + at * 3 + 1] = point.y;
      into[from + at * 3 + 2] = point.z;
    }
  }
  object.updateMatrixWorld(true);
  home.copy(object.matrixWorld).invert();
  object.traverse((part: any) => {
    if (!part.isMesh || !part.visible || part.material.isShaderMaterial) return;
    if (part.userData.loose) loose.push({ part, from: points.length });
    trace(part, points, points.length);
  });
  const geometry = new THREE.BufferGeometry();
  const laid = new THREE.Float32BufferAttribute(points, 3);
  geometry.setAttribute('position', laid);
  function stir() {
    if (!mesh.visible) return;
    object.updateMatrixWorld(true);
    home.copy(object.matrixWorld).invert();
    for (const { part, from } of loose) trace(part, laid.array, from);
    laid.needsUpdate = true;
  }
  const floor = { value: 0 };
  const depth = { value: 0 };
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...sky.uniforms, floor, depth },
      defines: sky.defines,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // Each spot gets dark once, however many parts lie over each other there.
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
      vertexShader: /* glsl */ `
        uniform vec3 direction;
        uniform float floor;
        varying vec3 world;
        varying float high;
        void main() {
          world = (modelMatrix * vec4(position, 1.0)).xyz;
          high = max(world.y - floor, 0.0);
          world.xz -= direction.xz / max(direction.y, 0.13) * high;
          world.y = floor + 0.05;
          vec4 seen = viewMatrix * vec4(world, 1.0);
          // A little closer than it is, so that no wave rises through it.
          seen.xyz *= 1.0 - min(0.9 / length(seen.xyz), 0.2);
          gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: /* glsl */ `
        ${AIR_UNIFORMS}
        uniform float depth;
        varying vec3 world;
        varying float high;
        ${NOISE}
        ${AIR}
        void main() {
          float dark = depth * cloudShade(world.xz) * (1.0 - hazeAt(world)) / (1.0 + high * 0.12);
          gl_FragColor = vec4(zenith * 0.12, dark);
          #include <colorspace_fragment>
        }`,
    })
  );
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.renderOrder = 2;
  /** Lays it at a height. */
  function lay(height: number) {
    mesh.position.copy(object.position);
    mesh.quaternion.copy(object.quaternion);
    floor.value = height;
    const { strength, contrast, night } = {
      ...sky.now,
      night: sky.uniforms.night.value,
    };
    depth.value = Math.min(1, strength) * contrast * (0.42 - night * 0.12);
    mesh.visible = depth.value > 0.02;
  }
  return { mesh, lay, stir };
}
