<script lang="ts">
  import { asset } from '$app/paths';
  import { ModelViewer, Terrain } from '@loidolt/theme-svelte';
</script>

<ModelViewer src={asset('media/sample-bracket.glb')} label="A shelf bracket">
  {#snippet backdrop()}<Terrain seed="bracket" palette="slate" levels={3} />{/snippet}
</ModelViewer>
