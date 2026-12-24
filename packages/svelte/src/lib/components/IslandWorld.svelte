<script lang="ts">
  import { tick, untrack, type Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { observeColorScheme } from '../token-colors.svelte.js';
  import type {
    WorldHoliday,
    WorldIsland,
    WorldLocation,
    WorldPlace,
    WorldTravel,
    WorldVehicle,
    WorldWeather,
  } from '../types.js';
  import { cx } from '../utils.js';
  import { createWorldSound, type WorldSound } from '../world-sound.js';
  import type { WorldHall } from '../world-hall.js';
  import { createWorldStage, type WorldStage } from '../world-stage.js';
  import { MOST_ITEMS } from '../world-places.js';
  import { newsOf } from '../world-news.js';
  import {
    dayAt,
    HOLIDAY_NAMES,
    holidayOn,
    usualWeather,
    yearAhead,
    type YearStop,
  } from '../world-seasons.js';
  import { readWeather, WEATHERS } from '../world-weather.js';
  import Button from './Button.svelte';
  import { setWorldPage } from '../internal/world-page.js';
  import IconButton from './IconButton.svelte';
  import { planHall } from '../world-hall-plan.js';
  import IslandWorldHall from '../internal/IslandWorldHall.svelte';
  import IslandWorldHelm from '../internal/IslandWorldHelm.svelte';
  import IslandWorldTips from '../internal/IslandWorldTips.svelte';
  import AdventureBookButton from '../internal/AdventureBookButton.svelte';
  import Spinner from './Spinner.svelte';

  interface Props extends Omit<HTMLAttributes<HTMLElement>, 'children' | 'title'> {
    /** The islands. The first lies in the middle, the others around it. */
    islands: WorldIsland[];
    /**
     * What is being visited: `island`, `island/place` or `island/place/item`. Nothing shows all
     * islands. Keep it in the address.
     */
    visiting?: string | null;
    title: string;
    /** What the way back to the view of all islands is called. */
    allLabel?: string;
    description?: string;
    /**
     * The most useful page for someone who would rather not travel, such as a list of everything.
     * A button on the view of all islands, there before the islands are.
     */
    shortcut?: { href: string; label: string };
    /** Address of a visit. Null is the view of all islands. */
    hrefFor: (path: string | null) => string;
    /** Lets people steer a boat or a small plane between the islands. */
    vehicles?: boolean;
    /** Whose time of day it is on the islands. Without one, time passes as people travel. */
    location?: WorldLocation | null;
    /** The weather on the islands. It can change at any time. */
    weather?: WorldWeather | null;
    /** The holidays that the islands are decorated for, by the date at the `location`. */
    holidays?: WorldHoliday[];
    /** Shown behind the islands until they are there. */
    fallback?: Snippet;
    /**
     * A page to read without leaving the islands. It opens beside what is being visited, so
     * `visiting` says where it belongs. Closing it leads to the address of that visit.
     */
    reading?: Snippet;
    /** Tells one page from the next, such as its address. */
    readingKey?: string;
    /** Leaves the islands out while a page is open, so that the page is there sooner. */
    readingOnly?: boolean;
    /** `id` of a `GameMenu`. Shows the button that opens it. */
    menuId?: string;
    /** `id` of an `AdventureBook`. Shows the button that opens it, next to the one of the menu. */
    bookId?: string;
    /**
     * Called twice a second while someone steers, for whoever keeps a log, and with null when they
     * leave the helm.
     */
    ontravel?: (travel: WorldTravel | null) => void;
    /** Called when the boat or the plane has docked at an island. */
    ondock?: (island: string, vehicle: WorldVehicle) => void;
    class?: string;
    ref?: HTMLElement | null;
  }

  let {
    islands,
    visiting = null,
    title,
    allLabel = 'All islands',
    description,
    shortcut,
    hrefFor,
    vehicles = true,
    location = null,
    weather = null,
    holidays = [],
    fallback,
    reading,
    readingKey = '',
    readingOnly = false,
    menuId,
    bookId,
    ontravel,
    ondock,
    class: className,
    ref = $bindable(null),
    ...rest
  }: Props = $props();

  const uid = $props.id();
  const TURN = Math.PI / 8;

  let status = $state<'loading' | 'ready' | 'error'>('loading');
  let stage = $state.raw<WorldStage | null>(null);
  /** The inside of a place with areas, while someone is in it. */
  let hall = $state.raw<WorldHall | null>(null);
  let labels = $state<HTMLElement | null>(null);
  let overlay = $state<HTMLElement | null>(null);
  let heading = $state<HTMLElement | null>(null);
  /** Takes people to where they pressed in the picture, like any other link. */
  let guide = $state<HTMLAnchorElement | null>(null);
  let helm = $state<IslandWorldHelm | null>(null);
  /** Path of what is under the pointer or has the focus. */
  let hovered = $state<string | null>(null);
  let vehicle = $state<WorldVehicle | null>(null);
  /** The island whose dock is close. */
  let near = $state<string | null>(null);
  let paused = $state(false);
  let announced = $state('');
  /** Whether the tips for a first visit are open. */
  let welcome = $state(false);

  interface Stop {
    path: string;
    name: string;
    description?: string;
    /** There is something new there. */
    fresh?: boolean;
  }
  /** What is being visited, from the island inwards. Anything unknown leads to what is around it. */
  const found = $derived.by(() => {
    const [islandId, placeId, itemId] = visiting?.split('/') ?? [];
    const island = islands.find(({ id }) => id === islandId);
    const place = island?.places.find(({ id }) => id === placeId);
    const item = place?.items?.find(({ id }) => id === itemId);
    return { island, place, item };
  });
  const island = $derived(found.island);
  /** A place that people go into, rather than one that opens up. */
  const walkIn = $derived(
    found.place?.areas?.length && found.place.items?.length ? found.place : null
  );
  const islandStops = $derived(
    islands.map((each): Stop => {
      const { id, name, description } = each;
      return { path: id, name, description, fresh: newsOf(each).length > 0 };
    })
  );
  /** What is new on the island someone is on. A new island is new as a whole. */
  const news = $derived(island && !island.isNew ? newsOf(island) : []);
  const placeStops = $derived(
    (island?.places ?? []).map(({ id, label, description, isNew, items }): Stop => ({
      path: `${island!.id}/${id}`,
      name: label,
      description,
      fresh: isNew || items?.some((item) => item.isNew),
    }))
  );
  /** In a hall, in the order in which people walk past them. */
  const itemsInside = $derived.by(() => {
    const items = found.place?.items ?? [];
    if (!walkIn) return items;
    return planHall(items, walkIn.areas!).spots.map(({ index }) => items[index]);
  });
  const itemStops = $derived(
    itemsInside.map(({ id, label, description, isNew }): Stop => ({
      path: `${island!.id}/${found.place!.id}/${id}`,
      name: label,
      description,
      fresh: isNew,
    }))
  );
  const path = $derived(
    [found.island?.id, found.place?.id, found.item?.id].filter(Boolean).join('/') || null
  );
  const parent = $derived(path?.includes('/') ? path.slice(0, path.lastIndexOf('/')) : null);
  /** Everything on the same level as what is being visited. */
  const siblings = $derived(found.item ? itemStops : found.place ? placeStops : islandStops);
  const at = $derived(siblings.findIndex((each) => each.path === path));
  const current = $derived(path ? siblings[at] : { path: '', name: title, description });
  const trail = $derived(
    [
      { path: null, name: allLabel },
      islandStops.find((each) => each.path === found.island?.id),
      placeStops.find((each) => each.path === `${found.island?.id}/${found.place?.id}`),
    ].slice(0, path?.split('/').length ?? 0) as Array<{ path: string | null; name: string }>
  );
  /** The island that an open page belongs to. */
  const around = $derived({ path: island?.id ?? null, name: island?.name ?? allLabel });
  /** Labels in the picture: what lies ahead first, then what is beside it. In a hall, it has them. */
  const ahead = $derived(!path ? islandStops : walkIn ? [] : found.place ? itemStops : placeStops);
  const beside = $derived(
    (found.place ? placeStops : island ? islandStops : []).filter(
      (each) => each.path !== path && !path?.startsWith(`${each.path}/`)
    )
  );
  const action = $derived.by(() => {
    if (!path) return shortcut ? { href: shortcut.href, text: shortcut.label, of: '' } : null;
    if (found.item) return { href: found.item.href, text: 'Read about it', of: found.item.label };
    if (found.place) {
      const { href, label, action = `Open ${label}` } = found.place;
      return { href, text: action, of: '' };
    }
    if (island?.href) {
      const { href, name, action = `Open ${name}'s site` } = island;
      return { href, text: action, of: '' };
    }
    return null;
  });
  const reload = $derived(island?.external ? '' : undefined);

  const driving = $derived(vehicle !== null && !path);
  const nearby = $derived(islands.find(({ id }) => id === near) ?? null);

  const open = $derived(Boolean(reading));
  const asleep = $derived(open && readingOnly);
  /** The model next to an open page, which people can turn there. */
  const inspected = $derived(open ? found.item?.model : undefined);
  setWorldPage({
    get model() {
      return inspected;
    },
  });
  $effect(() => stage?.inspect(Boolean(inspected)));
  /** What people see: the islands, or the hall that covers them. */
  const view = $derived(hall ?? stage);
  $effect(() => {
    const covered = hall && stage;
    if (!covered) return;
    covered.setPace(0);
    return () => covered.setPace(Infinity);
  });
  let sheet = $state<HTMLElement | null>(null);
  /** The part of the picture above a page on a narrow screen. */
  let strip = $state<HTMLElement | null>(null);

  /** Every visit can bring the same islands as new objects; only a real change builds them anew. */
  const content = $derived(JSON.stringify([islands, location, holidays]));
  /** On the islands, a hall is a building like any other, with a few plain things behind its door. */
  const outside = (each: WorldPlace): WorldPlace =>
    each.areas?.length && each.items
      ? {
          ...each,
          items: each.items
            .slice(0, MOST_ITEMS)
            .map(({ model: _model, poster: _poster, image: _image, ...item }) => item),
        }
      : each;
  const mount = (node: HTMLDivElement) => {
    void content;
    return untrack(() => build(node));
  };

  function build(node: HTMLDivElement) {
    let closed = false;
    shown = drifted = undefined;
    vehicle = null;
    let created: WorldStage | undefined;
    let unobserve: (() => void) | undefined;
    status = 'loading';
    paused = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    createWorldStage(node, {
      islands: islands.map((each) => ({ ...each, places: each.places.map(outside) })),
      labels: () => labels,
      location,
      holidays,
      calm: paused,
      onpick: (next) => go(next),
      ondrift: (next) => {
        // Making room for a page moves the view as well.
        if (open) strayed = true;
        else go(next, true);
      },
      onboard: (next) => vehicles && drive(next),
      onnear: (id) => (near = id),
      ondock: (id) => {
        if (vehicle) ondock?.(id, vehicle);
        go(id);
      },
      onhover: (next) => (hovered = next),
    })
      .then((next) => {
        if (closed) return next.destroy();
        created = next;
        stage = next;
        status = 'ready';
        unobserve = observeColorScheme(() => next.recolor());
      })
      .catch(() => {
        if (!closed) status = 'error';
      });
    return () => {
      closed = true;
      unobserve?.();
      created?.destroy();
      stage = null;
    };
  }

  let strayed = false;
  /** Where the view already is, while the page catches up with it. */
  let drifted: string | null | undefined;
  /** Going back in the browser takes a moment, in which someone can have moved on. */
  let returning = false;
  /** Follows a link, so that whatever routes the page handles this as well. */
  function go(next: string | null, drifting = false) {
    if (!guide) return;
    drifted = drifting ? next : undefined;
    guide.href = hrefFor(next);
    if (drifting && cameFrom(guide.href)) {
      returning = true;
      return history.back();
    }
    // Moving the view is not worth a step back in the browser.
    guide.toggleAttribute('data-sveltekit-replacestate', drifting);
    guide.click();
  }

  /** Whether the browser's back button leads to this address, where browsers tell. */
  function cameFrom(href: string) {
    const { navigation } = window as unknown as {
      navigation?: { entries(): Array<{ url: string }>; currentEntry?: { index: number } };
    };
    const index = navigation?.currentEntry?.index ?? 0;
    return index > 0 && navigation!.entries()[index - 1]?.url === href;
  }

  /** A name that is held down. */
  let held: { x: number; y: number; id: number; dragged: boolean } | null = null;
  const canvas = () => ref?.querySelector('canvas');
  function onpointerdown({ clientX: x, clientY: y, pointerId: id }: PointerEvent) {
    held = { x, y, id, dragged: false };
  }
  function onpointermove(event: PointerEvent) {
    if (!held || held.dragged || event.pointerId !== held.id || event.buttons === 0) return;
    const { x, y } = held;
    const far = Math.hypot(event.clientX - x, event.clientY - y);
    if (far < (event.pointerType === 'mouse' ? 5 : 9)) return;
    held.dragged = true;
    hovered = null;
    // From here on the picture has the pointer.
    const { pointerId, pointerType } = event;
    const start = { clientX: x, clientY: y, pointerId, pointerType, buttons: 1 };
    canvas()?.dispatchEvent(new PointerEvent('pointerdown', start));
  }

  let pressed = { x: 0, y: 0 };

  let shown: string | null | undefined;
  $effect(() => {
    const next = path;
    if (!stage) return;
    if (drifted !== undefined && drifted !== next) {
      const later = drifted;
      if (returning) untrack(() => go(later, true));
      returning = false;
      return;
    }
    returning = false;
    const drifting = drifted !== undefined;
    drifted = undefined;
    const first = shown === undefined;
    if (shown === next && !first) return;
    // Someone who came straight to a page is reading it.
    const quiet = first || open;
    shown = next;
    hovered = null;
    stage.visit(untrack(() => (walkIn ? `${found.island!.id}/${walkIn.id}` : next)));
    if (vehicle && next) {
      // Ashore. The boat or the plane waits at the dock.
      vehicle = null;
      stage.drive(null);
    }
    if (quiet) return;
    if (drifting) announced = untrack(() => current.name);
    else if (untrack(() => driving)) helm?.focus();
    // The link that was followed is gone; carry on reading from the new heading.
    else void tick().then(() => heading?.focus());
  });
  $effect(() => stage?.highlight(hovered));

  /** The page that was open before, or none. Undefined until something has been shown. */
  let read: string | null | undefined;
  $effect(() => {
    const next = open ? readingKey : null;
    if (next === read) return;
    const before = read;
    read = next;
    if (before === undefined) return;
    untrack(() => {
      hovered = null;
      if (next === null) {
        if (strayed) stage?.visit(path);
        strayed = false;
        void tick().then(() => heading?.focus({ preventScroll: true }));
        return;
      }
      if (vehicle) {
        vehicle = null;
        stage?.drive(null);
      }
      // Reading goes on from the page's own heading.
      void tick().then(() => {
        const title = sheet?.querySelector<HTMLElement>('h1');
        if (!title) return;
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      });
    });
  });

  /** How many frames a second are enough for what someone only sees from the corner of an eye. */
  const ASIDE = 30;
  /** Makes room for the page, and stops drawing what it covers. */
  $effect(() => {
    const drawn = view;
    const page = sheet;
    if (!drawn) return;
    if (!open || !page || !strip) return drawn.setPace(Infinity);
    const above = strip;
    const read = () => {
      const { offsetWidth: width } = page.parentElement!;
      const { clientHeight: height } = ref!.querySelector('.ldt-world__canvas')!;
      const narrow = above.offsetHeight > 0;
      drawn.setMargins({
        left: 0,
        right: narrow ? 0 : width - page.offsetLeft,
        top: 0,
        bottom: narrow ? Math.max(0, height - above.offsetHeight) : 0,
        taken: [],
      });
      if (!narrow) drawn.setPace(ASIDE);
    };
    const sizes = new ResizeObserver(read);
    for (const each of [ref!, above]) sizes.observe(each);
    const sight = new IntersectionObserver(([entry]) => {
      if (above.offsetHeight > 0) drawn.setPace(entry.isIntersecting ? ASIDE : 0);
    });
    sight.observe(above);
    read();
    return () => {
      sizes.disconnect();
      sight.disconnect();
    };
  });

  /** Closes the page. Goes back where that leads to the same place, so that no step is added. */
  function close(event?: MouseEvent) {
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey)) return;
    drifted = undefined;
    const href = new URL(hrefFor(path), window.location.href).href;
    if (cameFrom(href)) {
      event?.preventDefault();
      history.back();
    } else if (!event) go(path);
  }

  const starters = $state<Record<WorldVehicle, HTMLButtonElement | HTMLAnchorElement | null>>({
    boat: null,
    plane: null,
  });
  function drive(next: WorldVehicle | null) {
    const before = vehicle;
    vehicle = next;
    stage?.drive(next);
    if (next) speaker?.wake();
    if (next && path) go(null);
    else if (next) void tick().then(() => helm?.focus());
    else if (before) void tick().then(() => starters[before]?.focus({ preventScroll: true }));
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || !(driving || path || open)) return;
    const { target } = event;
    // Something is open on top of it, which this key closes.
    const covered = [
      ...document.querySelectorAll('dialog[open], [role="dialog"], [role="menu"]'),
    ].some((each) => !each.hasAttribute('popover') || each.matches(':popover-open'));
    if (open) {
      // Not what someone is writing, or a picture that is open on top of the page.
      const writing =
        target instanceof HTMLElement &&
        target.matches('input, textarea, select, [contenteditable]');
      if (!writing && !covered) close();
      return;
    }
    if (covered) return;
    // Not while something else on the page has the keyboard, such as an open menu.
    if (target !== document.body && !(target instanceof Node && ref?.contains(target))) return;
    if (driving) drive(null);
    else go(parent);
  }

  const SOUND = 'loidolt-world-sound';
  /** Whether the islands can be heard. Remembered, where the browser allows it. */
  let sound = $state(true);
  let speaker = $state.raw<WorldSound | null>(null);
  $effect(() => {
    const drawn = stage;
    if (!drawn) return;
    try {
      sound = localStorage.getItem(SOUND) !== 'no';
    } catch {
      // Then it only lasts for this visit.
    }
    const made = createWorldSound(
      () => drawn.hear(),
      untrack(() => sound)
    );
    speaker = made;
    return () => {
      speaker = null;
      made.destroy();
    };
  });
  // Whoever reads a page gets to do so in silence.
  $effect(() => speaker?.setQuiet(open));
  /**
   * Browsers allow sound once someone has pressed something. The keyboard only starts it at the
   * helm: it would talk over a screen reader.
   */
  const listen = (node: HTMLElement) => {
    const onpress = (event: MouseEvent) => event.detail > 0 && speaker?.wake();
    const onup = () => speaker?.wake();
    node.addEventListener('pointerup', onup, true);
    node.addEventListener('click', onpress, true);
    return () => {
      node.removeEventListener('pointerup', onup, true);
      node.removeEventListener('click', onpress, true);
    };
  };
  function setSound(next: boolean) {
    sound = next;
    speaker?.setOn(next);
    speaker?.wake();
    try {
      localStorage.setItem(SOUND, next ? 'yes' : 'no');
    } catch {
      // Then it only lasts for this visit.
    }
  }

  /** What someone tries out instead of the real time and weather. */
  let trial = $state<{ time?: string; weather?: number; day?: YearStop }>({});
  const trying = $derived(
    [
      trial.day?.name,
      trial.time,
      trial.weather === undefined ? undefined : WEATHERS[trial.weather].name,
    ]
      .filter(Boolean)
      .join(', ')
  );
  function live() {
    trial = {};
    stage?.live();
    // The button that was pressed is gone.
    void tick().then(() => later?.focus({ preventScroll: true }));
  }
  let later = $state<HTMLButtonElement | null>(null);
  $effect(() => {
    const { weather: tried, day } = trial;
    if (tried !== undefined) stage?.setWeather(WEATHERS[tried].weather);
    // Today's snow says nothing about July.
    else if (day) stage?.setWeather(usualWeather(day.time, location?.latitude));
    else stage?.setWeather(readWeather(weather));
  });
  /** Goes on to the next season or holiday in the year, and round. */
  function turnYear() {
    const stops = yearAhead(Date.now(), location ? holidays : [], location?.latitude);
    const next = stops.find(({ time }) => time > (trial.day?.time ?? 0)) ?? stops[0];
    trial = { ...trial, day: next };
    stage?.setDay(next.time);
  }

  /** What a knot is in the world's units a second, and in miles an hour. */
  const KNOTS = { boat: 0.81, plane: 0.869 };
  $effect(() => {
    const [drawn, steered] = [stage, vehicle];
    if (!drawn || !steered || !driving || !ontravel) return;
    const ticking = setInterval(() => {
      const [flown, sailed] = [drawn.reading(), drawn.log()];
      ontravel?.({
        vehicle: steered,
        near,
        cove: drawn.cove(),
        speed: flown ? flown.airspeed * KNOTS.plane : Math.abs(sailed?.speed ?? 0) * KNOTS.boat,
        altitude: flown?.altitude ?? 0,
        motor: sailed?.motor ?? false,
        mishap: flown?.mishap ?? false,
        night: drawn.darkness(),
        weather:
          trial.weather === undefined ? readWeather(weather) : WEATHERS[trial.weather].weather,
      });
    }, 500);
    return () => {
      clearInterval(ticking);
      ontravel?.(null);
    };
  });

  /** The time at the location. Only known in the browser: a page can come from a cache. */
  let time = $state('');
  /** The holiday that the islands are decorated for. */
  let holiday = $state('');
  $effect(() => {
    if (!location) return;
    const { timeZone } = location;
    const kept = holidays;
    const tell = () => {
      time = new Date().toLocaleTimeString('en-US', {
        timeZone,
        hour: 'numeric',
        minute: '2-digit',
      });
      const today = holidayOn(dayAt(Date.now(), timeZone), kept);
      holiday = today ? HOLIDAY_NAMES[today] : '';
    };
    tell();
    const ticking = setInterval(tell, 10_000);
    return () => clearInterval(ticking);
  });

  /** Tells the stage what covers the picture, so that it centres things in the rest of it. */
  const measure = (node: HTMLElement) => {
    const drawn = view;
    if (!drawn) return;
    const read = () => {
      if (open) return;
      const { left, top, width, height } = node.getBoundingClientRect();
      const boxes = [...ref!.querySelectorAll<HTMLElement>('[data-covers]')].flatMap((each) => {
        const box = each.getBoundingClientRect();
        if (box.width === 0) return [];
        return { each, box: [box.left - left, box.top - top, box.right - left, box.bottom - top] };
      });
      const of = (name: string) => boxes.find(({ each }) => each.dataset.covers === name)?.box;
      const card = of('card');
      // On a phone on its side, there is more room between the thumbs than above them.
      const grips = height > 416 ? of('grips') : undefined;
      const wide = !card || card[2] - card[0] < width * 0.6;
      drawn.setMargins({
        left: card && wide ? card[2] : 0,
        right: 0,
        top: of('top')?.[3] ?? 0,
        bottom: card && !wide ? height - card[1] : grips ? height - grips[1] : 0,
        taken: boxes
          .filter(({ each }) => each.dataset.covers !== 'grips')
          .map(({ box }) => box as [number, number, number, number]),
      });
    };
    const sizes = new ResizeObserver(read);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(node);
      for (const each of ref!.querySelectorAll('[data-covers]')) sizes.observe(each);
      read();
    };
    watch();
    const parts = new MutationObserver(watch);
    parts.observe(node, { childList: true });
    // The ways out of a hall lie beside the overlay.
    parts.observe(ref!, { childList: true });
    return () => {
      sizes.disconnect();
      parts.disconnect();
    };
  };

  /** Moves the tab of an open page into view, sideways only. */
  const reveal = (node: HTMLElement) => {
    const row = node.closest('ul')!;
    row.scrollLeft = node.offsetLeft - (row.clientWidth - node.offsetWidth) / 2;
  };

  /** Whether the last thing someone used was the keyboard, so that the focus has to be seen. */
  let keys = $state(false);
  const watch = (node: HTMLElement) => {
    const onkey = () => (keys = true);
    const onpointer = () => (keys = false);
    node.addEventListener('keydown', onkey, true);
    node.addEventListener('pointerdown', onpointer, true);
    return () => {
      node.removeEventListener('keydown', onkey, true);
      node.removeEventListener('pointerdown', onpointer, true);
    };
  };
