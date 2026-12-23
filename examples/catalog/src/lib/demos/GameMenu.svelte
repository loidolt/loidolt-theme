<script lang="ts">
  import { GameMenu, ThemeToggle, createTheme } from '@loidolt/theme-svelte';

  const HOME = '#game-menu-demo';
  const theme = createTheme();
</script>

<div id="game-menu-demo">
  <GameMenu
    id="game-menu"
    title="Menu"
    groups={[
      {
        label: 'Islands',
        items: [
          { label: 'All islands', href: HOME, current: true },
          { label: 'Robin', href: `${HOME}-robin` },
          { label: 'Ann', href: `${HOME}-ann` },
        ],
      },
      { label: 'Account', items: [{ label: 'Sign in', href: `${HOME}-sign-in` }] },
    ]}
  >
    <span>Light or dark</span>
    <ThemeToggle {theme} size="md" />
  </GameMenu>
</div>
