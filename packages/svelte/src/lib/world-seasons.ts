/** The year: what grows, what turns gold and what is bare, and how far down the snow comes. */

import type { WorldHoliday } from './types.js';
import { FAIR, type Weather } from './world-weather.js';

const DAY = 86_400_000;

/** What the land looks like on a day. All of it from 0 to 1. */
export interface Season {
  /** How green the grass is. Without that it is straw. */
  green: number;
  /** The bright green of something that has just come up. */
  young: number;
  /** How far the aspens have turned. */
  gold: number;
  /** How much leaf they carry, from bare twigs to a full crown. */
  leaf: number;
  /** How many leaves are on their way down. */
  falling: number;
  /** Wildflowers. */
  bloom: number;
  /** From where up the mountains are white, next to how high they get. */
  snowLine: number;
}

/**
 * The year in the mountains of Colorado, by the day of the year. Snow down by the water is not in
 * here: that comes from the weather, or it would lie there on days when there is none.
 */
const YEAR: Array<Season & { day: number }> = [
  { day: 20, green: 0, young: 0, gold: 0, leaf: 0, falling: 0, bloom: 0, snowLine: 0.1 },
  { day: 85, green: 0.12, young: 0.1, gold: 0, leaf: 0, falling: 0, bloom: 0, snowLine: 0.12 },
  { day: 115, green: 0.6, young: 0.8, gold: 0, leaf: 0.2, falling: 0, bloom: 0.1, snowLine: 0.19 },
  { day: 142, green: 1, young: 1, gold: 0, leaf: 1, falling: 0, bloom: 0.55, snowLine: 0.27 },
  { day: 180, green: 1, young: 0.3, gold: 0, leaf: 1, falling: 0, bloom: 1, snowLine: 0.42 },
  { day: 225, green: 0.75, young: 0, gold: 0, leaf: 1, falling: 0, bloom: 0.5, snowLine: 0.6 },
  { day: 252, green: 0.55, young: 0, gold: 0.1, leaf: 1, falling: 0, bloom: 0.1, snowLine: 0.55 },
  { day: 270, green: 0.4, young: 0, gold: 0.95, leaf: 1, falling: 0.4, bloom: 0, snowLine: 0.4 },
  { day: 284, green: 0.3, young: 0, gold: 1, leaf: 0.8, falling: 1, bloom: 0, snowLine: 0.32 },
  { day: 303, green: 0.15, young: 0, gold: 1, leaf: 0.2, falling: 0.5, bloom: 0, snowLine: 0.22 },
  { day: 318, green: 0.05, young: 0, gold: 1, leaf: 0, falling: 0, bloom: 0, snowLine: 0.15 },
];

/** Something between two seasons. */
export const mixSeasons = (from: Season, to: Season, share: number): Season => {
  const between = (key: keyof Season) => from[key] + (to[key] - from[key]) * share;
  return {
    green: between('green'),
    young: between('young'),
    gold: between('gold'),
    leaf: between('leaf'),
    falling: between('falling'),
    bloom: between('bloom'),
    snowLine: between('snowLine'),
  };
};

/** The season at a moment. South of the equator it is half a year on. */
export function seasonAt(time: number, latitude = 40): Season {
  const start = Date.UTC(new Date(time).getUTCFullYear(), 0, 1);
  const day = ((time - start) / DAY + (latitude < 0 ? 182.6 : 0)) % 365.25;
  const next = YEAR.findIndex((each) => each.day > day);
  const to = YEAR[Math.max(0, next)];
  const from = YEAR.at((next < 0 ? 0 : next) - 1)!;
  const length = (to.day - from.day + 365.25) % 365.25;
  return mixSeasons(from, to, ((day - from.day + 365.25) % 365.25) / length);
}