</script>

<svelte:window {onkeydown} />

{#snippet icon(d: string)}
  <svg viewBox="0 0 24 24" aria-hidden="true"><path {d} /></svg>
{/snippet}

{#snippet badge(fresh: boolean | undefined)}
  {#if fresh}{@const gap = ' '}{gap}<span class="ldt-world__new">New</span>{/if}
{/snippet}

{#snippet menu()}
  {#if menuId}
    <button type="button" class="ldt-game-menu-button" popovertarget={menuId}>
      {@render icon('M4 7h16M4 12h16M4 17h16')}<span>Menu</span>
    </button>
  {/if}
  {#if bookId}
    <AdventureBookButton id={bookId} />
  {/if}
{/snippet}

{#snippet label(each: Stop, quiet = false)}
  <li>
    <a
      class="ldt-world__label"
      draggable="false"
      data-label={each.path}
      data-island={each.path.includes('/') ? undefined : ''}
      data-quiet={quiet ? '' : undefined}
      data-keep={each.path.includes('/') ? undefined : ''}
      data-active={hovered === each.path ? '' : undefined}
      data-sveltekit-noscroll
      data-sveltekit-keepfocus
      href={hrefFor(each.path)}
      onclick={(event) => {
        // It was not pressed, but dragged to move the view.
        if (event.detail > 0 && held?.dragged) return event.preventDefault();
        drifted = undefined;
        if (!driving || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        helm?.letGo();
        stage?.sailTo(each.path);
        announced = `${vehicle === 'plane' ? 'Flying' : 'Sailing'} to ${each.name}`;
      }}
      onpointerenter={() => (hovered = each.path)}
      onpointerleave={() => (hovered = null)}
      onfocus={() => (hovered = each.path)}
      onblur={() => (hovered = null)}>{each.name}{@render badge(each.fresh)}</a
    >
  </li>
{/snippet}

{#snippet step(to: Stop | undefined, words: string, d: string)}
  {#if to}
    <a
      class="ldt-button ldt-button--ghost ldt-button--sm ldt-icon-button"
      aria-label={`${words}: ${to.name}`}
      title={to.name}
      data-sveltekit-noscroll
      data-sveltekit-keepfocus
      href={hrefFor(to.path)}
      onclick={() => (drifted = undefined)}>{@render icon(d)}</a
    >
  {/if}
{/snippet}

<section
  bind:this={ref}
  class={cx('ldt-world', className)}
  aria-labelledby={`${uid}-title`}
  data-status={status}
  data-reading={open ? '' : undefined}
  data-asleep={asleep ? '' : undefined}
  data-welcome={welcome ? '' : undefined}
  {@attach watch}
  {@attach listen}
  {...rest}
>
  {#if fallback && status !== 'error'}
    <div class="ldt-world__fallback">{@render fallback()}</div>
  {/if}
  <!-- Everything in the picture is also a link in `labels` or on the card. -->
  <!-- Pressing it leaves the focus at the helm, so that the keys go on working. -->
  {#if status !== 'error' && !asleep}
    <div
      class="ldt-world__canvas"
      aria-hidden="true"
      onmousedown={(event) => {
        if (!driving) return;
        event.preventDefault();
        helm?.focus();
        pressed = { x: event.clientX, y: event.clientY };
      }}
      onclick={({ clientX, clientY }) => {
        // Not after a drag, which only looks around.
        if (driving && Math.hypot(clientX - pressed.x, clientY - pressed.y) < 5) helm?.letGo();
      }}
      {@attach mount}
    ></div>
  {/if}
  {#if walkIn && status === 'ready' && !asleep}
    {#key `${island!.id}/${walkIn.id}`}
      <IslandWorldHall
        bind:hall
        bind:hovered
        place={walkIn}
        tint={island!.tint}
        base={`${island!.id}/${walkIn.id}`}
        item={found.item?.id ?? null}
        calm={paused}
        quiet={open}
        outlook={() => stage?.outlook()}
        {keys}
        {hrefFor}
        ongo={(next) => go(next)}
        onannounce={(words) => (announced = words)}
      />
    {/key}
  {/if}
  <a
    bind:this={guide}
    hidden
    href={hrefFor(null)}
    data-sveltekit-noscroll
    data-sveltekit-keepfocus
    tabindex="-1"
    aria-hidden="true">{title}</a
  >

  <!-- After a press on a button, the keys steer again. By keyboard, the focus stays where it is. -->
  <div
    class="ldt-world__overlay"
    role="presentation"
    bind:this={overlay}
    hidden={open}
    onclick={(event) => {
      const range = event.target instanceof HTMLInputElement;
      if (driving && event.detail > 0 && !range) helm?.focus();
    }}
    {@attach measure}
  >
    {#if menuId || bookId}
      <div class="ldt-world__menu" data-both={menuId && bookId ? '' : undefined} data-covers="menu">
        {@render menu()}
      </div>
    {/if}
    <div
      class="ldt-world__card"
      data-covers={driving ? undefined : 'card'}
      data-driving={driving || undefined}
    >
      {#if trail.length > 0}
        <nav class="ldt-world__trail" aria-label="Where you are">
          <ol>
            {#each trail as each (each.path)}
              <li>
                <a
                  data-sveltekit-noscroll
                  data-sveltekit-keepfocus
                  href={hrefFor(each.path)}
                  onclick={() => (drifted = undefined)}>{each.name}</a
                >
              </li>
            {/each}
          </ol>
        </nav>
      {/if}
      <h1
        id={`${uid}-title`}
        class="ldt-world__title"
        tabindex="-1"
        data-quiet={keys ? undefined : ''}
        bind:this={heading}
      >
        {current.name}
      </h1>
      {#if current.description}
        <p class="ldt-world__description">{current.description}</p>
      {/if}
      {#if news.length > 0 && !found.place}
        <div class="ldt-world__news">
          <h2>New here</h2>
          <ul>
            {#each news.slice(0, 3) as each (each.path)}
              <li>
                <a
                  data-sveltekit-noscroll
                  data-sveltekit-keepfocus
                  href={hrefFor(each.path)}
                  onclick={() => (drifted = undefined)}>{each.name}</a
                >
              </li>
            {/each}
          </ul>
          {#if news.length > 3}<p>and {news.length - 3} more</p>{/if}
        </div>
      {/if}
      {#if status === 'error'}
        <p class="ldt-world__description" role="status">
          The 3D islands can't be shown here, so this is all of it as a list.
        </p>
      {/if}
      {#if action || status === 'ready'}
        <div class="ldt-world__actions">
          {#if action}
            <Button
              variant="primary"
              href={action.href}
              aria-label={action.of ? `${action.text}: ${action.of}` : undefined}
              data-sveltekit-reload={reload}
            >
              {action.text}
            </Button>
          {/if}
          {#if path && siblings.length > 1 && status === 'ready'}
            <nav class="ldt-world__steps" aria-label="One by one">
              {@render step(
                siblings[(at + siblings.length - 1) % siblings.length],
                'Previous',
                'M15 5l-7 7 7 7'
              )}
              <span><span class="ldt-sr-only">Number</span> {at + 1} of {siblings.length}</span>
              {@render step(siblings[(at + 1) % siblings.length], 'Next', 'M9 5l7 7-7 7')}
            </nav>
          {/if}
          <!-- Stays while someone is elsewhere, so that it knows they found their way. -->
          {#if status === 'ready'}
            <div class="ldt-world__welcome" hidden={Boolean(path) || driving}>
              <IslandWorldTips
                world={ref}
                at={open ? 'page' : path || driving ? 'out' : 'home'}
                {keys}
                bind:open={welcome}
              />
            </div>
          {/if}
        </div>
      {/if}
      {#if status !== 'ready'}
        <!-- Without scripts or 3D, this is the page. -->
        <nav class="ldt-world__plain" aria-label="Everything on the islands">
          <ul>
            {#each islands as each (each.id)}
              {@const reload = each.external ? '' : undefined}
              <li>
                <h2>
                  {#if each.href}<a href={each.href} data-sveltekit-reload={reload}>{each.name}</a
                    >{:else}{each.name}{/if}
                  {@render badge(each.isNew)}
                </h2>
                {#if each.description}<p>{each.description}</p>{/if}
                <ul>
                  {#each each.places as place (place.id)}
                    <li>
                      <a href={place.href} data-sveltekit-reload={reload}>{place.label}</a
                      >{@render badge(place.isNew && !place.items?.some((item) => item.isNew))}
                      {#if place.items?.length}
                        <ul>
                          {#each place.items as item (item.id)}
                            <li>
                              <a href={item.href} data-sveltekit-reload={reload}>{item.label}</a
                              >{@render badge(item.isNew)}
                            </li>
                          {/each}
                        </ul>
                      {/if}
                    </li>
                  {/each}
                </ul>
              </li>
            {/each}
          </ul>
        </nav>
      {/if}
    </div>

    {#if status === 'loading'}
      <div class="ldt-world__loading"><Spinner label="Loading the islands" /></div>
    {:else if status === 'ready'}
      <!-- A name under the pointer doesn't stop someone from zooming or moving the view. -->
      <div
        class="ldt-world__labels"
        data-covered={hall ? '' : undefined}
        bind:this={labels}
        role="presentation"
        {onpointerdown}
        {onpointermove}
        onwheel={(event) => {
          event.preventDefault();
          canvas()?.dispatchEvent(new WheelEvent('wheel', event));
        }}
      >
        {#if ahead.length > 0}
          <nav aria-label={path ? `In ${current.name}` : 'Islands'}>
            <ul>
              {#each ahead as each (each.path)}
                {#if each.path !== path}{@render label(each)}{/if}
              {/each}
            </ul>
          </nav>
        {/if}
        {#if beside.length > 0}
          <nav aria-label={found.place ? `Also on ${island!.name}` : 'Other islands'}>
            <ul>
              {#each beside as each (each.path)}{@render label(each, true)}{/each}
            </ul>
          </nav>
        {/if}
      </div>

      {#if driving && vehicle && stage}
        <IslandWorldHelm
          bind:this={helm}
          {stage}
          {vehicle}
          near={nearby}
          onstop={() => drive(null)}
        />
      {:else if vehicles && !found.place}
        <div class="ldt-world__start" data-covers="start" role="group" aria-label="Travel">
          <Button
            variant="ghost"
            aria-label="Sail the boat"
            onclick={() => drive('boat')}
            bind:ref={starters.boat}
          >
            {@render icon('M3 15h18l-2.5 5h-13zM7 15v-5h6l2 5M10 10V4')} Sail
          </Button>
          <Button
            variant="ghost"
            aria-label="Fly the Cessna"
            onclick={() => drive('plane')}
            bind:ref={starters.plane}
          >
            {@render icon('M12 3v18M3 11l9-3 9 3M8 20l4-2 4 2')} Fly
          </Button>
        </div>
      {/if}

      {#if !walkIn}
        <div class="ldt-world__view" data-covers="view" role="group" aria-label="View">
          {#if !driving}
            <IconButton label="Turn left" data-does="look" onclick={() => stage?.turn(-TURN)}>
              {@render icon('M5 13a7 7 0 1 0 3-6.2M8.5 2.5 7.5 7l4.6.8')}
            </IconButton>
            <IconButton label="Turn right" data-does="look" onclick={() => stage?.turn(TURN)}>
              {@render icon('M19 13a7 7 0 1 1-3-6.2M15.5 2.5l1 4.5-4.6.8')}
            </IconButton>
          {/if}
          <IconButton label="Zoom in" data-does="closer" onclick={() => stage?.zoom(1.35)}>
            {@render icon('M5 12h14M12 5v14')}
          </IconButton>
          <IconButton label="Zoom out" onclick={() => stage?.zoom(1 / 1.35)}>
            {@render icon('M5 12h14')}
          </IconButton>
          {#if !driving}
            <IconButton label="Reset the view" onclick={() => stage?.reset()}>
              {@render icon('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')}
            </IconButton>
          {/if}
        </div>

        <!-- The conditions, and everything that has to do with them. -->
        <div class="ldt-world__conditions" data-covers="top">
          {#if location || weather || trying}
            <p>
              <span role="status"
                >{#if trying}Preview: {trying}{/if}</span
              >
              {#if !trying}
                {#if location}{location.name}{#if time}, {time}{/if}.{/if}
                {#if holiday}<span class="ldt-world__holiday">{holiday}.</span>{/if}
                {#if weather}
                  <span class="ldt-world__summary">{weather.summary}.</span>
                  {#if weather.source}
                    <a href={weather.source.href}>Weather by {weather.source.name}</a>
                  {/if}
                {/if}
              {/if}
            </p>
          {/if}
          <div class="ldt-world__buttons">
            {#if trying}
              <Button size="sm" variant="ghost" data-tries onclick={live}>
                {location || weather ? 'Back to live' : 'Back'}
              </Button>
            {/if}
            <IconButton
              label="Next time of day"
              data-tries
              size="sm"
              onclick={() => (trial = { ...trial, time: stage?.pass() })}
              bind:ref={later}
            >
              {@render icon('M3 18h18M7 18a5 5 0 0 1 10 0M12 9V6M5.5 11.5 4 10M18.5 11.5 20 10')}
            </IconButton>
            <IconButton
              label="Next weather"
              data-tries
              size="sm"
              onclick={() =>
                (trial = { ...trial, weather: ((trial.weather ?? -1) + 1) % WEATHERS.length })}
            >
              {@render icon(
                'M7 15a4 4 0 0 1 .5-8 5 5 0 0 1 9.4 1.3A3.4 3.4 0 0 1 17 15zM8 18l-1 2M12 18l-1 2M16 18l-1 2'
              )}
            </IconButton>
            <IconButton
              label={holidays.length && location ? 'Next season or holiday' : 'Next season'}
              data-tries
              size="sm"
              onclick={turnYear}
            >
              {@render icon('M6 19C5 10 10 5 19 5c.5 8-4 14-12 13M5 21c2-5 5-8 9-10')}
            </IconButton>
            <IconButton
              label={sound ? 'Turn sound off' : 'Turn sound on'}
              size="sm"
              onclick={() => setSound(!sound)}
            >
              {@render icon(
                `M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z${sound ? 'M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11' : 'M16 9.5l5 5M21 9.5l-5 5'}`
              )}
            </IconButton>
            <IconButton
              label={paused ? 'Play motion' : 'Pause motion'}
              size="sm"
              onclick={() => {
                paused = !paused;
                stage?.setCalm(paused);
              }}
            >
              {@render icon(paused ? 'M8 5v14l11-7z' : 'M9 5v14M15 5v14')}
            </IconButton>
          </div>
        </div>
      {/if}
    {/if}
  </div>
  {#if reading}
    <div class="ldt-world__strip" bind:this={strip}></div>
    {#if inspected && status === 'ready'}
      <div class="ldt-world__inspect" role="group" aria-label={`Look at ${found.item?.label}`}>
        <p>Drag to turn it</p>
        <IconButton label="Turn it left" onclick={() => view?.turn(-TURN)}>
          {@render icon('M5 13a7 7 0 1 0 3-6.2M8.5 2.5 7.5 7l4.6.8')}
        </IconButton>
        <IconButton label="Turn it right" onclick={() => view?.turn(TURN)}>
          {@render icon('M19 13a7 7 0 1 1-3-6.2M15.5 2.5l1 4.5-4.6.8')}
        </IconButton>
        <IconButton label="Come closer" onclick={() => view?.zoom(1.35)}>
          {@render icon('M5 12h14M12 5v14')}
        </IconButton>
        <IconButton label="Step back" onclick={() => view?.zoom(1 / 1.35)}>
          {@render icon('M5 12h14')}
        </IconButton>
      </div>
    {/if}
    <div class="ldt-world__page" data-accent={island?.tint} bind:this={sheet}>
      <div class="ldt-world__bar">
        {@render menu()}
        <a
          class="ldt-world__home"
          data-sveltekit-noscroll
          data-sveltekit-keepfocus
          href={hrefFor(around.path)}
          onclick={() => (drifted = undefined)}>{around.name}</a
        >
        <a
          class="ldt-world__close"
          aria-label="Close the page"
          title="Close"
          data-sveltekit-noscroll
          data-sveltekit-keepfocus
          href={hrefFor(path)}
          onclick={close}>{@render icon('M6 6l12 12M18 6L6 18')}</a
        >
      </div>
      {#if island && island.places.length > 1}
        <nav class="ldt-world__tabs" aria-label={`On ${island.name}`}>
          <ul>
            {#each island.places as place (place.id)}
              <li>
                <a
                  href={place.href}
                  aria-current={place === found.place ? 'true' : undefined}
                  data-sveltekit-reload={reload}
                  {@attach place === found.place && reveal}>{place.label}</a
                >
              </li>
            {/each}
          </ul>
        </nav>
      {/if}
      <!-- Another page is another thing to read, from the top. -->
      {#key readingKey}
        <div class="ldt-world__reading">{@render reading()}</div>
      {/key}
    </div>
  {/if}
  <p class="ldt-sr-only" role="status">{announced}</p>
</section>
