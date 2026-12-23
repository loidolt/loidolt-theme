<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { cx } from '../utils.js';

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
    /** The large closing line: a name, an invitation. */
    title: string;
    /** Makes the closing line a link. */
    href?: string;
    description?: string;
    /** Links to the site's pages. */
    navigation?: Snippet;
    navLabel?: string;
    /** The last row: copyright, related sites. */
    legal?: Snippet;
    class?: string;
    ref?: HTMLDivElement | null;
  }

  let {
    title,
    href,
    description,
    navigation,
    navLabel = 'Footer',
    legal,
    class: className,
    ref = $bindable(null),
    ...rest
  }: Props = $props();
</script>

<!-- Goes in AppShell's `footer` slot, which supplies the landmark. -->
<div bind:this={ref} class={cx('ldt-site-footer', className)} {...rest}>
  <div class="ldt-site-footer__inner">
    <div class="ldt-site-footer__main">
      <p class="ldt-site-footer__title">
        {#if href}<a {href}
            >{title}<svg viewBox="0 0 24 24" aria-hidden="true"
              ><path d="M5 12h14m-6-6 6 6-6 6" /></svg
            ></a
          >{:else}{title}{/if}
      </p>
      {#if description}<p class="ldt-site-footer__description">{description}</p>{/if}
    </div>
    {#if navigation}<nav class="ldt-site-footer__nav" aria-label={navLabel}>
        {@render navigation()}
      </nav>{/if}
    {#if legal}<div class="ldt-site-footer__legal">{@render legal()}</div>{/if}
  </div>
</div>
