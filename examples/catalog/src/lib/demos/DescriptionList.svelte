<script lang="ts">
  import { DescriptionList } from '@loidolt/theme-svelte';

  const facts = [
    { term: 'Built', description: 'March 2024' },
    { term: 'Material', description: '3 mm birch plywood' },
    { term: 'Source', description: 'loidolt/terrain', href: 'https://github.com/loidolt' },
  ];
</script>

<div class="ldt-grid" style="--ldt-min: 16rem;">
  <DescriptionList items={facts} />
  <DescriptionList items={facts} layout="inline" />
</div>
