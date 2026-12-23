<script lang="ts" generics="Item extends DescriptionItem">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { DescriptionItem } from '../types.js';
  import { cx } from '../utils.js';

  interface Props extends Omit<HTMLAttributes<HTMLDListElement>, 'children'> {
    /** What is known about one thing, in reading order. */
    items: Item[];
    /** `stacked` puts each value under its term; `inline` puts them side by side. */
    layout?: 'stacked' | 'inline';
    /** Draws a value in place of its text — badges, a status, several links. */
    value?: Snippet<[Item]>;
    class?: string;
    ref?: HTMLDListElement | null;
  }

  let {
    items,
    layout = 'stacked',
    value,
    class: className,
    ref = $bindable(null),
    ...rest
  }: Props = $props();
</script>

<dl
  bind:this={ref}
  class={cx(
    'ldt-description-list',
    layout === 'inline' && 'ldt-description-list--inline',
    className
  )}
  {...rest}
>
  {#each items as item (item.term)}
    <div class="ldt-description-list__item">
      <dt class="ldt-description-list__term">{item.term}</dt>
      <dd class="ldt-description-list__value">
        {#if value}{@render value(item)}{:else if item.href}<a href={item.href}
            >{item.description}</a
          >{:else}{item.description}{/if}
      </dd>
    </div>
  {/each}
</dl>
