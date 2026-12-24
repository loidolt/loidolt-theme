import { render } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import Accordion from '../src/lib/components/Accordion.svelte';
import SignaturePad from '../src/lib/components/SignaturePad.svelte';
import Dropzone from '../src/lib/components/Dropzone.svelte';
import MediaCarousel from '../src/lib/components/MediaCarousel.svelte';
import MediaGrid from '../src/lib/components/MediaGrid.svelte';
import AspectRatio from '../src/lib/components/AspectRatio.svelte';
import AudioPlayer from '../src/lib/components/AudioPlayer.svelte';
import MediaEmbed from '../src/lib/components/MediaEmbed.svelte';
import VideoPlayer from '../src/lib/components/VideoPlayer.svelte';
import DataTableColumnVisibility from '../src/lib/components/DataTableColumnVisibility.svelte';
import DataTableFacetedFilter from '../src/lib/components/DataTableFacetedFilter.svelte';
import DataTablePagination from '../src/lib/components/DataTablePagination.svelte';
import DataTableSearch from '../src/lib/components/DataTableSearch.svelte';
import { createDataTable } from '../src/lib/data-table.svelte.js';
import DataTableHarness from './fixtures/DataTableHarness.svelte';
import ActiveFilterChips from '../src/lib/components/ActiveFilterChips.svelte';
import FilterPanel from '../src/lib/components/FilterPanel.svelte';
import Toolbar from '../src/lib/components/Toolbar.svelte';
import Alert from '../src/lib/components/Alert.svelte';
import AlertDialog from '../src/lib/components/AlertDialog.svelte';
import AppShell from '../src/lib/components/AppShell.svelte';
import TabBar from '../src/lib/components/TabBar.svelte';
import Avatar from '../src/lib/components/Avatar.svelte';
import Combobox from '../src/lib/components/Combobox.svelte';
import MultiSelect from '../src/lib/components/MultiSelect.svelte';
import OTPInput from '../src/lib/components/OTPInput.svelte';
import PasswordInput from '../src/lib/components/PasswordInput.svelte';
import Slider from '../src/lib/components/Slider.svelte';
import Badge from '../src/lib/components/Badge.svelte';
import Brand from '../src/lib/components/Brand.svelte';
import Breadcrumbs from '../src/lib/components/Breadcrumbs.svelte';
import Button from '../src/lib/components/Button.svelte';
import DescriptionList from '../src/lib/components/DescriptionList.svelte';
import Card from '../src/lib/components/Card.svelte';
import Checkbox from '../src/lib/components/Checkbox.svelte';
import ContextBar from '../src/lib/components/ContextBar.svelte';
import Dialog from '../src/lib/components/Dialog.svelte';
import ShortcutHelp from '../src/lib/components/ShortcutHelp.svelte';
import { createCommands } from '../src/lib/commands.svelte.js';
import Drawer from '../src/lib/components/Drawer.svelte';
import DropdownMenu from '../src/lib/components/DropdownMenu.svelte';
import EmptyState from '../src/lib/components/EmptyState.svelte';
import AdventureBook from '../src/lib/components/AdventureBook.svelte';
import GameMenu from '../src/lib/components/GameMenu.svelte';
import Hero from '../src/lib/components/Hero.svelte';
import MediaCard from '../src/lib/components/MediaCard.svelte';
import IslandWorld from '../src/lib/components/IslandWorld.svelte';
import ModelViewer from '../src/lib/components/ModelViewer.svelte';
import SiteFooter from '../src/lib/components/SiteFooter.svelte';
import Terrain from '../src/lib/components/Terrain.svelte';
import Timeline from '../src/lib/components/Timeline.svelte';
import IconButton from '../src/lib/components/IconButton.svelte';
import Input from '../src/lib/components/Input.svelte';
import ImageViewer from '../src/lib/components/ImageViewer.svelte';
import Label from '../src/lib/components/Label.svelte';
import PageHeader from '../src/lib/components/PageHeader.svelte';
import Pagination from '../src/lib/components/Pagination.svelte';
import Panel from '../src/lib/components/Panel.svelte';
import Popover from '../src/lib/components/Popover.svelte';
import Section from '../src/lib/components/Section.svelte';
import Tabs from '../src/lib/components/Tabs.svelte';
import ToggleGroup from '../src/lib/components/ToggleGroup.svelte';
import Topbar from '../src/lib/components/Topbar.svelte';
import NumberField from '../src/lib/components/NumberField.svelte';
import Progress from '../src/lib/components/Progress.svelte';
import RadioGroup from '../src/lib/components/RadioGroup.svelte';
import Select from '../src/lib/components/Select.svelte';
import Separator from '../src/lib/components/Separator.svelte';
import Skeleton from '../src/lib/components/Skeleton.svelte';
import SkipLink from '../src/lib/components/SkipLink.svelte';
import Spinner from '../src/lib/components/Spinner.svelte';
import StageStepper from '../src/lib/components/StageStepper.svelte';
import LiveRegion from '../src/lib/components/LiveRegion.svelte';
import Switch from '../src/lib/components/Switch.svelte';
import Table from '../src/lib/components/Table.svelte';
import Textarea from '../src/lib/components/Textarea.svelte';
import AnnotatedText from '../src/lib/components/AnnotatedText.svelte';
import Toast from '../src/lib/components/Toast.svelte';
import ToastViewport from '../src/lib/components/ToastViewport.svelte';
import Tooltip from '../src/lib/components/Tooltip.svelte';
import FieldHarness from './fixtures/FieldHarness.svelte';
import FieldsetHarness from './fixtures/FieldsetHarness.svelte';
import TableHarness from './fixtures/TableHarness.svelte';
import WorkspaceHarness from './fixtures/WorkspaceHarness.svelte';

