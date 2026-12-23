import { describe, expect, it } from 'vitest';
import type { Rig } from '../src/lib/world-pilot.js';
import { jibEdges, mainEdges, MASTHEAD } from '../src/lib/world-sailboat.js';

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
