<script lang="ts">
import type { Snippet } from "svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import { page } from "$app/state";
import type { buildCatalogDetailHeader } from "../lib/course-detail-display";
import CatalogDetailHead from "./CatalogDetailHead.svelte";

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

<CatalogDetailHead title={header.documentTitle} structuredDataJson={header.structuredDataJson} />

<CollectionPage
  eyebrow={header.eyebrow}
  layout="detail"
  density="detail"
  title={header.title}
  belowTitle={header.courseCode === undefined ? undefined : courseCode}
>
  {#snippet actions()}
    {#if page.params.jwId}
      <SaveButton type="course" id={page.params.jwId} name={header.title} />
    {:else if page.params.id}
      <SaveButton type="teacher" id={page.params.id} name={header.title} />
    {/if}
  {/snippet}
  {#snippet titleExtra()}
    {#if header.secondaryTitle}{" "}<span class="text-[0.85em] font-normal text-muted-foreground" data-slot="entity-secondary-name">({header.secondaryTitle})</span>{/if}
  {/snippet}
  {@render children()}
</CollectionPage>
