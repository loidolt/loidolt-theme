<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '../components/Button.svelte';

  /** How to get around, for someone who is here for the first time. Asks for nothing. */
  interface Props {
    /** The whole world, in which people do what the tips say. */
    world: HTMLElement | null;
    /**
     * Where they are: among all islands, reading a page, or out visiting and travelling, which
     * shows that they know how.
     */
    at: 'home' | 'page' | 'out';
    /** Whether they use the keyboard. */
    keys: boolean;
    /** Whether the tips are open. */
    open?: boolean;
  }

  let { world, at, keys, open = $bindable(false) }: Props = $props();

  const uid = $props.id();
  const MET = 'loidolt-world-met';
  let done = $state({ look: false, closer: false });

  function recall() {
    try {
      return localStorage.getItem(MET) === 'yes';
    } catch {
      return false;
    }
  }
  function remember() {
    met = true;
    try {
      localStorage.setItem(MET, 'yes');
    } catch {
      // Then the tips are there again next time.
    }
  }
  let met = $state(recall());
  /** Whether someone asked for the tips again. */
  let asked = $state(false);
  const shown = $derived(at === 'home' && (asked || !met));
  $effect(() => void (open = shown));

  /** Whether they had the tips in front of them when they left. */
  let seen = false;
  $effect(() => {
    const now = at;
    untrack(() => {
      if (now === 'home') return void (seen = true);
      // Closing a page leads to its building, which nobody found on the islands.
      if (now === 'out' && seen) remember();
      seen = asked = false;
    });
  });
  function toggle() {
    done = { look: false, closer: false };
    asked = !shown;
    if (!asked) remember();
  }

  /** How far a drag goes before it has moved the view, in pixels. */
  const FAR = 40;
  $effect(() => {
    if (!world || !shown) return;
    // Only for these listeners; nothing shows it.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const fingers = new Map<number, { x: number; y: number }>();
    const down = (event: PointerEvent) => {
      if ((event.target as Element).closest('.ldt-world__canvas, .ldt-world__labels')) {
        fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      }
    };
    const move = (event: PointerEvent) => {
      const from = fingers.get(event.pointerId);
      if (!from || Math.hypot(event.clientX - from.x, event.clientY - from.y) < FAR) return;
      if (fingers.size > 1) done.closer = true;
      else done.look = true;
    };
    const up = (event: PointerEvent) => fingers.delete(event.pointerId);
    const wheel = (event: WheelEvent) => {
      if (event.deltaY < 0 && (event.target as Element).closest('.ldt-world__canvas')) {
        done.closer = true;
      }
    };
    // The buttons do the same for who can't drag or scroll.
    const click = (event: MouseEvent) => {
      const name = (event.target as Element).closest('[data-does]')?.getAttribute('data-does');
      if (name === 'look' || name === 'closer') done[name] = true;
    };
    const on = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up };
    const listeners = Object.entries({ ...on, wheel, click }) as [string, (event: Event) => void][];
    for (const [name, listener] of listeners) {
      world.addEventListener(name, listener, { capture: true, passive: true });
    }
    return () => {
      for (const [name, listener] of listeners) world.removeEventListener(name, listener, true);
    };
  });
</script>

{#snippet tip(did: boolean, mouse: string, touch: string, d: string)}
  <li data-done={did ? '' : undefined}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={did ? 'M5 12.5l4.5 4.5L19 7' : d} /></svg>
    <span>
      <span class="ldt-world__mouse">{mouse}</span>
      <span class="ldt-world__touch">{touch}</span>
      {#if did}<span class="ldt-sr-only">(done)</span>{/if}
    </span>
  </li>
{/snippet}

<Button
  size="sm"
  variant="ghost"
  aria-expanded={shown}
  aria-controls={`${uid}-tips`}
  onclick={toggle}
>
  {shown ? 'Hide the tips' : 'Show the tips'}
</Button>
<div id={`${uid}-tips`} class="ldt-world__tips" hidden={!shown}>
  <ul>
    {@render tip(
      done.look,
      'Drag to look around',
      'Drag to look around',
      'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4'
    )}
    {@render tip(
      done.closer,
      'Scroll to come closer',
      'Pinch to come closer',
      'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.2 15.2 20 20M10.5 7.5v6M7.5 10.5h6'
    )}
    {@render tip(
      false,
      'Press an island to visit it',
      'Tap an island to visit it',
      'M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11M12 7.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4'
    )}
  </ul>
  <p class={keys ? undefined : 'ldt-sr-only'}>
    By keyboard, Tab goes from name to name, Enter visits, and Escape goes back.
  </p>
</div>
