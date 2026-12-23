<script lang="ts">
  import { MapDraw, MapView, type FeatureCollection } from '@loidolt/theme-maps';
  import { areas, portland } from '$lib/sample-geo.js';

  let drawings = $state.raw<FeatureCollection>(areas);
</script>

<MapView label="Map to draw on" center={portland} zoom={11.4} height={420}>
  <MapDraw bind:value={drawings} />
</MapView>
