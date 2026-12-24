import type { Snippet } from 'svelte';

/** Action colour set — anything the user can press. */
export type ActionVariant = 'default' | 'primary' | 'quiet' | 'danger' | 'ghost' | 'text';

/** Status colour set — anything that reports state. */
export type StatusVariant = 'info' | 'success' | 'warning' | 'error';

/** Badge spans both sets: neutral, brand accent, or a status. */
export type BadgeVariant = 'default' | 'accent' | StatusVariant;

/** Shared control scale. Dialogs extend it with `xl` and `full`. */
export type ControlSize = 'sm' | 'md' | 'lg';
/** `full` takes the viewport less a gutter — for editors and previews that need the room. */
export type DialogSize = ControlSize | 'xl' | 'full';

/**
 * Badges default to `inline`: a compact chip sized to the text it annotates, for table cells and
 * running copy. The `ControlSize` steps match the button scale so a badge standing in a row of
 * controls shares their height instead of floating at half of it.
 */
export type BadgeSize = 'inline' | ControlSize;

/** Column sort state. The values are `aria-sort`'s, so they go straight onto the `<th>`. */
export type SortDirection = 'ascending' | 'descending' | 'none';

/** Horizontal text alignment for a table column. */
export type ColumnAlign = 'start' | 'center' | 'end';

export type Placement = 'top' | 'right' | 'bottom' | 'left';
export type Alignment = 'start' | 'center' | 'end';
export type Orientation = 'horizontal' | 'vertical';
export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

/** A selectable value with a human label. Used by Select, RadioGroup, Tabs and menus. */
export interface Option<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

/** A labelled run of options: an `<optgroup>` in `Select`, a group heading in list popups. */
export interface OptionGroup<T extends string = string> {
  label: string;
  options: Option<T>[];
  /** Disables every option in the group. */
  disabled?: boolean;
}

/** An option with a secondary line, for choices that need a sentence of explanation. */
export interface ChoiceOption<T extends string = string> extends Option<T> {
  description?: string;
}

/** `Option` is the single vocabulary for choice lists; `NavItem` is kept as a readable alias. */
export type NavItem<T extends string = string> = Option<T>;

/**
 * One `Tabs` tab. The icon leads the label, and sits above it in the `rail` variant, where the
 * label is short; `description` says more on hover and to assistive technology.
 */
export interface TabItem<T extends string = string> extends Option<T> {
  icon?: Snippet;
  description?: string;
}

/**
 * One `TabBar` destination. A link rather than an `Option`, so the bar navigates: `current`
 * marks the page you are on. The icon sits above the label, which stays the accessible name.
 */
export interface TabBarItem {
  label: string;
  href: string;
  current?: boolean;
  icon?: Snippet;
}

/** Where one `StageStepper` step stands. */
export type StageState = 'pending' | 'running' | 'done' | 'skipped' | 'failed';

/** One named step of a `StageStepper` run. */
export interface StageStep {
  /** Stable key: a step whose `state` changes under the same id is announced. */
  id: string;
  label: string;
  state: StageState;
  /** 0 to 100, the scale `Progress` defaults to. Omit for a step with no measurable progress. */
  progress?: number;
  /** A secondary line: what the step does, or what went wrong. */
  description?: string;
}

/** One step in a breadcrumb trail. The final crumb is the current page and takes no `href`. */
export interface Crumb {
  label: string;
  href?: string;
}

/** One `Accordion` panel: its heading and the value that identifies it. */
export interface DescriptionItem {
  term: string;
  /** The value as text. */
  description?: string | number;
  /** Makes the value a link. */
  href?: string;
}

export interface Disclosure<T extends string = string> {
  value: T;
  title: string;
  disabled?: boolean;
}

