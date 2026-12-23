<script lang="ts">
  import { tick } from 'svelte';
  import type { WorldVehicle } from '../types.js';
  import type { PlaneReading } from '../world-pilot.js';
  import type { WorldStage } from '../world-stage.js';
  import Button from './Button.svelte';
  import Switch from './Switch.svelte';

  /** What someone steers with: the keys, or a stick and a lever under their thumbs. */
  interface Props {
    stage: WorldStage;
    vehicle: WorldVehicle;
    /** The island whose dock is close. */
    near: { id: string; name: string } | null;
    onstop: () => void;
  }

  let { stage, vehicle, near, onstop }: Props = $props();

  const uid = $props.id();
  let helm = $state<HTMLElement | null>(null);
  const verb = $derived(vehicle === 'plane' ? 'Land' : 'Dock');

  const REAL = 'loidolt-world-real';
  const FLAPS = ['Up', 'Half', 'Full'];
  /** Whether the plane is flown by its own controls. Remembered, where the browser allows it. */
  let wanted = $state(recall());
  const real = $derived(vehicle === 'plane' && wanted);
  let throttle = $state(0);
  /** As a position in `FLAPS`. */
  let flaps = $state(0);
  /** While the plane flies itself somewhere, its throttle and flaps are its own. */
  let handed = false;
  let reading = $state.raw<PlaneReading | null>(null);

  function recall() {
    try {
      return localStorage.getItem(REAL) === 'yes';
    } catch {
      return false;
    }
  }
  function change(next: boolean) {
    // Goes on with the power that is on.
    throttle = stage.reading()?.throttle ?? 0;
    flaps = Math.round((stage.reading()?.flaps ?? 0) * 2);
    try {
      localStorage.setItem(REAL, next ? 'yes' : 'no');
    } catch {
      // Then it only lasts for this visit.
    }
    held = {};
    steer();
  }

  const YOKE: Record<string, string> = {
    ArrowUp: 'ahead',
    ArrowDown: 'back',
    ArrowLeft: 'left',
    ArrowRight: 'right',
    KeyW: 'more',
    KeyS: 'less',
    KeyA: 'port',
    KeyD: 'starboard',
  };
  const KEYS: Record<string, string> = {
    ArrowUp: 'ahead',
    ArrowDown: 'back',
    ArrowLeft: 'left',
    ArrowRight: 'right',
    KeyW: 'ahead',
    KeyS: 'back',
    KeyA: 'left',
    KeyD: 'right',
  };
  /** Keys that are down, by where they push. */
  let held: Record<string, boolean> = {};
  let stick = $state({ x: 0, y: 0 });
  /** The boat's engine stays where someone puts it. */
  let lever = $state(0);

  /** Around the middle is a clear stop, so that a thumb never has to find it exactly. */
  const past = (value: number, rest: number) =>
    Math.abs(value) < rest ? 0 : (value - Math.sign(value) * rest) / (1 - rest);
  function steer() {
    const on = (name: string) => Number(held[name] ?? false);
    const turn = on('right') - on('left') || past(stick.x, 0.12);
    const push = on('ahead') - on('back');
    if (!real) {
      const thumb = vehicle === 'boat' ? past(lever, 0.15) : -past(stick.y, 0.12);
      return stage.steer({ turn, push: push || thumb });
    }
    // Without the pedals, turns stay coordinated by themselves.
    const rudder = on('starboard') - on('port') || undefined;
    if (turn || push || stick.y || rudder) handed = false;
    stage.steer({
      turn,
      push: push || -past(stick.y, 0.12),
      real,
      throttle,
      rudder,
      flaps: flaps / 2,
    });
  }

  /** Reads the instruments, and moves the throttle for as long as its key is down. */
  $effect(() => {
    if (vehicle !== 'plane') return;
    const ticking = setInterval(() => {
      const next = stage.reading();
      reading = next;
      if (!real || !next) return;
      if (next.mishap) [throttle, flaps] = [0, 0];
      else if (handed) [throttle, flaps] = [next.throttle, Math.round(next.flaps * 2)];
      else if (held.more || held.less) {
        throttle = Math.min(1, Math.max(0, throttle + (held.more ? 0.08 : -0.08)));
      } else return;
      steer();
    }, 120);
    return () => clearInterval(ticking);
  });
  function shift() {
    flaps = (flaps + 1) % FLAPS.length;
    steer();
  }

  export function focus() {
    void tick().then(() => helm?.focus({ preventScroll: true }));
  }
  /** Hands over to wherever the vehicle is sent. */
  export function letGo() {
    held = {};
    stick = { x: 0, y: 0 };
    lever = 0;
    handed = true;
    steer();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const way = (real ? YOKE : KEYS)[event.code];
    if (way) {
      held[way] = true;
      steer();
    } else if (event.key === 'Escape') onstop();
    else if (real && event.code === 'KeyF') {
      if (!event.repeat) shift();
    } else if ((event.key === 'Enter' || event.code === 'KeyE') && near) sail();
    else return;
    event.preventDefault();
  }
  function onkeyup(event: KeyboardEvent) {
    const way = (real ? YOKE : KEYS)[event.code];
    if (!way) return;
    held[way] = false;
    steer();
  }
  function onblur() {
    held = {};
    steer();
  }
  function sail() {
    if (!near) return;
    letGo();
    stage.sailTo(near.id);
  }

  function grip(node: HTMLElement) {
    let finger: number | null = null;
    const move = (event: PointerEvent) => {
      if (event.pointerId !== finger) return;
      const box = node.getBoundingClientRect();
      const x = ((event.clientX - box.left) / box.width) * 2 - 1;
      const y = vehicle === 'boat' ? 0 : ((event.clientY - box.top) / box.height) * 2 - 1;
      const far = Math.max(1, Math.hypot(x, y));
      stick = { x: x / far, y: y / far };
      steer();
    };
    const down = (event: PointerEvent) => {
      if (finger !== null) return;
      event.preventDefault();
      finger = event.pointerId;
      node.setPointerCapture(finger);
      move(event);
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== finger) return;
      finger = null;
      stick = { x: 0, y: 0 };
      steer();
    };
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointermove', move);
    for (const name of ['pointerup', 'pointercancel'] as const) node.addEventListener(name, up);
    return () => {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      for (const name of ['pointerup', 'pointercancel'] as const) {
        node.removeEventListener(name, up);
      }
    };
  }
