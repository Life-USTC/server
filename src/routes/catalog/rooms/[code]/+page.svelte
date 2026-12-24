<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import PlaceLink from "@/features/campus-map/PlaceLink.svelte";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>{data.map.code} - Life@USTC</title></svelte:head>
<CollectionPage width="content" panel={false} title={data.map.code} inlineActions>
  {#snippet actions()}
    {#if data.map.status !== "unavailable"}
      <SaveButton type="room" id={data.map.code} name={data.map.code} />
    {/if}
  {/snippet}
  {#snippet belowTitle()}
    {#if data.mapLink}
      <PlaceLink target={data.mapLink} label={data.locale === "zh-cn" ? "在校园地图中查看" : "View on campus map"} />
    {/if}
  {/snippet}
  {#snippet eyebrowContent()}
    <a
      href={`/catalog/rooms?${new URLSearchParams({ room: data.rawRoom })}`}
      class="text-muted-foreground text-sm"
    >
      {data.locale === "zh-cn" ? "返回教室查询" : "Back to room search"}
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
