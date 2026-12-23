import { formatArea, formatDistance, type MeasureFormat } from './format.js';
import { EARTH_RADIUS, pathLength } from './route.js';
import type { Geometry, LngLat } from './types.js';

/** The kinds of shape `MapDraw` draws. */
export type DrawMode = 'point' | 'line' | 'polygon';

/** The fewest points that make each kind of shape. */
export const minimumPoints: Record<DrawMode, number> = { point: 1, line: 2, polygon: 3 };

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** The area inside a ring in square metres, on a sphere. The ring may be open or closed. */
export function ringArea(ring: LngLat[]): number {
  let total = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const [lngA, latA] = ring[index];
    const [lngB, latB] = ring[(index + 1) % ring.length];
    total += radians(lngB - lngA) * (2 + Math.sin(radians(latA)) + Math.sin(radians(latB)));
  }
  return Math.abs((total * EARTH_RADIUS * EARTH_RADIUS) / 2);
}

/** Points as the GeoJSON geometry of a shape. A polygon's ring is closed. */
export function drawnGeometry(mode: DrawMode, points: LngLat[]): Geometry {
  if (mode === 'point') return { type: 'Point', coordinates: points[0] };
  if (mode === 'line') return { type: 'LineString', coordinates: points };
  return { type: 'Polygon', coordinates: [[...points, points[0]]] };
}

/** The points of a drawn shape, without the repeat that closes a polygon. */
export function drawnPoints(geometry: Geometry | null): LngLat[] {
  if (geometry?.type === 'Point') return [geometry.coordinates as LngLat];
  if (geometry?.type === 'LineString') return geometry.coordinates as LngLat[];
  if (geometry?.type === 'Polygon') return (geometry.coordinates[0] ?? []).slice(0, -1) as LngLat[];
  return [];
}

/** The same shape with one of its points moved. Holes in a polygon are kept. */
export function withDrawnPoint(geometry: Geometry, index: number, point: LngLat): Geometry {
  const points = drawnPoints(geometry).map((existing, at) => (at === index ? point : existing));
  if (geometry.type === 'Point') return drawnGeometry('point', points);
  if (geometry.type === 'LineString') return drawnGeometry('line', points);
  if (geometry.type !== 'Polygon') return geometry;
  return {
    type: 'Polygon',
    coordinates: [[...points, points[0]], ...geometry.coordinates.slice(1)],
  };
}

/** A line's length or a polygon's area, as people read it. Empty for a point. */
export function drawnMeasure(geometry: Geometry | null, format: MeasureFormat = {}): string {
  const points = drawnPoints(geometry);
  if (geometry?.type === 'LineString') return formatDistance(pathLength(points), format);
  if (geometry?.type === 'Polygon') return formatArea(ringArea(points), format);
  return '';
}