const sheetTable = () =>
  createDataTable({
    data: Array.from({ length: 12 }, (_, index) => ({ name: `Sheet ${index}`, stock: 'birch' })),
    columns: [
      { id: 'name', header: 'Name', sortable: true },
      { id: 'stock', header: 'Stock' },
    ],
    pageSize: 5,
  });

const gallery = [
  { kind: 'image' as const, src: 'a.jpg', alt: 'Bracket', caption: 'First cut' },
  { kind: 'video' as const, src: 'c.mp4', title: 'Cutting run' },
];

const text = (value: string) => createRawSnippet(() => ({ render: () => value }));

// jsdom cannot compute pseudo-element styles, which makes axe's contrast rule emit misleading
// "not implemented" warnings. Chromium owns that style-dependent rule in tests/e2e; this suite
// keeps the fast semantic checks.
const scan = (element: Element) =>
  axe(element, { rules: { 'color-contrast': { enabled: false } } });

/** Snippet whose markup uses the parameter Tabs passes to its panel. */
const tabPanel = createRawSnippet<[{ value: string }]>((args) => ({
  render: () => `<p>Panel ${args().value}</p>`,
}));

/** Snippet whose markup uses the parameter Accordion passes to its panel. */
const disclosurePanel = createRawSnippet<[{ value: string }]>((args) => ({
  render: () => `<p>Body ${args().value}</p>`,
}));

