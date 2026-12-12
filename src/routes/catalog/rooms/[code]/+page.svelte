<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import type { PageData } from "./$types";
export let data: PageData;
</script>

<svelte:head><title>{data.map.code} - Life@USTC</title></svelte:head>
<CollectionPage width="content" panel={false} title={data.map.code}>
  {#snippet eyebrowContent()}<a href={`/catalog/rooms?${new URLSearchParams({room: data.map.code})}`} class="text-sm text-muted-foreground">{data.copy.title}</a>{/snippet}

  <RoomMapPreview code={data.map.code} initialMap={data.map} copy={data.copy} locale={data.locale}  inline showHeading={false} className="w-full" />
</CollectionPage>
