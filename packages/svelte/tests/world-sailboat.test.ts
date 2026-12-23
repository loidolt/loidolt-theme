import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Signal } from '../src/lib/world-lamps.js';
import type { Craft, Rig } from '../src/lib/world-pilot.js';
import { buildSailboat, jibEdges, mainEdges, MASTHEAD } from '../src/lib/world-sailboat.js';

const rig = (next: Partial<Rig> = {}): Rig => ({
  hoist: 1,
  boom: 0.3,
  jib: 0.3,
  fill: 1,
  flutter: 0,
  reef: 0,
  ...next,
});

describe('the sails', () => {
  it('swing out to the side they are let out to', () => {
    for (const edges of [mainEdges, jibEdges]) {
      expect(edges(rig()).lowOut[2]).toBeGreaterThan(0.2);
      expect(edges(rig({ boom: -0.3, jib: -0.3 })).lowOut[2]).toBeLessThan(-0.2);
      expect(edges(rig({ boom: 0, jib: 0 })).lowOut[2]).toBeCloseTo(0);
    }
  });

  it('stay below the masthead, and come down to the boom and the stay', () => {
    const up = mainEdges(rig());
    expect(up.highOut[1]).toBeLessThan(MASTHEAD.y);
    const down = mainEdges(rig({ hoist: 0, boom: 0 }));
    expect(down.highOut[1] - down.low[1]).toBeLessThan(0.1);
    const rolled = jibEdges(rig({ hoist: 0 }));
    expect(Math.hypot(rolled.lowOut[0] - rolled.low[0], rolled.lowOut[2])).toBeCloseTo(0);
  });

  it('are smaller in a strong wind', () => {
    expect(mainEdges(rig({ reef: 1 })).high[1]).toBeLessThan(mainEdges(rig()).high[1] - 0.3);
    expect(jibEdges(rig({ reef: 1 })).lowOut[0]).toBeGreaterThan(jibEdges(rig()).lowOut[0] + 0.3);
  });

  it('clear the cabin with the boom', () => {
    expect(mainEdges(rig()).lowOut[1]).toBeGreaterThan(1.1);
  });
});

describe('its lights', () => {
  const signals: Array<Signal & { on: number }> = [];
  const { show } = buildSailboat(
    {
      THREE,
      mesh: (geometry: THREE.BufferGeometry, surface: THREE.Material, x = 0, y = 0, z = 0) => {
        const made = new THREE.Mesh(geometry, surface);
        made.position.set(x, y, z);
        return made;
      },
      paint: (name: string) => new THREE.MeshBasicMaterial({ name }),
      lamp: () => new THREE.MeshBasicMaterial(),
      glow: () => {},
      signal: (_, light) => {
        const lit = { ...light, on: 0 };
        signals.push(lit);
        return lit;
      },
      spill: () => {},
    },
    new THREE.MeshBasicMaterial()
  );
  /** Which lights are seen from a direction, in degrees to the right of straight ahead. */
  const seen = (craft: Partial<Craft>, degrees: number) => {
    show(craft as Craft);
    return signals
      .filter(({ facing = 0, arc = 7, on }) => {
        const off = (degrees / 180) * Math.PI - facing;
        return on > 0 && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < arc / 2;
      })
      .map(({ color }) => {
        if (color === 0xff3b2a) return 'red';
        return color === 0x2fff7c ? 'green' : 'white';
      });
  };

  it('are red to port, green to starboard and white astern under sail', () => {
    const sailing = { rig: rig() };
    expect(seen(sailing, -60)).toEqual(['red']);
    expect(seen(sailing, 60)).toEqual(['green']);
    expect(seen(sailing, 0)).toEqual(['red', 'green']);
    expect(seen(sailing, 180)).toEqual(['white']);
    expect(seen(sailing, 125)).toEqual(['white']);
  });

  it('have a white one on the mast as well under engine', () => {
    const motoring = { rig: rig({ hoist: 0 }) };
    expect(seen(motoring, -60)).toEqual(['red', 'white']);
    expect(seen(motoring, 180)).toEqual(['white']);
  });

  it('are a single white one all round when it is moored', () => {
    for (const degrees of [-120, 0, 60, 180]) {
      expect(seen({ moored: true, rig: rig({ hoist: 0 }) }, degrees)).toEqual(['white']);
    }
  });
});
