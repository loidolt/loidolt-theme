import type { Signal } from './world-lamps.js';

/** What `createWorldStage` builds with: its meshes, and materials that follow the theme. */
export interface WorldKit {
  THREE: any;
  mesh: (geometry: any, surface: any, x?: number, y?: number, z?: number) => any;
  paint: (
    name: 'paper' | 'ink' | 'accent' | 'wood' | 'bark' | 'leaf' | 'slate' | 'stone',
    indoors?: boolean
  ) => any;
  lamp: (color?: number) => any;
  /** The light around a lamp; with a width, it also falls on things. Of the lamp made last. */
  glow: (
    parent: any,
    x: number,
    y: number,
    z: number,
    size: number,
    width?: number,
    blink?: number
  ) => void;
  /** A light only seen from some directions, and the switch to turn it up and down with. */
  signal: (parent: any, light: Signal) => { on: number };
  /** Lets the light of a signal fall on the water around it. */
  spill: (parent: any, light: Signal, set: { on: number }) => void;
}

/** A buoy that marks the way to a dock: red on one side, dark on the other. */
export function buildBuoy({ THREE, mesh, paint, lamp, glow }: WorldKit, red: boolean) {
  const buoy = new THREE.Group();
  const colour = paint(red ? 'accent' : 'slate');
  buoy.add(
    mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.4, 8), colour, 0, 0.05),
    mesh(new THREE.CylinderGeometry(0.1, 0.32, 0.95, 6), colour, 0, 0.7),
    mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.16, 6), paint('paper'), 0, 0.72),
    mesh(new THREE.SphereGeometry(0.1, 8, 6), lamp(red ? 0xff8a5c : 0xffe2a0), 0, 1.26)
  );
  glow(buoy, 0, 1.26, 0, 1.5, 0, red ? 1 : 3.4);
  return buoy;
}

/** A jetty that runs out along x from the shore at 0, with a lantern at its end. */
export function buildDock({ THREE, mesh, paint, lamp, glow }: WorldKit) {
  const dock = new THREE.Group();
  for (let x = -0.9; x < 3; x += 0.32) {
    dock.add(mesh(new THREE.BoxGeometry(0.27, 0.08, 0.95), paint('wood'), x, 0.46));
  }
  for (const x of [0.3, 1.6, 2.85]) {
    for (const z of [-0.45, 0.45]) {
      dock.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.75, 8), paint('bark'), x, 0.3, z));
    }
  }
  dock.add(
    mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.1, 8), paint('bark'), 2.85, 1, 0.45),
    mesh(new THREE.BoxGeometry(0.2, 0.24, 0.2), lamp(0xffe2a0), 2.85, 1.62, 0.45)
  );
  glow(dock, 2.85, 1.62, 0.45, 2.6, 3);
  return dock;
}

/** A wind sock on a pole, for the dock's lantern side. Its sleeve streams along x. */
export function buildSock({ THREE, mesh, paint }: WorldKit, fabric: any) {
  const sock = new THREE.Group();
  sock.position.set(0.3, 0, -0.45);
  const sleeve = new THREE.CylinderGeometry(0.07, 0.15, 0.95, 8, 6, true);
  sleeve.rotateZ(-Math.PI / 2);
  sleeve.translate(0.52, 0, 0);
  const made = mesh(sleeve, fabric, 0, 2.3);
  made.castShadow = false;
  sock.add(mesh(new THREE.CylinderGeometry(0.03, 0.04, 2.1, 6), paint('bark'), 0, 1.4), made);
  return sock;
}

/** The streamer at the boat's masthead, which shows whoever steers where the wind is. */
export function buildStreamer({ THREE, mesh }: WorldKit, fabric: any, x: number, y: number) {
  const shape = new THREE.PlaneGeometry(0.85, 0.24, 10, 1);
  shape.translate(0.425, 0, 0);
  const points = shape.attributes.position;
  // Narrow at its end.
  for (let index = 0; index < points.count; index += 1) {
    points.setY(index, points.getY(index) * (1 - points.getX(index)));
  }
  const streamer = mesh(shape, fabric, x, y);
  streamer.castShadow = false;
  return streamer;
}
