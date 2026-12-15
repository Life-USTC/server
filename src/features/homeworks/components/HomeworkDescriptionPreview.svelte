<script lang="ts">
let { text, class: className }: { text?: string; class?: string } = $props();
</script>

{#if text}
  <p class={["record-meta line-clamp-2 max-w-prose wrap-anywhere", className]}>{text}</p>
{/if}
