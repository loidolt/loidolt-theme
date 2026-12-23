/**
 * Where the sun and the moon really are, seen from a place on Earth. Good to about a degree, by the
 * low-precision formulas of the Astronomical Almanac. North is -z in the world and east is +x.
 */
interface Direction {
  x: number;
  y: number;
  z: number;
}

const { sin, cos, asin, atan2 } = Math;
const radians = (degrees: number) => ((degrees % 360) * Math.PI) / 180;
const TILT = radians(23.4397);

/** From a place among the stars to a direction over the horizon. Below it, `y` is negative. */
function overHorizon(along: number, off: number, days: number, latitude: number, east: number) {
  const right = atan2(sin(along) * cos(TILT) - Math.tan(off) * sin(TILT), cos(along));
  const up = asin(sin(off) * cos(TILT) + cos(off) * sin(TILT) * sin(along));
  const turned = radians(280.46062 + 360.98564737 * days) + east - right;
  return {
    x: -cos(up) * sin(turned),
    y: sin(latitude) * sin(up) + cos(latitude) * cos(up) * cos(turned),
    z: -(cos(latitude) * sin(up) - sin(latitude) * cos(up) * cos(turned)),
  };
}

export interface Heavens {
  sun: Direction;
  moon: Direction;
  /** How much of the moon is lit, 0 for a new moon to 1 for a full one. */
  moonLit: number;
}

export function heavensAt(time: number, latitude: number, longitude: number): Heavens {
  const days = (time - Date.UTC(2000, 0, 1, 12)) / 86_400_000;
  const [north, east] = [radians(latitude), radians(longitude)];

  const yearly = radians(357.528 + 0.9856003 * days);
  const sunAlong = radians(
    280.46 + 0.9856474 * days + 1.915 * sin(yearly) + 0.02 * sin(2 * yearly)
  );

  const monthly = radians(134.963 + 13.064993 * days);
  const moonAlong = radians(218.316 + 13.176396 * days + 6.289 * sin(monthly));
  const moonOff = radians(5.128 * sin(radians(93.272 + 13.22935 * days)));

  return {
    sun: overHorizon(sunAlong, 0, days, north, east),
    moon: overHorizon(moonAlong, moonOff, days, north, east),
    moonLit: (1 - cos(moonOff) * cos(moonAlong - sunAlong)) / 2,
  };
}
