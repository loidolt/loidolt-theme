import { describe, expect, it } from 'vitest';
import { openingView, panBy, parentOf, whereIs, type Region } from '../src/lib/world-view.js';

const region = (
  path: string,
  x: number,
  distance: number,
  radius: number,
  open = true
): Region => ({
  path,
  view: { x, y: 0, z: 0, theta: 0, phi: 1, distance },
  radius,
  open,
});
const regions = [
  region('ann', 0, 60, 15),
  region('ann/shop', 5, 10, 3),
  region('ann/shop/lamp', 5, 3, 0.5, false),
  region('bo', 100, 60, 15),
];
const at = (x: number, distance: number, from: string | null) =>
  whereIs({ x, z: 0, distance }, from, regions);

describe('parentOf', () => {
  it('leads outwards, up to the whole world', () => {
    expect(parentOf('ann/shop/lamp')).toBe('ann/shop');
    expect(parentOf('ann')).toBeNull();
    expect(parentOf(null)).toBeNull();
  });
});

describe('whereIs', () => {
  it('enters what someone comes close to, one step at a time', () => {
    expect(at(4, 100, null)).toBeNull();
    expect(at(4, 55, null)).toBe('ann');
    expect(at(4, 9, 'ann')).toBe('ann/shop');
  });

  it('leaves what someone goes away from, however deep they were', () => {
    expect(at(5, 20, 'ann/shop')).toBe('ann');
    expect(at(50, 9, 'ann/shop/lamp')).toBeNull();
    expect(at(0, 100, 'ann')).toBeNull();
  });

  it('goes from one island to the next', () => {
    expect(at(98, 55, 'ann')).toBe('bo');
  });

  it('has room between coming in and going out, so that it never flickers', () => {
    expect(at(0, 80, null)).toBeNull();
    expect(at(0, 80, 'ann')).toBe('ann');
  });

  it('never picks a single thing by itself', () => {
    expect(at(5, 2, 'ann/shop')).toBe('ann/shop');
  });

  it('comes out of something that is no longer there', () => {
    expect(at(0, 55, 'gone/shop')).toBe('ann');
  });
});

describe('panBy', () => {
  const view = regions[0].view;
  it('moves the world along with the pointer', () => {
    const right = panBy(view, 10, 0, 0.1);
    expect(right.x).toBeCloseTo(-1);
    expect(right.z).toBeCloseTo(0);
    expect(panBy(view, 0, 10, 0.1).z).toBeLessThan(0);
  });

  it('follows the way the camera faces', () => {
    const turned = panBy({ ...view, theta: Math.PI / 2 }, 10, 0, 0.1);
    expect(turned.x).toBeCloseTo(0);
    expect(turned.z).toBeCloseTo(1);
  });
});

describe('openingView', () => {
  const lake = { x: 0, z: 0, radius: 240 };
  const isles = [
    { x: 0, z: 0, radius: 10 },
    ...[0, 1, 2, 3, 4, 5, 6].map((index) => ({
      x: Math.cos(index * 0.9) * 160,
      z: Math.sin(index * 0.9) * 160,
      radius: 15,
    })),
  ];
  const seenFrom = (wide: number) => {
    const view = openingView(isles, wide, lake);
    const away = view.distance * Math.sin(view.phi);
    const eye = {
      x: view.x + Math.sin(view.theta) * away,
      z: view.z + Math.cos(view.theta) * away,
    };
    const sizes = isles.map(({ x, z, radius }) => {
      const ahead = -((x - eye.x) * Math.sin(view.theta) + (z - eye.z) * Math.cos(view.theta));
      const across = (x - eye.x) * Math.cos(view.theta) - (z - eye.z) * Math.sin(view.theta);
      return ahead > 0 && Math.abs(across) + radius < ahead * wide ? radius / ahead : 0;
    });
    return { eye, sizes };
  };

  it('stands on the lake, with home and two others close enough to see what is on them', () => {
    const { eye, sizes } = seenFrom(0.41);
    expect(Math.hypot(eye.x, eye.z)).toBeLessThan(lake.radius);
    expect(sizes[0]).toBeGreaterThan(0.05);
    expect(sizes.filter((size) => size > 0.05).length).toBeGreaterThanOrEqual(3);
  });
  it('still has home in a tall picture', () => {
    expect(seenFrom(0.17).sizes[0]).toBeGreaterThan(0.05);
  });
});
