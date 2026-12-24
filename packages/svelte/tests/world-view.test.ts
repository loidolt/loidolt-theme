import { describe, expect, it } from 'vitest';
import {
  edgeOf,
  inOrder,
  openingView,
  panBy,
  parentOf,
  stackNames,
  whereIs,
  type Box,
  type Region,
} from '../src/lib/world-view.js';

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
  const isles = [
    { x: 4, z: -6, radius: 10 },
    ...[0, 1, 2, 3, 4, 5, 6].map((index) => ({
      x: Math.cos(index * 0.9) * 160,
      z: Math.sin(index * 0.9) * 160,
      radius: 15,
    })),
  ];
  /** How far to the side of the picture something is, from -1 to 1. */
  const across = (isle: (typeof isles)[number], wide: number, turn: number) => {
    const view = openingView(isles, { wide, distance: 60, turn });
    const level = view.distance * Math.sin(view.phi);
    const [sin, cos] = [Math.sin(view.theta), Math.cos(view.theta)];
    const [x, z] = [isle.x - view.x - sin * level, isle.z - view.z - cos * level];
    const ahead = -(x * sin + z * cos);
    return ahead > 0 ? (x * cos - z * sin) / (ahead * wide) : Infinity;
  };

  it.each([0.17, 0.41, 0.7])('has home in the middle, and each other island beside it', (wide) => {
    isles.slice(1).forEach((isle, index) => {
      const [left, right] = [(index + 0.25) / 7, (index + 0.75) / 7];
      expect(across(isles[0], wide, left)).toBeCloseTo(0);
      expect(across(isle, wide, left)).toBeCloseTo(-0.5);
      expect(across(isle, wide, right)).toBeCloseTo(0.5);
    });
  });
  it('looks at home alone from any side', () => {
    const view = openingView([isles[0]], { wide: 0.4, distance: 60, turn: 0.5 });
    expect(view).toMatchObject({ x: 4, z: -6, distance: 60, theta: Math.PI });
  });
});

describe('names at the edge', () => {
  const named = (name: string, bearing: number) => ({ name, bearing, width: 80, height: 28 });
  const names = ['a', 'b', 'c', 'd'].map((name, index) => named(name, 1 + index * 0.4));
  const area = { width: 800, top: 40, bottom: 600, taken: [] };

  it('stay at their edge when straight behind', () => {
    expect(edgeOf(-3.1, 'right')).toBe('right');
    expect(edgeOf(-2, 'right')).toBe('left');
    expect(edgeOf(-3.1)).toBe('left');
  });
  it('keep their order until one is clearly farther round', () => {
    const order = (list: ReturnType<typeof named>[]) =>
      inOrder(list, ['a', 'b']).map(({ name }) => name);
    expect(order([named('a', 1.05), named('b', 1)])).toEqual(['a', 'b']);
    expect(order([named('a', 1.3), named('b', 1)])).toEqual(['b', 'a']);
    expect(order([named('a', 1), named('b', 2), named('c', 1.5)])).toEqual(['a', 'c', 'b']);
  });
  it('stand on what is at the bottom, without touching each other', () => {
    const taken: Box[] = [[700, 400, 800, 600]];
    const spots = [...stackNames(names, 'right', { ...area, taken }).values()];
    expect(spots).toHaveLength(4);
    expect(Math.max(...spots.map(({ top }) => top + 28))).toBe(392);
    const tops = spots.map(({ top }) => top).sort((a, b) => a - b);
    tops.slice(1).forEach((top, index) => expect(top - tops[index]).toBeGreaterThanOrEqual(34));
  });
  it('go on in a second column, and leave out what has no room at all', () => {
    const spots = stackNames(names, 'left', { ...area, bottom: 90 });
    expect([...spots.values()].map(({ left }) => left)).toEqual([8, 94]);
  });
});