</script>

{#snippet dial(name: string, value: number | string, unit: string)}
  <div>
    <dt>{name}</dt>
    <dd>{value}<span>{unit}</span></dd>
  </div>
{/snippet}

<div class="ldt-world__helm">
  <!-- An `application`, because the arrow keys steer instead of moving the reader. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="ldt-world__hint"
    data-covers="hint"
    role="application"
    aria-label={vehicle === 'plane' ? 'Flying the Cessna' : 'Sailing the boat'}
    aria-describedby={`${uid}-keys`}
    tabindex="0"
    {onkeydown}
    {onkeyup}
    {onblur}
    bind:this={helm}
  >
    <p id={`${uid}-keys`}>
      <span class="ldt-world__keys"
        >{#if real}
          The arrow keys are the yoke: up is nose down. W and S are the throttle, A and D the
          rudder, F the flaps.
        {:else if vehicle === 'plane'}
          Arrow keys or WASD turn and climb.
        {:else}
          Arrow keys or WASD steer.
        {/if}</span
      >
      Press where you want to go, or drag to look around.
      <span class="ldt-sr-only">Enter docks when an island is close, Escape stops.</span>
    </p>
  </div>
  <!-- The same as the keys, for thumbs. -->
  <div class="ldt-world__grips" data-covers="grips" data-vehicle={vehicle}>
    <div class="ldt-world__stick" aria-hidden="true" {@attach grip}>
      <span style:--x={stick.x} style:--y={stick.y}></span>
    </div>
    {#if vehicle === 'boat'}
      <label class="ldt-world__lever">
        <span class="ldt-sr-only">Engine, ahead or back</span>
        <input
          type="range"
          min="-1"
          max="1"
          step="0.05"
          aria-valuetext={past(lever, 0.15) === 0 ? 'Stop' : lever > 0 ? 'Ahead' : 'Back'}
          bind:value={lever}
          oninput={steer}
        />
      </label>
    {:else if real}
      <label class="ldt-world__lever">
        <span class="ldt-sr-only">Throttle</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          aria-valuetext={`${Math.round(throttle * 100)} percent`}
          bind:value={throttle}
          oninput={steer}
        />
      </label>
    {/if}
  </div>
  {#if vehicle === 'plane'}
    <div class="ldt-world__panel" data-covers="panel">
      {#if reading}
        <dl>
          {@render dial('Airspeed', Math.round(reading.airspeed), 'mph')}
          {@render dial('Altitude', Math.round(reading.altitude / 10) * 10, 'ft')}
          {#if real}
            {@render dial('Climb', Math.round(reading.climb / 50) * 50, 'ft/min')}
            {@render dial(
              'Heading',
              String(Math.round(reading.heading) % 360).padStart(3, '0'),
              '°'
            )}
            {@render dial('Throttle', Math.round(throttle * 100), '%')}
          {/if}
        </dl>
      {/if}
      {#if real}
        <span class="ldt-world__ball" aria-hidden="true" style:--x={reading?.slip ?? 0}
          ><span></span></span
        >
        <Button size="sm" variant="ghost" onclick={shift}>Flaps: {FLAPS[flaps]}</Button>
      {/if}
      <Switch
        bind:checked={wanted}
        onCheckedChange={change}
        onclick={(event) => {
          // From the keyboard, the focus stays where it is.
          if (event.detail > 0) focus();
        }}>Real controls</Switch
      >
      <p class="ldt-world__warning" role="status">
        {#if reading?.mishap}
          That was a hard landing. You are back at a dock.
        {:else if real && reading?.stall}
          Stalling: let the nose down.
        {/if}
      </p>
    </div>
  {/if}
  <div class="ldt-world__call" data-covers="call">
    <div aria-live="polite">
      {#if near}
        <Button variant="primary" onclick={sail}>{verb} at {near.name}</Button>
      {/if}
    </div>
    <Button class="ldt-world__stop" variant="ghost" onclick={onstop}
      >{vehicle === 'plane' ? 'Stop flying' : 'Stop sailing'}</Button
    >
  </div>
</div>
