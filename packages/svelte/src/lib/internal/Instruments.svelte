<script lang="ts">
  import type { PlaneReading } from '../world-pilot.js';

  /** A few round instruments of the plane, each with its number below. */
  interface Props {
    reading: PlaneReading;
    /** The power lever, 0 to 1. */
    power: number;
    /** Where the lever takes off, and where it lets the plane land. */
    marks: { flies: number; lands: number };
    /** Adds how fast it climbs, for whoever flies without help. */
    full: boolean;
  }

  let { reading, power, marks, full }: Props = $props();

  /** Hands go from the lower left round to the lower right, like on a car's speedometer. */
  const SWEEP = 270;
  const [SLOWEST, FASTEST] = [64, 160];
  const TOP_SPEED = 200;
  const swept = (part: number) => (Math.min(1, Math.max(0, part)) - 0.5) * SWEEP;

  /** The short way round to an angle, so that no hand goes back through a whole turn at north. */
  function follow(angle: () => number) {
    let at = 0;
    return () => (at += ((((angle() - at + 180) % 360) + 360) % 360) - 180);
  }
  const card = $derived.by(follow(() => -reading.heading));
  const bank = $derived.by(follow(() => -reading.roll));

  const speed = $derived(Math.round(reading.airspeed));
  const altitude = $derived(Math.round(reading.altitude / 10) * 10);
  const climb = $derived(Math.round(reading.climb / 50) * 50);
  const heading = $derived(String(Math.round(reading.heading) % 360).padStart(3, '0'));
  const leaning = $derived(Math.round(reading.roll));
  const nose = $derived(Math.round(reading.pitch));
  const attitude = $derived(
    [
      Math.abs(leaning) < 3
        ? 'Wings level'
        : `Banked ${Math.abs(leaning)}° to the ${leaning > 0 ? 'right' : 'left'}`,
      Math.abs(nose) < 2 ? 'nose level' : `nose ${Math.abs(nose)}° ${nose > 0 ? 'up' : 'down'}`,
    ].join(', ')
  );

  const point = (degrees: number, radius: number) => {
    const angle = (degrees * Math.PI) / 180;
    return `${(Math.sin(angle) * radius).toFixed(2)} ${(-Math.cos(angle) * radius).toFixed(2)}`;
  };
  const arc = (from: number, to: number) =>
    `M${point(from, 40)}A40 40 0 ${to - from > 180 ? 1 : 0} 1 ${point(to, 40)}`;
  const ticks = (count: number, sweep = SWEEP) =>
    Array.from({ length: count }, (_, at) => {
      const angle = (at / (sweep === 360 ? count : count - 1) - 0.5) * sweep;
      return `M${point(angle, 46)}L${point(angle, 38)}`;
    }).join('');
</script>

{#snippet face(name: string, drawing: import('svelte').Snippet, value: string, unit: string)}
  <div>
    <dt>{name}</dt>
    <dd>
      <svg class="ldt-world__dial" viewBox="-50 -50 100 100" aria-hidden="true">
        <circle class="ldt-world__face" r="48" />
        {@render drawing()}
      </svg>
      {value}<span data-unit={unit}>{unit}</span>
    </dd>
  </div>
{/snippet}
{#snippet hand(angle: number, long = true)}
  <path
    class="ldt-world__hand"
    d={long ? 'M0-40L3 8H-3Z' : 'M0-24L5 6H-5Z'}
    style:rotate={`${angle.toFixed(1)}deg`}
  />
{/snippet}

{#snippet airspeed()}
  <!-- The thick part is where it flies well. -->
  <path class="ldt-world__range" d={arc(swept(SLOWEST / TOP_SPEED), swept(FASTEST / TOP_SPEED))} />
  <path class="ldt-world__ticks" d={ticks(11)} />
  {@render hand(swept(reading.airspeed / TOP_SPEED))}
{/snippet}
{#snippet horizon()}
  <!-- As seen past the nose: the horizon moves, and the wings stay. -->
  <g class="ldt-world__horizon" style:rotate={`${bank.toFixed(1)}deg`}>
    <g style:translate={`0 ${Math.max(-34, Math.min(34, reading.pitch * 1.6)).toFixed(1)}px`}>
      <rect class="ldt-world__ground" x="-100" y="0" width="200" height="100" />
      <path class="ldt-world__ticks" d="M-100 0H100M-12-16H12M-12 16H12" />
    </g>
  </g>
  <path class="ldt-world__wings" d="M-30 0H-11L0 9L11 0H30" />
  {#if full}
    <path class="ldt-world__tube" d="M-22 34H22" />
    <circle
      class="ldt-world__ball"
      cy="34"
      r="5.5"
      style:translate={`${(reading.slip * 20).toFixed(1)}px 0`}
    />
    <path class="ldt-world__tube-marks" d="M-8 27V41M8 27V41" />
  {/if}
{/snippet}
{#snippet height()}
  <!-- Once round is a thousand feet, and the short hand counts the thousands. -->
  <path class="ldt-world__ticks" d={ticks(10, 360)} />
  {@render hand(reading.altitude * 0.036, false)}
  {@render hand(reading.altitude * 0.36)}
{/snippet}
{#snippet compass()}
  <g class="ldt-world__compass" style:rotate={`${card.toFixed(1)}deg`}>
    <path class="ldt-world__ticks" d={ticks(12, 360)} />
    {#each ['N', 'E', 'S', 'W'] as letter, at (letter)}
      <text y="-20" transform={`rotate(${at * 90})`}>{letter}</text>
    {/each}
  </g>
  <path class="ldt-world__hand" d="M0-48L6-36H-6Z" />
  <path class="ldt-world__wings" d="M0-10V12M-12 0H12M-5 11H5" />
{/snippet}
{#snippet engine()}
  <path class="ldt-world__range" d={arc(swept(marks.flies), swept(1))} />
  <path class="ldt-world__ticks" d={ticks(11)} />
  <path class="ldt-world__range" d={arc(swept(0), swept(marks.lands))} />
  {@render hand(swept(power))}
{/snippet}
{#snippet rise()}
  <!-- Level flight points to the left, as in every cockpit. -->
  <path class="ldt-world__ticks" d={ticks(9)} />
  {@render hand(Math.min(160, Math.max(-160, reading.climb * 0.08)) - 90)}
{/snippet}

<dl class="ldt-world__instruments">
  {@render face('Airspeed', airspeed, String(speed), 'mph')}
  <div>
    <dt>Horizon</dt>
    <dd>
      <svg class="ldt-world__dial" viewBox="-50 -50 100 100" aria-hidden="true">
        <circle class="ldt-world__face" r="48" />
        {@render horizon()}
      </svg>
      <span aria-hidden="true"
        >{Math.abs(leaning) < 3
          ? 'Level'
          : `${Math.abs(leaning)}° ${leaning > 0 ? 'right' : 'left'}`}</span
      >
      <span class="ldt-sr-only">{attitude}</span>
    </dd>
  </div>
  {@render face('Altitude', height, String(altitude), 'ft')}
  {@render face('Heading', compass, heading, '°')}
  {#if full}{@render face('Climb', rise, String(climb), 'ft/min')}{/if}
  {@render face('Power', engine, String(Math.round(power * 100)), '%')}
</dl>
