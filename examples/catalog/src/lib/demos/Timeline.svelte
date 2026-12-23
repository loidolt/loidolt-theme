<script lang="ts">
  import { Badge, Timeline, type TimelineItem } from '@loidolt/theme-svelte';

  const items: (TimelineItem & { result?: string })[] = [
    {
      id: 'shop',
      when: '2022 to now',
      title: 'Workshop lead',
      meta: 'Loidolt Studio',
      description: 'Runs the laser and the finishing room.',
      current: true,
    },
    {
      id: 'fair',
      when: 'June 2021',
      title: 'County maker fair',
      href: '#timeline-demo',
      result: 'Best in show',
    },
    { id: 'first', when: '2019', title: 'First relief map' },
  ];
</script>

<div id="timeline-demo">
  <Timeline {items} headingLevel={3}>
    {#snippet children(item)}
      {#if item.result}<Badge variant="accent">{item.result}</Badge>{/if}
    {/snippet}
  </Timeline>
</div>
