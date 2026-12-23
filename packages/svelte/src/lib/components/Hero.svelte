<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { HeadingLevel } from '../types.js';
  import { getWorldPage } from '../internal/world-page.js';
  import { cx } from '../utils.js';

  interface Props extends HTMLAttributes<HTMLElement> {
    title: string;
    description?: string;
    /** Above the title: breadcrumbs, a date, a category. */
    lead?: Snippet;
    actions?: Snippet;
    /**
     * Fills the band behind the text — a `Terrain`, a photo. On a phone it moves below the text
     * instead, so the two never fight for the same space.
     */
    media?: Snippet;
    /** `full` fills the first screen, `md` suits a landing page and `sm` heads an inner page. */
    size?: 'sm' | 'md' | 'full';
    /** `cover` darkens the media behind the text. Use it for photos. */
    mediaStyle?: 'plain' | 'cover';
    /** `stacked` keeps the media below the text at every width, for a hero in a narrow column. */
    layout?: 'beside' | 'stacked';
    headingLevel?: HeadingLevel;
    class?: string;
    ref?: HTMLElement | null;
  }

  let {
    title,
    description,
    lead,
    actions,
    media,
    size = 'md',
    mediaStyle = 'plain',
    layout = 'beside',
    headingLevel = 1,
    class: className,
    ref = $bindable(null),
    ...rest
  }: Props = $props();

  /** Beside the islands, a drawing of one is in the way. A photo still says something. */
  const inWindow = Boolean(getWorldPage());
  const plain = $derived(inWindow && mediaStyle !== 'cover');
</script>

<section
  bind:this={ref}
  class={cx(
    'ldt-hero',
    plain ? 'ldt-hero--window' : `ldt-hero--${size}`,
    mediaStyle === 'cover' && 'ldt-hero--cover',
    layout === 'stacked' && !plain && 'ldt-hero--stacked',
    className
  )}
  {...rest}
>
  {#if media && !plain}<div class="ldt-hero__media">
      {@render media()}
    </div>{/if}
  <div class="ldt-hero__inner">
    <div class="ldt-hero__text">
      {#if lead}<div class="ldt-hero__lead">{@render lead()}</div>{/if}
      <svelte:element this={`h${headingLevel}`} class="ldt-hero__title">{title}</svelte:element>
      {#if description}<p class="ldt-hero__description">{description}</p>{/if}
      {#if actions}<div class="ldt-hero__actions">{@render actions()}</div>{/if}
    </div>
  </div>
</section>