const cases: Array<[string, Parameters<typeof render>[0], Record<string, unknown>]> = [
  [
    'Alert',
    Alert,
    { title: 'Export ready', children: text('All checks passed.'), variant: 'success' },
  ],
  ['Alert (body only)', Alert, { children: text('2 fields need attention.') }],
  ['AppShell', AppShell, { children: text('<p>Content</p>') }],
  ['AppShell (embedded)', AppShell, { children: text('<p>Content</p>'), embedded: true }],
  [
    'AppShell (tab bar)',
    AppShell,
    {
      children: text('<p>Content</p>'),
      tabBar: text('<nav class="ldt-tab-bar" aria-label="Primary"><a href="/">Today</a></nav>'),
    },
  ],
  [
    'TabBar',
    TabBar,
    {
      items: [
        {
          label: 'Today',
          href: '/today',
          current: true,
          icon: text('<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" /></svg>'),
        },
        { label: 'Plan', href: '/plan' },
      ],
    },
  ],
  [
    'Accordion',
    Accordion,
    {
      items: [
        { value: 'materials', title: 'Materials' },
        { value: 'tolerances', title: 'Tolerances' },
      ],
      children: disclosurePanel,
      value: 'materials',
    },
  ],
  [
    'Breadcrumbs',
    Breadcrumbs,
    { items: [{ label: 'Projects', href: '/projects' }, { label: 'Terrain' }] },
  ],
  ['Brand', Brand, { name: 'Loidolt', meta: 'Studio' }],
  ['ContextBar', ContextBar, { section: 'Files', title: 'terrain.svg' }],
  ['Input', Input, { 'aria-label': 'Project name' }],
  ['Label', Label, { for: 'field-1', children: text('Project name') }],
  ['PageHeader', PageHeader, { eyebrow: 'Projects', title: 'Terrain' }],
  ['Panel', Panel, { title: 'Layers', children: text('<p>Contents</p>') }],
  [
    'Tabs (rail)',
    Tabs,
    {
      label: 'Settings',
      variant: 'rail',
      orientation: 'vertical',
      tabs: [
        { value: 'a', label: 'Place', description: 'Where and how big' },
        { value: 'b', label: 'Water' },
      ],
      children: tabPanel,
      panelHeader: text('<input aria-label="Find a setting" />'),
    },
  ],
  ['Section', Section, { title: 'Recent', children: text('<p>Contents</p>') }],
  [
    'Tabs',
    Tabs,
    {
      label: 'Project views',
      tabs: [
        { value: 'design', label: 'Design' },
        { value: 'proof', label: 'Proof' },
      ],
      children: tabPanel,
    },
  ],
  ['Topbar', Topbar, { brand: text('<span>Loidolt</span>') }],
  ['Topbar as a drag region', Topbar, { brand: text('<span>Loidolt</span>'), dragRegion: true }],
  ['Badge', Badge, { children: text('Ready'), variant: 'success' }],
  ['Button', Button, { children: text('Create project'), variant: 'primary' }],
  [
    'DescriptionList',
    DescriptionList,
    {
      items: [
        { term: 'Built', description: '2024' },
        { term: 'Source', description: 'GitHub', href: 'https://github.com' },
      ],
    },
  ],
  ['Card', Card, { title: 'Terrain project', children: text('Details'), headingLevel: 2 }],
  ['Checkbox', Checkbox, { children: text('Alignment guides') }],
  ['Checkbox (label prop)', Checkbox, { label: 'Alignment guides' }],
  ['Field', FieldHarness, { label: 'Contact email', description: 'Delivery updates only.' }],
  ['Field (invalid)', FieldHarness, { label: 'Contact email', error: 'Enter a full address' }],
  [
    'EmptyState',
    EmptyState,
    {
      title: 'No projects yet',
      description: 'Create one to get going.',
      actions: text('<button type="button">New project</button>'),
    },
  ],
  ['Fieldset', FieldsetHarness, { legend: 'Output formats', description: 'Pick at least one.' }],
  ['Fieldset (invalid)', FieldsetHarness, { legend: 'Output formats', error: 'Choose a format' }],
  ['IconButton', IconButton, { label: 'Add item', children: text('+') }],
  [
    'ImageViewer',
    ImageViewer,
    {
      src: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
      alt: 'Scanned page',
      width: 400,
      height: 600,
      selectedRegionId: 'r1',
      regions: [
        { id: 'r1', x: 0, y: 0, width: 100, height: 40, label: 'Heading', variant: 'success' },
        { id: 'r2', x: 0, y: 60, width: 300, height: 90, label: 'Paragraph, low confidence' },
      ],
    },
  ],
  ['Pagination', Pagination, { count: 120, perPage: 10, page: 3 }],
  ['NumberField', NumberField, { label: 'Layer count', min: 1, max: 40, value: 12 }],
  ['Progress', Progress, { value: 72, label: 'Generation progress' }],
  ['Progress (indeterminate)', Progress, { label: 'Uploading' }],
  [
    'RadioGroup',
    RadioGroup,
    {
      label: 'Workspace mode',
      options: [
        { value: 'design', label: 'Design' },
        { value: 'proof', label: 'Proof' },
      ],
    },
  ],
  [
    'Select',
    Select,
    {
      label: 'Export format',
      placeholder: 'Choose a format',
      options: [{ value: 'svg', label: 'SVG vector' }],
    },
  ],
  ['Separator (vertical)', Separator, { orientation: 'vertical' }],
  ['Skeleton', Skeleton, { width: 120, height: 16 }],
  ['SkipLink', SkipLink, { targetId: 'main' }],
  ['Avatar', Avatar, { name: 'Ada Lovelace' }],
  ['Avatar (decorative)', Avatar, { initials: 'AL' }],
  [
    'Combobox',
    Combobox,
    { label: 'Stock', value: 'birch', options: [{ value: 'birch', label: 'Birch ply' }] },
  ],
  [
    'MultiSelect',
    MultiSelect,
    { label: 'Stock', value: ['birch'], options: [{ value: 'birch', label: 'Birch ply' }] },
  ],
  ['OTPInput', OTPInput, { label: 'Verification code' }],
  ['PasswordInput', PasswordInput, { 'aria-label': 'Password' }],
  ['Slider', Slider, { label: 'Kerf', value: 2 }],
  ['Slider (range)', Slider, { label: 'Thickness', value: [2, 8], ticks: true, step: 2 }],
  ['Badge (count)', Badge, { count: 140, label: 'queued jobs', live: true, dot: true }],
  [
    'RadioGroup (described)',
    RadioGroup,
    {
      label: 'Finish',
      options: [{ value: 'raw', label: 'Raw', description: 'Straight off the laser.' }],
    },
  ],
  [
    'Progress (formatted)',
    Progress,
    { label: 'Cutting', value: 3, max: 12, showValue: true, variant: 'success' },
  ],
  ['Skeleton (lines)', Skeleton, { variant: 'text', lines: 3 }],
  [
    'ActiveFilterChips',
    ActiveFilterChips,
    {
      items: [{ value: 'status', label: 'Status: Ready' }],
      onRemove: () => {},
      onClearAll: () => {},
    },
  ],
  [
    'FilterPanel',
    FilterPanel,
    { open: true, activeCount: 1, onClear: () => {}, children: text('Filters') },
  ],
  [
    'Toolbar',
    Toolbar,
    {
      label: 'Sheet tools',
      roving: true,
      children: text('<button data-roving-item>Filter</button>'),
    },
  ],
  ['DataTable', DataTableHarness, { options: { selection: 'multiple' } }],
  [
    'DataTable (single, editable)',
    DataTableHarness,
    { options: { selection: 'single' }, editable: true, onEdit: () => {} },
  ],
  ['DataTable (empty)', DataTableHarness, { count: 0 }],
  ['DataTableSearch', DataTableSearch, { table: sheetTable() }],
  ['DataTableFacetedFilter', DataTableFacetedFilter, { table: sheetTable(), column: 'stock' }],
  ['DataTableColumnVisibility', DataTableColumnVisibility, { table: sheetTable() }],
  ['DataTablePagination', DataTablePagination, { table: sheetTable() }],
  ['AspectRatio', AspectRatio, { ratio: 'photo', children: text('Frame') }],
  [
    'VideoPlayer',
    VideoPlayer,
    {
      src: 'cut.mp4',
      label: 'Cutting demo',
      tracks: [{ src: 'en.vtt', srclang: 'en', label: 'English' }],
    },
  ],
  ['AudioPlayer', AudioPlayer, { src: 'talk.mp3', title: 'Shop talk', artist: 'Loidolt' }],
  ['MediaEmbed', MediaEmbed, { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Assembly guide' }],
  // The loaded state is an iframe, which axe-core cannot enter under jsdom; its title is
  // asserted in media.test.ts instead.
  [
    'Hero',
    Hero,
    { title: 'Crater Lake', description: 'Birch', actions: text('<a href="/">See it</a>') },
  ],
  [
    'MediaCard',
    MediaCard,
    {
      href: '/crater',
      title: 'Crater Lake',
      meta: 'Wood',
      media: text('<img src="a.jpg" alt="" />'),
      headingLevel: 2,
    },
  ],
  [
    'AdventureBook',
    AdventureBook,
    {
      id: 'book',
      title: 'Adventure book',
      chapters: [
        {
          title: 'Islands',
          stamps: [
            { id: 'ann', name: 'Ann', hint: 'Visit', seed: 'ann', earned: '2026-12-24T12:00:00Z' },
            { id: 'home', name: 'Home', hint: 'Visit', seed: 'home' },
          ],
        },
      ],
      news: ['ann'],
    },
  ],
  [
    'GameMenu',
    GameMenu,
    {
      id: 'game-menu',
      title: 'Menu',
      groups: [{ label: 'Islands', items: [{ label: 'Ann', href: '/ann', current: true }] }],
    },
  ],
  [
    'IslandWorld',
    IslandWorld,
    {
      islands: [
        {
          id: 'ann',
          name: 'Ann',
          href: '/ann',
          places: [{ id: 'about', label: 'About', href: '/about', kind: 'cabin' }],
        },
      ],
      visiting: 'ann',
      title: 'Family',
      hrefFor: (path: string | null) => (path ? `?visit=${path}` : '/'),
    },
  ],
  ['ModelViewer', ModelViewer, { src: 'bracket.glb', label: 'A shelf bracket' }],
  [
    'SiteFooter',
    SiteFooter,
    { title: 'Say hello', href: '/contact', navigation: text('<a href="/">Home</a>') },
  ],
  ['Terrain', Terrain, { seed: 'crater-lake', animated: true }],
  [
    'Timeline',
    Timeline,
    { items: [{ id: 'a', title: 'First map', when: '2019', href: '/first' }], headingLevel: 2 },
  ],
  ['MediaGrid', MediaGrid, { items: gallery, label: 'Cut gallery' }],
  [
    'MediaCarousel',
    MediaCarousel,
    { items: gallery, label: 'Featured', autoplay: true, showThumbnails: true },
  ],
  ['SignaturePad', SignaturePad, { label: 'Customer signature', name: 'signature' }],
  ['Dropzone', Dropzone, { label: 'Drop PDFs', hint: 'PDF only', accept: '.pdf', name: 'docs' }],
  ['Dropzone (disabled)', Dropzone, { disabled: true }],
  ['SignaturePad (typed)', SignaturePad, { label: 'Signature', mode: 'type' }],
  ['Spinner', Spinner, { label: 'Generating preview' }],
  ['LiveRegion', LiveRegion, { message: 'Three results' }],
  [
    'StageStepper',
    StageStepper,
    {
      steps: [
        { id: 'upload', label: 'Upload', state: 'done' },
        { id: 'convert', label: 'Convert', state: 'skipped', description: 'Nothing to convert.' },
        { id: 'package', label: 'Package', state: 'running', progress: 40 },
        { id: 'verify', label: 'Verify', state: 'failed' },
        { id: 'publish', label: 'Publish', state: 'pending' },
      ],
    },
  ],
  [
    'StageStepper (vertical, selectable)',
    StageStepper,
    {
      orientation: 'vertical',
      steps: [
        { id: 'upload', label: 'Upload', state: 'done', progress: 100 },
        { id: 'package', label: 'Package', state: 'running' },
      ],
      onSelect: () => {},
    },
  ],
  ['Switch', Switch, { children: text('Live preview') }],
  [
    'Table',
    Table,
    { caption: 'Recent projects', children: text('<tbody><tr><td>A</td></tr></tbody>') },
  ],
  ['Table (sortable)', TableHarness, { rows: [{ name: 'bracket.svg', sheets: 3 }] }],
  ['Table (empty)', TableHarness, { rows: [] }],
  ['Textarea', Textarea, { boxed: true, 'aria-label': 'Project note' }],
  [
    'AnnotatedText',
    AnnotatedText,
    {
      label: 'Page text',
      value: 'Two sheets of ply',
      marks: [{ id: 'a', start: 4, end: 10, variant: 'warning', label: 'Low confidence' }],
    },
  ],
  [
    'ToggleGroup',
    ToggleGroup,
    {
      label: 'Tool',
      value: 'select',
      options: [
        { value: 'select', label: 'Select' },
        { value: 'draw', label: 'Draw' },
      ],
    },
  ],
  [
    'ToggleGroup (multiple)',
    ToggleGroup,
    {
      label: 'Layers',
      multiple: true,
      options: [
        { value: 'grid', label: 'Grid' },
        { value: 'guides', label: 'Guides' },
      ],
    },
  ],
  [
    'Toast',
    Toast,
    { title: 'Export queued', description: 'Preparing files.', onDismiss: () => {} },
  ],
  ['ToastViewport', ToastViewport, { children: text('<p>Nothing yet</p>') }],
  ['Tooltip', Tooltip, { content: 'Precise settings', trigger: text('Settings') }],
  ['Workspace', WorkspaceHarness, { withSidebar: true, withInspector: true }],
  [
    'Workspace (resizable)',
    WorkspaceHarness,
    { withSidebar: true, withInspector: true, resizable: true, storageKey: 'a11y-split' },
  ],
];

describe('component accessibility', () => {
  it.each(cases)('has no axe violations: %s', async (_name, Component, props) => {
    const view = render(Component, props);
    expect((await scan(view.container)).violations).toEqual([]);
    view.unmount();
  });

  it('has no violations while a dialog is open', async () => {
    const user = userEvent.setup();
    const view = render(Dialog, {
      title: 'Export package',
      trigger: text('Open export'),
      children: text('<p>Review the project.</p>'),
      footer: text('<button type="button">Confirm</button>'),
    });
    await user.click(view.getByRole('button', { name: 'Open export' }));
    expect((await scan(document.body)).violations).toEqual([]);
  });

  it('has no violations while a drawer is open', async () => {
    const user = userEvent.setup();
    const view = render(Drawer, {
      title: 'Navigation',
      trigger: text('Menu'),
      children: text('<p>Links go here.</p>'),
    });
    await user.click(view.getByRole('button', { name: 'Menu' }));
    expect((await scan(document.body)).violations).toEqual([]);
  });

  it('has no violations while the shortcut help is open', async () => {
    const commands = createCommands({ platform: 'mac' });
    commands.registerAll([
      { id: 'save', label: 'Save', shortcut: 'Mod+S', handler: () => {} },
      {
        id: 'next',
        label: 'Next item',
        group: 'Navigation',
        shortcut: ['Alt+ArrowDown', 'J'],
        handler: () => {},
      },
    ]);
    const user = userEvent.setup();
    const view = render(ShortcutHelp, { commands, trigger: text('Shortcuts') });
    await user.click(view.getByRole('button', { name: 'Shortcuts' }));
    expect((await scan(document.body)).violations).toEqual([]);
    commands.destroy();
  });

  it('has no violations while a confirmation is open', async () => {
    const user = userEvent.setup();
    const view = render(AlertDialog, {
      title: 'Delete terrain.svg?',
      description: 'This cannot be undone.',
      trigger: text('<span>Delete</span>'),
      confirmVariant: 'danger',
    });
    await user.click(view.getByRole('button', { name: 'Delete' }));
    expect((await scan(document.body)).violations).toEqual([]);
  });

  it('has no violations while a dropdown menu is open', async () => {
    const user = userEvent.setup();
    const view = render(DropdownMenu, {
      trigger: text('Actions'),
      groupLabel: 'Project',
      items: [
        { value: 'rename', label: 'Rename', hint: '⌘R' },
        { value: 'delete', label: 'Delete' },
      ],
    });
    await user.click(view.getByRole('button', { name: 'Actions' }));
    // Floating content stays visibility:hidden in jsdom; wait on text, not role-by-name.
    await view.findByText('Rename');
    expect((await scan(document.body)).violations).toEqual([]);
  });

  it('has no violations while a popover is open', async () => {
    const user = userEvent.setup();
    const view = render(Popover, {
      trigger: text('Filters'),
      children: text('<p>Filter options.</p>'),
    });
    await user.click(view.getByRole('button', { name: 'Filters' }));
    expect((await scan(document.body)).violations).toEqual([]);
  });
});
