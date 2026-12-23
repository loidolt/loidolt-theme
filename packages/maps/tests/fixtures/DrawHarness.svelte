<script lang="ts">
  import MapView from '../../src/lib/components/MapView.svelte';
  import MapDraw from '../../src/lib/components/MapDraw.svelte';
  import type { FeatureCollection } from '../../src/lib/core/types.js';

  interface Props {
    value?: FeatureCollection;
    onChange?: (value: FeatureCollection) => void;
  }

  let { value = { type: 'FeatureCollection', features: [] }, onChange }: Props = $props();
</script>

<MapView label="Sketch" basemap="blank" center={[5, 5]}>
  <MapDraw bind:value {onChange} />
</MapView>
