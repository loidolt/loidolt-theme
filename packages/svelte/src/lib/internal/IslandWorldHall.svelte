<script lang="ts">
  import { onMount } from 'svelte';
  import { fade } from 'svelte/transition';
  import { observeColorScheme } from '../token-colors.svelte.js';
  import type { WorldIsland, WorldItem, WorldPlace } from '../types.js';
  import { planHall } from '../world-hall-plan.js';
  import { createWorldHall, type WorldHall } from '../world-hall.js';
  import Button from '../components/Button.svelte';
  import IconButton from '../components/IconButton.svelte';

  /** The inside of a place with areas: a hall to walk along, laid over the islands. */
  interface Props {
    place: WorldPlace;
    tint?: WorldIsland['tint'];
    /** Path of the place. */
    base: string;
    /** `id` of what someone is looking at. */
    item: string | null;
    calm: boolean;
    /** A page is open on top of it. */
    quiet: boolean;
    /** Color of the sky outside. */
    outlook: () => string | undefined;
    /** Someone uses the keyboard. */
    keys: boolean;
    hrefFor: (path: string | null) => string;
    /** Follows the link to a path. */
    ongo: (path: string) => void;
    onannounce: (words: string) => void;
    /** Path of what is under the pointer or has the focus. */
    hovered?: string | null;
    /** There as soon as it can be seen. */
    hall?: WorldHall | null;
  }

  let {
    place,
    tint,
    base,
    item,
    calm,
    quiet,
    outlook,
    keys,
    hrefFor,
    ongo,
    onannounce,
    hovered = $bindable(null),
    hall = $bindable(null),
  }: Props = $props();

  /** How long the way to the building takes, which people should see before they are inside. */
  const ARRIVAL = 1100;
  let canvas = $state<HTMLElement | null>(null);
  let names = $state<HTMLElement | null>(null);
  let ready = $state(false);
  let here = $state('');
  let lists = $state<Record<string, HTMLElement | null>>({});

  const plan = $derived(planHall(place.items ?? [], place.areas ?? []));
  const outside = $derived(base.slice(0, base.lastIndexOf('/')));
  const groups = $derived(
    plan.areas.map((area, index) => ({
      ...area,
      items: plan.spots
        .filter((spot) => spot.area === index)
        .map((spot) => place.items![spot.index] as WorldItem),
    }))
  );

  onMount(() => {
    let gone = false;
    let made: WorldHall | null = null;
    let unobserve: (() => void) | undefined;
    const wait = calm || item || quiet ? 0 : ARRIVAL;
    const came = new Promise((resolve) => setTimeout(resolve, wait));
    createWorldHall(canvas!, {
      place,
      tint,
      labels: () => names,
      calm,
      onpick: (id) => ongo(id ? `${base}/${id}` : base),
      onhover: (id) => (hovered = id && `${base}/${id}`),
      onleave: () => ongo(outside),
      onarea: (id) => (here = id),
    })
      .then(async (next) => {
        made = next;
        await came;
        if (gone) return next.destroy();
        unobserve = observeColorScheme(() => next.recolor());
        const sky = outlook();
        if (sky) next.setOutlook(sky);
        next.visit(item);
        ready = true;
        hall = next;
      })
      // The building stands open instead, and its page has everything.
      .catch(() => {});
    return () => {
      gone = true;
      unobserve?.();
      if (hall === made) hall = null;
      hovered = null;
      // After it has faded out.
      if (ready) setTimeout(() => made?.destroy(), 400);
    };
  });
  $effect(() => hall?.visit(item));
  $effect(() => hall?.setCalm(calm));
  $effect(() =>
    hall?.highlight(hovered?.startsWith(`${base}/`) ? hovered.slice(base.length + 1) : null)
  );

  function goTo(id: string) {
    const area = groups.find((each) => each.id === id)!;
    if (item) ongo(base);
    hall?.goTo(id);
    onannounce(`${area.label}, ${area.count}`);
    // By keyboard, reading goes on with what is there.
    if (keys) lists[id]?.querySelector('a')?.focus({ preventScroll: true });
  }

  function onkeydown(event: KeyboardEvent) {
    if (!ready || quiet || event.defaultPrevented) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const { target } = event;
    if (
      target instanceof HTMLElement &&
      target.closest('input, textarea, select, [role="menu"], [popover]')
    )
      return;
    const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!way || item) return;
    event.preventDefault();
    hall?.step(way);
  }

  const long = $derived(calm ? 0 : 350);
</script>

<svelte:window {onkeydown} />

<div
  class="ldt-world__hall"
  data-ready={ready ? '' : undefined}
  aria-hidden="true"
  bind:this={canvas}
  out:fade={{ duration: long }}
></div>

{#if ready && !quiet}
  <div class="ldt-world__ways" data-covers="top">
    <div class="ldt-world__areas" role="group" aria-label="Areas">
      <IconButton label="Walk back" onclick={() => hall?.step(-1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </IconButton>
      <div>
        {#each groups as { id, label, count } (id)}
          <button
            type="button"
            aria-current={here === id ? 'true' : undefined}
            onclick={() => goTo(id)}
          >
            {label} <span>{count}</span>
          </button>
        {/each}
      </div>
      <IconButton label="Walk on" onclick={() => hall?.step(1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
      </IconButton>
    </div>
    <Button
      variant="ghost"
      class="ldt-world__out"
      href={hrefFor(outside)}
      data-sveltekit-noscroll
      data-sveltekit-keepfocus
    >
      Back outside
    </Button>
  </div>
  <div class="ldt-world__names" bind:this={names} role="presentation">
    {#each groups as { id, label, items } (id)}
      <nav aria-label={label}>
        <ul bind:this={lists[id]}>
          {#each items as each (each.id)}
            {@const path = `${base}/${each.id}`}
            <li>
              <a
                class="ldt-world__name"
                draggable="false"
                data-spot={each.id}
                data-active={hovered === path ? '' : undefined}
                aria-current={item === each.id ? 'true' : undefined}
                data-sveltekit-noscroll
                data-sveltekit-keepfocus
                href={hrefFor(path)}
                onpointerenter={() => (hovered = path)}
                onpointerleave={() => (hovered = null)}
                onfocus={() => {
                  hovered = path;
                  hall?.reveal(each.id);
                }}
                onblur={() => (hovered = null)}><span>{each.label}</span></a
              >
            </li>
          {/each}
        </ul>
      </nav>
    {/each}
  </div>
{/if}
