/**
 * What each component is for, and what a reader has to know that the prop table cannot say.
 * The prop tables themselves are generated from source — see `scripts/extract-props.mjs`.
 */
export interface Entry {
  /** URL segment and demo file name. */
  slug: string;
  /** Exported component name, and the key into the generated prop data. */
  name: string;
  /** The package it is imported from, when that is not `@loidolt/theme-svelte`. */
  package?: PackageId;
  group: Group;
  /** One line: what it is, and when to reach for it. */
  summary: string;
  /** Things worth knowing before using it — accessibility contracts, gotchas, related parts. */
  notes?: string[];
}

export const PACKAGES = {
  svelte: '@loidolt/theme-svelte',
  charts: '@loidolt/theme-charts',
  maps: '@loidolt/theme-maps',
  docs: '@loidolt/theme-docs',
} as const;

export type PackageId = keyof typeof PACKAGES;

/** The npm package an entry is imported from. */
export const packageOf = (entry: Entry) => PACKAGES[entry.package ?? 'svelte'];

export const GROUPS = [
  'Actions',
  'Forms',
  'Surfaces',
  'Data',
  'Feedback',
  'Overlays',
  'Navigation',
  'Layout',
  'Media',
  'Charts',
  'Maps',
  'Docs',
  'Theme',
] as const;

export type Group = (typeof GROUPS)[number];

