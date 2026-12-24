import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdventureBook from '../src/lib/components/AdventureBook.svelte';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const chapters = [
  {
    title: 'Islands',
    stamps: [
      { id: 'ann', name: 'Ann', hint: 'Visit Ann', seed: 'ann', earned: '2026-12-24T12:00:00Z' },
      { id: 'home', name: 'Home', hint: 'Visit home', seed: 'home' },
    ],
  },
];
const props = { id: 'book', title: 'Adventure book', chapters };
/** jsdom has no popovers, so this is what the browser would say. */
async function toggle(container: HTMLElement, newState: 'open' | 'closed') {
  const book = container.querySelector('#book')!;
  for (const type of ['beforetoggle', 'toggle']) {
    await fireEvent(book, Object.assign(new Event(type), { newState }));
  }
}

describe('AdventureBook', () => {
  it('has the date of a stamp, or how to get it', async () => {
    const { container } = render(AdventureBook, props);
    expect(screen.queryByText('Visit home')).toBeNull();
    await toggle(container, 'open');
    expect(screen.getByRole('heading', { name: 'Adventure book', hidden: true })).toHaveFocus();
    expect(screen.getByText('1 of 2 stamps')).toBeInTheDocument();
    expect(screen.getByText('Visit home')).toBeInTheDocument();
    expect(screen.queryByText('Visit Ann')).toBeNull();
    expect(container.querySelector('time')).toHaveAttribute('datetime', '2026-12-24T12:00:00Z');
  });

  it('tells of a new stamp for a while, without taking the focus', async () => {
    vi.useFakeTimers();
    const onnewsend = vi.fn();
    render(AdventureBook, { ...props, news: ['ann'], onnewsend });
    expect(screen.getByRole('status')).toHaveTextContent('New stamp: Ann');
    expect(document.body).toHaveFocus();
    const notice = screen.getByRole('group', { name: 'New in the book' });
    // Not while someone is about to press it.
    await fireEvent.pointerEnter(notice);
    vi.advanceTimersByTime(60_000);
    expect(onnewsend).not.toHaveBeenCalled();
    await fireEvent.pointerLeave(notice);
    vi.advanceTimersByTime(8000);
    expect(onnewsend).toHaveBeenCalledOnce();
  });

  it('stamps the page right away for whoever has it open', async () => {
    const onnewsend = vi.fn();
    const { container, rerender } = render(AdventureBook, { ...props, onnewsend });
    await toggle(container, 'open');
    await rerender({ news: ['ann'] });
    expect(screen.queryByRole('group', { name: 'New in the book' })).toBeNull();
    expect(container.querySelector('[data-fresh]')).toHaveTextContent('Ann');
    expect(onnewsend).toHaveBeenCalled();
  });

  it('asks before it takes the stamps out', async () => {
    const onclear = vi.fn();
    const { container } = render(AdventureBook, { ...props, onclear });
    await toggle(container, 'open');
    const press = (name: string) =>
      fireEvent.click(screen.getByRole('button', { name, hidden: true }));
    await press('Start over');
    await press('Keep them');
    expect(onclear).not.toHaveBeenCalled();
    await press('Start over');
    await press('Take them out');
    expect(onclear).toHaveBeenCalledOnce();
  });
});