/** What people call the time of year, as the weather goes there. */
export function seasonName(time: number, latitude = 40): string {
  const month = (new Date(time).getUTCMonth() + (latitude < 0 ? 6 : 0)) % 12;
  return ['Winter', 'Spring', 'Summer', 'Autumn'][Math.floor(((month + 1) % 12) / 3)];
}

// ---------- Holidays ----------

/** A date without a time, months counted from 1. */
export interface CalendarDay {
  year: number;
  month: number;
  day: number;
}
const at = ({ year, month, day }: CalendarDay) => Date.UTC(year, month - 1, day);

/** The date at a place. */
export function dayAt(time: number, timeZone = 'UTC'): CalendarDay {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(time);
  const read = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  return { year: read('year'), month: read('month'), day: read('day') };
}

/**
 * How much later it is on another date at the same time of day. `date` is any time on that date
 * in UTC, as in `YearStop`.
 */
export const laterOn = (date: number, now: number, timeZone?: string): number =>
  at(dayAt(date)) - at(dayAt(now, timeZone));

/** Easter Sunday, by the anonymous Gregorian algorithm. */
export function easterOf(year: number): number {
  const golden = year % 19;
  const century = Math.floor(year / 100);
  const rest = year % 100;
  const moon =
    (19 * golden +
      century -
      Math.floor(century / 4) -
      Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3) +
      15) %
    30;
  const week = (32 + 2 * (century % 4) + 2 * Math.floor(rest / 4) - moon - (rest % 4)) % 7;
  const late = Math.floor((golden + 11 * moon + 22 * week) / 451);
  const sum = moon + week - 7 * late + 114;
  return Date.UTC(year, Math.floor(sum / 31) - 1, (sum % 31) + 1);
}

/** The first Sunday of Advent: the fourth before Christmas. */
const adventOf = (year: number) => {
  const eve = Date.UTC(year, 11, 24);
  return eve - new Date(eve).getUTCDay() * DAY - 21 * DAY;
};
/** The fourth Thursday of November. */
const thanksgivingOf = (year: number) => {
  const first = new Date(Date.UTC(year, 10, 1)).getUTCDay();
  return Date.UTC(year, 10, 1 + ((11 - first) % 7) + 21);
};

/** When each is kept, first and last day, in a year. The first that fits a day is what it is. */
const KEPT: Array<[WorldHoliday, (year: number) => [from: number, to: number]]> = [
  ['new-year', (year) => [Date.UTC(year, 11, 31), Date.UTC(year + 1, 0, 1)]],
  ['christmas', (year) => [adventOf(year), Date.UTC(year + 1, 0, 6)]],
  ['easter', (year) => [easterOf(year), easterOf(year) + 7 * DAY]],
  ['independence', (year) => [Date.UTC(year, 6, 1), Date.UTC(year, 6, 5)]],
  ['harvest', (year) => [Date.UTC(year, 9, 1), thanksgivingOf(year)]],
];
export const HOLIDAY_NAMES: Record<WorldHoliday, string> = {
  'new-year': 'New Year',
  christmas: 'Christmas',
  easter: 'Easter',
  independence: 'Independence Day',
  harvest: 'Harvest',
};

/** The holiday on a day, out of those that are kept here. */
export function holidayOn(day: CalendarDay, kept: readonly WorldHoliday[]): WorldHoliday | null {
  const time = at(day);
  const found = KEPT.find(
    ([name, when]) =>
      kept.includes(name) &&
      [day.year - 1, day.year].some((year) => {
        const [from, to] = when(year);
        return time >= from && time <= to;
      })
  );
  return found?.[0] ?? null;
}

/** Nights with fireworks: the Fourth of July, and New Year's Eve until the small hours. */
export const hasFireworks = (holiday: WorldHoliday | null, { month, day }: CalendarDay) =>
  (holiday === 'independence' && month === 7 && day === 4) || holiday === 'new-year';

// ---------- Trying out another time of year ----------

export interface YearStop {
  name: string;
  /** Noon of a day in it. */
  time: number;
}

