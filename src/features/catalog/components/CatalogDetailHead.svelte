<script lang="ts">
let {
  title,
  structuredDataJson,
}: {
  title: string;
  structuredDataJson: string;
} = $props();
</script>

<svelte:head>
  <title>{title}</title>
  <svelte:element this={"script"} type="application/ld+json">{structuredDataJson}</svelte:element>
</svelte:head>
