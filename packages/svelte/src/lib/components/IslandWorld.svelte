<script lang="ts">
  import { tick, untrack, type Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { observeColorScheme } from '../token-colors.svelte.js';
  import type { WorldIsland, WorldLocation, WorldVehicle, WorldWeather } from '../types.js';
  import { cx } from '../utils.js';
  import { createWorldStage, type WorldStage } from '../world-stage.js';
  import { readWeather, WEATHERS } from '../world-weather.js';
  import Button from './Button.svelte';
  import IconButton from './IconButton.svelte';
  import Spinner from './Spinner.svelte';

  interface Props extends Omit<HTMLAttributes<HTMLElement>, 'children' | 'title'> {
    /** The islands. The first lies in the middle, the others around it. */
    islands: WorldIsland[];
    /** Id of the island being visited; nothing shows all of them. Keep it in the address. */
    visiting?: string | null;
    title: string;
    description?: string;
    /** Address of the view of all islands. */
    homeHref: string;
    /** Lets people steer a boat or a small plane between the islands. */
    vehicles?: boolean;
    /** Whose time of day it is on the islands. Without one, time passes as people travel. */
    location?: WorldLocation | null;
    /** The weather on the islands. It can change at any time. */
    weather?: WorldWeather | null;
    /** Shown behind the islands until they are there, and instead of them if they cannot be. */
    fallback?: Snippet;
    /** Under the guide, such as a link to a page without 3D. */
    actions?: Snippet;
    class?: string;
    ref?: HTMLElement | null;
  }

  let {
    islands,
    visiting = null,
    title,
    description,
    homeHref,
    vehicles = true,
    location = null,
    weather = null,
    fallback,
    actions,
    class: className,
    ref = $bindable(null),
    ...rest
  }: Props = $props();

  const uid = $props.id();
  const TURN = Math.PI / 8;

  let status = $state<'loading' | 'ready' | 'error'>('loading');
  let stage = $state.raw<WorldStage | null>(null);
  let labels = $state<HTMLElement | null>(null);
  /** Tells the stage how much of it the guide covers. */
  let measure = $state.raw<(() => void) | null>(null);
  let guide = $state<HTMLElement | null>(null);
  let heading = $state<HTMLElement | null>(null);
  let selected = $state<string | null>(null);
  /** `island` or `island/place` under the pointer. */
  let hovered = $state<string | null>(null);
  /** What someone is steering. They keep it while they look around an island. */
  let vehicle = $state<WorldVehicle | null>(null);
  /** The island whose dock is close. */
  let near = $state<string | null>(null);
  let helm = $state<HTMLElement | null>(null);
  let home = $state<HTMLElement | null>(null);

  const island = $derived(islands.find(({ id }) => id === visiting) ?? null);
  const driving = $derived(vehicle !== null && !island);
  const nearby = $derived(islands.find(({ id }) => id === near) ?? null);
  const verb = $derived(vehicle === 'plane' ? 'Land' : 'Dock');

  /** Every visit can bring the same islands as new objects; only a real change builds them anew. */
  const content = $derived(JSON.stringify([islands, location]));
  const mount = (node: HTMLDivElement) => {
    void content;
    return untrack(() => build(node));
  };

  function build(node: HTMLDivElement) {
    let closed = false;
    let created: WorldStage | undefined;
    let unobserve: (() => void) | undefined;
    let sizes: ResizeObserver | undefined;
    status = 'loading';
    createWorldStage(node, {
      islands,
      labels: () => labels,
      location,
      calm: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
      onpick(id, place) {
        if (place) {
          selected = place;
          // Only within the guide: below the picture, this would scroll the picture away.
          if (beside()) entry(place)?.scrollIntoView({ block: 'nearest' });
        } else {
          visit(id);
        }
      },
      onboard: (next) => vehicles && drive(next),
      onnear: (id) => (near = id),
      ondock: visit,
      onhover(id, place) {
        hovered = id && id !== visiting ? id : place ? `${id}/${place}` : null;
      },
    })
      .then((next) => {
        if (closed) return next.destroy();
        created = next;
        stage = next;
        status = 'ready';
        unobserve = observeColorScheme(() => next.recolor());
        measure = () =>
          next.setInset(beside() && !driving ? guide!.offsetLeft + guide!.offsetWidth : 0);
        sizes = new ResizeObserver(() => measure?.());
        sizes.observe(node);
      })
      .catch(() => {
        if (!closed) status = 'error';
      });
    return () => {
      closed = true;
      sizes?.disconnect();
      unobserve?.();
      created?.destroy();
      stage = null;
      measure = null;
    };
  }

  /** Follows the link on an island's label, so whatever routes the page handles this as well. */
  function visit(id: string) {
    docking = true;
    labels?.querySelector<HTMLElement>(`[data-label="${CSS.escape(id)}"]`)?.click();
    docking = false;
  }
  let docking = false;

  function drive(next: WorldVehicle | null) {
    const before = vehicle;
    vehicle = next;
    held = {};
    stage?.drive(next);
    if (next && island) home?.click();
    else if (next) void tick().then(() => helm?.focus({ preventScroll: true }));
    else if (before) void tick().then(() => starters[before]?.focus({ preventScroll: true }));
  }
  const starters = $state<Record<WorldVehicle, HTMLButtonElement | HTMLAnchorElement | null>>({
    boat: null,
    plane: null,
  });

  /** Keys that are down, by where they push. */
  let held: Record<string, boolean> = {};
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
  function steer() {
    const on = (name: string) => Number(held[name] ?? false);
    stage?.steer({ turn: on('right') - on('left'), push: on('ahead') - on('back') });
  }
  function onkeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const way = KEYS[event.code];
    if (way) {
      held[way] = true;
      steer();
    } else if (event.key === 'Escape') drive(null);
    else if ((event.key === 'Enter' || event.code === 'KeyE') && near) stage?.sailTo(near);
    else return;
    event.preventDefault();
  }
  function onkeyup(event: KeyboardEvent) {
    const way = KEYS[event.code];
    if (!way) return;
    held[way] = false;
    steer();
  }
  function letGo() {
    held = {};
    steer();
  }

  /** What someone tries out instead of the real time and weather. */
  let trial = $state<{ time?: string; weather?: number }>({});
  const trying = $derived(
    [trial.time, trial.weather === undefined ? undefined : WEATHERS[trial.weather].name]
      .filter(Boolean)
      .join(', ')
  );
  function live() {
    trial = {};
    stage?.live();
    // The button that was pressed is gone.
    void tick().then(() => later?.focus({ preventScroll: true }));
  }
  let later = $state<HTMLButtonElement | null>(null);
  $effect(() => {
    const tried = trial.weather;
    stage?.setWeather(tried === undefined ? readWeather(weather) : WEATHERS[tried].weather);
  });

  /** The time at the location. Only known in the browser: a page can come from a cache. */
  let time = $state('');
  $effect(() => {
    if (!location) return;
    const { timeZone } = location;
    const tell = () =>
      (time = new Date().toLocaleTimeString('en-US', {
        timeZone,
        hour: 'numeric',
        minute: '2-digit',
      }));
    tell();
    const ticking = setInterval(tell, 10_000);
    return () => clearInterval(ticking);
  });

  /** Whether the last thing someone used was the keyboard, so that the focus has to be seen. */
  let keys = $state(false);
  const watch = (node: HTMLElement) => {
    const onkey = () => (keys = true);
    const onpointer = () => (keys = false);
    node.addEventListener('keydown', onkey, true);
    node.addEventListener('pointerdown', onpointer, true);
    return () => {
      node.removeEventListener('keydown', onkey, true);
      node.removeEventListener('pointerdown', onpointer, true);
    };
  };

  /** Next to the picture on a wide screen, below it on a narrow one. */
  const beside = () => guide !== null && getComputedStyle(guide).position === 'absolute';
  const entry = (place: string) =>
    guide?.querySelector<HTMLElement>(`[data-place="${CSS.escape(place)}"]`);

  let shown: string | null | undefined;
  $effect(() => {
    const next = visiting;
    if (shown === undefined || shown === next) {
      shown = next;
      return;
    }
    shown = next;
    selected = null;
    hovered = null;
    // The link that was followed is gone; carry on reading from the new heading.
    const back = vehicle !== null && !next;
    void tick().then(() => (back ? helm : heading)?.focus({ preventScroll: true }));
  });
  $effect(() => {
    void driving;
    measure?.();
  });
  $effect(() => stage?.visit(island?.id ?? null, selected));
  $effect(() => {
    const [on, place] = hovered?.split('/') ?? [];
    stage?.highlight(on ?? null, place ?? null);
  });
