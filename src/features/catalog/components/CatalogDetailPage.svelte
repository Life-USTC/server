<script lang="ts">
import type { Snippet } from "svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import type { buildCatalogDetailHeader } from "../lib/course-detail-display";

let {
  header,
  children,
}: {
  header: ReturnType<typeof buildCatalogDetailHeader> & {
    structuredDataJson: string;
  };
  children: Snippet;
} = $props();
</script>

{#snippet courseCode()}
  <p class="font-mono text-sm text-muted-foreground" >{header.courseCode}</p>
{/snippet}

<svelte:head>
  <title>{header.documentTitle}</title>
  {@html `<script type="application/ld+json">${header.structuredDataJson}</script>`}
</svelte:head>


<CollectionPage
  eyebrow={header.eyebrow}
  layout="detail"
  density="detail"
  title={header.title}
  belowTitle={header.courseCode === undefined ? undefined : courseCode}
>
  {#snippet titleExtra()}
    {#if header.secondaryTitle}{" "}<span class="text-[0.85em] font-normal text-muted-foreground" data-slot="entity-secondary-name">({header.secondaryTitle})</span>{/if}
  {/snippet}
  {@render children()}
</CollectionPage>
