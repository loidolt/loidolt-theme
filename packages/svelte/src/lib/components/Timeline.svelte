<script lang="ts" generics="Item extends TimelineItem">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { HeadingLevel, TimelineItem } from '../types.js';
  import { cx } from '../utils.js';

  interface Props extends Omit<HTMLAttributes<HTMLOListElement>, 'children'> {
    /** In reading order, usually newest first. */
    items: Item[];
    /** Extra content under an item's description: badges, a picture. */
    children?: Snippet<[Item]>;
    headingLevel?: HeadingLevel;
    class?: string;
    ref?: HTMLOListElement | null;
  }

  let {
    items,
    children,
    headingLevel = 3,
    class: className,
    ref = $bindable(null),
    ...rest
  }: Props = $props();
</script>

<ol bind:this={ref} class={cx('ldt-timeline', className)} {...rest}>
  {#each items as item (item.id)}
    <li class={cx('ldt-timeline__item', item.current && 'ldt-timeline__item--current')}>
      <p class="ldt-timeline__when">{item.when ?? ''}</p>
      <div class="ldt-timeline__body">
        <svelte:element this={`h${headingLevel}`} class="ldt-timeline__title">
          {#if item.href}<a href={item.href}>{item.title}</a>{:else}{item.title}{/if}
        </svelte:element>
        {#if item.meta}<p class="ldt-timeline__meta">{item.meta}</p>{/if}
        {#if item.description}<p class="ldt-timeline__description">{item.description}</p>{/if}
        {#if children}{@render children(item)}{/if}
      </div>
    </li>
  {/each}
</ol>
