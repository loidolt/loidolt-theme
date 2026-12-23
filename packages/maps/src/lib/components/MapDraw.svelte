<script lang="ts">
  import { tick } from 'svelte';
  import type { MapMouseEvent } from 'maplibre-gl';
  import { Button, IconButton, LiveRegion, createAnnouncer, cx } from '@loidolt/theme-svelte';
  import type { MapColors } from '@loidolt/theme-tokens';
  import { boundsOf } from '../core/bounds.js';
  import {
    drawnGeometry,
    drawnMeasure,
    drawnPoints,
    minimumPoints,
    withDrawnPoint,
    type DrawMode,
  } from '../core/draw.js';
  import type { MeasureFormat } from '../core/format.js';
  import type { Feature, FeatureCollection, LayerFeatureEvent, LngLat } from '../core/types.js';
  import { requireMapContext } from '../internal/context.js';
  import { safely } from '../internal/safely.js';
  import CircleLayer from './CircleLayer.svelte';
  import FillLayer from './FillLayer.svelte';
  import LineLayer from './LineLayer.svelte';
  import MapControl from './MapControl.svelte';
  import MapMarker from './MapMarker.svelte';
  import MapSource from './MapSource.svelte';

  type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

  interface Labels {
    title: string;
    point: string;
    line: string;
    polygon: string;
    /** What to do next, while a shape of this kind is being drawn. */
    hint: Record<DrawMode, string>;
    addAtCenter: string;
    undo: string;
    finish: string;
    cancel: string;
    shapes: string;
    remove: (shape: string) => string;
    vertex: (index: number, shape: string) => string;
    added: (count: number) => string;
    finished: (shape: string) => string;
    removed: (shape: string) => string;
    cancelled: string;
  }

  interface Props {
    /** The shapes, as GeoJSON points, lines and polygons. Bindable; replaced on every change. */
    value?: FeatureCollection;
    /** The kinds of shape on offer. */
    modes?: DrawMode[];
    /** The kind being drawn now, or `null`. Bindable, so a shortcut can start or stop it. */
    mode?: DrawMode | null;
    /** The id of the chosen shape, whose points can be dragged. Bindable. */
    selected?: string | number | null;
    position?: Corner;
    unit?: MeasureFormat['unit'];
    locale?: MeasureFormat['locale'];
    /** A shape was finished, reshaped or removed. */
    onChange?: (value: FeatureCollection) => void;
    labels?: Partial<Labels>;
    class?: string;
  }

  let {
    value = $bindable({ type: 'FeatureCollection', features: [] }),
    modes = ['point', 'line', 'polygon'],
    mode = $bindable(null),
    selected = $bindable(null),
    position = 'top-left',
    unit = 'metric',
    locale,
    onChange,
    labels: customLabels = {},
    class: className,
  }: Props = $props();

  const context = requireMapContext('MapDraw');
  const announcer = createAnnouncer();
  const uid = $props.id();
  const SAME_SPOT = 10;

  const labels = $derived<Labels>({
    title: 'Draw',
    point: 'Point',
    line: 'Line',
    polygon: 'Area',
    hint: {
      point: 'Select a spot on the map.',
      line: 'Select each point, then the last one again to finish.',
      polygon: 'Select each corner, then the first one again to finish.',
    },
    addAtCenter: 'Add map centre',
    undo: 'Undo point',
    finish: 'Finish',
    cancel: 'Cancel',
    shapes: 'Drawn shapes',
    remove: (shape) => `Delete ${shape}`,
    vertex: (index, shape) => `Point ${index} of ${shape}`,
    added: (count) => `Point ${count} added.`,
    finished: (shape) => `${shape} added.`,
    removed: (shape) => `${shape} deleted.`,
    cancelled: 'Drawing cancelled.',
    ...customLabels,
  });

  let points = $state.raw<LngLat[]>([]);
  let pointer = $state.raw<LngLat | null>(null);
  let control = $state<HTMLDivElement | null>(null);

  const modeOf = (feature: Feature): DrawMode | null => {
    if (feature.geometry?.type === 'Point') return 'point';
    if (feature.geometry?.type === 'LineString') return 'line';
    return feature.geometry?.type === 'Polygon' ? 'polygon' : null;
  };

  /** Every shape this tool can edit, named by kind and number: "Line 2". */
  const shapes = $derived.by(() => {
    const counts: Record<DrawMode, number> = { point: 0, line: 0, polygon: 0 };
    return value.features.flatMap((feature, index) => {
      const kind = modeOf(feature);
      if (!kind) return [];
      counts[kind] += 1;
      return {
        id: feature.id ?? index,
        index,
        kind,
        name: `${labels[kind]} ${counts[kind]}`,
        measure: drawnMeasure(feature.geometry, { unit, locale }),
        points: drawnPoints(feature.geometry),
      };
    });
  });
  const current = $derived(shapes.find((shape) => shape.id === selected) ?? null);

  const committed = $derived<FeatureCollection>({
    type: 'FeatureCollection',
    features: shapes.map((shape) => ({
      type: 'Feature',
      id: shape.index,
      geometry: value.features[shape.index].geometry,
      properties: { shape: shape.id, selected: shape.id === selected },
    })),
  });

  const draft = $derived.by((): FeatureCollection => {
    const path = pointer && points.length ? [...points, pointer] : points;
    const outline = mode === 'polygon' && path.length > 2 ? 'polygon' : 'line';
    return {
      type: 'FeatureCollection',
      features: [
        ...(mode && mode !== 'point' && path.length > 1
          ? [
              {
                type: 'Feature' as const,
                geometry: drawnGeometry(outline, path),
                properties: {},
              },
            ]
          : []),
        ...points.map((coordinates) => ({
          type: 'Feature' as const,
          geometry: { type: 'Point' as const, coordinates },
          properties: {},
        })),
      ],
    };
  });

  function commit(features: Feature[]) {
    value = { type: 'FeatureCollection', features };
    onChange?.(value);
  }

  function reset() {
    points = [];
    pointer = null;
  }

  /** Swapping the buttons drops focus; it goes to the start of whatever replaced them. */
  async function keepFocus() {
    await tick();
    control?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }

  function start(next: DrawMode) {
    selected = null;
    mode = next;
    void keepFocus();
  }

  function cancel() {
    const inControl = control?.contains(document.activeElement);
    mode = null;
    announcer.announce(labels.cancelled);
    if (inControl) void keepFocus();
  }

  function finish() {
    if (!mode || points.length < minimumPoints[mode]) return;
    const inControl = control?.contains(document.activeElement);
    const id = `${mode}-${Date.now().toString(36)}-${value.features.length}`;
    commit([
      ...value.features,
      { type: 'Feature', id, geometry: drawnGeometry(mode, points), properties: {} },
    ]);
    mode = null;
    selected = id;
    announcer.announce(labels.finished(shapes.find((shape) => shape.id === id)?.name ?? ''));
    if (inControl) void keepFocus();
  }

  function add(point: LngLat) {
    points = [...points, point];
    if (mode === 'point') finish();
    else announcer.announce(labels.added(points.length));
  }

  function undo() {
    points = points.slice(0, -1);
  }

  function remove(shape: { index: number; name: string }) {
    selected = null;
    commit(value.features.filter((_, index) => index !== shape.index));
    announcer.announce(labels.removed(shape.name));
    void keepFocus();
  }

  function choose(shape: (typeof shapes)[number]) {
    selected = selected === shape.id ? null : shape.id;
    const box = selected === null ? null : boundsOf(shape.points);
    if (!box) return;
    context.map?.fitBounds(box, {
      padding: 64,
      maxZoom: Math.max(context.map.getZoom(), 14),
      animate: !context.reducedMotion,
    });
  }

  function reshape(vertex: number, lngLat: LngLat) {
    if (!current) return;
    const { index } = current;
    commit(
      value.features.map((feature, at) =>
        at === index
          ? { ...feature, geometry: withDrawnPoint(feature.geometry!, vertex, lngLat) }
          : feature
      )
    );
  }

  const pick = (event: LayerFeatureEvent) => {
    if (mode) return;
    selected = (event.feature.properties?.shape as string | number | undefined) ?? null;
  };
  const onPick = $derived(mode ? undefined : pick);

  // Leaving a mode by any route, the bound prop included, drops the unfinished shape.
  $effect(() => {
    void mode;
    reset();
  });

  $effect(() => {
    const map = context.map;
    if (!map || !mode) return;
    const canvas = map.getCanvas();
    const container = map.getContainer();

    const near = (a: LngLat, [x, y]: [number, number]) => {
      const spot = map.project(a);
      return Math.hypot(spot.x - x, spot.y - y) < SAME_SPOT;
    };
    const click = (event: MapMouseEvent) => {
      if (!mode) return;
      const at: [number, number] = [event.point.x, event.point.y];
      const enough = points.length >= minimumPoints[mode];
      if (points.length && near(points[points.length - 1], at)) {
        if (enough) finish();
        return;
      }
      if (mode === 'polygon' && enough && near(points[0], at)) return finish();
      add([event.lngLat.lng, event.lngLat.lat]);
    };
    const move = (event: MapMouseEvent) => {
      pointer = [event.lngLat.lng, event.lngLat.lat];
      canvas.style.cursor = 'crosshair';
    };
    const leave = () => (pointer = null);
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel();
      else if (event.target !== canvas) return;
      else if (event.key === 'Backspace') undo();
      else if (event.key === 'Enter') addCenter();
      else return;
      event.preventDefault();
      event.stopPropagation();
    };

    canvas.style.cursor = 'crosshair';
    // A double click ends a line; it must not zoom as well.
    map.doubleClickZoom.disable();
    map.on('click', click);
    map.on('mousemove', move);
    map.on('mouseout', leave);
    container.addEventListener('keydown', keydown);
    return () => {
      container.removeEventListener('keydown', keydown);
      safely(() => {
        canvas.style.cursor = '';
        map.off('click', click);
        map.off('mousemove', move);
        map.off('mouseout', leave);
        // The browser sends `dblclick` after the click that finished the shape.
        setTimeout(() => {
          if (!mode) safely(() => map.doubleClickZoom.enable());
        }, 300);
      });
    };
  });

  function addCenter() {
    const center = context.map?.getCenter();
    if (center) add([center.lng, center.lat]);
  }

  const committedLine = (colors: MapColors) => ({
    'line-color': colors.accent,
    'line-width': ['case', ['get', 'selected'], 4, 2.5],
  });
  const draftLine = (colors: MapColors) => ({
    'line-color': colors.accent,
    'line-width': 2,
    'line-dasharray': [2, 2],
  });
  const fill = (colors: MapColors) => ({
    'fill-color': colors.accent,
    'fill-opacity': 0.16,
    'fill-outline-color': colors.accent,
  });