/** A `DropdownMenu` row. Renders as a link when `href` is set. */
export interface MenuItem<T extends string = string> extends Option<T> {
  type?: 'item';
  href?: string;
  /** Trailing hint. Defaults to `shortcut` when that is set. */
  hint?: string;
  /**
   * The keyboard shortcut this action also has elsewhere in the app, in `aria-keyshortcuts`
   * syntax (`'Control+D'`). Announced with the item and shown as its hint. The menu does not
   * bind the key — your app does.
   */
  shortcut?: string;
  /** Styles the row as destructive. Pair it with a confirmation for anything irreversible. */
  destructive?: boolean;
  /** Leading visual. */
  icon?: Snippet;
  /** Draw a separator above this item. */
  separatorBefore?: boolean;
}

/** Rows under an optional heading, announced as one group. */
export interface MenuGroup<T extends string = string> {
  type: 'group';
  label?: string;
  items: MenuEntry<T>[];
  separatorBefore?: boolean;
}

/** A toggle that stays in the menu, e.g. "Show grid". Reported through `onCheckedChange`. */
export interface MenuCheckboxItem<T extends string = string> {
  type: 'checkbox';
  value: T;
  label: string;
  checked: boolean;
  disabled?: boolean;
  hint?: string;
  separatorBefore?: boolean;
}

/** A one-of-many choice inside a menu, e.g. a sort order. Reported through `onValueChange`. */
export interface MenuRadioGroup<T extends string = string> {
  type: 'radio';
  /** Identifies the group in `onValueChange`. */
  name: string;
  label?: string;
  value: T | '';
  options: Option<T>[];
  separatorBefore?: boolean;
}

/** A nested menu that opens beside its row. */
export interface MenuSub<T extends string = string> {
  type: 'sub';
  label: string;
  icon?: Snippet;
  disabled?: boolean;
  items: MenuEntry<T>[];
  separatorBefore?: boolean;
}

/** Anything `DropdownMenu`'s `items` can hold. A plain `MenuItem` needs no `type`. */
export type MenuEntry<T extends string = string> =
  MenuItem<T> | MenuGroup<T> | MenuCheckboxItem<T> | MenuRadioGroup<T> | MenuSub<T>;

/**
 * Payload of Bits UI's `child` snippet: spread `props` onto your own element to take over
 * rendering of a trigger without nesting an extra button inside it.
 */
export interface TriggerChildProps {
  props: Record<string, unknown>;
}

/**
 * A rectangle drawn over an `ImageViewer` image, in the image's natural pixels (so it stays put
 * whatever the zoom). `label` is its accessible name — it is announced, not drawn.
 */
export interface ImageRegion {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  /** Status colour of the outline; color is never the only signal, so say it in `label` too. */
  variant?: BadgeVariant;
}

/** One entry on a `Timeline`. */
export interface TimelineItem {
  id: string;
  title: string;
  /** The date or span, as it should read: "2019 to 2023". */
  when?: string;
  /** Who or where: an institution, a place. */
  meta?: string;
  description?: string;
  href?: string;
  /** Still going on. Its stop is filled in. */
  current?: boolean;
}

/** Something on show inside a place of an `IslandWorld`. */
export interface WorldItem {
  /** Without a slash: it is part of the address of a visit. */
  id: string;
  label: string;
  description?: string;
  /** Its own page. */
  href: string;
  /** What it looks like without a `model` or an `image`. Defaults to a small relief of an island. */
  shape?: 'relief' | 'book' | 'trophy' | 'medal' | 'car' | 'record' | 'rocket' | 'animal';
  /** Address of a GLB file, loaded once someone is in the place. Needs `poster`. */
  model?: string;
  /** A still of the model on a transparent background, seen until the model is there. */
  poster?: string;
  /**
   * How long its longest side really is, in metres. Large things stand on the floor and small ones
   * on the workbench. Without it, something is as large as fits on the bench.
   */
  size?: number;
  image?: string;
  /** Shape of the small relief. Defaults to `id`. */
  seed?: string;
  palette?: 'warm' | 'moss' | 'slate';
  /** Came here not long ago. The island gets a sign for it at its dock. */
  isNew?: boolean;
  /** One of its island's `parts` by name, instead of a `shape`. */
  part?: string;
  /** `id` of the area of its place where it stands. Defaults to the first one. */
  area?: string;
}

