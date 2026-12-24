import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import IslandWorldTips from '../src/lib/internal/IslandWorldTips.svelte';

const MET = 'loidolt-world-met';
let world: HTMLElement;

beforeEach(() => {
  localStorage.clear();
  world = document.createElement('div');
  world.innerHTML = `<div class="ldt-world__canvas"></div><button data-does="look"></button>`;
  document.body.append(world);
});
afterEach(() => {
  cleanup();
  world.remove();
});

type At = 'home' | 'page' | 'out';
const show = (at: At = 'home') =>
  render(IslandWorldTips, { world, at, keys: false } as {
    world: HTMLElement;
    at: At;
    keys: boolean;
  });
const canvas = () => world.querySelector('.ldt-world__canvas')!;
const button = () => screen.getByRole('button', { name: /tips/ });
const isOpen = () => button().getAttribute('aria-expanded') === 'true';
const done = () => [...document.querySelectorAll('li')].map((each) => 'done' in each.dataset);

describe('IslandWorldTips', () => {
  it('shows on a first visit, and not again once someone went somewhere', async () => {
    const { rerender, unmount } = show();
    expect(isOpen()).toBe(true);
    await rerender({ at: 'out' });
    expect(localStorage.getItem(MET)).toBe('yes');
    await rerender({ at: 'home' });
    expect(isOpen()).toBe(false);
    unmount();
    show();
    expect(isOpen()).toBe(false);
  });

  it('is still ahead for someone who came straight to an island or read a page', async () => {
    const { rerender } = show('out');
    await rerender({ at: 'home' });
    expect(isOpen()).toBe(true);
    await rerender({ at: 'page' });
    await rerender({ at: 'out' });
    await rerender({ at: 'home' });
    expect(isOpen()).toBe(true);
    expect(localStorage.getItem(MET)).toBeNull();
  });

  it('ticks off a drag and a scroll closer, but no small move or scroll away', async () => {
    show();
    const at = (clientX: number) => ({ pointerId: 1, clientX, clientY: 0 });
    await fireEvent(canvas(), new PointerEvent('pointerdown', { ...at(0), bubbles: true }));
    await fireEvent(canvas(), new PointerEvent('pointermove', { ...at(10), bubbles: true }));
    await fireEvent.wheel(canvas(), { deltaY: 50 });
    expect(done()).toEqual([false, false, false]);
    await fireEvent(canvas(), new PointerEvent('pointermove', { ...at(60), bubbles: true }));
    expect(done()).toEqual([true, false, false]);
    await fireEvent.wheel(canvas(), { deltaY: -50 });
    expect(done()).toEqual([true, true, false]);
  });

  it('ticks off what the buttons do', async () => {
    show();
    await fireEvent.click(world.querySelector('button')!);
    expect(done()).toEqual([true, false, false]);
  });

  it('folds away for good when someone hides it, and opens again when asked', async () => {
    show();
    await fireEvent.click(button());
    expect(isOpen()).toBe(false);
    expect(localStorage.getItem(MET)).toBe('yes');
    await fireEvent.click(button());
    expect(isOpen()).toBe(true);
  });
});
