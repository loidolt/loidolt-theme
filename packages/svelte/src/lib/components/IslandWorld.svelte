<script lang="ts">
  import { tick, untrack, type Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { observeColorScheme } from '../token-colors.svelte.js';
  import type { WorldIsland } from '../types.js';
  import { cx } from '../utils.js';
  import { createWorldStage, type WorldStage } from '../world-stage.js';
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
  let guide = $state<HTMLElement | null>(null);
  let heading = $state<HTMLElement | null>(null);
  let selected = $state<string | null>(null);
  /** `island` or `island/place` under the pointer. */
  let hovered = $state<string | null>(null);

  const island = $derived(islands.find(({ id }) => id === visiting) ?? null);

  /** Every visit can bring the same islands as new objects; only a real change builds them anew. */
  const content = $derived(JSON.stringify(islands));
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
      calm: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
      onpick(id, place) {
        if (place) {
          selected = place;
          // Only within the guide: below the picture, this would scroll the picture away.
          if (beside()) entry(place)?.scrollIntoView({ block: 'nearest' });
        } else {
          // The same link as in the guide, so whatever routes the page handles both.
          labels?.querySelector<HTMLElement>(`[data-label="${CSS.escape(id)}"]`)?.click();
        }
      },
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
        const measure = () => next.setInset(beside() ? guide!.offsetLeft + guide!.offsetWidth : 0);
        sizes = new ResizeObserver(measure);
        sizes.observe(node);
        measure();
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
    };
  }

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
    void tick().then(() => heading?.focus({ preventScroll: true }));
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
  {...rest}
>
  <div class="ldt-world__stage">
    {#if fallback}<div class="ldt-world__fallback">{@render fallback()}</div>{/if}
    <!-- Everything in the picture is also in the guide, as links. -->
    <div class="ldt-world__canvas" aria-hidden="true" {@attach mount}></div>
    <div class="ldt-world__labels" aria-hidden="true" bind:this={labels}>
      {#each islands as each (each.id)}
        {#if each.id !== visiting}
          <a
            class="ldt-world__label ldt-world__label--island"
            data-label={each.id}
            data-sveltekit-noscroll
            data-quiet={island ? '' : undefined}
            href={each.visitHref}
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
      <div class="ldt-world__tools" role="group" aria-label="3D view">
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
        <IconButton label="Zoom in" size="sm" onclick={() => stage?.zoom(1.25)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg>
        </IconButton>
        <IconButton label="Zoom out" size="sm" onclick={() => stage?.zoom(1 / 1.25)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
        </IconButton>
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
      </div>
    {/if}
  </div>

  <div class="ldt-world__guide" bind:this={guide}>
    {#if island}
      <a class="ldt-world__back" href={homeHref} data-sveltekit-noscroll>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
        All islands
      </a>
    {/if}
    <h1 id={`${uid}-title`} class="ldt-world__title" tabindex="-1" bind:this={heading}>
      {island?.name ?? title}
    </h1>
    {#if island ? island.description : description}
      <p class="ldt-world__description">{island ? island.description : description}</p>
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