/**
 * A part of a place that people walk through.
 *
 * - `bench`: a workbench with things that are being made
 * - `rack`: steel racks for what has to wait
 * - `display`: lit shelves for what is done
 * - `archive`: crates for what is kept
 */
export interface WorldArea {
  id: string;
  label: string;
  look: 'bench' | 'rack' | 'display' | 'archive';
}

/** A heading in a `GameMenu`, with the links under it. */
export interface GameMenuGroup {
  label: string;
  items: Array<{
    label: string;
    href: string;
    /** Whether someone is there. */
    current?: boolean;
    /** Loads the page anew, for an address that another app answers. */
    reload?: boolean;
    /** Whose place it is, by color. */
    tint?: WorldIsland['tint'];
  }>;
}

/** A landmark: one section or category of an island. */
export interface WorldPlace {
  /** Without a slash: it is part of the address of a visit. */
  id: string;
  label: string;
  description?: string;
  /** Its own page. */
  href: string;
  /** What the link to its page says, such as "Open the map". Defaults to "Open" and its label. */
  action?: string;
  /** The building that stands there. */
  kind:
    | 'cabin'
    | 'workshop'
    | 'sawmill'
    | 'printworks'
    | 'station'
    | 'clubhouse'
    | 'observatory'
    | 'lodge'
    | 'hangar'
    | 'garage'
    | 'bandstand'
    | 'cutshop'
    | 'firehouse'
    | 'dome'
    | 'stable'
    | 'fitness'
    | 'lighthouse'
    | 'post'
    | 'tower'
    | 'lookout'
    | 'rocket'
    | 'crane';
  /**
   * What is inside. The building opens up for whoever visits, and shows the first eight. From
   * `lighthouse` on, they have no inside.
   */
  items?: WorldItem[];
  /**
   * For more than fits in a small building. Whoever visits goes in, and walks along all of the
   * items from one area to the next. Areas without items are left out.
   */
  areas?: WorldArea[];
  /** Something came here not long ago, also when it isn't among the `items`. */
  isNew?: boolean;
}

/**
 * What an island of an `IslandWorld` is about. It decides the land, what grows and stands around
 * the buildings, and what moves there.
 *
 * - `village`: an island with pines, like any other
 * - `homestead`: the same with a family's campsite, their trailer, and a small chapel
 * - `airfield`: a taxiway with lights, a wind rose, a workshop yard and a camp
 * - `resort`: a snowy peak with a trail to the top, a chairlift and a finish line
 * - `cosmos`: craters, a launch pad and planets, and animals among them
 * - `worksite`: a tower crane, diggers, a fire engine and a road for them
 * - `plywood`: stacked sheets around a lake, cut by a laser
 * - `toytown`: a road around a small town with toy cars on it
 * - `campfire`: a band's open journal, with mountains drawn on it and a scene for each song
 */
export type WorldTheme =
  | 'village'
  | 'homestead'
  | 'airfield'
  | 'resort'
  | 'cosmos'
  | 'worksite'
  | 'plywood'
  | 'toytown'
  | 'campfire';
/** Someone's own color, on roofs, flags and doors. */
export type WorldTint = 'teal' | 'purple' | 'blue' | 'pink';

