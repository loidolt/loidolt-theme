<script lang="ts">
  import { tick } from 'svelte';
  import type { WorldVehicle } from '../types.js';
  import type { WorldStage } from '../world-stage.js';
  import Button from './Button.svelte';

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
    stage.steer({
      turn: on('right') - on('left') || past(stick.x, 0.12),
      push:
        on('ahead') - on('back') || (vehicle === 'boat' ? past(lever, 0.15) : -past(stick.y, 0.12)),
    });
  }

  export function focus() {
    void tick().then(() => helm?.focus({ preventScroll: true }));
  }
  /** Hands over to wherever the vehicle is sent. */
  export function letGo() {
    held = {};
    stick = { x: 0, y: 0 };
    lever = 0;
    steer();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const way = KEYS[event.code];
    if (way) {
      held[way] = true;
      steer();
    } else if (event.key === 'Escape') onstop();
    else if ((event.key === 'Enter' || event.code === 'KeyE') && near) sail();
    else return;
    event.preventDefault();
  }
  function onkeyup(event: KeyboardEvent) {
    const way = KEYS[event.code];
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

<div class="ldt-world__helm">
  <!-- An `application`, because the arrow keys steer instead of moving the reader. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="ldt-world__hint"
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
        >{vehicle === 'plane'
          ? 'Arrow keys or WASD turn and climb.'
          : 'Arrow keys or WASD steer.'}</span
      >
      Press where you want to go, or drag to look around.
      <span class="ldt-sr-only">Enter docks when an island is close, Escape stops.</span>
    </p>
  </div>
  <!-- The same as the keys, for thumbs. -->
  <div class="ldt-world__grips" data-vehicle={vehicle}>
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
    {/if}
  </div>
  <div class="ldt-world__call">
    <div aria-live="polite">
      {#if near}
        <Button variant="primary" onclick={sail}>{verb} at {near.name}</Button>
      {/if}
    </div>
    <Button onclick={onstop}>{vehicle === 'plane' ? 'Stop flying' : 'Stop sailing'}</Button>
  </div>
</div>
