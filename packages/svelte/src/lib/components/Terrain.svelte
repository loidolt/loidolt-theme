<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import { createTerrain } from '../terrain.js';
  import { cx } from '../utils.js';

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
    /** Decides the island's shape. Use something stable, such as a slug. */
    seed: string;
    /** Layer colours, from the water up. */
    palette?: 'warm' | 'moss' | 'slate';
    /** Layers above the water, up to 7. */
    levels?: number;
    /** Grid cells across; lower it for small covers. */
    detail?: number;
    /** Shape of the drawing. It covers its container and is cropped to fit. */
    ratio?: number;
    /** Where the summit sits, as fractions of the width and height. */
    focus?: readonly [number, number];
    /** How far the land reaches, as a fraction of the shorter side. */
    spread?: number;
    /** Which part survives cropping, as `preserveAspectRatio` alignment. */
    align?: 'xMinYMid' | 'xMidYMid' | 'xMaxYMid' | 'xMidYMax';
    /** Raises the layers on load and shifts them with the pointer and the scroll position. */
    animated?: boolean;
    class?: string;
    ref?: HTMLDivElement | null;
  }

  let {
    seed,
    palette = 'warm',
    levels = 7,
    detail = 56,
    ratio = 16 / 9,
    focus = [0.5, 0.5],
    spread = 0.62,
    align = 'xMidYMid',
    animated = false,
    class: className,
    ref = $bindable(null),
    ...rest
  }: Props = $props();

  const uid = $props.id();
  const WIDTH = 1600;

  const terrain = $derived(
    createTerrain({
      seed,
      levels: Math.min(7, Math.max(1, levels)),
      detail,
      width: WIDTH,
      height: Math.round(WIDTH / ratio),
      focus: [focus[0], focus[1]],
      spread,
    })
  );

  /** Tilts the stack toward the pointer: higher layers travel further. */
  function follow(node: HTMLDivElement) {
    if (!animated || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches)
      return;
    // The text over a hero should tilt it too, not only the bare part of the picture.
    const stage = node.closest<HTMLElement>('.ldt-hero, .ldt-media-card') ?? node;
    const tilt = (x: number, y: number) => {
      node.style.setProperty('--ldt-terrain-x', x.toFixed(3));
      node.style.setProperty('--ldt-terrain-y', y.toFixed(3));
    };
    const move = (event: PointerEvent) => {
      const box = stage.getBoundingClientRect();
      tilt(
        ((event.clientX - box.left) / box.width - 0.5) * 2,
        ((event.clientY - box.top) / box.height - 0.5) * 2
      );
    };
    const leave = () => tilt(0, 0);
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerleave', leave);
    return () => {
      stage.removeEventListener('pointermove', move);
      stage.removeEventListener('pointerleave', leave);
    };
  }
</script>

<!-- Decoration: the subject is named by the text beside it. -->
<div
  bind:this={ref}
  class={cx(
    'ldt-terrain',
    `ldt-terrain--${palette}`,
    animated && 'ldt-terrain--animated',
    className
  )}
  aria-hidden="true"
  {...rest}
  {@attach follow}
>
  <svg viewBox={`0 0 ${terrain.width} ${terrain.height}`} preserveAspectRatio={`${align} slice`}>
    {#each terrain.layers as path, index (index)}
      <g class="ldt-terrain__layer" style={`--ldt-layer: ${index + 1}`}>
        <use href={`#${uid}-${index}`} class="ldt-terrain__shadow" />
        <path id={`${uid}-${index}`} class="ldt-terrain__land" fill-rule="evenodd" d={path} />
      </g>
    {/each}
  </svg>
</div>