/** One island of an `IslandWorld`. The first one in the list lies in the middle. */
export interface WorldIsland {
  /** Without a slash: it is part of the address of a visit. */
  id: string;
  name: string;
  description?: string;
  /** The island's own page or site. */
  href?: string;
  /** What the link to it says, such as "Open the studio". Defaults to "Open", its name and "'s site". */
  action?: string;
  /** Decides the island's shape, as in `Terrain`. Defaults to `id`. */
  seed?: string;
  /** Colors of its land. A `theme` other than `village` brings its own. */
  palette?: 'warm' | 'moss' | 'slate';
  /** Defaults to `village`. */
  theme?: WorldTheme;
  /** Replaces the preset's accent on this island. */
  tint?: WorldTint;
  /**
   * Address of a GLB file with models of its own to stand around on it, by the names that its
   * `theme` knows. They are in millimetres, y up, with their colors in their corners.
   */
  parts?: string;
  /** Its pages are on another site, so SvelteKit should load them in full. */
  external?: boolean;
  /** The whole island is. For something on it, mark the place or the item. */
  isNew?: boolean;
  places: WorldPlace[];
}

/** Where on Earth an `IslandWorld` takes its time of day from. */
export interface WorldLocation {
  /** As it should read: "Denver". */
  name: string;
  latitude: number;
  longitude: number;
  /** An IANA name, such as "America/Denver". */
  timeZone: string;
}

/** Weather for an `IslandWorld`. Amounts go from 0 to 1. */
export interface WorldWeather {
  /** The conditions in words, such as "Light snow, 31°F". */
  summary: string;
  /** Who the weather comes from, linked next to it. */
  source?: { name: string; href: string };
  /** How much of the sky is covered. */
  cloud?: number;
  rain?: number;
  snow?: number;
  fog?: number;
  thunder?: number;
  /** How much of the ground is under snow. */
  snowCover?: number;
  /** In metres per second. */
  wind?: number;
  /** The strongest gusts, in metres per second. */
  gusts?: number;
  /** Where the wind comes from, in degrees: 0 is north, 90 is east. */
  windFrom?: number;
}

/** What someone can steer between the islands of an `IslandWorld`. */
export type WorldVehicle = 'boat' | 'plane';

/** How it goes for someone who steers a boat or a plane in an `IslandWorld`. */
export interface WorldTravel {
  vehicle: WorldVehicle;
  /** The island whose dock is close. */
  near: string | null;
  /**
   * `id` of the cove along the shore that it is in. There are always a few, but which ones depends
   * on how many islands there are.
   */
  cove: string | null;
  /** In knots. */
  speed: number;
  /** Feet over the water. */
  altitude: number;
  /** The boat goes by its engine. */
  motor: boolean;
  /** The plane has just crashed, and is back at a dock. */
  mishap: boolean;
  /** 0 by day, 1 in the dead of night. */
  night: number;
  /** The weather it goes through, also one that someone only tries out. */
  weather: Required<Omit<WorldWeather, 'summary' | 'source'>>;
}

/** Something to do or to find, and the stamp for it in an `AdventureBook`. */
export interface AdventureStamp {
  id: string;
  name: string;
  /** How to get it, such as "Take off in the Cessna". Shown until it is there. */
  hint: string;
  /** When someone got it, as an ISO date. */
  earned?: string;
  /** Draws the contour of this island, as in `Terrain`. Without it, `mark` draws what is on it. */
  seed?: string;
  /** Color of its ink. */
  tint?: WorldTint;
}

/** One page of an `AdventureBook`. */
export interface AdventureChapter {
  title: string;
  stamps: AdventureStamp[];
}

/**
 * A holiday that the islands of an `IslandWorld` can dress up for:
 *
 * - `christmas`: from the first Sunday of Advent to January 6, lights, a tree and paper lanterns
 * - `new-year`: the same, with fireworks on New Year's Eve and the night after
 * - `easter`: the week from Easter Sunday, lilies by the doors and painted eggs in the grass
 * - `independence`: July 1 to 5, bunting, and fireworks on the evening of the 4th
 * - `harvest`: October 1 to Thanksgiving, pumpkins and straw
 */
export type WorldHoliday = 'christmas' | 'new-year' | 'easter' | 'independence' | 'harvest';
