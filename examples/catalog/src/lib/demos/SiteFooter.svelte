<script lang="ts">
  import { SiteFooter } from '@loidolt/theme-svelte';
</script>

<div id="site-footer-demo">
  <SiteFooter title="Say hello" href="#site-footer-demo" navLabel="Demo footer">
    {#snippet navigation()}
      <a href="#site-footer-demo">Home</a>
      <a href="#site-footer-demo">Projects</a>
      <a href="#site-footer-demo">About</a>
      <a href="#site-footer-demo">Map</a>
    {/snippet}
    {#snippet legal()}
      <span>© 2026 Loidolt Studio</span>
      <a href="#site-footer-demo">Family site</a>
    {/snippet}
  </SiteFooter>
</div>
