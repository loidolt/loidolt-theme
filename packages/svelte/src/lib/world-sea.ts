import { AIR, AIR_UNIFORMS, LAMPLIGHT, NOISE } from './world-air.js';
import type { Quality } from './world-quality.js';
import { createRipples, type Ripples } from './world-ripples.js';
import { drawRuffle } from './world-ruffle.js';
import type { Shores } from './world-shore.js';
import type { Sky } from './world-sky.js';
import { between, createWaves, SLOPES, WAVES, type Basin, type Breeze } from './world-waves.js';
import { WIND } from './world-wind.js';

/** What each level draws: corners of the sea, the living water around a boat, and the extras. */
const LEVELS: Record<
  Quality,
  {
    around: number;
    growth: number;
    cells: number;
    cell: number;
    shadows: number;
    trains: number;
    mirror: number;
    sharp: number;
  }
> = {
  low: {
    around: 80,
    growth: 1.095,
    cells: 80,
    cell: 0.46,
    shadows: 0,
    trains: 4,
    mirror: 0,
    sharp: 1,
  },
  medium: {
    around: 112,
    growth: 1.07,
    cells: 112,
    cell: 0.38,
    shadows: 1,
    trains: 6,
    mirror: 1,
    sharp: 2,
  },
  high: {
    around: 160,
    growth: 1.05,
    cells: 144,
    cell: 0.32,
    shadows: 1,
    trains: 6,
    mirror: 2,
    sharp: 4,
  },
};
/** Units of the world that the drawing of small water covers, once for each time it is used. */
const TILES = [13.7, 4.9] as const;

export interface SeaOptions {
  sky: Sky;
  shores: Shores;
  /** The square of the world that `shores` covers. */
  middle: { x: number; z: number };
  /** The lake it fills. Without one, waves are as high everywhere. */
  lake?: Basin;
  size: number;
  /** From `createWind`: the gusts that ruffle the water are the ones that bend the trees. */
  wind: { uniforms: Record<string, { value: any }> };
  quality: Quality;
  /** The water stands still. */
  calm?: boolean;
}

