import { loadThree } from './three.js';
import { readRoleColor } from './token-colors.svelte.js';

export interface ModelStageOptions {
  autoRotate: boolean;
  /** Draws thin lines along hard edges, like a drawing. */
  edges: boolean;
}

export interface ModelStage {
  load(src: string): Promise<void>;
  setAutoRotate(value: boolean): void;
  /** Turns the model by radians around the vertical and horizontal axes. */
  turn(horizontal: number, vertical: number): void;
  /** Above 1 moves closer, below 1 moves away. */
  zoom(factor: number): void;
  reset(): void;
  /** Reads the theme's colours again. */
  recolor(): void;
  destroy(): void;
}

/** Edge lines on a dense mesh cost more than they show. */
const EDGE_TRIANGLE_LIMIT = 120_000;
const FIELD_OF_VIEW = 28;

/** Draws one glTF model in `container`, over whatever is behind it. Browser only. */
export async function createModelStage(
  container: HTMLElement,
  options: ModelStageOptions
): Promise<ModelStage> {
  const { THREE, GLTFLoader, OrbitControls, RoomEnvironment } = await loadThree();

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const generator = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = generator.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.45;
  room.dispose?.();
  generator.dispose();

  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 1000);
  // The light travels with the camera, so the side facing the viewer is never in the dark.
  const light = new THREE.DirectionalLight(0xffffff, 2.6);
  light.position.set(-0.8, 1.2, 0.6);
  camera.add(light, light.target);
  light.target.position.set(0, 0, -1);
  scene.add(camera);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  // The wheel and vertical swipes belong to the page; buttons and keys zoom instead.
  controls.enableZoom = false;
  controls.autoRotateSpeed = 1.4;
  controls.autoRotate = options.autoRotate;
  renderer.domElement.style.touchAction = 'pan-y';

  let model: any = null;
  let radius = 1;
  let request = 0;
  let destroyed = false;
  let visible = true;
  const plain: any[] = [];

  const color = (role: 'accent' | 'shadowColor', fallback: string) =>
    (readRoleColor(container, role) ?? fallback).slice(0, 7);

  function resize() {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  /** Far enough for the whole model to fit, whichever way the frame is narrow. */
  function distance() {
    const half = THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2);
    const across = Math.atan(Math.tan(half) * camera.aspect);
    return (radius / Math.sin(Math.min(half, across))) * 1.02;
  }

  function reset() {
    camera.position.set(-0.75, 0.55, 1).normalize().multiplyScalar(distance());
    // Models come in anything from metres to millimetres.
    camera.near = radius / 50;
    camera.far = radius * 60;
    camera.updateProjectionMatrix();
    controls.minDistance = radius * 1.2;
    controls.maxDistance = distance() * 2;
    controls.target.set(0, 0, 0);
    controls.update();
  }

  function dispose(object: any) {
    object?.traverse((child: any) => {
      child.geometry?.dispose();
      for (const material of [child.material].flat()) {
        material?.map?.dispose();
        material?.dispose();
      }
    });
  }

  function drawEdges(geometry: any) {
    // EdgesGeometry matches corners to four decimals, which merges those of a part drawn in metres.
    const enlarged = geometry.clone();
    enlarged.computeBoundingSphere();
    const factor = 1000 / (enlarged.boundingSphere.radius || 1);
    enlarged.scale(factor, factor, factor);
    const lines = new THREE.LineSegments(
      new THREE.EdgesGeometry(enlarged, 35),
      new THREE.LineBasicMaterial({ transparent: true, opacity: 0.32, color: 0x000000 })
    );
    enlarged.dispose();
    lines.scale.setScalar(1 / factor);
    return lines;
  }

  function finish(scene: any) {
    plain.length = 0;

    const meshes: any[] = [];
    let triangles = 0;

    scene.traverse((child: any) => {
      if (!child.isMesh) return;
      meshes.push(child);
      const { index, attributes } = child.geometry;
      triangles += (index?.count ?? attributes.position?.count ?? 0) / 3;
    });
    for (const mesh of meshes) {
      for (const material of [mesh.material].flat()) {
        // Exporters that leave the finish out get glTF's defaults, a rough mirror that looks flat.
        if (material.metalness === 1 && material.roughness === 1 && !material.metalnessMap) {
          material.metalness = 0;
          material.roughness = 0.62;
        }
        material.side = THREE.DoubleSide;
        // A bare shape, straight from CAD, takes the accent like a print in the shop's filament.
        if (!material.name && !material.map && material.color?.getHexString() === 'ffffff') {
          plain.push(material);
        }
      }
      if (options.edges && triangles < EDGE_TRIANGLE_LIMIT) {
        mesh.add(drawEdges(mesh.geometry));
      }
    }
    recolor();
  }

  function recolor() {
    for (const material of plain) material.color.set(color('accent', '#c65224'));
  }

  const sizes = new ResizeObserver(resize);
  sizes.observe(container);
  const sight = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    renderer.setAnimationLoop(visible ? frame : null);
  });
  sight.observe(container);

  function frame() {
    controls.update();
    renderer.render(scene, camera);
  }
  resize();

  return {
    async load(src) {
      const current = ++request;
      const gltf = await new GLTFLoader().loadAsync(src);
      // Another model was asked for, or the viewer closed, while this one downloaded.
      if (destroyed || current !== request) return dispose(gltf.scene);
      if (model) {
        scene.remove(model);
        dispose(model);
      }
      model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      radius = box.getSize(new THREE.Vector3()).length() / 2 || 1;
      model.position.sub(box.getCenter(new THREE.Vector3()));
      finish(model);
      scene.add(model);
      resize();
      reset();
    },
    setAutoRotate(value) {
      controls.autoRotate = value;
    },
    turn(horizontal, vertical) {
      const position = new THREE.Spherical().setFromVector3(camera.position);
      position.theta += horizontal;
      position.phi += vertical;
      position.makeSafe();
      camera.position.setFromSpherical(position);
    },
    zoom(factor) {
      const length = camera.position.length() / factor;
      camera.position.setLength(
        Math.min(controls.maxDistance, Math.max(controls.minDistance, length))
      );
    },
    reset,
    recolor,
    destroy() {
      destroyed = true;
      sizes.disconnect();
      sight.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      dispose(model);
      scene.environment?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
