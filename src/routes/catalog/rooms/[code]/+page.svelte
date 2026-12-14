<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>{data.map.code} - Life@USTC</title></svelte:head>
<CollectionPage width="content" panel={false} title={data.map.code}>
  {#snippet eyebrowContent()}
    <a
      href={`/catalog/rooms?${new URLSearchParams({ room: data.rawRoom })}`}
      class="text-muted-foreground text-sm"
    >
      {data.copy.title}
    </a>
  {/snippet}

  <RoomMapPreview
    code={data.rawRoom}
    initialMap={data.map}
    copy={data.copy}
    locale={data.locale}
    inline
    showHeading={false}
    className="w-full"
  />
</CollectionPage>