</script>

{#snippet glyph(kind: DrawMode)}
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
    <g fill="none" stroke="currentColor" stroke-width="1.5">
      {#if kind === 'point'}<path d="M8 2v4M8 10v4M2 8h4M10 8h4" />
      {:else if kind === 'line'}<path d="M3 13 6 6l4 4 3-7" />
      {:else}<path d="M3 5.5 9 2.5l4.5 5-3 6h-6z" />{/if}
    </g>
  </svg>
{/snippet}

<MapSource id={`${uid}-shapes`} data={committed}>
  <FillLayer
    id={`${uid}-shape-fill`}
    label={labels.polygon}
    filter={['==', ['geometry-type'], 'Polygon']}
    paint={fill}
    onClick={onPick}
  />
  <LineLayer
    id={`${uid}-shape-line`}
    label={labels.line}
    filter={['!=', ['geometry-type'], 'Point']}
    paint={committedLine}
    onClick={onPick}
  />
  <CircleLayer
    id={`${uid}-shape-point`}
    label={labels.point}
    filter={['==', ['geometry-type'], 'Point']}
    onClick={onPick}
  />
</MapSource>
<MapSource id={`${uid}-draft`} data={draft}>
  <FillLayer id={`${uid}-draft-fill`} filter={['==', ['geometry-type'], 'Polygon']} paint={fill} />
  <LineLayer
    id={`${uid}-draft-line`}
    filter={['!=', ['geometry-type'], 'Point']}
    paint={draftLine}
  />
  <CircleLayer
    id={`${uid}-draft-point`}
    filter={['==', ['geometry-type'], 'Point']}
    paint={{ 'circle-radius': 5 }}
  />
</MapSource>

{#if current && !mode}
  {#each current.points as point, index (`${current.id}-${index}`)}
    <MapMarker
      lngLat={point}
      label={labels.vertex(index + 1, current.name)}
      shape="dot"
      active
      draggable
      onDragEnd={(lngLat) => reshape(index, lngLat)}
    />
  {/each}
{/if}

<MapControl
  bind:ref={control}
  {position}
  class={cx('ldt-map-draw', className)}
  role="group"
  aria-label={labels.title}
>
  {#if mode}
    <p class="ldt-map-draw__hint">{labels.hint[mode]}</p>
    <div class="ldt-map-draw__actions">
      <Button size="sm" onclick={addCenter}>{labels.addAtCenter}</Button>
      {#if mode !== 'point'}
        <Button size="sm" disabled={!points.length} onclick={undo}>{labels.undo}</Button>
        <Button
          size="sm"
          variant="primary"
          disabled={points.length < minimumPoints[mode]}
          onclick={finish}>{labels.finish}</Button
        >
      {/if}
      <Button size="sm" variant="ghost" onclick={cancel}>{labels.cancel}</Button>
    </div>
  {:else}
    <div class="ldt-map-draw__actions">
      {#each modes as kind (kind)}
        <Button size="sm" variant="ghost" onclick={() => start(kind)}>
          {@render glyph(kind)}{labels[kind]}
        </Button>
      {/each}
    </div>
    {#if shapes.length}
      <ul class="ldt-map-draw__shapes" aria-label={labels.shapes}>
        {#each shapes as shape (shape.id)}
          <li class="ldt-map-draw__shape">
            <button
              type="button"
              class="ldt-map-draw__pick"
              aria-pressed={shape.id === selected}
              onclick={() => choose(shape)}
            >
              <span
                >{shape.name}{#if shape.measure}<span class="ldt-sr-only">,</span>{/if}</span
              >
              {#if shape.measure}<span class="ldt-map-draw__measure">{shape.measure}</span>{/if}
            </button>
            <IconButton size="sm" label={labels.remove(shape.name)} onclick={() => remove(shape)}>
              <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false"
                ><path d="m2 2 6 6M8 2 2 8" stroke="currentColor" stroke-width="1.4" /></svg
              >
            </IconButton>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
  <LiveRegion message={announcer.message} politeness={announcer.politeness} />
</MapControl>
