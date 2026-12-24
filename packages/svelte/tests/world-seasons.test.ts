import { describe, expect, it } from 'vitest';
import type { WorldHoliday, WorldIsland } from '../src/lib/types.js';
import { fitLines, newsOf } from '../src/lib/world-news.js';
import {
  dayAt,
  easterOf,
  hasFireworks,
  holidayOn,
  laterOn,
  seasonAt,
  seasonName,
  usualWeather,
  yearAhead,
} from '../src/lib/world-seasons.js';

const ALL: WorldHoliday[] = ['christmas', 'new-year', 'easter', 'independence', 'harvest'];
const on = (date: string, kept = ALL) => {
  const [year, month, day] = date.split('-').map(Number);
  return holidayOn({ year, month, day }, kept);
};

describe('seasons', () => {
  it('has bare aspens in winter, green ones in summer and golden ones in autumn', () => {
    expect(seasonAt(Date.UTC(2026, 0, 20)).leaf).toBe(0);
    const summer = seasonAt(Date.UTC(2026, 6, 10));
    expect(summer.leaf).toBe(1);
    expect(summer.gold).toBe(0);
    expect(seasonAt(Date.UTC(2026, 8, 30)).gold).toBeGreaterThan(0.8);
  });

  it('goes over from one day to the next without a jump, also at New Year', () => {
    for (let day = 0; day < 366; day += 1) {
      const [one, next] = [day, day + 1].map((each) => seasonAt(Date.UTC(2026, 6, 1 + each)));
      for (const key of Object.keys(one) as Array<keyof typeof one>) {
        expect(Math.abs(one[key] - next[key])).toBeLessThan(0.12);
      }
    }
  });

  it('is the other way round in the south', () => {
    expect(seasonName(Date.UTC(2026, 6, 10), 40)).toBe('Summer');
    expect(seasonName(Date.UTC(2026, 6, 10), -35)).toBe('Winter');
    expect(seasonAt(Date.UTC(2026, 6, 10), -35).leaf).toBe(0);
  });

  it('only expects snow on the ground in winter', () => {
    expect(usualWeather(Date.UTC(2026, 1, 1)).snowCover).toBeGreaterThan(0);
    expect(usualWeather(Date.UTC(2026, 6, 20)).snowCover).toBe(0);
  });
});

describe('holidays', () => {
  it('knows the ones that move', () => {
    for (const [year, month, day] of [
      [2024, 3, 31],
      [2025, 4, 20],
      [2026, 4, 5],
      [2027, 3, 28],
      [2038, 4, 25],
    ]) {
      expect(easterOf(year)).toBe(Date.UTC(year, month - 1, day));
    }
    // Advent began on 29 November in 2026, and on 3 December in 2023.
    expect(on('2026-11-28')).toBeNull();
    expect(on('2026-11-29')).toBe('christmas');
    expect(on('2023-12-02')).toBeNull();
    expect(on('2023-12-03')).toBe('christmas');
    // Thanksgiving was on 26 November in 2026.
    expect(on('2026-11-26')).toBe('harvest');
    expect(on('2026-11-27')).toBeNull();
  });

  it('keeps Christmas until Epiphany, with New Year in the middle', () => {
    expect(on('2026-12-30')).toBe('christmas');
    expect(on('2026-12-31')).toBe('new-year');
    expect(on('2027-01-01')).toBe('new-year');
    expect(on('2027-01-06')).toBe('christmas');
    expect(on('2027-01-07')).toBeNull();
  });

  it('leaves out those that are not kept', () => {
    expect(on('2026-12-31', ['christmas'])).toBe('christmas');
    expect(on('2026-07-04', ['christmas'])).toBeNull();
  });

  it('has fireworks on the Fourth of July itself and at New Year', () => {
    const july = (day: number) => hasFireworks('independence', { year: 2026, month: 7, day });
    expect([3, 4, 5].map(july)).toEqual([false, true, false]);
    expect(hasFireworks('new-year', { year: 2026, month: 12, day: 31 })).toBe(true);
    expect(hasFireworks('christmas', { year: 2026, month: 12, day: 25 })).toBe(false);
  });

  it('goes by the date at the place', () => {
    // Six in the evening of the 24th in Denver.
    expect(dayAt(Date.UTC(2026, 11, 25, 1), 'America/Denver')).toEqual({
      year: 2026,
      month: 12,
      day: 24,
    });
  });
});

describe('trying out the year', () => {
  const now = Date.UTC(2026, 11, 24, 2, 40);

  it('goes through all seasons and holidays, in order, within a year', () => {
    const stops = yearAhead(now, ALL);
    expect(stops.map(({ name }) => name)).toEqual([
      'New Year',
      'Winter',
      'Easter',
      'Spring',
      'Independence Day',
      'Summer',
      'Autumn',
      'Harvest',
      'Christmas',
    ]);
    expect(yearAhead(now, []).map(({ name }) => name)).toEqual([
      'Winter',
      'Spring',
      'Summer',
      'Autumn',
    ]);
  });

  it('comes to the right date whatever time of day it is there', () => {
    for (let hour = 0; hour < 24; hour += 1) {
      const start = now + hour * 3_600_000;
      for (const { time } of yearAhead(start, ALL)) {
        const there = dayAt(start + laterOn(time, start, 'America/Denver'), 'America/Denver');
        // The clocks change in between, so the first and last hour can be off.
        const local = (hour + 24 + 2 - 7) % 24;
        if (local > 0 && local < 23) expect(there).toEqual(dayAt(time));
      }
    }
  });
});

describe('what is new', () => {
  const island = (more: Partial<WorldIsland>): WorldIsland => ({
    id: 'ann',
    name: 'Ann',
    places: [],
    ...more,
  });
  const lamp = { id: 'lamp', label: 'Lamp', href: '/lamp' };
  const shop = {
    id: 'shop',
    label: 'Shop',
    href: '/shop',
    kind: 'sawmill' as const,
    items: [lamp],
  };

  it('names the things, and the building only when they are not on show', () => {
    expect(newsOf(island({ places: [shop] }))).toEqual([]);
    expect(
      newsOf(island({ places: [{ ...shop, isNew: true, items: [{ ...lamp, isNew: true }] }] }))
    ).toEqual([{ name: 'Lamp', path: 'ann/shop/lamp' }]);
    expect(newsOf(island({ places: [{ ...shop, isNew: true }] }))).toEqual([
      { name: 'Shop', path: 'ann/shop' },
    ]);
  });

  it('is the whole island when that is new', () => {
    expect(newsOf(island({ isNew: true, places: [{ ...shop, isNew: true }] }))).toEqual([
      { name: 'Ann', path: 'ann' },
    ]);
  });

  it('fits names on the sign', () => {
    const measure = (text: string) => text.length;
    expect(fitLines('Reading lamp', 20, 2, measure)).toEqual(['Reading lamp']);
    expect(fitLines('A lamp to read by at night', 10, 2, measure)).toEqual([
      'A lamp to',
      'read by a…',
    ]);
  });
});
