<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { createModelStage, type ModelStage } from '../model-stage.js';
  import { getWorldPage } from '../internal/world-page.js';
  import { observeColorScheme } from '../token-colors.svelte.js';
  import { cx } from '../utils.js';
  import IconButton from './IconButton.svelte';
  import Spinner from './Spinner.svelte';

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
    /** Address of a glTF or GLB file. Changing it swaps the model. */
    src: string;
    /** What the model shows, for people who cannot see it. */
    label: string;
    /** A still of the model, shown until it can be turned. */
    poster?: string;
    /** Turns slowly until someone takes hold of it. Off for people who ask for less motion. */
    autoRotate?: boolean;
    /** Thin lines along hard edges, like a drawing. */
    edges?: boolean;
    /** Frame of the stage, as a CSS aspect ratio. Pass `auto` to size it yourself. */
    ratio?: string;
    /** Behind the model: a `Terrain`, a picture. */
    backdrop?: Snippet;
    class?: string;
    ref?: HTMLDivElement | null;
  }

  let {
    src,
    label,
    poster,
    autoRotate = true,
    edges = true,
    ratio = '16 / 9',
    backdrop,
    class: className,
    ref = $bindable(null),
    ...rest
  }: Props = $props();

  const uid = $props.id();
  const world = getWorldPage();
  const TURN = Math.PI / 12;

  let status = $state<'loading' | 'ready' | 'error'>('loading');
  let held = $state(false);
  let calm = $state(false);
  let stage = $state.raw<ModelStage | null>(null);
  const spinning = $derived(autoRotate && !held && !calm);

  function mount(node: HTMLDivElement) {
    let closed = false;
    let created: ModelStage | undefined;
    let unobserve: (() => void) | undefined;
    calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    // Models are large: fetch nothing until the stage is close to the screen.
    const start = () => {
      createModelStage(node, { autoRotate: false, edges })
        .then((next) => {
          if (closed) return next.destroy();
          created = next;
          stage = next;
          unobserve = observeColorScheme(() => next.recolor());
        })
        .catch(() => {
          if (!closed) status = 'error';
        });
    };
    let near: IntersectionObserver | undefined;
    if (typeof IntersectionObserver === 'function') {
      near = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          near?.disconnect();
          start();
        },
        { rootMargin: '300px' }
      );
      near.observe(node);
    } else start();

    return () => {
      closed = true;
      near?.disconnect();
      unobserve?.();
      created?.destroy();
      stage = null;
    };
  }

  $effect(() => {
    const target = stage;
    const file = src;
    if (!target) return;
    status = 'loading';
    let stale = false;
    target
      .load(file)
      .then(() => {
        if (!stale) status = 'ready';
      })
      .catch(() => {
        if (!stale) status = 'error';
      });
    return () => {
      stale = true;
    };
  });

  $effect(() => {
    stage?.setAutoRotate(spinning);
  });

  function onkeydown(event: KeyboardEvent) {
    const actions: Record<string, () => void> = {
      ArrowLeft: () => stage?.turn(-TURN, 0),
      ArrowRight: () => stage?.turn(TURN, 0),
      ArrowUp: () => stage?.turn(0, -TURN),
      ArrowDown: () => stage?.turn(0, TURN),
      '+': () => stage?.zoom(1.2),
      '=': () => stage?.zoom(1.2),
      '-': () => stage?.zoom(1 / 1.2),
      Home: () => stage?.reset(),
    };
    const action = actions[event.key];
    if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    held = true;
    action();
  }

  const press = (action: () => void) => () => {
    held = true;
    action();
  };
</script>

<div
  bind:this={ref}
  class={cx('ldt-model-viewer', className)}
  style:aspect-ratio={ratio}
  data-status={status}
  data-in-world={world?.model === src ? '' : undefined}
  {...rest}
>
  {#if backdrop}<div class="ldt-model-viewer__backdrop">{@render backdrop()}</div>{/if}
  {#if poster}<img class="ldt-model-viewer__poster" src={poster} alt="" />{/if}
  <!-- An `application`, because the arrow keys turn the model instead of moving the reader. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="ldt-model-viewer__canvas"
    role="application"
    aria-label={label}
    aria-describedby={`${uid}-help`}
    tabindex="0"
    {onkeydown}
    onpointerdown={() => (held = true)}
    {@attach mount}
  ></div>
  <p id={`${uid}-help`} class="ldt-sr-only">
    3D model. Arrow keys turn it, plus and minus zoom, Home resets the view.
  </p>
  {#if status === 'error'}
    <p class="ldt-model-viewer__message" role="alert">The 3D model could not be loaded.</p>
  {:else if status === 'loading'}
    <div class="ldt-model-viewer__message"><Spinner label="Loading 3D model" /></div>
  {:else}
    <div class="ldt-model-viewer__tools">
      <IconButton label="Zoom in" size="sm" onclick={press(() => stage?.zoom(1.2))}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg>
      </IconButton>
      <IconButton label="Zoom out" size="sm" onclick={press(() => stage?.zoom(1 / 1.2))}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
      </IconButton>
      <IconButton
        label="Reset the view"
        size="sm"
        onclick={() => {
          stage?.reset();
          held = false;
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"
          ><path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5" /></svg
        >
      </IconButton>
    </div>
  {/if}
</div>
