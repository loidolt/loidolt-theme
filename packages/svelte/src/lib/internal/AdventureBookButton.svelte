<script lang="ts">
  interface Props {
    /** `id` of the `AdventureBook` that it opens. */
    id: string;
    label?: string;
  }

  let { id, label = 'Book' }: Props = $props();
</script>

<button type="button" class="ldt-game-menu-button ldt-adventure-button" popovertarget={id}>
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M12 6.5C10 5 7 4.5 3.5 5v13.5c3.5-.5 6.5 0 8.5 1.5M12 6.5C14 5 17 4.5 20.5 5v13.5c-3.5-.5-6.5 0-8.5 1.5M12 6.5V20"
    />
  </svg>
  <span>{label}</span>
</button>
