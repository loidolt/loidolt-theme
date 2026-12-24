<script lang="ts">
  import { tick, untrack, type Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { AdventureChapter, AdventureStamp } from '../types.js';
  import { cx } from '../utils.js';
  import AdventureBookButton from '../internal/AdventureBookButton.svelte';
  import AdventureStampArt from '../internal/AdventureStampArt.svelte';
  import Button from './Button.svelte';

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'title'> {
    /** What a button elsewhere opens it by, such as the one an `IslandWorld` shows for `bookId`. */
    id: string;
    title: string;
    /** Its pages. Two lie next to each other where there is room. */
    chapters: AdventureChapter[];
    /** Draws what is on a stamp without a `seed`, such as an icon. */
    mark?: Snippet<[AdventureStamp]>;
    /** `id`s of stamps that someone has just got. A small notice tells of them for a while. */
    news?: string[];
    /** Called when the notice has been seen or has gone, so that `news` can be emptied. */
    onnewsend?: () => void;
    /** Below the pages, such as where the stamps are kept. */
    children?: Snippet;
    /** Takes all stamps out. Shows a button for it, which asks first. */
    onclear?: () => void;
    /** Off where another button opens it. */
    trigger?: boolean;
    closeLabel?: string;
    class?: string;
    ref?: HTMLDivElement | null;
  }

  let {
    id,
    title,
    chapters,
    mark,
    news = [],
    onnewsend,
    children,
    onclear,
    trigger = true,
    closeLabel = 'Close the book',
    class: className,
    ref = $bindable(null),
    ...rest
  }: Props = $props();

  /** How long a notice stays. The stamp itself is in the book for good. */
  const NOTICE_MS = 8000;

  let heading = $state<HTMLElement | null>(null);
  let eraser = $state<HTMLElement | null>(null);
  let opened = $state(false);
  /** Stamps that come down on the page while someone looks. */
  let fresh = $state<string[]>([]);
  let asking = $state(false);
  let held = $state(false);

  const stamps = $derived(chapters.flatMap((chapter) => chapter.stamps));
  const earned = $derived(stamps.filter((stamp) => stamp.earned));
  const told = $derived(stamps.filter((stamp) => news.includes(stamp.id)));
  const words = $derived(
    told.length > 0
      ? `${told.length > 1 ? 'New stamps' : 'New stamp'}: ${told.map(({ name }) => name).join(', ')}`
      : ''
  );

  $effect(() => {
    if (!opened || told.length === 0) return;
    // Whoever has the book open sees them there.
    fresh = [...untrack(() => fresh), ...told.map((stamp) => stamp.id)];
    onnewsend?.();
  });
  $effect(() => {
    if (opened || held || !words) return;
    const leaving = setTimeout(() => onnewsend?.(), NOTICE_MS);
    return () => clearTimeout(leaving);
  });

  function onbeforetoggle(event: ToggleEvent) {
    // Its pages are only made for whoever opens it.
    if (event.newState === 'open') opened = true;
  }
  function ontoggle(event: ToggleEvent) {
    if (event.newState === 'open') return heading?.focus({ preventScroll: true });
    opened = asking = held = false;
    fresh = [];
    // The notice that opened it has gone, and the focus with it.
    if (document.activeElement !== document.body) return;
    const openers = document.querySelectorAll<HTMLElement>(`[popovertarget="${CSS.escape(id)}"]`);
    [...openers]
      .find((each) => !ref?.contains(each) && each.offsetWidth > 0)
      ?.focus({ preventScroll: true });
  }
  async function ask(next: boolean) {
    asking = next;
    // The button that was pressed is gone.
    await tick();
    eraser?.querySelector('button')?.focus();
  }

  const date = (iso: string) =>
    new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
</script>

{#snippet cross()}
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
{/snippet}

{#if trigger}<AdventureBookButton {id} />{/if}

<!-- Says it once, and never takes the focus: someone may be steering. -->
<p class="ldt-sr-only" role="status">{opened ? '' : words}</p>
{#if words && !opened}
  <!-- A press leaves the focus where it was, so that the keys go on steering. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="ldt-adventure-notice"
    role="group"
    aria-label="New in the book"
    onmousedown={(event) => event.preventDefault()}
    onpointerenter={() => (held = true)}
    onpointerleave={() => (held = false)}
    onfocusin={() => (held = true)}
    onfocusout={() => (held = false)}
  >
    <AdventureStampArt stamp={told[0]} {mark} />
    <p>{words}</p>
    <button type="button" class="ldt-adventure-notice__open" popovertarget={id}
      >Open the book</button
    >
    <button
      type="button"
      class="ldt-game-menu__close"
      aria-label="Dismiss"
      onclick={() => onnewsend?.()}>{@render cross()}</button
    >
  </div>
{/if}

<div
  bind:this={ref}
  {id}
  popover="auto"
  role="dialog"
  tabindex="-1"
  aria-labelledby={`${id}-title`}
  class={cx('ldt-adventure', className)}
  {onbeforetoggle}
  {ontoggle}
  {...rest}
>
  <div class="ldt-adventure__head">
    <h2 id={`${id}-title`} class="ldt-adventure__title" tabindex="-1" bind:this={heading}>
      {title}
    </h2>
    {#if opened}<p>{earned.length} of {stamps.length} stamps</p>{/if}
    <button
      type="button"
      class="ldt-game-menu__close"
      aria-label={closeLabel}
      popovertarget={id}
      popovertargetaction="hide">{@render cross()}</button
    >
  </div>
  {#if opened}
    <div class="ldt-adventure__pages">
      {#each chapters as chapter, index (index)}
        <section aria-labelledby={`${id}-${index}`}>
          <h3 id={`${id}-${index}`}>{chapter.title}</h3>
          <ul>
            {#each chapter.stamps as stamp (stamp.id)}
              <li data-fresh={fresh.includes(stamp.id) ? '' : undefined}>
                <AdventureStampArt {stamp} {mark} />
                <span class="ldt-adventure__name">{stamp.name}</span>
                {#if stamp.earned}
                  <span class="ldt-adventure__how">
                    <span class="ldt-sr-only">Stamped on</span>
                    <time datetime={stamp.earned}>{date(stamp.earned)}</time>
                  </span>
                {:else}
                  <span class="ldt-adventure__how">
                    <span class="ldt-sr-only">Not yet stamped.</span>
                    {stamp.hint}
                  </span>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    </div>
    {#if children || onclear}
      <div class="ldt-adventure__foot">
        {@render children?.()}
        {#if onclear && earned.length > 0}
          <div bind:this={eraser} role="group" aria-label="Start over">
            {#if asking}
              <span>Take out all stamps?</span>
              <Button size="sm" onclick={() => ask(false)}>Keep them</Button>
              <Button
                size="sm"
                variant="danger"
                onclick={() => {
                  asking = false;
                  onclear();
                  heading?.focus();
                }}>Take them out</Button
              >
            {:else}
              <Button size="sm" variant="ghost" onclick={() => ask(true)}>Start over</Button>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  {/if}
</div>
