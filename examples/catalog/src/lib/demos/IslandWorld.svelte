<script lang="ts">
  import { IslandWorld, Terrain, type WorldIsland } from '@loidolt/theme-svelte';

  const HOME = '#island-world-demo';
  const item = (id: string, label: string) => ({ id, label, href: HOME });
  const islands: WorldIsland[] = [
    {
      id: 'home',
      name: 'Home',
      description: 'What everyone made together',
      palette: 'moss',
      places: [
        { id: 'projects', kind: 'lighthouse', label: 'All projects', href: HOME },
        { id: 'map', kind: 'observatory', label: 'Map', href: HOME, action: 'Open the map' },
        { id: 'contact', kind: 'post', label: 'Contact', href: HOME },
      ],
    },
    {
      id: 'robin',
      name: 'Robin',
      description: 'Furniture and small electronics',
      theme: 'airfield',
      tint: 'teal',
      places: [
        {
          id: 'wood',
          kind: 'sawmill',
          label: 'Woodworking',
          description: 'Two pieces',
          href: HOME,
          items: [item('shelf', 'Corner shelf'), item('stool', 'Step stool')],
        },
        {
          id: 'lab',
          kind: 'workshop',
          label: 'Lab',
          href: HOME,
          items: [item('lamp', 'Reading lamp')],
        },
        { id: 'about', kind: 'tower', label: 'About', href: HOME },
      ],
    },
    {
      id: 'ann',
      name: 'Ann',
      description: 'Trails and races',
      theme: 'resort',
      tint: 'purple',
      places: [
        {
          id: 'races',
          kind: 'lodge',
          label: 'Races',
          href: HOME,
          items: [{ ...item('hill', 'Hill climb'), shape: 'medal' }],
        },
        { id: 'about', kind: 'lookout', label: 'About', href: HOME },
      ],
    },
  ];
  /** A site has an address for each visit; this page only has its hash. */
  const VISIT = '#visit-';
  const hrefFor = (path: string | null) => (path ? VISIT + path.replaceAll('/', '.') : HOME);
  const ids = islands.flatMap(({ id, places }) => [
    id,
    ...places.flatMap((place) => [
      `${id}.${place.id}`,
      ...(place.items ?? []).map((each) => `${id}.${place.id}.${each.id}`),
    ]),
  ]);
  let visiting = $state<string | null>(null);
  const read = () => {
    const { hash } = location;
    visiting = hash.startsWith(VISIT) ? hash.slice(VISIT.length).replaceAll('.', '/') : null;
  };
  $effect(() => {
    read();
  });
</script>

<svelte:window onhashchange={read} />

<div id="island-world-demo">
  <!-- Targets of the visit links. -->
  {#each ids as id (id)}<span id="visit-{id}"></span>{/each}
  <IslandWorld
    {islands}
    {visiting}
    {hrefFor}
    title="The islands"
    description="Pick one to see what is on it."
    shortcut={{ href: HOME, label: 'See all projects' }}
  >
    {#snippet fallback()}<Terrain seed="home" palette="moss" />{/snippet}
  </IslandWorld>
</div>