/** A sheet that is finest in front of its middle, where the camera looks. */
function sheet(THREE: any, around: number, growth: number) {
  const points: number[] = [0, 0, 0];
  /** How far it is from each point to the next. */
  const gaps: number[] = [0.7];
  const faces: number[] = [];
  let radius = 0.7;
  for (let ring = 0; radius < 1900; ring += 1) {
    for (let step = 0; step < around; step += 1) {
      const share = ((step + (ring % 2) / 2) / around) * 2 - 1;
      const angle = Math.PI * (0.35 * share + 0.65 * share ** 3);
      const wide = ((0.7 + 3.9 * share ** 2) * Math.PI * radius) / around;
      gaps.push(Math.max(0.5, radius * (growth - 1), wide));
      points.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      const here = 1 + ring * around + step;
      const next = 1 + ring * around + ((step + 1) % around);
      if (ring === 0) faces.push(0, next, here);
      else faces.push(here - around, next, here, here - around, next - around, next);
    }
    radius = Math.max(radius + 0.5, radius * growth);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('gap', new THREE.Float32BufferAttribute(gaps, 1));
  geometry.setIndex(faces);
  return geometry;
}

/** The sea: waves from the wind, surf on the shores, and water that answers to a boat. */
export function createSea(THREE: any, options: SeaOptions) {
  const { sky, shores, middle, lake, size, wind } = options;
  let { calm = false } = options;
  const waves = createWaves(shores, lake);

  const picture = (pixels: Uint8Array, side: number, wrap: any) => {
    const made = new THREE.DataTexture(pixels, side, side, THREE.RGBAFormat);
    made.minFilter = made.magFilter = THREE.LinearFilter;
    made.wrapS = made.wrapT = wrap;
    made.needsUpdate = true;
    return made;
  };
  const coast = picture(shores.pixels, shores.cells, THREE.ClampToEdgeWrapping);
  const ruffle = picture(drawRuffle(), 256, THREE.RepeatWrapping);
  // Smaller copies for further away, so that it turns smooth there and not into sparkle.
  ruffle.generateMipmaps = true;
  ruffle.minFilter = THREE.LinearMipmapLinearFilter;

  let ripples!: Ripples;
  let pond: any = null;
  const uniforms = {
    // The shadows the islands cast, which three.js fills in.
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
    ...sky.uniforms,
    ...wind.uniforms,
    deep: { value: sky.now.deep },
    shallow: { value: sky.now.shallow },
    foam: { value: new THREE.Color() },
    shores: { value: coast },
    square: { value: new THREE.Vector3(middle.x, middle.z, size) },
    trains: { value: waves.trains },
    strength: { value: 1 },
    surf: { value: 0 },
    lake: { value: new THREE.Vector3(lake?.x ?? 0, lake?.z ?? 0, lake?.radius ?? 0) },
    heading: { value: new THREE.Vector2(1, 0) },
    ruffle: { value: ruffle },
    /** How far the small water has drifted, once for each time it is drawn. */
    drift: { value: new THREE.Vector2() },
    /** The way the small water lies, the way it will lie next, and how far it is on to that. */
    grain: { value: new THREE.Vector4(1, 0, 1, 0) },
    veer: { value: 0 },
    pond: { value: null as any },
    /** Middle of the living water, its size, and half of what of it is used. */
    pondAt: { value: new THREE.Vector4(0, 0, 1, 1) },
    rain: { value: 0 },
    /** What lies on the water and keeps the light off it: place, and direction of the bow. */
    hulls: { value: [new THREE.Vector4(1e6, 0, 1, 0), new THREE.Vector4(1e6, 0, 1, 0)] },
  };

  const shared = /* glsl */ `
    uniform sampler2D pond;
    uniform vec4 pondAt;
    // Height, slope along x and z, and foam, from whatever moves through the water nearby.
    vec4 pondWater(vec2 p) {
      vec2 off = abs(p - pondAt.xy);
      if (max(off.x, off.y) > pondAt.w) return vec4(0.0);
      vec4 found = texture2D(pond, p / pondAt.z);
      return vec4((found.xyz * 255.0 - 128.0) / vec3(254.0, 127.0, 127.0), found.w);
    }
    ${WAVES}`;

  const material = new THREE.ShaderMaterial({
    uniforms,
    lights: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 world;
      // Where this water is when it rests: what is drawn on it moves with it.
      varying vec2 rest;
      varying float gust;
      attribute float gap;
      // Where a lamp and where a shadow may fall on the water. Nobody looks for them anywhere else.
      varying vec2 near;
      ${AIR_UNIFORMS}
      ${shared}
      ${WIND}
      #include <common>
      #include <shadowmap_pars_vertex>
      // Whether any lamp may be seen on the water between here and the next points of the sheet.
      float lampsNear(vec2 p, float room) {
        if (glow <= 0.001) return 0.0;
        for (int index = 0; index < AIR_LAMPS; index += 1) {
          vec4 light = lights[index];
          if (light.w <= 0.0) continue;
          vec2 off = p - light.xz;
          if (length(off) < light.w * 2.3 + room) return 1.0;
          vec2 toward = normalize(cameraPosition.xz - light.xz);
          float along = dot(off, toward);
          float across = abs(dot(off, vec2(-toward.y, toward.x)));
          if (along > -0.4 - room && along < 26.0 + room && across < 3.0 + room) return 1.0;
        }
        if (beamGlow > 0.0) {
          vec2 off = p - beam.xy;
          float away = length(off);
          if (away < 80.0 && dot(off, normalize(beam.zw)) > away * (0.88 + min(beamTilt.y, 0.0) * 0.25) - room) return 1.0;
        }
        #if AIR_DETAIL > 0
          for (int index = 0; index < 2; index += 1) {
            vec4 light = sweeps[index];
            vec2 off = p - light.xz;
            float away = length(off);
            float aside = abs(dot(off, vec2(-sin(light.w), cos(light.w))));
            if (light.y > 0.0 && away < 90.0 && aside < away * 0.23 + room) return 1.0;
          }
        #endif
        return 0.0;
      }
      // Whether land may lie between here and the sun: from shore to shore, as far as it is to the
      // nearest each time, until the light passes above the highest peaks.
      float shadeNear(vec2 p, float room) {
        float level = max(length(direction.xz), 0.001);
        vec2 way = direction.xz / level;
        float climb = direction.y / level;
        float gone = 0.0;
        for (int step = 0; step < 32; step += 1) {
          float land = shoreAt(p + way * gone).x;
          if (land < 1.2 + room) return 1.0;
          gone += land - room * 0.5;
          if (gone * climb > 24.0) return 0.0;
        }
        return 1.0;
      }
      void main() {
        rest = (modelMatrix * vec4(position, 1.0)).xz;
        vec4 shore = shoreAt(rest);
        vec3 moved = swell(rest, openAt(shore, rest), gap);
        moved.y += surfAt(rest, shore).x + pondWater(rest + moved.xz).x;
        world = vec3(rest.x, 0.0, rest.y) + moved;
        float room = gap * 1.5 + 0.5;
        near = vec2(lampsNear(world.xz, room), shadeNear(world.xz, room));
        gust = gustAt(world.xz) * min(1.0, windFlow.w / 8.0);
        vec4 worldPosition = vec4(world, 1.0);
        vec3 transformedNormal = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));
        #include <shadowmap_vertex>
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR_UNIFORMS}
      uniform vec3 deep, shallow, foam;
      uniform float rain;
      uniform vec4 hulls[2];
      uniform vec2 drift;
      uniform vec4 grain;
      uniform float veer;
      uniform sampler2D ruffle;
      varying vec3 world;
      varying vec2 rest;
      varying float gust;
      varying vec2 near;
      ${shared}
      ${SLOPES}
      ${NOISE}
      uniform vec4 windFlow;
      ${AIR}
      ${LAMPLIGHT}
      #include <common>
      #if SHADOWS > 0
        #include <packing>
        #include <bsdfs>
        #include <lights_pars_begin>
        #include <shadowmap_pars_fragment>
        #include <shadowmask_pars_fragment>
        // Soft edges take many looks at the map of shadows, for each pixel of the sea. Most of it lies
        // wholly in the light or wholly in the shade, which the corners and the middle tell already.
        float sunlit() {
          #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
            DirectionalLightShadow caster = directionalLightShadows[0];
            vec3 at = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w;
            at.z += caster.shadowBias;
            if (min(at.x, at.y) < 0.0 || max(max(at.x, at.y), at.z) > 1.0) return 1.0;
            vec2 aside = 2.0 / caster.shadowMapSize;
            float lit = texture2DCompare(directionalShadowMap[0], at.xy, at.z)
              + texture2DCompare(directionalShadowMap[0], at.xy - aside, at.z)
              + texture2DCompare(directionalShadowMap[0], at.xy + aside, at.z)
              + texture2DCompare(directionalShadowMap[0], at.xy + vec2(aside.x, -aside.y), at.z)
              + texture2DCompare(directionalShadowMap[0], at.xy + vec2(-aside.x, aside.y), at.z);
            if (lit > 4.5) return 1.0;
            if (lit < 0.5) return 1.0 - caster.shadowIntensity;
            return getShadowMask();
          #else
            return 1.0;
          #endif
        }
      #endif
      // The drawing of small water, laid along a direction. Returns how it slopes.
      vec2 smallWater(vec2 way, out vec4 broad, out vec4 small) {
        vec2 aside = vec2(-way.y, way.x);
        vec2 lie = vec2(dot(rest, way), dot(rest, aside));
        broad = texture2D(ruffle, lie / ${TILES[0].toFixed(2)} - vec2(drift.x, 0.0));
        small = texture2D(ruffle, vec2(lie.x * 0.99 - lie.y * 0.14, lie.x * 0.14 + lie.y * 0.99) / ${TILES[1].toFixed(2)} - drift.y * vec2(0.99, 0.14));
        vec2 tiny = (broad.xy * 2.0 - 1.0) * 0.2 + (small.xy * 2.0 - 1.0) * 0.17;
        return way * tiny.x + aside * tiny.y;
      }
      float streaked(vec2 way) {
        vec2 lie = vec2(dot(rest, way), dot(rest, vec2(-way.y, way.x)));
        return texture2D(ruffle, lie * vec2(0.022, 0.12) - vec2(drift.x * 0.3, 0.0)).b;
      }
      // Foam is solid where there is much of it, and only lace where there is little.
      float laced(float much, float lace) {
        return smoothstep(lace * 0.92 + 0.03, lace * 0.92 + 0.15, much);
      }
      void main() {
        vec2 p = world.xz;
        vec4 shore = shoreAt(p);
        vec3 lean = swellLean(rest, openAt(shore, p));
        vec2 slope = lean.xy;
        float pinch = lean.z;
        // Out at sea there is no surf to work out.
        vec4 run = vec4(0.0);
        if (shore.x < 7.5) run = surfAt(rest, shore);
        slope += shore.yz * run.y;

        vec3 back = cameraPosition - world;
        float away = length(back);
        back /= away;
        float fine = 1.0 - smoothstep(50.0, 170.0, away);
        // From afar the sea lies in rough and quiet patches, or its waves would look like ploughed land.
        slope *= mix(1.0, 0.35 + 0.65 * smoothstep(0.25, 0.75, noise(p * 0.034)), smoothstep(35.0, 120.0, away));

        // Small water, drawn twice at two sizes that drift with the wind.
        vec4 broad, small;
        vec2 tiny = smallWater(grain.xy, broad, small);
        if (veer > 0.0) {
          vec4 broadNext, smallNext;
          tiny = mix(tiny, smallWater(grain.zw, broadNext, smallNext), veer);
          broad = mix(broad, broadNext, veer);
          small = mix(small, smallNext, veer);
        }
        vec4 living = pondWater(p);
        slope += living.yz;
        // Foam is looked up a little aside, so that the squares it is worked out in never show. The
        // slope is not: the lace would be stamped into the waves.
        if (living.w > 0.004) living.w = pondWater(p + vec2(broad.a + small.a - 1.0, small.b - 0.5) * 0.55).w;
        // Without wind it is a mirror. Behind land it lies smooth; under a gust it turns rough and dark.
        float ruffled = (0.08 + min(windFlow.z, 14.0) * 0.07 + gust * 0.5) * (1.0 - shore.w * 0.7);
        tiny *= ruffled;
        vec3 normal = normalize(vec3(-slope.x * 1.5 - tiny.x, 1.0, -slope.y * 1.5 - tiny.y));

        // What of the sun gets here, past the clouds and the islands.
        float open = cloudShade(p);
        #if SHADOWS > 0
          if (near.y > 0.0) open *= sunlit();
        #endif

        // Painted in a few flat tones rather than one smooth one.
        float depth = smoothstep(0.2, 7.5, shore.x + (broad.a - 0.5) * 2.4);
        vec3 colour = mix(shallow, deep, floor(depth * 4.0 + 0.5) / 4.0 * 0.5 + depth * 0.5);
        float facing = dot(normal, normalize(vec3(direction.x, 0.55, direction.z)));
        float tone = smoothstep(0.24, 0.76, facing + (small.a - 0.5) * 0.08);
        colour *= mix(0.72, 1.24, floor(tone * 4.0 + 0.5) / 4.0 * 0.55 + tone * 0.45) * (1.0 - gust * 0.16) * mix(0.62, 1.0, open);
        // Light that comes through the top of a wave.
        float through = max(dot(-back, direction), 0.0);
        colour += shallow * smoothstep(0.08, 0.5, pinch) * (0.12 + through * 0.5) * open * risen * (1.0 - night * 0.7);

        // The sky in it, more of it the flatter one looks.
        float graze = pow(1.0 - max(dot(normal, back), 0.0), 4.0);
        vec3 bounce = reflect(-back, normal);
        bounce.y = abs(bounce.y);
        vec3 above = skyAt(bounce);
        #if MIRROR > 0
          // And the land behind it, as far as the map of shores tells where that is.
          vec2 over = bounce.xz / max(length(bounce.xz), 0.001);
          float climb = bounce.y / max(length(bounce.xz), 0.001);
          float land = fall(0.1, 1.3, shoreAt(p + over * 2.6).x) * fall(0.35, 0.8, climb * 1.3);
          #if MIRROR > 1
            land = max(land, fall(0.1, 1.6, shoreAt(p + over * 6.5).x) * fall(0.35, 0.9, climb * 2.6));
          #endif
          above = mix(above, mix(deep, horizon, 0.16) * 0.8, land * 0.85);
        #endif
        colour = mix(colour, above, 0.05 + graze * mix(0.62, 0.42, min(1.0, ruffled)));

        // Glints on the way to the sun: more of them the closer to it, but never one whole sheet,
        // and fewer where one looks down on them.
        float toSun = max(dot(bounce, direction), 0.0);
        float dab = 0.5 * small.b + 0.3 * broad.b + 0.2 * small.a;
        float chance = pow(toSun, 30.0) * (0.72 + 0.28 * smoothstep(6.0, 50.0, away));
        float rare = mix(0.9, 0.44, chance) - 0.07 * smoothstep(25.0, 90.0, away);
        float glint = smoothstep(rare, rare + 0.12, dab) * smoothstep(0.02, 0.3, chance);
        colour = mix(colour, mix(sun, vec3(1.0), 0.3), glint * risen * open * mix(0.9, 0.3, night) * (1.0 - smoothstep(110.0, 260.0, away)));

        // Foam: on waves that break, on the shore, and behind whatever moves.
        float bright = mix(1.0, 0.26, night) * mix(0.72, 1.0, open);
        float lace = mix(small.b, broad.b, 0.35);
        float caps = smoothstep(0.2, 0.5, pinch + (broad.a - 0.5) * 0.22 + gust * 0.05) * fine;
        // A breeze is too weak to break them.
        caps *= smoothstep(4.5, 10.0, windFlow.z + gust * 3.0);
        if (windFlow.z > 8.0) {
          // Strong wind pulls the foam into long streaks.
          float streaks = streaked(grain.xy);
          if (veer > 0.0) streaks = mix(streaks, streaked(grain.zw), veer);
          caps = max(caps, fall(0.05, 0.3, streaks) * smoothstep(8.0, 18.0, windFlow.z) * (0.22 + gust * 0.35) * fine);
        }
        // Just behind a crest there is most of it, and it thins out until the next one.
        float since = fract((run.w - 1.2) / 6.2832);
        float beach = fall(0.5, 3.4, shore.x + (broad.a - 0.5) * 1.6) * (1.0 - shore.w * 0.6);
        float broken = pow(1.0 - since, 2.6) * beach * min(0.95, 0.22 + strength * 0.34);
        float edge = fall(0.28, 0.75, shore.x + (small.a - 0.5) * 0.7 - run.z * 0.45);
        float much = max(max(caps * 0.85, broken), max(edge * 1.2, living.w * 0.88));
        float white = laced(much, lace) * mix(0.8, 1.0, tone);
        colour = mix(colour, foam * bright * mix(0.82, 1.0, tone), white * 0.92);
        // The last of it lies as a pale film.
        colour = mix(colour, shallow * 1.25, (1.0 - white) * min(1.0, living.w * 0.8 + broken * 0.35) * 0.45);

        for (int index = 0; index < 2; index += 1) {
          vec4 hull = hulls[index];
          vec2 off = p - hull.xy;
          vec2 beside = vec2(dot(off, hull.zw), dot(off, vec2(-hull.w, hull.z))) / vec2(1.7, 0.85);
          colour *= 1.0 - fall(0.75, 1.3, length(beside)) * 0.4;
        }

        // Rain draws small rings, each in its own square of the water.
        if (rain > 0.01) {
          float close = 1.0 - smoothstep(14.0, 45.0, away);
          vec2 square = floor(p * 1.4);
          float seed = hash(square);
          float beat = fract(time * 1.3 + seed * 7.0);
          vec2 heart = vec2(hash(square + 3.1), hash(square + 8.7)) * 0.5 + 0.25;
          float round = abs(length(fract(p * 1.4) - heart) - beat * 0.24);
          float drop = fall(0.015, 0.05, round) * (1.0 - beat) * step(seed, rain * 0.85);
          colour = mix(colour, mix(horizon, foam, 0.4) * mix(1.0, 0.6, night), drop * 0.6 * close);
          // Further out it only makes the water dull.
          colour = mix(colour, horizon * 0.8, rain * 0.12 * (1.0 - close));
        }

        // Lamps light the water up, and lie in it drawn out toward whoever is looking.
        if (glow > 0.001 && near.x > 0.0) {
          float broke = smoothstep(0.3, 0.7, small.a * 0.6 + broad.b * 0.4);
          float streaks = 0.0;
          for (int index = 0; index < AIR_LAMPS; index += 1) {
            vec4 light = lights[index];
            if (light.w <= 0.0) continue;
            vec2 off = p - light.xz;
            vec2 toward = normalize(cameraPosition.xz - light.xz);
            float along = dot(off, toward);
            float across = dot(off, vec2(-toward.y, toward.x)) + (tiny.x + slope.x * 0.6) * 2.4;
            if (along < -0.4 || along > 26.0 || across * across > 2.5) continue;
            streaks += exp(-across * across * 2.6) * smoothstep(-0.4, 0.6, along) * exp(-max(along, 0.0) * 0.17) * (1.0 - smoothstep(18.0, 26.0, along)) * min(1.0, light.w * 0.5) * lampReaches(index, world);
          }
          colour += warm * streaks * 0.6 * broke * glow;
          colour += lamplight(world, normal) * (0.3 + tone * 0.2 + white * 0.5);
        }

        gl_FragColor = vec4(dither(hazed(colour, world)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const water = new THREE.Mesh(new THREE.BufferGeometry(), material);
  water.receiveShadow = true;
  water.frustumCulled = false;
  // After the land and the boats, so that nothing is worked out for water behind them.
  water.renderOrder = 1;

  let quality: Quality | null = null;
  /** How much to draw. Can change at any time, after the sky's own. */
  function setQuality(next: Quality) {
    if (next === quality) return;
    quality = next;
    const level = LEVELS[next];
    water.geometry.dispose();
    water.geometry = sheet(THREE, level.around, level.growth);
    material.defines = {
      ...sky.defines,
      SHADOWS: level.shadows,
      TRAINS: level.trains,
      MIRROR: level.mirror,
    };
    ruffle.anisotropy = level.sharp;
    ruffle.needsUpdate = true;
    material.needsUpdate = true;
    const { x, z } = ripples?.middle ?? middle;
    ripples = createRipples(level.cells, level.cell, (x, z) => shores(x, z) > level.cell, calm);
    ripples.follow(x, z);
    pond?.dispose();
    pond = uniforms.pond.value = picture(ripples.pixels, ripples.cells, THREE.RepeatWrapping);
    uniforms.pondAt.value.set(x, z, ripples.size, ripples.size / 2 - level.cell * 2);
  }
  setQuality(options.quality);

  let sheltered = shores.turns;
  /** The way the small water lies. NaN before there was any wind. */
  let lies = NaN;
  let next = 0;
  /** Lets small water that lies along the new wind take the place of the old. */
  function turn(seconds: number, { x, z, to = Math.atan2(z, x) }: Breeze) {
    const { grain, veer } = uniforms;
    if (Number.isNaN(lies) || calm) lies = next = to;
    else if (veer.value > 0 || Math.abs(between(to, lies)) > 0.1) {
      if (veer.value === 0) next = to;
      veer.value += seconds / 4;
      if (veer.value >= 1) {
        lies = next;
        veer.value = 0;
      }
    }
    grain.value.set(Math.cos(lies), Math.sin(lies), Math.cos(next), Math.sin(next));
  }
  /**
   * Moves on. `near` is what the living water stays around, and `eye` the camera, with the way it
   * looks along x and z.
   */
  function update(
    seconds: number,
    { wind: breeze, rain }: { wind: Breeze; rain: number },
    near: { x: number; z: number }
  ) {
    waves.update(calm ? 0 : seconds, breeze);
    turn(seconds, breeze);
    if (sheltered !== shores.turns) {
      sheltered = shores.turns;
      coast.needsUpdate = true;
    }
    uniforms.strength.value = waves.strength;
    uniforms.surf.value = waves.surf;
    uniforms.heading.value.set(Math.cos(waves.heading), Math.sin(waves.heading));
    uniforms.rain.value = calm ? 0 : rain;
    if (!calm) {
      const { value } = uniforms.drift;
      // Small ripples are slower than larger ones, and the wind pushes all of them along.
      const push = breeze.speed * 0.03;
      value.x = (value.x + ((0.45 + push) * seconds) / TILES[0]) % 10;
      // Both start over where every use of them has gone round a whole number of times.
      value.y = (value.y + ((0.3 + push) * seconds) / TILES[1]) % 100;
    }
    ripples.follow(near.x, near.z);
    uniforms.pondAt.value.x = ripples.middle.x;
    uniforms.pondAt.value.y = ripples.middle.z;
    if (ripples.step(seconds)) pond.needsUpdate = true;
  }

  /** Stills the water where it is, or lets it go on. */
  function setCalm(next: boolean) {
    calm = next;
    ripples.setCalm(next);
  }

  /** Puts the sheet under the camera, its fine side to the front. */
  function look(eye: { x: number; z: number }, ahead: { x: number; z: number }) {
    water.position.set(eye.x, 0, eye.z);
    if (ahead.x || ahead.z) water.rotation.y = -Math.atan2(ahead.z, ahead.x);
  }

  const heightAt = (x: number, z: number) => waves.heightAt(x, z) + ripples.heightAt(x, z);

  return {
    water,
    uniforms,
    update,
    look,
    setCalm,
    setQuality,
    heightAt,
    /** Height of the water, and how steeply it rises along x and z. Costs three heights. */
    surfaceAt(x: number, z: number, into = { height: 0, slopeX: 0, slopeZ: 0 }) {
      into.height = heightAt(x, z);
      into.slopeX = (heightAt(x + 0.3, z) - into.height) / 0.3;
      into.slopeZ = (heightAt(x, z + 0.3) - into.height) / 0.3;
      return into;
    },
    /** Height without what the boats do to it, for the boats themselves. */
    swellAt: waves.heightAt,
    push: (x: number, z: number, radius: number, amount: number) =>
      ripples.push(x, z, radius, amount),
    froth: (x: number, z: number, radius: number, amount: number) =>
      ripples.froth(x, z, radius, amount),
    dispose() {
      for (const each of [coast, ruffle, pond]) each.dispose();
      water.geometry.dispose();
      material.dispose();
    },
  };
}

export type Sea = ReturnType<typeof createSea>;
