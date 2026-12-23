<script lang="ts">
  import { Terrain } from '@loidolt/theme-svelte';

  const islands = [
    { seed: 'crater-lake', palette: 'warm' },
    { seed: 'grand-teton', palette: 'moss' },
    { seed: 'point-reyes', palette: 'slate' },
  ] as const;
</script>

<div class="ldt-grid" style="--ldt-min: 14rem;">
  {#each islands as { seed, palette } (seed)}
    <!-- It fills the nearest positioned parent. -->
    <div style="position: relative; aspect-ratio: 4 / 3;">
      <Terrain {seed} {palette} ratio={4 / 3} detail={40} />
    </div>
  {/each}
</div>
