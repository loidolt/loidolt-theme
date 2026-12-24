import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import GameMenu from '../src/lib/components/GameMenu.svelte';
import IslandWorld from '../src/lib/components/IslandWorld.svelte';
import type { WorldIsland } from '../src/lib/types.js';

const islands: WorldIsland[] = [
  { id: 'home', name: 'Home', places: [] },
  {
    id: 'ann',
    name: 'Ann',
    tint: 'purple',
    places: [
      { id: 'shop', label: 'Workshop', href: '/ann/shop', kind: 'workshop' },
      { id: 'post', label: 'Contact', href: '/ann/contact', kind: 'post' },
    ],
  },
];
const page = (html: string) => createRawSnippet(() => ({ render: () => `<div>${html}</div>` }));
const props = {
  islands,
  title: 'Family',
  visiting: 'ann/post' as string | null,
  hrefFor: (path: string | null) => (path ? `#${path}` : '#'),
};

describe('a page inside IslandWorld', () => {
  it('has tabs for the places on the island, and its color', () => {
    const { container } = render(IslandWorld, { ...props, reading: page('<h1>Write</h1>') });
    const tabs = screen.getByRole('navigation', { name: 'On Ann' });
    expect(within(tabs).getByRole('link', { name: 'Contact' })).toHaveAttribute('aria-current');
    expect(within(tabs).getByRole('link', { name: 'Workshop' })).toHaveAttribute(
      'href',
      '/ann/shop'
    );
    expect(container.querySelector('.ldt-world__page')).toHaveAttribute('data-accent', 'purple');
  });

  it('moves the focus to its heading, and back when it closes', async () => {
    const { rerender } = render(IslandWorld, props);
    await rerender({ ...props, reading: page('<h1>Write</h1>'), readingKey: '/contact' });
    await vi.waitFor(() => expect(screen.getByRole('heading', { name: 'Write' })).toHaveFocus());
    await rerender({ ...props, reading: undefined, readingKey: '' });
    await vi.waitFor(() => expect(screen.getByRole('heading', { name: 'Contact' })).toHaveFocus());
  });

  it('closes with Escape, but not while someone is writing', async () => {
    window.location.hash = '';
    render(IslandWorld, { ...props, reading: page('<h1>Write</h1><input aria-label="Name" />') });
    await fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(window.location.hash).toBe('');
    await fireEvent.keyDown(document.body, { key: 'Escape' });
    await vi.waitFor(() => expect(window.location.hash).toBe('#ann/post'));
  });
});

describe('GameMenu', () => {
  const groups = [
    { label: 'Islands', items: [{ label: 'Ann', href: '#ann', current: true }] },
    { label: 'Account', items: [{ label: 'Sign in', href: '/sign-in' }] },
  ];

  it('opens without scripts', () => {
    const { container } = render(GameMenu, { id: 'menu', title: 'Menu', groups });
    expect(container.querySelector('#menu')).toHaveAttribute('popover', 'auto');
    expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('popovertarget', 'menu');
  });

  it('leaves the button to the islands', () => {
    render(GameMenu, { id: 'menu', title: 'Menu', groups, trigger: false });
    render(IslandWorld, { ...props, menuId: 'menu' });
    expect(screen.getAllByRole('button', { name: 'Menu' })).toHaveLength(1);
  });

  it('marks where someone is, and closes when they go somewhere', async () => {
    const { container } = render(GameMenu, { id: 'menu', title: 'Menu', groups });
    const hidePopover = vi.fn();
    Object.assign(container.querySelector('#menu')!, { hidePopover });
    const link = container.querySelector('a[href="#ann"]')!;
    expect(link).toHaveAttribute('aria-current', 'page');
    await fireEvent.click(link);
    expect(hidePopover).toHaveBeenCalled();
  });
});