</script>

<section
  bind:this={ref}
  class={cx('ldt-world', className)}
  aria-labelledby={`${uid}-title`}
  data-status={status}
  data-driving={driving || undefined}
  {@attach watch}
  {...rest}
>
  <div class="ldt-world__stage">
    {#if fallback}<div class="ldt-world__fallback">{@render fallback()}</div>{/if}
    <!-- Everything in the picture is also in the guide, as links. -->
    <!-- Pressing it leaves the focus at the helm, so that the keys go on working. -->
    <div
      class="ldt-world__canvas"
      aria-hidden="true"
      onmousedown={(event) => {
        if (!driving) return;
        event.preventDefault();
        helm?.focus({ preventScroll: true });
      }}
      {@attach mount}
    ></div>
    <div class="ldt-world__labels" aria-hidden="true" bind:this={labels}>
      {#each islands as each (each.id)}
        {#if each.id !== visiting}
          <a
            class="ldt-world__label ldt-world__label--island"
            data-label={each.id}
            data-sveltekit-noscroll
            data-quiet={island ? '' : undefined}
            href={each.visitHref}
            onclick={(event) => {
              if (!driving || docking || event.metaKey || event.ctrlKey) return;
              event.preventDefault();
              stage?.sailTo(each.id);
            }}
            tabindex="-1">{each.name}</a
          >
        {/if}
      {/each}
      {#each island?.places ?? [] as place (place.id)}
        <a
          class="ldt-world__label"
          data-label={`${island!.id}/${place.id}`}
          data-sveltekit-reload={island!.external ? '' : undefined}
          data-active={selected === place.id || hovered === `${island!.id}/${place.id}`
            ? ''
            : undefined}
          href={place.href}
          tabindex="-1">{place.label}</a
        >
      {/each}
    </div>
    {#if status === 'loading'}
      <div class="ldt-world__message"><Spinner label="Loading the islands" /></div>
    {:else if status === 'error'}
      <p class="ldt-world__message" role="status">
        The 3D view can't be shown here. The list has all the same places.
      </p>
    {:else}
      {#if driving}
        <!-- An `application`, because the arrow keys steer instead of moving the reader. -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
        <div
          class="ldt-world__helm"
          role="application"
          aria-label={vehicle === 'plane' ? 'Flying the Cessna' : 'Sailing the boat'}
          aria-describedby={`${uid}-keys`}
          tabindex="0"
          {onkeydown}
          {onkeyup}
          onblur={letGo}
          bind:this={helm}
        >
          <p id={`${uid}-keys`} class="ldt-world__hint">
            <span class="ldt-world__keys"
              >{vehicle === 'plane'
                ? 'Arrow keys or WASD turn and climb.'
                : 'Arrow keys or WASD steer.'}</span
            >
            <span class="ldt-world__mouse">Drag to look around, or press where you want to go.</span
            >
            <span class="ldt-world__touch">Drag to steer, or press where you want to go.</span>
            <span class="ldt-sr-only">Enter docks when an island is close, Escape stops.</span>
          </p>
        </div>
        <div class="ldt-world__call" aria-live="polite">
          {#if nearby}
            <Button variant="primary" onclick={() => stage?.sailTo(nearby.id)}>
              {verb} at {nearby.name}
            </Button>
          {/if}
        </div>
      {/if}
      <div class="ldt-world__tools" role="group" aria-label="3D view">
        <div class="ldt-world__group">
          {#if driving}
            <Button size="sm" variant="ghost" onclick={() => drive(null)}>
              {vehicle === 'plane' ? 'Stop flying' : 'Stop sailing'}
            </Button>
          {:else if vehicles}
            <Button
              size="sm"
              variant="ghost"
              aria-label="Sail the boat"
              onclick={() => drive('boat')}
              bind:ref={starters.boat}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"
                ><path d="M3 15h18l-2.5 5h-13zM7 15v-5h6l2 5M10 10V4" /></svg
              >
              Sail
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Fly the Cessna"
              onclick={() => drive('plane')}
              bind:ref={starters.plane}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"
                ><path d="M12 3v18M3 11l9-3 9 3M8 20l4-2 4 2" /></svg
              >
              Fly
            </Button>
          {/if}
        </div>
        <div class="ldt-world__group">
          {#if trying}
            <Button size="sm" variant="ghost" onclick={live}>
              {location || weather ? 'Back to live' : 'Back'}
            </Button>
          {/if}
          <IconButton
            label="Next time of day"
            size="sm"
            onclick={() => (trial = { ...trial, time: stage?.pass() })}
            bind:ref={later}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"
              ><path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 9V6M5.5 11.5 4 10M18.5 11.5 20 10" /></svg
            >
          </IconButton>
          <IconButton
            label="Next weather"
            size="sm"
            onclick={() =>
              (trial = { ...trial, weather: ((trial.weather ?? -1) + 1) % WEATHERS.length })}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"
              ><path
                d="M7 15a4 4 0 0 1 .5-8 5 5 0 0 1 9.4 1.3A3.4 3.4 0 0 1 17 15zM8 18l-1 2M12 18l-1 2M16 18l-1 2"
              /></svg
            >
          </IconButton>
          {#if !driving}
            <IconButton label="Turn left" size="sm" onclick={() => stage?.turn(-TURN)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"
                ><path d="M5 13a7 7 0 1 0 3-6.2M8.5 2.5 7.5 7l4.6.8" /></svg
              >
            </IconButton>
            <IconButton label="Turn right" size="sm" onclick={() => stage?.turn(TURN)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"
                ><path d="M19 13a7 7 0 1 1-3-6.2M15.5 2.5l1 4.5-4.6.8" /></svg
              >
            </IconButton>
          {/if}
          <IconButton label="Zoom in" size="sm" onclick={() => stage?.zoom(1.25)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg>
          </IconButton>
          <IconButton label="Zoom out" size="sm" onclick={() => stage?.zoom(1 / 1.25)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
          </IconButton>
          {#if !driving}
            <IconButton
              label="Reset the view"
              size="sm"
              onclick={() => {
                selected = null;
                stage?.reset();
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"
                ><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg
              >
            </IconButton>
          {/if}
        </div>
      </div>
    {/if}
  </div>

  <div class="ldt-world__guide" bind:this={guide}>
    {#if island}
      <a class="ldt-world__back" href={homeHref} data-sveltekit-noscroll bind:this={home}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
        {vehicle === 'boat' ? 'Sail on' : vehicle === 'plane' ? 'Fly on' : 'All islands'}
      </a>
    {/if}
    <h1
      id={`${uid}-title`}
      class="ldt-world__title"
      tabindex="-1"
      data-quiet={keys ? undefined : ''}
      bind:this={heading}
    >
      {island?.name ?? title}
    </h1>
    {#if island ? island.description : description}
      <p class="ldt-world__description">{island ? island.description : description}</p>
    {/if}
    {#if location || weather || trying}
      <p class="ldt-world__weather">
        <span role="status"
          >{#if trying}Preview: {trying}{/if}</span
        >
        {#if !trying}
          {#if location}{location.name}{#if time}, {time}{/if}.{/if}
          {#if weather}
            {weather.summary}.
            {#if weather.source}
              <a href={weather.source.href}>Weather by {weather.source.name}</a>
            {/if}
          {/if}
        {/if}
      </p>
    {/if}
    {#if island?.href}
      <Button
        class="ldt-world__enter"
        variant="primary"
        href={island.href}
        data-sveltekit-reload={island.external ? '' : undefined}
      >
        Open {island.name}'s site
      </Button>
    {/if}
    <nav aria-label={island ? `On ${island.name}'s island` : 'Islands'}>
      <ul class="ldt-world__list">
        {#if island}
          {#each island.places as place (place.id)}
            {@const id = `${island.id}/${place.id}`}
            <li>
              <a
                class="ldt-world__entry"
                data-place={place.id}
                data-active={selected === place.id || hovered === id ? '' : undefined}
                data-sveltekit-reload={island.external ? '' : undefined}
                href={place.href}
                onpointerenter={() => (hovered = id)}
                onpointerleave={() => (hovered = null)}
                onfocus={(event) => {
                  if (event.currentTarget.matches(':focus-visible')) selected = place.id;
                }}
              >
                <span class="ldt-world__name">{place.label}</span>
                {#if place.description}
                  <span class="ldt-world__note">{place.description}</span>
                {/if}
              </a>
            </li>
          {/each}
        {:else}
          {#each islands as each (each.id)}
            <li>
              <a
                class="ldt-world__entry"
                data-active={hovered === each.id ? '' : undefined}
                data-sveltekit-noscroll
                href={each.visitHref}
                onpointerenter={() => (hovered = each.id)}
                onpointerleave={() => (hovered = null)}
                onfocus={() => (hovered = each.id)}
                onblur={() => (hovered = null)}
              >
                <span class="ldt-world__name">{each.name}</span>
                {#if each.description}<span class="ldt-world__note">{each.description}</span>{/if}
              </a>
            </li>
          {/each}
        {/if}
      </ul>
    </nav>
    {#if actions}<div class="ldt-world__actions">{@render actions()}</div>{/if}
  </div>
</section>