export const entries: Entry[] = [
  {
    slug: 'button',
    name: 'Button',
    group: 'Actions',
    summary: 'Every pressable action, in six variants and three sizes.',
    notes: [
      'With `href` it renders an `<a>` and accepts anchor attributes; without one, a `<button>`. Button-only attributes on a link are a type error rather than silent junk.',
      '`loading` disables the press and announces through a persistently-mounted live region — a region mounted alongside its message is silent in most screen readers.',
      '`variant="text"` replaces the former `TextButton`.',
    ],
  },
  {
    slug: 'icon-button',
    name: 'IconButton',
    group: 'Actions',
    summary: 'A square button for a single glyph, named by its `label`.',
    notes: [
      '`label` becomes the accessible name. An icon button without one is an unnamed control.',
      'The icon itself is yours: the system ships no icon set and imposes no icon library.',
    ],
  },
  {
    slug: 'toggle-group',
    name: 'ToggleGroup',
    group: 'Actions',
    summary: 'A segmented control for a short, always-visible set of choices.',
    notes: [
      'Single mode is a radio group in behaviour and in markup; multiple mode is a row of pressed buttons.',
      'Reach for `Select` instead once the options stop being worth showing at all times.',
    ],
  },

  {
    slug: 'list-row',
    name: 'ListRow',
    group: 'Actions',
    summary: 'A pressable row: hover surface, optional selected state, link or button by `href`.',
    notes: [
      '`selected` maps to `aria-current` on links and `aria-pressed` on buttons.',
      'The row is transparent until hovered — it belongs in lists and rails, not as a standalone button.',
    ],
  },

  {
    slug: 'field',
    name: 'Field',
    group: 'Forms',
    summary: 'Label, description, and error wiring for one control.',
    notes: [
      'The `children` snippet receives `{ id, describedBy, invalid }` — spread those onto your control and the wiring is complete.',
      'Ids come from `$props.id()`, so server and client markup agree and hydration never re-labels a control.',
    ],
  },
  {
    slug: 'fieldset',
    name: 'Fieldset',
    group: 'Forms',
    summary: 'The same wiring for a group of related controls.',
    notes: [
      'The description and error hang off the `<fieldset>`: grouping context is announced once on entry, so a shared message stays shared.',
      'No `aria-invalid` — `role="group"` does not support it. The error carries `role="alert"`, and each invalid control marks itself.',
    ],
  },
  {
    slug: 'label',
    name: 'Label',
    group: 'Forms',
    summary: 'A standalone label for a control that `Field` does not wrap.',
  },
  {
    slug: 'input',
    name: 'Input',
    group: 'Forms',
    summary: 'The text input, in underlined and `boxed` forms.',
  },
  {
    slug: 'textarea',
    name: 'Textarea',
    group: 'Forms',
    summary: 'Multi-line text, sharing the input treatment.',
  },
  {
    slug: 'annotated-text',
    name: 'AnnotatedText',
    group: 'Forms',
    summary: 'Plain text with marked ranges that stay on their characters while you edit.',
    notes: [
      'A real `<textarea>` over a mirror that draws the marks, so native undo, spellcheck, IME input, mobile selection and form labelling all keep working. Plain text only.',
      'Marks are UTF-16 offsets with an exclusive `end`. Every edit (typing, paste, cut, drag and drop, undo) moves them: edits before a mark shift it, edits inside resize it, and a mark with no characters left is dropped. `bind:marks` gives you what remains.',
      "Text typed exactly at a mark's start pushes the mark along; text typed at its end does not extend it. Replacing a whole mark removes it. The rules live in the exported `shiftMarks(marks, edit)`, with `diffText(before, after)` to derive the edit.",
      'An IME composition is applied once, when it is committed. Setting `value` from outside replaces the text without moving marks, so set `marks` with it.',
      '`F8` selects the next mark and `Shift+F8` the previous one, wrapping at the ends; the buttons do the same and `controls={false}` hides them. The component also exposes `next()`, `previous()` and `focusMark(id)`.',
      "Each mark shows its `label` as a tooltip on hover and while the caret is in it (`Escape` dismisses it). For screen readers the field is described by the current mark's label, and entering a mark is announced.",
      'Variants follow the status set, and each one has its own underline style, so marks do not rely on colour alone.',
    ],
  },
  {
    slug: 'number-field',
    name: 'NumberField',
    group: 'Forms',
    summary: 'A number input with clamped spin buttons.',
    notes: [
      'Clearing the field cannot wedge it: an empty value clamps back to `min`, or to zero when unbounded.',
      'At a bound the spin button goes `aria-disabled` rather than `disabled`, so it keeps focus instead of dropping it.',
      '`nullable` lets the field be empty: clearing it yields `null` instead of the low bound. Type the bound variable as `number | null`.',
      '`readonly` locks the steppers too; `hideSteppers` drops them for dense tables. The arrow keys still step.',
    ],
  },
  {
    slug: 'select',
    name: 'Select',
    group: 'Forms',
    summary: 'A native select over an `Option[]`.',
    notes: [
      'The placeholder stays selectable unless the field is `required`.',
      'Pass `{ label, options }` entries to group options under native `<optgroup>` headings.',
      'A single-line select draws the theme’s own chevron and takes the theme’s height and padding, which the system’s select clothes ignore. `multiple` and `size` keep the native list; forced colours bring the system arrow back.',
    ],
  },
  {
    slug: 'combobox',
    name: 'Combobox',
    group: 'Forms',
    summary: 'A searchable single choice: type to narrow a long list, then pick with the keyboard.',
    notes: [
      "Options may be grouped under headings, as `{ label, options }` entries. A group's `disabled` disables every option in it.",
      'Typing filters on the label, ignoring case and accents. For a server search, set `filter={false}` and fetch in `onQueryChange`, with `queryDebounce` to spare the server; show `loading` meanwhile.',
      'The result count is announced as the list narrows, through a live region that stays mounted.',
      'Closing the list restores the selected label, so half-typed text never passes for the value.',
      'Rest props land on the text input, so it wires into `Field` like any control.',
    ],
  },
  {
    slug: 'multi-select',
    name: 'MultiSelect',
    group: 'Forms',
    summary: 'A searchable multiple choice whose picks show as removable chips.',
    notes: [
      'The search clears after each pick so the next one can be typed straight away.',
      'Backspace in the empty search removes the last chip. Removing a chip with its button moves focus to the next chip, or back to the input.',
      'Once `max` is reached the remaining options disable, and screen readers are told why.',
      'Chips are square because they are pressable; the pill shape is reserved for badges.',
    ],
  },
  {
    slug: 'slider',
    name: 'Slider',
    group: 'Forms',
    summary: 'A value, or a range between two thumbs, chosen along a track.',
    notes: [
      'Pass an array to `value` for a range; each entry gets a thumb, named from `label` by `thumbLabel`.',
      '`formatValue` feeds both the visible readout and `aria-valuetext`, so put the units there.',
      'Use `onValueCommit` to save: it fires once when a drag ends, while `onValueChange` fires throughout.',
      'On touch screens each thumb has an invisible 44px target, so its drawn size stays compact.',
    ],
  },
  {
    slug: 'password-input',
    name: 'PasswordInput',
    group: 'Forms',
    summary: 'A password field with a button that reveals what was typed.',
    notes: [
      'The reveal button keeps one name and reports its state with `aria-pressed`. Changing the name as well would announce the state twice.',
      'Defaults to `autocomplete="current-password"`; set `new-password` on sign-up and reset forms so password managers offer to generate one.',
    ],
  },
  {
    slug: 'otp-input',
    name: 'OTPInput',
    group: 'Forms',
    summary: 'A one-time code entered into a row of square cells.',
    notes: [
      'One real input sits under the cells, so paste, autofill from SMS (`autocomplete="one-time-code"`) and screen readers all see a single field.',
      'Spaces and dashes are removed from a pasted code. `type="numeric"` accepts digits and opens the number pad.',
      '`onComplete` fires with the code once every cell is filled — the moment to submit.',
    ],
  },
  {
    slug: 'signature-pad',
    name: 'SignaturePad',
    group: 'Forms',
    summary:
      'Capture a signature by drawing it, or by typing a name as the accessible alternative.',
    notes: [
      'Typing is the route for keyboard, switch and voice users (WCAG 2.1.1 and 2.5.1). Keep `modes` to both unless you offer another way to the same outcome.',
      'A signature counts only once it is long enough (`minStrokeLength`, `minTypedLength`); until then `value` is `null`, which makes `required` meaningful.',
      'Both modes produce a PNG `dataUrl`; drawn signatures also carry the strokes and an SVG. With `name`, the PNG is submitted with the form.',
      "The ink follows the theme's text colour. Load any fonts you list in `fonts` yourself — nothing is fetched from a font service.",
      'Legal consent wording belongs to your app: pair the pad with a `Checkbox` rather than expecting the pad to carry it.',
    ],
  },
  {
    slug: 'checkbox',
    name: 'Checkbox',
    group: 'Forms',
    summary: 'A checkbox with its label, including an indeterminate state.',
    notes: ['`class` lands on the `<label>`; use `inputClass` to reach the input.'],
  },
  {
    slug: 'radio-group',
    name: 'RadioGroup',
    group: 'Forms',
    summary: 'One choice from a small set, as native radios in a fieldset.',
    notes: [
      "An option's `description` renders under its label and is read after it through `aria-describedby`, not as part of its name.",
    ],
  },
  {
    slug: 'switch',
    name: 'Switch',
    group: 'Forms',
    summary: 'An immediate on/off control for a setting that applies at once.',
    notes: [
      'Use it for settings that take effect immediately; a checkbox is right for something a submit button confirms.',
    ],
  },

  {
    slug: 'file-input',
    name: 'FileInput',
    group: 'Forms',
    summary: 'A file picker in the system\'s input clothes — Input cannot be `type="file"`.',
    notes: ['`onFiles` fires only when at least one file is chosen; `onchange` still forwards.'],
  },
  {
    slug: 'dropzone',
    name: 'Dropzone',
    group: 'Forms',
    summary:
      'A drop target for files that is also a file picker, with type, size and count filtering.',
    notes: [
      'The area is the label of a real `<input type="file">`: a click, Enter or Space opens the picker, `label` is its accessible name, and `name` submits the accepted files with a form.',
      '`accept` uses the `<input accept>` syntax — `.pdf`, `application/pdf`, `image/*` — and the same check is exported as `matchesAccept` and `filterFiles` for other code that receives files.',
      '`onFiles(accepted, rejected)` fires for every batch, whatever its source. Rejections carry a `reason` (`type`, `size` or `count`); `rejectedLabel` words the message shown under the area and announced through a live region.',
      'Files from elsewhere — a native window drop event, a paste handler, a test — go through `addFiles(files)` on the component instance (`bind:this`), which runs the same filtering, message and callback. It takes a `File[]` or a `FileList` and returns `{ accepted, rejected }`.',
      'The root carries `data-dragging` while files are over the area. With `window`, files dropped anywhere on the page are taken too: the root gets `data-window-dragging` and an overlay covers the viewport. A drop another target already handled (`preventDefault`) is left alone.',
      '`externalDragging` shows the same window overlay for a drag the page cannot see itself, such as files dragged over a Tauri window (see the desktop pattern): pair it with `addFiles()` for the drop.',
    ],
  },
  {
    slug: 'swatch-group',
    name: 'SwatchGroup',
    group: 'Forms',
    summary: 'A palette as a real radio group — one pressed swatch, arrow-key movement.',
    notes: [
      'Each swatch is a native radio with a visually hidden input, so keyboard and form semantics come from the platform.',
      'Name every color via `label` when the value alone would not identify it.',
    ],
  },

  {
    slug: 'card',
    name: 'Card',
    group: 'Surfaces',
    summary: 'A titled block of content with an optional footer.',
    notes: [
      'With `href` the whole card is one block-level link — the hover accent border says so.',
      '`media` puts a picture across the top, edge to edge. A `Thumbnail` there drops its own frame.',
      'The content region is always full width, so intrinsic-less children (viewBox-only SVGs) fill the card even when a consumer centers it.',
    ],
  },
  {
    slug: 'panel',
    name: 'Panel',
    group: 'Surfaces',
    summary: 'A framed region for tool content — heavier than a card, quieter than a dialog.',
  },
  {
    slug: 'section',
    name: 'Section',
    group: 'Surfaces',
    summary: 'A titled page region with an actions slot.',
    notes: ['`size="lg"` is for public pages: a large title, more air and no rule underneath.'],
  },
  {
    slug: 'page-header',
    name: 'PageHeader',
    group: 'Surfaces',
    summary: 'The heading block at the top of a page.',
  },
  {
    slug: 'separator',
    name: 'Separator',
    group: 'Surfaces',
    summary: 'A rule between content, horizontal or vertical.',
  },
  {
    slug: 'thumbnail',
    name: 'Thumbnail',
    group: 'Surfaces',
    summary: 'A framed media box: fixed ratio, sunken or paper surface, contained content.',
    notes: [
      '`surface="paper"` stays white in every theme so artwork previews read true.',
      'Pass `children` instead of `src` for inline SVG or canvas content.',
      '`ratio` also takes the named frames (`photo`, `video`, `square`, `portrait`, `wide`). While the image loads the frame shimmers; if it fails, `fallback` (or an empty frame that still carries the alt text) takes its place.',
      '`srcset` and `sizes` serve responsive images; `overlay` layers a badge or duration over the corner.',
    ],
  },
  {
    slug: 'stat',
    name: 'Stat',
    group: 'Surfaces',
    summary: 'A dashboard tile: one hero number over a utility label, optionally a link.',
  },
  {
    slug: 'avatar',
    name: 'Avatar',
    group: 'Surfaces',
    summary: 'A person or account, as a photo with initials to fall back on.',
    notes: [
      'The avatar has one accessible name, from `alt` or `name`, whether the photo or the initials are showing. Leave both unset when adjacent text already names the person.',
      'Sizes follow the control heights, so an avatar sits level with buttons of the same size.',
      '`delayMs` holds the initials back briefly, so a photo that loads quickly never flashes them first.',
    ],
  },
  {
    slug: 'badge',
    name: 'Badge',
    group: 'Surfaces',
    summary: 'A status chip that never reads as pressable.',
    notes: [
      'Defaults to `size="inline"`, scaled to the text it annotates. Standing in a row of controls, give it their size instead.',
      'The pill silhouette is the system’s only rounded corner, which is exactly what keeps it from reading as a button.',
      '`count` shows a number, capped at `max` as `99+`. Add `label` for the visually hidden context ("4" is heard as "4 unread comments"), and `live` when the count changes while the user watches.',
      "`dot` leads with a marker in the badge's colour.",
    ],
  },

  {
    slug: 'description-list',
    name: 'DescriptionList',
    group: 'Data',
    summary: 'Facts about one thing, as terms and values.',
    notes: [
      'A real `dl`, so assistive technology reads each value with its term.',
      'Give an item an `href` to link its value, or pass the `value` snippet to draw badges or several links.',
    ],
  },
  {
    slug: 'timeline',
    name: 'Timeline',
    group: 'Data',
    summary: 'Events in order, each with when it happened: a career, a project, a season.',
    notes: [
      'An ordered list. `when` is plain text, so "2019 to now" is as good as a date.',
      'The `children` snippet adds to an entry, such as a `Badge` or a picture.',
    ],
  },
  {
    slug: 'table',
    name: 'Table',
    group: 'Data',
    summary: 'A scrollable data table with sorting, sticky headers, and an empty state.',
    notes: [
      'The scroll region carries `tabindex="0"`: without it a scrollable region is unreachable by keyboard.',
      '`sticky` needs a bounded container — set `--ldt-table-height`, or the page scrolls and nothing sticks.',
      'Pass `empty` only when there are no rows; the component cannot see inside `children` to count them.',
      'A trailing action cell takes `class="ldt-table__actions"`: right-aligned, nowrap, inline forms.',
    ],
  },
  {
    slug: 'table-header',
    name: 'TableHeader',
    group: 'Data',
    summary: 'A `<th>` that can sort.',
    notes: [
      '`aria-sort` sits on the cell, where the spec puts it, while the press target is a real button inside it.',
      'Exactly one column should report a sort; leave every other at `none`.',
    ],
  },
  {
    slug: 'empty-state',
    name: 'EmptyState',
    group: 'Data',
    summary: 'The "nothing here yet" case, with a way out of it.',
    notes: ['An empty state without a next step is just a blank screen — give it an action.'],
  },
  {
    slug: 'pagination',
    name: 'Pagination',
    group: 'Data',
    summary: 'Page controls over a total item count.',
    notes: [
      '`count` is the number of items, not the number of pages.',
      'The ellipsis is `aria-hidden`: read between page numbers it is noise, and the buttons either side already say where the trail jumps.',
      'At phone width the trail collapses to Previous, the current page and Next.',
    ],
  },

  {
    slug: 'data-table',
    name: 'DataTable',
    group: 'Data',
    summary:
      'A table driven by `createDataTable()`: sorting, search, filters, paging, selection and in-place editing.',
    notes: [
      'State lives in `createDataTable()`, not the component, so the search, filter, column and pagination parts all drive the same table — and you can read or change it from code.',
      'Pass `data` through a getter (`get data() { return rows; }`) to keep the table in step with changing rows.',
      'Paged or virtual, the table reports `aria-rowcount` and each row its `aria-rowindex`, so screen readers announce "row 27 of 43" rather than "row 2 of 8".',
      "`selection: 'multiple'` adds a checkbox column with a select-all that is indeterminate when some rows on the page are selected. `'single'` uses radios.",
      '`editable` columns become buttons that turn into a field: Enter or leaving saves through `onCellEdit`, Escape restores the old value.',
      '`hideBelow` drops a column on narrow screens while keeping it searchable and sortable. `virtual` renders only the rows in view; rows must have a fixed height and the wrapper needs `sticky` with `--ldt-table-height`.',
      'For server data set `manual` and `rowCount`, and fetch in the `on…Change` callbacks.',
    ],
  },
  {
    slug: 'data-table-search',
    name: 'DataTableSearch',
    group: 'Data',
    summary:
      'A search field bound to a data table — across every searchable column, or one `column`.',
    notes: [
      'Debounced by 200ms; raise `debounce` for a server search. The field re-syncs when the table is reset or cleared elsewhere.',
    ],
  },
  {
    slug: 'data-table-faceted-filter',
    name: 'DataTableFacetedFilter',
    group: 'Data',
    summary: 'A menu of checkboxes that filters a column to the chosen values, with counts.',
    notes: [
      'Counts come from rows passing every other filter, so each choice shows what picking it would add.',
      "Choices default to the column's `filterOptions`, else the distinct values in the data.",
    ],
  },
  {
    slug: 'data-table-column-visibility',
    name: 'DataTableColumnVisibility',
    group: 'Data',
    summary: "A menu that shows and hides a data table's columns.",
    notes: ['Columns with `hideable: false` are left out of the menu.'],
  },
  {
    slug: 'data-table-pagination',
    name: 'DataTablePagination',
    group: 'Data',
    summary: "A data table's footer: the visible range, rows per page, and the page trail.",
    notes: [
      'The range line is a polite status region, so paging or filtering is announced.',
      'Pass `pageSizes={[]}` to hide the rows-per-page picker.',
    ],
  },
  {
    slug: 'active-filter-chips',
    name: 'ActiveFilterChips',
    group: 'Data',
    summary: 'The filters narrowing a list, each removable on its own, with Clear all.',
    notes: [
      'Renders nothing when there are no filters and no `children`, so it can stay in the layout unconditionally.',
      'Removing a chip moves focus to the chip that took its place, else the one before, else the group, so keyboard users never land back on `<body>`.',
      'Label chips the way a user would say the filter aloud: "Status: Ready", not "ready".',
    ],
  },
  {
    slug: 'code-block',
    name: 'CodeBlock',
    group: 'Data',
    summary:
      'A monospace block for tokens and URLs — select-all by default, one-press copy on request.',
    notes: [
      'Copy success is announced through a persistently mounted status region.',
      'Clipboard access can be denied; the text stays selectable either way.',
    ],
  },
  {
    slug: 'comment-list',
    name: 'CommentList',
    group: 'Data',
    summary:
      'A message thread: author, meta line, pre-wrapped body, with optional numbered markers.',
    notes: [
      '`meta` is a preformatted string — the theme adds no timestamps or separators of its own.',
      '`activeId` is kept in view as it changes; `onItemHover` fires only for markered items, for syncing a canvas pin.',
    ],
  },
  {
    slug: 'record-stepper',
    name: 'RecordStepper',
    group: 'Data',
    summary:
      "Previous/next through an ordered set with an 'n of N' readout — Pagination's sibling for one-at-a-time review.",
    notes: ['`index` is 0-based; the readout and `format` receive it 1-based.'],
  },
  {
    slug: 'filmstrip',
    name: 'Filmstrip',
    group: 'Data',
    summary: 'A selectable rail of thumbnails — listbox semantics and scroll-into-view built in.',
    notes: [
      'Vertical rails flip horizontal on their own when the workspace container goes compact.',
      'Options are individually tabbable; a roving tabindex is deliberately deferred.',
    ],
  },

  {
    slug: 'alert',
    name: 'Alert',
    group: 'Feedback',
    summary: 'A persistent message about the state of the page.',
  },
  {
    slug: 'toast',
    name: 'Toast',
    group: 'Feedback',
    summary: 'A transient message about something that just happened.',
    notes: [
      '`createToaster()` owns the queue, the timers, and pause-on-hover.',
      '`ToastViewport` is the single live region — `Toast` carries no `role="status"`, so nothing is announced twice.',
      '`action` adds one follow-up button, such as Undo. It runs `onAction` and then dismisses the toast unless `dismiss: false`. Give an actionable toast time to be reached — at least ten seconds, or `duration: 0`.',
      '`toaster.update(id, patch)` changes a toast in place ("Uploading…" becoming "Uploaded"). `toaster.success/info/warning/error` are shortcuts; `error` stays until dismissed unless given a `duration`.',
    ],
  },
  {
    slug: 'toast-viewport',
    name: 'ToastViewport',
    group: 'Feedback',
    summary: 'The fixed live region toasts are announced from.',
    notes: [
      '`position` places the stack at any corner or at the top or bottom centre.',
      'Every inset clears the safe area, so a toast never lands under a notch or the home indicator.',
    ],
  },
  {
    slug: 'progress',
    name: 'Progress',
    group: 'Feedback',
    summary: 'A determinate or indeterminate progress bar.',
    notes: [
      '`value={undefined}` is the indeterminate mode: no `aria-valuenow`, animated bar.',
      '`formatValue` feeds both the visible `showValue` text and `aria-valuetext`, so "9 of 12 sheets" is heard instead of 75%.',
      '`variant` colours the bar by outcome; `size` sets its thickness.',
    ],
  },
  {
    slug: 'stage-stepper',
    name: 'StageStepper',
    group: 'Feedback',
    summary:
      'An ordered run of named steps, each pending, running, done, skipped or failed, with optional progress.',
    notes: [
      'An `<ol>`: each step\'s state is read in words from `stateLabels`, never left to the glyph or colour. The first running step carries `aria-current="step"`.',
      "`progress` is 0 to 100, Progress's default scale, and draws a small bar under the step: green once done, red when the step failed part-way.",
      "A change to a step's `state` under the same `id` is spoken through a polite live region. Pass `announce={false}` when another stepper or message already reports the run.",
      '`orientation="horizontal"` falls back to a column when its container is narrower than 36rem. The running indicator turns, and holds still under reduced motion.',
      "`onSelect` turns each label into a button, for opening a step's log or details.",
    ],
  },
  {
    slug: 'spinner',
    name: 'Spinner',
    group: 'Feedback',
    summary: 'A small activity indicator.',
    notes: [
      'Without `size` it follows the surrounding font size, which suits a spinner inside a button.',
    ],
  },
  {
    slug: 'skeleton',
    name: 'Skeleton',
    group: 'Feedback',
    summary: 'A placeholder block for content still loading.',
    notes: [
      '`variant` takes the shape of what it replaces: `text` (with `lines`), `title`, `avatar`, `button`, `card`.',
    ],
  },

  {
    slug: 'status-dot',
    name: 'StatusDot',
    group: 'Feedback',
    summary: 'A colored dot that reports state where a Badge is too loud, named by `label`.',
    notes: ['`label` is required: color alone must never carry the state.'],
  },
  {
    slug: 'live-region',
    name: 'LiveRegion',
    group: 'Feedback',
    summary: 'A status region that speaks changes to screen readers without moving focus.',
    notes: [
      'Mount it once and change `message`. A region inserted together with its text is silent in most screen readers.',
      'Pair it with `createAnnouncer()`, which clears the region between messages so a repeated message is still announced, and empties it again after `clearAfter` so no stale text lingers.',
      '`politeness="assertive"` interrupts the user — keep it for errors that need immediate attention.',
    ],
  },
  {
    slug: 'marker',
    name: 'Marker',
    group: 'Feedback',
    summary: 'A numbered accent chip — dot form for lists, pin form for points on a canvas.',
  },

  {
    slug: 'dialog',
    name: 'Dialog',
    group: 'Overlays',
    summary: 'A modal for a task the page cannot hold.',
    notes: [
      '`class` targets the portaled content, not the trigger. `triggerVariant`/`triggerSize` pick the button clothes; an explicit `triggerClass` wins wholesale, and `triggerChild` replaces the trigger outright.',
      'Focus, portalling, dismissal, and the escape key come from Bits UI.',
      '`header` replaces the visible title block; `title` is still required and stays the accessible name, visually hidden. `headerActions` sit beside the close button. `size="full"` takes the viewport less a gutter.',
    ],
  },
  {
    slug: 'alert-dialog',
    name: 'AlertDialog',
    group: 'Overlays',
    summary: 'A decision that has to be answered before anything else continues.',
    notes: [
      'No close affordance and no outside-click dismissal: a confirmation you can dismiss by missing is not one.',
      'Focus opens on Cancel, so a stray Enter cannot confirm a destructive action.',
      'Confirming closes the dialog. Work that has to keep it open can set the bindable `open` back to `true`.',
      '`triggerVariant`/`triggerSize` pick the trigger button clothes; an explicit `triggerClass` wins wholesale.',
    ],
  },
  {
    slug: 'drawer',
    name: 'Drawer',
    group: 'Overlays',
    summary: 'A modal panel anchored to an edge — the narrow-viewport form of a sidebar.',
    notes: [
      '`--ldt-drawer-size` is the measure across the anchored edge, always capped so the scrim stays reachable.',
      'Same primitive as `Dialog`: focus is trapped, Escape closes, the page behind is inert.',
      '`triggerVariant`/`triggerSize` pick the trigger button clothes; an explicit `triggerClass` wins wholesale.',
      'The panel insets its content from the safe area on the three screen edges it touches.',
    ],
  },
  {
    slug: 'popover',
    name: 'Popover',
    group: 'Overlays',
    summary: 'Non-modal content anchored to a trigger.',
    notes: [
      'The default trigger wears the quiet button; `triggerVariant`/`triggerSize` change that, and an explicit `triggerClass` wins wholesale.',
    ],
  },
  {
    slug: 'dropdown-menu',
    name: 'DropdownMenu',
    group: 'Overlays',
    summary: 'A menu of actions, from an items array or your own snippet.',
    notes: [
      'Shortcut hints are exposed to assistive tech, not `aria-hidden` — a shortcut nobody can hear may as well not exist.',
      'For checkbox items, radio items, or submenus, drop to the re-exported `DropdownMenuPrimitive`.',
      "`items` also takes `type: 'group'` (a heading over rows), `'checkbox'` (a toggle, reported through `onCheckedChange`), `'radio'` (one of many, through `onValueChange`) and `'sub'` (a nested menu) entries. Toggles and choices keep the menu open.",
      '`shortcut` sets `aria-keyshortcuts` and shows as the hint. The menu does not bind the key; your app does.',
      '`destructive` styles an item as danger. Pair it with a confirmation for anything irreversible.',
    ],
  },
  {
    slug: 'tooltip',
    name: 'Tooltip',
    group: 'Overlays',
    summary: 'A short hint attached to a control.',
    notes: [
      'Wrap the app once in `TooltipProvider` so skip-delay grouping works across every tooltip.',
      'The tooltip describes its trigger; it does not name it. Never put the only copy of a control’s name in one.',
      '`arrow` points the tooltip at its trigger.',
    ],
  },
  {
    slug: 'tooltip-provider',
    name: 'TooltipProvider',
    group: 'Overlays',
    summary: 'App-level tooltip grouping and delays.',
  },
  {
    slug: 'shortcut-help',
    name: 'ShortcutHelp',
    group: 'Overlays',
    summary:
      'A dialog listing every keyboard shortcut in a `createCommands()` registry, opened with `?`.',
    notes: [
      '`createCommands()` is the registry behind it: `register({ id, label, shortcut, handler, enabled, group })` returns an unregister function, `execute(id)` runs a command from a button or menu, and `list()` / `groups()` feed this dialog or a native menu bar. `$effect(() => commands.listen())` handles keydown window-wide; `{@attach commands.listen}` scopes it to an element.',
      'Shortcuts are written `Mod+Shift+S`, `Alt+ArrowDown`, `?` or `F8`. `Mod` is Command on macOS and iOS and Control elsewhere; other modifiers match exactly. A symbol key such as `?` ignores Shift, and a non-Latin layout falls back to the physical key, so `Mod+S` still works in Cyrillic.',
      'Keys typed into a text field, select or contenteditable are left alone unless the command sets `allowInInputs`, as do keys pressed during IME composition. A disabled command does not run and does not swallow its key.',
      'When two commands share a shortcut, the one registered last wins, and the earlier one returns when it unregisters. A duplicate `id` throws.',
      '`formatShortcut` prints `⇧⌘S` on a Mac and `Ctrl+Shift+S` elsewhere; `describeShortcut` gives the words a screen reader should hear, and `toAccelerator` the `CmdOrCtrl+Shift+S` form Tauri and Electron menus take. `commands.version` and `subscribe` tell a native menu when to rebuild.',
      'A single-character shortcut like `?` can be triggered by speech input by accident (WCAG 2.1.4). Offer a way to turn it off: `shortcut={null}` registers nothing, as the switch in this demo does.',
    ],
  },

  {
    slug: 'topbar',
    name: 'Topbar',
    group: 'Navigation',
    summary: 'The application bar: brand, navigation, actions.',
    notes: [
      'Plain nav links take the `.ldt-topbar__link` class; the router marks the active page with `aria-current="page"`.',
      'Under `viewport-fit=cover` the bar runs under the notch and pads its content clear of it; the insets are 0 on desktop. Set `--ldt-safe-top: 0px` on a bar that is not at the top of the screen.',
      'At compact widths the actions sit beside the brand while they fit and take a row of their own once they do not; either way they scroll rather than push the page sideways.',
      'In a desktop app, `dragRegion` makes the bar drag its window: it sets `data-tauri-drag-region` on the bar and its regions, and the buttons, links and fields in it stay clickable. A plain attribute in a browser. See the Desktop apps pattern for the overlay title bar it pairs with.',
    ],
  },
  {
    slug: 'brand',
    name: 'Brand',
    group: 'Navigation',
    summary: 'The product name and its context line.',
  },
  {
    slug: 'nav-menu',
    name: 'NavMenu',
    group: 'Navigation',
    summary: 'A topbar section that opens a menu of destinations.',
    notes: ['`active` marks the trigger with `aria-current="page"`, not just a class.'],
  },
  {
    slug: 'skip-link',
    name: 'SkipLink',
    group: 'Navigation',
    summary:
      'The first focusable element on a page: jumps keyboard users past repeated navigation.',
    notes: [
      'Hidden until focused. Place it first in `<body>`, before the top bar.',
      'Activation also moves focus to the target (adding `tabindex="-1"` when it is not focusable), so the next Tab continues from the content rather than the top of the page.',
    ],
  },
  {
    slug: 'breadcrumbs',
    name: 'Breadcrumbs',
    group: 'Navigation',
    summary: 'The trail back up a hierarchy.',
    notes: [
      'The last crumb is the current page: never a link, and marked `aria-current="page"`.',
      'The separator is generated content, so it is never selected, copied, or read aloud.',
    ],
  },
  {
    slug: 'segmented-nav',
    name: 'SegmentedNav',
    group: 'Navigation',
    summary:
      "A segmented control whose options are real links — ToggleGroup's shape for navigation.",
    notes: [
      '`aria-current="page"` is both the semantic and the pressed style.',
      'Use ToggleGroup when the choice changes state on the page; use this when it navigates.',
    ],
  },
  {
    slug: 'tab-bar',
    name: 'TabBar',
    group: 'Navigation',
    summary: "A phone's bottom navigation: three to five destinations within reach of a thumb.",
    notes: [
      'Items are real links; `current` sets `aria-current="page"`, which is also the indicator on the edge facing the content.',
      'The label is always rendered and is the accessible name; the `icon` snippet above it is decorative.',
      'Every destination is at least 44px square, and the bar pads its links clear of the home indicator. Put it in `AppShell`’s `tabBar` slot to pin it to the bottom of the screen.',
      'Feed it the same list as the topbar links and show one or the other at the compact breakpoint.',
    ],
  },
  {
    slug: 'tabs',
    name: 'Tabs',
    group: 'Navigation',
    summary: 'Switching between panels of one page.',
    notes: [
      'Defaults to the first tab, and falls back to it if the selected tab disappears — removing a tab cannot blank every panel.',
      'Every panel stays mounted and hidden while unselected, so panels keep their state.',
      '`variant="rail"` is an icon rail for a settings sidebar: give each tab an `icon` snippet and a short label, and the root a height so its panels scroll beside the rail. Switch `orientation` to horizontal where the layout stacks; a vertical rail also falls back to a row on phones.',
      '`panelHeader` renders shared content once above the panels, such as a filter field; the vertical rail pins it while the panels scroll.',
    ],
  },
  {
    slug: 'accordion',
    name: 'Accordion',
    group: 'Navigation',
    summary: 'Collapsible sections, one at a time or many.',
    notes: [
      'Keep `headingLevel` in step with the surrounding outline: panels sit one level below the heading that introduces them.',
    ],
  },
  {
    slug: 'context-bar',
    name: 'ContextBar',
    group: 'Navigation',
    summary: 'The strip under the topbar saying where you are.',
  },

  {
    slug: 'site-footer',
    name: 'SiteFooter',
    group: 'Layout',
    summary: 'Closes a public page with one large line, the site’s pages and the small print.',
    notes: ['Goes in the `footer` slot of `AppShell`, which supplies the landmark.'],
  },
  {
    slug: 'app-shell',
    name: 'AppShell',
    group: 'Layout',
    summary: 'Header, main, footer — the outermost frame.',
    notes: [
      '`mainId` is the target for a skip link; the default is `main`.',
      'Safe areas: the header pads itself (Topbar), the rows below are inset from the side safe areas, and the last row takes the bottom one. Each edge reads `--ldt-safe-top`/`-right`/`-bottom`/`-left` before `env(safe-area-inset-*)`.',
      '`tabBar` renders bottom navigation such as `TabBar` after the footer, pinned to the bottom of the screen while the page scrolls.',
    ],
  },
  {
    slug: 'workspace',
    name: 'Workspace',
    group: 'Layout',
    summary: 'The sidebar / canvas / inspector grid.',
    notes: [
      'Columns follow the panes that are actually rendered — no sidebar snippet, no sidebar column.',
      '`sidebarOpen` and `inspectorOpen` collapse a pane by leaving it unrendered, so nothing collapsed stays in the tab order.',
      'The `header` snippet renders a full-width row above the panes — the home for a ContextBar or toolbar.',
      '`mainClass` styles the main pane without reaching into `.ldt-workspace__main` from outside.',
      '`resizable` puts a divider (`role="separator"`) between the main pane and the inspector. Drag it, or focus it and use Left/Right (Shift for bigger steps), Home/End for the limits and Enter to collapse and restore. `inspectorSize` is bindable, in percent of the width the two panes share; `inspectorMinSize`/`inspectorMaxSize` bound it, and the divider reports the same percentages as `aria-valuenow`/`aria-valuemin`/`aria-valuemax`.',
      'With a `storageKey` the size the divider sets is kept in `localStorage` and restored on reload, before first paint on a server-rendered page (via a small inline script, so a strict CSP without `unsafe-inline` falls back to restoring at hydration). Below the compact breakpoint the panes stack and the divider is hidden.',
    ],
  },
  {
    slug: 'sidebar',
    name: 'Sidebar',
    group: 'Layout',
    summary: 'A complementary column beside the canvas.',
    notes: [
      '`label` only matters when several complementary regions need telling apart — for a single sidebar it just repeats the role.',
    ],
  },

  {
    slug: 'floating-bar',
    name: 'FloatingBar',
    group: 'Layout',
    summary:
      'A toolbar pinned to a corner of a positioned container — zoom controls, canvas actions.',
    notes: [
      'The parent must be `position: relative`; the bar is a pointer-events island above stage content.',
      'Each corner also clears the safe area, for a stage that fills the screen. Set `--ldt-safe-*` to `0px` on a bar whose stage does not.',
    ],
  },

  {
    slug: 'preset-picker',
    name: 'PresetPicker',
    group: 'Theme',
    summary:
      'Switches between style presets — colours, corners, density and voice — wired to `createTheme({ presets })`.',
    notes: [
      'Import each preset stylesheet you list in `presets`; the picker only switches the `data-preset` attribute.',
      'Pair it with `ThemeToggle`: presets and colour schemes are independent, so every preset has a light and a dark side.',
      'Use `variant="select"` where space is tight, such as a top bar; the segmented form keeps every preset in view.',
    ],
  },
  {
    slug: 'theme-toggle',
    name: 'ThemeToggle',
    group: 'Theme',
    summary: 'A compact icon button that cycles light / dark / system, wired to `createTheme()`.',
    notes: [
      'The icon and accessible name show the active preference; each press advances to the next one.',
      'Keep system in the cycle unless you have a reason not to: it lets the theme continue following the device preference.',
    ],
  },
  {
    slug: 'aspect-ratio',
    name: 'AspectRatio',
    group: 'Layout',
    summary:
      'A box that keeps its shape — `video`, `photo`, `square`, `portrait`, `wide` or any ratio.',
    notes: [
      'Uses native `aspect-ratio`, so the space is reserved before the image or video inside has loaded, and the page does not jump.',
      'Images, videos and iframes placed directly inside fill the box.',
    ],
  },
  {
    slug: 'toolbar',
    name: 'Toolbar',
    group: 'Layout',
    summary:
      'A labelled row of list controls — search, filters, view options — with an end cluster.',
    notes: [
      'By default it is a labelled `group`: Tab moves between controls. That is right when it holds a text field or a control that owns its arrow keys, such as a `ToggleGroup`.',
      '`roving` makes it an ARIA `toolbar` with one tab stop; arrow keys move between the controls marked `data-roving-item`.',
    ],
  },
  {
    slug: 'filter-panel',
    name: 'FilterPanel',
    group: 'Layout',
    summary: 'A filter area that expands under its toggle, on an auto-fit grid.',
    notes: [
      'The toggle is yours: a `Button` with `aria-expanded` and `aria-controls` pointing at the panel `id`.',
      'Closed, the controls are `inert` — out of the tab order and the accessibility tree — while the height still animates.',
      'Set `--ldt-min` to change the column width. "Clear all" appears when `activeCount` is above zero and `onClear` is given.',
    ],
  },
  {
    slug: 'video-player',
    name: 'VideoPlayer',
    group: 'Media',
    summary:
      "A video with this system's controls: seek, volume, speed, captions, picture-in-picture and full screen.",
    notes: [
      'Every control is a native element — buttons, range inputs, a select — so keyboard and screen-reader support come from the platform. The seek bar speaks positions as words ("1 minute 5 seconds of 4 minutes").',
      'Shortcuts work while focus is in the player: Space or K plays, the arrows seek and change volume, M mutes, F goes full screen, C toggles captions.',
      'Provide `tracks` with captions for any video with speech (WCAG 1.2.2).',
      'An `.m3u8` source plays as HLS — natively in Safari, elsewhere through hls.js once you register it with `setHlsLoader()`. hls.js is an optional peer, so apps that never stream do not ship it.',
      '`controls="native"` hands over to the browser\'s controls; `autoplay` implies `muted`, as browsers require.',
    ],
  },
  {
    slug: 'audio-player',
    name: 'AudioPlayer',
    group: 'Media',
    summary: 'Audio with a title, artist, artwork and the shared control bar.',
    notes: ['The title names the player for assistive tech; artwork is decorative.'],
  },
  {
    slug: 'media-embed',
    name: 'MediaEmbed',
    group: 'Media',
    summary: 'A YouTube or Vimeo video behind a click-to-load facade.',
    notes: [
      'Nothing is requested from the provider until the user presses play, and then only from its no-tracking host (`youtube-nocookie.com`, Vimeo with `dnt=1`).',
      'No thumbnail is fetched from the provider by default, since that request alone would reveal the visit; pass a `poster` of your own, or `embedThumbnail()` if the request is acceptable.',
      'Once loaded, focus moves into the player so keyboard users carry on where the button was. `title` names both the button and the iframe.',
    ],
  },
  {
    slug: 'media-grid',
    name: 'MediaGrid',
    group: 'Media',
    summary: 'A gallery of images, videos, audio and embeds that opens each in a `Lightbox`.',
    notes: [
      'One tab stop for the whole gallery: arrow keys, Home and End move between tiles.',
      'Tiles for video and audio say so, visibly and in their accessible names.',
      '`variant="masonry"` keeps each image\'s own shape in columns; `minColumnWidth` sets how narrow a column may get.',
    ],
  },
  {
    slug: 'lightbox',
    name: 'Lightbox',
    group: 'Media',
    summary: 'A full-screen viewer for a list of media, with zoom, swipe and thumbnails.',
    notes: [
      'Arrow keys, Home and End move between items; + and − zoom an image, 0 resets it. Pinch, Ctrl + wheel and double-click zoom too, and dragging pans a zoomed image.',
      'Swipe to move on when the image is not zoomed. The next and previous images are loaded ahead of time.',
      'Each move is announced once ("Canyon relief, cork, 2 of 6") through a live region; the visible counter is hidden from assistive tech so it is not read twice.',
      'Videos, audio and embeds play in place with their own controls.',
    ],
  },
  {
    slug: 'terrain',
    name: 'Terrain',
    group: 'Media',
    summary: 'A relief map drawn from a word: a picture for anything that does not have one yet.',
    notes: [
      'The same `seed` always draws the same island, on the server and in the browser. Use something stable, such as a slug.',
      'It fills the nearest positioned parent, and `align` picks which side survives the cropping.',
      '`animated` raises the layers on load and leans them with the pointer and the scroll position. All of it is off for people who ask for less motion.',
      'It is decoration, hidden from assistive technology: name the subject in the text beside it.',
    ],
  },
  {
    slug: 'game-menu',
    name: 'GameMenu',
    group: 'Media',
    summary:
      'The one menu of a full-screen, game-like page: where to go, settings and the account.',
    notes: [
      'For ordinary pages use `Topbar` and `DropdownMenu`. This one takes the place of a header on a page without one, such as an `IslandWorld`.',
      'An `IslandWorld` shows its own button for it: give it the same `id` as `menuId`, and set `trigger={false}` here.',
      'It is a native popover, so it opens and closes before any script has loaded, and without scripts. Escape, a press beside it and its button close it.',
      'Put controls such as a `ThemeToggle` or a form to sign out in it as children. They take their colours from the menu.',
    ],
  },
  {
    slug: 'adventure-book',
    name: 'AdventureBook',
    group: 'Media',
    summary: 'A book of stamps for what someone has found and done, such as in an `IslandWorld`.',
    notes: [
      'The app decides what earns a stamp and keeps them: set `earned` on a stamp to an ISO date. `ontravel` and `ondock` of an `IslandWorld` tell how someone gets around.',
      'Put the `id` of a stamp in `news` when it is earned. A small notice tells of it, never takes the focus, and goes away by itself. Empty `news` in `onnewsend`.',
      'An `IslandWorld` shows its own button for it: give it the same `id` as `bookId`, and set `trigger={false}` here.',
      'A stamp with a `seed` shows the contour of that island, as in `Terrain`. Draw the others in the `mark` snippet, such as with an icon.',
      'Its pages are only made in the browser, once someone opens it. Without scripts there is no button.',
    ],
  },
  {
    slug: 'hero',
    name: 'Hero',
    group: 'Media',
    summary: 'The band that opens a public page: a large title over a picture or a `Terrain`.',
    notes: [
      'For tools, use `PageHeader`. A hero is for pages people visit, once per page.',
      'On a phone the picture moves below the text, so the two never fight for the same space. `layout="stacked"` does that at every width, for a narrow column.',
      'Give a `Terrain` in it a `focus` to the right and a smaller `spread`, so the island stays clear of the text.',
      '`mediaStyle="cover"` darkens the picture behind the text. Use it for photos.',
      'Controls inside it take their colours from the band, so a plain `Button` stays legible.',
    ],
  },
  {
    slug: 'media-card',
    name: 'MediaCard',
    group: 'Media',
    summary: 'A link led by its picture, for galleries of projects, people or places.',
    notes: [
      'The whole card is one link. `Card` frames content; this one gets out of the way of the picture.',
      '`transitionName` ties the picture to the same name on the page it opens, for a view transition.',
      'Give the picture an empty `alt` when the title already says what it shows.',
    ],
  },
  {
    slug: 'model-viewer',
    name: 'ModelViewer',
    group: 'Media',
    summary: 'A stage for a glTF or GLB model that people can turn around.',
    notes: [
      'three.js is an optional peer: register it once with `setThreeLoader`, as the package README shows. Nothing is fetched until the stage is close to the screen.',
      'Drag, or use the arrow keys, + and −, and Home. The wheel is left alone, so the page still scrolls.',
      'It turns slowly until someone takes hold of it, and stays still for people who ask for less motion.',
      'White parts without a material of their own, as CAD programs export them, take the accent colour.',
      'Pass a `poster` to show something while the model loads.',
    ],
  },
  {
    slug: 'island-world',
    name: 'IslandWorld',
    group: 'Media',
    summary: 'A small sea of 3D islands to visit, each with the places of a site on it.',
    notes: [
      'Each place is a building. Its `items` stand inside and show once someone visits it, so use places for sections and categories, and items for what is in them.',
      'Keep `visiting` in the address: `hrefFor` gives every visit one, such as `?visit=robin/wood/shelf`. Then links, the back button and bookmarks work.',
      'Drag, scroll or pinch to look around, and press anything to go there. Coming close to something enters it and going away leaves it, so nobody is ever locked in. Escape goes one step out.',
      'Everything in the picture also has its name on it as an ordinary link, so it works from the keyboard and with a screen reader. The picture itself is hidden from those. For people who ask for less motion everything keeps still, and a button does that for anyone.',
      'A page can open inside it: pass it as `reading`, and keep `visiting` on the place it belongs to. It gets a window beside that place with tabs for the others, its `h1` takes the focus, and closing it leads back. In there a `Hero` is a plain heading, and a `ModelViewer` steps aside for the same model in the picture, which people can turn.',
      'Give an item with a `model` its `size` in metres. Large things stand on the floor and small ones on the workbench.',
      'Every island is the same shape as the `Terrain` with its seed. Models load only for the place someone visits.',
      'Sail and Fly put people at the helm of a boat or a floatplane: with keys, or with a lever and a stick under their thumbs. Pressing an island sends it there by itself, so nobody has to steer. The plane also has its real controls, with instruments. `vehicles={false}` leaves them out.',
      'On a first visit the card has three short tips, which tick themselves off. They fold into a button once someone has found their way, and never cover or stop anything. Meanwhile the world has the attribute `data-welcome`. Give it a `shortcut` as well, for people who would rather have a list.',
      '`location` and `weather` bring the time of day and the weather of a real place. Two buttons preview others.',
      'It needs three.js, registered with `setThreeLoader`. Without it, without WebGL or without scripts, the card is a list of links to everything.',
    ],
  },
  {
    slug: 'image-viewer',
    name: 'ImageViewer',
    group: 'Media',
    summary:
      'An inline, non-modal zoomable image for a pane, with rectangles drawn over it — outlined text blocks on a scan, annotated areas on a plan.',
    notes: [
      'The frame is one tab stop: + and − zoom, 0 fits the image again, arrow keys pan. Pinch, Ctrl + wheel and double-click zoom around the pointer; dragging or the plain wheel pans once the image overflows the frame.',
      "`regions` are in the image's natural pixels. They are placed inside the same box as the image, so they stay aligned at every zoom by construction.",
      'The regions are a listbox with one tab stop: arrow keys, Home and End move between them in the order given, Enter selects, Escape clears. Each is named by its `label`; colour (`variant`) is never the only signal, so say the status in the label too.',
      'Bind `selectedRegionId` (and `hoveredRegionId`) to link a list beside the viewer both ways. Selecting from outside pans the region into view and announces it through a live region.',
      'Give `width` and `height` when you know them, so the viewer is laid out before the image loads. Fit width, Fit height and Fit whole image are in the controls; `fit` picks the one used first.',
    ],
  },
  {
    slug: 'media-carousel',
    name: 'MediaCarousel',
    group: 'Media',
    summary: 'A slideshow showing one item at a time, following the WAI-ARIA carousel pattern.',
    notes: [
      'Slides are named groups ("2 of 5: Canyon relief"). The slide area is a polite live region while the user drives it, and silent while it rotates on its own.',
      '`autoplay` pauses while the pointer or focus is inside, always offers a pause button (WCAG 2.2.2), and starts paused when the user prefers reduced motion.',
    ],
  },
  {
    slug: 'chart',
    name: 'Chart',
    package: 'charts',
    group: 'Charts',
    summary: 'Any ECharts option, themed from the tokens and wrapped as an accessible figure.',
    notes: [
      'Takes an option or a function of the theme colours. Whatever the option leaves unset — palette, axes, gridlines, tooltip, legend — comes from the tokens, read live off the page, so a theme change recolours the chart in place.',
      'A `<figure>` whose caption names the picture (`role="img"`), with `description` read after it. Pass `table` for the data itself: rendered for assistive tech by default, behind a disclosure button with `dataTable="toggle"`, or always with `visible`.',
      'Updates replace the option, so a series removed from the data leaves the chart. `merge` keeps zoom and legend state instead.',
      'ECharts loads in the browser only. The server renders the caption, description and table, and if ECharts cannot load at all the chart says so and shows its table.',
    ],
  },
  {
    slug: 'chart-data-table',
    name: 'ChartDataTable',
    package: 'charts',
    group: 'Charts',
    summary: 'A chart’s data as a table — the non-visual alternative every chart carries.',
    notes: [
      'Each chart’s `…Table()` helper in `@loidolt/theme-charts/core` builds the rows. First cells are row headers; numbers are right-aligned and formatted with `valueFormat`.',
      '`visuallyHidden` keeps it for assistive tech only, as a plain table rather than a scroll region, so no invisible tab stop is left for keyboard users.',
    ],
  },
  {
    slug: 'line-chart',
    name: 'LineChart',
    package: 'charts',
    group: 'Charts',
    summary: 'Lines over shared categories — trends over time. `area` fills under them.',
    notes: [
      'Its description reads each series’ trend and extremes ("Birch ply rises, from a low of 42 in Jan to a high of 92 in Nov").',
      'Points show for 12 or fewer categories. `null` values leave a gap rather than drawing through zero.',
    ],
  },
  {
    slug: 'bar-chart',
    name: 'BarChart',
    package: 'charts',
    group: 'Charts',
    summary: 'Bars, vertical or horizontal, side by side or stacked.',
    notes: [
      'Horizontal bars suit long category names and read top-down in data order.',
      '`decal` adds a pattern to each series, so a reader never has to tell series apart by colour alone.',
    ],
  },
  {
    slug: 'pie-chart',
    name: 'PieChart',
    package: 'charts',
    group: 'Charts',
    summary: 'Parts of a whole. `innerRadius` makes it a donut with a centre label.',
    notes: [
      'Negative values throw — a part of a whole cannot be less than nothing. The data table adds each part’s share.',
      'Labels printed on slices take whichever ink reads better on that slice.',
    ],
  },
  {
    slug: 'funnel-chart',
    name: 'FunnelChart',
    package: 'charts',
    group: 'Charts',
    summary: 'Stages narrowing from first to last, such as a conversion funnel.',
  },
  {
    slug: 'scatter-chart',
    name: 'ScatterChart',
    package: 'charts',
    group: 'Charts',
    summary: 'Points on two value axes, with optional least-squares trend lines.',
    notes: [
      'A trend line is skipped for a series whose x values are all equal, where the fit is undefined.',
    ],
  },
  {
    slug: 'radar-chart',
    name: 'RadarChart',
    package: 'charts',
    group: 'Charts',
    summary: 'Several series compared across the same measures.',
  },
  {
    slug: 'gauge-chart',
    name: 'GaugeChart',
    package: 'charts',
    group: 'Charts',
    summary: 'One reading on a scale, filled in the accent colour or shown with a needle.',
  },
  {
    slug: 'heatmap-chart',
    name: 'HeatmapChart',
    package: 'charts',
    group: 'Charts',
    summary: 'A grid of values coloured on the sequential ramp.',
    notes: [
      'The ramp runs from least to most in both themes; in dark it gets lighter toward "most", so the busiest cells always stand out from the surface.',
    ],
  },
  {
    slug: 'treemap-chart',
    name: 'TreemapChart',
    package: 'charts',
    group: 'Charts',
    summary: 'Nested sizes as rectangles; click a group to zoom into it.',
    notes: ['The data table lists every node by its path ("Sheet stock › Cork").'],
  },
  {
    slug: 'candlestick-chart',
    name: 'CandlestickChart',
    package: 'charts',
    group: 'Charts',
    summary: 'Open, high, low and close per period, with optional volume and zoom.',
    notes: [
      'Rises and falls take the gain and loss tokens; pass `upColor` and `downColor` for markets that use the opposite convention.',
    ],
  },
  {
    slug: 'sankey-chart',
    name: 'SankeyChart',
    package: 'charts',
    group: 'Charts',
    summary: 'Flows between named nodes, sized by volume.',
    notes: ['Links to unknown nodes, loops and zero-sized flows throw before ECharts sees them.'],
  },
  {
    slug: 'map-view',
    name: 'MapView',
    package: 'maps',
    group: 'Maps',
    summary:
      'A MapLibre map on the loidolt basemap, recoloured with the theme and moved by keyboard as well as pointer.',
    notes: [
      'The default basemap is drawn in the loidolt palette from OpenFreeMap’s free, keyless OpenMapTiles tiles; `basemap="blank"` draws land colour only and makes no network requests. Pass `tiles` to use another OpenMapTiles-schema provider, or `mapStyle` for a style of your own.',
      'The canvas is named by `label` and described by `description` plus a sentence on the keyboard controls. Arrow keys pan and + and − zoom when it has focus; after a keyboard move, where the map landed is announced.',
      'A theme change repaints the basemap in place — no reload — and data layers with a paint function follow it too.',
      '`center` and `zoom` are bindable both ways. MapLibre loads in the browser only; the server renders the frame and description, and a browser without WebGL gets a message instead of a broken canvas.',
      'On a map no wider than 640px the attribution starts folded behind its (i) button, where MapLibre would only fold it after the first drag: open, it covers a fifth of a phone-width map.',
    ],
  },
  {
    slug: 'map-source',
    name: 'MapSource',
    package: 'maps',
    group: 'Maps',
    summary: 'GeoJSON (or any MapLibre source) for the layers inside it, with optional clustering.',
    notes: [
      'Replace the `data` object to update the map in place; the layers drawing it are untouched.',
      'Layers inside a `MapSource` pick up its id. Clusters come with `clusterColor()`, `clusterRadius()` and `expandCluster()` from `/core`.',
    ],
  },
  {
    slug: 'fill-layer',
    name: 'FillLayer',
    package: 'maps',
    group: 'Maps',
    summary: 'Polygons filled from a source, in the first series colour unless told otherwise.',
    notes: [
      '`paint` merges over themed defaults; pass a function of the colours to follow light and dark. Only changed properties are sent to MapLibre.',
      'Features with an id get a `hover` feature state, for `feature-state` expressions.',
    ],
  },
  {
    slug: 'line-layer',
    name: 'LineLayer',
    package: 'maps',
    group: 'Maps',
    summary: 'Lines — routes, boundaries, outlines — in the accent colour by default.',
  },
  {
    slug: 'circle-layer',
    name: 'CircleLayer',
    package: 'maps',
    group: 'Maps',
    summary: 'Points as circles, with a ring in the surface colour so they stand off the basemap.',
  },
  {
    slug: 'symbol-layer',
    name: 'SymbolLayer',
    package: 'maps',
    group: 'Maps',
    summary: 'Text and icons placed on features, labelled in the map label colour with a halo.',
    notes: [
      'Label fonts come from the glyph server (Noto Sans on OpenFreeMap), not the page’s fonts.',
    ],
  },
  {
    slug: 'fill-extrusion-layer',
    name: 'FillExtrusionLayer',
    package: 'maps',
    group: 'Maps',
    summary: 'Polygons raised into 3D by a height property.',
  },
  {
    slug: 'heatmap-layer',
    name: 'HeatmapLayer',
    package: 'maps',
    group: 'Maps',
    summary: 'Point density as a heatmap, coloured on the sequential ramp.',
  },
  {
    slug: 'raster-layer',
    name: 'RasterLayer',
    package: 'maps',
    group: 'Maps',
    summary: 'Raster tiles or a georeferenced image, such as a scanned plan.',
  },
  {
    slug: 'map-marker',
    name: 'MapMarker',
    package: 'maps',
    group: 'Maps',
    summary: 'The loidolt pin on a map: a real button with a name, and an optional popup.',
    notes: [
      'The pin points from its bottom-left corner, so it is anchored there. A marker with nothing to do is a named image rather than a dead tab stop.',
      'With a `popup`, pressing the marker opens it and moves focus in; Escape or the close button closes it and focus returns to the marker.',
    ],
  },
  {
    slug: 'map-popup',
    name: 'MapPopup',
    package: 'maps',
    group: 'Maps',
    summary: 'A non-modal panel pointing at a spot on the map.',
    notes: [
      'Named by `label`; focus moves in when it opens and back when it closes. Square, on the surface, without MapLibre’s tip.',
    ],
  },
  {
    slug: 'map-control',
    name: 'MapControl',
    package: 'maps',
    group: 'Maps',
    summary: 'Any content as a map control, stacked in a corner with MapLibre’s own.',
  },
  {
    slug: 'map-legend',
    name: 'MapLegend',
    package: 'maps',
    group: 'Maps',
    summary: 'A key for the colours on a map — categories or a continuous ramp.',
    notes: [
      'Inside a `MapView` it becomes a map control; outside one it sits in the page flow beside the map.',
    ],
  },
  {
    slug: 'map-legend-group',
    name: 'MapLegendGroup',
    package: 'maps',
    group: 'Maps',
    summary: 'Several legends in one control, each collapsible.',
  },
  {
    slug: 'coordinate-display',
    name: 'CoordinateDisplay',
    package: 'maps',
    group: 'Maps',
    summary:
      'The coordinate under the pointer, or at the centre for keyboard users, with the zoom.',
  },
  {
    slug: 'basemap-switcher',
    name: 'BasemapSwitcher',
    package: 'maps',
    group: 'Maps',
    summary: 'A toggle between the loidolt basemap, the plain one, and styles of your own.',
  },
  {
    slug: 'map-feature-list',
    name: 'MapFeatureList',
    package: 'maps',
    group: 'Maps',
    summary: 'Every place on a map as a list — the non-visual way to find one and go to it.',
    notes: [
      'Choosing an item flies the map there (or jumps, for reduced motion). Place it beside the map and pass the bound `map`.',
    ],
  },
  {
    slug: 'map-draw',
    name: 'MapDraw',
    package: 'maps',
    group: 'Maps',
    summary: 'Draw, measure, reshape and delete points, lines and areas on a map.',
    notes: [
      '`value` is plain GeoJSON: bind it, store it, or start with shapes of your own.',
      'Without a pointer, move the map with its arrow keys and press Enter, or use "Add map center". Backspace takes back a point and Escape stops drawing.',
      'Choose a shape on the map or in the list to drag its points. Dragging needs a pointer; from the keyboard, delete the shape and draw it again.',
    ],
  },
  {
    slug: 'layer-manager',
    name: 'LayerManager',
    package: 'maps',
    group: 'Maps',
    summary: 'A map control listing its layers, to show, fade and reorder them.',
    notes: [
      'Lists every layer placed with a layer component, topmost first, named by each layer’s `label`. Pass `layers` to offer only some.',
      'Reorder with the arrow buttons, or Alt + ↑ and ↓ anywhere in a row. Each move is announced ("Stops moved to position 1 of 4") and focus stays with the moved layer.',
      'Opacity sets every opacity property the layer type has — both text and icon for a symbol layer.',
    ],
  },
  {
    slug: 'deck-overlay',
    name: 'DeckOverlay',
    package: 'maps',
    group: 'Maps',
    summary: 'deck.gl layers drawn on the map, for data too large or too 3D for MapLibre alone.',
    notes: [
      "deck.gl is an optional peer. Register it once with `setDeckLoader(() => import('@deck.gl/mapbox'))`; until then the overlay draws nothing and calls `onUnavailable`.",
      'Drawn on its own canvas over the map by default. `interleaved` puts deck.gl layers among the map’s own, but needs a deck.gl release that supports your MapLibre major — deck.gl 9.4 does not yet support MapLibre 6.',
    ],
  },
  {
    slug: 'markdown',
    name: 'Markdown',
    package: 'docs',
    group: 'Docs',
    summary:
      'Markdown rendered into loidolt prose — safe by default, highlighted and diagrammed in the browser.',
    notes: [
      'Raw HTML in the markdown is shown as text, and links and images keep only safe URLs (`javascript:` and friends are dropped). Turn on `allowHtml` only for markdown you wrote, or with a `sanitize` hook.',
      'The first render is synchronous, so the whole document is in the server’s HTML. With Shiki registered (`setHighlighterLoader`), code is highlighted on the syntax tokens, so it follows light and dark with no second pass.',
      'Admonitions (`:::note`, `> [!TIP]`), footnotes, definition lists and task lists all render with their accessible names; every code block is keyboard-reachable and has a copy button.',
      'Mermaid fences become named pictures when Mermaid is registered, with the source kept in a disclosure beneath, and are redrawn in the theme’s colours when it changes.',
    ],
  },
  {
    slug: 'markdown-page',
    name: 'MarkdownPage',
    package: 'docs',
    group: 'Docs',
    summary:
      'A whole documentation page: title and description from frontmatter, the document, its contents and previous/next links.',
    notes: [
      'The document’s own `#` heading becomes the page title and is left out of the body, so the page has exactly one level-1 heading.',
      'The contents sit beside the page on wide screens and behind an "On this page" button on narrow ones.',
    ],
  },
  {
    slug: 'code-snippet',
    name: 'CodeSnippet',
    package: 'docs',
    group: 'Docs',
    summary: 'One highlighted block of code, with an optional filename and a copy button.',
    notes: [
      'Distinct from `CodeBlock` in `@loidolt/theme-svelte`, which is a single selectable value such as a key or a command.',
    ],
  },
  {
    slug: 'mermaid-diagram',
    name: 'MermaidDiagram',
    package: 'docs',
    group: 'Docs',
    summary:
      'A Mermaid diagram as a named picture, with a written description and its source to hand.',
    notes: [
      '`label` names the picture and `description` says what it shows — a diagram is only as accessible as its words. Until it is drawn, or if Mermaid is unavailable, the source stands in.',
    ],
  },
  {
    slug: 'table-of-contents',
    name: 'TableOfContents',
    package: 'docs',
    group: 'Docs',
    summary: 'The headings of a page, marking the one being read.',
    notes: [
      'The current heading is `aria-current="location"`. Scroll tracking looks only inside `container`, and stops when unmounted.',
    ],
  },
  {
    slug: 'toc-panel',
    name: 'TocPanel',
    package: 'docs',
    group: 'Docs',
    summary: 'A table of contents beside the page, or behind a button on narrow screens.',
    notes: [
      'Both forms render on the server and CSS picks one by width, so nothing jumps on load. Following a link closes the drawer.',
    ],
  },
  {
    slug: 'docs-hub',
    name: 'DocsHub',
    package: 'docs',
    group: 'Docs',
    summary: 'An index of documentation: sections, each a grid of page cards.',
  },
  {
    slug: 'docs-card',
    name: 'DocsCard',
    package: 'docs',
    group: 'Docs',
    summary: 'A page in a docs index — the whole card is the link.',
    notes: ['External links open in a new tab and say so to assistive tech.'],
  },
];

export const bySlug = new Map(entries.map((entry) => [entry.slug, entry]));

export const grouped = GROUPS.map((group) => ({
  group,
  items: entries.filter((entry) => entry.group === group),
})).filter((section) => section.items.length > 0);
