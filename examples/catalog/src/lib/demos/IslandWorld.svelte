<script lang="ts">
  import { IslandWorld, Terrain, type WorldIsland } from '@loidolt/theme-svelte';

  const HOME = '#island-world-demo';
  const islands: WorldIsland[] = [
    {
      id: 'home',
      name: 'Home',
      description: 'What everyone made together',
      visitHref: '#visit-home',
      palette: 'moss',
      places: [
        { id: 'projects', kind: 'lighthouse', label: 'All projects', href: HOME },
        { id: 'map', kind: 'map', label: 'Map', href: HOME },
        { id: 'contact', kind: 'mailbox', label: 'Contact', href: HOME },
      ],
    },
    {
      id: 'robin',
      name: 'Robin',
      description: 'Furniture and small electronics',
      visitHref: '#visit-robin',
      places: [
        { id: 'shelf', kind: 'project', label: 'Corner shelf', href: HOME },
        { id: 'lamp', kind: 'project', label: 'Reading lamp', href: HOME, palette: 'slate' },
        { id: 'about', kind: 'cabin', label: 'About', href: HOME },
        { id: 'races', kind: 'flag', label: 'Races', href: HOME },
        { id: 'lab', kind: 'workshop', label: 'Lab', href: HOME },
      ],
    },
  ];
  let visiting = $state<string | null>(null);
  const read = () => (visiting = location.hash.replace('#visit-', ''));
  $effect(() => {
    read();
  });
</script>

<svelte:window onhashchange={read} />

<div id="island-world-demo">
  <!-- Targets of the visit links, which on a site would be addresses of their own. -->
  {#each islands as island (island.id)}<span id="visit-{island.id}"></span>{/each}
  <IslandWorld
    {islands}
    {visiting}
    title="The islands"
    description="Pick one to see what is on it."
    homeHref={HOME}
  >
    {#snippet fallback()}<Terrain seed="home" palette="moss" />{/snippet}
  </IslandWorld>
</div>
