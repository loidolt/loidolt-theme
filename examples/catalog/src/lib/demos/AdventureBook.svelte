<script lang="ts">
  import { AdventureBook, Button, type AdventureChapter } from '@loidolt/theme-svelte';

  let docked = $state<string>();
  let news = $state<string[]>([]);
  const chapters = $derived<AdventureChapter[]>([
    {
      title: 'Islands',
      stamps: [
        {
          id: 'robin',
          name: 'Robin',
          hint: 'Visit this island',
          seed: 'robin',
          tint: 'teal',
          earned: '2026-07-04T12:00:00Z',
        },
        { id: 'ann', name: 'Ann', hint: 'Visit this island', seed: 'ann', tint: 'purple' },
      ],
    },
    {
      title: 'Adventures',
      stamps: [
        {
          id: 'voyage',
          name: 'First voyage',
          hint: 'Sail to an island and dock there',
          earned: docked,
        },
        { id: 'night', name: 'Night watch', hint: 'Sail after dark' },
      ],
    },
  ]);
</script>

<AdventureBook
  id="adventure-book"
  title="Adventure book"
  {chapters}
  {news}
  onnewsend={() => (news = [])}
  onclear={() => (docked = undefined)}
>
  {#snippet mark()}
    <svg viewBox="0 0 24 24" stroke-width="1.6"><path d="M3 15h18l-2.5 5h-13zM11 12V3l7 9z" /></svg>
  {/snippet}
  <span>Your stamps are kept in this browser only.</span>
</AdventureBook>
<Button
  disabled={Boolean(docked)}
  onclick={() => {
    docked = new Date().toISOString();
    news = ['voyage'];
  }}>Dock the boat</Button
>
