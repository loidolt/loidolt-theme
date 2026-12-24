<script lang="ts">
  import type { Snippet } from 'svelte';
  import { createTerrain } from '../terrain.js';
  import type { AdventureStamp } from '../types.js';

  interface Props {
    stamp: AdventureStamp;
    /** What is on a stamp without a `seed`. */
    mark?: Snippet<[AdventureStamp]>;
  }

  let { stamp, mark }: Props = $props();

  /** A row of half circles cut out of each side, as on a postage stamp. */
  const PERFORATED = (() => {
    const side = (dx: number, dy: number) =>
      Array.from(
        { length: 8 },
        () => `l${dx * 2} ${dy * 2}a3 3 0 0 0 ${dx * 6} ${dy * 6}l${dx * 2} ${dy * 2}`
      ).join('');
    return `M10 10${side(1, 0)}${side(0, 1)}${side(-1, 0)}${side(0, -1)}z`;
  })();
  /** The edge of a stamp, and the line within it. */
  const FRAMES = [
    ['M50 3a47 47 0 1 1 0 94a47 47 0 1 1 0-94z', 'M50 8a42 42 0 1 1 0 84a42 42 0 1 1 0-84z'],
    [PERFORATED, 'M19 19h62v62h-62z'],
    ['M31 5h38l26 26v38l-26 26h-38l-26-26v-38z', 'M33 10h34l23 23v34l-23 23h-34l-23-23v-34z'],
  ];

  // The same stamp always looks the same, and no two next to each other are quite straight.
  const chance = $derived(
    [...stamp.id].reduce(
      (sum, char) => Math.imul(sum ^ char.charCodeAt(0), 16777619) >>> 0,
      2166136261
    )
  );
  const frame = $derived(FRAMES[(chance >>> 8) % FRAMES.length]);
  const tilt = $derived(((chance >>> 16) % 15) - 7);
  const contour = $derived(
    stamp.earned && stamp.seed
      ? createTerrain({
          seed: stamp.seed,
          levels: 4,
          width: 100,
          height: 100,
          detail: 30,
          spread: 0.4,
        }).layers
      : []
  );
  const day = $derived(
    stamp.earned
      ? new Date(stamp.earned).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : ''
  );
</script>

<!-- Decoration: its name and date are in the text beside it. -->
<span
  class="ldt-stamp"
  data-earned={stamp.earned ? '' : undefined}
  data-accent={stamp.tint}
  aria-hidden="true"
  style:--tilt={`${tilt}deg`}
>
  <svg viewBox="0 0 100 100">
    <path class="ldt-stamp__edge" d={frame[0]} />
    {#if stamp.earned}
      <path class="ldt-stamp__line" d={frame[1]} />
      <g transform="translate(22 12) scale(0.56)">
        {#each contour as d, index (index)}<path class="ldt-stamp__contour" {d} />{/each}
      </g>
      <text x="50" y="78" text-anchor="middle">{day}</text>
    {/if}
  </svg>
  {#if stamp.earned && !stamp.seed && mark}
    <span class="ldt-stamp__mark">{@render mark(stamp)}</span>
  {/if}
</span>