/** The seasons at their best and the holidays that are kept, in the order they come from now on. */
export function yearAhead(now: number, kept: readonly WorldHoliday[], latitude = 40): YearStop[] {
  const NOON = DAY / 2;
  const year = new Date(now).getUTCFullYear();
  const inYear = (each: number): YearStop[] => [
    ...[
      Date.UTC(each, 1, 1),
      Date.UTC(each, 4, 25),
      Date.UTC(each, 6, 20),
      Date.UTC(each, 8, 30),
    ].map((time) => ({ name: seasonName(time, latitude), time })),
    ...KEPT.filter(([name]) => kept.includes(name)).map(([name, when]) => {
      const [from, to] = when(each);
      const best: Partial<Record<WorldHoliday, number>> = {
        christmas: Date.UTC(each, 11, 24),
        independence: Date.UTC(each, 6, 4),
        harvest: Date.UTC(each, 9, 25),
      };
      return { name: HOLIDAY_NAMES[name], time: Math.min(to, best[name] ?? from) };
    }),
  ];
  return [...inYear(year), ...inYear(year + 1)]
    .map(({ name, time }) => ({ name, time: time + NOON }))
    .filter(({ time }) => time > now + DAY && time <= now + 366 * DAY)
    .sort((one, other) => one.time - other.time);
}

/** Fair weather for a day that someone tries out, with the snow that belongs to it. */
export function usualWeather(time: number, latitude = 40): Weather {
  const { green, leaf } = seasonAt(time, latitude);
  return { ...FAIR, snowCover: leaf === 0 && green < 0.12 ? 0.55 : 0 };
}

// ---------- Colours ----------

interface Tone {
  r: number;
  g: number;
  b: number;
}
/** Red, green and blue as amounts of light, for `#b7a06d` and such. */
const tone = (hex: number): Tone => {
  const [r, g, b] = [16, 8, 0].map((shift) => (((hex >> shift) & 255) / 255) ** 2.2);
  return { r, g, b };
};
const STRAW = tone(0xb29a66);
const SHOOTS = tone(0x7f9a45);
const TURNED = tone(0xc08b2c);
const LEAF = tone(0x7d934c);
const LEAF_YOUNG = tone(0x9db455);
const LEAF_GOLD = tone(0xdfa226);

function towards<T extends Tone>(color: T, to: Tone, share: number): T {
  color.r += (to.r - color.r) * share;
  color.g += (to.g - color.g) * share;
  color.b += (to.b - color.b) * share;
  return color;
}
/** How much of a colour is grass: none of sand, stone, snow or the ground of the moon. */
export const grassy = ({ r, g, b }: Tone) =>
  Math.min(1, Math.max(0, (g - b) / Math.max(g, 0.001) - 0.3) / 0.3) * (g > r * 0.8 ? 1 : 0.4);

/** Takes grass through the year. In high summer it is as it was given. */
export function tintGrass<T extends Tone>(color: T, { green, young }: Season): T {
  const much = grassy(color);
  towards(color, STRAW, (1 - green) * 0.62 * much);
  return towards(color, SHOOTS, young * green * 0.45 * much);
}
/** Woods from afar: most of them are pines, with aspens in between. */
export const tintWoods = <T extends Tone>(color: T, { young, gold, leaf }: Season): T =>
  towards(towards(color, SHOOTS, young * leaf * 0.12), TURNED, gold * leaf * 0.34);
/** Snow that lies all year, which gets grey and thin by the end of summer. */
export const tintSnow = <T extends Tone>(color: T, rock: Tone, { snowLine }: Season): T =>
  towards(color, rock, Math.max(0, snowLine - 0.3) * 1.7);
export const tintLeaves = <T extends Tone>(color: T, { young, gold }: Season): T => {
  Object.assign(color, LEAF);
  return towards(towards(color, LEAF_YOUNG, young), LEAF_GOLD, gold);
};
