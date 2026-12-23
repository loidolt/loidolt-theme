<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { WorldVehicle } from '../types.js';
  import type { BoatReading, PlaneReading } from '../world-pilot.js';
  import type { WorldStage } from '../world-stage.js';
  import Button from '../components/Button.svelte';
  import Switch from '../components/Switch.svelte';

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
  const MOTOR = 'loidolt-world-motor';
  /** What the boat's and the wind's speeds are in knots. A knot is 0.514 metres a second. */
  const KNOTS = { boat: 0.81, wind: 1.944 };
  /** Where the power lever makes the plane take off, and where it lets it land. */
  const [FLIES, LANDS] = [0.45, 0.28];
  const FLAPS = ['Up', 'Half', 'Full'];
  /** Whether the plane is flown by its own controls. Remembered, where the browser allows it. */
  let wanted = $state(recall(REAL));
  const real = $derived(vehicle === 'plane' && wanted);
  /** Whether the boat goes by its engine instead of its sails. Remembered in the same way. */
  let motor = $state(recall(MOTOR));
  let log = $state.raw<BoatReading | null>(null);
  /** Said to screen readers, because the key for it changes something elsewhere. */
  let switched = $state('');
  /** Where someone holds the power lever of the plane. Otherwise it is where the plane has it. */
  let put = $state<number>();
  let holding = false;
  /** As a position in `FLAPS`. */
  let flaps = $state(0);
  /** While the plane flies itself somewhere, its flaps are its own. */
  let handed = false;
  let reading = $state.raw<PlaneReading | null>(null);
  const power = $derived(put ?? reading?.throttle ?? 0);

  function recall(key: string) {
    try {
      return localStorage.getItem(key) === 'yes';
    } catch {
      return false;
    }
  }
  function remember(key: string, value: boolean) {
    try {
      localStorage.setItem(key, value ? 'yes' : 'no');
    } catch {
      // Then it only lasts for this visit.
    }
  }
  function change(next: boolean) {
    flaps = Math.round((stage.reading()?.flaps ?? 0) * 2);
    remember(REAL, next);
    held = {};
    steer();
  }
  function setMotor(next: boolean) {
    motor = next;
    lever = 0;
    switched = next ? 'By motor' : 'Under sail';
    remember(MOTOR, next);
    steer();
  }
  /** Where the wind comes from, in words. */
  function bearing(angle: number) {
    const off = Math.abs(angle);
    if (off < Math.PI / 8) return 'from ahead';
    if (off > (Math.PI * 7) / 8) return 'from behind';
    const along = off < (Math.PI * 3) / 8 ? 'ahead ' : off > (Math.PI * 5) / 8 ? 'behind ' : '';
    return `from ${along}${along ? 'on ' : ''}the ${angle > 0 ? 'right' : 'left'}`;
  }

  const SAIL: Record<string, string> = {
    ArrowUp: 'ahead',
    ArrowDown: 'back',
    ArrowLeft: 'left',
    ArrowRight: 'right',
    KeyW: 'ahead',
    KeyS: 'back',
    KeyA: 'left',
    KeyD: 'right',
  };
  const FLY = { ...SAIL, KeyW: 'more', KeyS: 'less', KeyA: 'port', KeyD: 'starboard' };
  const keys = $derived<Record<string, string>>(vehicle === 'plane' ? FLY : SAIL);
  /** Keys that are down, by where they push. */
  let held: Record<string, boolean> = {};
  let stick = $state({ x: 0, y: 0 });
  let pedals = $state({ x: 0, y: 0 });
  /** The boat's engine stays where someone puts it. Under sail it is the sheets, and springs back. */
  let lever = $state(0);

  /** Around the middle is a clear stop, so that a thumb never has to find it exactly. */
  const past = (value: number, rest: number) =>
    Math.abs(value) < rest ? 0 : (value - Math.sign(value) * rest) / (1 - rest);
  function steer() {
    const on = (name: string) => Number(held[name] ?? false);
    const turn = on('right') - on('left') || past(stick.x, 0.12);
    const push = on('ahead') - on('back');
    if (vehicle === 'boat') return stage.steer({ turn, push: push || past(lever, 0.15), motor });
    // Without the pedals, turns stay coordinated by themselves.
    const rudder = on('starboard') - on('port') || past(pedals.x, 0.12) || undefined;
    const helm = {
      turn,
      push: push || -past(stick.y, 0.12) || 0,
      power: on('more') - on('less'),
      throttle: put,
      rudder,
    };
    if (helm.turn || helm.push || helm.power || rudder || put !== undefined) handed = false;
    stage.steer(real ? { ...helm, real, flaps: flaps / 2 } : helm);
  }

  $effect(() => {
    if (vehicle !== 'boat') return;
    // So that the boat knows from the start how it goes.
    untrack(steer);
    const ticking = setInterval(() => (log = stage.log()), 200);
    return () => clearInterval(ticking);
  });
  $effect(() => {
    if (vehicle !== 'plane') return;
    const ticking = setInterval(() => {
      const next = stage.reading();
      reading = next;
      const there = !next || next.mishap || Math.abs(next.throttle - (put ?? 0)) < 0.02;
      if (put !== undefined && !holding && there) {
        // Only once the plane has it: a quick tap can be over before the next frame.
        put = undefined;
        steer();
      }
      if (!next) return;
      const before = flaps;
      if (next.mishap) flaps = 0;
      else if (handed) flaps = Math.round(next.flaps * 2);
      if (real && flaps !== before) steer();
    }, 120);
    return () => clearInterval(ticking);
  });
  function slacken() {
    if (motor) return;
    lever = 0;
    steer();
  }
  function setFlaps(next: number) {
    flaps = next;
    handed = false;
    steer();
  }

  export function focus() {
    void tick().then(() => helm?.focus({ preventScroll: true }));
  }
  /** Hands over to wherever the vehicle is sent. */
  export function letGo() {
    held = {};
    stick = { x: 0, y: 0 };
    pedals = { x: 0, y: 0 };
    put = undefined;
    lever = 0;
    handed = true;
    steer();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const way = keys[event.code];
    if (way) {
      held[way] = true;
      steer();
    } else if (event.key === 'Escape') onstop();
    else if (vehicle === 'boat' && event.code === 'KeyM') {
      if (!event.repeat) setMotor(!motor);
    } else if (real && event.code === 'KeyF') {
      if (!event.repeat) {
        setFlaps(Math.min(2, Math.max(0, flaps + (event.shiftKey ? -1 : 1))));
      }
    } else if ((event.key === 'Enter' || event.code === 'KeyE') && near) sail();
    else return;
    event.preventDefault();
  }
  function onkeyup(event: KeyboardEvent) {
    const way = keys[event.code];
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

  /** Something to push with a thumb, that springs back when it is let go. */
  const grip =
    (flat: boolean, push: (to: { x: number; y: number }) => void) => (node: HTMLElement) => {
      let finger: number | null = null;
      const move = (event: PointerEvent) => {
        if (event.pointerId !== finger) return;
        const box = node.getBoundingClientRect();
        const x = ((event.clientX - box.left) / box.width) * 2 - 1;
        const y = flat ? 0 : ((event.clientY - box.top) / box.height) * 2 - 1;
        const far = Math.max(1, Math.hypot(x, y));
        push({ x: x / far, y: y / far });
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
        push({ x: 0, y: 0 });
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
    };
</script>

{#snippet dial(name: string, value: number | string, unit: string, from?: number)}
  <div>
    <dt>{name}</dt>
    <dd>
      {value}<span>{unit}</span>
      {#if from !== undefined}
        <!-- The boat from above, bow up, and the wind blowing over it. -->
        <svg class="ldt-world__wind" viewBox="-12 -12 24 24" aria-hidden="true">
          <path d="M0-6C4-2 4 3 2.5 6H-2.5C-4 3-4-2 0-6Z" />
          <path d="M0-7L-4-12H4Z" style:rotate={`${from.toFixed(2)}rad`} />
        </svg>
        <span class="ldt-sr-only">{bearing(from)}</span>
      {/if}
    </dd>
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
          W and S are the throttle, A and D the rudder, F and Shift+F the flaps. The arrow keys are
          the yoke: up is nose down.
        {:else if vehicle === 'plane'}
          W adds power, and it takes off by itself. S takes it away, and it settles onto the water.
          The arrow keys bank, climb and sink, and A and D are the rudder.
        {:else if motor}
          A and D steer, W and S go ahead and back. M puts the sails up.
        {:else}
          A and D steer. W fills the sails, S lets them loose to slow down. M switches to the motor.
        {/if}
        Enter docks when an island is close, Escape stops.</span
      >
      {#if vehicle === 'plane' && !real}
        <span class="ldt-world__touch">Slide the power up to take off, and down to land.</span>
      {:else if vehicle === 'boat' && !motor}
        <span class="ldt-world__touch"
          >Push the lever up to fill the sails, and down to let them loose.</span
        >
      {/if}
      Press where you want to go, or drag to look around.
    </p>
  </div>
  <!-- The same as the keys, for thumbs. -->
  <div class="ldt-world__grips" data-covers="grips" data-vehicle={vehicle}>
    {#if vehicle === 'boat'}
      <label class="ldt-world__lever" data-covers="grip">
        <span class="ldt-sr-only">{motor ? 'Engine, ahead or back' : 'Sails, filled or loose'}</span
        >
        <input
          type="range"
          min="-1"
          max="1"
          step="0.05"
          aria-valuetext={past(lever, 0.15) === 0
            ? motor
              ? 'Stop'
              : 'As they are'
            : lever > 0
              ? motor
                ? 'Ahead'
                : 'Filling'
              : motor
                ? 'Back'
                : 'Letting loose'}
          bind:value={lever}
          oninput={steer}
          onpointerup={slacken}
          onpointercancel={slacken}
        />
      </label>
    {:else}
      <label class="ldt-world__lever" data-covers="grip">
        <span class="ldt-sr-only">Power</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          aria-valuetext={`${Math.round(power * 100)} percent`}
          value={power}
          onpointerdown={() => (holding = true)}
          onpointerup={() => (holding = false)}
          onpointercancel={() => (holding = false)}
          oninput={(event) => {
            put = event.currentTarget.valueAsNumber;
            steer();
          }}
        />
        {#if !real}
          <span class="ldt-world__mark" aria-hidden="true" style:--at={FLIES}>Fly</span>
          <span class="ldt-world__mark" aria-hidden="true" style:--at={LANDS}>Land</span>
        {/if}
      </label>
      {#if real}
        <div
          class="ldt-world__stick ldt-world__pedals"
          data-covers="grip"
          aria-hidden="true"
          {@attach grip(true, (to) => (pedals = to))}
        >
          <span style:--x={pedals.x} style:--y={0}></span>
          <b>Rudder</b>
        </div>
      {/if}
    {/if}
    <div
      class="ldt-world__stick"
      data-covers="grip"
      aria-hidden="true"
      {@attach grip(vehicle === 'boat', (to) => (stick = to))}
    >
      <span style:--x={stick.x} style:--y={stick.y}></span>
    </div>
  </div>
  {#if vehicle === 'boat'}
    <div class="ldt-world__panel" data-covers="panel">
      {#if log}
        <dl>
          {@render dial('Speed', Math.abs(Math.round(log.speed * KNOTS.boat)), 'knots')}
          {#if log.wind}
            {@render dial('Wind', Math.round(log.wind.speed * KNOTS.wind), 'knots', log.wind.angle)}
          {/if}
        </dl>
      {/if}
      <Switch bind:checked={motor} onCheckedChange={setMotor}>Motor</Switch>
      <p class="ldt-world__warning" role="status">
        {#if log?.caught}Head to wind: turn away.{/if}
      </p>
      <span class="ldt-sr-only" role="status">{switched}</span>
    </div>
  {:else}
    <div class="ldt-world__panel" data-covers="panel">
      {#if reading}
        <dl>
          {@render dial('Airspeed', Math.round(reading.airspeed), 'mph')}
          {@render dial('Altitude', Math.round(reading.altitude / 10) * 10, 'ft')}
          {@render dial('Power', Math.round(power * 100), '%')}
          {#if real}
            {@render dial('Climb', Math.round(reading.climb / 50) * 50, 'ft/min')}
            {@render dial(
              'Heading',
              String(Math.round(reading.heading) % 360).padStart(3, '0'),
              '°'
            )}
          {/if}
        </dl>
      {/if}
      {#if real}
        <span class="ldt-world__ball" aria-hidden="true" style:--x={reading?.slip ?? 0}
          ><span></span></span
        >
        <Button size="sm" variant="ghost" onclick={() => setFlaps((flaps + 1) % FLAPS.length)}
          >Flaps: {FLAPS[flaps]}</Button
        >
      {/if}
      <Switch bind:checked={wanted} onCheckedChange={change}>Real controls</Switch>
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
