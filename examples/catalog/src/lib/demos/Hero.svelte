<script lang="ts">
  import { Button, Hero, Terrain } from '@loidolt/theme-svelte';
</script>

<div class="ldt-stack" id="hero-demo">
  <Hero
    title="Crater Lake"
    description="Fourteen layers of birch, cut from a survey of the crater."
    headingLevel={3}
  >
    {#snippet media()}
      <Terrain seed="crater-lake" focus={[0.76, 0.5]} spread={0.72} align="xMaxYMid" animated />
    {/snippet}
    {#snippet actions()}
      <Button variant="primary" size="lg">See how it was made</Button>
      <Button size="lg">All projects</Button>
    {/snippet}
  </Hero>

  <Hero title="Projects" size="sm" headingLevel={3}>
    {#snippet lead()}Workshop{/snippet}
    {#snippet media()}
      <Terrain seed="projects" palette="moss" focus={[0.8, 0.5]} ratio={3} align="xMaxYMid" />
    {/snippet}
  </Hero>
</div>
