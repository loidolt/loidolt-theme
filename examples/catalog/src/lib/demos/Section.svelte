<script lang="ts">
  import { Button, Card, Section } from '@loidolt/theme-svelte';
</script>

<Section eyebrow="Projects" title="Your recent work" headingLevel={3}>
  {#snippet actions()}<Button variant="primary" size="sm">Create project</Button>{/snippet}
  <div class="ldt-grid">
    <Card title="Crater Lake" headingLevel={4}>Updated today</Card>
    <Card title="Grand Teton" headingLevel={4}>Updated yesterday</Card>
  </div>
</Section>

<Section title="On a public page" size="lg" headingLevel={3}>
  <p>The large size suits a page that visitors read rather than work in.</p>
</Section>
