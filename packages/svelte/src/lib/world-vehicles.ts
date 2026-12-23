/** What `createWorldStage` builds with: its meshes, and materials that follow the theme. */
export interface WorldKit {
  THREE: any;
  mesh: (geometry: any, surface: any, x?: number, y?: number, z?: number) => any;
  paint: (name: 'paper' | 'ink' | 'accent' | 'wood' | 'bark' | 'leaf' | 'slate' | 'stone') => any;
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
}

/** An old fishing boat with a wheelhouse and a lamp on top, bow along x. */
export function buildBoat({ THREE, mesh, paint, lamp, glow }: WorldKit) {
  const boat = new THREE.Group();
  // Half the hull's outline from stern to bow, at the keel, the waterline and the rail.
  const ribs = [-1.35, -0.9, -0.2, 0.5, 1.05, 1.45];
  const lines = [
    { y: -0.25, half: [0.2, 0.26, 0.28, 0.22, 0.1, 0], stem: 0.78 },
    { y: 0.16, half: [0.44, 0.55, 0.6, 0.5, 0.28, 0.01], stem: 0.93 },
    { y: 0.52, half: [0.5, 0.64, 0.7, 0.62, 0.4, 0.02], stem: 1 },
    { y: 0.66, half: [0.52, 0.66, 0.73, 0.66, 0.44, 0.03], stem: 1.03 },
  ];
  // The rail rises to the bow, and a little at the stern.
  const sheer = (x: number, line: number) =>
    line > 0 ? Math.max(0, x) ** 2 * 0.15 * line * 0.5 : 0;
  const at = (line: number, rib: number, side: number) => [
    ribs[rib] * lines[line].stem,
    lines[line].y + sheer(ribs[rib], line) + (rib === 0 && line > 1 ? 0.05 : 0),
    lines[line].half[rib] * side,
  ];
  const surface = (quads: number[][][], material: any) => {
    const geometry = new THREE.BufferGeometry();
    const points = quads.flatMap(([a, b, c, d]) => [...a, ...b, ...c, ...a, ...c, ...d]);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    boat.add(mesh(geometry, material));
  };
  const strake = (line: number, material: any) => {
    const quads: number[][][] = [];
    for (const side of [-1, 1]) {
      for (let rib = 0; rib + 1 < ribs.length; rib += 1) {
        const quad = [
          at(line, rib, side),
          at(line, rib + 1, side),
          at(line + 1, rib + 1, side),
          at(line + 1, rib, side),
        ];
        quads.push(side > 0 ? quad : quad.reverse());
      }
    }
    quads.push([at(line, 0, 1), at(line + 1, 0, 1), at(line + 1, 0, -1), at(line, 0, -1)]);
    surface(quads, material);
  };
  strake(0, paint('accent'));
  strake(1, paint('slate'));
  strake(2, paint('paper'));
  const deck: number[][][] = [];
  for (let rib = 0; rib + 1 < ribs.length; rib += 1) {
    const low = (point: number[]) => [point[0], point[1] - 0.05, point[2]];
    deck.push([
      low(at(2, rib, 1)),
      low(at(2, rib + 1, 1)),
      low(at(2, rib + 1, -1)),
      low(at(2, rib, -1)),
    ]);
  }
  surface(deck, paint('wood'));

  const box = (w: number, h: number, d: number, material: any, x: number, y: number, z = 0) => {
    const made = mesh(new THREE.BoxGeometry(w, h, d), material, x, y + h / 2, z);
    boat.add(made);
    return made;
  };
  const rod = (r: number, h: number, material: any, x: number, y: number, z = 0) => {
    const made = mesh(new THREE.CylinderGeometry(r, r, h, 6), material, x, y + h / 2, z);
    boat.add(made);
    return made;
  };
  // The wheelhouse, forward of the working deck.
  box(0.78, 0.82, 0.74, paint('paper'), 0.12, 0.46);
  box(0.8, 0.12, 0.76, paint('accent'), 0.12, 0.46);
  const top = box(1.02, 0.09, 0.94, paint('accent'), 0.15, 1.28);
  top.rotation.z = 0.04;
  const glass = lamp();
  for (const side of [-1, 1]) {
    box(0.05, 0.28, 0.27, glass, 0.5, 0.88, side * 0.17);
    box(0.26, 0.26, 0.04, glass, 0.26, 0.88, side * 0.37);
    box(0.2, 0.26, 0.04, glass, -0.08, 0.88, side * 0.37);
  }
  // The lamp that lights the way.
  const lens = mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.16, 8), lamp(0xffe2a0), 0.55, 1.47);
  lens.rotation.z = -Math.PI / 2;
  boat.add(lens);
  glow(boat, 0.68, 1.47, 0, 1.9);
  // Mast, boom, stay and a masthead light.
  rod(0.035, 1.5, paint('bark'), -0.32, 1.1);
  const boom = rod(0.025, 1.35, paint('bark'), -0.82, 0.98);
  boom.rotation.z = 1.0;
  const stay = rod(0.008, 1.75, paint('ink'), -0.84, 1.02);
  stay.rotation.z = -0.62;
  boat.add(mesh(new THREE.SphereGeometry(0.07, 8, 6), lamp(0xffe2a0), -0.32, 2.66));
  glow(boat, -0.32, 2.66, 0, 1.7, 2.4);
  // Funnel, winch, crates and a rope: a boat that is used.
  rod(0.07, 0.5, paint('ink'), -0.12, 1.32, -0.28);
  const winch = rod(0.13, 0.46, paint('stone'), -0.62, 0.42);
  winch.rotation.x = Math.PI / 2;
  box(0.34, 0.22, 0.3, paint('wood'), -1.02, 0.47, 0.24).rotation.y = 0.15;
  box(0.28, 0.2, 0.28, paint('bark'), -0.98, 0.47, -0.22).rotation.y = -0.2;
  box(0.22, 0.17, 0.22, paint('wood'), -1.0, 0.69, 0.22).rotation.y = 0.5;
  // Old tyres along the side.
  for (const side of [-1, 1]) {
    for (const x of [-0.7, 0.05]) {
      const tyre = mesh(new THREE.TorusGeometry(0.12, 0.045, 5, 9), paint('ink'), x, 0.34);
      tyre.position.z = side * 0.68;
      boat.add(tyre);
    }
  }
  return boat;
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

