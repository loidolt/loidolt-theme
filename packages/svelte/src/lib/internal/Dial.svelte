<script module lang="ts">
  /** Hands go from the lower left round to the lower right, like on a car's speedometer. */
  const SWEEP = 270;
  /** Where on that way round a part, 0 to 1, is. In degrees, from the top. */
  export const swept = (part: number) => (Math.min(1, Math.max(0, part)) - 0.5) * SWEEP;

  const point = (degrees: number, radius: number) => {
    const angle = (degrees * Math.PI) / 180;
    return `${(Math.sin(angle) * radius).toFixed(2)} ${(-Math.cos(angle) * radius).toFixed(2)}`;
  };
  export const arc = (from: number, to: number) =>
    `M${point(from, 41)}A41 41 0 ${to - from > 180 ? 1 : 0} 1 ${point(to, 41)}`;
  export const ticks = (count: number, sweep = SWEEP) =>
    Array.from({ length: count }, (_, at) => {
      const angle = (at / (sweep === 360 ? count : count - 1) - 0.5) * sweep;
      return `M${point(angle, 46)}L${point(angle, 38)}`;
    }).join('');

  export { hand };
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';

  /** A small round instrument: thin lines on hardly any glass, with its number below. */
  interface Props {
    name: string;
    value: string;
    unit?: string;
    /** Read out instead of the value, where the drawing says more than the number. */
    spoken?: string;
    children: Snippet;
  }

  let { name, value, unit, spoken, children }: Props = $props();
</script>

{#snippet hand(angle: number, long = true)}
  <path
    class="ldt-world__hand"
    d={long ? 'M0-40L3.5 8H-3.5Z' : 'M0-24L5.5 6H-5.5Z'}
    style:rotate={`${angle.toFixed(1)}deg`}
  />
{/snippet}

<div data-dial={name}>
  <dt>{name}</dt>
  <dd>
    <svg class="ldt-world__dial" viewBox="-50 -50 100 100" aria-hidden="true">
      <g class="ldt-world__glow">
        <circle r="48" />
        {@render children()}
      </g>
      <circle class="ldt-world__face" r="47" />
      {@render children()}
    </svg>
    {#if spoken}
      <span aria-hidden="true">{value}</span>
      <span class="ldt-sr-only">{spoken}</span>
    {:else}
      {value}{#if unit}<span data-unit={unit}>{unit}</span>{/if}
    {/if}
  </dd>
</div>
