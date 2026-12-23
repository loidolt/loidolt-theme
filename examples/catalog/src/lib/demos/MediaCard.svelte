<script lang="ts">
  import { Badge, MediaCard, Terrain } from '@loidolt/theme-svelte';
</script>

<div class="ldt-stack" id="media-card-demo" style="--ldt-gap: var(--loidolt-space-8);">
  <MediaCard
    href="#media-card-demo"
    title="Crater Lake"
    meta="Woodworking · 2024"
    description="Fourteen layers of birch, cut from a survey of the crater and stained by depth."
    layout="wide"
    ratio="16 / 10"
  >
    {#snippet media()}<Terrain seed="crater-lake" />{/snippet}
  </MediaCard>

  <div class="ldt-grid" style="--ldt-min: 14rem;">
    <MediaCard href="#media-card-demo" title="Grand Teton" meta="Woodworking">
      {#snippet media()}<Terrain seed="grand-teton" palette="moss" detail={40} />{/snippet}
      {#snippet badge()}<Badge variant="accent">New</Badge>{/snippet}
    </MediaCard>
    <MediaCard href="#media-card-demo" title="Point Reyes" meta="Acrylic">
      {#snippet media()}<Terrain seed="point-reyes" palette="slate" detail={40} />{/snippet}
    </MediaCard>
  </div>
</div>
