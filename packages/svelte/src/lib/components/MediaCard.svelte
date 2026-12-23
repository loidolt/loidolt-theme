<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAnchorAttributes } from 'svelte/elements';
  import type { HeadingLevel } from '../types.js';
  import { cx } from '../utils.js';

  interface Props extends Omit<HTMLAnchorAttributes, 'children' | 'class' | 'media' | 'title'> {
    href: string;
    title: string;
    description?: string;
    /** One quiet line under the title: a category, a date, a place. */
    meta?: string;
    /** The picture: an `img`, a `Terrain`, a video. It fills the frame. */
    media: Snippet;
    /** Over the picture's top corner, such as a `Badge`. */
    badge?: Snippet;
    /** Frame of the picture, as a CSS aspect ratio. */
    ratio?: string;
    /** `wide` puts a large picture beside the text once there is room. */
    layout?: 'stacked' | 'wide';
    /** `contain` leaves air around a cut-out object; `cover` fills the frame. */
    fit?: 'cover' | 'contain';
    /** Gives the picture this `view-transition-name`, to carry it into the page it opens. */
    transitionName?: string;
    headingLevel?: HeadingLevel;
    class?: string;
    ref?: HTMLAnchorElement | null;
  }

  let {
    href,
    title,
    description,
    meta,
    media,
    badge,
    ratio = '4 / 3',
    layout = 'stacked',
    fit = 'cover',
    transitionName,
    headingLevel = 3,
    class: className,
    ref = $bindable(null),
    ...rest
  }: Props = $props();
</script>

<!-- A link led by its picture. `Card` frames content; this one gets out of the picture's way. -->
<a
  bind:this={ref}
  {href}
  class={cx('ldt-media-card', layout === 'wide' && 'ldt-media-card--wide', className)}
  {...rest}
>
  <span
    class={cx('ldt-media-card__frame', fit === 'contain' && 'ldt-media-card__frame--contain')}
    style:aspect-ratio={ratio}
    style:view-transition-name={transitionName}
  >
    <span class="ldt-media-card__media">{@render media()}</span>
    {#if badge}<span class="ldt-media-card__badge">{@render badge()}</span>{/if}
  </span>
  <span class="ldt-media-card__text">
    <svelte:element this={`h${headingLevel}`} class="ldt-media-card__title">
      {title}
      <svg class="ldt-media-card__arrow" viewBox="0 0 24 24" aria-hidden="true"
        ><path d="M5 12h14m-6-6 6 6-6 6" /></svg
      >
    </svelte:element>
    {#if meta}<span class="ldt-media-card__meta">{meta}</span>{/if}
    {#if description}<span class="ldt-media-card__description">{description}</span>{/if}
  </span>
</a>