/** A Cessna 195 on floats: round engine, a high wing without struts. Nose along x. */
export function buildPlane({ THREE, mesh, paint, lamp }: WorldKit) {
  const plane = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.15;
  plane.add(body);

  // Radius along the body, tail to nose.
  const outline = [
    [0.03, -2.05],
    [0.1, -1.95],
    [0.2, -1.3],
    [0.36, -0.55],
    [0.46, 0.1],
    [0.47, 0.6],
    [0.44, 0.85],
  ];
  const turned = (points: number[][]) => {
    const geometry = new THREE.LatheGeometry(
      points.map(([radius, along]) => new THREE.Vector2(radius, along)),
      24
    );
    geometry.rotateZ(-Math.PI / 2);
    return geometry;
  };
  const hull = mesh(turned(outline), paint('paper'));
  hull.scale.y = 1.12;
  body.add(hull);
  // The big round cowl, and the engine in it.
  body.add(
    mesh(
      turned([
        [0.47, 0.82],
        [0.5, 0.95],
        [0.5, 1.28],
        [0.42, 1.42],
        [0.34, 1.44],
      ]),
      paint('accent')
    )
  );
  const engine = mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 20), paint('ink'), 1.38);
  engine.rotation.z = Math.PI / 2;
  const spinner = mesh(new THREE.SphereGeometry(0.11, 14, 10), paint('paper'), 1.52);
  spinner.scale.x = 1.5;
  body.add(engine, spinner);

  const box = (w: number, h: number, d: number, surface: any, x: number, y: number, z = 0) => {
    const made = mesh(new THREE.BoxGeometry(w, h, d), surface, x, y, z);
    body.add(made);
    return made;
  };
  // A stripe down the side, the windscreen and the cabin windows.
  for (const side of [-1, 1]) {
    const stripe = box(1.5, 0.09, 0.02, paint('accent'), 0.1, 0.02, side * 0.465);
    stripe.rotation.y = side * 0.05;
    const tail = box(1.25, 0.07, 0.02, paint('accent'), -1.2, 0.02, side * 0.285);
    tail.rotation.y = side * 0.19;
    const glass = lamp();
    for (const x of [0.32, -0.02]) box(0.26, 0.2, 0.03, glass, x, 0.3, side * 0.36);
  }
  const screen = box(0.05, 0.3, 0.52, lamp(), 0.66, 0.42);
  screen.rotation.z = 0.6;

  // One tapered wing over the cabin.
  const half = new THREE.Shape();
  half.moveTo(0.5, 0);
  half.lineTo(0.36, 2.35);
  half.quadraticCurveTo(0.12, 2.6, -0.16, 2.35);
  half.lineTo(-0.36, 0);
  for (const side of [1, -1]) {
    const geometry = new THREE.ExtrudeGeometry(half, { depth: 0.09, bevelEnabled: false });
    geometry.rotateX(Math.PI / 2);
    const wing = mesh(geometry, paint('paper'), 0.12, 0.58);
    wing.scale.z = side;
    wing.rotation.x = side * -0.03;
    wing.material = paint('paper');
    body.add(wing);
    const tip = mesh(new THREE.BoxGeometry(0.62, 0.1, 0.36), paint('accent'), 0.2, 0.54, side * 2);
    tip.position.y += 0.06;
    body.add(tip);
  }
  // Tail.
  const fin = new THREE.Shape();
  fin.moveTo(0.42, 0);
  fin.quadraticCurveTo(0.12, 0.22, 0, 0.72);
  fin.quadraticCurveTo(-0.24, 0.86, -0.36, 0.6);
  fin.lineTo(-0.32, 0);
  body.add(
    mesh(
      new THREE.ExtrudeGeometry(fin, { depth: 0.06, bevelEnabled: false }),
      paint('accent'),
      -1.75,
      0.1,
      -0.03
    )
  );
  box(0.42, 0.05, 1.5, paint('paper'), -1.8, 0.12);

  // Floats, and what holds them.
  for (const side of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(-1.25, 0.22);
    shape.lineTo(-1.1, 0.06);
    shape.lineTo(0, -0.02);
    shape.quadraticCurveTo(0.95, -0.02, 1.3, 0.28);
    shape.lineTo(1.1, 0.32);
    shape.lineTo(-1.25, 0.28);
    const float = mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 0.26, bevelEnabled: false }),
      paint('slate'),
      0.1,
      0,
      side * 0.62 - 0.13
    );
    plane.add(float);
    for (const x of [-0.35, 0.65]) {
      const strut = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 8), paint('ink'), x, 0.6);
      strut.position.z = side * 0.48;
      strut.rotation.x = side * -0.4;
      plane.add(strut);
    }
  }

  const propeller = new THREE.Group();
  propeller.position.x = 1.56;
  propeller.add(mesh(new THREE.BoxGeometry(0.03, 1.5, 0.12), paint('ink')));
  body.add(propeller);
  return { plane, propeller };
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
export function buildStreamer({ THREE, mesh }: WorldKit, fabric: any) {
  const shape = new THREE.PlaneGeometry(0.85, 0.24, 10, 1);
  shape.translate(0.425, 0, 0);
  const points = shape.attributes.position;
  // Narrow at its end.
  for (let index = 0; index < points.count; index += 1) {
    points.setY(index, points.getY(index) * (1 - points.getX(index)));
  }
  const streamer = mesh(shape, fabric, -0.32, 2.5);
  streamer.castShadow = false;
  return streamer;
}
