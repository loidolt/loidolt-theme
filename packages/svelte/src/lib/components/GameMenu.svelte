<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { GameMenuGroup } from '../types.js';
  import { cx } from '../utils.js';

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'title'> {
    /** What a button elsewhere opens it by, such as the one an `IslandWorld` shows for `menuId`. */
    id: string;
    title: string;
    /** Links in groups, each under its own small heading. */
    groups?: GameMenuGroup[];
    /** Below the links: settings, a form to sign out. */
    children?: Snippet;
    /** Name of the button. */
    label?: string;
    /** Off where another button opens it. */
    trigger?: boolean;
    closeLabel?: string;
    class?: string;
    ref?: HTMLDivElement | null;
  }

  let {
    id,
    title,
    groups = [],
    children,
    label = 'Menu',
    trigger = true,
    closeLabel = 'Close the menu',
    class: className,
    ref = $bindable(null),
    ...rest
  }: Props = $props();

  let heading = $state<HTMLElement | null>(null);

  // Opening and closing is the browser's own, so it also works before or without scripts.
  function ontoggle(event: ToggleEvent) {
    if (event.newState === 'open') heading?.focus({ preventScroll: true });
  }
  function onclick(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    if ((event.target as Element).closest('a')) ref?.hidePopover?.();
  }
</script>

<!-- The one menu of a full-screen, game-like page: where to go, settings and the account. -->
{#if trigger}
  <button type="button" class="ldt-game-menu-button" popovertarget={id}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
    <span>{label}</span>
  </button>
{/if}
<div
  bind:this={ref}
  {id}
  popover="auto"
  role="dialog"
  tabindex="-1"
  aria-labelledby={`${id}-title`}
  class={cx('ldt-game-menu', className)}
  {ontoggle}
  {onclick}
  {...rest}
>
  <div class="ldt-game-menu__head">
    <h2 id={`${id}-title`} class="ldt-game-menu__title" tabindex="-1" bind:this={heading}>
      {title}
    </h2>
    <button
      type="button"
      class="ldt-game-menu__close"
      aria-label={closeLabel}
      popovertarget={id}
      popovertargetaction="hide"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  </div>
  {#each groups as group (group.label)}
    <nav aria-label={group.label}>
      <p class="ldt-game-menu__label" aria-hidden="true">{group.label}</p>
      <ul>
        {#each group.items as item (item.href)}
          <li>
            <a
              href={item.href}
              aria-current={item.current ? 'page' : undefined}
              data-accent={item.tint}
              data-sveltekit-reload={item.reload ? '' : undefined}>{item.label}</a
            >
          </li>
        {/each}
      </ul>
    </nav>
  {/each}
  {#if children}<div class="ldt-game-menu__more">{@render children()}</div>{/if}
</div>
